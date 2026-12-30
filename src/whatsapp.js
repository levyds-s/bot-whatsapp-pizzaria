const GRAPH = 'https://graph.facebook.com/v25.0';

// Celular do Brasil às vezes chega sem o 9 (55 + DDD + 8 dígitos). A lista de teste da Meta
// tem o número com o 9, então a resposta precisa ir com ele.
export const comNove = n => /^55\d{2}[6-9]\d{7}$/.test(n) ? n.slice(0, 4) + '9' + n.slice(4) : n;

/** Mede uma etapa. No log só entram o nome dela, o tempo e o resultado: nada da conversa nem do cliente. */
export async function medir(etapa, f) {
  const t0 = Date.now();
  let fim = 'falhou';
  try { const r = await f(); fim = r?.status ?? 'ok'; return r; }
  finally { console.log('tempo', etapa, `${Date.now() - t0} ms`, fim); }
}

const chamar = (env, etapa, caminho, corpo) => medir(etapa, () => fetch(`${GRAPH}/${caminho}`, {
  method: 'POST',
  headers: { Authorization: `Bearer ${env.WA_TOKEN}`, 'Content-Type': 'application/json' },
  body: JSON.stringify({ messaging_product: 'whatsapp', ...corpo }),
  signal: AbortSignal.timeout(20_000),
}));

/** Envia { texto } ou { imagem }. Devolve 'ok', 'tentar' (falha passageira) ou 'desistir'. */
export async function enviar(env, numeroId, para, m) {
  const corpo = m.imagem ? { type: 'image', image: { link: m.imagem } } : { type: 'text', text: { body: m.texto.slice(0, 4096) } };
  try {
    const r = await chamar(env, m.imagem ? 'meta-foto' : 'meta-texto', `${numeroId}/messages`, { to: para, ...corpo });
    if (r.ok) return 'ok';
    const e = (await r.json().catch(() => null))?.error;
    console.error('A Meta recusou o envio', r.status, e?.code);
    return r.status === 429 || r.status >= 500 ? 'tentar' : 'desistir';
  } catch (e) {
    console.error('Sem resposta da Meta', e.name);
    return 'tentar';
  }
}

/** Marca como lida e mostra "digitando...". Se falhar, não atrapalha a conversa. */
export async function digitando(env, numeroId, mensagemId) {
  try {
    const r = await chamar(env, 'meta-digitando', `${numeroId}/messages`, { status: 'read', message_id: mensagemId, typing_indicator: { type: 'text' } });
    await r.body?.cancel();
  } catch {}
}

/** Baixa um arquivo que o cliente mandou. O endereço da Meta vale por 5 minutos. */
export async function baixar(env, midiaId, maximo) {
  const h = { Authorization: `Bearer ${env.WA_TOKEN}`, 'User-Agent': 'bot-pizzaria/1.0' };
  const r = await fetch(`${GRAPH}/${encodeURIComponent(midiaId)}`, { headers: h, signal: AbortSignal.timeout(20_000) });
  if (!r.ok) throw new Error(`mídia: ${r.status}`);
  const { url, file_size } = await r.json();
  if (file_size > maximo) throw new Error('mídia grande demais');
  const a = await fetch(url, { headers: h, signal: AbortSignal.timeout(30_000) });
  if (!a.ok) throw new Error(`arquivo: ${a.status}`);
  return a.arrayBuffer();
}
