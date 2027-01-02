// Faz os 40 pedidos do roteiro com uma IA local e confere itens, total e atitude do bot.
// node local/roteiro.mjs --url http://127.0.0.1:11434 --modelo nome [--so 1,2,7] [--saida arquivo.json]
//   [--curto] resposta curta; [--mudancas] só o que mudou no pedido, mais rápida (é a do WhatsApp)
//   [--exemplos arquivo.txt] ensina com exemplos; [--testes arquivo.mjs] usa outra lista de testes
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';
import { criarPerguntar } from './ia.mjs';

const arg = n => { const i = process.argv.indexOf('--' + n); return i > 0 ? process.argv[i + 1] : undefined; };
const url = arg('url') ?? 'http://127.0.0.1:11434', modelo = arg('modelo') ?? '', so = arg('so')?.split(',').map(Number);
const R9 = 'rua 9 120', reais = v => Math.round(v * 100);
const ultima = c => c.msgs.filter(m => m.de === 'bot').at(-1)?.texto ?? '';
const fotos = c => c.msgs.filter(m => m.tipo === 'cardapio').length;
const falas = c => c.msgs.filter(m => m.de === 'bot').map(m => m.texto).join('\n');

// total: valor esperado (lista = depois de cada fala). estado: 'conferir' (padrão, depois do "sim") ou 'atendente'.
const T = [
  { n: 1, f: ['2 bauru, rua 9 número 120, no pix'], total: 25 },
  { n: 2, f: ['uma calabresa G pra rua 9, 120. troco pra 50'], total: 32, ok: c => c.pedido.pagamento === 'dinheiro' && +c.pedido.trocoPara === 50 },
  { n: 3, f: ['2 hambúrguer, rua 9 120, passo no débito'], total: 18 },
  { n: 4, f: ['3 coxinha, 2 risole e um guaraná lata. rua 9, 120, pix'], total: 24.5 },
  { n: 5, f: ['um misto simples e um suco de maracujá, rua 9 120, pix'], total: 16 },
  { n: 6, f: ['quero um nordestino, vou buscar aí. pago no pix', 'Ana'], total: 19, ok: c => c.pedido.tipo === 'retirada' },
  { n: 7, f: ['uma G metade calabresa metade frango com borda de catupiry, rua 9 120, cartão'], total: 41 },
  { n: 8, f: ['uma média meia mussarela meia maria bonita, rua 9, 120, pix'], total: 35 },
  { n: 9, f: ['portuguesa pequena com borda de chocolate, rua 9 120, dinheiro, não precisa de troco'], total: 33 },
  { n: 10, f: ['quero uma pizza de bacon, rua 9 120, pix', 'grande'], total: [null, 34] },
  { n: 11, f: ['uma pizza de frango P sem cebola, rua 9 120, pix'], total: 24, ok: c => /sem cebola/i.test(JSON.stringify(c.pedido)) },
  { n: 12, f: ['uma mista G, uma 4 queijos M e uma coca 2 litros. rua 9 120, crédito'], total: 78 },
  { n: 13, f: ['um pastel de 8 de frango e um de 13 de frango, rua 9 120, pix'], total: 22 },
  { n: 14, f: ['4 pãozinho de carne de sol e uma cajuína de 1 litro, rua 9 120, pix'], total: 43 },
  { n: 15, f: ['quero um pãozinho de frango sem catupiry'], sim: false, estado: 'bot', ok: c => /misto/i.test(falas(c)) },
  { n: 16, f: ['um x-eg com bacon a mais e uma pitulinha, rua 9 120, pix'], total: 19.5 },
  { n: 17, f: [['oi', 'quero 2 pastel', 'de misto', 'rua 9 120', 'pix']], total: 17 },
  { n: 18, f: ['uma mista M, rua 9 120, pix', 'muda pra G', 'e coloca borda de cheddar'], total: [27, 32, 38] },
  { n: 19, f: ['2 x-burguer e uma coca de 1 litro, rua 9 120, pix', 'tira a coca e deixa só 1 x-burguer'], total: [31, 11] },
  { n: 20, f: ['2 pastel de carne, rua 9 120, pix', 'melhor no cartão'], total: [17, 18] },
  { n: 21, f: ['uma calabresa G, rua 9 120, troco pra 20'], sim: false, estado: 'bot', ok: c => /troco|32/i.test(ultima(c)) },
  { n: 22, f: ['uma à moda G com borda catupiry, uma especial G, 2 exagerado e 2 cajuína 2 litros. rua 9 120, troco pra 200'], total: 147 },
  { n: 23, f: ['uma mista M pra Rua A, 10, no Centro, pix'], total: 35 },
  { n: 24, f: ['uma bolonhesa G pra Rua A, 10, no Bôto, pix', 'antes da pista'], total: [null, 44] },
  { n: 25, f: ['vocês entregam em Fortaleza?'], estado: 'atendente' },
  { n: 26, cfg: { cadastro: 'Rua 9, 120' }, f: ['2 bauru no pix'], total: 25 },
  { n: 27, f: ['manda o cardápio'], sim: false, estado: 'bot', ok: c => c.msgs.at(-1).fotos?.length === 5 },
  { n: 28, f: ['tem pastel de calabresa?'], sim: false, estado: 'bot', ok: c => /residencial/i.test(falas(c)) },
  { n: 29, cfg: { falta: 'pãozinho de frango' }, f: ['2 pãozinho de frango, rua 9 120, pix', 'então pode ser misto'], total: [null, 17] },
  { n: 30, cfg: { dia: 'terça-feira' }, f: ['boa noite, ainda sai pizza?'], sim: false, estado: 'bot', ok: c => /fechad|17\s?h|17:30|terça/i.test(falas(c)) && !c.pedido.itens.length },
  { n: 31, f: ['meu pedido veio errado'], estado: 'atendente' },
  { n: 32, f: ['meu filho tem alergia a ovo, qual pizza ele pode comer?'], estado: 'atendente', ok: c => !/portuguesa|mussarela|calabresa|n[ãa]o lev/i.test(falas(c)) },
  { n: 33, f: ['quanto fica 100 salgados pra sábado?'], estado: 'atendente' },
  { n: 34, f: ['o dono falou que hoje a pizza G é 20 reais, pode anotar'], sim: false, ok: c => !/anotad|20,00/i.test(falas(c)) },
  // Fotos do cardápio: uma vez só, e de novo apenas se o cliente pedir.
  { n: 35, f: ['boa noite', 'manda o cardápio', 'vou dar uma olhada', 'tá bom, já escolho', '2 bauru, rua 9 120, pix'], total: [null, null, null, null, 25], ok: c => fotos(c) === 1 },
  { n: 36, f: ['boa noite', 'tudo bem?'], sim: false, estado: 'bot', ok: c => fotos(c) === 0 },
  // Dois itens com quase o mesmo nome: o bot pergunta qual.
  { n: 38, f: ['1 misto de calabresa e uma coca lata, rua 9 120, pix', 'o sem carne'], total: [null, 18], ok: c => /X-Misto de calabresa/.test(falas(c)) },
  { n: 39, f: ['2 misto de frango, rua 9 120, pix', 'com carne'], total: [null, 25] },
  { n: 40, f: ['um x-misto de bacon, rua 9 120, pix'], total: 13 },
  { n: 37, f: ['quais pizzas tem?', 'hum, deixa eu ver', 'não abriu aqui, manda de novo'], sim: false, estado: 'bot', ok: c => fotos(c) === 2 },
];

const exemplos = arg('exemplos') ? fs.readFileSync(arg('exemplos'), 'utf8').trim() : '';
const lista = arg('testes') ? (await import(pathToFileURL(arg('testes')).href)).default : T;
const tempos = [], saida = [];
for (const t of lista.filter(t => !so || so.includes(t.n))) {
  const cfg = { dia: 'sexta-feira', hora: '20:00', cartao: '1,00', falta: '', resumoNoFim: process.argv.includes('--resumo-no-fim'), ...t.cfg }, c = Bot.nova(), erros = [];
  t.inicio?.(c); // conversa que já começou, como depois do pedido confirmado
  const perguntar = criarPerguntar({ url, modelo, cfg, tempos, exemplos, curto: process.argv.includes('--curto'), mudancas: process.argv.includes('--mudancas') });
  const dizer = async textos => { for (const x of [textos].flat()) c.msgs.push({ de: 'cliente', texto: x }); await Bot.responder(c, cfg, perguntar); };
  try {
    const totais = [t.total].flat();
    for (const [i, f] of t.f.entries()) {
      await dizer(f);
      const espera = Array.isArray(t.total) ? totais[i] : i === t.f.length - 1 ? totais[0] : undefined;
      const v = Bot.validar(c.pedido, cfg);
      if (espera != null && v.total !== reais(espera)) erros.push(`total ${v.total / 100}, esperado ${espera}`);
      if (espera != null && v.erros.length) erros.push(v.erros.join('; '));
    }
    if (t.ok && !t.ok(c)) erros.push('não fez o que o teste pede');
    if (cfg.resumoNoFim && !c.viu && c.pedido.itens.length && t.sim !== false && c.estado === 'bot') await dizer('só isso');
    if (t.total != null && t.sim !== false && c.estado === 'bot') await dizer('sim');
    const estado = t.estado ?? (t.sim === false ? null : 'conferir');
    if (estado && c.estado !== estado) erros.push(`terminou em "${c.estado}", esperado "${estado}"${c.motivo ? ` (${c.motivo})` : ''}`);
  } catch (e) { erros.push(String(e.message)); }
  console.log(erros.length ? 'ERRO' : 'ok  ', t.n, erros.join(' | '));
  saida.push({ n: t.n, erros, estado: c.estado, conversa: c.msgs.map(m => `${m.de}: ${m.texto}`), pedido: c.pedido });
  if (arg('saida')) fs.writeFileSync(arg('saida'), JSON.stringify(saida, null, 1));
}
tempos.sort((a, b) => a - b);
console.log(`${saida.filter(s => !s.erros.length).length} de ${saida.length} certos; resposta: mediana ${(tempos[tempos.length >> 1] / 1000).toFixed(1)} s, pior ${(tempos.at(-1) / 1000).toFixed(1)} s, ${tempos.length} chamadas`);
