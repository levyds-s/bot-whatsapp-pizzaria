// Roda o mesmo bot do Cloudflare num computador, para o teste com túnel.
// Uso: node local/servidor.mjs   (lê os segredos de local/.env)
// Porta 8788. Nunca aponte o túnel para a 8787 (servidor da comanda).
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import worker, { Fila } from '../src/worker.js';
import { armazem } from './armazem.mjs';

const aqui = path.dirname(fileURLToPath(import.meta.url));
const env = {};
const arq = path.join(aqui, '.env');
if (fs.existsSync(arq)) {
  for (const linha of fs.readFileSync(arq, 'utf8').split(/\r?\n/)) {
    const m = linha.match(/^\s*([A-Z_]+)\s*=\s*(.*?)\s*$/);
    if (m) env[m[1]] = m[2];
  }
}
for (const k of ['VERIFY_TOKEN', 'APP_SECRET', 'WA_TOKEN', 'COMANDA_KEY']) if (!env[k]) console.log(`Falta ${k} em local/.env`);

// A fila fica na memória: fechar esta janela apaga o que não foi entregue.
const fila = new Fila({ storage: armazem() });
env.FILA = { idFromName: n => n, get: () => fila };

const PORTA = 8788;
http.createServer(async (req, res) => {
  const partes = [];
  for await (const p of req) partes.push(p);
  const corpo = Buffer.concat(partes);
  const pedido = new Request(`http://127.0.0.1:${PORTA}${req.url}`, {
    method: req.method,
    headers: req.headers,
    body: ['GET', 'HEAD'].includes(req.method) ? undefined : corpo,
  });
  const pendentes = [];
  const resp = await worker.fetch(pedido, env, { waitUntil: p => pendentes.push(p) });
  res.writeHead(resp.status, Object.fromEntries(resp.headers));
  res.end(Buffer.from(await resp.arrayBuffer()));
  await Promise.allSettled(pendentes);
}).listen(PORTA, '127.0.0.1', () => console.log(`Bot local no ar em http://127.0.0.1:${PORTA}`));
