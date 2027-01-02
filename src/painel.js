// App "Conversas" (public/conversas): ler e responder os clientes no celular, com senha. A página é pública e não tem
// nenhum dado; as conversas só saem daqui para quem entrou.
import { mesmoTexto, assinar } from './seguranca.js';
import { baixar } from './whatsapp.js';
import { lerAparelho } from './push.js';
import './bot/cardapio.js';

const COMANDOS = ['responder', 'assumir', 'devolver', 'confirmar', 'recusar', 'andar']; // encerrar e mudar itens ou cadastro, só no app da comanda
const BISCOITO = 'conversas', DURA = 30 * 86400, MINIMO = 12;
// Só estes abrem na tela. O resto (HTML, SVG...) poderia rodar código com a sessão aberta: vai como arquivo.
const ABRE = /^(image\/(jpeg|png|webp|gif)|audio\/[\w.+-]+|application\/pdf)$/;
const json = (corpo, status = 200, extra = {}) => Response.json(corpo, { status, headers: { 'cache-control': 'no-store', ...extra } });

// Trocar a senha no Cloudflare derruba todos os celulares que entraram com a antiga.
const selo = (env, ate) => assinar(`conversas:${ate}`, env.CONVERSAS_SENHA);
const guardar = (valor, dura) => ({ 'set-cookie': `${BISCOITO}=${valor}; Path=/conversas; Max-Age=${dura}; HttpOnly; Secure; SameSite=Strict` });
const entrada = async env => { const ate = Math.floor(Date.now() / 1000) + DURA; return guardar(`${ate}.${await selo(env, ate)}`, DURA); };

/** Até quando vale a entrada deste celular (em segundos), ou 0. */
async function entrou(req, env) {
  const [, ate, assinatura] = (req.headers.get('cookie') ?? '').match(new RegExp(`(?:^|;\\s*)${BISCOITO}=(\\d{1,12})\\.([0-9a-f]{64})(?:;|$)`)) ?? [];
  if (!ate || Number(ate) * 1000 < Date.now()) return 0;
  return (await mesmoTexto(assinatura, await selo(env, ate))) ? Number(ate) : 0;
}

// Em IPv6 uma pessoa tem milhões de endereços: conta a rede dela.
const origem = req => { const ip = req.headers.get('cf-connecting-ip') ?? '-'; return ip.includes(':') ? ip.split(':').slice(0, 4).join(':') : ip; };

async function entrar(req, env) {
  const loja = env.FILA.getByName('loja'), quem = origem(req);
  if (!(await loja.tentarSenha(quem))) return json({ erro: 'Muitas tentativas. Espere 15 minutos.' }, 429);
  const senha = (await req.json().catch(() => null))?.senha;
  if (typeof senha !== 'string' || !(await mesmoTexto(senha, env.CONVERSAS_SENHA))) return json({ erro: 'Senha errada.' }, 401);
  await loja.acertouSenha(quem);
  return json({ ok: true }, 200, await entrada(env));
}

/** Assumir a conversa, responder o cliente, devolver ao bot, confirmar ou recusar o pedido, marcar que ficou pronto ou saiu. O mesmo id nunca é feito duas vezes. */
async function comando(req, env) {
  const c = await req.json().catch(() => null);
  if (!COMANDOS.includes(c?.tipo) || typeof c.id !== 'string' || !/^[\w-]{8,64}$/.test(c.id) || typeof c.conversa !== 'string') return json({ erro: 'Comando inválido.' }, 400);
  try {
    const r = await env.CONVERSA.getByName(c.conversa).comando({ id: c.id, tipo: c.tipo, texto: typeof c.texto === 'string' ? c.texto : '', versao: Number(c.versao) || 0, pedido: typeof c.pedido === 'string' ? c.pedido : '' });
    return r.ok ? json({ ok: true }) : json({ erro: r.erro }, 409);
  } catch (e) { console.error('Comando do app Conversas falhou:', e.message); return json({ erro: 'O bot não conseguiu fazer isso agora. Tente de novo.' }, 500); }
}

/** Apaga para sempre tudo o que está guardado de um cliente. */
async function apagar(req, env) {
  const nome = (await req.json().catch(() => null))?.conversa;
  if (typeof nome !== 'string' || !/^\d+:\d+$/.test(nome)) return json({ erro: 'Conversa inválida.' }, 400);
  try {
    const r = await env.CONVERSA.getByName(nome).comando({ id: crypto.randomUUID(), tipo: 'apagar' });
    if (!r.ok) return json({ erro: r.erro }, 409);
    await env.HISTORICO.getByName(nome).limpar();
    await env.HISTORICO.getByName('loja').apagar(nome);
    return json({ ok: true });
  } catch (e) { console.error('Conversas não apagadas:', e.message); return json({ erro: 'Não deu para apagar tudo agora. Tente de novo.' }, 500); }
}

async function arquivo(req, env, url) {
  const nome = url.searchParams.get('conversa') || '-', id = url.searchParams.get('id') || '';
  const cofre = env.HISTORICO.getByName(nome);
  try {
    let a = await cofre.ler(id);
    if (!a) { // de antes do histórico, ou que não coube nele: ainda pode estar na Meta
      const m = await env.CONVERSA.getByName(nome).midia(id);
      if (!m) return json({ erro: 'Este arquivo não está mais aqui.' }, 404);
      a = { tipo: m.tipo, dados: new Uint8Array(await baixar(env, m.id, 16 * 1024 * 1024)) };
    }
    const abre = ABRE.test(a.tipo), total = a.dados.length;
    // O Safari só toca áudio se puder pedir pedaços do arquivo.
    const [, de, ate] = (req.headers.get('range') ?? '').match(/^bytes=(\d*)-(\d*)$/) ?? [], parte = !!(de || ate);
    const i = de ? Number(de) : parte ? Math.max(0, total - Number(ate)) : 0, f = de && ate ? Math.min(Number(ate), total - 1) : total - 1;
    if (parte && (i > f || i >= total)) return new Response(null, { status: 416, headers: { 'content-range': `bytes */${total}` } });
    return new Response(a.dados.subarray(i, f + 1), { status: parte ? 206 : 200, headers: {
      'accept-ranges': 'bytes', ...(parte && { 'content-range': `bytes ${i}-${f}/${total}` }),
      'content-type': abre ? a.tipo : 'application/octet-stream', 'content-disposition': abre ? 'inline' : 'attachment',
      'x-content-type-options': 'nosniff', 'content-security-policy': "default-src 'none'; sandbox", 'cache-control': 'private, max-age=3600',
    } });
  } catch (e) { console.error('Mídia não baixada:', e.message); return json({ erro: 'O WhatsApp não entregou o arquivo.' }, 502); }
}

/** Ativar, desligar ou testar as notificações neste aparelho. */
async function avisos(rota, req, env, url) {
  const loja = env.FILA.getByName('loja'), d = await req.json().catch(() => null), aparelho = lerAparelho(d);
  if (!aparelho) return json({ erro: 'Este navegador não entregou um endereço de aviso conhecido.' }, 400);
  if (rota === 'POST desligar-avisos') await loja.desligarAvisos(aparelho.endpoint);
  if (rota === 'POST ligar-avisos') await loja.ligarAvisos(aparelho, url.origin);
  if (rota === 'POST testar-avisos') {
    const r = await loja.testarAviso(aparelho.endpoint);
    if (r !== 'ok') return json({ erro: r === 'saiu' ? 'Este aparelho não está mais recebendo. Desligue os avisos e ative de novo.' : 'O serviço de avisos do aparelho não aceitou agora. Tente de novo.' }, r === 'saiu' ? 410 : 502);
  }
  return json({ ok: true });
}

/** O que acabou hoje: o mesmo campo "Acabou hoje" da comanda. */
async function acabou(req, env) {
  const loja = env.FILA.getByName('loja');
  if (req.method === 'GET') {
    const [casa, app] = await Promise.all([loja.casa(), loja.cardapio()]);
    return json({ falta: casa?.falta ?? '', itens: (app ?? globalThis.CARDAPIO).itens.map(i => ({ nome: i.nome, categoria: i.categoria })) });
  }
  const falta = (await req.json().catch(() => null))?.falta;
  if (typeof falta !== 'string') return json({ erro: 'Lista inválida.' }, 400);
  if (falta.trim().length > 500) return json({ erro: 'A lista ficou grande demais. Tire alguns itens.' }, 400);
  return await loja.mudarFalta(falta.trim()) ? json({ ok: true }) : json({ erro: 'A comanda ainda não ligou ao bot. Abra o servidor da comanda e tente de novo.' }, 409);
}

/** "Hoje não abre": o bot avisa quem escrever e não anota pedido até o fim do dia. */
async function hoje(req, env) {
  const fechado = (await req.json().catch(() => null))?.fechado;
  if (typeof fechado !== 'boolean') return json({ erro: 'Pedido inválido.' }, 400);
  await env.FILA.getByName('loja').mudarFechado(fechado);
  return json({ ok: true });
}

export async function painel(req, env, url) {
  const rota = `${req.method} ${url.pathname.replace('/conversas/api/', '')}`;
  const senha = env.CONVERSAS_SENHA ?? '';
  if (senha.length < MINIMO) return json({ erro: `${senha ? 'A senha criada no Cloudflare é curta demais. Troque o segredo CONVERSAS_SENHA por uma' : 'Falta criar a senha: no Cloudflare, o segredo CONVERSAS_SENHA,'} com ${MINIMO} letras ou mais.` }, 503);
  if (rota === 'POST entrar') return entrar(req, env);
  if (rota === 'POST sair') return json({ ok: true }, 200, guardar('', 0));
  const ate = await entrou(req, env);
  if (!ate) return json({ erro: 'Entre com a senha.' }, 401);
  // Só a própria página pode mandar, mesmo que outro site use a sessão deste celular.
  if (req.method === 'POST' && req.headers.get('origin') !== url.origin) return json({ erro: 'Pedido de outra página.' }, 403);
  const p = url.searchParams, historico = env.HISTORICO.getByName('loja');
  // Ligação que só diz "novo": o app busca na hora. Não leva dados.
  if (rota === 'GET avisos') {
    if (req.headers.get('upgrade') !== 'websocket') return json({ erro: 'Não existe.' }, 426);
    return req.headers.get('origin') === url.origin ? env.FILA.getByName('loja').fetch(req) : json({ erro: 'Pedido de outra página.' }, 403);
  }
  if (rota === 'GET arquivo') return arquivo(req, env, url);
  if (rota === 'GET chave-avisos') return json({ chave: await env.FILA.getByName('loja').chaveDosAvisos() });
  if (['POST ligar-avisos', 'POST desligar-avisos', 'POST testar-avisos'].includes(rota)) return avisos(rota, req, env, url);
  if (rota === 'GET acabou' || rota === 'POST acabou') return acabou(req, env);
  if (rota === 'POST hoje') return hoje(req, env);
  if (rota === 'POST comando') return comando(req, env);
  if (rota === 'POST apagar') return apagar(req, env);
  if (rota === 'GET historico') return json(await historico.listar({ antes: Number(p.get('antes')) || 0, q: (p.get('q') ?? '').slice(0, 100) }));
  if (rota === 'GET dia') {
    const de = Number(p.get('de')), ate = Number(p.get('ate'));
    return de > 0 && ate > de && ate - de <= 2 * 86400_000 ? json(await historico.doDia({ de, ate })) : json({ erro: 'Dia inválido.' }, 400);
  }
  if (rota === 'GET anteriores') return json(await historico.anteriores({ nome: p.get('conversa') ?? '', antes: Number(p.get('antes')) || 0, ate: Number(p.get('ate')) || 0 }));
  if (rota !== 'GET lista') return json({ erro: 'Não existe.' }, 404);
  // Quem usa o app sempre não precisa digitar a senha de novo a cada mês.
  const renova = ate - Date.now() / 1000 < DURA / 2 ? await entrada(env) : {};
  return json(await env.FILA.getByName('loja').conversas(Number(url.searchParams.get('desde')) || 0), 200, renova);
}
