/** Fila com até n trabalhos ao mesmo tempo. Devolve uma função que recebe o trabalho e espera a vez. */
export function criarFila(n = 1) {
  let livres = n; const espera = [];
  return async f => {
    if (livres > 0) livres--; else await new Promise(ok => espera.push(ok));
    try { return await f(); } finally { if (espera.length) espera.shift()(); else livres++; }
  };
}
