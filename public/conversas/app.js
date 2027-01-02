// App "Conversas": mostra tudo o que o bot e os clientes já escreveram e deixa responder. Nada fica gravado no celular
// além de até onde cada conversa já foi lida.
const $ = s => document.querySelector(s);
const el = (tag, classe, ...filhos) => { const e = document.createElement(tag); if (classe) e.className = classe; e.append(...filhos.filter(f => f != null)); return e; };
const QUEM = { cliente: 'cliente', bot: 'bot', atendente: 'atendente' };
// conversas: as que estão acontecendo (últimas 24 h). antigas: a última já encerrada de cada cliente.
// anteriores: conversas mais velhas do cliente que está aberto, da mais velha para a mais nova.
const conversas = new Map(), antigas = new Map(), anteriores = new Map(), apagadas = new Set();
let proxima = 0, carregou = 0, busca = { q: '', lista: [], proxima: 0 };
let loja = true; // o computador da loja está ligado?
let desde = 0, relogio = 0, buscando = false, deNovo = false, chegou = 0, dentro = false, aberta = '', mostrada = '';

let acabou = null; // o que acabou hoje, como está na comanda. null: ainda não se sabe
let fechadoHoje = null; // a pizzaria não abre hoje? null: ainda não se sabe
let lidas = {};
try { lidas = JSON.parse(localStorage.getItem('lidas')) || {}; } catch {}

// ---- Textos ----
const brl = c => (c / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const hora = ms => new Date(ms).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
const dia = ms => new Date(ms).toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long', ...(new Date(ms).getFullYear() !== new Date().getFullYear() && { year: 'numeric' }) });
const simples = t => String(t).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
function telefone(n) { const d = n.slice(2); return /^55\d{10,11}$/.test(n) ? `(${d.slice(0, 2)}) ${d.slice(2, -4)}-${d.slice(-4)}` : '+' + n; }
function quando(ms) {
  const d = new Date(ms), hoje = new Date(), ontem = new Date(); ontem.setDate(ontem.getDate() - 1);
  if (d.toDateString() === hoje.toDateString()) return hora(ms);
  if (d.toDateString() === ontem.toDateString()) return 'ontem ' + hora(ms);
  return d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', ...(d.getFullYear() !== hoje.getFullYear() && { year: '2-digit' }) });
}
// O dia da pizzaria vira às 4h, como na comanda.
const VIRA = 4;
const diaDe = ms => { const d = new Date(ms - VIRA * 3600_000); return [d.getFullYear(), d.getMonth() + 1, d.getDate()].map(x => String(x).padStart(2, '0')).join('-'); };
const comeco = (d, mais = 0) => { const [a, m, x] = d.split('-').map(Number); return new Date(a, m - 1, x + mais, VIRA).getTime(); };
const vizinho = (d, mais) => diaDe(comeco(d, mais));
let diaVisto = ''; // vazio: hoje. Outro dia: 'AAAA-MM-DD', com as conversas dele em doDia
const doDia = new Map();
let diaPronto = '', diaFalhou = false;
function nomeDoDia(d) {
  if (d === diaDe(Date.now())) return 'Hoje';
  if (d === vizinho(diaDe(Date.now()), -1)) return 'Ontem';
  return new Date(comeco(d)).toLocaleDateString('pt-BR', { weekday: 'long', day: '2-digit', month: '2-digit', ...(d.slice(0, 4) !== diaDe(Date.now()).slice(0, 4) && { year: 'numeric' }) });
}
const nome = c => c.pedido?.cliente?.trim() || telefone(c.fone);
const ultima = c => c.msgs.at(-1)?.hora ?? c.ultima;
const inicio = c => c.inicio ?? c.msgs[0]?.hora ?? c.ultima;
/** O que mostrar de um cliente: a conversa de agora ou, sem ela, a última encerrada. */
const temAlgo = c => c.msgs.length > 0 || c.estado !== 'bot';
const atual = n => {
  if (diaVisto) { const v = doDia.get(n), c = conversas.get(n); return c && v?.hid === c.hid ? c : v; }
  const c = conversas.get(n); return c && temAlgo(c) ? c : antigas.get(n) ?? c;
};
const viva = c => conversas.get(c.nome) === c;
const espera = c => ['atendente', 'recusado'].includes(c.estado) && c.msgs.at(-1)?.de !== 'atendente';
const PASSO = { pronto: ['Pronto', 'verde'], saiuEntrega: ['Saiu para entrega', 'verde'], finalizado: ['Finalizado', 'neutro'], cancelado: ['Cancelado na comanda', 'vermelho'] };
/** [frase curta, cor] */
function situacao(c) {
  if (!viva(c)) return ['Encerrada', 'neutro'];
  if (c.decisao) return [c.decisao === 'confirmar' ? 'Confirmando na comanda' : 'Recusando na comanda', 'amarelo'];
  if (c.estado === 'conferir') return c.enviando ? ['Indo para a comanda', 'amarelo'] : ['Pedido a conferir', 'amarelo'];
  if (c.estado === 'cozinha') return PASSO[c.andamento?.at(-1)?.situacao] ?? ['Na cozinha', 'verde'];
  if (c.estado === 'atendente' || c.estado === 'recusado') return espera(c) ? ['Precisa de pessoa', 'vermelho'] : ['Pessoa atendendo', 'verde'];
  return [c.digitando ? 'Bot escrevendo' : 'Bot atendendo', 'verde'];
}
const ehPix = t => /^000201\S{60,}$/.test(t.trim());
/** *negrito* e _itálico_, como no WhatsApp. */
function formatar(texto) {
  return texto.split(/(\*[^*\n]+\*|(?<!\w)_[^_\n]+_(?!\w))/).map(p => /^\*[^*]+\*$/.test(p) ? el('b', '', p.slice(1, -1)) : /^_[^_]+_$/.test(p) ? el('i', '', p.slice(1, -1)) : p);
}

// ---- Servidor ----
async function api(rota, corpo) {
  const r = await fetch('/conversas/api/' + rota, { signal: AbortSignal.timeout(20_000), ...(corpo && { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(corpo) }) });
  if (r.ok) return r;
  throw Object.assign(new Error((await r.json().catch(() => null))?.erro ?? 'O bot não respondeu. Tente de novo.'), { status: r.status });
}
function avisar(texto) { for (const a of document.querySelectorAll('.aviso')) { a.hidden = !texto; if (a.textContent !== texto) a.textContent = texto; } }

// O serviço avisa por aqui quando há novidade. Com a ligação aberta, a busca de tempo em tempo é só garantia.
let fio = null, fioEm = 0;
const ouvindo = () => fio?.readyState === 1;
function ouvir() {
  if (document.hidden || fio || Date.now() - fioEm < 10_000) return; // se não ligar, tenta de novo sem insistir
  fioEm = Date.now();
  const w = fio = new WebSocket(location.origin.replace('http', 'ws') + '/conversas/api/avisos');
  w.onopen = () => { if (fio === w) buscar(); }; // o que mudou enquanto ligava
  w.onmessage = () => { if (fio === w) buscar(); };
  w.onclose = () => { if (fio !== w) return; fio = null; if (dentro && !document.hidden) { clearTimeout(relogio); relogio = setTimeout(buscar, 1000); } };
}
function desligar() { const w = fio; fio = null; fioEm = 0; w?.close(); }

async function buscar() {
  if (buscando) { deNovo = true; return; }
  clearTimeout(relogio);
  buscando = true;
  const velhas = [...conversas.values()];
  try {
    for (let mais = true; mais;) {
      const r = await (await api('lista?desde=' + desde)).json();
      if (r.tudo) conversas.clear();
      for (const c of r.lista) c.apagada ? conversas.delete(c.nome) : conversas.set(c.nome, c);
      mais = r.lista.length > 0 && r.ate !== desde; // muita coisa vem em partes
      desde = r.ate; loja = r.loja !== false; acabou = r.acabou ?? null; fechadoHoje = r.fechadoHoje ?? null;
    }
    for (const v of velhas) if (v.hid && v.msgs.length && conversas.get(v.nome)?.hid !== v.hid) arquivar(v);
    chegou = Date.now();
    dentro = true;
    $('#entrar').hidden = true; $('#app').hidden = false;
    avisar('');
    if (diaVisto) carregarDia(); // se falhou antes
    desenhar();
    if (irDepois) irConversa(irDepois);
    if (!conferiuAvisos) conferirAvisos();
    if (chegou - carregou > 10 * 60_000) carregarAntigas();
  } catch (e) {
    if (e.status === 401 || e.status === 503) return pedirSenha(e.status === 503 ? e.message : '');
    if (!dentro) { $('#app').hidden = false; $('#vazia').hidden = false; $('#vazia').textContent = 'Carregando as conversas…'; }
    avisar(chegou ? `Sem conexão. Mostrando até ${hora(chegou)}.` : 'Sem conexão. Tentando de novo.');
  } finally { buscando = false; }
  if (!document.hidden) { ouvir(); relogio = setTimeout(buscar, deNovo ? 0 : ouvindo() ? 15_000 : 4000); }
  deNovo = false;
}

// ---- Histórico ----
/** Acabou de sair das conversas de agora: continua na tela, como encerrada. */
function arquivar(v) {
  if (apagadas.has(v.hid)) return;
  // Só cabe uma aqui: a que estava antes vai para cima, se as anteriores deste cliente já foram carregadas.
  const antes = antigas.get(v.nome), a = anteriores.get(v.nome);
  if (antes && a && antes.hid !== v.hid && !a.lista.some(x => x.hid === antes.hid)) a.lista.push(antes);
  antigas.set(v.nome, v);
}
/** Última conversa de cada cliente, em páginas. Com "mais", a página seguinte. */
async function carregarAntigas(mais = false) {
  const q = simples($('#busca').value.trim()), b = $('#mais');
  b.disabled = true;
  try {
    const cursor = !mais ? 0 : q ? busca.proxima : proxima;
    const r = await (await api(`historico?antes=${cursor}&q=${encodeURIComponent(q)}`)).json();
    if (!dentro || q !== simples($('#busca').value.trim())) return; // já está procurando outra coisa
    r.lista = r.lista.filter(c => !apagadas.has(c.hid));
    for (const c of r.lista) if (c.hid !== conversas.get(c.nome)?.hid && !(antigas.get(c.nome)?.inicio > c.inicio)) arquivar(c);
    if (q) busca = { q, lista: mais ? [...busca.lista, ...r.lista] : r.lista, proxima: r.proxima };
    else { if (mais || !carregou) proxima = r.proxima; carregou = Date.now(); }
    $('#cheio').hidden = !r.cheio;
    desenhar();
  } catch (e) { if (e.status === 401) pedirSenha('Entre de novo para continuar.'); else if (mais || q) avisar('Sem conexão. Não deu para ver as mais antigas.'); }
  finally { b.disabled = false; }
}
/** Conversas mais velhas do cliente aberto. "ate" traz tudo até a que a busca achou. */
async function carregarAnteriores(n, ate = 0) {
  const a = anteriores.get(n) ?? { lista: [], mais: true, carregando: false }, c = atual(n);
  if (a.carregando || !a.mais || !c) return;
  anteriores.set(n, a); if (ate) a.mostrar = true; a.carregando = true; a.falhou = false;
  try {
    const r = await (await api(`anteriores?conversa=${encodeURIComponent(n)}&antes=${a.lista.length ? inicio(a.lista[0]) : inicio(c)}&ate=${ate}`)).json();
    if (anteriores.get(n) !== a) return; // apagada ou saiu enquanto carregava
    a.lista.unshift(...r.lista.reverse()); a.mais = r.mais;
  } catch (e) { if (e.status === 401) return pedirSenha('Entre de novo para continuar.'); a.falhou = true; }
  finally { a.carregando = false; }
  if (n === aberta) { marca = ''; desenharConversa(); }
}

function pedirSenha(erro) {
  clearTimeout(relogio); desligar();
  for (const m of [conversas, antigas, anteriores, doDia]) m.clear();
  diaVisto = diaPronto = '';
  desde = chegou = carregou = proxima = 0; busca = { q: '', lista: [], proxima: 0 }; dentro = false; mostrada = marca = '';
  tocando?.pause();
  for (const d of document.querySelectorAll('dialog[open]')) d.close();
  acabou = fechadoHoje = null; conferiuAvisos = false;
  $('#lista').replaceChildren(); $('#msgs').replaceChildren(); $('#pedido').replaceChildren(); $('#titulo').textContent = $('#fone').textContent = $('#motivo').textContent = '';
  $('#app').hidden = true; $('#entrar').hidden = false;
  $('#erro').textContent = erro;
}

// ---- Tela ----
function desenhar() { desenharLista(); desenharConversa(); desenharAcabou(); desenharFechado(); }

function desenharLista() {
  const q = simples($('#busca').value.trim()), numeros = q.replace(/\D/g, '');
  const texto = c => simples([nome(c), c.cadastro, c.pedido?.endereco, ...c.msgs.map(m => m.texto)].join('\n'));
  const nomes = diaVisto ? [...doDia.keys()] : [...new Set([...conversas.keys(), ...antigas.keys()])], doServidor = new Set(busca.q === q ? busca.lista.map(c => c.nome) : []);
  // Sem busca, só o dia escolhido. A busca olha todos os dias.
  const hoje = comeco(diaDe(Date.now()));
  const naPagina = c => diaVisto || ultima(c) >= hoje || c.nome === aberta;
  const achadas = nomes.map(atual).filter(c => temAlgo(c) || c.nome === aberta)
    .filter(c => !q ? naPagina(c) : doServidor.has(c.nome) || texto(c).includes(q) || (numeros.length > 3 && !/[a-z]/.test(q) && c.fone.includes(numeros))).sort((a, b) => ultima(b) - ultima(a));
  $('#lista').replaceChildren(...achadas.map(c => {
    const m = c.msgs.at(-1), [frase, cor] = situacao(c);
    const trecho = !m ? '' : m.fotos ? 'cardápio em fotos' : ehPix(m.texto) ? 'código Pix' : m.texto.replace(/\s+/g, ' ') || (m.midia ? 'arquivo' : '');
    const b = el('button', viva(c) && ultima(c) > (lidas[c.nome] ?? 0) && c.nome !== aberta ? 'nova' : '',
      el('span', 'sinal ' + cor, '❯'), el('span', 'nome', nome(c)), el('span', 'hora', quando(ultima(c))),
      el('span', 'trecho', m && m.de !== 'cliente' ? `${m.de}: ${trecho}` : trecho),
      // Bot atendendo é o normal: só aparece escrito o que é diferente disso.
      c.estado === 'bot' || !viva(c) ? null : el('span', 'situacao ' + cor, frase));
    b.type = 'button'; b.dataset.nome = c.nome;
    if (c.nome === aberta) b.setAttribute('aria-current', 'true');
    return el('li', '', b);
  }));
  const chama = c => espera(c) || (c.estado === 'conferir' && !c.enviando && !c.decisao), vivas = [...conversas.values()].filter(temAlgo);
  const todas = diaVisto ? [...doDia.keys()].map(atual) : nomes.map(atual).filter(c => temAlgo(c) && ultima(c) >= hoje);
  const pessoas = todas.filter(c => viva(c) && espera(c)).length, conferir = todas.filter(c => viva(c) && c.estado === 'conferir').length;
  const total = pessoas || conferir ? `${todas.length}` : `${todas.length} ${todas.length === 1 ? 'conversa' : 'conversas'}`;
  // Quem ficou esperando ontem não some em silêncio quando o dia vira.
  const velhas = vivas.filter(c => chama(c) && ultima(c) < hoje), p = $('#pendentes');
  p.hidden = !!diaVisto || !!q || !velhas.length;
  p.textContent = `${velhas.length} de ${nomeDoDia(diaDe(hoje - 1)).toLowerCase()} sem resposta`;
  $('#dia-nome').textContent = q ? 'Todos os dias' : nomeDoDia(diaVisto || diaDe(Date.now()));
  $('#dia').max = diaDe(Date.now()); $('#dia').value = diaVisto || diaDe(Date.now()); $('#dia-depois').disabled = !diaVisto;
  $('#contagem').replaceChildren(...[[total, 'neutro'], conferir && [`${conferir} a conferir`, 'amarelo'], pessoas && [`${pessoas} sem resposta`, 'vermelho']].filter(Boolean).map(([t, cor]) => el('span', cor, t)));
  $('#vazia').hidden = achadas.length > 0;
  $('#vazia').textContent = q ? (busca.q === q ? 'Nenhuma conversa com isso.' : 'Procurando…') : diaVisto ? (diaFalhou ? 'Sem conexão. Tentando de novo.' : diaPronto === diaVisto ? 'Nenhuma conversa neste dia.' : 'Carregando as conversas…') : carregou ? 'Nenhuma conversa hoje. Quando um cliente escrever, ela aparece aqui.' : 'Carregando as conversas…';
  $('#mais').hidden = !(q ? busca.q === q && busca.proxima : !diaVisto && proxima >= hoje);
}

function mensagem(c, m) {
  const pix = ehPix(m.texto), e = el('div', 'corpo');
  const quem = el('span', 'quem', m.envio === 'falhou' ? 'não foi enviada ' : m.envio === 'enviando' ? 'enviando ' : null, hora(m.hora));
  quem.title = QUEM[m.de] ?? m.de;
  e.append(quem);
  if (pix) e.append(el('div', 'rotulo', 'Código Pix'));
  if (m.fotos) e.append(el('div', 'rotulo', 'Cardápio em fotos'));
  const som = m.audio && m.id;
  if (som) e.append(tocador(enderecoArquivo(c, m)));
  const texto = som ? m.texto.replace(/^\[Áudio\]\s*/, '') : m.texto;
  if (texto) e.append(el('div', 'fala', ...formatar(texto)));
  if (m.fotos) e.append(el('div', 'fotos', ...m.fotos.map(f => { const i = el('img'); i.src = new URL(f).pathname; i.alt = 'Foto do cardápio'; i.loading = 'lazy'; return i; })));
  if (m.midia && m.id) {
    const url = enderecoArquivo(c, m);
    if (/^image\/(jpeg|png|webp|gif)$/.test(m.midia)) {
      const i = el('img', 'foto'); i.alt = 'Foto que o cliente mandou'; i.src = url;
      i.onerror = () => i.replaceWith(el('div', 'rotulo', 'A foto não abriu.'));
      i.onload = () => { if (noFim) descer(); };
      e.append(i);
    } else e.append(botaoArquivo(url, m.midia));
  }
  const caixa = el('div', `msg ${QUEM[m.de] ?? ''}${pix ? ' codigo' : ''}`, e);
  caixa.setAttribute('role', 'group'); caixa.setAttribute('aria-label', QUEM[m.de] ?? m.de);
  return caixa;
}

const enderecoArquivo = (c, m) => `/conversas/api/arquivo?conversa=${encodeURIComponent(c.nome)}&id=${encodeURIComponent(m.id)}`;

/** Áudio do cliente. Só baixa quando a pessoa toca. */
let tocando = null;
function tocador(url) {
  const som = new Audio(), b = el('button'), barra = el('input'), tempo = el('span', '', 'áudio'), erro = el('p'), caixa = el('div', 'audio', b, barra, tempo, erro);
  const relogio = s => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
  const dura = () => Number.isFinite(som.duration) ? som.duration : 0;
  const icone = () => {
    const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'), p = document.createElementNS(s.namespaceURI, 'path');
    s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('width', '22'); s.setAttribute('height', '22'); s.setAttribute('aria-hidden', 'true');
    p.setAttribute('d', som.paused ? 'M7 4l13 8-13 8z' : 'M6 4h4v16H6zM14 4h4v16h-4z'); p.setAttribute('fill', 'currentColor');
    s.append(p); b.replaceChildren(s); b.setAttribute('aria-label', som.paused ? 'Ouvir o áudio' : 'Pausar o áudio');
  };
  const mostrar = () => { barra.max = dura() || 1; barra.value = som.currentTime; barra.disabled = !dura(); if (dura()) tempo.textContent = relogio(som.paused && !som.currentTime ? dura() : som.currentTime); };
  const falhou = () => { erro.hidden = false; erro.textContent = som.canPlayType('audio/ogg; codecs=opus') ? 'O áudio não abriu. Toque para tentar de novo.' : 'Este aparelho não toca áudio do WhatsApp. No iPhone e no iPad, precisa do sistema 18.4 ou mais novo.'; };
  som.preload = 'none'; som.src = url;
  b.type = 'button'; barra.type = 'range'; barra.min = 0; barra.step = 'any'; barra.setAttribute('aria-label', 'Posição do áudio'); erro.hidden = true;
  for (const x of ['play', 'pause', 'ended']) som.addEventListener(x, () => { if (x === 'ended') som.currentTime = 0; icone(); mostrar(); });
  for (const x of ['loadedmetadata', 'durationchange', 'timeupdate']) som.addEventListener(x, mostrar);
  barra.addEventListener('input', () => { som.currentTime = barra.value; });
  b.onclick = async () => {
    if (!som.paused) return som.pause();
    if (tocando !== som) tocando?.pause();
    tocando = som; erro.hidden = true;
    if (som.error) som.load();
    try { await som.play(); } catch (e) { if (e.name !== 'AbortError') falhou(); }
  };
  icone(); mostrar();
  return caixa;
}

/** PDF e outros: baixa e abre a folha de compartilhar do celular, que mostra o arquivo sem sair do app. */
function botaoArquivo(url, tipo) {
  const pdf = tipo === 'application/pdf', b = el('button', 'abrir', pdf ? 'Abrir PDF' : 'Abrir arquivo');
  let arquivo;
  b.type = 'button';
  b.onclick = async () => {
    b.disabled = true;
    try {
      arquivo ??= new File([await (await api(url.replace('/conversas/api/', ''))).blob()], pdf ? 'arquivo-do-cliente.pdf' : 'arquivo-do-cliente', { type: tipo });
      if (navigator.canShare?.({ files: [arquivo] })) await navigator.share({ files: [arquivo] });
      else { const a = el('a'); a.href = URL.createObjectURL(arquivo); a.download = arquivo.name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 60_000); }
      b.textContent = pdf ? 'Abrir PDF' : 'Abrir arquivo';
    } catch (e) {
      // O celular só deixa abrir logo depois do toque; se o arquivo demorou, falta outro toque.
      if (e.name !== 'AbortError') b.textContent = e.name === 'NotAllowedError' ? 'Pronto. Toque para abrir' : 'Não abriu. Tentar de novo';
    }
    b.disabled = false;
  };
  return b;
}

let noFim = true;
const msgs = $('#msgs');
const descer = () => { msgs.scrollTop = msgs.scrollHeight; };
msgs.addEventListener('scroll', () => { noFim = msgs.scrollHeight - msgs.scrollTop - msgs.clientHeight < 80; }, { passive: true });

let verPedido = false;
// Rodapé recolhido: ficam só a situação da conversa e a caixa de texto. Vale para todas as conversas deste aparelho.
let recolhido = false;
try { recolhido = localStorage.getItem('recolhido') === 'sim'; } catch {}
/** Pedido esperando a equipe: mostra como ele está na comanda, não como o bot anotou. */
const conferindo = c => viva(c) && c.estado === 'conferir' && !c.enviando;
const naComanda = c => conferindo(c) ? c.comanda : null;
const total = c => naComanda(c)?.total ?? c.conta?.total;
function desenharPedido(c) {
  const p = c.pedido ?? {}, v = c.conta ?? {}, tem = !!v.linhas?.length, [frase, cor] = situacao(c), b = $('#estado');
  const linha = (nome, valor, classe = '') => { const e = el('p', 'item ' + classe, el('span', '', nome), el('i')); e.dataset.valor = brl(valor); return e; };
  b.replaceChildren(el('span', cor, frase), ...(tem ? [el('span', 'neutro', `Pedido ${brl(total(c))}`), el('i', '', '❯')] : []));
  b.disabled = !tem; b.setAttribute('aria-expanded', String(tem && verPedido));
  const motivo = c.estado === 'atendente' && !!c.motivo && c.motivo !== 'Um atendente assumiu a conversa.', m = $('#minimizar');
  $('#motivo').hidden = !motivo || recolhido; $('#motivo').textContent = c.motivo ?? '';
  m.hidden = !motivo && !aAndar(c).length;
  m.setAttribute('aria-expanded', String(!recolhido)); m.setAttribute('aria-label', recolhido ? 'Mostrar o motivo e os avisos do pedido' : 'Minimizar o motivo e os avisos do pedido');
  $('#pedido').hidden = !tem || !verPedido;
  desenharDecisao(c); desenharAndar(c);
  if (!tem) return;
  const k = naComanda(c), avisos = !conferindo(c) ? [] : [c.avisoDecisao, !loja && 'O computador da loja está desligado ou sem internet. Ligue ele para confirmar.',
    loja && !k && 'Para confirmar por aqui, o app da comanda no computador da loja precisa da versão 1.0.21.', ...(k?.avisos ?? []), k && !k.imprime && 'A impressão automática está desligada: confirmar não imprime.'].filter(Boolean);
  if (k) return $('#pedido').replaceChildren(
    ...avisos.map(a => el('p', 'atencao', a)),
    ...k.linhas.map(l => linha(`${l.qtd}x ${l.nome}${l.obs ? ` (${l.obs})` : ''}`, l.total)),
    ...(k.taxa ? [linha('Entrega', k.taxa)] : []), ...(k.maquina ? [linha('Taxa do cartão', k.maquina)] : []), ...(k.desconto ? [linha('Desconto', -k.desconto)] : []), linha('Total', k.total, 'total'),
    el('p', 'entrega', [`Pedido nº ${k.numero}${k.cliente ? `, ${k.cliente}` : ''}`, k.tipo === 'retirada' ? 'Retirada na pizzaria' : k.endereco, k.pagamento, k.obs && `Obs.: ${k.obs}`].filter(Boolean).join('\n')));
  const pago = { pix: 'Pix', dinheiro: 'Dinheiro', cartao: 'Cartão', credito: 'Cartão de crédito', debito: 'Cartão de débito' }[p.pagamento];
  $('#pedido').replaceChildren(
    ...avisos.map(a => el('p', 'atencao', a)),
    ...v.linhas.map(l => linha(`${l.qtd}x ${l.nome}${l.obs ? ` (${l.obs})` : ''}`, l.total)),
    ...(v.taxa ? [linha('Entrega', v.taxa)] : []), ...(v.maquina ? [linha('Taxa do cartão', v.maquina)] : []), linha('Total', v.total, 'total'),
    el('p', 'entrega', [p.tipo === 'retirada' ? 'Retirada na pizzaria' : p.tipo === 'entrega' ? [p.endereco, v.bairro, p.referencia].filter(Boolean).join(', ') : '', v.dividido || pago && `${pago}${v.troco ? `, troco de ${brl(v.troco)}` : ''}`, p.obs && `Obs.: ${p.obs}`].filter(Boolean).join('\n')));
}
function desenharDecisao(c) {
  const k = naComanda(c);
  document.body.classList.toggle('conferindo', conferindo(c));
  $('#decidir').hidden = !k;
  if (!k) return;
  $('#confirmar-pedido').textContent = c.decisao === 'confirmar' ? 'Confirmando…' : `Confirmar ${brl(k.total)}`;
  $('#recusar-pedido').textContent = c.decisao === 'recusar' ? 'Recusando…' : 'Recusar';
  for (const b of $('#decidir').children) b.disabled = !!c.decisao || ocupado || !loja;
  $('#decidir').dataset.versao = k.versao; // a que está na tela
}
/** Um botão por pedido na cozinha: retirada fica pronta, entrega sai. É o que avisa o cliente. */
const aAndar = c => viva(c) ? (c.andamento ?? []).filter(p => p.falta) : [];
function desenharAndar(c) {
  // Um aviso que falhou aparece mesmo recolhido.
  const lista = aAndar(c).filter(p => !recolhido || p.erro), retira = p => p.tipo === 'retirada';
  $('#andar').hidden = !lista.length;
  $('#andar').replaceChildren(...lista.flatMap(p => {
    const n = p.numero ? ` nº ${p.numero}` : '', b = el('button', '', p.indo ? 'Avisando…' : `Avisar que o pedido${n} ${retira(p) ? 'está pronto' : 'saiu'}`);
    const erro = !loja ? 'O computador da loja está desligado ou sem internet. Ligue ele para avisar o cliente.' : p.erro;
    b.type = 'button'; b.disabled = p.indo || ocupado || !loja;
    b.onclick = () => perguntar(c.nome, retira(p) ? `O pedido${n} está pronto?` : `O pedido${n} saiu para entrega?`, `${nome(c)} recebe agora no WhatsApp o aviso de que o pedido ${retira(p) ? 'está pronto e já pode vir buscar' : 'já saiu para entrega'}.`, 'Avisar o cliente', () => { caixa.close(); if (aberta === c.nome) comandar('andar', '', novoId(), { pedido: p.id }); }, true);
    return [erro && el('p', '', erro), b].filter(Boolean);
  }));
}
$('#estado').addEventListener('click', () => { verPedido = !verPedido; const c = atual(aberta), fim = noFim; if (c) desenharPedido(c); if (fim) descer(); });

$('#minimizar').addEventListener('click', () => {
  const c = atual(aberta), fim = noFim;
  recolhido = !recolhido;
  try { localStorage.setItem('recolhido', recolhido ? 'sim' : ''); } catch {}
  if (!c) return;
  if (recolhido && !conferindo(c)) verPedido = false;
  desenharPedido(c);
  if (fim) descer();
});

let marca = '', conferia = false;
function desenharConversa() {
  const c = atual(aberta);
  document.body.classList.toggle('lendo', !!c);
  $('#conversa').hidden = !c; $('#escolha').hidden = !!c;
  if (!c) { mostrada = marca = ''; tocando?.pause(); return; }
  if (viva(c) && lidas[c.nome] !== ultima(c) && !document.hidden) {
    lidas[c.nome] = ultima(c);
    for (const k in lidas) if (Date.now() - lidas[k] > 3 * 86400_000) delete lidas[k];
    try { localStorage.setItem('lidas', JSON.stringify(lidas)); } catch {}
  }
  const deAgora = diaVisto && !viva(c) ? null : conversas.get(aberta), a = anteriores.get(aberta);
  const agora = [c.nome, c.hid, c.n, c.digitando, viva(c), loja, deAgora?.n, a?.lista.length, a?.mais, a?.falhou, a?.mostrar, diaVisto].join();
  if (agora === marca) return; // nada mudou: não mexe na rolagem nem no que está selecionado
  marca = agora;
  const f = telefone(c.fone);
  $('#titulo').textContent = nome(c); $('#fone').textContent = nome(c) === f ? '' : f;
  // Pedido para conferir abre sozinho, também quando ele chega com a conversa aberta.
  if (mostrada !== c.nome || conferindo(c) !== conferia) verPedido = conferia = conferindo(c);
  desenharPedido(c);
  desenharResposta(c, deAgora);
  // Só troca o que mudou, para as fotos não piscarem.
  const outra = mostrada !== c.nome, novas = [];
  if (outra) { tocando?.pause(); msgs.replaceChildren(); noFim = true; mostrada = c.nome; }
  let ontem = '';
  const antiga = antigas.get(c.nome), acima = (a?.lista ?? []).filter(x => x.hid !== c.hid);
  if (antiga && antiga !== c && antiga.hid !== c.hid && inicio(antiga) < inicio(c) && !acima.some(x => x.hid === antiga.hid)) acima.push(antiga);
  const escondidas = !a?.mostrar && acima.length > 0; // as de outros dias só aparecem quando a pessoa pede
  if (escondidas || (a?.mais && (a.lista.length || a.falhou))) novas.push(['mais' + escondidas + a?.falhou + a?.lista.length, () => {
    const b = el('button', 'anteriores', !escondidas && a.falhou ? 'Não carregou. Tentar de novo' : 'Ver conversas anteriores');
    b.type = 'button'; b.onclick = () => { if (!escondidas) return carregarAnteriores(c.nome); noFim = false; anteriores.set(c.nome, Object.assign(a ?? { lista: [], mais: true, carregando: false }, { mostrar: true })); desenharConversa(); };
    return b;
  }]);
  for (const v of [...(escondidas ? [] : acima), c]) v.msgs.forEach((m, i) => {
    if (dia(m.hora) !== ontem) { const d = ontem = dia(m.hora); novas.push(['dia' + d, () => el('p', 'dia', d)]); }
    novas.push([`${v.hid ?? ''}${i}${JSON.stringify(m)}`, () => mensagem(v, m)]);
  });
  // O que já está na tela não sai do lugar: a foto não pisca, o áudio não para e a leitura não pula.
  const chaves = new Set(novas.map(([k]) => k)), altura = msgs.scrollHeight, topo = msgs.scrollTop, primeira = msgs.querySelector('.msg');
  for (const e of [...msgs.children]) if (!chaves.has(e.dataset.chave)) e.remove();
  const tem = new Map([...msgs.children].map(e => [e.dataset.chave, e]));
  novas.forEach(([chave, criar], i) => {
    let e = tem.get(chave);
    if (!e) { e = criar(); e.dataset.chave = chave; }
    if (msgs.children[i] !== e) msgs.insertBefore(e, msgs.children[i] ?? null);
  });
  if (!noFim && primeira?.isConnected && msgs.querySelector('.msg') !== primeira) msgs.scrollTop = topo + msgs.scrollHeight - altura;
  if (procurar && a && !a.carregando) irPara(procurar);
  if (noFim) descer();
}

/** Leva até a mensagem que a busca achou. */
let procurar = '';
function irPara(q) {
  procurar = '';
  const e = [...msgs.querySelectorAll('.msg')].findLast(x => simples(x.textContent).includes(q));
  if (!e) return;
  noFim = false;
  msgs.querySelector('.achada')?.classList.remove('achada'); e.classList.add('achada');
  e.scrollIntoView({ block: 'center' });
}

// ---- Responder ----
// O id acompanha o texto: tentar de novo depois de uma falha não manda duas vezes.
const rascunhos = new Map(), campo = $('#texto'), humano = c => ['atendente', 'recusado', 'cozinha'].includes(c.estado);
let ocupado = false, escrevendo = '';
const novoId = () => crypto.randomUUID();
function ajustar() { $('#cresce').dataset.texto = campo.value; if (noFim) descer(); }
function falhar(texto) { $('#falha').hidden = !texto; $('#falha').textContent = texto; if (noFim) descer(); }

/** c: o que está na tela; agora: a conversa que ainda aceita resposta, se houver. */
function desenharResposta(c, agora) {
  if (escrevendo !== c.nome) { escrevendo = c.nome; campo.value = rascunhos.get(c.nome)?.texto ?? ''; falhar(''); ajustar(); }
  // A resposta que parecia perdida chegou: não deixa o texto ali para ser mandado de novo.
  const r = rascunhos.get(c.nome);
  if (r?.id && !ocupado && c.msgs.some(m => m.id === r.id)) { rascunhos.delete(c.nome); campo.value = ''; falhar(''); ajustar(); }
  $('#encerrada').hidden = !!agora;
  $('#encerrada').textContent = diaVisto && conversas.has(c.nome) ? 'Conversa de outro dia. Para responder, volte para hoje.' : 'Conversa encerrada. Se o cliente escrever de novo, dá para responder por aqui.';
  $('#responder').hidden = !(agora && humano(agora));
  // Com o pedido na cozinha, o bot já está atendendo: não há o que devolver, e escrever assume a conversa.
  const comBot = agora?.estado === 'cozinha';
  $('#devolver').hidden = !(agora && humano(agora)) || comBot;
  campo.placeholder = comBot ? 'assumir e responder' : 'responder o cliente';
  $('#assumir').hidden = !agora || humano(agora);
}

async function comandar(tipo, texto = '', id = novoId(), mais = {}) {
  const conversa = aberta, botoes = [$('#assumir'), $('#devolver'), $('#responder button'), $('#confirmar-pedido'), $('#recusar-pedido'), ...document.querySelectorAll('#andar button')];
  if (ocupado || !conversa) return false;
  ocupado = true; botoes.forEach(b => { b.disabled = true; }); falhar('');
  try { await api('comando', { id, conversa, tipo, texto, ...mais }); return true; }
  catch (e) {
    if (e.status === 401) pedirSenha('Entre de novo para continuar.');
    else if (conversa === aberta) falhar(e.status ? e.message : 'Sem conexão. Tente de novo.');
    return false;
  } finally { ocupado = false; botoes.forEach(b => { b.disabled = false; }); const c = atual(aberta); if (c) { desenharDecisao(c); desenharAndar(c); } if (dentro) buscar(); }
}

campo.addEventListener('input', () => { rascunhos.set(aberta, { texto: campo.value }); ajustar(); });
campo.addEventListener('keydown', e => {
  // No computador, Enter envia e Shift+Enter pula a linha. No celular, Enter pula a linha.
  if (e.key === 'Enter' && !e.shiftKey && !e.isComposing && matchMedia('(pointer: fine)').matches) { e.preventDefault(); $('#responder').requestSubmit(); }
});
$('#responder').addEventListener('submit', async e => {
  e.preventDefault();
  const conversa = aberta, texto = campo.value.trim();
  if (!texto || ocupado) return;
  const r = { texto: campo.value, id: rascunhos.get(conversa)?.id ?? novoId() };
  rascunhos.set(conversa, r);
  noFim = true;
  if (!(await comandar('responder', texto, r.id))) return;
  if (rascunhos.get(conversa) !== r) return; // já escreveu outra coisa enquanto enviava
  rascunhos.delete(conversa);
  if (aberta === conversa) { campo.value = ''; ajustar(); }
});
$('#responder button').addEventListener('pointerdown', e => e.preventDefault()); // o teclado continua aberto
const decidir = (tipo, versao = Number($('#decidir').dataset.versao)) => comandar(tipo, '', novoId(), { versao });
$('#confirmar-pedido').addEventListener('click', () => decidir('confirmar'));
$('#recusar-pedido').addEventListener('click', () => {
  const c = atual(aberta), versao = Number($('#decidir').dataset.versao);
  if (c) perguntar(c.nome, `Recusar o pedido de ${nome(c)}?`, 'O pedido sai da comanda, o cliente recebe um aviso e a conversa fica com você.', 'Recusar pedido', () => { caixa.close(); if (aberta === c.nome) decidir('recusar', versao); });
});
$('#assumir').addEventListener('click', () => comandar('assumir'));
$('#devolver').addEventListener('click', () => comandar('devolver'));

// O teclado do iPhone cobre a página em vez de diminuir: usa só a parte que sobra.
const vista = window.visualViewport;
function caber() {
  const teclado = vista.scale < 1.05 && (innerHeight - vista.height > 40 || document.documentElement.clientHeight - vista.height > 120);
  document.body.classList.toggle('teclado', teclado);
  if (teclado) document.documentElement.style.setProperty('--alto', vista.height + 'px'); else document.documentElement.style.removeProperty('--alto');
  document.body.style.top = teclado ? vista.offsetTop + 'px' : '';
  if (noFim) descer();
}
if (vista) for (const x of ['resize', 'scroll']) vista.addEventListener(x, caber);

// ---- Toques ----
$('#entrar').addEventListener('submit', async e => {
  e.preventDefault();
  const b = $('#entrar button'); b.disabled = true; $('#erro').textContent = '';
  try { await api('entrar', { senha: $('#senha').value }); $('#senha').value = ''; $('#senha').blur(); await buscar(); }
  catch (x) { $('#erro').textContent = x.status ? x.message : 'Sem conexão. Tente de novo.'; }
  b.disabled = false;
});
$('#sair').addEventListener('click', async () => {
  if (inscricao) try { await desligarAvisos(); } catch { return avisar('Sem conexão. Não deu para sair agora.'); }
  try { await api('sair', {}); } catch { return avisar('Sem conexão. Não deu para sair agora.'); }
  try { localStorage.removeItem('lidas'); } catch {} lidas = {};
  rascunhos.clear(); campo.value = $('#busca').value = ''; ajustar();
  history.replaceState(null, '', '/conversas/'); aberta = ''; desenharConversa(); pedirSenha('');
});
/** Depois de trocar "aberta": desenha e busca as conversas anteriores daquele cliente. */
function abrir() {
  const q = simples($('#busca').value.trim()), achada = q && busca.q === q ? busca.lista.find(c => c.nome === aberta)?.achada : 0;
  procurar = aberta && q ? q : '';
  desenhar();
  const c = aberta && atual(aberta), a = anteriores.get(aberta);
  if (!c) return;
  const falta = achada && achada < inicio(c) && !(a?.lista.length && inicio(a.lista[0]) <= achada);
  if (!a || falta) carregarAnteriores(aberta, falta ? achada : 0);
  else if (procurar) irPara(procurar);
}
$('#lista').addEventListener('click', e => {
  const b = e.target.closest('button');
  if (!b) return;
  const antes = aberta;
  aberta = b.dataset.nome;
  // O gesto de voltar do celular fecha a conversa.
  history[antes ? 'replaceState' : 'pushState']({ aberta }, '');
  abrir();
});
$('#voltar').addEventListener('click', () => history.back());
addEventListener('popstate', e => { aberta = e.state?.aberta ?? ''; abrir(); });
/** Troca o dia da lista. Vazio ou hoje: volta para hoje. */
async function verDia(d) {
  const hoje = diaDe(Date.now());
  diaVisto = d && d < hoje ? d : ''; diaPronto = ''; diaFalhou = false; doDia.clear(); anteriores.clear(); marca = '';
  $('#busca').value = '';
  if (aberta) { aberta = ''; history.replaceState({ aberta }, ''); }
  $('#rolagem').scrollTop = 0; desenhar();
  await carregarDia();
}
async function carregarDia() {
  const d = diaVisto;
  if (!d || diaPronto === d) return;
  try {
    const r = await (await api(`dia?de=${comeco(d)}&ate=${comeco(d, 1)}`)).json();
    if (d !== diaVisto) return; // já escolheu outro
    for (const c of r.lista) if (!apagadas.has(c.hid)) doDia.set(c.nome, c);
    diaPronto = d; diaFalhou = false;
  } catch (e) { if (e.status === 401) return pedirSenha('Entre de novo para continuar.'); if (d !== diaVisto) return; diaFalhou = true; }
  desenhar();
}
$('#dia-antes').addEventListener('click', () => verDia(vizinho(diaVisto || diaDe(Date.now()), -1)));
$('#dia-depois').addEventListener('click', () => verDia(vizinho(diaVisto, 1)));
$('#dia').addEventListener('click', () => { try { $('#dia').showPicker(); } catch {} });
$('#dia').addEventListener('change', () => { const d = $('#dia').value; if (/^20\d\d-/.test(d)) verDia(d); });
$('#pendentes').addEventListener('click', () => verDia(diaDe(comeco(diaDe(Date.now())) - 1)));
let digitou = 0;
$('#busca').addEventListener('input', () => { clearTimeout(digitou); if (diaVisto) { diaVisto = ''; doDia.clear(); anteriores.clear(); if (aberta) { marca = ''; desenharConversa(); } } desenharLista(); if ($('#busca').value.trim()) digitou = setTimeout(carregarAntigas, 350); });
$('#mais').addEventListener('click', () => carregarAntigas(true));
// Recusar e apagar pedem confirmação.
const caixa = $('#confirmar');
let fazer = null;
function perguntar(n, titulo, texto, botao, f, bom = false) {
  $('#fazer').classList.toggle('bom', bom);
  $('#pergunta').textContent = titulo; $('#consequencia').textContent = texto; $('#fazer').textContent = botao;
  $('#recusa').hidden = true; caixa.dataset.nome = n; fazer = f; caixa.showModal();
}
$('#fazer').addEventListener('click', () => fazer?.());
$('#apagar').addEventListener('click', () => { const c = atual(aberta); if (c) perguntar(c.nome, `Apagar todas as conversas de ${nome(c)}?`, 'As mensagens, as fotos e os áudios deste cliente somem daqui para sempre. No WhatsApp e na comanda nada muda.', 'Apagar tudo', apagarTudo); });
$('#desistir').addEventListener('click', () => caixa.close());
/** Só some da tela depois que o servidor apagou. */
async function apagarTudo() {
  const n = caixa.dataset.nome, b = $('#fazer');
  b.disabled = true; $('#recusa').hidden = true;
  try {
    await api('apagar', { conversa: n });
    for (const c of [conversas.get(n), antigas.get(n), ...(anteriores.get(n)?.lista ?? [])]) if (c?.hid) apagadas.add(c.hid);
    for (const m of [conversas, antigas, anteriores, rascunhos, doDia]) m.delete(n);
    busca.lista = busca.lista.filter(c => c.nome !== n);
    caixa.close();
    if (aberta === n) history.back(); else desenhar();
    buscar();
  } catch (e) {
    if (e.status === 401) pedirSenha('Entre de novo para continuar.');
    else { $('#recusa').hidden = false; $('#recusa').textContent = e.status ? e.message : 'Sem conexão. Tente de novo.'; }
  }
  b.disabled = false;
}
// ---- Acabou hoje ----
const partes = t => (t ?? '').split(/[,;\n]/).map(x => x.trim()).filter(Boolean);
function desenharAcabou() {
  const b = $('#acabou'), l = partes(acabou);
  b.hidden = acabou === null; b.classList.toggle('tem', l.length > 0);
  b.textContent = l.length ? `Acabou hoje: ${l.join(', ')}` : 'Acabou algo hoje?';
}
const folha = $('#falta');
/** Bacon e Frango são pizza e adicional: o bot distingue pela palavra "adicional". */
const nomeNaFalta = i => i.categoria === 'Adicionais' ? `${i.nome} adicional` : i.nome;
$('#acabou').addEventListener('click', async () => {
  const b = $('#acabou'); b.disabled = true;
  try {
    const r = await (await api('acabou')).json(), marcados = new Map(partes(r.falta).map(t => [simples(t), t])), grupos = new Map();
    const opcoes = r.itens.map(i => ({ valor: nomeNaFalta(i), nome: i.nome, grupo: i.categoria }));
    const pao = opcoes.findIndex(o => simples(o.nome).startsWith('pao recheado'));
    if (pao >= 0) opcoes.splice(pao, 0, { valor: 'Pão recheado', nome: 'Pão recheado (todos)', grupo: opcoes[pao].grupo });
    for (const o of opcoes) {
      const c = el('input'); c.type = 'checkbox'; c.value = o.valor; c.checked = marcados.delete(simples(o.valor));
      if (!grupos.has(o.grupo)) grupos.set(o.grupo, el('section', '', el('h3', '', o.grupo)));
      grupos.get(o.grupo).append(el('label', '', c, o.nome));
    }
    $('#falta-itens').replaceChildren(...grupos.values()); $('#falta-busca').value = '';
    $('#falta-outra').value = [...marcados.values()].join(', '); // o que foi escrito à mão, aqui ou na comanda
    $('#falta-erro').hidden = true; folha.showModal(); $('#falta-itens').scrollTop = 0;
  } catch (e) { if (e.status === 401) pedirSenha('Entre de novo para continuar.'); else avisar(e.status ? e.message : 'Sem conexão. Não deu para abrir a lista.'); }
  b.disabled = false;
});
$('#falta-busca').addEventListener('input', () => {
  const q = simples($('#falta-busca').value.trim());
  for (const s of folha.querySelectorAll('section')) {
    for (const l of s.querySelectorAll('label')) l.hidden = !simples(`${l.textContent} ${s.firstChild.textContent}`).includes(q);
    s.hidden = !s.querySelector('label:not([hidden])');
  }
});
$('#falta-cancelar').addEventListener('click', () => folha.close());
$('#falta-salvar').addEventListener('click', async () => {
  const b = $('#falta-salvar'), falta = [...[...folha.querySelectorAll('#falta-itens :checked')].map(c => c.value), ...partes($('#falta-outra').value)].join(', ');
  b.disabled = true; $('#falta-erro').hidden = true;
  try { await api('acabou', { falta }); acabou = falta; desenharAcabou(); folha.close(); }
  catch (e) { if (e.status === 401) pedirSenha('Entre de novo para continuar.'); else { $('#falta-erro').hidden = false; $('#falta-erro').textContent = e.status ? e.message : 'Sem conexão. Tente de novo.'; } }
  b.disabled = false;
});

// ---- Hoje não abre ----
function desenharFechado() {
  const b = $('#fechar');
  b.hidden = fechadoHoje === null; b.classList.toggle('sim', !!fechadoHoje);
  b.textContent = fechadoHoje ? 'Hoje não abre. Toque se for abrir' : 'Hoje não abre?';
}
$('#fechar').addEventListener('click', () => {
  const fechar = !fechadoHoje, d = new Date().toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'America/Fortaleza' });
  perguntar('', fechar ? 'Hoje a pizzaria não abre?' : 'Hoje a pizzaria vai abrir?',
    fechar ? `Vale só para hoje, ${d}. O bot avisa quem escrever que está fechado e não anota pedido. Os pedidos que já estão na comanda continuam.` : `O bot volta a anotar pedidos hoje, ${d}, no horário de sempre.`,
    fechar ? 'Não abre' : 'Vai abrir', () => mudarFechado(fechar), !fechar);
});
async function mudarFechado(fechado) {
  const b = $('#fazer');
  b.disabled = true; $('#recusa').hidden = true;
  try { await api('hoje', { fechado }); fechadoHoje = fechado; desenharFechado(); caixa.close(); }
  catch (e) { if (e.status === 401) pedirSenha('Entre de novo para continuar.'); else { $('#recusa').hidden = false; $('#recusa').textContent = e.status ? e.message : 'Sem conexão. Tente de novo.'; } }
  b.disabled = false;
}

// ---- Avisos no celular ----
const ios = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const temAvisos = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
const chaveDe = t => Uint8Array.from(atob(t.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
let conferiuAvisos = false, inscricao = null, registro = null, chaveAvisos = '';
function desenharAvisos() {
  $('#sino').hidden = false; $('#sino').classList.toggle('ligado', !!inscricao);
  let viu = false; try { viu = !!localStorage.getItem('avisos'); } catch {}
  $('#chamar').hidden = !!inscricao || viu;
  const negado = temAvisos && Notification.permission === 'denied';
  $('#avisos-texto').textContent = inscricao ? 'Ligados. Este aparelho toca quando há pedido para confirmar ou cliente esperando uma pessoa, ou se o computador da loja ou a IA parar com a pizzaria aberta, e lembra de novo depois de 5, 15, 30 e 60 minutos. O nome e a mensagem do cliente não aparecem no aviso.'
    : window.Aparelho ? 'Este aplicativo ainda não recebe avisos. Abra o Conversas no Chrome deste celular, entre com a senha e ative por lá.'
    : !temAvisos ? (ios ? 'No iPhone e no iPad, os avisos só chegam pelo app da Tela de Início. No Safari, toque em Compartilhar e em "Adicionar à Tela de Início", abra por lá e ative. Precisa do sistema 16.4 ou mais novo.' : 'Este navegador não recebe avisos. Use o Chrome, o Edge ou o Firefox.')
    : negado ? 'Os avisos do Conversas estão bloqueados. Abra os Ajustes do aparelho, procure Notificações, libere o Conversas (ou o navegador) e volte aqui.'
    : 'Este aparelho vai tocar quando houver pedido para confirmar ou cliente esperando uma pessoa, ou se o computador da loja ou a IA parar. O nome e a mensagem do cliente não aparecem no aviso.';
  $('#avisos-trocar').hidden = !inscricao && (!temAvisos || negado || !!window.Aparelho);
  $('#avisos-trocar').textContent = inscricao ? 'Desligar' : 'Ativar'; $('#avisos-trocar').classList.toggle('bom', !inscricao);
  $('#avisos-testar').hidden = !inscricao;
}
/** Ao entrar: prepara tudo antes do toque, porque o iPhone só deixa pedir a permissão na hora do toque. */
async function conferirAvisos() {
  conferiuAvisos = true;
  if (temAvisos && !window.Aparelho) try {
    registro ??= await navigator.serviceWorker.register('sw.js');
    chaveAvisos = (await (await api('chave-avisos')).json()).chave;
    const s = await registro.pushManager.getSubscription();
    const mesma = s?.options?.applicationServerKey && String(new Uint8Array(s.options.applicationServerKey)) === String(chaveDe(chaveAvisos));
    if (s && mesma && Notification.permission === 'granted') { await api('ligar-avisos', s.toJSON()); inscricao = s; }
    else { inscricao = null; if (s) await s.unsubscribe(); }
  } catch (e) { conferiuAvisos = e.status === 401; } // sem conexão: tenta na próxima busca
  desenharAvisos();
}
async function ativarAvisos() {
  if (await Notification.requestPermission() !== 'granted') return desenharAvisos();
  if (!registro || !chaveAvisos) await conferirAvisos();
  await navigator.serviceWorker.ready;
  const s = await registro.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: chaveDe(chaveAvisos) });
  await api('ligar-avisos', s.toJSON());
  inscricao = s;
  await api('testar-avisos', s.toJSON());
}
async function desligarAvisos() {
  await api('desligar-avisos', inscricao.toJSON());
  await inscricao.unsubscribe().catch(() => {});
  inscricao = null; desenharAvisos();
}
async function tentarAvisos(b, f) {
  b.disabled = true; $('#avisos-erro').hidden = true;
  try { await f(); } catch (e) {
    if (e.status === 401) pedirSenha('Entre de novo para continuar.');
    else { $('#avisos-erro').hidden = false; $('#avisos-erro').textContent = e.status ? e.message : 'Não deu certo agora. Confira a internet e tente de novo.'; }
  }
  b.disabled = false; desenharAvisos();
}
function abrirAvisos() { try { localStorage.setItem('avisos', 'visto'); } catch {} $('#avisos-erro').hidden = true; desenharAvisos(); $('#avisos').showModal(); }
for (const x of ['#sino', '#chamar']) $(x).addEventListener('click', abrirAvisos);
$('#avisos-fechar').addEventListener('click', () => $('#avisos').close());
$('#avisos-trocar').addEventListener('click', () => tentarAvisos($('#avisos-trocar'), inscricao ? desligarAvisos : ativarAvisos));
$('#avisos-testar').addEventListener('click', () => tentarAvisos($('#avisos-testar'), () => api('testar-avisos', inscricao.toJSON())));

// O toque no aviso abre a conversa certa, agora ou assim que ela carregar.
let irDepois = decodeURIComponent(location.hash.slice(1));
function irConversa(n) {
  if (diaVisto && conversas.has(n)) verDia('');
  if (!atual(n)) { irDepois = dentro ? '' : n; return; }
  irDepois = '';
  if (n === aberta) return;
  history[aberta ? 'replaceState' : 'pushState']({ aberta: n }, '', '/conversas/'); aberta = n; abrir();
}
if (temAvisos) navigator.serviceWorker.addEventListener('message', async e => { if (typeof e.data?.abrir !== 'string') return; irDepois = e.data.abrir; if (dentro && (atual(irDepois) || conversas.has(irDepois))) irConversa(irDepois); else buscar(); });

// Versão nova no servidor: carrega sozinha, sem atrapalhar quem está escrevendo, ouvindo ou decidindo.
let versao = '';
async function atualizar(voltou) {
  try {
    const nova = (await Promise.all(['app.js', 'app.css', './'].map(async f => { const r = await fetch(f, { method: 'HEAD', cache: 'no-cache' }); return r.ok && r.headers.get('etag') || Promise.reject(); }))).join();
    versao ||= nova;
    const livre = !ocupado && !document.querySelector('dialog[open]') && !(tocando && !tocando.paused) && !$('#senha').value && ![...rascunhos.values()].some(r => r.texto.trim());
    if (nova !== versao && livre && (voltou || !aberta)) location.reload();
  } catch {} // sem conexão: tenta na próxima
}
atualizar(); setInterval(() => { if (!document.hidden) atualizar(); }, 5 * 60_000);
document.addEventListener('visibilitychange', () => { if (!document.hidden) atualizar(true); });
document.addEventListener('visibilitychange', () => { if (document.hidden) { clearTimeout(relogio); desligar(); } else if (dentro || $('#entrar').hidden) buscar(); });
addEventListener('online', () => { if ($('#entrar').hidden) buscar(); });

history.replaceState(null, '', '/conversas/');
buscar();
