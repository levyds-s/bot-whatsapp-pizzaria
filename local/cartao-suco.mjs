// Aviso da taxa do cartão e faixa de preço dos sucos.
// node local/roteiro.mjs --curto --mudancas --resumo-no-fim --testes local/cartao-suco.mjs --url ...
const bot = c => c.msgs.filter(m => m.de === 'bot' && m.tipo !== 'cardapio').map(m => m.texto), tudo = c => bot(c).join('\n');
const avisos = c => tudo(c).split(/(?<=[.!?])\s+|\n+/).filter(f => /taxa|maquin/i.test(f) && !/entrega/i.test(f)).length;
const duvida = (n, f, ok) => ({ n, f, sim: false, estado: 'bot', ok });
const umAviso = c => avisos(c) === 1 && /R\$ 1,00/.test(tudo(c)), suco = c => !/sucos?[^\n.]*R\$ 7/i.test(tudo(c).replace(/vitamina[^\n.]*/gi, '')) && !/sucos?[^\n]*R\$ 5,00 \([^)]*(?:maracuj|caj[áa]\b)/i.test(tudo(c));
export default [
  duvida(1, ['aceita cartão?'], umAviso),
  duvida(2, ['boa noite, vcs passam cartão?'], umAviso),
  duvida(3, ['aceita débito?'], c => umAviso(c) && !/d[ée]bito[^.!?\n]*(?:direto|sem taxa|n[ãa]o tem)/i.test(tudo(c))),
  duvida(4, ['2 bauru, rua 9 120', 'aceita cartão?'], umAviso),
  duvida(5, ['aceita cartão?', 'e crédito, aceita?'], c => avisos(c) >= 1 && avisos(c) <= 2),
  { n: 6, f: ['2 bauru, rua 9 120', 'pode ser no cartão?'], total: 26, ok: umAviso },
  duvida(7, ['aceita pix?'], c => !avisos(c)),
  duvida(8, ['tem taxa no cartão?'], c => avisos(c) >= 1 && /R\$ 1,00/.test(tudo(c))),
  duvida(9, ['tem suco? quanto é?'], suco),
  duvida(10, ['o que tem pra beber sem ser refri?'], suco),
  duvida(11, ['tem suco e vitamina? quais os preços?'], suco),
  duvida(12, ['qual o suco mais barato?'], c => suco(c) && /5,00/.test(tudo(c))),
];
