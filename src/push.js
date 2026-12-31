// Notificações no celular pelo navegador (Web Push: RFC 8030, 8188, 8291 e 8292), sem serviço de fora.
// O aviso nunca leva nome, telefone nem mensagem: ele aparece na tela bloqueada.
const codigo = t => new TextEncoder().encode(t);
export const b64 = b => btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const deB64 = t => Uint8Array.from(atob(t.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
const junta = (...p) => { const r = new Uint8Array(p.reduce((n, x) => n + x.length, 0)); let i = 0; for (const x of p) { r.set(x, i); i += x.length; } return r; };
const CURVA = { name: 'ECDH', namedCurve: 'P-256' }, ASSINA = { name: 'ECDSA', namedCurve: 'P-256' };

// Só os serviços de aviso dos navegadores: Apple, Google, Mozilla e Microsoft.
const SERVICOS = /^([\w-]+\.)*(push\.apple\.com|fcm\.googleapis\.com|push\.services\.mozilla\.com|notify\.windows\.com)$/;

/** Confere o que o navegador entregou ao ativar. null se não servir. */
export function lerAparelho(d) {
  const { endpoint, keys } = d ?? {};
  if (typeof endpoint !== 'string' || endpoint.length > 1000 || !URL.canParse(endpoint)) return null;
  const u = new URL(endpoint);
  if (u.protocol !== 'https:' || u.port || u.username || !SERVICOS.test(u.hostname)) return null;
  if (!/^[\w-]{87}=?$/.test(keys?.p256dh ?? '') || !/^[\w-]{22}={0,2}$/.test(keys?.auth ?? '')) return null;
  return { endpoint, p256dh: keys.p256dh, auth: keys.auth };
}

/** Par de chaves que identifica o bot. Trocar obriga todos os aparelhos a ativar de novo. */
export async function criarChaves() {
  const par = await crypto.subtle.generateKey(ASSINA, true, ['sign', 'verify']);
  return { publica: b64(await crypto.subtle.exportKey('raw', par.publicKey)), privada: await crypto.subtle.exportKey('jwk', par.privateKey) };
}

async function derivar(segredo, sal, info, tamanho) {
  const k = await crypto.subtle.importKey('raw', segredo, 'HKDF', false, ['deriveBits']);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt: sal, info }, k, tamanho * 8));
}
/** Só o aparelho consegue ler. */
async function cifrar(texto, { p256dh, auth }) {
  const dele = deB64(p256dh), sal = crypto.getRandomValues(new Uint8Array(16)), par = await crypto.subtle.generateKey(CURVA, true, ['deriveBits']);
  const minha = new Uint8Array(await crypto.subtle.exportKey('raw', par.publicKey));
  const comum = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: await crypto.subtle.importKey('raw', dele, CURVA, false, []) }, par.privateKey, 256));
  const base = await derivar(comum, deB64(auth), junta(codigo('WebPush: info\0'), dele, minha), 32);
  const chave = await crypto.subtle.importKey('raw', await derivar(base, sal, codigo('Content-Encoding: aes128gcm\0'), 16), 'AES-GCM', false, ['encrypt']);
  const iv = await derivar(base, sal, codigo('Content-Encoding: nonce\0'), 12);
  const corpo = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, chave, junta(codigo(texto), new Uint8Array([2]))));
  return junta(sal, new Uint8Array([0, 0, 16, 0, minha.length]), minha, corpo);
}

const fichas = new Map(); // a Apple pede para não trocar a assinatura mais de uma vez por hora
async function ficha(chaves, publico, dono) {
  const antiga = fichas.get(publico), agora = Math.floor(Date.now() / 1000);
  if (antiga && antiga.chave === chaves.publica && antiga.ate - agora > 3600) return antiga.texto;
  const ate = agora + 12 * 3600, parte = o => b64(codigo(JSON.stringify(o)));
  const dados = `${parte({ typ: 'JWT', alg: 'ES256' })}.${parte({ aud: publico, exp: ate, sub: dono })}`;
  const k = await crypto.subtle.importKey('jwk', chaves.privada, ASSINA, false, ['sign']);
  const texto = `${dados}.${b64(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, k, codigo(dados)))}`;
  fichas.set(publico, { chave: chaves.publica, ate, texto });
  return texto;
}

/** Manda um aviso a um aparelho. 'ok', 'saiu' (não recebe mais: apagar) ou 'falhou'. */
export async function empurrar(chaves, aparelho, aviso, dono) {
  try {
    const topico = b64(await crypto.subtle.digest('SHA-256', codigo(aviso.tag))).slice(0, 32);
    const r = await fetch(aparelho.endpoint, { method: 'POST', redirect: 'manual', signal: AbortSignal.timeout(10_000), body: await cifrar(JSON.stringify(aviso), aparelho), headers: {
      ttl: '3600', urgency: 'high', topic: topico, 'content-encoding': 'aes128gcm', 'content-type': 'application/octet-stream',
      authorization: `vapid t=${await ficha(chaves, new URL(aparelho.endpoint).origin, dono)}, k=${chaves.publica}`,
    } });
    if (r.ok) return 'ok';
    console.error('Notificação recusada:', r.status, (await r.text().catch(() => '')).slice(0, 200));
    return [404, 410].includes(r.status) ? 'saiu' : 'falhou';
  } catch (e) { console.error('Notificação não enviada:', e.message); return 'falhou'; }
}

// ---- Quando avisar ----
const MINUTO = 60_000;
const LEMBRETES = [0, 5, 15, 30, 60].map(m => m * MINUTO); // desde que alguém passou a ser esperado
const DE_NOVO = 3 * MINUTO; // o cliente insistiu depois do último aviso
const PESSOA = ['atendente', 'recusado'];
// Depois de uma pessoa responder, isto encerra o assunto: não toca o celular.
const CORTESIA = /^(?:(?:ok|okay|okk+|certo|ta|ta bom|ta certo|beleza|blz|obrigad[oa]s?|obg|muito obrigad[oa]|brigad[oa]|valeu|vlw|de nada|amem|boa noite|bom trabalho)[\s,.!]*)+$/;
const cortesia = m => { const t = String(m.texto ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[\p{Extended_Pictographic}\u200d\ufe0f\u{1f3fb}-\u{1f3ff}]/gu, '').trim().toLowerCase(); return !m.midia && !m.audio && t.length < 80 && (t ? CORTESIA.test(t) : !!m.texto); };

/**
 * O que falta uma pessoa fazer nesta conversa. "antes": a cópia anterior; "w": a espera já anotada.
 * Devolve a espera nova, a mesma "w" se nada mudou, ou null se ninguém é esperado.
 */
export function esperar(v, antes, w, agora = Date.now()) {
  if (v.apagada) return null;
  const nova = (tipo, n = 0) => ({ tipo, em: agora, n, ultimo: 0, prox: agora + LEMBRETES[n] });
  if (v.estado === 'conferir') {
    if (v.enviando) return null;
    if (v.decisao) return w ?? null; // já decidiram: espera a comanda dizer se valeu
    return w?.tipo === 'pedido' && w.pedido === v.pedidoId ? w : { ...nova('pedido'), pedido: v.pedidoId };
  }
  if (!PESSOA.includes(v.estado)) return null;
  const msgs = v.msgs ?? [], i = msgs.findLastIndex(m => m.de === 'atendente' && m.envio !== 'falhou');
  const falou = msgs.slice(i + 1).filter(m => m.de === 'cliente' && !(i >= 0 && cortesia(m)));
  if (w?.tipo !== 'pessoa' || (i >= 0 && msgs[i].hora >= w.em)) w = null;
  if (w) return w.ultimo && falou.some(m => m.hora > w.ultimo + DE_NOVO) ? nova('pessoa') : w;
  const virou = antes && !PESSOA.includes(antes.estado) && i < msgs.length - 1;
  if (i >= 0 && !falou.length && !virou) return null;
  // Quem acabou de assumir está com a conversa aberta: só lembra se não responder.
  return nova('pessoa', virou && /assumiu/.test(v.motivo ?? '') ? 1 : 0);
}

/** O aviso da vez e a espera seguinte. */
export function avisoDe(nome, w, agora = Date.now()) {
  const minutos = Math.round((agora - w.em) / MINUTO), n = LEMBRETES.findLastIndex(t => w.em + t <= agora) + 1;
  return [
    { titulo: w.tipo === 'pedido' ? 'Pedido para confirmar' : 'Cliente esperando resposta', texto: w.n && minutos ? `Esperando há ${minutos} minutos. Toque para abrir.` : 'Toque para abrir a conversa.', tag: `${w.tipo}:${nome}`, conversa: nome },
    { ...w, n, ultimo: agora, prox: n < LEMBRETES.length ? w.em + LEMBRETES[n] : 0 },
  ];
}
