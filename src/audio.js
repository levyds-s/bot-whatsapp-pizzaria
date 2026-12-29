import { Buffer } from 'node:buffer';
import { baixar } from './whatsapp.js';
import './bot/cardapio.js';

const MAXIMO = 5 * 1024 * 1024; // cerca de meia hora de áudio do WhatsApp
// Nomes do cardápio ajudam a transcrição a acertar "pitchulinha", "cajuína" e "catupiry".
const pista = () => 'Pedido por áudio em uma pizzaria do Ceará. ' + [...new Set(CARDAPIO.itens.map(i => i.nome))].join(', ').slice(0, 500);

/** Transcreve um áudio do cliente. Devolve '' quando não deu para entender. */
export async function transcrever(env, midiaId) {
  for (let i = 0; i < 2; i++) {
    try {
      const audio = Buffer.from(await baixar(env, midiaId, MAXIMO)).toString('base64');
      const r = await env.AI.run('@cf/openai/whisper-large-v3-turbo', { audio, language: 'pt', vad_filter: true, initial_prompt: pista() });
      return String(r?.text ?? '').trim();
    } catch (e) {
      console.error('Falha ao transcrever um áudio:', e.message);
    }
  }
  return '';
}
