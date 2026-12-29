// Roda o Worker de verdade (Miniflare), com a Meta, o Claude, a transcrição e a comanda simulados.
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import { Miniflare, Response, convertV4MiniflareOptions } from 'miniflare';

const FONE = '558899990000', PARA = '5588999990000', NUM = '1477288818791570';
const espera = ms => new Promise(r => setTimeout(r, ms));
async function ate(f, nome, ms = 12000) { const fim = Date.now() + ms; while (Date.now() < fim) { const r = await f(); if (r) return r; await espera(40); } throw new Error('não aconteceu: ' + nome); }

async function montar(vars = {}) {
  const t = { saiu: [], claude: [], respostas: [], metaFalha: 0, audioFalha: false, demora: 0, seq: 0 };
  t.mf = new Miniflare(convertV4MiniflareOptions({ workers: [{
    name: 'bot', modules: [{ type: 'ESModule', path: 'worker.js', contents: fs.readFileSync('.teste/worker.js', 'utf8') }],
    compatibilityDate: '2026-12-01', compatibilityFlags: ['nodejs_compat'],
    durableObjects: { CONVERSA: { className: 'Conversa', useSQLite: true }, FILA: { className: 'Fila', useSQLite: true } },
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
      if (u.hostname === 'midia.test') { assert.equal(req.headers.get('authorization'), 'Bearer w'); return new Response('ogg'); }
      if (req.method === 'GET') return t.audioFalha ? new Response('', { status: 404 }) : Response.json({ url: 'https://midia.test/a', file_size: 3 });
      const m = await req.json();
      if (m.status === 'read') return Response.json({ success: true });
      if (t.metaFalha-- > 0) return Response.json({ error: { code: 1 } }, { status: 500 });
      t.saiu.push(m); return Response.json({});
    },
  }, { name: 'ia', modules: true, compatibilityDate: '2026-12-01', script: `import { WorkerEntrypoint } from 'cloudflare:workers';
    export class IA extends WorkerEntrypoint { async run(modelo, e) { if (e.language !== 'pt' || atob(e.audio) !== 'ogg') throw new Error('áudio errado'); return { text: ' quero uma calabresa grande, rua nove, 120 ' }; } }
    export default { fetch() { return new Response('') } }` }] }));
  t.meta = async (m, { numero = NUM, segredo = 's', id } = {}) => {
    const corpo = JSON.stringify({ entry: [{ changes: [{ value: { metadata: { phone_number_id: numero }, messages: [{ from: FONE, id: id ?? 'm' + ++t.seq, ...(typeof m === 'string' ? { type: 'text', text: { body: m } } : m) }] } }] }] });
    return t.mf.dispatchFetch('https://bot.test/', { method: 'POST', body: corpo, headers: { 'x-hub-signature-256': 'sha256=' + crypto.createHmac('sha256', segredo).update(corpo).digest('hex') } });
  };
  t.pc = async (respostas = [], chave = 'c') => { const r = await t.mf.dispatchFetch('https://bot.test/comanda/tarefas', { method: 'POST', body: JSON.stringify({ respostas }), headers: { authorization: 'Bearer ' + chave } }); return r.status === 200 ? (await r.json()).tarefas : r.status; };
  t.disse = x => t.saiu.find(m => m.text?.body.includes(x));
  t.pega = (caminho, ms) => ate(async () => (await t.pc()).find(x => x.caminho.startsWith(caminho)), 'tarefa ' + caminho, ms);
  return t;
}
const pedido = o => ({ tipo: 'entrega', cliente: '', endereco: 'Rua 9, 120', referencia: '', bairro: 'Residencial Raquel de Queiroz', pagamento: 'pix', trocoPara: null, itens: [{ nome: 'Calabresa', categoria: 'Pizzas', tamanho: 'G', segundoSabor: '', borda: '', qtd: 1, obs: '' }], obs: '', ...o });
const R = (o = {}) => ({ resposta: 'Anotei!', pedido: pedido(), clienteConfirmou: false, atendente: null, resumo: 'Quer uma calabresa G.', ...o });
const audio = { type: 'audio', audio: { id: 'a1' } };
async function fechar(t) { t.respostas.push(R(), R({ clienteConfirmou: true })); await t.meta('uma calabresa G'); await ate(() => t.disse('Total: R$ 32,00'), 'comanda'); await t.meta('sim'); }

const testes = {
  'entrada: assinatura, verificação, número da loja e chave da comanda': async t => {
    assert.equal((await t.meta('oi', { segredo: 'x' })).status, 401);
    assert.equal(await (await t.mf.dispatchFetch('https://bot.test/?hub.mode=subscribe&hub.verify_token=v&hub.challenge=77')).text(), '77');
    assert.equal(await t.pc([], 'errada'), 401);
    assert.equal((await t.meta('oi', { numero: '999' })).status, 200);
    await espera(700); assert.equal(t.claude.length, 0); assert.equal(t.saiu.length, 0);
  },
  'junta mensagens seguidas, descarta repetidas e pede no formato certo': async t => {
    t.respostas.push(R({ resposta: 'Boa noite!', pedido: pedido({ itens: [], endereco: '', bairro: '', tipo: null, pagamento: null }) }));
    await t.meta('oi', { id: 'x' }); await t.meta('oi', { id: 'x' }); await t.meta('boa noite');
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
  'áudio que falha pede para escrever': async t => {
    t.audioFalha = true; t.respostas.push(R({ resposta: 'Pode escrever?', pedido: pedido({ itens: [] }) }));
    await t.meta(audio); await ate(() => t.disse('Pode escrever?'), 'pedido');
    assert(t.claude[0].messages[0].content.startsWith('[Áudio que não deu para entender]'));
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
    t.respostas.push(R({ resposta: 'Oi de novo', pedido: pedido({ itens: [] }) })); await t.meta('#nova'); await ate(() => t.disse('Conversa nova'), 'nova'); await t.meta('oi'); await ate(() => t.disse('Oi de novo'), 'recomeço');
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
    t.respostas.push(R({ resposta: 'Segue! [[CARDAPIO]]', pedido: pedido({ itens: [] }) })); await t.meta('cardápio');
    await ate(() => t.saiu.filter(m => m.type === 'image').length === 5, 'fotos');
    for (const m of t.saiu.filter(x => x.type === 'image')) assert(fs.existsSync('public' + new URL(m.image.link).pathname));
  },
  'falha passageira do Claude e da Meta é tentada de novo': async t => {
    t.respostas.push({ http: 529 }, { stop: 'schema_enforcement_failed' }, R({ resposta: 'Voltei' })); t.metaFalha = 1;
    await t.meta('oi'); await ate(() => t.disse('Voltei'), 'resposta', 25000); assert.equal(t.saiu.filter(m => m.text?.body.includes('Voltei')).length, 1);
  },
  'chave recusada chama uma pessoa na hora': async t => { t.respostas.push({ http: 401 }); await t.meta('oi'); await ate(() => t.disse('Vou chamar'), 'pessoa'); await ate(() => t.disse('(401)'), 'motivo'); assert.equal(t.claude.length, 1); },
  'cadastro da comanda chega ao bot': async t => {
    t.respostas.push(R({ resposta: 'Um', pedido: pedido({ itens: [] }) }), R({ resposta: 'Dois', pedido: pedido({ itens: [] }) }));
    await t.meta('oi'); const q = await t.pega('/bot/cliente'); assert.equal(q.caminho, '/bot/cliente?telefone=' + PARA);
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
  'sem a chave do Claude, devolve o que entendeu': [{ ANTHROPIC_API_KEY: '' }, async t => { await t.meta(audio); await ate(() => t.disse('Recebi: [Áudio] quero uma calabresa'), 'eco'); assert.equal(t.claude.length, 0); }],
  'sem a comanda ligada, o teste vai até o fim': [{ COMANDA_KEY: '' }, async t => { await fechar(t); await ate(() => t.disse('pedido anotado'), 'anotado'); await ate(() => t.disse('comanda ainda não está ligada'), 'nota'); }],
};
const rodar = async ([nome, x]) => {
  const [vars, f] = Array.isArray(x) ? x : [{}, x], t = await montar(vars);
  try { await f(t); console.log('ok', nome); return true; } catch (e) { console.log('FALHOU', nome, '\n ', e.stack.split('\n').slice(0, 5).join('\n  '), '\n  saiu:', JSON.stringify(t.saiu.map(m => m.text?.body ?? m.image))); return false; } finally { await t.mf.dispose(); }
};
const so = process.argv[2], fila = Object.entries(testes).filter(([n]) => !so || n.includes(so)); let ok = 0; const total = fila.length;
await Promise.all([1, 2, 3, 4].map(async () => { while (fila.length) if (await rodar(fila.shift())) ok++; }));
console.log(`${ok} de ${total} testes`); process.exit(ok === total ? 0 : 1);
