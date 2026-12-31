// Traduz uma mensagem do WhatsApp para o texto que o bot lê. null = não precisa de resposta.
// Os marcadores entre colchetes são nossos: o cliente não pode escrevê-los.
const limpo = t => String(t ?? '').replace(/\[(?=\s*(SISTEMA|Atendente|Áudio|Imagem|Documento|Localização))/gi, '(').slice(0, 2000);

export function lerMensagem(m) {
  const legenda = t => (t ? ' ' + limpo(t) : '');
  // "midia" é só para o atendente abrir a foto ou o PDF no app; o bot não vê.
  const midia = x => (x?.id ? { midia: { id: x.id, tipo: String(x.mime_type ?? '').split(';')[0] } } : {});
  switch (m.type) {
    case 'text': return m.text?.body?.trim() ? { texto: limpo(m.text.body) } : null;
    case 'audio': return m.audio?.id ? { audio: m.audio.id, tipoAudio: String(m.audio.mime_type ?? 'audio/ogg').split(';')[0], texto: '' } : null;
    case 'image': return { texto: '[Imagem]' + legenda(m.image?.caption), ...midia(m.image) };
    case 'document': return { texto: '[Documento]' + legenda(m.document?.caption), ...midia(m.document) };
    case 'video': return { texto: '[Vídeo, que você não vê]' + legenda(m.video?.caption) };
    case 'location': return { texto: '[Localização no mapa, que você não vê]' + legenda([m.location?.name, m.location?.address].filter(Boolean).join(', ')) };
    case 'button': return { texto: limpo(m.button?.text) };
    // 👍 na comanda é o "sim" de muita gente; conversa.js só usa se o bot espera a confirmação.
    case 'reaction': return /^[👍👌✅]/u.test(m.reaction?.emoji ?? '') ? { texto: '👍', reacao: true } : null;
    case 'sticker': case 'system': return null;
    default: return { texto: '[Mensagem de um tipo que você não consegue ler]' };
  }
}
