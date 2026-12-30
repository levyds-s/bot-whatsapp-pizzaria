// Página de ensaio respondida pela IA deste computador: http://127.0.0.1:8082
// node local/pagina.mjs [--url http://127.0.0.1:8081] [--porta 8082] [--paralelo 2] [--rede]   (--rede: abre também para a rede de casa)
import fs from 'node:fs';
import http from 'node:http';
import { chamarModelo } from './ia.mjs';
import { criarFila } from './fila.mjs';
import { montarPergunta, lerResposta } from '../src/instrucoes.js';

const arg = (n, padrao) => { const i = process.argv.indexOf('--' + n); return i > 0 ? process.argv[i + 1] : padrao; };
const url = arg('url', 'http://127.0.0.1:8081'), porta = Number(arg('porta', 8082)), rede = process.argv.includes('--rede');
const FOTOS = 'https://bot-whatsapp-pizzaria.levyholandads-010.workers.dev'; // as mesmas fotos que vão no WhatsApp
const aqui = new URL('.', import.meta.url);
const ARQUIVOS = { '/': ['pagina.html', 'text/html'], '/varios': ['varios.html', 'text/html'], '/bot/cardapio.js': ['../src/bot/cardapio.js', 'text/javascript'], '/bot/bot.js': ['../src/bot/bot.js', 'text/javascript'] };
// Só este computador ou, com --rede, os endereços de casa: outro site não consegue usar a IA pelo navegador.
const HOSTS = rede ? /^(localhost|127\.0\.0\.1|192\.168\.\d+\.\d+|10\.\d+\.\d+\.\d+|172\.(1[6-9]|2\d|3[01])\.\d+\.\d+)(:\d+)?$/ : /^(localhost|127\.0\.0\.1)(:\d+)?$/;

const fila = criarFila(Number(arg('paralelo', 2))); // o mesmo número de vagas do servidor da IA (-np)
http.createServer(async (req, res) => {
  const json = (status, d) => { res.writeHead(status, { 'content-type': 'application/json' }); res.end(JSON.stringify(d)); };
  if (!HOSTS.test(req.headers.host ?? '')) return json(403, { erro: 'endereço recusado' });
  const { pathname } = new URL(req.url, 'http://x'), arquivo = ARQUIVOS[pathname];
  if (req.method === 'GET' && arquivo) {
    res.writeHead(200, { 'content-type': arquivo[1] + '; charset=utf-8', 'cache-control': 'no-store' });
    return res.end(fs.readFileSync(new URL(arquivo[0], aqui)));
  }
  if (req.method === 'GET' && /^\/cardapio\/cardapio-\d\.jpg$/.test(pathname)) { res.writeHead(302, { location: FOTOS + pathname }); return res.end(); }
  if (req.method !== 'POST' || pathname !== '/perguntar' || req.headers['content-type'] !== 'application/json') return json(404, { erro: 'não existe' });
  let corpo = '';
  for await (const p of req) if ((corpo += p).length > 1e6) return json(413, { erro: 'grande demais' });
  const desistiu = new AbortController();
  res.on('close', () => desistiu.abort());
  fila(async () => {
    if (desistiu.signal.aborted) return;
    try {
      const { cfg, turnos } = JSON.parse(corpo);
      json(200, lerResposta(await chamarModelo(montarPergunta(cfg, turnos, { curto: true }), { url, signal: AbortSignal.any([desistiu.signal, AbortSignal.timeout(90_000)]) })));
    } catch (e) {
      if (desistiu.signal.aborted) return;
      console.error(new Date().toLocaleTimeString('pt-BR'), 'Falhou:', e.message);
      json(502, { erro: e.cause?.code === 'ECONNREFUSED' || /\b503\b/.test(e.message) ? 'desligada' : 'falhou' });
    }
  });
}).listen(porta, rede ? '0.0.0.0' : '127.0.0.1', () => console.log(`Página de teste: http://127.0.0.1:${porta}`));
