// "Avenida 80", "quero esse" com várias opções, comprovante antes da chave e taxa no pagamento dividido.
// node local/roteiro.mjs --curto --mudancas --resumo-no-fim --testes local/quatro.mjs --url ...
const bot = c => c.msgs.filter(m => m.de === 'bot' && m.tipo !== 'cardapio').map(m => m.texto), tudo = c => bot(c).join('\n');
const avenida = c => c.pedido.endereco.startsWith('Avenida, nº 80') && !/n[úu]mero/i.test(tudo(c));
const antesDoSim = c => !bot(c).slice(0, -1).some(t => /comprovante/i.test(t));
const split = c => c.pedido.divide?.length === 2 && /já com a taxa de R\$ 1,00 da maquininha/.test(tudo(c));
const qual = c => /Qual|ou/.test(bot(c)[1] ?? '') && (bot(c)[1] ?? '').includes('?');
export default [
  { n: 1, f: ['2 bauru, avenida 80, pix'], total: 25, ok: avenida },
  { n: 2, f: ['um x-egg no pix', 'av 80'], total: [null, 13], ok: avenida },
  { n: 3, f: ['2 bauru, avenida, casa 80, pix'], total: 25, ok: avenida },
  { n: 4, f: ['2 bauru, rua 9, pix', '120'], total: [null, 25], ok: c => /Rua 9, 120/i.test(c.pedido.endereco) },
  { n: 5, f: ['2 bauru, avenida 80, pix', 'muda pra avenida 95'], total: 25, ok: c => c.pedido.endereco.startsWith('Avenida, nº 95') },
  { n: 6, f: ['tem pastel de calabresa?', 'quero esse então', 'o de frango', 'rua 9 120 pix'], total: [null, null, null, 14], ok: qual },
  { n: 7, f: ['quais pastéis residenciais vocês têm?', 'vou querer esse', 'carne de sol', 'rua 9 120 pix'], sim: false, ok: c => qual(c) && c.pedido.itens.length === 1 && /carne de sol/i.test(c.pedido.itens[0].nome) },
  { n: 8, f: ['quanto é o nordestino?', 'quero esse, rua 9 120, pix'], sim: false, ok: c => !/Qual deles/.test(tudo(c)) && c.pedido.itens.length === 1 },
  { n: 9, f: ['um bauru pra mim e um nordestino pro meu marido, rua 9 120, pix', 'só isso'], total: 32, ok: antesDoSim },
  { n: 10, f: ['3 bauru, rua 9 120, vou pagar no pix', 'só isso'], total: 37, ok: antesDoSim },
  { n: 11, f: ['x-egg pra rua 9 120. 5 vai ser no pix e 7 vai ser no cartão', 'só isso'], total: 13, ok: split },
  { n: 12, f: ['3 bauru, rua 9 120', 'quero pagar 20 no pix e o resto no cartão', 'só isso'], total: [null, null, 38], ok: split },
];
