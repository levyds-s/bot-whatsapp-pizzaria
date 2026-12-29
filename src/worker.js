// Entrada do bot: recebe as mensagens da Meta e a busca de tarefas da comanda.
import { mesmoTexto, assinaturaOk } from './seguranca.js';
import { comNove } from './whatsapp.js';
export { Conversa } from './conversa.js';
export { Fila } from './fila.js';

const lista = t => String(t ?? '').split(',').map(x => x.trim()).filter(Boolean);

async function comanda(req, env) {
  const chave = (req.headers.get('authorization') || '').replace(/^Bearer /, '');
  if (!env.COMANDA_KEY || !(await mesmoTexto(chave, env.COMANDA_KEY))) return Response.json({ erro: 'chave errada' }, { status: 401 });
  let dados;
  try { dados = await req.json(); } catch { return Response.json({ erro: 'JSON inválido' }, { status: 400 }); }
  const respostas = Array.isArray(dados?.respostas) ? dados.respostas : [];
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
    if (!v.messages?.length) continue; // avisos de entregue e lida
    // Outros números da mesma conta (como o da loja) nunca recebem resposta do bot.
    if (!atendidos.includes(numeroId)) { console.log('Mensagem de um número que o bot não atende'); continue; }
    for (const m of v.messages) {
      if (!m.from) { console.log('Mensagem sem telefone', m.type); continue; }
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
    if (req.method === 'GET') {
      // A Meta confere o endereço uma vez, ao salvar o webhook.
      if (url.searchParams.get('hub.mode') === 'subscribe' && env.VERIFY_TOKEN && url.searchParams.get('hub.verify_token') === env.VERIFY_TOKEN) return new Response(url.searchParams.get('hub.challenge') || '');
      return new Response('Bot Pizzaria Crislanne: no ar.');
    }
    return req.method === 'POST' ? mensagens(req, env, url.origin) : new Response('', { status: 405 });
  },
};
