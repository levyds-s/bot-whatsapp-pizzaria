// Vários clientes escrevendo ao mesmo tempo: mede a espera de cada um e confere se nenhum pedido se mistura.
// node local/carga.mjs [--url http://127.0.0.1:8081] [--clientes 5] [--paralelo 1] [--curto] [--oi]   (--oi: todos mandam só "boa noite")
import { criarPerguntar } from './ia.mjs';
import { criarFila } from './fila.mjs';
const arg = (n, p) => { const i = process.argv.indexOf('--' + n); return i > 0 ? process.argv[i + 1] : p; };
const url = arg('url', 'http://127.0.0.1:8081'), clientes = Number(arg('clientes', 5)), fila = criarFila(Number(arg('paralelo', 1)));
const PEDIDOS = [
  { f: ['2 bauru, rua 9 número 120, no pix', 'sim'], total: 25 }, { f: ['2 hambúrguer, rua 5 80, passo no débito', 'sim'], total: 18 },
  { f: ['uma portuguesa pequena com borda de chocolate, rua 7 33, pix', 'sim'], total: 33 }, { f: ['4 pãozinho de carne de sol e uma cajuína de 1 litro, rua 2 15, pix', 'sim'], total: 43 },
  { f: ['uma mista M, rua 11 210, pix', 'sim'], total: 27 },
];
const oi = process.argv.includes('--oi');
const cfg = { dia: 'sexta-feira', hora: '20:00', cartao: '1,00', falta: '' }, esperas = [], t0 = Date.now();
await Promise.all(Array.from({ length: clientes }, async (_, i) => {
  const p = oi ? { f: ['boa noite'], total: 0 } : PEDIDOS[i % PEDIDOS.length], c = Bot.nova(), perguntar = criarPerguntar({ url, cfg, curto: process.argv.includes('--curto') }), meus = [];
  try {
    for (const texto of p.f) {
      c.msgs.push({ de: 'cliente', texto });
      const t = Date.now(); await Bot.responder(c, cfg, turnos => fila(() => perguntar(turnos))); meus.push(Date.now() - t);
    }
    const total = Bot.validar(c.pedido, cfg).total / 100;
    console.log(total === p.total && c.estado === (oi ? 'bot' : 'conferir') ? 'ok  ' : 'ERRO', `cliente ${i + 1}: total ${total} (esperado ${p.total}), ${c.estado}; esperou ${meus.map(x => (x / 1000).toFixed(1)).join(' s e ')} s`);
  } catch (e) { console.log('ERRO', `cliente ${i + 1}: ${e.message}`); }
  esperas.push(...meus);
}));
esperas.sort((a, b) => a - b);
console.log(`espera: mediana ${(esperas[esperas.length >> 1] / 1000).toFixed(1)} s, pior ${(esperas.at(-1) / 1000).toFixed(1)} s; tudo em ${((Date.now() - t0) / 1000).toFixed(1)} s`);
