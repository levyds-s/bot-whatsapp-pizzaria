import './bot/cardapio.js';
import './bot/bot.js';
import { formatoEstrito } from './formato.js';

// Modelos pequenos se perdem nestes pontos, então eles vão repetidos no fim das regras.
const REFORCO = `CONFIRA ANTES DE RESPONDER
- Foto do cardápio: preencha o campo "cardapio" ("completo" ou a parte pedida). Sem isso a foto NÃO vai. Só mande quando o cliente pedir o cardápio, os sabores ou as opções. Em cumprimento, pedido pronto, ou se a foto já foi enviada na conversa, deixe "".
- Nome parecido: escolha o item de escrita mais próxima, não um que só lembra. "x-eg" é X-Egg, "x-burg" é X-Burguer (não é Hambúrguer). "misto-bacon" é Misto-bacon: só é X-Misto se o cliente disser "x".
- Quando o bot perguntou qual misto e o cliente respondeu, ponha no pedido o que ele escolheu, com a quantidade que ele tinha pedido antes: "sem carne", "o simples" ou "o primeiro" é o Misto; "com carne", "o x" ou "o segundo" é o X-Misto.
- "com X a mais", "extra de X" ou "adicional de X" é outro item, da categoria Adicionais.
- "Não precisa de troco" ou "sem troco" quer dizer dinheiro, com trocoPara 0.
- "Antes da pista" é a linha "até a pista" da tabela; "depois da pista" é "após a pista".
- Cidade ou lugar que não está em BAIRROS: não diga que entrega. Preencha "atendente".
- Pão recheado sem catupiry: só o misto não leva catupiry. Não ofereça outro sabor.
- Você só pode dizer que vai chamar alguém se preencher "atendente".`;

// Resposta curta: menos texto para o modelo escrever, sem deixar campo de fora.
const CURTO = `
- Escreva o JSON em uma linha só, sem espaços sobrando. Repita sempre no pedido o que já foi dito, como troco e observações. Nome só na retirada: na entrega, nunca peça.
- "resumo": 1 ou 2 frases curtas.`;

/** Lê o JSON do modelo e troca o campo "cardapio" pela marca que o bot.js entende. */
export function lerResposta(texto) {
  const { cardapio, ...r } = JSON.parse(texto);
  if (cardapio && typeof r.resposta === 'string' && !r.resposta.includes('[[CARDAPIO')) r.resposta += cardapio === 'completo' ? '\n\n[[CARDAPIO]]' : `\n\n[[CARDAPIO:${cardapio}]]`;
  return r;
}

/** O que vai para a IA local. As regras fixas ficam separadas: o modelo guarda essa parte e responde mais rápido. */
export function montarPergunta(cfg, turnos, { curto = false } = {}) {
  const fixas = Bot.regras({ ...cfg, dia: '', hora: '', cadastro: '', falta: '' });
  const jaTem = new Set(fixas.split('\n'));
  const agora = Bot.regras(cfg).split('\n').filter(l => !jaTem.has(l)).join('\n');
  return { fixas: `${fixas}\n\n${REFORCO}${curto ? CURTO : ''}`, agora, mensagens: turnos.slice(1), formato: formatoEstrito() }; // o primeiro turno são as regras
}
