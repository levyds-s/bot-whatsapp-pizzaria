// Quando o celular toca: regras de src/push.js, com o relógio na mão.
import assert from 'node:assert/strict';
import { esperar, avisoDe } from '../src/push.js';
const MIN = 60_000, T = 1_700_000_000_000, m = (de, texto, min = 0, o) => ({ de, texto, hora: T + min * MIN, ...o });
const v = (estado, msgs, o) => ({ nome: '1:2', estado, msgs, ...o });
const antes = { estado: 'bot' }, pede = [m('cliente', 'quero falar com alguém', -1), m('bot', 'Vou chamar uma pessoa', 0)];
// Avisa na hora e lembra em 5, 15, 30 e 60 minutos, e só.
let w = esperar(v('atendente', pede), antes, null, T), aviso; const vezes = [];
assert.equal(w.prox, T);
while (w.prox) { const t = w.prox; [aviso, w] = avisoDe('1:2', w, t); vezes.push((t - T) / MIN); assert(vezes.length < 9); }
assert.deepEqual(vezes, [0, 5, 15, 30, 60]); assert(aviso.texto.includes('60 minutos'));
// Outra cópia da mesma conversa não recomeça; insistir depois de 3 minutos, sim.
[, w] = avisoDe('1:2', esperar(v('atendente', pede), antes, null, T), T);
assert.equal(esperar(v('atendente', pede), { estado: 'atendente' }, w, T + MIN), w);
assert.equal(esperar(v('atendente', [...pede, m('cliente', 'oi?', 1)]), {}, w, T + MIN), w);
assert.equal(esperar(v('atendente', [...pede, m('cliente', 'oi?', 4)]), {}, w, T + 4 * MIN).prox, T + 4 * MIN);
// Uma pessoa respondeu: para. Agradecer não toca; perguntar ou mandar foto toca. Resposta que falhou não conta.
const resp = [...pede, m('atendente', 'Pois não', 6)];
assert.equal(esperar(v('atendente', resp), {}, w, T + 6 * MIN), null);
for (const t of ['Ok', 'ok, obrigada!', 'Tá bom 👍', '🙏', 'Beleza valeu']) assert.equal(esperar(v('atendente', [...resp, m('cliente', t, 7)]), { estado: 'atendente' }, null, T + 7 * MIN), null, t);
for (const x of [m('cliente', 'sim', 7), m('cliente', 'ok mas e a entrega', 7), m('cliente', '', 7, { midia: 'image/jpeg' }), m('cliente', '', 7, { audio: true })]) assert(esperar(v('atendente', [...resp, x]), { estado: 'atendente' }, null, T + 7 * MIN));
assert.equal(esperar(v('atendente', [...resp, m('cliente', 'ok', 7)]), { estado: 'atendente' }, w, T + 7 * MIN), null); // respondeu e agradeceu na mesma cópia
assert.equal(esperar(v('atendente', [...pede, m('atendente', 'Pois não', 6, { envio: 'falhou' })]), {}, w, T + 6 * MIN), w);
// Quem assumiu está com o app aberto: só lembra depois.
assert.equal(esperar(v('atendente', pede, { motivo: 'Um atendente assumiu a conversa.' }), antes, null, T).prox, T + 5 * MIN);
// Chamou de novo depois de uma pessoa ter respondido antes, sem o cliente escrever.
assert(esperar(v('atendente', [...resp, m('bot', 'A equipe não conseguiu', 9)]), { estado: 'conferir' }, null, T + 9 * MIN));
// Pedido: só depois de chegar à comanda; enquanto decidem, nada muda; confirmado, some.
const c = o => v('conferir', pede, { pedidoId: 'p1', ...o });
assert.equal(esperar(c({ enviando: true }), antes, null, T), null);
const p = esperar(c(), antes, null, T); assert.equal(p.tipo, 'pedido'); assert.equal(esperar(c(), {}, p, T + 1), p); assert.equal(esperar(c({ decisao: 'confirmar' }), {}, p, T + 1), p);
assert.notEqual(esperar(c({ pedidoId: 'p2' }), {}, p, T + 1), p);
for (const x of [v('cozinha', pede), v('bot', pede), { nome: '1:2', apagada: true }]) assert.equal(esperar(x, {}, p, T), null);
console.log('ok avisos no celular');
