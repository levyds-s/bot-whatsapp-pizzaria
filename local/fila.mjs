/** Fila com até n trabalhos ao mesmo tempo. Devolve uma função que recebe o trabalho, espera a vez e entrega o número da vaga.
 *  descanso(vaga): roda na vaga que acabou um trabalho, só se ninguém estiver esperando. */
export function criarFila(n = 1, descanso) {
  const livres = [...Array(n).keys()], espera = [];
  return async f => {
    const vaga = livres.length ? livres.shift() : await new Promise(ok => espera.push(ok));
    const soltar = () => { if (espera.length) espera.shift()(vaga); else livres.push(vaga); };
    try { return await f(vaga); } finally {
      if (descanso && !espera.length) descanso(vaga).catch(() => {}).finally(soltar); else soltar();
    }
  };
}
