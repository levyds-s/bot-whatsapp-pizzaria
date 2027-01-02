// Roda o Worker de verdade (Miniflare), com a Meta, o Claude, a transcrição e a comanda simulados.
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import '../src/bot/cardapio.js';
import { Miniflare, Response, convertV4MiniflareOptions } from 'miniflare';

const FONE = '558899990000', PARA = '5588999990000', NUM = '1477288818791570';
const espera = ms => new Promise(r => setTimeout(r, ms));
async function ate(f, nome, ms = 12000) { const fim = Date.now() + ms; while (Date.now() < fim) { const r = await f(); if (r) return r; await espera(40); } throw new Error('não aconteceu: ' + nome); }

async function montar(vars = {}) {
  const t = { avisos: [], saiu: [], claude: [], respostas: [], metaFalha: 0, audioFalha: false, demora: 0, seq: 0 };
  t.mf = new Miniflare(convertV4MiniflareOptions({ workers: [{
    name: 'bot', modules: [{ type: 'ESModule', path: 'worker.js', contents: fs.readFileSync('.teste/worker.js', 'utf8') }],
    compatibilityDate: '2026-12-01', compatibilityFlags: ['nodejs_compat'],
    durableObjects: { CONVERSA: { className: 'Conversa', useSQLite: true }, FILA: { className: 'Fila', useSQLite: true }, IA: { className: 'Ia', useSQLite: true }, HISTORICO: { className: 'Historico', useSQLite: true } },
    serviceBindings: { AI: { name: 'ia', entrypoint: 'IA' } },
    bindings: { APP_SECRET: 's', VERIFY_TOKEN: 'v', WA_TOKEN: 'w', NUMEROS: NUM, MODO_TESTE: 'sim', ANTHROPIC_API_KEY: 'k', COMANDA_KEY: 'c', JUNTAR_MS: '250', AVISAR_MS: '900', ...vars },
    outboundService: async req => {
      const u = new URL(req.url);
      if (u.hostname === 'api.anthropic.com') {
        const corpo = await req.json(); t.claude.push(corpo);
        if (t.demora) await espera(t.demora);
        const r = t.respostas.shift() ?? { http: 500 };
        if (r.http) return Response.json({ type: 'error', error: { type: 'x', message: 'x' } }, { status: r.http, headers: { 'x-should-retry': 'false' } });
        return Response.json({ id: 'msg', type: 'message', role: 'assistant', model: corpo.model, stop_reason: r.stop ?? 'end_turn', content: r.stop ? [] : [{ type: 'thinking', thinking: '', signature: 'a' }, { type: 'text', text: JSON.stringify(r) }], usage: { input_tokens: 1, output_tokens: 1 } });
      }
      if (u.hostname === 'web.push.apple.com') { t.avisos.push({ corpo: Buffer.from(await req.arrayBuffer()), h: Object.fromEntries(req.headers) }); return new Response('', { status: t.pushStatus ?? 201 }); }
      if (u.hostname === 'midia.test') { assert.equal(req.headers.get('authorization'), 'Bearer w'); return new Response('ogg'); }
      if (req.method === 'GET') return t.audioFalha ? new Response('', { status: 404 }) : Response.json({ url: 'https://midia.test/a', file_size: 3 });
      const m = await req.json();
      if (m.status === 'read') { if (t.lida) await espera(t.lida); t.lidaEm = Date.now(); return Response.json({ success: true }); }
      if (t.metaRecusa) return Response.json({ error: { code: 131047 } }, { status: 400 });
      if (t.metaFalha-- > 0) return Response.json({ error: { code: 1 } }, { status: 500 });
      if (t.pixRecusa && m.interactive) return Response.json({ error: { code: 131009 } }, { status: 400 });
      t.saiu.push(m); return Response.json({ messages: [{ id: 'wamid.' + t.saiu.length }] });
    },
  }, { name: 'ia', modules: true, compatibilityDate: '2026-12-01', script: `import { WorkerEntrypoint } from 'cloudflare:workers';
    export class IA extends WorkerEntrypoint { async run(modelo, e) { if (e.language !== 'pt' || atob(e.audio) !== 'ogg') throw new Error('áudio errado'); return { text: ' quero uma calabresa grande, rua nove, 120 ' }; } }
    export default { fetch() { return new Response('') } }` }] }));
  t.meta = async (m, { numero = NUM, segredo = 's', id } = {}) => {
    const corpo = JSON.stringify({ entry: [{ changes: [{ value: { metadata: { phone_number_id: numero }, messages: [{ from: FONE, id: id ?? 'm' + ++t.seq, ...(typeof m === 'string' ? { type: 'text', text: { body: m } } : m) }] } }] }] });
    return t.mf.dispatchFetch('https://bot.test/', { method: 'POST', body: corpo, headers: { 'x-hub-signature-256': 'sha256=' + crypto.createHmac('sha256', segredo).update(corpo).digest('hex') } });
  };
  t.pedidoDe = async (from, texto) => {
    const corpo = JSON.stringify({ entry: [{ changes: [{ value: { metadata: { phone_number_id: NUM }, messages: [{ from, id: 'o' + ++t.seq, type: 'text', text: { body: texto } }] } }] }] });
    return { method: 'POST', body: corpo, headers: { 'x-hub-signature-256': 'sha256=' + crypto.createHmac('sha256', 's').update(corpo).digest('hex') } };
  };
  t.pc = async (respostas = [], chave = 'c') => { const r = await t.mf.dispatchFetch('https://bot.test/comanda/tarefas', { method: 'POST', body: JSON.stringify({ respostas }), headers: { authorization: 'Bearer ' + chave } }); return r.status === 200 ? (await r.json()).tarefas : r.status; };
  // App novo: troca também conversas, comandos do atendente e configurações.
  t.app = async (extra = {}) => { const r = await t.mf.dispatchFetch('https://bot.test/comanda/tarefas', { method: 'POST', body: JSON.stringify({ respostas: [], conversas: { desde: 0 }, ...extra }), headers: { authorization: 'Bearer c' } }); return r.json(); };
  t.conversa = async () => (await t.app()).conversas.lista[0];
  t.mandar = async (tipo, texto, id = 'k' + ++t.seq) => (await t.app({ comandos: [{ id, conversa: `${NUM}:${PARA}`, tipo, texto }] })).feitos[0];
  t.disse = x => t.saiu.find(m => m.text?.body.includes(x));
  t.pega = (caminho, ms) => ate(async () => (await t.pc()).find(x => x.caminho.startsWith(caminho)), 'tarefa ' + caminho, ms);
  return t;
}
const pedido = o => ({ tipo: 'entrega', cliente: '', endereco: 'Rua 9, 120', referencia: '', bairro: 'Residencial Raquel de Queiroz', pagamento: 'pix', trocoPara: null, itens: [{ nome: 'Calabresa', categoria: 'Pizzas', tamanho: 'G', segundoSabor: '', borda: '', qtd: 1, obs: '' }], obs: '', ...o });
const R = (o = {}) => ({ resposta: 'Anotei!', pedido: pedido(), clienteConfirmou: false, atendente: null, resumo: 'Quer uma calabresa G.', ...o });
const audio = { type: 'audio', audio: { id: 'a1' } };
async function fechar(t) { t.respostas.push(R()); await t.meta('uma calabresa G'); await ate(() => t.disse('Total: R$ 32,00'), 'comanda'); await t.meta('sim'); }

const testes = {
  'entrada: assinatura, verificação, número da loja e chave da comanda': async t => {
    assert.equal((await t.meta('oi', { segredo: 'x' })).status, 401);
    assert.equal(await (await t.mf.dispatchFetch('https://bot.test/?hub.mode=subscribe&hub.verify_token=v&hub.challenge=77')).text(), '77');
    assert.equal(await t.pc([], 'errada'), 401);
    assert.equal((await t.meta('oi', { numero: '999' })).status, 200);
    await espera(700); assert.equal(t.claude.length, 0); assert.equal(t.saiu.length, 0);
  },
  'mensagem simples não espera a pausa inteira nem usa a IA': [{ JUNTAR_MS: '6000' }, async t => {
    const t0 = Date.now(); await t.meta('manda o cardápio'); await ate(() => t.saiu.some(m => m.type === 'image'), 'fotos', 5000);
    assert(Date.now() - t0 < 5000); assert.equal(t.claude.length, 0);
  }],
  'junta mensagens seguidas, descarta repetidas e pede no formato certo': async t => {
    t.respostas.push(R({ resposta: 'Boa noite!', pedido: pedido({ itens: [], endereco: '', bairro: '', tipo: null, pagamento: null }) }));
    await t.meta('quero pedir', { id: 'x' }); await t.meta('quero pedir', { id: 'x' }); await t.meta('boa noite');
    await ate(() => t.disse('Boa noite!'), 'resposta');
    assert.equal(t.claude.length, 1); assert.equal(t.saiu[0].to, PARA);
    const c = t.claude[0];
    assert.deepEqual(c.messages.map(m => m.role), ['user', 'user']);
    assert.equal(c.system[0].cache_control.ttl, '1h'); assert(!c.system[0].text.includes('Agora:')); assert(c.system[1].text.includes('Está aberto'));
    assert(c.system[0].text.includes('transcrita por um programa'));
  },
  'áudio é transcrito, a comanda é mostrada por escrito e vai no resumo': async t => {
    t.respostas.push(R({ clienteConfirmou: true }), R({ clienteConfirmou: true }));
    await t.meta(audio);
    await ate(() => t.disse('Total: R$ 32,00'), 'comanda por escrito');
    assert(t.claude[0].messages[0].content.startsWith('[Áudio] quero uma calabresa grande'));
    assert(!t.disse('pedido anotado'));
    await t.meta('isso');
    const p = await t.pega('/bot/pedido');
    assert(p.corpo.resumo.includes('transcritos por programa: quero uma calabresa'));
  },
  'retirada sem forma de pagamento chega à comanda com o aviso de pagar na hora': async t => {
    t.respostas.push(R({ pedido: pedido({ tipo: 'retirada', cliente: 'Ana', endereco: '', bairro: '', pagamento: null }) }));
    await t.meta('calabresa G, vou pegar, Ana'); await ate(() => t.disse('Pagamento na retirada'), 'comanda'); await t.meta('sim');
    const { corpo } = await t.pega('/bot/pedido');
    assert.equal(corpo.total, 3100); assert.equal(corpo.pedido.pagamento, 'dinheiro'); assert(corpo.pedido.obs.startsWith('PAGA NA RETIRADA')); assert(corpo.resumo.includes('confirmou'));
  },
  'pagamento dividido chega à comanda escrito na observação e só a parte do Pix é cobrada': async t => {
    t.respostas.push(R({ pedido: pedido() }));
    await t.meta('calabresa G, rua A 10, 20 no pix e o resto em dinheiro, troco pra 50'); await ate(() => t.disse('R$ 20,00 no Pix e R$ 12,00 em dinheiro (troco para R$ 50,00)'), 'comanda'); await t.meta('sim');
    const { corpo } = await t.pega('/bot/pedido');
    assert.equal(corpo.total, 3200); assert.equal(corpo.pedido.pagamento, 'pix'); assert(corpo.pedido.obs.startsWith('PAGAMENTO DIVIDIDO: R$ 20,00 no Pix e R$ 12,00 em dinheiro (troco para R$ 50,00)'), corpo.pedido.obs);
    assert.deepEqual(corpo.pedido.pagamentos, [{ forma: 'pix', valor: 2000 }, { forma: 'dinheiro', valor: 1200, troco: 5000 }]); assert(!('divide' in corpo.pedido));
  },
  'comanda que conhece pagamento dividido recebe as duas formas sem nada na observação': async t => {
    assert.equal((await t.pega('/bot/cardapio')).id, 'cardapio');
    await t.pc([{ id: 'cardapio', status: 200, corpo: { ok: true, divide: true, taxaCartao: 100, itens: CARDAPIO.itens, bairros: CARDAPIO.bairros } }]);
    t.respostas.push(R({ pedido: pedido() }));
    await t.meta('calabresa G, rua A 10, 20 no pix e o resto em dinheiro, troco pra 50'); await ate(() => t.disse('R$ 12,00 em dinheiro'), 'comanda'); await t.meta('sim');
    const { corpo } = await t.pega('/bot/pedido');
    assert.equal(corpo.pedido.obs, ''); assert.deepEqual(corpo.pedido.pagamentos, [{ forma: 'pix', valor: 2000 }, { forma: 'dinheiro', valor: 1200, troco: 5000 }]);
  },
  'áudio que falha pede para escrever': async t => {
    t.audioFalha = true; t.respostas.push(R({ resposta: 'Pode escrever?', pedido: pedido({ itens: [] }) }));
    await t.meta(audio); await ate(() => t.disse('Pode escrever?'), 'pedido');
    assert(t.claude[0].messages[0].content.startsWith('[Áudio que não deu para entender]'));
  },
  'avisa uma vez só: retirada quando fica pronta, entrega quando sai': async t => {
    const aviso = (id, corpo) => t.pc([{ id: 'aviso:' + id, status: 200, corpo: { em: Date.now(), numero: 7, ...corpo } }]);
    await fechar(t); const p = await t.pega('/bot/pedido'), id = p.corpo.pedidoId;
    await t.pc([{ id: p.id, status: 200, corpo: { estado: 'conferir', numero: 7 } }, { id: 'situacao:' + id, status: 200, corpo: { estado: 'confirmado', numero: 7 } }]);
    await ate(() => t.disse('Pedido confirmado'), 'confirmado'); await espera(300);
    const antes = t.saiu.length;
    await aviso(id, { tipo: 'entrega', situacao: 'pronto' }); await aviso(id, { tipo: 'retirada', situacao: 'saiuEntrega' }); await aviso('outro', { tipo: 'entrega', situacao: 'saiuEntrega' });
    await aviso(id, { tipo: 'entrega', situacao: 'saiuEntrega', em: Date.now() - 3600_000 }); // a loja ficou uma hora sem internet
    await espera(500); assert.equal(t.saiu.length, antes);
    await aviso(id, { tipo: 'entrega', situacao: 'saiuEntrega' }); await aviso(id, { tipo: 'entrega', situacao: 'saiuEntrega' });
    await ate(() => t.disse('Seu pedido nº 7 já saiu para entrega!'), 'saiu'); await espera(500);
    assert.equal(t.saiu.length, antes + 1); assert.equal(t.saiu.at(-1).to, PARA);
    const c = await t.conversa(); assert.equal(c.estado, 'cozinha'); assert(c.msgs.at(-1).texto.includes('já saiu'));
  },
  '"o de sempre": a conversa nova sabe o último pedido confirmado': async t => {
    await fechar(t); const p = await t.pega('/bot/pedido');
    await t.pc([{ id: p.id, status: 200, corpo: { estado: 'conferir', numero: 7 } }, { id: 'situacao:' + p.corpo.pedidoId, status: 200, corpo: { estado: 'confirmado', numero: 7 } }]);
    await ate(() => t.disse('Pedido confirmado'), 'confirmado');
    await t.meta('#nova'); await ate(() => t.disse('Conversa nova'), 'nova');
    t.respostas.push(R({ resposta: 'Uma Calabresa G, como da outra vez!' })); await t.meta('quero o de sempre'); await ate(() => t.disse('como da outra vez'), 'resposta');
    const u = t.claude.at(-1).messages.at(-1).content; assert(u.includes('último pedido deste cliente foi') && u.includes('Calabresa'), u);
  },
  'aviso de pronto enquanto o bot pensa: sai o aviso e a resposta, e os dois ficam na conversa': async t => {
    await fechar(t); const p = await t.pega('/bot/pedido'), id = p.corpo.pedidoId;
    await t.pc([{ id: p.id, status: 200, corpo: { estado: 'conferir', numero: 7 } }, { id: 'situacao:' + id, status: 200, corpo: { estado: 'confirmado', numero: 7 } }]);
    await ate(() => t.disse('Pedido confirmado'), 'confirmado');
    t.demora = 1200; t.respostas.push(R({ resposta: 'Tem mesa sim!' })); const n = t.claude.length;
    await t.meta('vocês têm mesa na calçada?'); await ate(() => t.claude.length > n, 'pensando');
    await t.pc([{ id: 'aviso:' + id, status: 200, corpo: { em: Date.now(), numero: 7, tipo: 'retirada', situacao: 'pronto' } }]);
    await ate(() => t.disse('Tem mesa sim!'), 'resposta'); await ate(() => t.disse('Seu pedido nº 7 está pronto!'), 'pronto');
    const m = (await t.conversa()).msgs.map(x => x.texto).slice(-3);
    assert(m[0].includes('está pronto')); assert(m[1].includes('calçada')); assert(m[2].includes('Tem mesa'));
  },
  'depois de confirmado: o bot continua, e a mudança substitui o pedido anterior': async t => {
    const confirma = async numero => {
      const p = await t.pega('/bot/pedido'); await t.pc([{ id: p.id, status: 200, corpo: { estado: 'conferir', numero } }]);
      return p.corpo;
    }, situacao = async (estado, numero) => { const q = await t.pega('/bot/pedido?id='); await t.pc([{ id: q.id, status: 200, corpo: { estado, numero } }]); };
    await fechar(t); const um = await confirma(7); await ate(() => t.disse('pedido anotado'), 'anotado');
    await situacao('confirmado', 7); await ate(() => t.disse('Pedido confirmado'), 'confirmado');
    await t.meta('obrigado'); await ate(() => t.disse('Por nada'), 'obrigado'); assert.equal((await t.conversa()).estado, 'cozinha'); assert(!t.disse('Aqui uma pessoa'));
    const G2 = pedido({ itens: [{ nome: 'Calabresa', categoria: 'Pizzas', tamanho: 'G', qtd: 2 }] });
    t.respostas.push(R({ pedido: G2 })); await t.meta('põe mais uma calabresa G');
    const dois = await confirma(8); await ate(() => t.disse('se ainda dá tempo'), 'mudança anotada');
    assert.notEqual(dois.pedidoId, um.pedidoId); assert(dois.pedido.obs.startsWith('ALTERA O PEDIDO Nº 7')); assert(dois.resumo.includes('cancele o nº 7')); assert.equal(dois.pedido.itens[0].qtd, 2);
    await situacao('recusado', 8); await ate(() => t.disse('continua como estava'), 'recusada'); let c = await t.conversa(); assert.equal(c.estado, 'cozinha'); assert.equal(c.pedido.itens[0].qtd, 1);
    t.respostas.push(R({ pedido: G2 })); await t.meta('então põe mais uma calabresa'); const tres = await confirma(9); assert(tres.pedido.obs.includes('Nº 7'));
    await situacao('confirmado', 9); await ate(() => t.disse('a equipe mudou seu pedido'), 'mudou'); c = await t.conversa(); assert.equal(c.estado, 'cozinha'); assert.equal(c.pedido.itens[0].qtd, 2);
    await t.mandar('responder', 'Oi, aqui é o Levy'); assert.equal((await t.conversa()).estado, 'atendente');
    await t.mandar('devolver'); assert.equal((await t.conversa()).estado, 'cozinha');
    t.respostas.push(R({ pedido: pedido() })); await t.meta('quero fazer outro pedido: uma calabresa G'); await ate(async () => (await t.conversa()).estado === 'bot', 'outro pedido');
    assert.equal((await t.conversa()).pedidoId, '');
  },
  'situação do pedido: consulta a comanda pelo telefone de quem pergunta': async t => {
    await t.pc(); const antes = t.claude.length;
    await t.meta('já saiu meu pedido?'); let q = await t.pega('/bot/situacao');
    assert.equal(q.caminho, '/bot/situacao?telefone=' + PARA); assert.equal(t.saiu.length, 0);
    await t.pc([{ id: q.id, status: 200, corpo: { ok: true, pedidos: [{ numero: 7, tipo: 'entrega', situacao: 'saiuEntrega', criado: Date.now() - 600000 }] } }]);
    await ate(() => t.disse('já saiu para entrega'), 'situação'); assert.equal(t.claude.length, antes); assert.equal((await t.conversa()).estado, 'bot');
    // App antigo, sem esse endereço: responde como antes.
    t.respostas.push(R({ resposta: 'Vou chamar alguém da equipe.', atendente: 'pergunta do pedido', pedido: pedido({ itens: [] }) }));
    await t.meta('cadê meu pedido?'); q = await t.pega('/bot/situacao'); await t.pc([{ id: q.id, status: 404, corpo: { ok: false } }]);
    await ate(() => t.disse('Vou chamar alguém'), 'sem situação');
  },
  'faltou item: pede para imprimir na cozinha, chama uma pessoa e diz a ela se saiu': async t => {
    for (const ok of [true, false]) {
      await t.pc(); await t.meta('faltou a coca'); const q = await t.pega('/bot/situacao');
      await t.pc([{ id: q.id, status: 200, corpo: { ok: true, pedidos: [{ id: 'wa-1', numero: 7, tipo: 'entrega', estado: 'confirmado', situacao: 'saiuEntrega', criado: Date.now() - 600000, itens: [{ qtd: 1, nome: 'Coca-Cola 1 litro', categoria: 'Bebidas' }, { qtd: 1, nome: 'Calabresa (G)', categoria: 'Pizzas' }] }] } }]);
      const f = await t.pega('/bot/faltou');
      assert.deepEqual(f.corpo, { id: f.id, telefone: PARA, pedido: 'wa-1', itens: ['Coca-Cola 1 litro'], fala: 'faltou a coca' });
      await ate(() => t.disse('Vou avisar a cozinha que faltou Coca-Cola 1 litro'), 'resposta'); assert.equal(t.claude.length, 0);
      await ate(async () => (await t.conversa()).motivo?.endsWith('indo para a impressora da cozinha.'), 'motivo');
      await t.pc([ok ? { id: f.id, status: 200, corpo: { ok: true } } : { id: f.id, status: 503, corpo: { erros: ['A impressora não respondeu.'] } }]);
      const c = await t.conversa(); assert.equal(c.estado, 'atendente'); assert(c.motivo.endsWith(ok ? 'O aviso saiu na impressora da cozinha.' : 'O AVISO NÃO SAIU na impressora: A impressora não respondeu. Avise a cozinha.'), c.motivo);
      await t.mandar('nova'); t.saiu.length = 0;
    }
  },
  'pedido: só confirma ao cliente depois da comanda, e avisa quando a equipe confirma': async t => {
    await fechar(t);
    const p = await t.pega('/bot/pedido');
    assert.equal(p.metodo, 'POST'); assert.equal(p.corpo.total, 3200); assert.equal(p.corpo.telefone, PARA); assert.equal(p.corpo.pedido.itens[0].nome, 'Calabresa');
    assert(!t.disse('pedido anotado'));
    await t.pc([{ id: p.id, status: 200, corpo: { ok: true, estado: 'conferir', numero: 1 } }]);
    await ate(() => t.disse('pedido anotado'), 'anotado');
    const q = await t.pega('/bot/pedido?id=');
    assert.equal(q.caminho, '/bot/pedido?id=' + p.corpo.pedidoId);
    await t.pc([{ id: q.id, status: 200, corpo: { estado: 'confirmado' } }]);
    await ate(() => t.disse('Pedido confirmado'), 'confirmado');
    assert.equal(t.saiu.filter(m => m.text?.body.includes('Pedido confirmado')).length, 1);
    assert(!(await t.pc()).some(x => x.caminho.startsWith('/bot/pedido')));
  },
  'loja fora do ar: avisa o cliente e não diz que anotou': async t => {
    await fechar(t); await ate(() => t.disse('a loja ainda não me respondeu'), 'aviso'); assert(!t.disse('pedido anotado'));
    const p = await t.pega('/bot/pedido'); await t.pc([{ id: p.id, status: 200, corpo: {} }]); await ate(() => t.disse('pedido anotado'), 'anotado depois');
  },
  'comanda recusa o pedido: chama uma pessoa': async t => {
    await fechar(t); const p = await t.pega('/bot/pedido');
    await t.pc([{ id: p.id, status: 422, corpo: { erros: ['Item fora do cardápio'] } }]);
    await ate(() => t.disse('Vou chamar uma pessoa'), 'pessoa'); await ate(() => t.disse('Item fora do cardápio'), 'motivo'); assert(!t.disse('pedido anotado'));
    const n = t.claude.length; await t.meta('oi?'); await espera(700); assert.equal(t.claude.length, n);
    t.respostas.push(R({ resposta: 'Oi de novo', pedido: pedido({ itens: [] }) })); await t.meta('#nova'); await ate(() => t.disse('Conversa nova'), 'nova'); await t.meta('quero pedir'); await ate(() => t.disse('Oi de novo'), 'recomeço');
  },
  'mudar o pagamento depois de anotado atualiza a comanda': async t => {
    await fechar(t); const p = await t.pega('/bot/pedido'); await t.pc([{ id: p.id, status: 200, corpo: {} }]); await ate(() => t.disse('pedido anotado'), 'anotado');
    t.respostas.push(R({ pedido: pedido({ pagamento: 'cartao' }), clienteConfirmou: true })); await t.meta('vou pagar no cartão');
    const q = await ate(async () => (await t.pc()).find(x => x.metodo === 'POST'), 'segundo envio');
    assert.notEqual(q.id, p.id); assert.equal(q.corpo.pedidoId, p.corpo.pedidoId); assert.equal(q.corpo.total, 3300);
  },
  'mensagem no meio da resposta: a antiga é descartada': async t => {
    t.demora = 800; t.respostas.push(R({ resposta: 'VELHA' }), R({ resposta: 'NOVA' }));
    await t.meta('uma calabresa G'); await ate(() => t.claude.length === 1, 'pensando'); await t.meta('na rua 9, 120');
    await ate(() => t.disse('NOVA'), 'nova'); assert(!t.disse('VELHA'));
  },
  'cardápio sai em fotos que existem': async t => {
    t.respostas.push(R({ resposta: 'Segue! [[CARDAPIO]]', pedido: pedido({ itens: [] }) })); await t.meta('me manda as fotos do cardápio');
    await ate(() => t.saiu.filter(m => m.type === 'image').length === 5, 'fotos');
    for (const m of t.saiu.filter(x => x.type === 'image')) assert(fs.existsSync('public' + new URL(m.image.link).pathname));
  },
  'falha passageira do Claude e da Meta é tentada de novo': async t => {
    t.respostas.push({ http: 529 }, { stop: 'schema_enforcement_failed' }, R({ resposta: 'Voltei' })); t.metaFalha = 1;
    await t.meta('quero pedir'); await ate(() => t.disse('Voltei'), 'resposta', 25000); assert.equal(t.saiu.filter(m => m.text?.body.includes('Voltei')).length, 1);
  },
  'chave recusada chama uma pessoa na hora': async t => { t.respostas.push({ http: 401 }); await t.meta('quero pedir'); await ate(() => t.disse('Vou chamar'), 'pessoa'); await ate(() => t.disse('(401)'), 'motivo'); assert.equal(t.claude.length, 1); },
  'cadastro da comanda chega ao bot': async t => {
    t.respostas.push(R({ resposta: 'Um', pedido: pedido({ itens: [] }) }), R({ resposta: 'Dois', pedido: pedido({ itens: [] }) }));
    await t.meta('quero pedir'); const q = await t.pega('/bot/cliente'); assert.equal(q.caminho, '/bot/cliente?telefone=' + PARA);
    await t.pc([{ id: q.id, status: 200, corpo: { endereco: 'Rua 7, 33', referencia: '', bairro: 'Centro' } }]);
    await ate(() => t.disse('Um'), 'um'); await t.meta('quero pizza'); await ate(() => t.disse('Dois'), 'dois');
    assert(t.claude[1].system[1].text.includes('Rua 7, 33, bairro Centro')); assert(!t.claude[1].system[0].text.includes('Rua 7'));
  },
  'usa o cardápio do app e mostra o pedido de novo quando o preço muda': async t => {
    const app = (g, extra = {}) => ({ id: 'cardapio', status: 200, corpo: { ok: true, taxaCartao: 200, itens: [{ nome: 'Calabresa', categoria: 'Pizzas', desc: '', precos: { P: 2100, G: g } }, { nome: 'Açaí', categoria: 'Sobremesas', desc: '', precos: { '300ML': 1200 } }], bairros: [{ nome: 'Residencial Raquel de Queiroz', taxa: 100 }], ...extra } });
    assert.equal((await t.pega('/bot/cardapio')).id, 'cardapio'); await t.pc([app(3500)]);
    assert(!(await t.pc()).some(x => x.id === 'cardapio')); // só daqui a 10 minutos
    t.respostas.push(R(), R({ clienteConfirmou: true }), R({ clienteConfirmou: true }));
    await t.meta('uma calabresa G'); await ate(() => t.disse('Total: R$ 36,00'), 'preço do app');
    const c = t.claude[0]; assert(c.system[0].text.includes('G R$ 35,00')); assert(!c.system[0].text.includes('Bolonhesa'));
    const item = c.output_config.format.schema.properties.pedido.properties.itens.items.properties;
    assert.deepEqual(item.categoria.enum, ['Pizzas', 'Sobremesas']); assert.deepEqual(item.tamanho.enum, ['', 'P', 'G', '300ML']);
    await t.pc([app(9900, { bairros: [] }), { id: 'cardapio', status: 500, corpo: {} }]); // ruins: vale o anterior
    await t.pc([app(3700)]); await t.meta('sim'); await ate(() => t.disse('Total: R$ 38,00'), 'novo preço por escrito'); assert(!t.disse('pedido anotado'));
    await t.meta('sim'); assert.equal((await t.pega('/bot/pedido')).corpo.total, 3800);
  },
  'app: vê a conversa, assume, responde uma vez só e devolve ao bot': async t => {
    t.respostas.push(R({ resposta: 'Anotei!' })); await t.meta('uma calabresa G'); await ate(() => t.disse('Anotei!'), 'bot');
    const v = await ate(async () => { const c = await t.conversa(); return c && !c.digitando && c; }, 'cópia');
    assert.equal(v.fone, PARA); assert.equal(v.estado, 'bot'); assert.deepEqual(v.msgs.map(m => m.de), ['cliente', 'bot']);
    assert.equal(v.conta.total, 3200); assert.equal(v.conta.linhas[0].nome, 'Pizza Calabresa (G)'); assert.equal(v.resumo, 'Quer uma calabresa G.');
    const ate1 = (await t.app()).conversas.ate; assert.deepEqual((await t.app({ conversas: { desde: ate1 } })).conversas, { tudo: false, ate: ate1, lista: [] });
    assert.equal((await t.mandar('responder', 'Oi')).ok, false);
    assert.equal((await t.mandar('assumir')).ok, true);
    assert.equal((await t.mandar('responder', 'Aqui é a Ana', 'r1')).ok, true); assert.equal((await t.mandar('responder', 'Aqui é a Ana', 'r1')).ok, true);
    await ate(() => t.disse('Aqui é a Ana'), 'resposta'); await espera(300); assert.equal(t.saiu.filter(m => m.text?.body === 'Aqui é a Ana').length, 1);
    await ate(async () => (await t.app({ conversas: { desde: ate1 } })).conversas.lista[0]?.msgs.at(-1).envio === 'enviada', 'marcada como enviada');
    const n = t.claude.length; await t.meta('tá bom'); await espera(700); assert.equal(t.claude.length, n);
    t.respostas.push(R({ resposta: 'Voltei a atender' })); await t.mandar('devolver'); await ate(() => t.disse('Voltei a atender'), 'devolvida');
    assert(t.claude.at(-1).messages.some(m => JSON.stringify(m.content).includes('[Atendente humano] Aqui é a Ana')));
  },
  'app: a IA caiu e voltou: devolver responde o que o cliente tinha perguntado': async t => {
    for (let i = 0; i < 3; i++) t.respostas.push({ http: 500 });
    await t.meta('uma calabresa G'); await ate(() => t.disse('Vou chamar uma pessoa'), 'chamou', 20_000);
    t.respostas.push(R({ resposta: 'Voltei a atender' })); assert.equal((await t.mandar('devolver')).ok, true);
    await ate(() => t.disse('Voltei a atender'), 'respondeu'); const c = await t.conversa(); assert.equal(c.estado, 'bot');
    assert.deepEqual(c.msgs.map(m => m.de), ['bot', 'cliente', 'bot']);
  },
  'app: com a IA local desligada, devolver explica e a conversa continua com a pessoa': [{ IA_KEY: 'i' }, async t => {
    await t.meta('oi'); await t.mandar('assumir'); const r = await t.mandar('devolver');
    assert.equal(r.ok, false); assert(r.erro.includes('IA do bot está desligada')); assert.equal((await t.conversa()).estado, 'atendente');
  }],
  'app: resposta que a Meta recusa aparece como não enviada': async t => {
    t.respostas.push(R({ atendente: 'pediu uma pessoa' })); await t.meta('quero falar com alguém');
    await ate(async () => (await t.conversa())?.estado === 'atendente', 'atendente'); await ate(() => t.disse('Aqui uma pessoa'), 'nota');
    t.metaRecusa = true; await t.mandar('responder', 'Oi'); await ate(async () => (await t.conversa()).msgs.at(-1).envio === 'falhou', 'falhou');
  },
  'app: devolver mantém a conferência; depois de recusado abre outro pedido': async t => {
    await fechar(t); const p = await t.pega('/bot/pedido'); await t.pc([{ id: p.id, status: 200, corpo: { estado: 'conferir' } }]); await ate(() => t.disse('pedido anotado'), 'anotado');
    const v = await t.conversa(); assert.equal(v.pedidoId, p.corpo.pedidoId); assert.equal(v.estado, 'conferir');
    assert.equal((await t.mandar('nova')).ok, false);
    await t.mandar('assumir'); await t.mandar('devolver'); assert.equal((await t.conversa()).estado, 'conferir');
    const q = await t.pega('/bot/pedido?id='); await t.pc([{ id: q.id, status: 200, corpo: { estado: 'recusado' } }]);
    await ate(async () => (await t.conversa()).estado === 'atendente', 'recusado');
    await t.mandar('devolver'); assert.equal((await t.conversa()).estado, 'bot');
    t.respostas.push(R(), R({ clienteConfirmou: true })); const antes = t.saiu.length;
    await t.meta('então uma calabresa G'); await ate(() => t.saiu.slice(antes).find(m => m.text?.body.includes('Total: R$ 32,00')), 'comanda de novo'); await t.meta('sim');
    const novo = await ate(async () => (await t.pc()).find(x => x.metodo === 'POST'), 'novo pedido'); assert.notEqual(novo.corpo.pedidoId, p.corpo.pedidoId);
  },
  'app: configurações da casa valem na próxima mensagem': async t => {
    const casa = { falta: 'coxinha', taxaCartao: 250, pix: 'loja@pix', horario: 'todo dia das 17h às 23h', tempo: 'até 40 minutos', extra: 'Hoje tem música ao vivo.', dia: 'terça-feira', hora: '17:30' };
    await t.app({ casa }); t.respostas.push(R({ pedido: pedido({ pagamento: 'cartao' }) }));
    await t.meta('quero pedir'); await t.mandar('cadastro', 'Rua 5, 10'); await ate(() => t.disse('Total: R$ 34,50'), 'taxa do app');
    const regras = t.claude[0].system.map(s => s.text).join('\n');
    for (const x of ['Acabou hoje: coxinha', 'todo dia das 17h às 23h', 'até 40 minutos', 'música ao vivo', 'terça-feira, 17:30. Compare com o horário', 'Rua 5, 10']) assert(regras.includes(x), x);
    t.respostas.push(R(), R({ clienteConfirmou: true }), R({ clienteConfirmou: true })); await t.meta('no pix'); await espera(900); await t.meta('sim');
    const p = await t.pega('/bot/pedido'); await t.pc([{ id: p.id, status: 200, corpo: {} }]); await ate(() => t.disse('Chave Pix: *loja@pix*'), 'pix');
  },
  'cobrança Pix: sai sozinha, depois da loja, e um "sim" repetido não adianta nem duplica': [{ CHAVE_PIX: 'loja@exemplo.com', AVISAR_MS: '60000' }, async t => {
    const codigos = () => t.saiu.filter(m => m.interactive);
    await fechar(t); const p = await t.pega('/bot/pedido');
    const n = t.claude.length; await t.meta('sim'); await espera(1200); assert.equal(t.claude.length, n); // nem resposta, nem IA
    assert(!t.disse('pedido anotado')); assert.equal(codigos().length, 0);
    await t.pc([{ id: p.id, status: 200, corpo: {} }]); await ate(() => codigos().length, 'código');
    const cartao = codigos()[0].interactive, x = cartao.action.parameters;
    assert.equal(cartao.type, 'order_details'); assert.deepEqual(x.total_amount, { value: 3200, offset: 100 }); assert.match(x.reference_id, /^[\w.-]{1,60}$/);
    const dado = x.payment_settings[0].pix_dynamic_code; assert(dado.code.includes('540532.00')); assert.equal(dado.key_type, 'EMAIL'); assert.equal(dado.key, 'loja@exemplo.com'); assert(t.saiu.indexOf(t.disse('pedido anotado')) < t.saiu.indexOf(codigos()[0]));
    t.respostas.push(R({ resposta: 'Por nada!', clienteConfirmou: true })); await t.meta('obrigado'); await ate(() => t.disse('Por nada!'), 'resposta'); await espera(300); assert.equal(codigos().length, 1);
  }],
  'cobrança Pix: se a Meta recusa o cartão, o código vai em texto, uma vez': [{ CHAVE_PIX: 'loja@exemplo.com' }, async t => {
    const codigos = () => t.saiu.filter(m => m.text?.body.startsWith('000201')), cartoes = () => t.saiu.filter(m => m.interactive);
    t.pixRecusa = true; await t.meta('#pix'); await ate(() => t.disse('Cobrança de teste'), 'nota'); assert.equal(codigos().length, 1); assert(codigos()[0].text.body.includes('54040.01')); assert(t.disse('erro 131009'));
    // Aceita na hora, mas avisa depois que não chegou.
    t.pixRecusa = false; await t.meta('#pix'); await ate(() => cartoes().length, 'cartão'); await espera(200); assert.equal(codigos().length, 1);
    const id = 'wamid.' + (t.saiu.indexOf(cartoes()[0]) + 1), corpo = JSON.stringify({ entry: [{ changes: [{ value: { metadata: { phone_number_id: NUM }, statuses: [{ id, status: 'failed', recipient_id: FONE, errors: [{ code: 2040 }] }] } }] }] });
    for (let i = 0; i < 2; i++) assert.equal((await t.mf.dispatchFetch('https://bot.test/', { method: 'POST', body: corpo, headers: { 'x-hub-signature-256': 'sha256=' + crypto.createHmac('sha256', 's').update(corpo).digest('hex') } })).status, 200);
    await ate(() => codigos().length === 2, 'código em texto'); await espera(300); assert.equal(codigos().length, 2); assert.equal(t.claude.length, 0);
  }],
  '#pix sem chave avisa': async t => { await t.meta('#pix'); await ate(() => t.disse('chave Pix está vazia'), 'nota'); assert(!t.saiu.some(m => m.interactive)); },
  'app: comprovante abre com a chave, e encerrar tira a conversa': async t => {
    t.respostas.push(R({ resposta: 'Vi!' })); await t.meta({ type: 'image', image: { id: 'foto1', mime_type: 'image/jpeg' } }, { id: 'wamid.1=' });
    await ate(() => t.disse('Vi!'), 'resposta'); const v = await t.conversa(); assert.equal(v.msgs[0].midia, 'image/jpeg'); assert(!JSON.stringify(v).includes('foto1'));
    const url = `https://bot.test/comanda/midia?conversa=${encodeURIComponent(v.nome)}&id=${encodeURIComponent(v.msgs[0].id)}`;
    assert.equal((await t.mf.dispatchFetch(url)).status, 401);
    const r = await t.mf.dispatchFetch(url, { headers: { authorization: 'Bearer c' } }); assert.equal(r.headers.get('content-type'), 'image/jpeg'); assert.equal(await r.text(), 'ogg');
    assert.equal((await t.mf.dispatchFetch(url + 'x', { headers: { authorization: 'Bearer c' } })).status, 404);
    const { ate: n } = (await t.app()).conversas; assert.equal((await t.mandar('nova')).ok, true);
    assert.equal((await t.app({ conversas: { desde: n } })).conversas.lista[0].apagada, true); assert.deepEqual((await t.app()).conversas.lista, []);
  },
  '#pedido testa a ligação com a loja sem usar a IA': [{ ANTHROPIC_API_KEY: '' }, async t => {
    await t.meta('#pedido'); const p = await t.pega('/bot/pedido');
    assert.equal(p.corpo.telefone, PARA); assert.equal(p.corpo.total, 2300); assert.equal(p.corpo.pedido.cliente, 'TESTE DO BOT');
    assert(!t.disse('A comanda recebeu'));
    await t.pc([{ id: p.id, status: 200, corpo: { estado: 'conferir' } }]); await ate(() => t.disse('A comanda recebeu'), 'recebido');
    const q = await t.pega('/bot/pedido?id='); await t.pc([{ id: q.id, status: 200, corpo: { estado: 'confirmado' } }]);
    await ate(() => t.disse('Pedido confirmado'), 'confirmado'); assert.equal(t.claude.length, 0);
    await t.meta('#PEDIDO'); const o = await ate(async () => (await t.pc()).find(x => x.metodo === 'POST'), 'outro'); assert.notEqual(o.corpo.pedidoId, p.corpo.pedidoId);
  }],
  'fora do modo de teste, #pedido é conversa comum': [{ MODO_TESTE: 'nao' }, async t => {
    t.respostas.push(R({ resposta: 'Oi', pedido: pedido({ itens: [] }) })); await t.meta('#pedido'); await ate(() => t.disse('Oi'), 'resposta');
    assert(!(await t.pc()).some(x => x.metodo === 'POST'));
  }],
  'número de clientes: sem avisos de teste, sem #nova e no horário da casa': [{ NUMEROS: NUM + ',222', NUMEROS_TESTE: NUM }, async t => {
    const nada = () => R({ resposta: 'Oi', atendente: 'pediu alguém', pedido: pedido({ itens: [] }) });
    t.respostas.push(nada(), nada()); await t.meta('#nova', { numero: '222' }); await ate(() => t.disse('Oi'), 'resposta'); await espera(400);
    assert(!t.saiu.some(m => m.text?.body.includes('[teste]'))); assert(!t.claude[0].system[1].text.includes('sexta-feira, 20:00'));
    await t.meta('#nova'); await ate(() => t.disse('[teste] Conversa nova'), 'número de teste');
  }],
  'Pix sem comprovante: um lembrete só, e nenhum para quem mandou': [{ CHAVE_PIX: 'a@b.co', LEMBRAR_MS: '1500' }, async t => {
    const recebe = async () => { await fechar(t); const p = await t.pega('/bot/pedido'); await t.pc([{ id: p.id, status: 200, corpo: { estado: 'conferir', numero: 7 } }]); await ate(() => t.disse('pedido anotado'), 'anotado'); };
    const lembretes = () => t.saiu.filter(m => m.text?.body.includes('só falta o comprovante')).length;
    await recebe(); await ate(() => lembretes(), 'lembrete', 5000); await espera(2000); assert.equal(lembretes(), 1);
    t.saiu.length = 0; await t.meta('#nova'); await recebe(); await t.meta({ type: 'image', image: { id: 'f', mime_type: 'image/jpeg' } });
    await ate(() => t.disse('confere o comprovante'), 'recebi'); await espera(2200); assert.equal(lembretes(), 0);
  }],
  'IA local: só com a chave, responde pelo computador e não usa o Claude': [{ IA_KEY: 'i' }, async t => {
    const ligar = chave => t.mf.dispatchFetch('https://bot.test/ia', { headers: { upgrade: 'websocket', authorization: 'Bearer ' + chave } });
    assert.equal((await ligar('x')).status, 401);
    const ws = (await ligar('i')).webSocket, perguntas = []; ws.accept();
    ws.addEventListener('message', ({ data }) => { const p = JSON.parse(data); perguntas.push(p); ws.send(JSON.stringify({ id: p.id, texto: JSON.stringify(R({ clienteConfirmou: perguntas.length > 1 })) })); });
    await t.meta('uma calabresa G'); await ate(() => t.disse('Total: R$ 32,00'), 'comanda');
    assert(perguntas[0].fixas.includes('CARDÁPIO')); assert(perguntas[0].agora.includes('Está aberto')); assert.equal(perguntas[0].mensagens.at(-1).role, 'user'); assert(perguntas[0].formato.properties.pedido);
    await t.meta('sim'); assert((await t.pega('/bot/pedido')).corpo.total === 3200);
    assert.equal(t.claude.length, 0);
    ws.close();
  }],
  'IA local com resposta curta: só o que mudou, e o resto do pedido continua': [{ IA_KEY: 'i', RESPOSTA_CURTA: 'sim' }, async t => {
    const ws = (await t.mf.dispatchFetch('https://bot.test/ia', { headers: { upgrade: 'websocket', authorization: 'Bearer i' } })).webSocket, perguntas = []; ws.accept();
    const curtas = [{ pedido: pedido({ itens: [{ nome: 'Calabresa', categoria: 'Pizzas', tamanho: 'G', qtd: 1 }] }), resposta: 'Anotei!' }, { pedido: { pagamento: 'cartao' }, resposta: 'Troquei!', atencao: 'Está com pressa.' }];
    ws.addEventListener('message', ({ data }) => { const p = JSON.parse(data); ws.send(JSON.stringify({ id: p.id, ms: 1, texto: JSON.stringify({ clienteConfirmou: false, atendente: null, cardapio: '', ...curtas[perguntas.push(p) - 1] }) })); });
    await t.meta('uma calabresa G'); await ate(() => t.disse('Total: R$ 32,00'), 'comanda');
    assert(!perguntas[0].fixas.includes('"resumo"')); assert(perguntas[0].formato.properties.pedido.required.includes('itens'));
    await t.meta('melhor no cartão, e estou com pressa'); const { corpo } = await t.pega('/bot/pedido'); // sem outro "sim"
    assert.deepEqual(perguntas[1].formato.properties.pedido.required, []); 
    assert.equal(corpo.total, 3300); assert.equal(corpo.pedido.endereco, 'Rua 9, 120');
    assert(corpo.resumo.includes('1x Pizza Calabresa (G)')); assert(corpo.resumo.includes('Está com pressa.'));
    ws.close();
  }],
  'IA local: mensagem nova cancela a pergunta antiga, e uma ponte antiga não recebe o cancelamento': [{ IA_KEY: 'i' }, async t => {
    for (const nova of [false, true]) {
      const ws = (await t.mf.dispatchFetch('https://bot.test/ia', { headers: { upgrade: 'websocket', authorization: 'Bearer i' } })).webSocket, veio = []; ws.accept();
      ws.addEventListener('message', ({ data }) => veio.push(JSON.parse(data)));
      if (nova) ws.send(JSON.stringify({ aceita: 'cancelar' }));
      t.saiu.length = 0; await t.meta('#nova'); await t.meta('uma calabresa G');
      const velha = await ate(() => veio.find(p => p.mensagens), 'primeira pergunta');
      await t.meta('com muito queijo'); // a primeira nunca é respondida
      const outra = await ate(() => veio.find(p => p.mensagens && p.id !== velha.id), 'segunda pergunta', 3000);
      assert.deepEqual(veio.filter(p => p.cancela).map(p => p.cancela), nova ? [velha.id] : []);
      assert(JSON.stringify(outra.mensagens).includes('queijo'));
      ws.send(JSON.stringify({ id: outra.id, texto: JSON.stringify(R()) })); await ate(() => t.disse('Total: R$ 32,00'), 'comanda');
      ws.close(); await espera(100);
    }
  }],
  'IA local pensa durante a pausa: resposta só no fim dela, com o cadastro, e pedaços viram uma resposta': [{ IA_KEY: 'i', PENSAR_CEDO: 'sim', JUNTAR_MS: '2000', CEDO_MS: '200' }, async t => {
    const ws = (await t.mf.dispatchFetch('https://bot.test/ia', { headers: { upgrade: 'websocket', authorization: 'Bearer i' } })).webSocket, veio = []; ws.accept();
    ws.addEventListener('message', ({ data }) => { const p = JSON.parse(data); if (!p.mensagens) return; veio.push({ ...p, em: Date.now() }); ws.send(JSON.stringify({ id: p.id, texto: JSON.stringify(R()) })); });
    await t.meta('quero uma calabresa G'); const t0 = Date.now();
    const cli = await t.pega('/bot/cliente'); assert.equal(veio.length, 0); // sem o cadastro ainda não pergunta
    await t.pc([{ id: cli.id, status: 200, corpo: { endereco: 'Rua 77, 7', referencia: '', bairro: '' } }]);
    await ate(() => veio.length === 1, 'pergunta na pausa', 1200); assert(Date.now() - t0 < 1700); assert(JSON.stringify(veio[0]).includes('Rua 77, 7'));
    await espera(300); assert.equal(t.saiu.length, 0); // a resposta já existe, mas o cliente ainda pode escrever
    await t.meta('com borda não, só ela'); const t1 = Date.now();
    await ate(() => t.disse('Total: R$ 32,00'), 'comanda'); assert(Date.now() - t1 >= 1800);
    assert.equal(veio.length, 2); assert(veio[1].em - t1 < 1200); assert(JSON.stringify(veio[1].mensagens).includes('só ela')); assert.equal(t.saiu.filter(m => m.text?.body.includes('Total')).length, 1);
    ws.close();
  }],
  'IA local ocupada: não começa cedo': [{ IA_KEY: 'i', PENSAR_CEDO: 'sim', JUNTAR_MS: '1500', CEDO_MS: '100', COMANDA_KEY: '' }, async t => {
    const ws = (await t.mf.dispatchFetch('https://bot.test/ia', { headers: { upgrade: 'websocket', authorization: 'Bearer i' } })).webSocket, veio = []; ws.accept();
    ws.addEventListener('message', ({ data }) => { const p = JSON.parse(data); if (p.mensagens) veio.push(Date.now()); });
    const outro = t.mf.dispatchFetch('https://bot.test/', await t.pedidoDe('558899991111', 'uma mista M')); await outro; await ate(() => veio.length === 1, 'primeiro cliente');
    const t0 = Date.now(); await t.meta('uma calabresa G'); await ate(() => veio.length === 2, 'segundo cliente'); assert(veio[1] - t0 >= 1400);
    ws.close();
  }],
  '"digitando..." não segura a IA e nunca sai depois da resposta': async t => {
    t.lida = 1500; t.respostas.push(R({ resposta: 'Anotei!' })); const t0 = Date.now(); await t.meta('uma calabresa G');
    await ate(() => t.claude.length === 1, 'pergunta à IA'); assert(Date.now() - t0 < 1400); assert.equal(t.saiu.length, 0);
    await ate(() => t.disse('Anotei!'), 'resposta'); assert(t.lidaEm);
  },
  'IA local caiu e voltou: o bot continua sozinho, a não ser que alguém tenha assumido': [{ IA_KEY: 'i', VOLTAR_MS: '1200' }, async t => {
    const ligar = async texto => { const ws = (await t.mf.dispatchFetch('https://bot.test/ia', { headers: { upgrade: 'websocket', authorization: 'Bearer i' } })).webSocket; ws.accept(); ws.n = 0;
      ws.addEventListener('message', ({ data }) => { ws.n++; const p = JSON.parse(data); ws.send(JSON.stringify({ id: p.id, ...(texto ? { texto: JSON.stringify(R({ resposta: texto })) } : { erro: 'quebrou' }) })); }); return ws; };
    await t.meta('uma calabresa G'); await ate(() => t.disse('Vou chamar uma pessoa'), 'pessoa', 20000);
    const ws = await ligar('Voltei!'); await ate(() => t.disse('Voltei!'), 'volta sozinho', 6000);
    assert.equal((await t.conversa()).estado, 'bot'); assert.equal(t.saiu.filter(m => m.text?.body.includes('Vou chamar uma pessoa')).length, 1);
    ws.close(); await espera(200); await t.meta('#nova'); t.saiu.length = 0; await t.meta('quero pizza'); await ate(() => t.disse('Vou chamar uma pessoa'), 'pessoa de novo', 20000);
    await t.mandar('assumir'); const w2 = await ligar('Não era para eu falar'); await espera(2500); assert(!t.disse('Não era para eu falar')); w2.close();
  }],
  'IA local ligada mas com defeito: não fica avisando o cliente sem parar': [{ IA_KEY: 'i', VOLTAR_MS: '300' }, async t => {
    const ws = (await t.mf.dispatchFetch('https://bot.test/ia', { headers: { upgrade: 'websocket', authorization: 'Bearer i' } })).webSocket; ws.accept(); let n = 0;
    ws.addEventListener('message', ({ data }) => { n++; ws.send(JSON.stringify({ id: JSON.parse(data).id, erro: 'quebrou' })); });
    await t.meta('quero pizza'); await ate(() => n >= 6, 'segunda rodada', 40000); await espera(1500);
    assert.equal(n, 6); assert.equal(t.saiu.filter(m => m.text?.body.includes('Vou chamar uma pessoa')).length, 1); ws.close();
  }],
  'fechado e com o computador desligado: diz o horário uma vez, sem chamar ninguém': [{ IA_KEY: 'i' }, async t => {
    await t.app({ casa: { falta: '', pix: '', horario: '', tempo: '', extra: '', taxaCartao: 100, dia: 'sexta-feira', hora: '15:00' } });
    await t.meta('quero uma pizza'); await ate(() => t.disse('Agora estamos fechados'), 'fechado'); assert(!t.disse('chamar uma pessoa')); assert.equal((await t.conversa()).estado, 'bot');
    await t.meta('tá bom'); await espera(900); assert.equal(t.saiu.filter(m => m.text?.body.includes('Agora estamos fechados')).length, 1);
  }],
  'dia sem abrir (FECHADO_EM): avisa e não anota, mesmo com a IA ligada': [{ IA_KEY: 'i', MODO_TESTE: 'nao', FECHADO_EM: '2020-01-01, ' + new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Fortaleza' }).format(new Date()) }, async t => {
    const ws = (await t.mf.dispatchFetch('https://bot.test/ia', { headers: { upgrade: 'websocket', authorization: 'Bearer i' } })).webSocket; ws.accept(); const vistas = [];
    ws.addEventListener('message', ({ data }) => { const p = JSON.parse(data); vistas.push(p); ws.send(JSON.stringify({ id: p.id, texto: JSON.stringify(R({ clienteConfirmou: true })) })); });
    const avisos = () => t.saiu.filter(m => m.text?.body.includes('Hoje a pizzaria está fechada')).length;
    await t.meta('uma calabresa G, rua 9 120, pix'); await ate(() => avisos(), 'fechado'); assert.equal(vistas.length, 0);
    await t.meta('mas anota aí'); await ate(() => avisos() === 2, 'de novo'); assert(vistas[0].agora.includes('HOJE A PIZZARIA NÃO ABRE')); assert(!(await t.pc()).some(x => x.caminho === '/bot/pedido')); ws.close();
  }],
  'botão "Hoje não abre": avisa e não anota, com o computador desligado; desfeito, volta a atender': [{ IA_KEY: 'i', MODO_TESTE: 'nao', CONVERSAS_SENHA: 'senha-de-teste-1' }, async t => {
    const url = 'https://bot.test/conversas/api/', cookie = (await t.mf.dispatchFetch(url + 'entrar', { method: 'POST', body: '{"senha":"senha-de-teste-1"}' })).headers.get('set-cookie').split(';')[0];
    const marca = async (fechado, h = { cookie }) => (await t.mf.dispatchFetch(url + 'hoje', { method: 'POST', body: JSON.stringify({ fechado }), headers: { origin: 'https://bot.test', ...h } })).status;
    const vejo = async () => (await (await t.mf.dispatchFetch(url + 'lista', { headers: { cookie } })).json()).fechadoHoje;
    assert.equal(await vejo(), false); assert.equal(await marca(true, {}), 401); assert.equal(await marca('sim'), 400); assert.equal(await vejo(), false);
    assert.equal(await marca(true), 200); assert.equal(await vejo(), true);
    await t.meta('uma calabresa G, rua 9 120, pix'); await ate(() => t.disse('Hoje a pizzaria está fechada'), 'fechado'); assert(!t.disse('chamar uma pessoa'));
    assert.equal(await marca(false), 200); assert.equal(await vejo(), false);
    const ws = (await t.mf.dispatchFetch('https://bot.test/ia', { headers: { upgrade: 'websocket', authorization: 'Bearer i' } })).webSocket; ws.accept(); const vistas = [];
    ws.addEventListener('message', ({ data }) => { const p = JSON.parse(data); vistas.push(p); ws.send(JSON.stringify({ id: p.id, texto: JSON.stringify(R()) })); });
    await t.meta('e agora, dá para pedir uma calabresa G?'); await ate(() => vistas.length, 'IA'); assert(!vistas[0].agora.includes('HOJE A PIZZARIA NÃO ABRE')); ws.close();
  }],
  'botão "vai abrir" vale mais que o FECHADO_EM de hoje': [{ CONVERSAS_SENHA: 'senha-de-teste-1', FECHADO_EM: new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Fortaleza' }).format(new Date()) }, async t => {
    const url = 'https://bot.test/conversas/api/', cookie = (await t.mf.dispatchFetch(url + 'entrar', { method: 'POST', body: '{"senha":"senha-de-teste-1"}' })).headers.get('set-cookie').split(';')[0];
    const vejo = async () => (await (await t.mf.dispatchFetch(url + 'lista', { headers: { cookie } })).json()).fechadoHoje;
    assert.equal(await vejo(), true); await t.mf.dispatchFetch(url + 'hoje', { method: 'POST', body: '{"fechado":false}', headers: { cookie, origin: 'https://bot.test' } }); assert.equal(await vejo(), false);
  }],
  'joinha na comanda vale como sim; em outra mensagem não': async t => {
    const joinha = () => t.meta({ type: 'reaction', reaction: { message_id: 'x', emoji: '👍' } });
    t.respostas.push(R({ resposta: 'Qual tamanho?', pedido: pedido({ itens: [] }) }), R());
    await t.meta('uma calabresa'); await ate(() => t.disse('Qual tamanho?'), 'pergunta'); await joinha(); await espera(700); assert.equal(t.claude.length, 1);
    await t.meta('G'); await ate(() => t.disse('Total: R$ 32,00'), 'comanda'); await joinha(); assert.equal((await t.pega('/bot/pedido')).corpo.total, 3200);
  },
  'IA local desligada: tenta de novo e chama uma pessoa': [{ IA_KEY: 'i' }, async t => {
    await t.meta('quero pedir'); await ate(() => t.disse('Vou chamar uma pessoa'), 'pessoa', 20000);
    await ate(async () => (await t.conversa()).motivo === 'A IA local está desligada.', 'motivo no app'); // a cópia para o app sai logo depois do envio
    assert.equal(t.claude.length, 0);
  }],
  'avisa o computador da loja na hora, só com a chave e sem dados': async t => {
    const ligar = chave => t.mf.dispatchFetch('https://bot.test/comanda/avisos', { headers: { upgrade: 'websocket', authorization: 'Bearer ' + chave } });
    assert.equal((await ligar('x')).status, 401);
    assert.equal((await t.mf.dispatchFetch('https://bot.test/comanda/avisos', { headers: { authorization: 'Bearer c' } })).status, 426);
    const ws = (await ligar('c')).webSocket, avisos = []; ws.accept(); ws.addEventListener('message', e => avisos.push(e.data));
    await fechar(t);
    const p = await ate(async () => { const n = avisos.length; await espera(30); return n && (await t.pc()).find(x => x.caminho === '/bot/pedido'); }, 'pedido avisado');
    assert.deepEqual([...new Set(avisos)], ['novo']);
    // A comanda conta a situação sem o bot perguntar.
    await t.pc([{ id: p.id, status: 200, corpo: { estado: 'conferir' } }, { id: 'situacao:' + p.corpo.pedidoId, status: 200, corpo: { estado: 'confirmado' } }]);
    await ate(() => t.disse('Pedido confirmado'), 'confirmado');
    ws.close(); await espera(100); await t.meta('oi'); await ate(async () => (await t.app()).conversas.lista.length, 'segue sem a ligação');
  },
  'app Conversas: só abre com a senha, e lê tudo': [{ CONVERSAS_SENHA: 'senha-de-teste-1' }, async t => {
    const api = (rota, { cookie = '', corpo, ip = '1.1.1.1' } = {}) => t.mf.dispatchFetch('https://bot.test/conversas/api/' + rota, { method: corpo ? 'POST' : 'GET', ...(corpo && { body: JSON.stringify(corpo) }), headers: { cookie, 'cf-connecting-ip': ip } });
    t.respostas.push(R({ resposta: 'Vi!', pedido: pedido({ itens: [] }) }));
    await t.meta({ type: 'image', image: { id: 'foto1', mime_type: 'image/svg+xml' } }); await ate(() => t.disse('Vi!'), 'resposta');
    assert.equal((await api('lista')).status, 401); assert.equal((await api('arquivo?conversa=x&id=y')).status, 401);
    assert.equal((await api('entrar', { corpo: { senha: 'errada' } })).status, 401); assert.equal((await api('entrar', { corpo: {} })).status, 401);
    const r = await api('entrar', { corpo: { senha: 'senha-de-teste-1' } }), posto = r.headers.get('set-cookie'), cookie = posto.split(';')[0];
    assert.equal(r.status, 200); for (const x of ['HttpOnly', 'Secure', 'SameSite=Strict', 'Path=/conversas']) assert(posto.includes(x));
    const v = await (await api('lista?desde=0', { cookie })).json(); assert.equal(v.lista[0].fone, PARA); assert(v.lista[0].msgs.some(m => m.texto === 'Vi!'));
    assert.deepEqual((await (await api('lista?desde=' + v.ate, { cookie })).json()).lista, []);
    // Um arquivo que poderia rodar código nunca abre na tela.
    const a = await api(`arquivo?conversa=${encodeURIComponent(v.lista[0].nome)}&id=${v.lista[0].msgs[0].id}`, { cookie });
    assert.equal(a.status, 200); assert.equal(a.headers.get('content-type'), 'application/octet-stream'); assert.equal(a.headers.get('content-disposition'), 'attachment');
    // Validade esticada, assinatura trocada e escrita não passam.
    const [, ate_, sinal] = cookie.match(/=(\d+)\.(.+)/);
    assert.equal((await api('lista', { cookie: `conversas=${Number(ate_) + 1}.${sinal}` })).status, 401); assert.equal((await api('lista', { cookie: `conversas=${ate_}.${'0'.repeat(64)}` })).status, 401);
    assert.equal((await api('lista', { cookie, corpo: {} })).status, 403);
    for (let i = 0; i < 10; i++) assert.equal((await api('entrar', { corpo: { senha: 'x' }, ip: '2.2.2.2' })).status, 401);
    assert.equal((await api('entrar', { corpo: { senha: 'senha-de-teste-1' }, ip: '2.2.2.2' })).status, 429);
    assert.equal((await api('entrar', { corpo: { senha: 'senha-de-teste-1' }, ip: '3.3.3.3' })).status, 200);
  }],
  'app Conversas: fica sabendo na hora, só com a senha e sem dados': [{ CONVERSAS_SENHA: 'senha-de-teste-1' }, async t => {
    const cookie = (await t.mf.dispatchFetch('https://bot.test/conversas/api/entrar', { method: 'POST', body: JSON.stringify({ senha: 'senha-de-teste-1' }) })).headers.get('set-cookie').split(';')[0];
    const ligar = h => t.mf.dispatchFetch('https://bot.test/conversas/api/avisos', { headers: { upgrade: 'websocket', origin: 'https://bot.test', cookie, ...h } });
    assert.equal((await ligar({ cookie: '' })).status, 401); assert.equal((await ligar({ origin: 'https://outro.test' })).status, 403);
    assert.equal((await t.mf.dispatchFetch('https://bot.test/conversas/api/avisos', { headers: { cookie } })).status, 426);
    const escutar = r => { const ws = r.webSocket, l = []; ws.accept(); ws.addEventListener('message', e => l.push(e.data)); return l; };
    const app = escutar(await ligar({})), pc = escutar(await t.mf.dispatchFetch('https://bot.test/comanda/avisos', { headers: { upgrade: 'websocket', authorization: 'Bearer c' } }));
    await t.meta('oi'); await ate(() => app.length && pc.length, 'avisados');
    await fechar(t); await t.pega('/bot/pedido'); await espera(200);
    assert.deepEqual([...new Set([...app, ...pc])], ['novo']); assert(pc.length > app.length); // tarefa da comanda não acorda o app
  }],
  'app Conversas: assumir, responder uma vez só e devolver ao bot': [{ CONVERSAS_SENHA: 'senha-de-teste-1' }, async t => {
    t.respostas.push(R({ resposta: 'Oi!', pedido: pedido({ itens: [] }) }));
    await t.meta('quero pedir'); await ate(() => t.disse('Oi!'), 'bot');
    const url = 'https://bot.test/conversas/api/', conversa = `${NUM}:${PARA}`;
    const cookie = (await t.mf.dispatchFetch(url + 'entrar', { method: 'POST', body: '{"senha":"senha-de-teste-1"}' })).headers.get('set-cookie').split(';')[0];
    const manda = async (c, h = {}) => { const r = await t.mf.dispatchFetch(url + 'comando', { method: 'POST', body: JSON.stringify({ conversa, ...c }), headers: { cookie, origin: 'https://bot.test', ...h } }); return [r.status, (await r.json()).erro]; };
    assert.equal((await manda({ id: 'comando-0', tipo: 'assumir' }, { cookie: '' }))[0], 401);
    assert.equal((await manda({ id: 'comando-0', tipo: 'assumir' }, { origin: 'https://outro.test' }))[0], 403);
    assert.equal((await manda({ id: 'comando-0', tipo: 'nova' }))[0], 400);
    const cedo = await manda({ id: 'comando-1', tipo: 'responder', texto: 'cedo' }); assert.equal(cedo[0], 409); assert(cedo[1].includes('Assumir'));
    assert.equal((await manda({ id: 'comando-2', tipo: 'assumir' }))[0], 200);
    for (let i = 0; i < 2; i++) assert.equal((await manda({ id: 'comando-3', tipo: 'responder', texto: 'Aqui é o Levy' }))[0], 200);
    await ate(() => t.disse('Aqui é o Levy'), 'resposta'); await espera(400);
    assert.equal(t.saiu.filter(m => m.text?.body === 'Aqui é o Levy').length, 1); assert(!t.disse('cedo'));
    assert.equal((await manda({ id: 'comando-4', tipo: 'devolver' }))[0], 200); assert.equal((await t.conversa()).estado, 'bot');
  }],
  'app Conversas: guarda tudo sem prazo, toca o áudio e apaga quando pedem': [{ CONVERSAS_SENHA: 'senha-de-teste-1' }, async t => {
    const url = 'https://bot.test/conversas/api/', conversa = `${NUM}:${PARA}`;
    const cookie = (await t.mf.dispatchFetch(url + 'entrar', { method: 'POST', body: '{"senha":"senha-de-teste-1"}' })).headers.get('set-cookie').split(';')[0];
    const pede = (rota, h = {}) => t.mf.dispatchFetch(url + rota, { headers: { cookie, ...h } }), le = async rota => (await pede(rota)).json();
    const apaga = (h = {}) => t.mf.dispatchFetch(url + 'apagar', { method: 'POST', body: JSON.stringify({ conversa }), headers: { cookie, origin: 'https://bot.test', ...h } });
    assert.equal((await t.mf.dispatchFetch(url + 'historico')).status, 401);
    t.respostas.push(R({ resposta: 'Primeira', pedido: pedido({ itens: [] }) }), R({ resposta: 'Segunda', pedido: pedido({ itens: [] }) }));
    await t.meta(audio); await ate(() => t.disse('Primeira'), 'primeira');
    const [viva] = (await le('historico')).lista, som = viva.msgs[0]; assert(som.audio); assert(som.texto.startsWith('[Áudio] quero'));
    const arquivo = `arquivo?conversa=${encodeURIComponent(conversa)}&id=${som.id}`;
    await espera(1500); t.audioFalha = true; // guardado aqui: não depende mais da Meta
    let r = await pede(arquivo); assert.equal(r.status, 200); assert.equal(r.headers.get('content-type'), 'audio/ogg'); assert.equal(await r.text(), 'ogg');
    r = await pede(arquivo, { range: 'bytes=0-1' }); assert.equal(r.status, 206); assert.equal(r.headers.get('content-range'), 'bytes 0-1/3'); assert.equal(await r.text(), 'og');
    assert.equal((await pede(arquivo, { range: 'bytes=9-' })).status, 416);
    // Outra conversa não apaga a primeira.
    await t.meta('#nova'); await t.meta('quero pedir de novo'); await ate(() => t.disse('Segunda'), 'segunda'); await espera(300);
    const { lista } = await le('historico'); assert.equal(lista.length, 1); assert(lista[0].msgs.some(m => m.texto === 'Segunda')); assert(!lista[0].msgs.some(m => m.texto === 'Primeira'));
    const agora = Date.now(), dia = await le(`dia?de=${agora - 3600_000}&ate=${agora + 3600_000}`); assert.equal(dia.lista.length, 1); assert.equal(dia.lista[0].hid, lista[0].hid);
    assert.deepEqual((await le(`dia?de=${agora - 90_000_000}&ate=${agora - 7200_000}`)).lista, []); assert((await le('dia?de=1&ate=9e15')).erro);
    const velhas = await le(`anteriores?conversa=${conversa}&antes=${lista[0].inicio}`); assert.equal(velhas.lista.length, 1); assert.equal(velhas.mais, false); assert(velhas.lista[0].msgs.some(m => m.texto === 'Primeira'));
    const achou = (await le('historico?q=CALABRESA')).lista; assert.equal(achou.length, 1); assert.equal(achou[0].achada, velhas.lista[0].inicio);
    assert.equal((await le('historico?q=99999-0000')).lista.length, 1); assert.equal((await le('historico?q=lasanha')).lista.length, 0);
    // Encerrar pelo app da comanda tira de lá, mas não do histórico.
    assert.equal((await t.mandar('nova', '')).ok, true); assert.equal((await le('historico')).lista.length, 1);
    assert.equal((await apaga({ origin: 'https://outro.test' })).status, 403); assert.equal((await apaga({ cookie: '' })).status, 401);
    assert.equal((await apaga()).status, 200);
    assert.deepEqual((await le('historico')).lista, []); assert.deepEqual((await le(`anteriores?conversa=${conversa}&antes=9e15`)).lista, []); assert.equal((await pede(arquivo)).status, 404);
  }],
  'app Conversas: confirma o pedido uma vez só, na versão que a pessoa viu': [{ CONVERSAS_SENHA: 'senha-de-teste-1' }, async t => {
    const url = 'https://bot.test/conversas/api/', conversa = `${NUM}:${PARA}`;
    const cookie = (await t.mf.dispatchFetch(url + 'entrar', { method: 'POST', body: '{"senha":"senha-de-teste-1"}' })).headers.get('set-cookie').split(';')[0];
    const manda = async (tipo, versao) => { const r = await t.mf.dispatchFetch(url + 'comando', { method: 'POST', body: JSON.stringify({ conversa, id: 'decide-' + ++t.seq, tipo, versao }), headers: { cookie, origin: 'https://bot.test' } }); return [r.status, (await r.json()).erro ?? '']; };
    const vejo = async () => { const r = await (await t.mf.dispatchFetch(url + 'lista?desde=0', { headers: { cookie } })).json(); return { ...r.lista[0], loja: r.loja }; };
    const comanda = { linhas: [], pagamento: 'Pix' }, conferir = (versao, total) => ({ estado: 'conferir', numero: 7, total, versao, comanda });
    await fechar(t); const p = await t.pega('/bot/pedido'), id = p.corpo.pedidoId, situacao = 'situacao:' + id;
    assert.equal((await manda('confirmar', 1))[0], 409); // ainda não chegou à comanda
    await t.pc([{ id: p.id, status: 200, corpo: conferir(1, 3200) }]);
    let c = await vejo(); assert.equal(c.comanda.versao, 1); assert.equal(c.loja, true);
    // Mexeram na comanda: a versão antiga não vale mais.
    await t.pc([{ id: situacao, status: 200, corpo: conferir(2, 3500) }]); await ate(() => t.disse('pedido anotado'), 'anotado'); await espera(300);
    c = await vejo(); assert.equal(c.comanda.total, 3500); const { n } = c;
    await t.pc([{ id: situacao, status: 200, corpo: conferir(2, 3500) }]); assert.equal((await vejo()).n, n); // nada mudou: não grava
    assert((await manda('confirmar', 1))[1].includes('mudou'));
    assert.deepEqual(await Promise.all([manda('confirmar', 2), manda('confirmar', 2)]), [[200, ''], [200, '']]);
    assert.equal((await manda('recusar', 2))[0], 409); assert.equal((await vejo()).decisao, 'confirmar');
    const d = await t.pega('/bot/decisao'); assert.deepEqual(d.corpo, { pedidoId: id, acao: 'confirmar', versao: 2 });
    assert(!(await t.pc()).some(x => x.caminho === '/bot/decisao')); // um envio só
    // A resposta e o aviso da comanda chegam juntos: o cliente recebe uma mensagem só.
    const pronto = { status: 200, corpo: { estado: 'confirmado', numero: 7, total: 3500 } }, antes = t.saiu.length;
    await t.pc([{ id: d.id, ...pronto }, { id: situacao, ...pronto }]); await ate(() => t.saiu.length > antes, 'aviso ao cliente'); await espera(400);
    assert.equal(t.saiu.length, antes + 1); c = await vejo(); assert.equal(c.estado, 'cozinha'); assert.equal(c.decisao, undefined);
  }],
  'app Conversas: comanda que não aceita, recusa e comanda antiga': [{ CONVERSAS_SENHA: 'senha-de-teste-1' }, async t => {
    const url = 'https://bot.test/conversas/api/', conversa = `${NUM}:${PARA}`;
    const cookie = (await t.mf.dispatchFetch(url + 'entrar', { method: 'POST', body: '{"senha":"senha-de-teste-1"}' })).headers.get('set-cookie').split(';')[0];
    const manda = async (tipo, versao) => { const r = await t.mf.dispatchFetch(url + 'comando', { method: 'POST', body: JSON.stringify({ conversa, id: 'decide-' + ++t.seq, tipo, versao }), headers: { cookie, origin: 'https://bot.test' } }); return [r.status, (await r.json()).erro ?? '']; };
    const vejo = async () => { const r = await (await t.mf.dispatchFetch(url + 'lista?desde=0', { headers: { cookie } })).json(); return { ...r.lista[0], loja: r.loja }; };
    const comanda = { linhas: [], pagamento: 'Pix' }, conferir = (versao, total) => ({ estado: 'conferir', numero: 7, total, versao, comanda });
    await fechar(t); const p = await t.pega('/bot/pedido'), id = p.corpo.pedidoId, situacao = 'situacao:' + id;
    await t.pc([{ id: p.id, status: 200, corpo: { estado: 'conferir' } }]); assert.equal((await manda('confirmar', 0))[0], 409); // sem "versao", é a comanda antiga
    await t.pc([{ id: situacao, status: 200, corpo: conferir(1, 3200) }]);
    assert.equal((await manda('confirmar', 1))[0], 200); const d = await t.pega('/bot/decisao');
    await t.pc([{ id: d.id, status: 409, corpo: { ok: false, erros: ['O pedido mudou. Confira de novo'], ...conferir(2, 3300) } }]);
    let c = await vejo(); assert.equal(c.estado, 'conferir'); assert.equal(c.comanda.versao, 2); assert(c.avisoDecisao.includes('mudou'));
    assert.equal((await manda('recusar', 2))[0], 200); const e = await t.pega('/bot/decisao'); assert.equal(e.corpo.acao, 'recusar'); assert.notEqual(e.id, d.id);
    await t.pc([{ id: e.id, status: 200, corpo: { estado: 'recusado' } }]); c = await vejo(); assert.equal(c.estado, 'atendente');
  }],
  'app Conversas: com o computador da loja desligado, não confirma nem deixa para depois': [{ CONVERSAS_SENHA: 'senha-de-teste-1' }, async t => {
    const url = 'https://bot.test/conversas/api/', conversa = `${NUM}:${PARA}`;
    const cookie = (await t.mf.dispatchFetch(url + 'entrar', { method: 'POST', body: '{"senha":"senha-de-teste-1"}' })).headers.get('set-cookie').split(';')[0];
    const manda = async (tipo, versao) => { const r = await t.mf.dispatchFetch(url + 'comando', { method: 'POST', body: JSON.stringify({ conversa, id: 'decide-' + ++t.seq, tipo, versao }), headers: { cookie, origin: 'https://bot.test' } }); return [r.status, (await r.json()).erro ?? '']; };
    const vejo = async () => { const r = await (await t.mf.dispatchFetch(url + 'lista?desde=0', { headers: { cookie } })).json(); return { ...r.lista[0], loja: r.loja }; };
    const comanda = { linhas: [], pagamento: 'Pix' }, conferir = (versao, total) => ({ estado: 'conferir', numero: 7, total, versao, comanda });
    await fechar(t); const p = await t.pega('/bot/pedido'), id = p.corpo.pedidoId, situacao = 'situacao:' + id;
    await t.pc([{ id: p.id, status: 200, corpo: conferir(1, 3200) }]);
    // Desliga logo depois do toque: a confirmação vence sozinha.
    assert.equal((await manda('confirmar', 1))[0], 200);
    await espera(21_000); assert.equal((await vejo()).loja, false);
    await ate(async () => !(await vejo()).decisao, 'desistir', 25_000); assert((await vejo()).avisoDecisao.includes('não respondeu'));
    const r = await manda('confirmar', 1); assert.equal(r[0], 409); assert(r[1].includes('desligado'));
    assert(!(await t.pc()).some(x => x.caminho === '/bot/decisao')); assert.equal((await vejo()).estado, 'conferir');
  }],
  'app Conversas: marca pronto ou saiu na comanda, e o cliente recebe um aviso só': [{ CONVERSAS_SENHA: 'senha-de-teste-1' }, async t => {
    const url = 'https://bot.test/conversas/api/', conversa = `${NUM}:${PARA}`;
    const cookie = (await t.mf.dispatchFetch(url + 'entrar', { method: 'POST', body: '{"senha":"senha-de-teste-1"}' })).headers.get('set-cookie').split(';')[0];
    const anda = async pedido => { const r = await t.mf.dispatchFetch(url + 'comando', { method: 'POST', body: JSON.stringify({ conversa, id: 'andar-ped-' + ++t.seq, tipo: 'andar', pedido }), headers: { cookie, origin: 'https://bot.test' } }); return [r.status, (await r.json()).erro ?? '']; };
    const vejo = async () => (await (await t.mf.dispatchFetch(url + 'lista?desde=0', { headers: { cookie } })).json()).lista[0];
    await fechar(t); const p = await t.pega('/bot/pedido'), id = p.corpo.pedidoId, esta = (situacao, tipo = 'entrega') => ({ estado: situacao === 'cancelado' ? situacao : 'confirmado', numero: 7, total: 3200, tipo, situacao });
    await t.pc([{ id: p.id, status: 200, corpo: { estado: 'conferir', numero: 7, tipo: 'entrega', situacao: 'aberto' } }]); assert.equal((await vejo()).andamento, undefined); assert.equal((await anda(id))[0], 409);
    await t.pc([{ id: 'situacao:' + id, status: 200, corpo: esta('preparando') }]); await ate(() => t.disse('Pedido confirmado'), 'confirmado'); await espera(300);
    let [a] = (await vejo()).andamento; assert.deepEqual([a.id, a.numero, a.tipo, a.falta, a.indo], [id, 7, 'entrega', true, false]);
    // Mudaram para retirada no balcão: a comanda não aceita, e o app passa a mostrar o certo.
    assert.equal((await anda(id))[0], 200); let d = await t.pega('/bot/decisao'); assert.deepEqual(d.corpo, { pedidoId: id, acao: 'saiu' });
    await t.pc([{ id: d.id, status: 409, corpo: { ok: false, erros: ['O pedido mudou para retirada. Confira de novo'], ...esta('preparando', 'retirada') } }]);
    [a] = (await vejo()).andamento; assert(a.erro.includes('retirada')); assert.deepEqual([a.tipo, a.falta, a.indo], ['retirada', true, false]);
    // Dois toques, uma tarefa e um aviso. Vale também com uma pessoa atendendo.
    assert.equal((await t.mandar('assumir', '')).ok, true); const antes = t.saiu.length;
    assert.deepEqual((await Promise.all([anda(id), anda(id)])).map(r => r[0]), [200, 200]); assert.equal((await vejo()).andamento[0].indo, true);
    d = await t.pega('/bot/decisao'); assert.equal(d.corpo.acao, 'pronto'); assert(!(await t.pc()).some(x => x.caminho === '/bot/decisao'));
    await t.pc([{ id: 'aviso:' + id, status: 200, corpo: { em: Date.now(), numero: 7, tipo: 'retirada', situacao: 'pronto' } }, { id: 'andamento:' + id, status: 200, corpo: esta('pronto', 'retirada') }, { id: d.id, status: 200, corpo: esta('pronto', 'retirada') }]);
    await ate(() => t.disse('Seu pedido nº 7 está pronto!'), 'pronto'); await espera(400); assert.equal(t.saiu.length, antes + 1);
    let c = await vejo(); assert.equal(c.estado, 'atendente'); assert.deepEqual([c.andamento.length, c.andamento[0].falta, c.andamento[0].erro], [1, false, '']); assert.equal((await anda(id))[0], 409);
    // Mudou no app da comanda: aparece aqui sozinho. De um pedido desconhecido, nada.
    await t.pc([{ id: 'andamento:' + id, status: 200, corpo: esta('finalizado', 'retirada') }, { id: 'andamento:x', status: 200, corpo: esta('preparando') }]);
    c = await vejo(); assert.equal(c.andamento.length, 1); assert.equal(c.andamento[0].situacao, 'finalizado'); const { n } = c;
    await t.pc([{ id: 'andamento:' + id, status: 200, corpo: esta('finalizado', 'retirada') }]); assert.equal((await vejo()).n, n);
  }],
  'app Conversas: pronto com o computador desligado não fica para depois': [{ CONVERSAS_SENHA: 'senha-de-teste-1' }, async t => {
    const url = 'https://bot.test/conversas/api/', conversa = `${NUM}:${PARA}`;
    const cookie = (await t.mf.dispatchFetch(url + 'entrar', { method: 'POST', body: '{"senha":"senha-de-teste-1"}' })).headers.get('set-cookie').split(';')[0];
    const anda = async pedido => { const r = await t.mf.dispatchFetch(url + 'comando', { method: 'POST', body: JSON.stringify({ conversa, id: 'andar-ped-' + ++t.seq, tipo: 'andar', pedido }), headers: { cookie, origin: 'https://bot.test' } }); return [r.status, (await r.json()).erro ?? '']; };
    const vejo = async () => (await (await t.mf.dispatchFetch(url + 'lista?desde=0', { headers: { cookie } })).json()).lista[0];
    await fechar(t); const p = await t.pega('/bot/pedido'), id = p.corpo.pedidoId;
    await t.pc([{ id: p.id, status: 200, corpo: { estado: 'conferir', numero: 7 } }, { id: 'situacao:' + id, status: 200, corpo: { estado: 'confirmado', numero: 7, tipo: 'entrega', situacao: 'preparando' } }]);
    await ate(async () => (await vejo()).andamento, 'na cozinha'); assert.equal((await anda(id))[0], 200);
    await ate(async () => !(await vejo()).andamento[0].indo, 'desistir', 45_000); assert((await vejo()).andamento[0].erro.includes('não foi avisado'));
    const r = await anda(id); assert.equal(r[0], 409); assert(r[1].includes('desligado')); assert(!(await t.pc()).some(x => x.caminho === '/bot/decisao'));
  }],
  'app Conversas: avisa no celular quem espera uma pessoa, sem dados do cliente': [{ CONVERSAS_SENHA: 'senha-de-teste-1' }, async t => {
    const url = 'https://bot.test/conversas/api/', conversa = `${NUM}:${PARA}`;
    const cookie = (await t.mf.dispatchFetch(url + 'entrar', { method: 'POST', body: '{"senha":"senha-de-teste-1"}' })).headers.get('set-cookie').split(';')[0];
    const manda = async (rota, c, h = {}) => { const r = await t.mf.dispatchFetch(url + rota, { method: 'POST', body: JSON.stringify(c), headers: { cookie, origin: 'https://bot.test', ...h } }); return r.status; };
    const chave = (await (await t.mf.dispatchFetch(url + 'chave-avisos', { headers: { cookie } })).json()).chave;
    assert.equal(Buffer.from(chave, 'base64url').length, 65);
    const dele = crypto.createECDH('prime256v1'); dele.generateKeys(); const auth = crypto.randomBytes(16);
    const aparelho = { endpoint: 'https://web.push.apple.com/abc', keys: { p256dh: dele.getPublicKey('base64url'), auth: auth.toString('base64url') } };
    // Decifra como o celular faria (RFC 8291) e confere a assinatura (RFC 8292).
    const abrir = ({ corpo, h }) => {
      const sal = corpo.subarray(0, 16), dela = corpo.subarray(21, 86), hk = (k, s, i, n) => Buffer.from(crypto.hkdfSync('sha256', k, s, i, n));
      const base = hk(dele.computeSecret(dela), auth, Buffer.concat([Buffer.from('WebPush: info\0'), dele.getPublicKey(), dela]), 32);
      const d = crypto.createDecipheriv('aes-128-gcm', hk(base, sal, 'Content-Encoding: aes128gcm\0', 16), hk(base, sal, 'Content-Encoding: nonce\0', 12));
      d.setAuthTag(corpo.subarray(-16)); const claro = Buffer.concat([d.update(corpo.subarray(86, -16)), d.final()]); assert.equal(claro.at(-1), 2);
      const [, jwt, k] = h.authorization.match(/^vapid t=(.+), k=(.+)$/), [a, b, c] = jwt.split('.'), x = Buffer.from(k, 'base64url'); assert.equal(k, chave);
      const pub = crypto.createPublicKey({ format: 'jwk', key: { kty: 'EC', crv: 'P-256', x: x.subarray(1, 33).toString('base64url'), y: x.subarray(33).toString('base64url') } });
      assert(crypto.verify('sha256', Buffer.from(`${a}.${b}`), { key: pub, dsaEncoding: 'ieee-p1363' }, Buffer.from(c, 'base64url')));
      const j = JSON.parse(Buffer.from(b, 'base64url')); assert.equal(j.aud, 'https://web.push.apple.com'); assert.equal(j.sub, 'https://bot.test'); assert(j.exp > Date.now() / 1000 && j.exp < Date.now() / 1000 + 86400);
      assert(h.ttl && h.urgency === 'high' && /^[\w-]{1,32}$/.test(h.topic));
      return JSON.parse(claro.subarray(0, -1));
    };
    assert.equal(await manda('ligar-avisos', aparelho, { cookie: '' }), 401); assert.equal(await manda('ligar-avisos', aparelho, { origin: 'https://outro.test' }), 403);
    for (const endpoint of ['https://outro.test/x', 'http://web.push.apple.com/x', 'https://web.push.apple.com.outro.test/x']) assert.equal(await manda('ligar-avisos', { ...aparelho, endpoint }), 400);
    assert.equal(await manda('ligar-avisos', aparelho), 200); assert.equal(await manda('testar-avisos', aparelho), 200);
    assert.equal(abrir(t.avisos.shift()).titulo, 'Os avisos estão funcionando');
    // Com o bot atendendo, silêncio. Pedido a conferir, um aviso só.
    await fechar(t); const p = await t.pega('/bot/pedido'); assert.equal(t.avisos.length, 0);
    await t.pc([{ id: p.id, status: 200, corpo: { estado: 'conferir', numero: 7 } }]);
    await ate(() => t.avisos.length, 'aviso do pedido'); await espera(300); assert.equal(t.avisos.length, 1);
    const a = abrir(t.avisos.shift()); assert.equal(a.titulo, 'Pedido para confirmar'); assert.equal(a.conversa, conversa); assert(!/\d{4}|Rua|calabresa/i.test(a.titulo + a.texto));
    // Recusado na comanda: a conversa fica com uma pessoa.
    await t.pc([{ id: 'situacao:' + p.corpo.pedidoId, status: 200, corpo: { estado: 'recusado' } }]);
    await ate(() => t.avisos.length, 'aviso de pessoa'); assert.equal(abrir(t.avisos.shift()).titulo, 'Cliente esperando resposta');
    // Respondeu: "ok" não toca, pergunta toca.
    const diz = texto => manda('comando', { id: 'comando-' + ++t.seq + 'aa', conversa, tipo: 'responder', texto });
    assert.equal(await diz('Já vejo'), 200); await t.meta('ok, obrigado'); await espera(700); assert.equal(t.avisos.length, 0);
    await t.meta('e agora?'); await ate(() => t.avisos.length, 'pergunta'); assert.equal(abrir(t.avisos.shift()).tag, 'pessoa:' + conversa);
    // Aparelho que não existe mais sai da lista.
    t.pushStatus = 410; assert.equal(await manda('testar-avisos', aparelho), 410); t.avisos.length = 0; assert.equal(await manda('testar-avisos', aparelho), 410); assert.equal(t.avisos.length, 0);
    t.pushStatus = 201; assert.equal(await manda('ligar-avisos', aparelho), 200); assert.equal(await manda('desligar-avisos', aparelho), 200); assert.equal(await manda('testar-avisos', aparelho), 410);
  }],
  'computador ou IA parados com a pizzaria aberta: avisa o celular, e avisa quando volta': [{ CONVERSAS_SENHA: 'senha-de-teste-1', IA_KEY: 'i' }, async t => {
    const url = 'https://bot.test/conversas/api/', cookie = (await t.mf.dispatchFetch(url + 'entrar', { method: 'POST', body: '{"senha":"senha-de-teste-1"}' })).headers.get('set-cookie').split(';')[0];
    const dele = crypto.createECDH('prime256v1'); dele.generateKeys();
    const aparelho = { endpoint: 'https://web.push.apple.com/abc', keys: { p256dh: dele.getPublicKey('base64url'), auth: crypto.randomBytes(16).toString('base64url') } };
    const w = await t.mf.getWorker(), sexta = Date.parse('2027-01-01T19:00:00-03:00'); let min = 0;
    const passa = async (n, base = sexta) => { const antes = t.avisos.length; for (let i = 0; i < n; i++) await w.scheduled({ scheduledTime: new Date(base + min++ * 60_000), cron: '* * * * *' }); return t.avisos.length - antes; };
    const ligar = async () => { const ws = (await t.mf.dispatchFetch('https://bot.test/ia', { headers: { upgrade: 'websocket', authorization: 'Bearer i' } })).webSocket; ws.accept(); return ws; };
    assert.equal(await passa(4), 0); // ninguém ativou os avisos ainda
    assert.equal((await t.mf.dispatchFetch(url + 'ligar-avisos', { method: 'POST', body: JSON.stringify(aparelho), headers: { cookie, origin: 'https://bot.test' } })).status, 200);
    assert.equal(await passa(3), 1); // ativou com tudo parado: recebe logo, uma vez só
    const ws = await ligar(); await t.pc(); assert.equal(await passa(3), 1); // voltou
    // A ponte conta que o servidor da IA fechou.
    ws.send('{"parada":true}'); await espera(200); await t.pc(); assert.equal(await passa(3), 1);
    ws.send('{"parada":false}'); await espera(200); await t.pc(); assert.equal(await passa(3), 1);
    // Ponte antiga, que não conta: duas respostas seguidas com erro.
    ws.addEventListener('message', ({ data }) => { const p = JSON.parse(data); if (p.mensagens) ws.send(JSON.stringify({ id: p.id, erro: 'quebrou' })); });
    await t.meta('quero pizza'); await ate(() => t.disse('Vou chamar uma pessoa'), 'pessoa', 20000); await espera(300); t.avisos.length = 0;
    await t.pc(); assert.equal(await passa(3), 1);
    ws.close(); const w2 = await ligar(); await espera(200); await t.pc(); assert.equal(await passa(3), 1); w2.close(); await espera(200);
    // Fora do horário, silêncio.
    min = 0; assert.equal(await passa(4, Date.parse('2027-01-01T22:30:00-03:00')), 0);
  }],
  'computador parado em dia sem abrir: o celular não toca': [{ CONVERSAS_SENHA: 'senha-de-teste-1', IA_KEY: 'i', FECHADO_EM: '2027-01-02,' + new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Fortaleza' }).format(new Date()) }, async t => {
    const url = 'https://bot.test/conversas/api/', cookie = (await t.mf.dispatchFetch(url + 'entrar', { method: 'POST', body: '{"senha":"senha-de-teste-1"}' })).headers.get('set-cookie').split(';')[0];
    const dele = crypto.createECDH('prime256v1'); dele.generateKeys(); const keys = { p256dh: dele.getPublicKey('base64url'), auth: crypto.randomBytes(16).toString('base64url') };
    assert.equal((await t.mf.dispatchFetch(url + 'ligar-avisos', { method: 'POST', body: JSON.stringify({ endpoint: 'https://web.push.apple.com/abc', keys }), headers: { cookie, origin: 'https://bot.test' } })).status, 200);
    const w = await t.mf.getWorker(); for (let i = 0; i < 5; i++) await w.scheduled({ scheduledTime: new Date(Date.parse('2027-01-02T19:00:00-03:00') + i * 60_000), cron: '* * * * *' });
    assert.equal(t.avisos.length, 0);
  }],
  'app Conversas: o que acabou hoje vale na hora e vai para a comanda': [{ CONVERSAS_SENHA: 'senha-de-teste-1' }, async t => {
    const url = 'https://bot.test/conversas/api/', cookie = (await t.mf.dispatchFetch(url + 'entrar', { method: 'POST', body: '{"senha":"senha-de-teste-1"}' })).headers.get('set-cookie').split(';')[0];
    const salva = async falta => (await t.mf.dispatchFetch(url + 'acabou', { method: 'POST', body: JSON.stringify({ falta }), headers: { cookie, origin: 'https://bot.test' } })).status;
    const vejo = async () => (await (await t.mf.dispatchFetch(url + 'acabou', { headers: { cookie } })).json());
    const casa = falta => t.app({ casa: { falta, pix: '', horario: '', tempo: '', extra: '', taxaCartao: 100 } });
    assert.equal(await salva('Coxinha'), 409); await casa('');
    assert((await vejo()).itens.some(i => i.nome === 'Coxinha')); assert.equal(await salva('x'.repeat(501)), 400);
    assert.equal(await salva('Calabresa'), 200); assert.equal((await vejo()).falta, 'Calabresa');
    const tarefa = (await casa('')).tarefas.find(x => x.caminho === '/bot/falta'); assert.equal(tarefa.corpo.falta, 'Calabresa'); assert.equal((await vejo()).falta, 'Calabresa');
    t.respostas.push(R()); await t.meta('uma calabresa G'); await ate(() => t.claude.length, 'IA'); assert(JSON.stringify(t.claude[0]).includes('Acabou hoje: Calabresa'));
    // A comanda guardou: agora vale o que ela disser.
    await t.app({ respostas: [{ id: 'falta', status: 200, corpo: { ok: true } }], casa: { falta: 'Calabresa' } }); assert.equal((await vejo()).falta, 'Calabresa');
    await casa('Coxinha'); assert.equal((await vejo()).falta, 'Coxinha');
    // Comanda antiga (404): continua valendo aqui até alguém mudar por lá.
    assert.equal(await salva(''), 200); await casa('Coxinha'); await t.app({ respostas: [{ id: 'falta', status: 404, corpo: {} }], casa: { falta: 'Coxinha' } });
    assert.equal((await vejo()).falta, ''); await casa('Risole'); assert.equal((await vejo()).falta, 'Risole');
  }],
  'app Conversas: sem senha forte criada, não mostra nada': [{ CONVERSAS_SENHA: 'curta' }, async t => {
    for (const rota of ['lista', 'entrar']) assert.equal((await t.mf.dispatchFetch('https://bot.test/conversas/api/' + rota, rota === 'entrar' ? { method: 'POST', body: '{"senha":"curta"}' } : {})).status, 503);
    assert((await (await t.mf.dispatchFetch('https://bot.test/conversas/api/lista')).json()).erro.includes('curta demais'));
  }],
  'sem IA nenhuma, devolve o que entendeu': [{ ANTHROPIC_API_KEY: '' }, async t => { await t.meta(audio); await ate(() => t.disse('Recebi: [Áudio] quero uma calabresa'), 'eco'); assert.equal(t.claude.length, 0); }],
  'sem a comanda ligada, o teste vai até o fim': [{ COMANDA_KEY: '' }, async t => { await fechar(t); await ate(() => t.disse('pedido anotado'), 'anotado'); await ate(() => t.disse('comanda ainda não está ligada'), 'nota'); }],
};
const rodar = async ([nome, x]) => {
  const [vars, f] = Array.isArray(x) ? x : [{}, x], t = await montar(vars);
  try { await f(t); console.log('ok', nome); return true; } catch (e) { console.log('FALHOU', nome, '\n ', e.stack.split('\n').slice(0, 5).join('\n  '), '\n  saiu:', JSON.stringify(t.saiu.map(m => m.text?.body ?? m.image))); return false; } finally { await t.mf.dispose(); }
};
const so = process.argv[2], fila = Object.entries(testes).filter(([n]) => !so || n.includes(so)); let ok = 0; const total = fila.length;
await Promise.all([1, 2, 3, 4].map(async () => { while (fila.length) if (await rodar(fila.shift())) ok++; }));
console.log(`${ok} de ${total} testes`); process.exit(ok === total ? 0 : 1);
