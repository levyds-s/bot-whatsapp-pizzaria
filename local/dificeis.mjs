// Conversas que pedem raciocínio: várias mudanças juntas, "o primeiro", contas, sugestões, gírias e duas perguntas numa mensagem só.
// node local/roteiro.mjs --curto --mudancas --resumo-no-fim --testes local/dificeis.mjs --url ...
const falas = c => c.msgs.filter(m => m.de === 'bot').map(m => m.texto).join('\n'), ultima = c => c.msgs.filter(m => m.de === 'bot' && m.tipo !== 'cardapio').at(-1)?.texto ?? '';
const itens = c => c.pedido.itens.map(i => `${i.qtd}x ${i.nome}${i.tamanho ? ' ' + i.tamanho : ''}${i.segundoSabor ? '/' + i.segundoSabor : ''}${i.borda ? '+' + i.borda : ''}`).sort().join(', ');
const tudo = c => JSON.stringify(c.pedido), R = 'rua 9 120';
const antes = c => { c.anterior = { ...c.pedido, tipo: 'entrega', endereco: 'Rua 9, 120', bairro: 'Residencial Raquel de Queiroz', pagamento: 'pix', itens: [{ nome: 'Bauru', categoria: 'Sanduíches', tamanho: '', qtd: 2, obs: 'sem ovo' }, { nome: 'Coca-cola 1L', categoria: 'Bebidas', tamanho: '', qtd: 1, obs: '' }] }; };
const duvida = (n, f, ok) => ({ n, f, sim: false, estado: 'bot', ok });
export default [
  // Pedido
  { n: 1, f: ['manda 1 calabreza g c borda d catupiri p rua 9 120 tc p 50'], total: 38, ok: c => +c.pedido.trocoPara === 50 },
  { n: 2, f: [`3 bauru, um sem ovo e outro sem presunto, ${R}, pix`], total: 37, ok: c => /sem ovo/i.test(tudo(c)) && /sem presunto/i.test(tudo(c)) },
  { n: 3, f: [`uma calabresa G e uma de frango P, borda de cheddar só na grande, ${R}, pix`], total: 61, ok: c => /Calabresa G\+/.test(itens(c)) && !/Frango P\+/.test(itens(c)) },
  { n: 4, f: [`meia dúzia de coxinha e um risole, ${R}, pix`], total: 25.5 },
  { n: 5, f: [`quero uma calabresa M, não, melhor de frango, ${R}, pix`], total: 29 },
  { n: 6, f: [`dois pastel, um de carne e um de queijo, e 2 suco de manga. ${R}. dinheiro, tá trocado`], total: 27, ok: c => c.pedido.pagamento === 'dinheiro' },
  { n: 7, f: [`uma calabresa M e uma mista P, ${R}, pix`, 'muda a primeira pra G e tira a cebola da outra'], total: [48, 53], ok: c => /Mista","categoria":"Pizzas","tamanho":"P"[^}]*cebola/i.test(tudo(c)) },
  { n: 8, f: [`2 x-burguer e uma coca lata, ${R}, pix`, 'troca a coca por guaraná de 1 litro e deixa um x-burguer só'], total: [27, 20] },
  { n: 9, f: ['um x-egg', 'e mais um igual só que sem ovo', `${R} pix`], total: [null, null, 23], ok: c => /sem ovo/i.test(tudo(c)) && c.pedido.itens.every(i => i.nome === 'X-Egg') },
  { n: 10, f: [`um bauru pra mim e um nordestino pro meu marido, ${R}, pix`], total: 32, ok: c => c.pedido.tipo === 'entrega' },
  { n: 11, f: ['quero um pastel de cada: frango, carne e misto', `${R} no pix`], total: [null, 25] },
  { n: 12, f: ['moro na rua 9 120 mas é pra entregar na casa da minha irmã, rua 12 número 88. uma mista G no pix'], total: 32, ok: c => /12/.test(c.pedido.endereco) && /88/.test(c.pedido.endereco) && !/120/.test(c.pedido.endereco) },
  { n: 13, f: [`2 bauru, ${R}, pix. é a casa azul do lado do mercadinho`], total: 25, ok: c => /azul/i.test(tudo(c)) },
  { n: 14, f: ['[Áudio] boa noite moça é eu queria ver aí uma pizza de calabresa grande e aí uma coca de dois litro é aqui na rua nove número cento e vinte e eu vou pagar no pix tá'], total: 46, ok: c => /9|nove/i.test(c.pedido.endereco) && /120|cento e vinte/i.test(c.pedido.endereco) },
  { n: 15, f: [`uma pizza G, metade frango e metade 4 queijos, e outra P só de mussarela. ${R}, crédito`], total: 59 },
  { n: 16, f: [`1 exagerado, 1 bauru e 2 coca lata, ${R}, pix`, 'não quero mais o bauru, só o exagerado e uma coca'], total: [43, 25] },
  { n: 17, f: ['um misto simples e um x-tudo, rua 9 120'], sim: false, ok: c => c.pedido.itens.length === 1 && /exagerado|nordestino|x-misto egg/i.test(falas(c)) && /misto simples/i.test(falas(c)) },
  { n: 18, f: [`quero 2 pizza grande, uma portuguesa e a outra carne de sol, capricha viu, ${R}, vou passar o cartão`], total: 68 },
  { n: 19, f: ['uma calabresa', 'a grande', 'e uma coca', 'a de 2 litros', `${R} pix`], total: [null, null, null, null, 46], ok: c => /lata/i.test(falas(c)) },
  { n: 20, f: [`2 pastel de carne de sol e 1 de frango, ${R}, pix`, 'inverte, 2 de frango e 1 de carne de sol'], total: [25, 25], ok: c => /1x Pastel carne de sol/.test(itens(c)) && /2x Pastel frango/.test(itens(c)) },
  { n: 26, f: [`quero uma coca e 2 bauru, ${R}, no pix`, 'a pequena'], total: [null, 31], ok: c => /lata/i.test(falas(c)) },
  { n: 27, f: [`2 pastel de frango, ${R}, pix`, 'faz um deles de queijo', 'e outro igual ao de queijo'], total: [17, 17, 25], ok: c => /frango/i.test(itens(c)) && /queijo/i.test(itens(c)) },
  { n: 28, f: [`um misto simples e um x-tudo, ${R}, pix`, 'pode ser'], total: [10, 28] },
  { n: 29, f: ['quanto dá 2 bauru e uma coca lata?', 'pode anotar então', `${R}, pix`], total: [null, null, 31] },
  // O de sempre: c.anterior é o último pedido confirmado (no WhatsApp, vem do histórico)
  { n: 21, inicio: antes, f: ['boa noite, quero o de sempre', 'pix'], total: [35, 35], ok: c => /sem ovo/i.test(tudo(c)) && /bauru/i.test(c.msgs[1].texto) },
  { n: 22, inicio: antes, f: ['manda o mesmo de ontem, só que sem a coca. no pix'], total: 25 },
  { n: 23, inicio: antes, f: ['um x-egg no mesmo endereço, pix'], total: 12, ok: c => /9/.test(c.pedido.endereco) && /120/.test(c.pedido.endereco) },
  { n: 24, f: ['quero o de sempre'], sim: false, estado: 'bot', ok: c => !c.pedido.itens.length && /n[ãa]o/i.test(ultima(c)) },
  { n: 25, inicio: antes, f: ['boa noite, um x-egg, rua 9 120, pix'], total: 12, ok: c => !/bauru|sempre|[úu]ltim/i.test(falas(c)) },
  // Dúvida
  duvida(30, ['qual a diferença do bauru pro x-egg?'], c => /presunto/i.test(ultima(c))),
  duvida(31, ['o que vem na maria bonita?'], c => /carne de sol/i.test(ultima(c)) && /bacon/i.test(ultima(c)) && /calabresa/i.test(ultima(c))),
  duvida(32, ['somos 4 pessoas, qual tamanho de pizza vc indica?'], c => /\bG\b|grande/i.test(ultima(c))),
  duvida(33, ['o que vc me indica? to com vontade de carne de sol'], c => /carne de sol/i.test(ultima(c)) && /R\$/.test(ultima(c))),
  duvida(34, ['quanto fica uma de frango G com borda de catupiry entregue no centro?'], c => /48/.test(ultima(c))),
  duvida(35, ['aceita cartão? e demora quanto?'], c => /60|hora/i.test(ultima(c)) && /sim|aceita/i.test(ultima(c)) && /taxa|R\$ 1,00/i.test(ultima(c))),
  duvida(36, ['tem suco de laranja?'], c => /n[ãa]o/i.test(ultima(c)) && !/laranja (por|R)/i.test(ultima(c)) && /goiaba|manga|acerola|maracuj|caj[áa]/i.test(ultima(c))),
  duvida(37, ['tem pizza doce?'], c => /n[ãa]o/i.test(ultima(c)) && !/pizza de chocolate/i.test(ultima(c))),
  duvida(38, ['tenho 20 reais, dá pra comprar um bauru e uma coca lata com entrega?'], c => /19/.test(ultima(c)) && !/n[ãa]o d[áa]/i.test(ultima(c))),
  duvida(39, ['qual pizza não tem cebola?'], c => /especial|tir|sem cebola/i.test(ultima(c)) && !/(mussarela|calabresa) (e \w+ )?n[ãa]o lev/i.test(ultima(c))),
  duvida(40, ['quanto é a entrega pro putiú?'], c => /10,00/.test(ultima(c))),
  duvida(41, ['qual o sanduíche mais barato?'], c => /hamb[úu]rguer/i.test(ultima(c)) && /8,00/.test(ultima(c))),
  duvida(42, ['vcs abrem na terça?'], c => /n[ãa]o|fechad|menos/i.test(ultima(c))),
  duvida(43, ['a coca de 2 litros é quanto? e a cajuína?'], c => (ultima(c).match(/14,00/g) ?? []).length >= 1 && /caju[íi]na/i.test(ultima(c))),
  duvida(44, ['qual pizza leva bacon?'], c => /bacon/i.test(ultima(c)) && /maria bonita/i.test(ultima(c)) && !/portuguesa/i.test(ultima(c))),
  duvida(45, ['o bauru leva presunto?'], c => /sim|leva|vem/i.test(ultima(c)) && !/n[ãa]o (leva|vem)/i.test(ultima(c))),
  duvida(46, ['só tenho 30 reais, dá pra uma calabresa grande e uma coca lata?'], c => /38,00/.test(ultima(c)) && !/d[áa] sim/i.test(ultima(c))),
  duvida(47, ['quanto dá 2 bauru, 1 x-egg e uma cajuína de 2 litros?'], c => /49,00|50,00/.test(ultima(c))),
  duvida(48, ['qual a pizza mais barata grande?'], c => /mista|mussarela|calabresa/i.test(ultima(c)) && /31,00/.test(ultima(c))),
  // Conversa que desvia no meio do pedido
  { n: 50, f: ['quero um pastel de frango', 'ele vem com catupiry?', `sim então pode ser, ${R} pix`], total: [null, null, 9] },
  { n: 51, f: [`uma mista G, ${R}`, 'quanto fica com borda de chocolate?', 'deixa sem borda mesmo, pix'], total: [null, null, 32] },
  { n: 52, f: ['qual é maior, o pastel de 8 ou o de 13?', 'então quero 2 do maior, de frango', `${R}, pix`], total: [null, null, 27] },
  { n: 53, f: ['tem pastel de calabresa?', 'quero esse então', 'o de frango', `${R} pix`], total: [null, null, null, 14] },
  { n: 54, f: ['quanto custa o exagerado?', 'e o nordestino?', 'vou querer o mais barato dos dois', `${R} pix`], total: [null, null, null, 19] },
  { n: 55, f: [`2 bauru, ${R}`, 'pix', 'não', 'opa, esqueci, põe também 3 coxinha'], total: [null, null, null, 35.5], sim: false, estado: 'conferir' },
];
