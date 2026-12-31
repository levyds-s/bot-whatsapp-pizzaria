// Confere o cardápio que vem do app da comanda (GET /bot/cardapio) antes de o bot usar.
const valor = c => Number.isInteger(c) && c >= 0;
const nome = t => typeof t === 'string' && t.trim() !== '';

/** Devolve { itens, bairros, taxaCartao, divide (a comanda aceita duas formas de pagamento) } ou null se não der para vender com ele. */
export function lerCardapio(d) {
  const itens = (Array.isArray(d?.itens) ? d.itens : []).flatMap(i => {
    const precos = Object.entries(i?.precos ?? {}).filter(([, c]) => valor(c) && c > 0);
    return nome(i?.nome) && nome(i.categoria) && precos.length
      ? [{ nome: i.nome.trim(), categoria: i.categoria, desc: String(i.desc ?? ''), precos: Object.fromEntries(precos) }] : [];
  });
  const bairros = (Array.isArray(d?.bairros) ? d.bairros : []).filter(b => nome(b?.nome) && valor(b.taxa)).map(b => ({ nome: b.nome.trim(), taxa: b.taxa }));
  if (!itens.length || !bairros.length) return null;
  return { itens, bairros, taxaCartao: valor(d.taxaCartao) ? d.taxaCartao : 100, ...(d.divide === true && { divide: true }) };
}
