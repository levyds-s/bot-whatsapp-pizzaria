import test from 'node:test';
import assert from 'node:assert/strict';
import worker, { Fila } from '../src/worker.js';
import { armazem } from '../local/armazem.mjs';

const cardapio = { itens: [{ nome: 'Mista', categoria: 'Pizzas', precos: { P: 2100, M: 2600 } }], bairros: [{ nome: 'Centro', taxa: 600 }] };

function montar() {
  const fila = new Fila({ storage: armazem() });
  const env = { COMANDA_KEY: 'segredo', FILA: { idFromName: n => n, get: () => fila } };
  const chamar = async (metodo, caminho, corpo, chave = 'segredo') => {
    const r = await worker.fetch(new Request(`https://bot${caminho}`, {
      method: metodo, headers: { Authorization: `Bearer ${chave}` }, body: corpo && JSON.stringify(corpo),
    }), env, {});
    return [r.status, await r.json()];
  };
  const pc = async (...respostas) => (await chamar('POST', '/comanda/tarefas', { respostas }))[1].tarefas;
  const comCardapio = async () => {
    const [t] = await pc();
    return pc({ id: t.id, status: 200, corpo: cardapio });
  };
  return { fila, env, chamar, pc, comCardapio };
}

test('sem a chave certa ninguém entra', async () => {
  const { env, chamar } = montar();
  assert.equal((await chamar('POST', '/comanda/tarefas', { respostas: [] }, 'errada'))[0], 401);
  assert.equal((await chamar('GET', '/comanda/situacao', undefined, ''))[0], 401);
  delete env.COMANDA_KEY;
  assert.equal((await chamar('GET', '/comanda/situacao', undefined, 'undefined'))[0], 401);
});

test('pede o cardápio na primeira visita e guarda', async () => {
  const { chamar, pc, comCardapio } = montar();
  assert.equal((await chamar('POST', '/comanda/teste'))[0], 409);
  assert.deepEqual(await comCardapio(), []);
  const [, s] = await chamar('GET', '/comanda/situacao');
  assert.deepEqual([s.itens, s.bairros, s.naFila], [1, 1, 0]);
  assert.deepEqual(await pc(), []); // não pede de novo antes de 10 minutos
});

test('renova o cardápio depois de 10 minutos, uma tarefa por vez', async t => {
  t.mock.timers.enable({ apis: ['Date'], now: 1_800_000_000_000 });
  const { pc, comCardapio } = montar();
  await comCardapio();
  t.mock.timers.tick(11 * 60_000);
  assert.equal((await pc()).length, 1);
  t.mock.timers.tick(11 * 60_000);
  assert.equal((await pc()).length, 1);
});

test('o pedido fica na fila até a resposta chegar', async () => {
  const { chamar, pc, comCardapio } = montar();
  await comCardapio();
  const [codigo, { id }] = await chamar('POST', '/comanda/teste');
  assert.equal(codigo, 202);
  const [a] = await pc();
  const [b] = await pc(); // a resposta se perdeu: entrega a mesma tarefa
  assert.deepEqual(a, b);
  assert.equal(a.corpo.total, 2100);
  assert.deepEqual((await chamar('GET', `/comanda/teste?id=${id}`))[1], { pronta: false });
  const resposta = { id, status: 200, corpo: { numero: 7 } };
  assert.deepEqual(await pc(resposta), []);
  assert.deepEqual(await pc({ ...resposta, corpo: { numero: 8 } }), []); // repetida não muda nada
  assert.equal((await chamar('GET', `/comanda/teste?id=${id}`))[1].corpo.numero, 7);
});

test('erro no PC tenta de novo até 5 vezes; recusa vale na hora', async () => {
  const { chamar, pc, comCardapio } = montar();
  await comCardapio();
  const [, { id }] = await chamar('POST', '/comanda/teste');
  for (let i = 0; i < 4; i++) assert.equal((await pc({ id, status: 500, corpo: {} })).length, 1);
  assert.equal((await pc({ id, status: 500, corpo: {} })).length, 0);
  const [, { id: outro }] = await chamar('POST', '/comanda/teste');
  assert.equal((await pc({ id: outro, status: 422, corpo: { erros: ['x'] } })).length, 0);
});

test('entrega em ordem, no máximo 20 por vez', async t => {
  t.mock.timers.enable({ apis: ['Date'], now: 1_800_000_000_000 });
  const { fila, pc, comCardapio } = montar();
  await comCardapio();
  for (let i = 0; i < 25; i++) {
    await fila.enfileirar('GET', `/bot/pedido?id=${i}`);
    t.mock.timers.tick(1);
  }
  const lista = await pc();
  assert.deepEqual(lista.map(x => x.caminho), Array.from({ length: 20 }, (_, i) => `/bot/pedido?id=${i}`));
});

test('corpo inválido não derruba o serviço', async () => {
  const { chamar } = montar();
  assert.equal((await chamar('POST', '/comanda/tarefas', { outra: 1 }))[0], 400);
});

test('webhook da Meta continua igual', async () => {
  const { env } = montar();
  const r = await worker.fetch(new Request('https://bot/', { method: 'POST', body: '{}' }), env, {});
  assert.equal(r.status, 401);
});
