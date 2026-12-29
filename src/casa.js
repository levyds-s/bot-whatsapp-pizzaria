// Configurações da casa que o atendente preenche na aba "Responder" do app da comanda.
const texto = (v, max) => String(v ?? '').trim().slice(0, max);

/** Confere o que veio do app. null se não veio nada. */
export function lerCasa(d) {
  if (!d || typeof d !== 'object') return null;
  const hora = texto(d.hora, 5);
  return {
    falta: texto(d.falta, 500), pix: texto(d.pix, 200), horario: texto(d.horario, 300), tempo: texto(d.tempo, 200), extra: texto(d.extra, 2000),
    taxaCartao: Number.isInteger(d.taxaCartao) && d.taxaCartao >= 0 ? d.taxaCartao : null,
    dia: texto(d.dia, 20), hora: /^\d{2}:\d{2}$/.test(hora) ? hora : '',
  };
}
