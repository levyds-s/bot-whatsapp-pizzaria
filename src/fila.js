// Fila entre o bot e o PC do balcão. O PC chama a cada 5 segundos, leva as
// tarefas e devolve as respostas; ninguém da internet acessa o PC.
// Uma tarefa só sai da fila quando a resposta dela chega. O PC aceita a mesma
// tarefa de novo sem duplicar o pedido.

const POR_VEZ = 20; // o PC executa até 20 por chamada
const TENTATIVAS = 5; // respostas 5xx (erro no PC) antes de desistir
const CARDAPIO_MS = 10 * 60 * 1000; // de quanto em quanto tempo renovar
const GUARDAR_MS = 24 * 60 * 60 * 1000; // respostas ficam 1 dia

const json = (dados, status = 200) => Response.json(dados, { status });

/** Durable Object: existe um só, com o nome "loja". */
export class Fila {
  constructor(ctx) {
    this.db = ctx.storage;
    this.visita = 0;
  }

  async fetch(req) {
    const url = new URL(req.url);
    switch (`${req.method} ${url.pathname}`) {
      case 'POST /comanda/tarefas': return this.trocar(req);
      case 'GET /comanda/situacao': return json(await this.situacao());
      case 'POST /comanda/teste': return this.pedidoTeste();
      case 'GET /comanda/teste': return this.resposta(url.searchParams.get('id'));
    }
    return json({ erro: 'Não existe' }, 404);
  }

  /** Põe uma tarefa na fila e devolve o id dela. */
  async enfileirar(metodo, caminho, corpo) {
    // A hora na frente faz a lista sair na ordem de chegada.
    const id = `${String(Date.now()).padStart(14, '0')}-${crypto.randomUUID()}`;
    await this.db.put(`fila:${id}`, { id, metodo, caminho, corpo });
    return id;
  }

  /** Chamada do PC: recebe as respostas e entrega as próximas tarefas. */
  async trocar(req) {
    const corpo = await req.json().catch(() => null);
    if (!Array.isArray(corpo?.respostas)) return json({ erro: 'Falta "respostas"' }, 400);

    for (const r of corpo.respostas) await this.receber(r);
    await this.renovarCardapio();

    const agora = Date.now();
    if (agora - this.visita > 60_000) await this.db.put('visita', agora);
    this.visita = agora;

    const fila = await this.db.list({ prefix: 'fila:', limit: POR_VEZ });
    return json({
      tarefas: [...fila.values()].map(({ id, metodo, caminho, corpo }) => ({ id, metodo, caminho, corpo })),
    });
  }

  async receber(r) {
    const tarefa = typeof r?.id === 'string' ? await this.db.get(`fila:${r.id}`) : undefined;
    if (!tarefa) return; // resposta repetida: a primeira já valeu
    if (r.status >= 500) {
      tarefa.falhas = (tarefa.falhas || 0) + 1;
      if (tarefa.falhas < TENTATIVAS) return this.db.put(`fila:${r.id}`, tarefa);
    }
    if (tarefa.caminho === '/bot/cardapio') {
      if (r.status === 200) await this.db.put('cardapio', { em: Date.now(), dados: r.corpo });
    } else {
      await this.db.put(`feita:${r.id}`, { status: r.status, corpo: r.corpo });
    }
    await this.db.delete(`fila:${r.id}`);
  }

  /** De tempos em tempos pede o cardápio ao PC e apaga respostas antigas. */
  async renovarCardapio() {
    const agora = Date.now();
    if (agora - ((await this.db.get('cardapioPedido')) || 0) < CARDAPIO_MS) return;
    const fila = await this.db.list({ prefix: 'fila:' });
    if (![...fila.values()].some(t => t.caminho === '/bot/cardapio')) await this.enfileirar('GET', '/bot/cardapio');
    await this.db.put('cardapioPedido', agora);

    const limite = `feita:${String(agora - GUARDAR_MS).padStart(14, '0')}`;
    const velhas = [...(await this.db.list({ prefix: 'feita:', end: limite, limit: 100 })).keys()];
    if (velhas.length) await this.db.delete(velhas);
  }

  async situacao() {
    const cardapio = await this.db.get('cardapio');
    const visita = this.visita || (await this.db.get('visita')) || 0;
    return {
      ultimaVisita: visita ? new Date(visita).toISOString() : null,
      cardapioEm: cardapio ? new Date(cardapio.em).toISOString() : null,
      itens: cardapio?.dados?.itens?.length ?? 0,
      bairros: cardapio?.dados?.bairros?.length ?? 0,
      naFila: (await this.db.list({ prefix: 'fila:' })).size,
    };
  }

  /** Pedido falso, para conferir a ligação sem usar o WhatsApp. */
  async pedidoTeste() {
    const itens = (await this.db.get('cardapio'))?.dados?.itens || [];
    const item = itens.find(i => i.categoria === 'Pizzas' && Object.keys(i.precos || {}).length);
    if (!item) return json({ erro: 'O cardápio ainda não chegou. Confira se a comanda está conectada.' }, 409);
    const [tamanho, total] = Object.entries(item.precos)[0];
    const id = await this.enfileirar('POST', '/bot/pedido', {
      pedidoId: `teste-${crypto.randomUUID()}`,
      telefone: '5500900000000', // DDD que não existe: ninguém recebe aviso
      resumo: 'PEDIDO DE TESTE do bot. Não preparar: toque em recusar.',
      total,
      pedido: {
        tipo: 'retirada',
        cliente: 'TESTE DO BOT',
        pagamento: 'pix',
        itens: [{ nome: item.nome, categoria: item.categoria, tamanho, qtd: 1 }],
        obs: 'PEDIDO DE TESTE, NÃO PREPARAR',
      },
    });
    return json({ id }, 202);
  }

  async resposta(id) {
    const feita = await this.db.get(`feita:${id}`);
    if (feita) return json({ pronta: true, ...feita });
    if (await this.db.get(`fila:${id}`)) return json({ pronta: false });
    return json({ erro: 'Não existe' }, 404);
  }
}
