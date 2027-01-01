// Uma conversa por telefone. Guarda as mensagens, espera o cliente terminar de escrever,
// chama o bot e envia as respostas. Tudo o que demora roda no alarme, um por vez.
import { DurableObject } from 'cloudflare:workers';
import { lerMensagem } from './mensagem.js';
import { transcrever } from './audio.js';
import { enviar, digitando } from './whatsapp.js';
import { casa, criarPerguntar, erroFixo } from './claude.js';
import { criarPerguntarLocal, DESLIGADA } from './ia-local.js';

const NOVA_APOS = 6 * 3600_000;     // sem mensagens por 6 h, começa outra conversa
const VOLTAR_A_CADA = 60_000;       // a IA caiu: vê de minuto em minuto se ela voltou
const APAGAR_APOS = 24 * 3600_000;  // a conversa sai daqui depois de 1 dia e fica só no histórico (historico.js)
const ESPERAR_DECISAO = 40_000;    // confirmar ou recusar pelo app Conversas; menos que VALIDADE_DECISAO (fila.js)
const ESPERAR_SITUACAO = 12_000;    // a comanda busca a pergunta na hora, ou em até 5 s sem o aviso
const DESISTIR_APOS = 60 * 60_000;
const MAX_MENSAGENS = 120;
const FOTO = { pizzas: 5, paes: 2, pasteis: 3, sanduiches: 6, bebidas: 4 };

const CHAMAR = 'Vou chamar uma pessoa da equipe para ver isso com você, tá certo? É só um pouquinho.';
const SEM_LOJA = 'Seu pedido está montado, mas a loja ainda não me respondeu.\n\nAssim que ela receber, eu te aviso por aqui, viu?';
const SEM_PEDIDO = 'Desculpa, não consegui passar seu pedido para a loja, então ele *não foi feito*.\n\nSe ainda quiser, me chama de novo daqui a pouco.';
const LEMBRETE = 'Oi! Seu pedido está guardado, só falta o comprovante do Pix para ele ir para o preparo.\n\nSe já pagou, é só mandar por aqui, viu?';
const RECUSADO = 'A equipe não conseguiu aceitar seu pedido agora.\n\nUma pessoa vai falar com você por aqui.';
// O app da comanda exige uma forma de pagamento. Quem paga na retirada vai como dinheiro (sem taxa), com o aviso na observação.
// As duas formas vão em "pagamentos", em centavos, e já aparecem selecionadas na comanda. A 1.0.26 ou mais antiga não lê esse campo: só para ela, a divisão vai também na observação.
const dividido = (p, v) => { const { divide, ...q } = p; return { ...q, trocoPara: null, pagamentos: v.partes.map(x => ({ ...x, ...(x.forma === 'dinheiro' && v.troco && { troco: v.troco }) })), ...(!CARDAPIO.divide && { obs: [`PAGAMENTO DIVIDIDO: ${Bot.dizPartes(v.partes, v.troco)}`, p.obs].filter(Boolean).join('. ') }) }; };
const paraComanda = (p, v) => p.divide && v.partes ? dividido(p, v) : p.tipo !== 'retirada' || p.pagamento === 'pix' ? p : { ...p, ...(!p.pagamento && { pagamento: 'dinheiro', trocoPara: null }), obs: ['PAGA NA RETIRADA' + (p.pagamento ? '' : ', forma a combinar'), p.obs].filter(Boolean).join('. ') };
// O app da comanda não reabre pedido confirmado. A mudança vai como um pedido que substitui o anterior, e isso sai impresso em OBS.
const mudanca = (p, a) => a ? { ...p, obs: [`ALTERA O PEDIDO ${a.numero ? 'Nº ' + a.numero : 'ANTERIOR'}: vale só esta comanda, não fazer os dois`, p.obs].filter(Boolean).join('. ') } : p;
const CONFIRMADO = p => `Pedido confirmado, já estamos preparando! 🍕\n\nA gente avisa quando ${p.tipo === 'retirada' ? 'estiver pronto' : 'sair para entrega'}.`;

// O único aviso de situação que o cliente recebe: um por pedido, conforme o tipo. Os outros não existem de propósito.
const AVISO = { 'retirada:pronto': n => `Seu pedido${n} está pronto! 🍕\n\nJá pode vir buscar.`, 'entrega:saiuEntrega': n => `Seu pedido${n} já saiu para entrega! 🛵` };
const ANDAR = { retirada: 'pronto', entrega: 'saiu' }; // o passo que o app Conversas marca, o mesmo que avisa o cliente
const falta = p => p.tipo === 'retirada' ? p.situacao === 'preparando' : ['preparando', 'pronto'].includes(p.situacao);
const AVISO_VELHO = 30 * 60_000; // a loja ficou sem internet: tarde demais para dizer que saiu

export class Conversa extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.juntar = Number(env.JUNTAR_MS) || 2500;  // espera o cliente terminar de mandar em pedaços
    // A IA local começa a pensar já nessa pausa; a resposta só sai no fim dela. Com o Claude não, porque a pergunta descartada seria paga.
    this.cedo = env.IA_KEY && env.PENSAR_CEDO === 'sim' ? Number(env.CEDO_MS) || 400 : 0;
    this.avisar = Number(env.AVISAR_MS) || 60_000; // a loja não respondeu: avisa o cliente
    this.lembrar = Number(env.LEMBRAR_MS) || 10 * 60_000; // Pix sem comprovante: um lembrete só
    ctx.blockConcurrencyWhile(async () => { this.s = (await ctx.storage.get('s')) ?? null; });
  }

  /** Com NUMEROS_TESTE, o modo de teste vale só para eles: o cliente de verdade nunca lê "[teste]" nem usa #nova. */
  #ehTeste(numeroId) {
    const so = String(this.env.NUMEROS_TESTE ?? '').split(',').map(x => x.trim()).filter(Boolean);
    return this.env.MODO_TESTE === 'sim' && (!so.length || so.includes(numeroId));
  }
  get teste() { return this.#ehTeste(this.s?.numeroId); }
  #casa() {
    const s = this.s, cfg = casa(this.env, s?.cadastro, this.app, new Date(), this.teste, this.botao);
    // Quem começou o pedido antes das 22h termina de pedir.
    if (!cfg.fechadoHoje && !cfg.horario && cfg.hora >= '22:00' && cfg.hora < '22:30' && s?.c.pedido.itens.length && ['bot', 'conferir'].includes(s.c.estado)) cfg.hora = '21:59';
    return cfg;
  }

  #nova(base) {
    return { ...base, hid: crypto.randomUUID(), c: Bot.nova(), pedidoId: crypto.randomUUID(), cadastro: '', enviado: '', retida: null, paraFila: [], prazos: {}, saida: [], falhas: 0, vez: (this.s?.vez ?? 0) + 1, vistos: this.s?.vistos ?? [], respondido: 0, fechado: '', feitos: this.s?.feitos ?? [], n: this.s?.n ?? 0 };
  }
  async #salvar() {
    if (!this.s) return; // encerrada pelo app
    await this.ctx.storage.put('s', this.s);
    const t = Object.values(this.s.prazos).filter(Boolean);
    if (t.length) await this.ctx.storage.setAlarm(Math.min(...t));
  }
  /** Grava e manda a cópia da conversa para o app. Sem ela o bot continua funcionando. */
  async #salvarEPublicar() {
    if (this.s) this.s.hid ??= crypto.randomUUID(); // conversa de antes do histórico
    await this.#salvar();
    const s = this.s;
    if (!s) return;
    try { await this.#guardar(); }
    catch (e) { console.error('Conversa não guardada:', e.message); if (this.s === s) { s.prazos.guardar = Date.now() + 60_000; await this.#salvar(); } }
    if (!this.env.COMANDA_KEY || this.s !== s) return;
    try {
      await this.#atualizarCardapio();
      if (this.s !== s) return;
      s.n = Math.max(Date.now(), (s.n ?? 0) + 1);
      await this.env.FILA.getByName('loja').publicar(this.#copia());
      delete s.prazos.publicar;
    } catch (e) { console.error('Conversa não chegou ao app:', e.message); s.prazos.publicar = Date.now() + 5000; }
    if (this.s === s) await this.#salvar();
  }
  /** Cópia para o histórico, que não tem prazo. Tira a cópia antes de qualquer espera. */
  async #guardar() {
    if (!this.s?.c.msgs.length) return;
    this.s.hid ??= crypto.randomUUID();
    const { n, digitando, enviando, comanda, decisao, avisoDecisao, andamento, ...v } = this.#copia();
    return this.env.HISTORICO.getByName('loja').guardar(v);
  }
  #copia() {
    const s = this.s, c = s.c, v = Bot.validar(c.pedido, this.#casa());
    return {
      nome: s.nome, hid: s.hid, inicio: c.msgs[0]?.hora ?? s.ultima, n: s.n, fone: s.fone, ultima: s.ultima, estado: c.estado, motivo: c.motivo, resumo: c.resumo, cadastro: s.cadastro, ...(s.fechado === 'confirmado' && { confirmado: true }),
      pedidoId: s.enviado ? s.pedidoId : '', enviando: !!s.retida, digitando: !!s.prazos.responder || !!this.pensando,
      msgs: c.msgs.map(m => ({ de: m.de, texto: m.audio && !m.texto ? '[Áudio]' : m.texto, hora: m.hora, ...(m.id && { id: m.id }), ...(m.envio && { envio: m.envio }),
        ...(m.audio && m.id && { audio: true }), ...(m.midia && { midia: m.midia.tipo || 'arquivo' }), ...(m.fotos && { fotos: m.fotos.map(f => `${s.origem}/cardapio/cardapio-${FOTO[f]}.jpg`) }) })),
      ...(c.estado === 'conferir' && !s.retida && { comanda: s.comanda, decisao: s.decisao?.acao, avisoDecisao: s.avisoDecisao }),
      ...(s.andamento?.length && { andamento: s.andamento.map(({ indo, ...p }) => ({ ...p, falta: falta(p), indo: !!indo })) }),
      pedido: c.pedido, conta: { linhas: v.linhas, bairro: v.bairro?.nome ?? '', taxa: v.taxa, maquina: v.maquina, total: v.total, troco: v.troco, falta: v.falta, dividido: v.partes ? Bot.dizPartes(v.partes, v.troco) : '' },
    };
  }
  async #apagarTudo() {
    const { nome, n } = this.s;
    this.#largarPedido();
    this.abortar?.abort();
    this.s = null;
    await this.ctx.storage.deleteAlarm(); await this.ctx.storage.deleteAll();
    if (this.env.COMANDA_KEY) await this.env.FILA.getByName('loja').publicar({ nome, n: Math.max(Date.now(), (n ?? 0) + 1), apagada: true }).catch(e => console.error('O app não soube que a conversa acabou:', e.message));
  }
  #dizer(texto) { this.s.c.msgs.push({ de: 'bot', texto, hora: Date.now() }); this.#mandar({ texto }); }
  #mandar(...m) { for (const x of m) if (x.pix && !x.pix.teste) this.s.cobrado = x.texto; this.s.saida.push(...m); this.s.prazos.enviar = Date.now(); }
  #nota(texto) { if (this.teste) this.#mandar({ texto: `_[teste] ${texto}_` }); }
  #pessoa(motivo, fala, semIa = false) {
    this.s.c.estado = 'atendente'; this.s.c.motivo = motivo;
    this.s.semIa = semIa; if (semIa && this.env.IA_KEY) this.s.prazos.voltar = Date.now() + (Number(this.env.VOLTAR_MS) || VOLTAR_A_CADA);
    if (fala) this.#dizer(fala);
    this.#nota(`Aqui uma pessoa assumiria a conversa. Motivo: ${motivo} Mande #nova para recomeçar.`);
  }
  /** A mudança não passou: vale o pedido que a equipe já tinha confirmado. */
  #semMudanca(porque) {
    Bot.voltarAoConfirmado(this.s.c); this.s.fechado = 'confirmado';
    this.#dizer(Bot.naoMudou(this.s.c, this.#casa(), porque));
  }
  #largarPedido() { if (this.s?.enviado) this.ctx.waitUntil(this.env.FILA.getByName('loja').esquecer(this.s.pedidoId).catch(() => {})); }

  // ---- Chamadas de fora ----

  async receber({ nome, numeroId, fone, origem, m }) {
    const agora = Date.now(), base = { nome, numeroId, fone, origem };
    if (this.s?.vistos.includes(m.id)) return; // a Meta às vezes repete
    let lida = lerMensagem(m);
    if (lida?.reacao) {
      const ult = this.s?.c.msgs.at(-1);
      if (this.s?.c.estado !== 'bot' || !this.s.c.mostrada || ult?.de !== 'bot' || !ult.texto?.includes('*Total: ')) return;
      lida = { texto: lida.texto };
    }
    const comando = this.#ehTeste(numeroId) ? lida?.texto?.trim().toLowerCase() : '';
    const falso = comando === '#pedido', recomeca = comando === '#nova' || falso;
    if (!this.s || recomeca || agora - this.s.ultima > NOVA_APOS) {
      // Sem esperar: outra mensagem poderia entrar no meio da troca.
      if (this.s) this.ctx.waitUntil(this.#guardar().catch(e => console.error('Conversa anterior não guardada:', e.message)));
      this.#largarPedido();
      this.abortar?.abort();
      this.s = this.#nova(base);
      if (this.env.COMANDA_KEY) this.s.semCadastro = !!this.s.paraFila.push({ id: 'cliente-' + this.s.pedidoId, tipo: 'cliente', metodo: 'GET', caminho: '/bot/cliente?telefone=' + fone });
    }
    const s = Object.assign(this.s, base);
    s.vistos = [...s.vistos, m.id].slice(-100);
    s.ultima = agora;
    s.prazos.apagar = agora + APAGAR_APOS;
    if (falso) await this.#pedidoFalso();
    else if (comando === '#pix') await this.#pixDeTeste();
    else if (recomeca) this.#nota('Conversa nova. Pode escrever como cliente.');
    else if (lida) {
      s.c.msgs.push({ de: 'cliente', hora: agora, ...lida, ...((lida.midia || lida.audio) && { id: m.id }) });
      const arquivo = lida.midia ?? (lida.audio && { id: lida.audio, tipo: lida.tipoAudio });
      if (arquivo) this.ctx.waitUntil(this.env.HISTORICO.getByName(nome).guardarArquivo({ id: m.id, nome, midia: arquivo.id, tipo: arquivo.tipo }).catch(e => console.error('Arquivo não anotado:', e.message)));
      s.ultimaMsg = m.id;
      const atende = ['bot', 'conferir', 'cozinha'].includes(s.c.estado); // depois do pedido confirmado, o bot continua
      if (s.c.msgs.length - (s.c.desde ?? 0) > MAX_MENSAGENS && atende) this.#pessoa('Conversa longa demais.', CHAMAR);
      else if (atende) {
        // Se o bot já estava pensando, a resposta antiga é descartada e ele lê tudo de novo.
        s.vez++; s.falhas = 0;
        this.abortar?.abort();
        const completa = Bot.completa(s.c, this.#casa());
        s.prazos.responder = s.soltar = agora + (completa ? Math.min(1000, this.juntar) : this.juntar);
        s.cedo = !!this.cedo && !completa;
        if (s.cedo && !s.semCadastro) s.prazos.responder = Math.min(s.soltar, agora + this.cedo);
      } else if (s.semIa) s.prazos.voltar ??= agora; // com uma pessoa atendendo, o bot fica quieto
    }
    if (s.paraFila.length) s.prazos.fila = agora;
    await this.#salvarEPublicar();
  }

  /** Atendente na aba "Responder" do app: responder, assumir, devolver, cadastro ou nova. Só no app Conversas: confirmar, recusar, andar e apagar. */
  async comando({ id, tipo, texto, versao, pedido }) {
    const s = this.s, nao = erro => ({ ok: false, erro });
    if (!s) return ['nova', 'apagar'].includes(tipo) ? { ok: true } : nao('Esta conversa já foi encerrada.');
    s.feitos ??= [];
    if (s.feitos.includes(id)) return { ok: true }; // o app repetiu porque não recebeu a resposta
    const c = s.c, humano = ['atendente', 'recusado', 'cozinha'].includes(c.estado);
    texto = String(texto ?? '').trim();
    if (['responder', 'assumir'].includes(tipo) && c.estado === 'atendente') { s.semIa = false; delete s.prazos.voltar; } // uma pessoa cuida daqui
    if (tipo === 'responder') {
      if (!texto) return nao('Escreva a resposta.');
      if (texto.length > 4000) return nao('Resposta grande demais.');
      if (!humano) return nao('O bot está atendendo. Toque em Assumir para responder.');
      if (Date.now() - s.ultima > APAGAR_APOS) return nao('Passou de 24 horas da última mensagem do cliente; o WhatsApp não deixa responder.');
      if (c.estado === 'cozinha') { s.vez++; this.abortar?.abort(); delete s.prazos.responder; c.estado = 'atendente'; c.motivo = 'Um atendente assumiu a conversa.'; } // sem os dois respondendo juntos
      c.msgs.push({ de: 'atendente', texto, hora: Date.now(), id, envio: 'enviando' });
      this.#mandar({ texto, ref: id });
    } else if (tipo === 'assumir') {
      if (!humano || c.estado === 'cozinha') {
        s.vez++; this.abortar?.abort(); delete s.prazos.responder;
        c.estado = 'atendente'; c.motivo = 'Um atendente assumiu a conversa.';
      }
    } else if (tipo === 'devolver') {
      // Sem a IA, o bot devolveria a conversa na próxima mensagem, e o cliente leria de novo que vai chamar alguém.
      if (this.env.IA_KEY && !(await this.env.IA.getByName('loja').ligada())) return nao('A IA do bot está desligada no computador da loja. Ligue ela para devolver a conversa.');
      if (this.s !== s || c !== s.c) return nao('A conversa mudou agora. Tente de novo.');
      if (humano) {
        c.motivo = '';
        if (s.fechado === 'confirmado' && c.confirmado) c.estado = 'cozinha'; // volta a atender sabendo do pedido
        else if (s.fechado) {
          // O pedido anterior já foi fechado na comanda: o próximo é outro.
          s.pedidoId = crypto.randomUUID(); s.enviado = ''; s.cobrado = ''; c.mostrada = '';
          if (s.fechado === 'confirmado') c.pedido = Bot.nova().pedido;
          s.fechado = ''; c.estado = 'bot';
        } else if (s.enviado && s.enviado === JSON.stringify(c.pedido) && !s.recusadoPelaComanda) c.estado = 'conferir'; // ainda espera a equipe
        else { c.estado = 'bot'; c.mostrada = ''; s.enviado = ''; }
        s.recusadoPelaComanda = false; s.falhas = 0; s.vez++;
        this.#retomar();
      }
    } else if (tipo === 'confirmar' || tipo === 'recusar') {
      const ligada = await this.env.FILA.getByName('loja').ligada();
      if (this.s !== s || c !== s.c || c.estado !== 'conferir' || !s.comanda || s.retida) return nao('Este pedido não está mais esperando conferência.');
      if (s.decisao) return s.decisao.acao === tipo ? { ok: true } : nao('Espere a comanda responder.');
      if (s.comanda.versao !== versao) return nao('O pedido mudou. Confira de novo.');
      if (!ligada) return nao('O computador da loja está desligado ou sem internet. O pedido continua esperando.');
      // Quem decide é a comanda: ela só aceita a versão que a pessoa viu, e uma vez só.
      s.decisoes = (s.decisoes ?? 0) + 1;
      s.decisao = { acao: tipo, id: `${s.pedidoId}.d${s.decisoes}` }; s.avisoDecisao = '';
      s.paraFila.push({ id: s.decisao.id, tipo: 'decisao', metodo: 'POST', caminho: '/bot/decisao', corpo: { pedidoId: s.pedidoId, acao: tipo, versao } });
      s.prazos.fila = Date.now(); s.prazos.decidir = Date.now() + ESPERAR_DECISAO;
    } else if (tipo === 'andar') {
      const ligada = await this.env.FILA.getByName('loja').ligada(), p = s.andamento?.find(x => x.id === pedido);
      if (this.s !== s || !p || !falta(p)) return nao('Este pedido já mudou na comanda.');
      if (p.indo) return { ok: true };
      if (!ligada) return nao('O computador da loja está desligado ou sem internet. O cliente não foi avisado.');
      // Só muda a situação na comanda. O aviso ao cliente vem de lá, o mesmo de quando a equipe muda no app dela.
      s.passos = (s.passos ?? 0) + 1;
      Object.assign(p, { indo: `${p.id}.a${s.passos}`, ate: Date.now() + ESPERAR_DECISAO, erro: '' });
      s.paraFila.push({ id: p.indo, tipo: 'andamento', metodo: 'POST', caminho: '/bot/decisao', corpo: { pedidoId: p.id, acao: ANDAR[p.tipo] } });
      s.prazos.fila = Date.now(); s.prazos.andar = p.ate;
    } else if (tipo === 'cadastro') s.cadastro = texto.slice(0, 300);
    else if (tipo === 'nova' || tipo === 'apagar') {
      if (s.retida || (c.estado === 'conferir' && s.enviado)) return nao('Confirme ou recuse o pedido antes de encerrar esta conversa.');
      // Encerrar continua no histórico; apagar tira de lá também (painel.js).
      if (tipo === 'nova') await this.#guardar().catch(e => console.error('Conversa encerrada não guardada:', e.message));
      if (this.s !== s) return { ok: true };
      await this.#apagarTudo();
      return { ok: true };
    } else return nao('O bot não conhece esse comando. Atualize o bot.');
    s.feitos = [...s.feitos, id].slice(-50);
    await this.#salvarEPublicar();
    return { ok: true };
  }

  /** A IA tinha caído: o cliente ainda espera a resposta do bot, e não só o aviso de que ia chamar alguém. */
  #retomar() {
    const s = this.s, c = s.c;
    if (s.semIa && c.msgs.at(-1)?.texto === CHAMAR) {
      const aviso = c.msgs.pop();
      c.msgs.splice(c.msgs.findLastIndex(m => m.de !== 'cliente') + 1, 0, aviso);
    }
    s.semIa = false; delete s.prazos.voltar;
    if (c.msgs.at(-1)?.de === 'cliente') s.prazos.responder = Date.now();
  }
  /** Ninguém assumiu e a IA voltou: o bot continua de onde parou. */
  async #voltarSozinho() {
    const s = this.s, c = s.c, vale = () => this.s === s && s.semIa && c === s.c && c.estado === 'atendente';
    if (!vale() || Date.now() - s.ultima > NOVA_APOS || s.voltou === s.ultima) return; // uma vez por mensagem do cliente: a IA pode estar ligada e com defeito
    if (!(await this.env.IA.getByName('loja').ligada())) { if (vale()) s.prazos.voltar = Date.now() + VOLTAR_A_CADA; return; }
    if (!vale()) return;
    Object.assign(c, { estado: s.semIa, motivo: '' }); s.falhas = 0; s.vez++; s.voltou = s.ultima;
    this.#retomar();
  }

  /** O cartão do Pix não serviu: manda só o código, antes do que ainda falta sair. */
  #pixEmTexto(texto, erro, primeiro = false) {
    const resto = primeiro ? this.s.saida.splice(0) : [];
    this.#mandar({ texto });
    this.#nota(`O WhatsApp não aceitou o cartão do Pix (erro ${erro ?? 'desconhecido'}), então mandei o código em texto.`);
    this.s.saida.push(...resto);
  }

  /** A Meta aceitou a mensagem e avisou depois que ela não chegou. Só importa para o cartão do Pix. */
  async naoChegou({ id, erro }) {
    const s = this.s, cartao = s?.cartoes?.find(x => x.id === id);
    if (!cartao) return;
    s.cartoes = s.cartoes.filter(x => x !== cartao);
    console.error('O cartão do Pix não chegou', erro);
    this.#pixEmTexto(cartao.texto, erro);
    await this.#salvar();
  }

  /** #pix: mostra a cobrança de R$ 0,01 sem fazer pedido. */
  async #pixDeTeste() {
    await this.#atualizarCardapio();
    const m = Bot.mensagemPix(1, casa(this.env, '', this.app));
    if (!m) return this.#nota('A chave Pix está vazia ou em um formato que não reconheci. Confira no app, na aba Responder.');
    this.#mandar({ texto: m.texto, pix: { ...m.pix, ref: crypto.randomUUID(), teste: true } });
    this.#nota('Cobrança de teste de R$ 0,01. Cole no app do banco e confira o nome e o valor. Não precisa pagar.');
  }

  /** Arquivo que o cliente mandou, pelo id da mensagem. */
  async midia(id) {
    const m = id && this.s?.c.msgs.find(x => x.id === id);
    return m?.midia ?? (m?.audio ? { id: m.audio, tipo: m.tipoAudio ?? 'audio/ogg' } : null);
  }

  /** Guarda o pedido como está na comanda, para conferir pelo app Conversas. Comanda antiga não manda "versao". */
  #verComanda({ versao, numero, total, comanda }) {
    const nova = versao && comanda ? { versao, numero, total, ...comanda } : null, s = this.s;
    if (JSON.stringify(nova) === JSON.stringify(s.comanda ?? null)) return false;
    s.comanda = nova;
    return true;
  }

  /** Resposta da comanda a uma tarefa: cadastro do cliente, pedido enviado ou situação do pedido. */
  async daComanda({ tipo, id, status, corpo }) {
    const s = this.s;
    if (!s) return;
    if (tipo === 'decisao') {
      if (s.decisao?.id === id) {
        s.decisao = null; delete s.prazos.decidir;
        if (status !== 200) s.avisoDecisao = `${Array.isArray(corpo.erros) ? corpo.erros.join('; ') : `A comanda respondeu com erro ${status}`}.`;
      }
      // O corpo já diz a situação do pedido, também quando a comanda não aceitou.
      if (corpo.estado) { tipo = 'situacao'; status = 200; }
    }
    if (tipo === 'andamento') {
      const p = s.andamento?.find(x => x.indo === id);
      if (p) Object.assign(p, { indo: '', erro: status === 200 ? '' : `${Array.isArray(corpo.erros) ? corpo.erros.join('; ') : `A comanda respondeu com erro ${status}`}.` });
      if (p) this.#andou({ id: p.id, ...corpo });
    } else if (tipo === 'consulta') {
      if (s.consulta?.id === id && !s.consulta.pedidos && s.prazos.responder) {
        s.consulta.pedidos = status === 200 && Array.isArray(corpo.pedidos) ? corpo.pedidos : null;
        s.prazos.responder = Date.now();
      }
    } else if (tipo === 'faltou') this.#avisoFaltaVoltou(id, status, corpo);
    else if (tipo === 'cliente') {
      if (id === 'cliente-' + s.pedidoId) {
        s.semCadastro = false; // a IA esperava o endereço do cliente para começar
        if (s.cedo && s.prazos.responder) s.prazos.responder = Math.min(s.prazos.responder, Math.max(Date.now(), s.ultima + this.cedo));
      }
      if (id === 'cliente-' + s.pedidoId && status === 200 && corpo.endereco) s.cadastro = [corpo.endereco, corpo.referencia, corpo.bairro && `bairro ${corpo.bairro}`].filter(Boolean).join(', ');
    } else if (id !== s.pedidoId && !id.startsWith(s.pedidoId + '.')) return; // de uma conversa anterior
    else if (tipo === 'pedido') {
      if (id !== s.tarefa || !s.retida) return;
      const falas = s.retida;
      s.retida = null; delete s.prazos.avisar; delete s.prazos.desistir;
      if (status === 200) {
        this.#mandar(...falas);
        this.#verComanda(corpo);
        if (falas.some(f => f.pix)) s.prazos.comprovante = Date.now() + this.lembrar;
        await this.env.FILA.getByName('loja').acompanhar(s.pedidoId, s.nome);
      } else {
        console.error('A comanda recusou o pedido', status);
        s.recusadoPelaComanda = true;
        if (corpo.estado) s.fechado = corpo.estado; // 409: a equipe já tinha fechado este pedido
        const erros = Array.isArray(corpo.erros) ? corpo.erros.join('; ') : `erro ${status}`;
        this.#pessoa(`A comanda não aceitou o pedido: ${erros}.`, CHAMAR);
      }
    } else if (tipo === 'situacao' && status === 200 && corpo.estado === 'conferir') {
      // Pergunta a cada 10 segundos: só grava quando alguém mexeu na comanda.
      const mudou = !s.retida && this.#verComanda(corpo);
      if (!mudou && id === s.pedidoId) return;
    } else if (tipo === 'situacao' && status === 200) {
      await this.env.FILA.getByName('loja').esquecer(s.pedidoId);
      this.#andou({ id: s.pedidoId, ...corpo });
      // Uma mudança do pedido já está a caminho da comanda: a resposta dela decide.
      if (s.retida) return;
      s.fechado = corpo.estado;
      if (s.c.estado === 'conferir' && corpo.estado === 'confirmado') {
        const numero = corpo.numero ?? s.comanda?.numero, mudou = !!s.c.altera;
        Object.assign(s.c, { estado: 'cozinha', confirmado: Date.now(), numero });
        if (mudou) this.#mandar(...Bot.mudancaAceita(s.c, this.#casa()).map(m => ({ texto: m.texto, ...(m.pix && { pix: { ...m.pix, ref: crypto.randomUUID() } }) })));
        else this.#dizer(CONFIRMADO(s.c.pedido));
      } else if (s.c.estado === 'conferir' && s.c.altera) this.#semMudanca('Não deu mais tempo de mudar.');
      else if (s.c.estado === 'conferir') this.#pessoa('A equipe recusou o pedido na comanda.', RECUSADO);
      else if (s.c.estado === 'bot') { s.vez++; this.abortar?.abort(); delete s.prazos.responder; this.#pessoa('O pedido foi fechado na comanda enquanto o cliente mudava algo.', CHAMAR); }
    }
    await this.#salvarEPublicar();
  }

  /** Em que passo da comanda está cada pedido confirmado. Comanda antiga não manda "situacao". */
  #andou({ id, estado, numero, tipo, situacao }) {
    const s = this.s, p = s.andamento?.find(x => x.id === id);
    if (!situacao || !ANDAR[tipo] || (!p && estado !== 'confirmado')) return;
    if (p) Object.assign(p, { numero, tipo, situacao }, !falta({ tipo, situacao }) && { erro: '' });
    else s.andamento = [...(s.andamento ?? []), { id, numero, tipo, situacao, erro: '', indo: '' }].slice(-5);
  }
  async andamentoDaComanda(a) {
    if (!this.s) return;
    const antes = JSON.stringify(this.s.andamento);
    this.#andou(a);
    if (JSON.stringify(this.s.andamento) !== antes) await this.#salvarEPublicar(); // o computador repete se não souber que chegou
  }

  /** A equipe marcou no app que o pedido ficou pronto ou saiu. Vale também com uma pessoa atendendo ou outro pedido começado. */
  async avisoDaComanda({ id, tipo, situacao, numero, em }) {
    const s = this.s, fala = AVISO[`${tipo}:${situacao}`];
    if (!s || !fala || s.feitos?.includes(id) || Date.now() - em > AVISO_VELHO || Date.now() - s.ultima > APAGAR_APOS) return;
    s.feitos = [...(s.feitos ?? []), id].slice(-50); // o computador repete se não souber que chegou
    const texto = fala(numero ? ` nº ${numero}` : ''), msgs = s.c.msgs;
    // Se o cliente espera uma resposta, a mensagem dele continua sendo a última, para o bot não deixar de responder.
    const i = s.prazos.responder || this.pensando ? msgs.findLastIndex(m => m.de !== 'cliente') + 1 : msgs.length;
    msgs.splice(i, 0, { de: 'bot', texto, hora: Date.now() });
    this.#mandar({ texto });
    await this.#salvarEPublicar();
  }

  // ---- Trabalho demorado ----

  async alarm() {
    if (!this.s) return;
    const venceu = k => { const v = this.s?.prazos[k]; if (!v || v > Date.now()) return false; delete this.s.prazos[k]; return true; };
    if (venceu('apagar')) {
      const s = this.s;
      try { await this.#guardar(); } // só sai daqui depois de estar no histórico
      catch (e) { console.error('Conversa não guardada:', e.message); s.prazos.apagar ??= Date.now() + 10 * 60_000; }
      if (this.s !== s || s.prazos.apagar) return this.#salvar(); // falhou, ou o cliente escreveu agora
      return this.#apagarTudo();
    }
    if (venceu('voltar')) await this.#voltarSozinho();
    venceu('publicar'); venceu('guardar'); // as cópias vão no fim
    if (venceu('fila')) await this.#paraFila();
    if (venceu('enviar')) await this.#enviarTudo();
    if (venceu('responder')) {
      this.pensando = true; // aparece como "digitando" no app
      try { await this.#responder(); } finally { this.pensando = false; }
      if (!this.s) return; // encerrada pelo app enquanto o bot pensava
    }
    if (venceu('decidir') && this.s.decisao) {
      const s = this.s, voltou = await this.env.FILA.getByName('loja').cancelar(s.decisao.id);
      s.decisao = null;
      s.avisoDecisao = voltou ? 'O computador da loja não respondeu. O pedido continua esperando.' : 'O computador da loja recebeu, mas não respondeu. Espere um pouco antes de tentar de novo.';
      if (this.s !== s) return;
    }
    if (venceu('andar')) {
      const s = this.s, agora = Date.now();
      for (const p of s.andamento ?? []) {
        if (!p.indo) continue;
        if (p.ate > agora) { s.prazos.andar = Math.min(s.prazos.andar ?? p.ate, p.ate); continue; }
        const id = p.indo, voltou = await this.env.FILA.getByName('loja').cancelar(id);
        if (this.s !== s) return;
        if (p.indo === id) Object.assign(p, { indo: '', erro: voltou ? 'O computador da loja não respondeu. O cliente não foi avisado.' : 'O computador da loja recebeu, mas não respondeu. Espere um pouco antes de tentar de novo.' });
      }
    }
    if (venceu('comprovante') && this.s.c.estado === 'conferir' && this.s.cobrado && !this.s.retida && !Bot.falouDoPix(this.s.c)) this.#dizer(LEMBRETE);
    if (venceu('avisar') && this.s.retida) this.#dizer(SEM_LOJA);
    if (venceu('desistir') && this.s.retida) {
      if (await this.env.FILA.getByName('loja').cancelar(this.s.tarefa)) { this.s.retida = null; this.s.enviado = ''; this.s.c.mostrada = ''; if (this.s.c.altera) this.#semMudanca('Desculpa, não consegui passar a mudança para a loja.'); else { if (this.s.c.estado === 'conferir') this.s.c.estado = 'bot'; this.#dizer(SEM_PEDIDO); } }
      else this.s.prazos.desistir = Date.now() + this.avisar; // a loja já buscou; a resposta está a caminho
    }
    if (venceu('fila')) await this.#paraFila();
    if (venceu('enviar')) await this.#enviarTudo();
    if (this.s) await this.#salvarEPublicar();
  }

  async #paraFila() {
    const s = this.s;
    try {
      while (s.paraFila.length) {
        await this.env.FILA.getByName('loja').enfileirar({ ...s.paraFila[0], conversa: s.nome });
        s.paraFila.shift();
      }
    } catch (e) { console.error('Fila da comanda falhou:', e.message); s.prazos.fila = Date.now() + 5000; }
  }

  async #enviarTudo() {
    const s = this.s;
    await this.digitando;
    while (s.saida.length) {
      const m = s.saida[0], r = await enviar(this.env, s.numeroId, s.fone, m);
      if (r === 'tentar' && (m.vezes = (m.vezes ?? 0) + 1) < 4) { s.prazos.enviar = Date.now() + 5000 * m.vezes; return; }
      if (this.s !== s) return; // encerrada pelo app no meio do envio
      s.saida.shift();
      if (m.wamid) s.cartoes = [...(s.cartoes ?? []), { id: m.wamid, texto: m.texto }].slice(-5);
      if (m.pix && r !== 'ok') this.#pixEmTexto(m.texto, m.erro, true);
      const fala = m.ref && s.c.msgs.find(x => x.id === m.ref);
      if (fala) fala.envio = r === 'ok' ? 'enviada' : 'falhou';
      await this.ctx.storage.put('s', this.s); // o que já saiu não se repete
    }
  }

  /** Usa os preços do app da comanda. Sem eles, vale a cópia de src/bot/cardapio.js. */
  async #atualizarCardapio() {
    try {
      const loja = this.env.FILA.getByName('loja'), [novo, app, botao] = await Promise.all([loja.cardapio(), loja.casa(), loja.botaoFechado()]);
      if (novo) globalThis.CARDAPIO = novo;
      this.app = app; this.botao = botao;
    } catch (e) { console.error('Não deu para ler o cardápio da loja:', e.message); }
  }

  async #responder() {
    const s = this.s, vez = s.vez, velha = () => this.s !== s || s.vez !== vez;
    if (s.cedo && Date.now() < s.soltar) {
      // Com outra pergunta na IA, começar cedo só atrasaria quem já está esperando.
      const ocupada = await this.env.IA.getByName('loja').ocupada();
      if (velha()) return;
      if (ocupada) { s.cedo = false; s.prazos.responder = s.soltar; return; }
    }
    // Sai junto com a pergunta à IA, sem segurar. #enviarTudo espera por ele, para não aparecer depois da resposta.
    if (s.ultimaMsg) this.ctx.waitUntil(this.digitando = digitando(this.env, s.numeroId, s.ultimaMsg));
    for (const m of s.c.msgs) if (m.audio && !m.texto) {
      const t = await transcrever(this.env, m.audio);
      m.texto = t ? `[Áudio] ${t}`.slice(0, 2000) : '[Áudio que não deu para entender]';
    }
    await this.#salvar();
    await this.#atualizarCardapio();
    if (velha()) return;

    // "Já saiu?": procura no banco da comanda antes de responder. Sem resposta (loja desligada ou app antigo), segue sem a situação.
    if (this.env.COMANDA_KEY && Bot.querSituacao(s.c)) {
      const q = s.consulta, loja = this.env.FILA.getByName('loja');
      if (q?.vez !== vez) {
        if (await loja.ligada()) {
          if (velha()) return;
          s.consulta = { vez, id: `situacao-${s.pedidoId}.${vez}`, ate: Date.now() + ESPERAR_SITUACAO };
          s.paraFila.push({ id: s.consulta.id, tipo: 'consulta', metodo: 'GET', caminho: '/bot/situacao?telefone=' + s.fone });
          s.prazos.fila = Date.now(); s.prazos.responder = s.consulta.ate;
          return;
        }
        if (velha()) return;
      }
    } else s.consulta = null;

    // Com IA_KEY, quem responde é a IA local, sem custo. Sem ela, o Claude.
    const local = !!this.env.IA_KEY;
    if (!local && !this.env.ANTHROPIC_API_KEY) {
      if (!this.teste) return this.#pessoa('O bot está sem IA.', CHAMAR);
      const novas = s.c.msgs.slice(s.respondido).filter(m => m.de === 'cliente').map(m => m.texto).join('\n');
      this.#mandar({ texto: `Recebi: ${novas}` });
      this.#nota('O bot ainda está sem IA.');
      s.respondido = s.c.msgs.length;
      return;
    }

    // O último pedido confirmado, para "quero o de sempre". Sem ele, o bot pergunta.
    if (s.c.anterior === undefined) {
      const a = await this.env.HISTORICO.getByName('loja').ultimoPedido(s.nome).catch(e => { console.error('Último pedido não lido:', e.message); return null; });
      if (velha()) return;
      s.c.anterior ??= a;
    }
    const cfg = this.#casa(), copia = structuredClone(s.c);
    // Fora do horário, com o computador da loja desligado: ninguém viria. Diz quando abre e continua com o bot.
    // No dia em que a pizzaria não abre, a primeira resposta é sempre essa; depois dela, a IA tira dúvidas.
    if (local && s.c.estado === 'bot' && Bot.fechado(cfg)) {
      const aviso = Bot.avisoFechado(cfg), falta = s.c.msgs.findLast(m => m.de !== 'cliente')?.texto !== aviso, ligada = await this.env.IA.getByName('loja').ligada();
      if (velha()) return;
      if (!ligada || cfg.fechadoHoje && !s.c.msgs.some(m => m.texto === aviso)) { if (falta) this.#dizer(aviso); return; }
    }
    if (velha()) return;
    let antes = copia.msgs.length;
    if (s.consulta?.vez === vez && s.consulta.pedidos) copia.situacao = s.consulta.pedidos;
    copia.cobrado = s.cobrado ?? ''; // só a cobrança que já saiu; a que espera a loja não conta
    this.abortar = new AbortController();
    try {
      await Bot.responder(copia, cfg, local ? criarPerguntarLocal(this.env, cfg, this.abortar.signal) : criarPerguntar(this.env, cfg, this.abortar.signal));
    } catch (e) {
      if (velha()) return;
      console.error('O bot não conseguiu responder:', e.status ?? '', e.name, local ? e.message : e.error?.error?.type ?? '');
      if (!erroFixo(e) && ++s.falhas < 3) { s.prazos.responder = Date.now() + 4000 * s.falhas; return; }
      const era = s.c.estado; // para onde a conversa volta quando a IA voltar
      return this.#pessoa(local ? (e.message.includes(DESLIGADA) ? `${DESLIGADA}.` : 'A IA local não respondeu.') : `O Claude não respondeu (${e.status ?? e.name}).`, s.c.msgs.findLast(m => m.de !== 'cliente')?.texto === CHAMAR ? '' : CHAMAR, era);
    }
    const falta = s.soltar - Date.now(), { signal } = this.abortar;
    if (falta > 0 && !velha()) await new Promise(ok => { const t = setTimeout(ok, falta); signal.addEventListener('abort', () => { clearTimeout(t); ok(); }, { once: true }); });
    if (velha()) return;
    s.falhas = 0; s.consulta = null;
    delete copia.situacao;
    copia.msgs.splice(0, antes, ...s.c.msgs); antes = s.c.msgs.length; // um aviso da comanda pode ter entrado enquanto ele pensava
    s.c = copia;
    if (copia.estado === 'cozinha') s.fechado = 'confirmado'; // também quando ele desiste de mudar
    if (copia.outro) { // outro pedido, ou mudança: o anterior já está fechado na comanda
      s.pedidoId = crypto.randomUUID(); s.enviado = s.fechado = ''; if (copia.outro === 'novo') s.cobrado = ''; s.recusadoPelaComanda = false;
      delete copia.outro;
    }
    const falas = copia.msgs.slice(antes).flatMap(m => m.tipo === 'cardapio' ? m.fotos.map(f => ({ imagem: `${s.origem}/cardapio/cardapio-${FOTO[f]}.jpg` })) : [{ texto: m.texto, ...(m.pix && { pix: { ...m.pix, ref: crypto.randomUUID() } }) }]);

    const aviso = copia.avisoCozinha;
    delete copia.avisoCozinha;
    if (copia.estado === 'atendente') { this.#mandar(...falas); if (aviso) this.#avisarCozinha(aviso); return this.#pessoa(copia.motivo); }
    const v = Bot.validar(copia.pedido, cfg), pedido = JSON.stringify(copia.pedido);
    // O cliente repetiu o "sim" enquanto a loja não respondeu: a cobrança que já está esperando sai depois.
    if (s.retida && pedido === s.enviado && falas.some(f => f.pix)) { copia.msgs.length = antes; return; }
    // Vai à comanda quando o cliente confirma, e de novo se ele mudar algo depois (até o pagamento).
    if (copia.estado !== 'conferir' || !v.completo || pedido === s.enviado) return this.#mandar(...falas);
    this.#aComanda(falas, v.total);
  }

  /** Faltou item na entrega: a comanda imprime um aviso. Quem assume a conversa vê no motivo se ele saiu. */
  #avisarCozinha(aviso) {
    const s = this.s, id = `faltou-${crypto.randomUUID()}`, motivo = s.c.motivo;
    s.c.motivo = `${motivo} O aviso está indo para a impressora da cozinha.`;
    s.avisoFalta = { id, motivo };
    s.paraFila.push({ id, tipo: 'faltou', metodo: 'POST', caminho: '/bot/faltou', corpo: { id, telefone: s.fone, ...aviso } });
    s.prazos.fila = Date.now();
  }
  #avisoFaltaVoltou(id, status, corpo) {
    const s = this.s, a = s.avisoFalta;
    if (a?.id !== id) return;
    s.avisoFalta = null;
    if (s.c.motivo.startsWith(a.motivo)) s.c.motivo = `${a.motivo} ${status === 200 ? 'O aviso saiu na impressora da cozinha.' : `O AVISO NÃO SAIU na impressora: ${Array.isArray(corpo.erros) ? corpo.erros.join('; ') : `erro ${status}`}. Avise a cozinha.`}`.replace('..', '.');
  }

  /** Manda o pedido da conversa à comanda; as falas só saem quando ela responder. */
  #aComanda(falas, total) {
    const s = this.s, pedido = JSON.stringify(s.c.pedido);
    if (!this.env.COMANDA_KEY) {
      this.#mandar(...falas);
      s.enviado = pedido;
      if (!this.teste) return this.#pessoa('A comanda não está ligada ao bot.');
      return this.#nota('A comanda ainda não está ligada, então o pedido parou aqui.');
    }
    s.enviado = pedido;
    s.comanda = s.decisao = null; s.avisoDecisao = ''; delete s.prazos.decidir;
    s.envios = (s.envios ?? 0) + 1;
    s.tarefa = `${s.pedidoId}.${s.envios}`;
    // O cliente só recebe "pedido anotado" depois que a loja responder.
    s.retida = falas;
    s.prazos.avisar = Date.now() + this.avisar;
    s.prazos.desistir = Date.now() + DESISTIR_APOS;
    const audios = s.c.msgs.filter(m => m.audio).map(m => m.texto.replace('[Áudio] ', '')).join(' / ');
    const a = s.c.altera, qual = a?.numero ? `nº ${a.numero}` : 'anterior';
    const resumo = (a ? `MUDANÇA DE PEDIDO JÁ CONFIRMADO. Se der tempo, confirme este e cancele o ${qual} no app. Se não der, recuse este: o ${qual} continua. O total era ${Bot.brl(a.total)}${Bot.temPix(a.pedido) ? ' no Pix; veja se já foi pago' : ''}.\n\n` : '') + s.c.resumo + (audios ? `\n\nÁudios do cliente, transcritos por programa: ${audios}` : '');
    s.paraFila.push({ id: s.tarefa, tipo: 'pedido', metodo: 'POST', caminho: '/bot/pedido', corpo: { pedidoId: s.pedidoId, telefone: s.fone, resumo: resumo.slice(0, 2000), total, pedido: mudanca(paraComanda(s.c.pedido, Bot.validar(s.c.pedido, this.#casa())), a) } });
    s.prazos.fila = Date.now();
  }

  /** #pedido: testa a ligação com a loja sem usar a IA. Segue o mesmo caminho de um pedido de verdade. */
  async #pedidoFalso() {
    await this.#atualizarCardapio();
    const c = this.s.c, pizza = CARDAPIO.itens.find(i => i.categoria === 'Pizzas');
    if (!pizza) return this.#nota('O cardápio não tem nenhuma pizza para o pedido de teste.');
    c.pedido = { ...c.pedido, tipo: 'retirada', cliente: 'TESTE DO BOT', pagamento: 'pix', obs: 'TESTE, NÃO PREPARAR', itens: [{ nome: pizza.nome, categoria: 'Pizzas', tamanho: Object.keys(pizza.precos)[0], segundoSabor: '', borda: '', qtd: 1, obs: '' }] };
    c.resumo = 'Pedido de teste da ligação entre o bot e a comanda. Não preparar.';
    c.estado = 'conferir';
    const v = Bot.validar(c.pedido, {});
    this.#nota(`Pedido de teste a caminho da comanda:\n${Bot.comanda(c.pedido, v)}`);
    this.#aComanda([{ texto: '_[teste] A comanda recebeu. Agora toque em "Confirmar pedido" no app._' }], v.total);
  }
}
