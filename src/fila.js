// Fila de tarefas da comanda. O computador da loja busca aqui a cada 5 segundos.
import { DurableObject } from 'cloudflare:workers';
import { lerCardapio } from './cardapio-app.js';

const REENTREGA = 30_000, VALIDADE_CONSULTA = 120_000;
const CARDAPIO_A_CADA = 10 * 60_000, CARDAPIO_DE_NOVO = 60_000; // depois de receber; se não veio

export class Fila extends DurableObject {
  entregues = new Map(); // id -> quando foi entregue; se perder, entrega de novo, sem duplicar
  consultas = new Map(); // pedidoId -> última consulta de situação
  pedirCardapio = 0;     // quando pedir o cardápio de novo ao computador da loja

  /** tarefa: { id, tipo, conversa, metodo, caminho, corpo }. O mesmo id substitui a anterior. */
  async enfileirar(tarefa) {
    this.entregues.delete(tarefa.id);
    await this.ctx.storage.put('t:' + tarefa.id, { ...tarefa, em: Date.now() });
  }

  /** Tira da fila um pedido que o computador nunca buscou. */
  async cancelar(id) {
    if (this.entregues.has(id)) return false;
    return this.ctx.storage.delete('t:' + id);
  }

  async acompanhar(pedidoId, conversa) { await this.ctx.storage.put('p:' + pedidoId, { conversa, em: Date.now() }); }
  async esquecer(pedidoId) { await this.ctx.storage.delete('p:' + pedidoId); this.consultas.delete(pedidoId); }

  /** Itens, taxas e preços do app da comanda, ou null se nunca chegaram. */
  async cardapio() { return (await this.ctx.storage.get('cardapio')) ?? null; }

  async #guardarCardapio(r, agora) {
    const novo = Number(r.status) === 200 ? lerCardapio(r.corpo) : null;
    if (!novo) return console.error('Cardápio da comanda não serviu', r.status);
    this.pedirCardapio = agora + CARDAPIO_A_CADA;
    if (JSON.stringify(novo) !== JSON.stringify(await this.cardapio())) await this.ctx.storage.put('cardapio', novo);
  }

  async trocar(respostas) {
    const agora = Date.now(), st = this.ctx.storage;
    for (const r of respostas.slice(0, 50)) {
      if (typeof r?.id !== 'string') continue;
      if (r.id === 'cardapio') { await this.#guardarCardapio(r, agora); continue; }
      const situacao = r.id.startsWith('situacao:'), chave = situacao ? 'p:' + r.id.slice(9) : 't:' + r.id;
      const t = await st.get(chave);
      if (!t) continue;
      try {
        await this.env.CONVERSA.getByName(t.conversa).daComanda({ tipo: situacao ? 'situacao' : t.tipo, id: situacao ? r.id.slice(9) : r.id, status: Number(r.status), corpo: r.corpo ?? {} });
        if (!situacao) { await st.delete(chave); this.entregues.delete(r.id); }
      } catch (e) { console.error('Resposta da comanda não entregue à conversa:', e.message); }
    }
    const saem = [];
    if (agora >= this.pedirCardapio) {
      this.pedirCardapio = agora + CARDAPIO_DE_NOVO;
      saem.push({ id: 'cardapio', metodo: 'GET', caminho: '/bot/cardapio' });
    }
    for (const [k, t] of await st.list({ prefix: 't:' })) {
      if (t.tipo === 'cliente' && agora - t.em > VALIDADE_CONSULTA) { await st.delete(k); continue; }
      if (agora - (this.entregues.get(t.id) ?? 0) < REENTREGA || saem.length >= 20) continue;
      this.entregues.set(t.id, agora);
      saem.push({ id: t.id, metodo: t.metodo, caminho: t.caminho, corpo: t.corpo });
    }
    for (const [k, p] of await st.list({ prefix: 'p:' })) {
      const id = k.slice(2);
      if (agora - p.em > 12 * 3600_000) { await this.esquecer(id); continue; }
      if (saem.length >= 20 || agora - (this.consultas.get(id) ?? 0) < 10_000) continue;
      this.consultas.set(id, agora);
      saem.push({ id: 'situacao:' + id, metodo: 'GET', caminho: '/bot/pedido?id=' + encodeURIComponent(id) });
    }
    return saem;
  }
}
