// Bot de pedidos do WhatsApp (Cloudflare Worker).
// Por enquanto responde "Recebi: ..." a cada mensagem, ainda sem IA.
// A ligação com a comanda (PC do balcão) fica em fila.js.
// Variáveis (Configurações > Variáveis e segredos do Worker):
//   VERIFY_TOKEN  texto que você inventa e repete na tela de webhooks da Meta
//   APP_SECRET    "Chave secreta do app" (Configurações do app > Básico) - confere que a mensagem veio da Meta
//   WA_TOKEN      token de acesso da Meta (o temporário serve para o teste)
//   COMANDA_KEY   chave do bot, copiada em Ajustes no app aberto no PC do balcão

export { Fila } from './fila.js';

const GRAPH = 'https://graph.facebook.com/v25.0';

async function assinaturaOk(req, corpo, segredo) {
  if (!segredo) return false;
  const recebida = req.headers.get('x-hub-signature-256') || '';
  const chave = await crypto.subtle.importKey('raw', new TextEncoder().encode(segredo), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const mac = new Uint8Array(await crypto.subtle.sign('HMAC', chave, new TextEncoder().encode(corpo)));
  const esperada = 'sha256=' + [...mac].map(b => b.toString(16).padStart(2, '0')).join('');
  if (esperada.length !== recebida.length) return false;
  let dif = 0;
  for (let i = 0; i < esperada.length; i++) dif |= esperada.charCodeAt(i) ^ recebida.charCodeAt(i);
  return dif === 0;
}

// Celular do Brasil às vezes chega sem o 9 (55 + DDD + 8 dígitos). A lista de teste da Meta
// tem o número com o 9, então a resposta precisa ir com ele.
const comNove = n => /^55\d{2}[6-9]\d{7}$/.test(n) ? n.slice(0, 4) + '9' + n.slice(4) : n;

async function responder(env, numeroId, para, texto) {
  const r = await fetch(`${GRAPH}/${numeroId}/messages`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${env.WA_TOKEN}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ messaging_product: 'whatsapp', to: para, type: 'text', text: { body: texto } }),
  });
  if (!r.ok) console.log('Erro ao responder', r.status, await r.text());
}

// Compara os resumos SHA-256, para o tempo de resposta não revelar a chave.
async function chaveOk(req, chave) {
  if (!chave) return false;
  const resumo = async t => new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(t)));
  const [a, b] = await Promise.all([resumo(req.headers.get('authorization') || ''), resumo(`Bearer ${chave}`)]);
  let dif = 0;
  for (let i = 0; i < a.length; i++) dif |= a[i] ^ b[i];
  return dif === 0;
}

export default {
  async fetch(req, env, ctx) {
    const url = new URL(req.url);

    // 0) Chamadas do PC do balcão (e do teste). Sempre exigem a chave.
    if (url.pathname.startsWith('/comanda/')) {
      if (!(await chaveOk(req, env.COMANDA_KEY))) return Response.json({ erro: 'Chave errada' }, { status: 401 });
      return env.FILA.get(env.FILA.idFromName('loja')).fetch(req);
    }

    // 1) A Meta confere o endereço uma vez, ao salvar o webhook.
    if (req.method === 'GET') {
      if (url.searchParams.get('hub.mode') === 'subscribe' && env.VERIFY_TOKEN &&
          url.searchParams.get('hub.verify_token') === env.VERIFY_TOKEN) {
        return new Response(url.searchParams.get('hub.challenge') || '', { status: 200 });
      }
      return new Response('Bot Pizzaria Crislanne: no ar.', { status: 200 });
    }

    if (req.method !== 'POST') return new Response('', { status: 405 });

    // 2) Mensagens chegam por POST. Só aceita o que vier assinado pela Meta.
    const corpo = await req.text();
    if (!(await assinaturaOk(req, corpo, env.APP_SECRET))) return new Response('assinatura inválida', { status: 401 });

    let dados;
    try { dados = JSON.parse(corpo); } catch { return new Response('', { status: 200 }); }

    const tarefas = [];
    for (const entrada of dados.entry || []) {
      for (const mudanca of entrada.changes || []) {
        const v = mudanca.value || {};
        const numeroId = v.metadata?.phone_number_id;
        for (const m of v.messages || []) {
          console.log('Mensagem recebida', m.type, 'de', m.from);
          const texto = m.type === 'text' ? m.text?.body : `(${m.type})`;
          tarefas.push(responder(env, numeroId, comNove(m.from), `Recebi: ${texto}`));
        }
      }
    }
    // Responde 200 na hora, para a Meta não reenviar; a resposta ao cliente sai em seguida.
    ctx.waitUntil(Promise.all(tarefas));
    return new Response('', { status: 200 });
  },
};
