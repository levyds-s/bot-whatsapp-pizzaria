// Traduz uma mensagem do WhatsApp para o texto que o bot lê. null = não precisa de resposta.
// Os marcadores entre colchetes são nossos: o cliente não pode escrevê-los.
const limpo = t => String(t ?? '').replace(/\[(?=\s*(SISTEMA|Atendente|Áudio|Imagem|Documento|Localização))/gi, '(').slice(0, 2000);

export function lerMensagem(m) {
  const legenda = t => (t ? ' ' + limpo(t) : '');
  switch (m.type) {
    case 'text': return m.text?.body?.trim() ? { texto: limpo(m.text.body) } : null;
    case 'audio': return m.audio?.id ? { audio: m.audio.id, texto: '' } : null;
    case 'image': return { texto: '[Imagem]' + legenda(m.image?.caption) };
    case 'document': return { texto: '[Documento]' + legenda(m.document?.caption) };
    case 'video': return { texto: '[Vídeo, que você não vê]' + legenda(m.video?.caption) };
    case 'location': return { texto: '[Localização no mapa, que você não vê]' + legenda([m.location?.name, m.location?.address].filter(Boolean).join(', ')) };
    case 'button': return { texto: limpo(m.button?.text) };
    case 'reaction': case 'sticker': case 'system': return null;
    default: return { texto: '[Mensagem de um tipo que você não consegue ler]' };
  }
}
