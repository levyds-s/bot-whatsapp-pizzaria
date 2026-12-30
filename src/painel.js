// App "Conversas" (public/conversas): ler e responder os clientes no celular, com senha. A página é pública e não tem
// nenhum dado; as conversas só saem daqui para quem entrou.
import { mesmoTexto, assinar } from './seguranca.js';
import { baixar } from './whatsapp.js';

const COMANDOS = ['responder', 'assumir', 'devolver']; // encerrar e mudar cadastro, só no app da comanda
const BISCOITO = 'conversas', DURA = 30 * 86400, MINIMO = 12;
// Só estes abrem na tela. O resto (HTML, SVG...) poderia rodar código com a sessão aberta: vai como arquivo.
const ABRE = /^(image\/(jpeg|png|webp|gif)|application\/pdf)$/;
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

/** Assumir a conversa, responder o cliente ou devolver ao bot. O mesmo id nunca é feito duas vezes. */
async function comando(req, env, url) {
  // Só a própria página pode mandar, mesmo que outro site use a sessão deste celular.
  if (req.headers.get('origin') !== url.origin) return json({ erro: 'Pedido de outra página.' }, 403);
  const c = await req.json().catch(() => null);
  if (!COMANDOS.includes(c?.tipo) || typeof c.id !== 'string' || !/^[\w-]{8,64}$/.test(c.id) || typeof c.conversa !== 'string') return json({ erro: 'Comando inválido.' }, 400);
  try {
    const r = await env.CONVERSA.getByName(c.conversa).comando({ id: c.id, tipo: c.tipo, texto: typeof c.texto === 'string' ? c.texto : '' });
    return r.ok ? json({ ok: true }) : json({ erro: r.erro }, 409);
  } catch (e) { console.error('Comando do app Conversas falhou:', e.message); return json({ erro: 'O bot não conseguiu fazer isso agora. Tente de novo.' }, 500); }
}

async function arquivo(env, url) {
  const m = await env.CONVERSA.getByName(url.searchParams.get('conversa') || '-').midia(url.searchParams.get('id') || '');
  if (!m) return json({ erro: 'Este arquivo não está mais aqui.' }, 404);
  const abre = ABRE.test(m.tipo);
  try {
    return new Response(await baixar(env, m.id, 16 * 1024 * 1024), { headers: {
      'content-type': abre ? m.tipo : 'application/octet-stream', 'content-disposition': abre ? 'inline' : 'attachment',
      'x-content-type-options': 'nosniff', 'content-security-policy': "default-src 'none'; sandbox", 'cache-control': 'private, max-age=3600',
    } });
  } catch (e) { console.error('Mídia não baixada:', e.message); return json({ erro: 'O WhatsApp não entregou o arquivo.' }, 502); }
}

export async function painel(req, env, url) {
  const rota = `${req.method} ${url.pathname.replace('/conversas/api/', '')}`;
  const senha = env.CONVERSAS_SENHA ?? '';
  if (senha.length < MINIMO) return json({ erro: `${senha ? 'A senha criada no Cloudflare é curta demais. Troque o segredo CONVERSAS_SENHA por uma' : 'Falta criar a senha: no Cloudflare, o segredo CONVERSAS_SENHA,'} com ${MINIMO} letras ou mais.` }, 503);
  if (rota === 'POST entrar') return entrar(req, env);
  if (rota === 'POST sair') return json({ ok: true }, 200, guardar('', 0));
  const ate = await entrou(req, env);
  if (!ate) return json({ erro: 'Entre com a senha.' }, 401);
  if (rota === 'GET arquivo') return arquivo(env, url);
  if (rota === 'POST comando') return comando(req, env, url);
  if (rota !== 'GET lista') return json({ erro: 'Não existe.' }, 404);
  // Quem usa o app sempre não precisa digitar a senha de novo a cada mês.
  const renova = ate - Date.now() / 1000 < DURA / 2 ? await entrada(env) : {};
  return json(await env.FILA.getByName('loja').conversas(Number(url.searchParams.get('desde')) || 0), 200, renova);
}
