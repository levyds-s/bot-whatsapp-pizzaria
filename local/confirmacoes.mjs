// Uma confirmação só: o que fecha sem outro "sim" depois da comanda e o que não pode fechar.
// node local/roteiro.mjs --curto --mudancas --testes local/confirmacoes.mjs --url ...
const falas = c => c.msgs.filter(m => m.de === 'bot').map(m => m.texto), vezes = (c, x) => falas(c).join('\n').split(x).length - 1;
const uma = c => vezes(c, '*Seu pedido*') === 1 && vezes(c, 'Tudo certo?') === 1; // comanda e pergunta uma vez só
const fecha = (n, f, total, ok) => ({ n, f, total, sim: false, estado: 'conferir', ok: c => uma(c) && (!ok || ok(c)) });
const aberto = (n, f, total, ok) => ({ n, f, total, sim: false, estado: 'bot', ok });
const B = '2 bauru, rua 9 120, pix';
export default [
  fecha(1, [B, 'sim'], [25, 25]),
  fecha(2, [B, 'coloca uma coca de 1 litro também'], [25, 35]),
  fecha(3, ['2 x-burguer e uma coca de 1 litro, rua 9 120, pix', 'tira a coca'], [31, 21]),
  fecha(4, [B, 'melhor no cartão'], [25, 26]),
  fecha(5, [B, 'vou pagar em dinheiro, não precisa de troco'], [25, 25], c => c.pedido.pagamento === 'dinheiro'),
  fecha(6, [B, 'na verdade é rua 9 número 130'], [25, 25], c => /130/.test(c.pedido.endereco)),
  fecha(7, ['uma mista M, rua 9 120, pix', 'muda pra G'], [27, 32]),
  fecha(8, [B, 'sim, mas um deles sem cebola'], [25, 25], c => /cebola/i.test(JSON.stringify(c.pedido))),
  fecha(9, ['um x-egg com bacon a mais, rua 9 120, pix', 'sim, e uma coca de 1 litro'], null, c => c.pedido.itens.some(i => i.nome === 'Bacon') && c.pedido.itens.some(i => /coca/i.test(i.nome))),
  fecha(10, [B, 'demora quanto?', 'sim'], [25, 25, 25], c => falas(c).join('\n').split(/pode(?:mos)? confirmar|posso confirmar/i).length === 2),
  fecha(11, [B, 'vou buscar aí, meu nome é Ana'], [25, 24], c => c.pedido.tipo === 'retirada'),
  fecha(12, [B, 'sim', 'põe mais um bauru'], [25, 25, 37]),
  aberto(13, [B, 'demora quanto?'], [25, 25]),
  aberto(14, [B, 'demora quanto?', 'aceita cartão?'], [25, 25, 25], c => falas(c).join('\n').split(/pode(?:mos)? confirmar|posso confirmar/i).length === 2),
  aberto(15, [B, 'coloca uma coca de 1 litro. demora muito?'], [25, 35]),
  aberto(16, [B, 'espera aí, vou ver se quero mais alguma coisa'], [25, 25]),
  aberto(17, [B, 'quero também uma pizza de calabresa'], [25, null], c => /tamanho|grande|\bG\b/i.test(falas(c).at(-1))),
  aberto(18, [B, 'obrigado'], [25, 25]),
];
