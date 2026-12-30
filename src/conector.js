// Conector do Claude (MCP): deixa a página de ensaio publicada no Claude usar a IA do computador da loja.
// O endereço leva uma senha tirada de IA_KEY; quem não tem o endereço não usa a IA.
import { mesmoTexto } from './seguranca.js';
import { criarPerguntarLocal, DESLIGADA } from './ia-local.js';

const NOME = 'perguntar_ia_local', MAX = 200_000;
const VERSOES = ['2025-06-18', '2025-03-26', '2024-11-05'];
const FERRAMENTA = {
  name: NOME, title: 'Perguntar à IA local',
  description: 'Usada pela página "Ensaio com IA local". Recebe a conversa de teste da pizzaria e devolve a resposta da IA que roda no computador da loja. Não envia nada ao WhatsApp nem à comanda.',
  inputSchema: { type: 'object', required: ['cfg', 'turnos'], additionalProperties: false, properties: {
    cfg: { type: 'object', additionalProperties: { type: 'string' }, description: 'Informações da casa: dia, hora, falta, cartao...' },
    turnos: { type: 'array', items: { type: 'object', required: ['role', 'content'], properties: { role: { type: 'string', enum: ['user', 'assistant'] }, content: { type: 'string' } } } },
  } },
  annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: false },
};

/** Senha do endereço do conector. local/ponte.mjs faz a mesma conta. */
export async function senhaDoConector(chave) {
  const h = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode('conector:' + chave)));
  return [...h].map(b => b.toString(16).padStart(2, '0')).join('');
}

const valido = a => a && typeof a.cfg === 'object' && a.cfg && Object.values(a.cfg).every(v => typeof v === 'string')
  && Array.isArray(a.turnos) && a.turnos.length > 1 && a.turnos.every(t => ['user', 'assistant'].includes(t?.role) && typeof t.content === 'string');

async function responder(env, { method, params }) {
  if (method === 'initialize') return { protocolVersion: VERSOES.includes(params?.protocolVersion) ? params.protocolVersion : VERSOES[0], capabilities: { tools: {} }, serverInfo: { name: 'IA do sirius', version: '1.0.0' } };
  if (method === 'ping') return {};
  if (method === 'tools/list') return { tools: [FERRAMENTA] };
  if (method !== 'tools/call' || params?.name !== NOME) return null;
  const dizer = (text, isError = false) => ({ content: [{ type: 'text', text }], isError });
  if (!valido(params.arguments)) return dizer('pedido inválido', true);
  try { return dizer(JSON.stringify(await criarPerguntarLocal(env, params.arguments.cfg)(params.arguments.turnos))); }
  catch (e) { console.error('Conector:', e.message); return dizer(e.message.includes(DESLIGADA) ? 'desligada' : 'falhou', true); }
}

export async function conector(req, env, senha) {
  if (!env.IA_KEY || !(await mesmoTexto(senha, await senhaDoConector(env.IA_KEY)))) return new Response('', { status: 404 });
  if (req.method !== 'POST') return new Response('', { status: 405, headers: { allow: 'POST' } });
  const corpo = await req.text();
  const erro = (id, code, message, status = 200) => Response.json({ jsonrpc: '2.0', id, error: { code, message } }, { status });
  if (corpo.length > MAX) return erro(null, -32600, 'grande demais', 413);
  let m;
  try { m = JSON.parse(corpo); } catch { return erro(null, -32700, 'JSON inválido', 400); }
  if (!m || typeof m.method !== 'string') return erro(null, -32600, 'pedido inválido', 400);
  if (m.id === undefined) return new Response(null, { status: 202 }); // aviso, sem resposta
  const result = await responder(env, m);
  return result ? Response.json({ jsonrpc: '2.0', id: m.id, result }) : erro(m.id, -32601, 'não existe');
}
