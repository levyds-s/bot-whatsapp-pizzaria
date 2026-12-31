// Situações do primeiro dia com clientes de verdade, reescritas sem os dados deles.
// node local/roteiro.mjs --curto --mudancas --resumo-no-fim --testes local/clientes.mjs --url ...
const falas = c => c.msgs.filter(m => m.de === 'bot').map(m => m.texto).join('\n'), ultima = c => c.msgs.filter(m => m.de === 'bot').at(-1)?.texto ?? '';
const nomes = c => c.pedido.itens.map(i => i.nome).join(), resumos = c => falas(c).split('*Seu pedido*').length - 1;
const mais = c => falas(c).split(/mais alguma coisa\?/i).length - 1, pagar = c => falas(c).split('Vai pagar no Pix').length - 1;
const equipe = texto => c => c.msgs.push({ de: 'cliente', texto: 'oi' }, { de: 'atendente', texto });
export default [
  { n: 1, f: ['oi, quero fazer um pedido', 'um bauru sem verdura', '1 coca cola 1 litro', 'avenida 80', 'pix'], total: [null, null, null, null, 23], ok: c => resumos(c) === 1 },
  { n: 2, f: ['um pastel especial de frango', 'rua 9 120', 'pix'], total: [null, null, 14], ok: c => nomes(c) === 'Residencial frango' },
  { n: 3, f: ['quero um exagerado', 'o meu marido vai pagar aí viu', 'ele já leva', 'Ana'], total: [null, null, null, 18], ok: c => c.pedido.tipo === 'retirada' && c.pedido.cliente === 'Ana' },
  { n: 15, f: ['quero um exagerado', 'o meu marido vai pagar aí viu', 'é pra entregar na rua 9 120', 'dinheiro, sem troco'], total: [null, null, null, 19], ok: c => c.pedido.tipo === 'entrega' && /pagar na pizzaria/.test(c.pedido.obs) },
  { n: 4, f: ['qual é os refrigerante que vocês têm de 2 l'], sim: false, estado: 'bot', ok: c => !/guaran|laranja/i.test(falas(c)) },
  { n: 5, f: ['tem o que de refrigerante?'], sim: false, estado: 'bot', ok: c => !/guaran[aá] 2|laranja 2|pepsi 2/i.test(falas(c)) },
  { n: 6, f: ['eu vou querer uma pizza de 23 reais'], sim: false, estado: 'bot', ok: c => !/calabresa|mussarela|mista/i.test(falas(c)) && /Qual você quer/.test(falas(c)) },
  { n: 7, f: ['uma pizza de calabresa e uma 4 queijos grande, rua 9 120, pix', 'a de calabresa é G também'], total: [null, 68], ok: c => resumos(c) <= 1 },
  { n: 8, f: ['x-egg pra rua 9 120. 5 vai ser no pix e 7 vai ser no cartão'], total: 13, ok: c => c.pedido.divide?.length === 2 },
  { n: 17, f: ['3 bauru, rua 9 120', 'quero pagar uma parte no pix e o resto em dinheiro', '20 no pix', 'troco pra 50', 'só isso'], total: [null, null, null, null, 37], ok: c => /R\$ 20,00 no Pix e R\$ 17,00 em dinheiro/.test(falas(c)) && c.pedido.trocoPara === 50 },
  { n: 9, f: ['2 pastel residencial de frango, rua 9 120', 'quadra i', 'pix'], total: [null, null, 27], ok: c => /quadra i\b/i.test(c.pedido.endereco) },
  { n: 10, f: ['eu quero uma coca-cola de 14 e uma pizza', 'aí troco para 100', 'rua 9 120', 'mista', 'P'], total: [null, null, null, null, 36], ok: c => mais(c) === 1 },
  { n: 11, f: ['dois pastel um de frango e outro de carne de sol', 'e uma vitamina de maracujá', 'rua 9 quadra h 120', 'só isso, no pix'], total: [null, null, null, 24], ok: c => resumos(c) === 1 },
  { n: 12, f: ['quero um pãozinho de carne de sol, tem?', 'rua 9 120 pix', 'não'], total: [null, null, 9], ok: c => resumos(c) === 1 },
  { n: 13, inicio: equipe('Oi! Pode mandar seu pedido, por favor'), f: ['um x-egg, rua 9 120, pix', 'só'], total: [null, 12] },
  { n: 14, f: ['2 bauru, rua 9 120', 'põe mais um bauru', 'e uma coca lata', 'no dinheiro, troco pra 50', 'nada mais'], total: [null, null, null, null, 43], ok: c => resumos(c) === 1 && pagar(c) === 1 },
  { n: 16, f: ['um pastel de frango, rua 9 120, no pix', 'só isso'], sim: false, ok: c => !/m[ée]dio.*\?[^]*mais alguma coisa\?/i.test(c.msgs[1].texto) },
  { n: 18, f: ['2 bauru no pix', 'rua 9 120'], total: [null, 25], ok: c => !c.pedido.divide },
  { n: 19, f: ['quero 5 coxinha no cartão, rua 9 120'], total: 19.5, ok: c => c.pedido.itens[0]?.qtd === 5 && c.pedido.itens.length === 1 && !c.pedido.divide },
  { n: 20, f: ['2 bauru rua 9 120, metade no pix e metade no dinheiro, sem troco'], total: 25, ok: c => /R\$ 12,50 no Pix e R\$ 12,50 em dinheiro/.test(falas(c)) || c.pedido.divide?.length === 2 },
];
