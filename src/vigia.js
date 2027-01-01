// Avisa o celular quando o computador da loja, a IA ou a comanda param com a pizzaria aberta. Regras puras: quem chama é a Fila.
const MINUTO = 60_000;
const DE = '17:45', ATE = '22:00';              // começa antes de abrir, a tempo de ligar o computador
const CONFIRMA = 1.5 * MINUTO;                  // uma queda rápida não toca
const LEMBRETES = [0, 5, 15, 30, 60].map(m => m * MINUTO); // desde o primeiro aviso
export const PULSO = 75_000;                    // a ponte chama a cada 30 s
const FALHAS = 2;                               // respostas seguidas com erro

/** Em que dia e hora a pizzaria precisa do computador? Terça não abre. O dia sem abrir é conferido por quem chama. */
export function emServico(agora) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: 'America/Fortaleza', weekday: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(agora).map(x => [x.type, x.value]));
  const hora = `${p.hour}:${p.minute}`;
  return p.weekday !== 'Tue' && hora >= DE && hora < ATE;
}
export const dataEm = agora => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Fortaleza', year: 'numeric', month: '2-digit', day: '2-digit' }).format(agora);

/** O que está parado, ou ''. ia: o que Ia.saude() devolve; null em qualquer um: essa parte não é usada. */
export function problema({ comanda, ia }) {
  const semIa = ia && !ia.ligada;
  if (comanda === false && (semIa || !ia)) return 'pc';
  if (comanda === false) return 'comanda';
  if (semIa) return comanda ? 'ponte' : 'pc';
  return ia && (ia.parada || ia.falhas >= FALHAS) ? 'ia' : '';
}

const DIZ = {
  pc: ['O computador da loja parou', 'Está desligado ou sem internet. O bot não atende e os pedidos não chegam à cozinha.'],
  ponte: ['A IA do bot está desligada', 'O computador está ligado, mas a janela "Ligar IA do bot" fechou. O bot não atende.'],
  ia: ['A IA do bot parou de responder', 'Feche e abra "Ligar IA do bot" no computador. O bot não atende.'],
  comanda: ['O app da comanda parou', 'A IA responde, mas os pedidos não chegam à cozinha. Abra o servidor da comanda no computador.'],
};
const aviso = (titulo, texto) => ({ titulo, texto, tag: 'loja', conversa: '' });

/**
 * Um passo do relógio. "e": a anotação do passo anterior, ou null. Devolve { aviso, feito, senao }:
 * guarde "feito" se o aviso saiu, ou se não havia aviso; guarde "senao" se ele não chegou a nenhum aparelho.
 */
export function vigiar(e, tipo, agora) {
  const quieto = x => ({ aviso: null, feito: x, senao: x });
  if (!tipo) {
    if (!e?.n) return quieto(null);
    if (!e.bom) return quieto({ ...e, bom: agora });
    return { aviso: aviso('O bot voltou a atender', `Ficou parado uns ${Math.max(1, Math.round((e.bom - e.desde) / MINUTO))} minutos. Veja no Conversas se alguém ficou sem resposta.`), feito: null, senao: null };
  }
  const { bom, ...antes } = e ?? { desde: agora, n: 0 };
  const x = antes.tipo === tipo ? antes : { ...antes, tipo, mudou: agora };
  if (agora - x.mudou < CONFIRMA) return quieto(x);
  const outro = x.n && x.dito !== tipo; // o problema agora é outro
  if (!outro && x.n && (x.n >= LEMBRETES.length || agora < x.primeiro + LEMBRETES[x.n])) return quieto(x);
  const [titulo, texto] = DIZ[tipo], minutos = Math.round((agora - x.desde) / MINUTO), primeiro = outro ? agora : x.primeiro ?? agora;
  const n = LEMBRETES.findLastIndex(t => primeiro + t <= agora) + 1;
  return { aviso: aviso(titulo, x.n && !outro ? `Parado há ${minutos} minutos. ${texto}` : texto), feito: { ...x, primeiro, n, dito: tipo }, senao: x };
}
