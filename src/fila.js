// Fila de tarefas da comanda. O computador da loja busca aqui a cada 5 segundos, e na hora
// quando recebe um aviso pela ligação que ele deixa aberta (WebSocket). O aviso não leva dados.
import { DurableObject } from 'cloudflare:workers';
import { lerCardapio } from './cardapio-app.js';
import { assinar } from './seguranca.js';
import { dataDeHoje, naoAbre } from './casa.js';
import { criarChaves, empurrar, esperar, avisoDe, b64 } from './push.js';
import { emServico, dataEm, problema, vigiar } from './vigia.js';

const REENTREGA = 30_000, VALIDADE_CONSULTA = 120_000;
const VALIDADE_DECISAO = 45_000; // confirmar um pedido horas depois, quando o computador liga, imprimiria fora de hora
const VALIDADE_FALTOU = 10 * 60_000;
const LIGADA = 20_000;           // o computador busca a cada 5 segundos
const MAX_CONVERSAS = 600 * 1024;               // por busca; o computador aceita até 1 MB
const LEMBRAR_APAGADA = 48 * 3600_000;
const TENTATIVAS = 10, ESPERA_SENHA = 15 * 60_000; // senha do app Conversas
const LEMBRAR_CONVERSA = 24 * 3600_000; // de quem é cada pedido, para avisar que ficou pronto ou saiu
const CARDAPIO_A_CADA = 10 * 60_000, CARDAPIO_DE_NOVO = 60_000; // depois de receber; se não veio

const MAX_APARELHOS = 20;
// O dia da pizzaria vira às 4h, como na comanda (UTC-3).
const diaDaCasa = () => new Date(Date.now() - 7 * 3600_000).toISOString().slice(0, 10);

const APP = 'conversas'; // etiqueta das ligações do app Conversas

export class Fila extends DurableObject {
  entregues = new Map(); // id -> quando foi entregue; se perder, entrega de novo, sem duplicar
  consultas = new Map(); // pedidoId -> última consulta de situação
  seq = null;            // número da última mudança em uma conversa
  visto = 0;             // última busca do computador da loja
  pedirCardapio = 0;     // quando pedir o cardápio de novo ao computador da loja

  /** O computador da loja e o app Conversas ligam aqui. Parado, o objeto hiberna e a ligação continua aberta. */
  async fetch(req) {
    const { 0: fora, 1: dentro } = new WebSocketPair();
    this.ctx.acceptWebSocket(dentro, new URL(req.url).pathname.startsWith('/conversas/') ? [APP] : []);
    return new Response(null, { status: 101, webSocket: fora });
  }
  webSocketMessage() {} // só escutam
  webSocketClose() {}
  webSocketError() {}

  /** Há novidade: o computador busca agora. Se o aviso se perder, vale a busca de 5 segundos. Uma tarefa não interessa ao app Conversas. */
  #avisar(app = false) {
    for (const ws of this.ctx.getWebSockets()) if (app || !this.ctx.getTags(ws).includes(APP)) try { ws.send('novo'); } catch {}
  }

  /** tarefa: { id, tipo, conversa, metodo, caminho, corpo }. O mesmo id substitui a anterior. */
  async enfileirar(tarefa) {
    this.entregues.delete(tarefa.id);
    await this.ctx.storage.put('t:' + tarefa.id, { ...tarefa, em: Date.now() });
    this.#avisar();
  }

  /** Tira da fila um pedido que o computador nunca buscou. */
  async cancelar(id) {
    if (this.entregues.has(id)) return false;
    return this.ctx.storage.delete('t:' + id);
  }

  async acompanhar(pedidoId, conversa) { const p = { conversa, em: Date.now() }; await this.ctx.storage.put({ ['p:' + pedidoId]: p, ['a:' + pedidoId]: p }); }
  async esquecer(pedidoId) { await this.ctx.storage.delete('p:' + pedidoId); this.consultas.delete(pedidoId); }

  /** Itens, taxas e preços do app da comanda, ou null se nunca chegaram. */
  async cardapio() { return (await this.ctx.storage.get('cardapio')) ?? null; }

  /** Configurações da casa preenchidas no app, ou null se nunca chegaram. */
  async casa() {
    const casa = (await this.ctx.storage.get('casa')) ?? null, f = await this.ctx.storage.get('falta');
    return casa && f?.dia === diaDaCasa() && (f.indo || f.antes === casa.falta) ? { ...casa, falta: f.texto } : casa;
  }

  // ---- "Acabou hoje", preenchido no app Conversas ----
  /** Vale na hora para o bot e vai para a comanda, onde fica guardado. Sai daqui quando ela guarda ou o dia vira. false se ela nunca ligou. */
  async mudarFalta(texto) {
    if (!(await this.ctx.storage.get('casa'))) return false;
    const dia = diaDaCasa();
    await this.ctx.storage.put('falta', { texto, dia, indo: true });
    await this.enfileirar({ id: 'falta', tipo: 'falta', metodo: 'POST', caminho: '/bot/falta', corpo: { falta: texto, dia } });
    this.#avisar(true);
    return true;
  }

  // ---- "Hoje não abre", no app Conversas ----
  /** Não depende do computador da loja. Amanhã deixa de valer sozinho. */
  async mudarFechado(fechado) {
    await this.ctx.storage.put('fechado', { dia: dataDeHoje(), fechado });
    this.#avisar(true);
  }
  async botaoFechado() { return (await this.ctx.storage.get('fechado')) ?? null; }
  async fechadoHoje() { return naoAbre(this.env, await this.botaoFechado()); }

  // ---- Notificações no celular ----
  async chaveDosAvisos() {
    let c = await this.ctx.storage.get('chaves');
    if (!c) await this.ctx.storage.put('chaves', c = await criarChaves());
    return c.publica;
  }
  /** Trocar a senha também desliga os avisos dos aparelhos antigos. */
  #selo() { return assinar('avisos', this.env.CONVERSAS_SENHA ?? ''); }
  async #idDoAparelho(endpoint) { return 'd:' + b64(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(endpoint))); }

  async ligarAvisos(aparelho, dono) {
    const st = this.ctx.storage, k = await this.#idDoAparelho(aparelho.endpoint), selo = await this.#selo(), todos = await st.list({ prefix: 'd:' });
    for (const [x, a] of todos) if (a.selo !== selo) { await st.delete(x); todos.delete(x); }
    if (!todos.has(k) && todos.size >= MAX_APARELHOS) await st.delete([...todos].sort((a, b) => a[1].em - b[1].em)[0][0]); // o que não abre o app há mais tempo
    await st.put({ [k]: { ...aparelho, selo, em: Date.now() }, dono });
  }
  async desligarAvisos(endpoint) { await this.ctx.storage.delete(await this.#idDoAparelho(endpoint)); }

  async #empurrar(aviso, aparelhos) {
    await this.chaveDosAvisos();
    const st = this.ctx.storage, chaves = await st.get('chaves'), dono = await st.get('dono');
    return Promise.all([...aparelhos].map(async ([k, a]) => {
      const r = await empurrar(chaves, a, aviso, dono);
      if (r === 'saiu') await st.delete(k);
      return r;
    }));
  }
  async testarAviso(endpoint) {
    const k = await this.#idDoAparelho(endpoint), a = await this.ctx.storage.get(k);
    return a ? (await this.#empurrar({ titulo: 'Os avisos estão funcionando', texto: 'É assim que o Conversas chama você.', tag: 'teste', conversa: '' }, [[k, a]]))[0] : 'saiu';
  }

  /** Anota quem está esperando uma pessoa. Quem manda o aviso é o alarme, para não atrasar a conversa. */
  async #vigiar(v, antes) {
    const k = 'w:' + v.nome, w = (await this.ctx.storage.get(k)) ?? null, nova = esperar(v, antes, w);
    if (nova === w) return;
    if (!nova) return void await this.ctx.storage.delete(k);
    await this.ctx.storage.put(k, nova);
    await this.#acordarEm(nova.prox);
  }
  async #acordarEm(quando) {
    const marcado = await this.ctx.storage.getAlarm();
    if (quando && (!marcado || quando < marcado)) await this.ctx.storage.setAlarm(quando);
  }

  async alarm() {
    const st = this.ctx.storage, agora = Date.now(), selo = await this.#selo(), saem = [];
    let proximo = 0;
    for (const [k, w] of await st.list({ prefix: 'w:' })) {
      let depois = w;
      if (w.prox && w.prox <= agora) {
        let aviso;
        [aviso, depois] = avisoDe(k.slice(2), w, agora);
        await st.put(k, depois); // antes de mandar: se cair no meio, o próximo lembrete cobre
        saem.push(aviso);
      }
      if (depois.prox) proximo = proximo ? Math.min(proximo, depois.prox) : depois.prox;
    }
    if (proximo) await this.#acordarEm(proximo);
    if (!saem.length) return;
    const aparelhos = [...await st.list({ prefix: 'd:' })].filter(([, a]) => a.selo === selo);
    await Promise.all(saem.map(a => this.#empurrar(a, aparelhos)));
  }

  /** De minuto em minuto (wrangler.jsonc): o computador da loja, a IA e a comanda estão atendendo? "agora" é a hora do relógio do Cloudflare. */
  async vigiar(agora) {
    const st = this.ctx.storage, e = (await st.get('vigia')) ?? null;
    const fechado = this.fechadoHoje ? await this.fechadoHoje() : String(this.env.FECHADO_EM ?? '').split(',').some(d => d.trim() === dataEm(agora));
    if (!emServico(agora) || fechado) { if (e) await st.delete('vigia'); return; }
    const tipo = problema({ comanda: this.env.COMANDA_KEY ? await this.ligada() : null, ia: this.env.IA_KEY ? await this.env.IA.getByName('loja').saude() : null });
    const { aviso, feito, senao } = vigiar(e, tipo, agora);
    let chegou = true;
    if (aviso) {
      const selo = await this.#selo(), aparelhos = [...await st.list({ prefix: 'd:' })].filter(([, a]) => a.selo === selo);
      chegou = (await this.#empurrar(aviso, aparelhos)).includes('ok');
      console.log('Vigia:', aviso.titulo, chegou ? 'avisado' : aparelhos.length ? 'nenhum aparelho recebeu' : 'nenhum aparelho com os avisos ativados');
    }
    const fica = chegou ? feito : senao; // se não chegou a ninguém, tenta de novo no próximo minuto
    if (fica) await st.put('vigia', fica); else if (e) await st.delete('vigia');
  }

  async #seq() { return (this.seq ??= (await this.ctx.storage.get('seq')) ?? 0); }

  /** Cópia de uma conversa para a aba "Responder" do app. { nome, n, apagada } tira a conversa de lá. */
  async publicar(v) {
    const st = this.ctx.storage, antes = await st.get('c:' + v.nome);
    if (antes && antes.n >= v.n) return; // chegou fora de ordem
    await this.#seq();
    const seq = ++this.seq;
    await st.put({ ['c:' + v.nome]: { ...v, seq }, seq });
    this.#avisar(true);
    await this.#vigiar(v, antes).catch(e => console.error('Aviso no celular não marcado:', e.message));
  }

  async #conversasDesde(desde) {
    const ultimo = await this.#seq(), tudo = !(desde > 0 && desde <= ultimo);
    if (!tudo && desde === ultimo) return { tudo, ate: ultimo, lista: [] };
    const agora = Date.now(), todas = [];
    for (const [k, v] of await this.ctx.storage.list({ prefix: 'c:' })) {
      if (v.apagada && agora - v.n > LEMBRAR_APAGADA) { await this.ctx.storage.delete(k); continue; }
      if (v.seq > (tudo ? 0 : desde) && !(tudo && v.apagada)) todas.push(v);
    }
    todas.sort((a, b) => a.seq - b.seq);
    const lista = [];
    let tamanho = 0;
    for (const v of todas) {
      tamanho += new TextEncoder().encode(JSON.stringify(v)).length;
      if (lista.length && tamanho > MAX_CONVERSAS) return { tudo, ate: lista.at(-1).seq, lista }; // o resto vai na próxima
      lista.push(v);
    }
    return { tudo, ate: ultimo, lista };
  }

  /** O computador da loja está ligado e com internet? */
  async ligada() { return Date.now() - this.visto < LIGADA; }

  /** Para o app Conversas (src/painel.js). */
  async conversas(desde) { return { ...(await this.#conversasDesde(desde)), loja: await this.ligada(), acabou: (await this.casa())?.falta ?? '', fechadoHoje: await this.fechadoHoje() }; }

  /** Conta a tentativa antes de conferir a senha. false = passou do limite; espera 15 minutos. */
  async tentarSenha(quem) {
    const agora = Date.now(), todas = Object.fromEntries(Object.entries((await this.ctx.storage.get('senha')) ?? {}).filter(([, v]) => v.ate > agora));
    const v = todas[quem] ?? { n: 0, ate: agora + ESPERA_SENHA };
    if (v.n >= TENTATIVAS || (!todas[quem] && Object.keys(todas).length >= 1000)) return false;
    await this.ctx.storage.put('senha', { ...todas, [quem]: { ...v, n: v.n + 1 } });
    return true;
  }
  async acertouSenha(quem) {
    const { [quem]: _, ...outras } = (await this.ctx.storage.get('senha')) ?? {};
    await this.ctx.storage.put('senha', outras);
  }

  /** O que o atendente fez na aba "Responder". Repetir o mesmo id não envia duas vezes. */
  async #comandos(lista) {
    const feitos = [];
    for (const c of lista.slice(0, 20)) {
      if (typeof c?.id !== 'string' || typeof c.conversa !== 'string') continue;
      let r;
      try { r = await this.env.CONVERSA.getByName(c.conversa).comando(c); }
      catch (e) { console.error('Comando do app falhou:', e.message); r = { ok: false, erro: 'O bot não conseguiu fazer isso agora. Tente de novo.' }; }
      feitos.push({ id: c.id, ...r });
    }
    return feitos;
  }

  /** Troca com o app novo: tarefas, conversas, comandos do atendente e configurações da casa. */
  async trocarTudo({ respostas, desde, comandos, casa }) {
    if (casa && JSON.stringify(casa) !== JSON.stringify(await this.ctx.storage.get('casa'))) await this.ctx.storage.put('casa', casa);
    const feitos = await this.#comandos(comandos);
    return { tarefas: await this.trocar(respostas), feitos, conversas: await this.#conversasDesde(desde) };
  }

  async #guardarCardapio(r, agora) {
    const novo = Number(r.status) === 200 ? lerCardapio(r.corpo) : null;
    if (!novo) return console.error('Cardápio da comanda não serviu', r.status);
    this.pedirCardapio = agora + CARDAPIO_A_CADA;
    if (JSON.stringify(novo) !== JSON.stringify(await this.cardapio())) await this.ctx.storage.put('cardapio', novo);
  }

  async trocar(respostas) {
    const agora = this.visto = Date.now(), st = this.ctx.storage;
    for (const r of respostas.slice(0, 50)) {
      if (typeof r?.id !== 'string') continue;
      if (r.id === 'cardapio') { await this.#guardarCardapio(r, agora); continue; }
      if (r.id.startsWith('aviso:')) {
        // A equipe mudou a situação no app: pronto (retirada) ou saiu (entrega).
        const p = await st.get('a:' + r.id.slice(6));
        if (p) await this.env.CONVERSA.getByName(p.conversa).avisoDaComanda({ id: r.id, ...r.corpo }).catch(e => console.error('Aviso da comanda não entregue à conversa:', e.message));
        continue;
      }
      if (r.id.startsWith('andamento:')) {
        const id = r.id.slice(10), p = await st.get('a:' + id);
        if (p) await this.env.CONVERSA.getByName(p.conversa).andamentoDaComanda({ id, ...r.corpo }).catch(e => console.error('Andamento não entregue à conversa:', e.message));
        continue;
      }
      const situacao = r.id.startsWith('situacao:'), chave = situacao ? 'p:' + r.id.slice(9) : 't:' + r.id;
      const t = await st.get(chave);
      if (!t) continue;
      if (r.id === 'falta') {
        if (!this.entregues.has('falta')) continue; // há uma mudança mais nova na fila
        if (Number(r.status) === 200) await st.delete('falta');
        else {
          // Comanda antiga não conhece: vale o que foi escrito aqui, até alguém mudar por lá ou o dia virar.
          console.error('A comanda não guardou o "acabou hoje":', r.status);
          await st.put('falta', { ...(await st.get('falta')), indo: false, antes: (await st.get('casa'))?.falta });
        }
        await st.delete(chave); this.entregues.delete('falta');
        continue;
      }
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
      if (['cliente', 'consulta'].includes(t.tipo) && agora - t.em > VALIDADE_CONSULTA) { await st.delete(k); continue; }
      if (['decisao', 'andamento'].includes(t.tipo) && agora - t.em > VALIDADE_DECISAO) { await st.delete(k); continue; } // a situação do pedido diz o que valeu
      if (t.tipo === 'faltou' && agora - t.em > VALIDADE_FALTOU) { // a equipe já está vendo com o cliente
        await st.delete(k);
        await this.env.CONVERSA.getByName(t.conversa).daComanda({ tipo: t.tipo, id: t.id, status: 0, corpo: { erros: ['o computador da loja não respondeu'] } }).catch(e => console.error('Conversa não soube do aviso:', e.message));
        continue;
      }
      if (t.tipo === 'falta' && t.corpo.dia !== diaDaCasa()) { await st.delete(k); continue; }
      if (agora - (this.entregues.get(t.id) ?? 0) < REENTREGA || saem.length >= 20) continue;
      this.entregues.set(t.id, agora);
      saem.push({ id: t.id, metodo: t.metodo, caminho: t.caminho, corpo: t.corpo });
    }
    for (const [k, p] of await st.list({ prefix: 'a:' })) if (agora - p.em > LEMBRAR_CONVERSA) await st.delete(k);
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
