// 10 clientes diferentes mandam uma mensagem no mesmo instante: mostra quanto cada um esperou.
// node local/dez.mjs [--url http://127.0.0.1:8081] [--paralelo 2] [--mudancas]
import { criarPerguntar } from './ia.mjs';
import { criarFila } from './fila.mjs';
const arg = (n, p) => { const i = process.argv.indexOf('--' + n); return i > 0 ? process.argv[i + 1] : p; };
const url = arg('url', 'http://127.0.0.1:8081'), fila = criarFila(Number(arg('paralelo', 2)));
// total esperado em reais; 0 = conversa sem pedido
const M = [['boa noite', 0], ['2 bauru, rua 9 número 120, no pix', 25], ['manda o cardápio', 0], ['uma calabresa G pra rua 9, 120. troco pra 50', 32], ['3 coxinha, 2 risole e um guaraná lata. rua 9, 120, pix', 24.5],
  ['quanto é o x-egg?', 0], ['uma mista M, rua 11 210, pix', 27], ['2 hambúrguer, rua 5 80, passo no débito', 18], ['vocês estão abertos?', 0], ['4 pãozinho de carne de sol e uma cajuína de 1 litro, rua 2 15, pix', 43]];
const cfg = { dia: 'sexta-feira', hora: '20:00', cartao: '1,00', falta: '' }, t0 = Date.now(), seg = x => (x / 1000).toFixed(1);
const r = await Promise.all(M.map(async ([texto, total]) => {
  const c = Bot.nova(), perguntar = criarPerguntar({ url, cfg, curto: true, mudancas: process.argv.includes('--mudancas') }); let comecou = 0;
  c.msgs.push({ de: 'cliente', texto });
  try {
    await Bot.responder(c, cfg, (turnos, atual) => fila(() => { comecou ||= Date.now(); return perguntar(turnos, atual); }));
    const v = Bot.validar(c.pedido, cfg).total / 100;
    return { texto, espera: Date.now() - t0, fila: comecou - t0, certo: v === total && c.estado === 'bot', veio: v };
  } catch (e) { return { texto, espera: Date.now() - t0, fila: comecou - t0, certo: false, veio: e.message }; }
}));
r.forEach((x, i) => console.log(`${String(i + 1).padStart(2)} | ${seg(x.espera).padStart(5)} s | na fila ${seg(x.fila)} s | ${x.certo ? 'certo' : `ERRO (${x.veio})`} | ${x.texto}`));
const t = r.map(x => x.espera).sort((a, b) => a - b);
console.log(`mediana ${seg((t[4] + t[5]) / 2)} s, mais rápida ${seg(t[0])} s, mais demorada ${seg(t[9])} s, certas ${r.filter(x => x.certo).length} de 10`);
