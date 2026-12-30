const bytes = t => new TextEncoder().encode(t);

// Compara sem revelar, pelo tempo, onde os textos diferem.
export async function mesmoTexto(a, b) {
  const [x, y] = await Promise.all([a, b].map(async t => new Uint8Array(await crypto.subtle.digest('SHA-256', bytes(String(t))))));
  let dif = 0;
  for (let i = 0; i < x.length; i++) dif |= x[i] ^ y[i];
  return dif === 0;
}

// HMAC-SHA256, em hexadecimal.
export async function assinar(texto, segredo) {
  const chave = await crypto.subtle.importKey('raw', bytes(segredo), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const mac = new Uint8Array(await crypto.subtle.sign('HMAC', chave, bytes(texto)));
  return [...mac].map(b => b.toString(16).padStart(2, '0')).join('');
}

// Só aceita o que a Meta assinou com a chave secreta do app.
export async function assinaturaOk(recebida, corpo, segredo) {
  if (!segredo || !recebida) return false;
  return mesmoTexto(recebida, 'sha256=' + await assinar(corpo, segredo));
}
