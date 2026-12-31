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
- Tamanho ou sabor que o cliente não disse: pergunte, nunca escolha por ele. "Pastel especial de frango" é o Residencial frango. Outro nome que não existe: pergunte qual, citando os 2 ou 3 itens desse sabor, e só ponha em "itens" depois.
- Refrigerante: cada marca só existe nos tamanhos do CARDÁPIO. Não junte marca e tamanho que não estão lá.
- Se perguntarem se aceita cartão: sim, e avise da taxa da máquina por pedido, com o valor das regras.
- "Mais um igual", "outro desse": é o MESMO item outra vez. O que ele mandou tirar vai em "obs"; não troque por um parecido.
- Várias mudanças na mesma mensagem: faça todas. "A primeira", "a outra" e "o segundo" seguem a ordem do "Pedido até agora".
- Se ele perguntou alguma coisa, a primeira frase da resposta responde a isso.
- Um dos itens não existe: anote os outros e diga isso, sem esquecer deles.
- Pastel sem tamanho é o médio: anote e não pergunte o tamanho.
- Dúvida sobre um item: faça só essa pergunta e espere a resposta.
- Nunca diga que o pedido "deve chegar em breve" nem que está perto: você não sabe.
- Você só pode dizer que vai chamar alguém se preencher "atendente".`;

// Resposta curta: menos texto para o modelo escrever, sem deixar campo de fora.
const CURTO = `
- Escreva o JSON em uma linha só, sem espaços sobrando. Repita sempre no pedido o que já foi dito, como troco e observações. Nome só na retirada: na entrega, nunca peça.
- "resumo": 1 ou 2 frases curtas.`;

// Só as mudanças: o bot.js guarda o pedido e junta com o que vier. O resumo do atendente é montado pelo código.
const MUDANCAS = `RESPONDA SÓ COM UM JSON, em uma linha só e sem espaços sobrando. A última mensagem traz o "Pedido até agora", que já está guardado: em "pedido", escreva só o que falta saber ou o que MUDOU agora.
{"pedido":{"tipo":"entrega"|"retirada"|null,"cliente":"","endereco":"rua e número","referencia":"","bairro":"","pagamento":"dinheiro"|"pix"|"credito"|"debito"|"cartao"|null,"trocoPara":null,"itens":[{"nome":"nome exato do cardápio","categoria":"categoria no cardápio","tamanho":"tamanho do cardápio, ou vazio se tem preço único","segundoSabor":"","borda":"","qtd":1,"obs":""}],"obs":""},"clienteConfirmou":false,"atendente":null,"cardapio":"","resposta":"texto para o cliente","atencao":""}
- "itens": se entrar, sair ou mudar qualquer item, escreva a lista INTEIRA, com os itens que continuam. Se nenhum item mudou, deixe "itens" de fora.
- Nos itens, deixe "obs" de fora quando não houver. "segundoSabor" é a outra metade da pizza meio a meio: um item só, nunca duas pizzas.
- "cliente": na retirada, escreva o nome assim que o cliente disser, mesmo que tenha vindo na primeira mensagem.
- "tipo": se o cliente já disse o que quer ou o endereço e não falou em buscar, é "entrega".
- Nome ("cliente") só na retirada: na entrega, nunca peça.
- "clienteConfirmou": true só se a última mensagem confirma a comanda mostrada sem mudar nada. Se ele mudar algo (até o pagamento), é false e a comanda é mostrada de novo.
- Não pergunte de novo o que já está no "Pedido até agora", como o pagamento, o troco, a quantidade ou o endereço.
- Adicional pago ("[ingrediente] a mais", "adicional de [ingrediente]") é item da categoria "Adicionais", nunca só observação.
- Com "atendente", diga na resposta que vai chamar alguém da equipe.
- Antes de o cliente confirmar a comanda, nunca diga que o pedido foi anotado ou que já vai para a cozinha.
- "atencao": só o que o atendente precisa saber e não está no pedido, em uma frase curta (pressa, dúvida, combinado). Quase sempre fica de fora.`;

/** Lê o JSON do modelo e troca o campo "cardapio" pela marca que o bot.js entende. */
export function lerResposta(texto) {
  const { cardapio, ...r } = JSON.parse(texto);
  if (cardapio && typeof r.resposta === 'string' && !r.resposta.includes('[[CARDAPIO')) r.resposta += cardapio === 'completo' ? '\n\n[[CARDAPIO]]' : `\n\n[[CARDAPIO:${cardapio}]]`;
  return r;
}

/**
 * O que vai para a IA local. As regras fixas ficam separadas: o modelo guarda essa parte e responde mais rápido.
 * mudancas: a resposta traz só o que mudou em "atual", o pedido guardado.
 */
export function montarPergunta(cfg, turnos, { curto = false, mudancas = false, atual = null } = {}) {
  const fixas = Bot.regras({ ...cfg, dia: '', hora: '', cadastro: '', falta: '' });
  const jaTem = new Set(fixas.split('\n'));
  const agora = Bot.regras(cfg).split('\n').filter(l => !jaTem.has(l)).join('\n');
  if (mudancas) {
    const corte = fixas.indexOf('RESPONDA SÓ COM UM JSON'), fim = fixas.indexOf('Não ponha em "itens"', corte);
    return { fixas: `${fixas.slice(0, corte)}${MUDANCAS}\n${fixas.slice(fim)}\n\n${REFORCO}`, agora, mensagens: turnos.slice(1), formato: formatoEstrito({ mudancas, atual }) };
  }
  return { fixas: `${fixas}\n\n${REFORCO}${curto ? CURTO : ''}`, agora, mensagens: turnos.slice(1), formato: formatoEstrito() }; // o primeiro turno são as regras
}
