// Entrada do bot: recebe as mensagens da Meta e a busca de tarefas da comanda.
import { mesmoTexto, assinaturaOk } from './seguranca.js';
import { comNove, baixar } from './whatsapp.js';
import { lerCasa } from './casa.js';
import { painel } from './painel.js';
export { Conversa } from './conversa.js';
export { Fila } from './fila.js';
export { Historico } from './historico.js';
export { Ia } from './ia-local.js';

const lista = t => String(t ?? '').split(',').map(x => x.trim()).filter(Boolean);

async function chaveOk(req, env) {
  const chave = (req.headers.get('authorization') || '').replace(/^Bearer /, '');
  return !!env.COMANDA_KEY && mesmoTexto(chave, env.COMANDA_KEY);
}
const chaveErrada = () => Response.json({ erro: 'chave errada' }, { status: 401 });

/** Foto ou documento que o cliente mandou, para o atendente ver no app (ex.: comprovante do Pix). */
async function midia(req, env, url) {
  if (!(await chaveOk(req, env))) return chaveErrada();
  const m = await env.CONVERSA.getByName(url.searchParams.get('conversa') || '-').midia(url.searchParams.get('id') || '');
  if (!m) return new Response('', { status: 404 });
  try {
    return new Response(await baixar(env, m.id, 16 * 1024 * 1024), { headers: { 'content-type': m.tipo || 'application/octet-stream' } });
  } catch (e) { console.error('Mídia não baixada:', e.message); return new Response('', { status: 502 }); }
}

async function comanda(req, env) {
  if (!(await chaveOk(req, env))) return chaveErrada();
  let dados;
  try { dados = await req.json(); } catch { return Response.json({ erro: 'JSON inválido' }, { status: 400 }); }
  const respostas = Array.isArray(dados?.respostas) ? dados.respostas : [];
  // O app novo manda "conversas"; o antigo continua recebendo só as tarefas.
  if (dados?.conversas) return Response.json(await env.FILA.getByName('loja').trocarTudo({ respostas, desde: Number(dados.conversas.desde) || 0, comandos: Array.isArray(dados.comandos) ? dados.comandos : [], casa: lerCasa(dados.casa) }));
  return Response.json({ tarefas: await env.FILA.getByName('loja').trocar(respostas) });
}

async function mensagens(req, env, origem) {
  const corpo = await req.text();
  if (!(await assinaturaOk(req.headers.get('x-hub-signature-256'), corpo, env.APP_SECRET))) return new Response('assinatura inválida', { status: 401 });
  let dados;
  try { dados = JSON.parse(corpo); } catch { return new Response('', { status: 200 }); }
  const atendidos = lista(env.NUMEROS);
  for (const entrada of dados.entry || []) for (const mudanca of entrada.changes || []) {
    const v = mudanca.value || {}, numeroId = v.metadata?.phone_number_id;
    // Dos avisos de entregue e lida, só interessa o que não chegou: o cartão do Pix vai de novo, em texto.
    for (const a of v.statuses || []) if (a.status === 'failed' && a.recipient_id && atendidos.includes(numeroId)) await env.CONVERSA.getByName(`${numeroId}:${comNove(a.recipient_id)}`).naoChegou({ id: a.id, erro: a.errors?.[0]?.code });
    if (!v.messages?.length) continue;
    // Outros números da mesma conta (como o da loja) nunca recebem resposta do bot.
    if (!atendidos.includes(numeroId)) { console.log('Mensagem de um número que o bot não atende'); continue; }
    for (const m of v.messages) {
      if (!m.from) { console.log('Mensagem sem telefone', m.type); continue; }
      if (Number(m.timestamp)) console.log('tempo celular-ate-bot', `${Math.max(0, Date.now() - m.timestamp * 1000)} ms`); // a Meta só diz os segundos
      const fone = comNove(m.from), nome = `${numeroId}:${fone}`;
      // Se falhar aqui, a resposta é um erro e a Meta manda de novo; repetidas são descartadas.
      await env.CONVERSA.getByName(nome).receber({ nome, numeroId, fone, origem, m });
    }
  }
  return new Response('', { status: 200 });
}

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    if (url.pathname === '/comanda/tarefas') return req.method === 'POST' ? comanda(req, env) : new Response('', { status: 405 });
    // O computador da loja liga aqui para saber na hora que há algo para buscar.
    if (url.pathname === '/comanda/avisos') {
      if (!(await chaveOk(req, env))) return chaveErrada();
      return req.headers.get('upgrade') === 'websocket' ? env.FILA.getByName('loja').fetch(req) : new Response('', { status: 426 });
    }
    if (url.pathname === '/comanda/midia') return req.method === 'GET' ? midia(req, env, url) : new Response('', { status: 405 });
    if (url.pathname.startsWith('/conversas/api/')) return painel(req, env, url);
    // O computador da loja liga aqui para responder com a IA local.
    if (url.pathname === '/ia') {
      const chave = (req.headers.get('authorization') || '').replace(/^Bearer /, '');
      if (!env.IA_KEY || !(await mesmoTexto(chave, env.IA_KEY))) return chaveErrada();
      return req.headers.get('upgrade') === 'websocket' ? env.IA.getByName('loja').fetch(req) : new Response('', { status: 426 });
    }
    if (req.method === 'GET') {
      // A Meta confere o endereço uma vez, ao salvar o webhook.
      if (url.searchParams.get('hub.mode') === 'subscribe' && env.VERIFY_TOKEN && url.searchParams.get('hub.verify_token') === env.VERIFY_TOKEN) return new Response(url.searchParams.get('hub.challenge') || '');
      return new Response('Bot Pizzaria Crislanne: no ar.');
    }
    return req.method === 'POST' ? mensagens(req, env, url.origin) : new Response('', { status: 405 });
  },
  async scheduled(ev, env) { await env.FILA.getByName('loja').vigiar(ev.scheduledTime); },
};
