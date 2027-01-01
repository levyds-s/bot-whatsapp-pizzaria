// Quando o celular toca porque o computador ou a IA parou: regras de src/vigia.js, com o relógio na mão.
import assert from 'node:assert/strict';
import { emServico, problema, vigiar } from '../src/vigia.js';
const MIN = 60_000, T = Date.parse('2027-01-01T18:00:00-03:00'), as = h => new Date(`2027-01-${h}:00-03:00`).getTime();
// 2027-01-01 é sexta; 05 é terça.
assert.deepEqual(['01T17:14', '01T17:15', '01T21:59', '01T22:00', '05T19:00', '06T19:00'].map(h => emServico(as(h))), [false, true, true, false, false, true]);

const boa = { ligada: true, parada: false, falhas: 0 };
assert.equal(problema({ comanda: true, ia: boa }), ''); assert.equal(problema({ comanda: false, ia: { ...boa, ligada: false } }), 'pc');
assert.equal(problema({ comanda: true, ia: { ...boa, ligada: false } }), 'ponte'); assert.equal(problema({ comanda: false, ia: boa }), 'comanda');
assert.equal(problema({ comanda: true, ia: { ...boa, parada: true } }), 'ia'); assert.equal(problema({ comanda: true, ia: { ...boa, falhas: 1 } }), ''); assert.equal(problema({ comanda: true, ia: { ...boa, falhas: 2 } }), 'ia');
assert.equal(problema({ comanda: null, ia: null }), ''); assert.equal(problema({ comanda: false, ia: null }), 'pc'); assert.equal(problema({ comanda: null, ia: { ...boa, ligada: false } }), 'pc');

/** Um passo por minuto. tipos[i]: o que está parado no minuto i. */
const correr = (tipos, chega = () => true) => { let e = null; const saiu = []; tipos.forEach((tipo, i) => { const r = vigiar(e, tipo, T + i * MIN), ok = !r.aviso || chega(i); if (r.aviso && ok) saiu.push([i, r.aviso]); e = ok ? r.feito : r.senao; }); return saiu; };
const vezes = (n, x) => Array(n).fill(x), quando = s => s.map(([i]) => i);
assert.deepEqual(correr(['', 'pc', '', 'pc', '', '']), []); // piscou
let s = correr([...vezes(120, 'pc'), ...vezes(5, '')]); assert.deepEqual(quando(s), [2, 7, 17, 32, 62, 121]);
assert.equal(s[0][1].titulo, 'O computador da loja parou'); assert(s[1][1].texto.startsWith('Parado há 7 minutos.')); assert.equal(s.at(-1)[1].titulo, 'O bot voltou a atender'); assert(s.at(-1)[1].texto.includes('120 minutos'));
// Voltou por um minuto e caiu de novo: continua a mesma queda.
assert.deepEqual(quando(correr([...vezes(4, 'pc'), '', ...vezes(5, 'pc')])), [2, 7]);
// Começou pela comanda e era o computador inteiro: avisa o certo.
s = correr(['comanda', ...vezes(4, 'pc')]); assert.deepEqual(s.map(([i, a]) => [i, a.titulo]), [[3, 'O computador da loja parou']]);
s = correr([...vezes(4, 'ponte'), ...vezes(4, 'pc')]); assert.deepEqual(s.map(([i, a]) => [i, a.titulo]), [[2, 'A IA do bot está desligada'], [6, 'O computador da loja parou']]);
// Ninguém recebeu: tenta de novo a cada minuto, e os lembretes contam do primeiro que chegou.
assert.deepEqual(quando(correr(vezes(12, 'ia'), i => i >= 5)), [5, 10]);
console.log('vigia: ok');
