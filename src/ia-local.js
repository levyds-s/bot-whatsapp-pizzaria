// Ponte com a IA que roda no computador da loja. É o computador que liga para cá (WebSocket),
// então ele não abre nenhuma porta. Parado, o objeto hiberna e não gasta o plano grátis.
import { DurableObject } from 'cloudflare:workers';
import { montarPergunta, lerResposta } from './instrucoes.js';
import { PULSO } from './vigia.js';

const ESPERA = 90_000; // uma pergunta pode esperar outras na fila do computador
export const DESLIGADA = 'A IA local está desligada', DEMOROU = 'A IA local demorou demais';

export class Ia extends DurableObject {
  esperando = new Map(); // id -> { ok, falha, relogio, ws }

  constructor(ctx, env) {
    super(ctx, env);
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong')); // sem acordar o objeto
  }

  async fetch() {
    for (const velho of this.ctx.getWebSockets()) velho.close(4000, 'outro computador entrou');
    const { 0: fora, 1: dentro } = new WebSocketPair();
    this.ctx.acceptWebSocket(dentro);
    dentro.serializeAttachment({ em: Date.now() });
    await this.#falhou(false); // ligou de novo: começa do zero
    return new Response(null, { status: 101, webSocket: fora });
  }

  /** Manda uma pergunta ao computador e espera a resposta do modelo, em texto. */
  async perguntar(pergunta, id = crypto.randomUUID()) {
    const ws = this.ctx.getWebSockets().findLast(w => w.readyState === 1);
    if (!ws) throw new Error(DESLIGADA);
    const t0 = Date.now();
    return new Promise((ok, falha) => {
      const relogio = setTimeout(() => { this.esperando.delete(id); this.ctx.waitUntil(this.#falhou(true)); falha(new Error(DEMOROU)); }, Number(this.env.IA_ESPERA_MS) || ESPERA);
      this.esperando.set(id, { ok, falha, relogio, ws, t0 });
      ws.send(JSON.stringify({ id, ...pergunta }));
    });
  }

  /** O computador com a IA está conectado? */
  async ligada() { return this.ctx.getWebSockets().some(w => w.readyState === 1); }

  /**
   * Para o aviso no celular (vigia.js). Um computador que perde a internet ou a energia não fecha a ligação:
   * quem conta é o último "ping" da ponte.
   */
  async saude() {
    const ws = this.ctx.getWebSockets().findLast(w => w.readyState === 1), a = ws?.deserializeAttachment();
    const visto = Math.max(Number(ws && this.ctx.getWebSocketAutoResponseTimestamp(ws)) || 0, a?.em ?? 0);
    return { ligada: !!ws && Date.now() - visto < PULSO, parada: a?.parada === true, falhas: (await this.ctx.storage.get('falhas')) ?? 0 };
  }
  /** Conta as respostas seguidas com erro. */
  async #falhou(sim) {
    const n = (await this.ctx.storage.get('falhas')) ?? 0;
    if (sim) await this.ctx.storage.put('falhas', n + 1); else if (n) await this.ctx.storage.delete('falhas');
  }

  /** Já há pergunta esperando resposta? */
  async ocupada() { return this.esperando.size > 0; }

  /** O cliente escreveu de novo: larga a pergunta antiga e libera a vaga no computador. */
  async cancelar(id) {
    const e = this.esperando.get(id);
    if (!e) return;
    this.esperando.delete(id); clearTimeout(e.relogio);
    // Uma ponte antiga não conhece o cancelamento e trataria isto como pergunta.
    if (e.ws.deserializeAttachment()?.cancelar) try { e.ws.send(JSON.stringify({ cancela: id })); } catch {}
    e.falha(new Error('Pergunta cancelada'));
  }

  async webSocketMessage(ws, texto) {
    let r;
    try { r = JSON.parse(texto); } catch { return; }
    if (r?.aceita === 'cancelar') return ws.serializeAttachment({ ...ws.deserializeAttachment(), cancelar: true });
    if (typeof r?.parada === 'boolean') { // a ponte olha o servidor da IA a cada 30 s e conta quando muda
      const a = ws.deserializeAttachment();
      ws.serializeAttachment({ ...a, parada: r.parada });
      if (a?.parada && !r.parada) await this.#falhou(false); // reabriram o servidor da IA
      return;
    }
    const e = this.esperando.get(r?.id);
    if (!e || e.ws !== ws) return;
    this.esperando.delete(r.id); clearTimeout(e.relogio);
    // ida e volta inteira; "no computador" (fila e modelo) vem da ponte: a diferença é a internet.
    console.log('tempo ia-local', `${Date.now() - e.t0} ms`, Number.isFinite(r.ms) ? `no computador ${r.ms} ms` : '', typeof r.texto === 'string' ? 'ok' : 'falhou');
    if (typeof r.texto === 'string') e.ok(r.texto); else e.falha(new Error('A IA local falhou: ' + String(r.erro ?? '').slice(0, 200)));
    await this.#falhou(typeof r.texto !== 'string');
  }
  webSocketClose(ws) { this.#caiu(ws); }
  webSocketError(ws) { this.#caiu(ws); }
  #caiu(ws) {
    for (const [id, e] of this.esperando) if (e.ws === ws) { this.esperando.delete(id); clearTimeout(e.relogio); e.falha(new Error(DESLIGADA)); }
  }
}

/** Função "perguntar" do bot.js, respondida pelo computador da loja. RESPOSTA_CURTA em "sim": a IA só escreve o que mudou no pedido. */
export const criarPerguntarLocal = (env, cfg, signal) => async (turnos, atual) => {
  const id = crypto.randomUUID(), ia = env.IA.getByName('loja');
  signal?.throwIfAborted();
  const parar = () => { ia.cancelar(id).catch(() => {}); };
  signal?.addEventListener('abort', parar, { once: true });
  try { return lerResposta(await ia.perguntar(montarPergunta(cfg, turnos, { curto: true, mudancas: env.RESPOSTA_CURTA === 'sim', atual }), id)); } 
  finally { signal?.removeEventListener('abort', parar); }
};
