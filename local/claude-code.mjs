// Põe o Claude Code deste computador no lugar da IA local, só para teste pessoal (nunca para atender clientes).
// node local/claude-code.mjs --claude CAMINHO_DO_CLAUDE [--modelo sonnet] [--porta 8083]
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { spawn } from 'node:child_process';
const arg = (n, p) => { const i = process.argv.indexOf('--' + n); return i > 0 ? process.argv[i + 1] : p; };
const claude = arg('claude', 'claude'), modelo = arg('modelo', 'sonnet'), porta = Number(arg('porta', 8083));
const pasta = fs.mkdtempSync(path.join(os.tmpdir(), 'ensaio-claude-')); // pasta vazia: o Claude não vê nenhum arquivo seu
const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^CLAUDE(CODE$|_CODE_(ENTRYPOINT|SESSION))/.test(k)));
let n = 0;

function perguntar(mensagens, signal) {
  const [sistema, ...falas] = mensagens, regras = path.join(pasta, `regras-${++n}.txt`);
  fs.writeFileSync(regras, sistema.content + '\n\nSua saída é lida por um programa: responda só com o JSON, sem crase nem comentário.');
  const conversa = falas.map(m => `<${m.role === 'user' ? 'cliente' : 'bot'}>\n${m.content}\n</${m.role === 'user' ? 'cliente' : 'bot'}>`).join('\n') + '\n\nResponda à última mensagem do cliente com o JSON.';
  return new Promise((ok, erro) => {
    const p = spawn(claude, ['-p', '--model', modelo, '--effort', 'low', '--tools', '', '--system-prompt-file', regras, '--no-session-persistence', '--strict-mcp-config', '--setting-sources', '', '--output-format', 'json'], { cwd: pasta, env, signal, windowsHide: true });
    let s = '', e = '';
    p.stdout.on('data', d => s += d); p.stderr.on('data', d => e += d);
    p.on('error', erro);
    p.on('close', () => {
      fs.rmSync(regras, { force: true });
      let d; try { d = JSON.parse(s); } catch { return erro(new Error('Claude Code: ' + (e || s).slice(0, 300))); }
      if (d.is_error) return erro(new Error('Claude Code: ' + String(d.result).slice(0, 300)));
      ok(d.result.slice(d.result.indexOf('{'), d.result.lastIndexOf('}') + 1));
    });
    p.stdin.end(conversa);
  });
}

http.createServer(async (req, res) => {
  const json = (status, d) => { res.writeHead(status, { 'content-type': 'application/json' }); res.end(JSON.stringify(d)); };
  if (!/^(localhost|127\.0\.0\.1)(:\d+)?$/.test(req.headers.host ?? '') || req.method !== 'POST' || req.headers['content-type'] !== 'application/json') return json(404, {});
  let corpo = ''; for await (const p of req) corpo += p;
  const parou = new AbortController(); res.on('close', () => { if (!res.writableEnded) parou.abort(); });
  try { json(200, { choices: [{ message: { content: await perguntar(JSON.parse(corpo).messages, parou.signal) } }] }); }
  catch (e) { console.error(e.message); if (!res.destroyed) json(500, { erro: e.message }); }
}).listen(porta, '127.0.0.1', () => console.log(`Claude Code (${modelo}) em http://127.0.0.1:${porta}`));
