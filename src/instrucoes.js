import './bot/cardapio.js';
import './bot/bot.js';
import { formatoEstrito } from './formato.js';

/** O que vai para a IA local. As regras fixas ficam separadas: o modelo guarda essa parte e responde mais rápido. */
export function montarPergunta(cfg, turnos) {
  const fixas = Bot.regras({ ...cfg, dia: '', hora: '', cadastro: '', falta: '' });
  const jaTem = new Set(fixas.split('\n'));
  const agora = Bot.regras(cfg).split('\n').filter(l => !jaTem.has(l)).join('\n');
  return { fixas, agora, mensagens: turnos.slice(1), formato: formatoEstrito() }; // o primeiro turno são as regras
}
