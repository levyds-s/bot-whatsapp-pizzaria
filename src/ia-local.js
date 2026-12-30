// Ponte com a IA que roda no computador da loja. É o computador que liga para cá (WebSocket),
// então ele não abre nenhuma porta. Parado, o objeto hiberna e não gasta o plano grátis.
import { DurableObject } from 'cloudflare:workers';
import { montarPergunta, lerResposta } from './instrucoes.js';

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
    return new Response(null, { status: 101, webSocket: fora });
  }

  /** Manda uma pergunta ao computador e espera a resposta do modelo, em texto. */
  async perguntar(pergunta) {
    const ws = this.ctx.getWebSockets().findLast(w => w.readyState === 1);
    if (!ws) throw new Error(DESLIGADA);
    const id = crypto.randomUUID();
    return new Promise((ok, falha) => {
      const relogio = setTimeout(() => { this.esperando.delete(id); falha(new Error(DEMOROU)); }, Number(this.env.IA_ESPERA_MS) || ESPERA);
      this.esperando.set(id, { ok, falha, relogio, ws });
      ws.send(JSON.stringify({ id, ...pergunta }));
    });
  }

  webSocketMessage(ws, texto) {
    let r;
    try { r = JSON.parse(texto); } catch { return; }
    const e = this.esperando.get(r?.id);
    if (!e || e.ws !== ws) return;
    this.esperando.delete(r.id); clearTimeout(e.relogio);
    if (typeof r.texto === 'string') e.ok(r.texto); else e.falha(new Error('A IA local falhou: ' + String(r.erro ?? '').slice(0, 200)));
  }
  webSocketClose(ws) { this.#caiu(ws); }
  webSocketError(ws) { this.#caiu(ws); }
  #caiu(ws) {
    for (const [id, e] of this.esperando) if (e.ws === ws) { this.esperando.delete(id); clearTimeout(e.relogio); e.falha(new Error(DESLIGADA)); }
  }
}

/** Função "perguntar" do bot.js, respondida pelo computador da loja. */
export const criarPerguntarLocal = (env, cfg) => async turnos => lerResposta(await env.IA.getByName('loja').perguntar(montarPergunta(cfg, turnos, { curto: true })));
