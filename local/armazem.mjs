// Imita, na memória, o armazenamento do Cloudflare usado por src/fila.js.
export function armazem() {
  const dados = new Map();
  return {
    get: async k => structuredClone(dados.get(k)),
    put: async (k, v) => void dados.set(k, structuredClone(v)),
    delete: async k => [k].flat().forEach(x => dados.delete(x)),
    list: async ({ prefix = '', end, limit = Infinity } = {}) => new Map(
      [...dados].filter(([k]) => k.startsWith(prefix) && (!end || k < end))
        .sort(([a], [b]) => (a < b ? -1 : 1)).slice(0, limit)
        .map(([k, v]) => [k, structuredClone(v)]),
    ),
  };
}
