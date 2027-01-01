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

/** O dia de hoje em Fortaleza (AAAA-MM-DD). Vira à meia-noite. */
export const dataDeHoje = (agora = new Date()) => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Fortaleza', year: 'numeric', month: '2-digit', day: '2-digit' }).format(agora);

/** Hoje a pizzaria não abre? O botão do app Conversas ({ dia, fechado }) vale mais que FECHADO_EM, e só no dia em que foi tocado. */
export function naoAbre(env, botao, agora) {
  const data = dataDeHoje(agora);
  return botao?.dia === data ? botao.fechado : String(env.FECHADO_EM ?? '').split(',').some(d => d.trim() === data);
}
