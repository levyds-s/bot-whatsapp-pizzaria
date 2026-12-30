import './bot/cardapio.js';

const texto = { type: 'string' };
const ou = (...t) => ({ anyOf: [...t, { type: 'null' }] });
const objeto = properties => ({ type: 'object', properties, required: Object.keys(properties), additionalProperties: false });
const escolha = (...e) => ({ type: 'string', enum: e });

const CARDAPIOS = escolha('', 'completo', 'pizzas', 'paes', 'pasteis', 'sanduiches', 'bebidas');

// O mesmo formato que as regras do bot.js pedem. Categorias e tamanhos vêm do cardápio em uso.
const unicos = l => [...new Set(l)];
export const formato = () => objeto({
  resposta: texto,
  pedido: objeto({
    tipo: ou(escolha('entrega', 'retirada')),
    cliente: texto, endereco: texto, referencia: texto, bairro: texto,
    pagamento: ou(escolha('dinheiro', 'pix', 'credito', 'debito', 'cartao')),
    trocoPara: ou({ type: 'number' }),
    itens: { type: 'array', items: objeto({
      nome: texto,
      categoria: escolha(...unicos(CARDAPIO.itens.map(i => i.categoria)).filter(c => c !== 'Bordas')),
      tamanho: escolha(...unicos(['', ...CARDAPIO.itens.flatMap(i => Object.keys(i.precos))])),
      segundoSabor: texto, borda: texto, qtd: { type: 'integer' }, obs: texto,
    }) },
    obs: texto,
  }),
  clienteConfirmou: { type: 'boolean' },
  atendente: ou(texto),
  resumo: texto,
});

/**
 * Para modelos pequenos: só deixa escrever nomes que existem, e o pedido vem antes da resposta.
 * Com mudancas, o que já está em "atual" pode faltar (vale o que estava); o que ainda falta saber é obrigatório.
 */
export function formatoEstrito({ mudancas = false, atual = null } = {}) {
  const f = formato(), p = f.properties, pedido = structuredClone(p.pedido);
  const nomes = teste => escolha(...unicos(CARDAPIO.itens.filter(teste).map(i => i.nome)));
  const ouVazio = e => escolha('', ...e.enum);
  Object.assign(pedido.properties, { bairro: ouVazio(escolha(...unicos(CARDAPIO.bairros.map(b => b.nome)))) });
  Object.assign(pedido.properties.itens.items.properties, {
    nome: nomes(i => i.categoria !== 'Bordas'),
    segundoSabor: ouVazio(nomes(i => i.categoria === 'Pizzas')),
    borda: ouVazio(nomes(i => i.categoria === 'Bordas')),
  });
  if (mudancas) {
    const a = atual ?? {};
    // O que já se sabe pode mudar, mas não volta a ficar vazio.
    for (const k of ['tipo', 'pagamento']) if (a[k]) pedido.properties[k] = pedido.properties[k].anyOf.find(x => x.type !== 'null');
    pedido.required = ['tipo', 'endereco', 'bairro', 'pagamento'].filter(k => !a[k]);
    if (a.trocoPara == null && (!a.pagamento || a.pagamento === 'dinheiro')) pedido.required.push('trocoPara');
    if (!a.itens?.length) pedido.required.push('itens');
    if (!a.cliente && a.tipo !== 'entrega') pedido.required.push('cliente'); // na retirada o nome falta até ser dito
    // Sem segundoSabor obrigatório, o meio a meio virava duas pizzas.
    pedido.properties.itens.items.required = ['nome', 'categoria', 'tamanho', 'segundoSabor', 'borda', 'qtd'];
    const f = objeto({ pedido, clienteConfirmou: p.clienteConfirmou, atendente: p.atendente, cardapio: CARDAPIOS, resposta: p.resposta, atencao: texto });
    f.required = f.required.filter(k => k !== 'atencao');
    return f;
  }
  return objeto({ pedido, clienteConfirmou: p.clienteConfirmou, atendente: p.atendente, cardapio: CARDAPIOS, resposta: p.resposta, resumo: p.resumo });
}
