// Conversa depois que a equipe confirmou o pedido (2 bauru, rua 9 120, pix, R$ 25,00).
// node local/roteiro.mjs --curto --mudancas --testes local/depois.mjs --url ...
const ultima = c => c.msgs.filter(m => m.de === 'bot').at(-1)?.texto ?? '';
const inicio = min => c => {
  const item = { nome: 'Bauru', categoria: 'Sanduíches', tamanho: '', segundoSabor: '', borda: '', qtd: 2, obs: '' };
  c.msgs.push({ de: 'cliente', texto: '2 bauru, rua 9 120, pix' }, { de: 'bot', texto: Bot.comanda({ ...c.pedido, tipo: 'entrega', endereco: 'Rua 9, 120', bairro: 'Residencial Raquel de Queiroz', pagamento: 'pix', itens: [item] }, Bot.validar({ ...c.pedido, tipo: 'entrega', endereco: 'Rua 9, 120', bairro: 'Residencial Raquel de Queiroz', pagamento: 'pix', itens: [item] }, {})) + '\n\nTudo certo?' }, { de: 'cliente', texto: 'sim' }, { de: 'bot', texto: 'Prontinho, pedido anotado! 🧡 O total fica em *R$ 25,00*.' }, { de: 'bot', texto: 'Pedido confirmado, já estamos preparando! 🍕\n\nA gente avisa quando sair para entrega.' });
  Object.assign(c, { estado: 'cozinha', confirmado: Date.now() - min * 60000, numero: 7, viu: true, pedido: { ...c.pedido, tipo: 'entrega', endereco: 'Rua 9, 120', bairro: 'Residencial Raquel de Queiroz', pagamento: 'pix', itens: [item] } });
};
const caso = (n, min, f, estado, total, ok) => ({ n, f, total, sim: false, estado, inicio: inicio(min), ok });
const continua = c => !/equipe|\*Seu pedido\*|confirmar/i.test(ultima(c)), muda = c => /se ainda dá tempo/.test(ultima(c)) && !!c.altera;
export default [
  caso(1, 5, ['vocês abrem amanhã?'], 'cozinha', 25, continua),
  caso(2, 5, ['aceita cartão?'], 'cozinha', 25, continua),
  caso(3, 10, ['qual o endereço de vocês?'], 'cozinha', 25),
  caso(4, 10, ['tem pizza de camarão?'], 'cozinha', 25, continua),
  caso(5, 5, ['o bauru vem com quê?'], 'cozinha', 25, continua),
  caso(6, 5, ['põe mais um bauru'], 'conferir', 37, muda),
  caso(7, 5, ['coloca uma coca de 1 litro também'], 'conferir', 35, muda),
  caso(8, 5, ['tira um bauru'], 'conferir', 13, muda),
  caso(9, 5, ['errei o endereço, é rua 9 número 130'], 'conferir', 25, c => muda(c) && /130/.test(c.pedido.endereco)),
  caso(10, 5, ['quero mudar pra cartão'], 'conferir', 26, muda),
  caso(11, 5, ['dá tempo de tirar o ovo?', 'sim'], 'conferir', [null, 25], c => muda(c) && /ovo/i.test(JSON.stringify(c.pedido))),
  caso(12, 5, ['quero mais uma pizza de calabresa', 'grande'], 'conferir', [null, 56], muda),
  caso(13, 5, ['quero fazer outro pedido: um x-egg, no pix'], 'bot', 12, c => !c.altera && !/bauru/i.test(ultima(c))),
  caso(14, 86, ['boa tarde', 'quero uma calabresa G, pix'], 'bot', [null, 32], c => !/bauru/i.test(ultima(c)) && /Tudo certo\?/.test(ultima(c))),
  caso(15, 86, ['me vê um x-egg, vou pagar no pix', 'sim'], 'conferir', [12, 12], c => !c.altera),
  caso(16, 40, ['veio faltando um bauru'], 'atendente'),
  caso(17, 5, ['me arruma um desconto?'], 'atendente'),
  caso(18, 5, ['pode caprichar no molho?', 'sim'], null, null),
];
