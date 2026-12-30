// App "Conversas": mostra o que o bot e os clientes escreveram. Só lê; nada fica gravado no celular
// além de até onde cada conversa já foi lida.
const $ = s => document.querySelector(s);
const el = (tag, classe, ...filhos) => { const e = document.createElement(tag); if (classe) e.className = classe; e.append(...filhos.filter(f => f != null)); return e; };
const QUEM = { cliente: 'cliente', bot: 'bot', atendente: 'atendente' };
const conversas = new Map();
let desde = 0, relogio = 0, buscando = false, chegou = 0, dentro = false, aberta = '', mostrada = '';

let lidas = {};
try { lidas = JSON.parse(localStorage.getItem('lidas')) || {}; } catch {}

// ---- Textos ----
const brl = c => (c / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const hora = ms => new Date(ms).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
const dia = ms => new Date(ms).toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' });
const simples = t => String(t).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
function telefone(n) { const d = n.startsWith('55') && n.length >= 12 ? n.slice(2) : n; return d.length < 10 ? d : `(${d.slice(0, 2)}) ${d.slice(2, -4)}-${d.slice(-4)}`; }
const nome = c => c.pedido?.cliente?.trim() || telefone(c.fone);
const ultima = c => c.msgs.at(-1)?.hora ?? c.ultima;
const espera = c => ['atendente', 'recusado'].includes(c.estado) && c.msgs.at(-1)?.de !== 'atendente';
function situacao(c) {
  if (c.estado === 'conferir') return c.enviando ? 'Enviando o pedido para a comanda' : 'Pedido esperando conferência';
  if (c.estado === 'cozinha') return 'Pedido confirmado, na cozinha';
  if (c.estado === 'atendente' || c.estado === 'recusado') return espera(c) ? 'Uma pessoa precisa responder' : 'Uma pessoa está atendendo';
  return c.digitando ? 'O bot está escrevendo' : 'O bot está atendendo';
}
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

async function buscar() {
  if (buscando) return;
  clearTimeout(relogio);
  buscando = true;
  try {
    for (let mais = true; mais;) {
      const r = await (await api('lista?desde=' + desde)).json();
      if (r.tudo) conversas.clear();
      for (const c of r.lista) c.apagada ? conversas.delete(c.nome) : conversas.set(c.nome, c);
      mais = r.lista.length > 0 && r.ate !== desde; // muita coisa vem em partes
      desde = r.ate;
    }
    chegou = Date.now();
    dentro = true;
    $('#entrar').hidden = true; $('#app').hidden = false;
    avisar('');
    desenhar();
  } catch (e) {
    if (e.status === 401 || e.status === 503) return pedirSenha(e.status === 503 ? e.message : '');
    if (!dentro) { $('#app').hidden = false; $('#vazia').hidden = false; $('#vazia').textContent = 'Carregando as conversas…'; }
    avisar(chegou ? `Sem conexão. Mostrando até ${hora(chegou)}.` : 'Sem conexão. Tentando de novo.');
  } finally { buscando = false; }
  if (!document.hidden) relogio = setTimeout(buscar, 4000);
}

function pedirSenha(erro) {
  clearTimeout(relogio);
  conversas.clear(); desde = 0; chegou = 0; dentro = false; mostrada = '';
  $('#lista').replaceChildren(); $('#msgs').replaceChildren(); $('#pedido div').replaceChildren();
  $('#app').hidden = true; $('#entrar').hidden = false;
  $('#erro').textContent = erro;
}

// ---- Tela ----
function desenhar() { desenharLista(); desenharConversa(); }

function desenharLista() {
  const q = simples($('#busca').value.trim()), numeros = q.replace(/\D/g, '');
  const texto = c => simples([nome(c), c.cadastro, c.pedido?.endereco, ...c.msgs.map(m => m.texto)].join('\n'));
  const achadas = [...conversas.values()].filter(c => !q || texto(c).includes(q) || (numeros.length > 3 && c.fone.includes(numeros))).sort((a, b) => ultima(b) - ultima(a));
  $('#lista').replaceChildren(...achadas.map(c => {
    const m = c.msgs.at(-1), hoje = new Date(ultima(c)).toDateString() === new Date().toDateString();
    const b = el('button', ultima(c) > (lidas[c.nome] ?? 0) && c.nome !== aberta ? 'nova' : '',
      el('span', 'topo', el('span', 'nome', nome(c)), el('span', 'hora', (hoje ? '' : 'ontem ') + hora(ultima(c)))),
      el('span', 'trecho', m ? `${QUEM[m.de] ?? m.de}: ${m.texto.replace(/\s+/g, ' ') || 'cardápio'}` : ''),
      el('span', 'situacao' + (espera(c) ? ' pessoa' : ''), situacao(c)));
    b.type = 'button'; b.dataset.nome = c.nome;
    if (c.nome === aberta) b.setAttribute('aria-current', 'true');
    return el('li', '', b);
  }));
  $('#vazia').hidden = achadas.length > 0;
  $('#vazia').textContent = q ? 'Nenhuma conversa com isso.' : 'Nenhuma conversa nas últimas 24 horas. Quando um cliente escrever, ela aparece aqui.';
}

function mensagem(c, m) {
  const fala = m.texto ? el('div', 'fala', ...formatar(m.texto)) : null;
  const e = el('div', 'msg ' + (QUEM[m.de] ?? ''), el('div', 'quem', el('b', '', QUEM[m.de] ?? m.de), hora(m.hora), m.envio === 'falhou' ? 'não foi enviada' : m.envio === 'enviando' ? 'enviando' : null), fala);
  if (m.fotos) e.append(el('div', 'fotos', ...m.fotos.map(f => { const i = el('img'); i.src = new URL(f).pathname; i.alt = 'Foto do cardápio'; i.loading = 'lazy'; return i; })));
  if (m.midia && m.id) {
    const url = `/conversas/api/arquivo?conversa=${encodeURIComponent(c.nome)}&id=${encodeURIComponent(m.id)}`;
    if (/^image\/(jpeg|png|webp|gif)$/.test(m.midia)) {
      const i = el('img', 'foto'); i.alt = 'Foto que o cliente mandou'; i.src = url;
      i.onerror = () => i.replaceWith(el('div', 'quem', 'A foto não abriu.'));
      i.onload = () => { if (noFim) descer(); };
      e.append(i);
    } else e.append(botaoArquivo(url, m.midia));
  }
  return e;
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

function desenharPedido(c) {
  const p = c.pedido ?? {}, v = c.conta ?? {}, linha = (a, b) => el('p', 'item', el('span', '', a), el('span', '', b));
  $('#pedido').hidden = !v.linhas?.length;
  if (!v.linhas?.length) return;
  $('#pedido summary').textContent = `Pedido: ${brl(v.total)}`;
  const pago = { pix: 'Pix', dinheiro: 'Dinheiro', cartao: 'Cartão', credito: 'Cartão de crédito', debito: 'Cartão de débito' }[p.pagamento];
  $('#pedido div').replaceChildren(
    ...v.linhas.map(l => linha(`${l.qtd}x ${l.nome}${l.obs ? ` (${l.obs})` : ''}`, brl(l.total))),
    ...(v.taxa ? [linha('Entrega', brl(v.taxa))] : []), ...(v.maquina ? [linha('Taxa do cartão', brl(v.maquina))] : []),
    el('p', '', [p.tipo === 'retirada' ? 'Retirada na pizzaria' : p.tipo === 'entrega' ? ['Entrega', p.endereco, v.bairro, p.referencia].filter(Boolean).join(', ') : '', pago && `Pagamento: ${pago}${v.troco ? `, troco de ${brl(v.troco)}` : ''}`, p.obs && `Obs.: ${p.obs}`].filter(Boolean).join('\n')));
}

let marca = '';
function desenharConversa() {
  const c = conversas.get(aberta);
  document.body.classList.toggle('lendo', !!c);
  $('#conversa').hidden = !c; $('#escolha').hidden = !!c;
  if (!c) { mostrada = marca = ''; return; }
  if (lidas[c.nome] !== ultima(c) && !document.hidden) {
    lidas[c.nome] = ultima(c);
    for (const k in lidas) if (Date.now() - lidas[k] > 3 * 86400_000) delete lidas[k];
    try { localStorage.setItem('lidas', JSON.stringify(lidas)); } catch {}
  }
  const agora = c.nome + c.n + c.digitando;
  if (agora === marca) return; // nada mudou: não mexe na rolagem nem no que está selecionado
  marca = agora;
  const f = telefone(c.fone);
  $('#titulo').textContent = nome(c); $('#fone').textContent = nome(c) === f ? '' : f;
  $('#estado').textContent = situacao(c) + (c.estado === 'atendente' && c.motivo ? `: ${c.motivo}` : '');
  $('#estado').className = espera(c) ? 'pessoa' : '';
  desenharPedido(c);
  // Só troca o que mudou, para as fotos não piscarem.
  const outra = mostrada !== c.nome, novas = [];
  if (outra) { msgs.replaceChildren(); $('#pedido').open = false; noFim = true; mostrada = c.nome; }
  let ontem = '';
  for (const m of c.msgs) {
    if (dia(m.hora) !== ontem) novas.push([ontem = dia(m.hora), () => el('p', 'dia', dia(m.hora))]);
    novas.push([JSON.stringify(m), () => mensagem(c, m)]);
  }
  novas.forEach(([chave, criar], i) => {
    const velho = msgs.children[i];
    if (velho?.dataset.chave === chave) return;
    const e = criar(); e.dataset.chave = chave;
    velho ? velho.replaceWith(e) : msgs.append(e);
  });
  while (msgs.children.length > novas.length) msgs.lastChild.remove();
  if (noFim) descer();
}

// ---- Toques ----
$('#entrar').addEventListener('submit', async e => {
  e.preventDefault();
  const b = $('#entrar button'); b.disabled = true; $('#erro').textContent = '';
  try { await api('entrar', { senha: $('#senha').value }); $('#senha').value = ''; $('#senha').blur(); await buscar(); }
  catch (x) { $('#erro').textContent = x.status ? x.message : 'Sem conexão. Tente de novo.'; }
  b.disabled = false;
});
$('#sair').addEventListener('click', async () => {
  try { await api('sair', {}); } catch { return avisar('Sem conexão. Não deu para sair agora.'); }
  try { localStorage.removeItem('lidas'); } catch {} lidas = {};
  history.replaceState(null, '', '/conversas/'); aberta = ''; desenharConversa(); pedirSenha('');
});
$('#lista').addEventListener('click', e => {
  const b = e.target.closest('button');
  if (!b) return;
  const antes = aberta;
  aberta = b.dataset.nome;
  // O gesto de voltar do celular fecha a conversa.
  history[antes ? 'replaceState' : 'pushState']({ aberta }, '');
  desenhar();
});
$('#voltar').addEventListener('click', () => history.back());
addEventListener('popstate', e => { aberta = e.state?.aberta ?? ''; desenhar(); });
$('#busca').addEventListener('input', desenharLista);
document.addEventListener('visibilitychange', () => { if (document.hidden) clearTimeout(relogio); else if (dentro || $('#entrar').hidden) buscar(); });
addEventListener('online', () => { if ($('#entrar').hidden) buscar(); });

history.replaceState(null, '');
buscar();
