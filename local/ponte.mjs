// Liga a IA deste computador ao bot do WhatsApp. Deixe aberto enquanto o bot atende.
// node local/ponte.mjs [--url http://127.0.0.1:8081] [--modelo nome] [--exemplos exemplos.txt] [--bot https://...]
// A chave fica em chave-ia.txt, criada na primeira vez. Copie para o segredo IA_KEY no Cloudflare.
import fs from 'node:fs';
import crypto from 'node:crypto';
import { chamarModelo } from './ia.mjs';

const arg = (n, padrao) => { const i = process.argv.indexOf('--' + n); return i > 0 ? process.argv[i + 1] : padrao; };
const url = arg('url', 'http://127.0.0.1:8081'), bot = arg('bot', 'https://bot-whatsapp-pizzaria.levyholandads-010.workers.dev');
const exemplos = arg('exemplos') ? fs.readFileSync(arg('exemplos'), 'utf8').trim() : '';
const arquivo = arg('chave', 'chave-ia.txt');
if (!fs.existsSync(arquivo)) fs.writeFileSync(arquivo, crypto.randomBytes(32).toString('hex'));
const chave = fs.readFileSync(arquivo, 'utf8').trim();
// Endereço do conector que a página de ensaio do Claude usa. É secreto como a chave.
fs.writeFileSync('link-do-conector.txt', `${bot}/mcp/${crypto.createHash('sha256').update('conector:' + chave).digest('hex')}`);
const hora = () => new Date().toLocaleTimeString('pt-BR');

let vez = Promise.resolve(), espera = 1000; // uma pergunta por vez na placa de vídeo
function ligar() {
  const ws = new WebSocket(bot.replace(/^http/, 'ws') + '/ia', { headers: { authorization: 'Bearer ' + chave } });
  let pulso, vivo = true;
  ws.onopen = () => {
    espera = 1000; console.log(hora(), 'Ligado ao bot do WhatsApp.');
    pulso = setInterval(() => { if (!vivo) return ws.close(); vivo = false; ws.send('ping'); }, 30_000);
  };
  ws.onmessage = ({ data }) => {
    vivo = true;
    if (data === 'pong') return;
    const p = JSON.parse(data);
    vez = vez.then(async () => {
      if (ws.readyState !== 1) return; // o bot já desistiu desta
      const t0 = Date.now();
      let r;
      try { r = { texto: await chamarModelo(p, { url, modelo: arg('modelo', ''), exemplos, signal: AbortSignal.timeout(80_000) }) }; }
      catch (e) { r = { erro: e.message }; }
      console.log(hora(), r.erro ? 'Falhou: ' + r.erro : `Respondeu em ${((Date.now() - t0) / 1000).toFixed(1)} s`); // nada da conversa aparece aqui
      if (ws.readyState === 1) ws.send(JSON.stringify({ id: p.id, ...r }));
    });
  };
  ws.onerror = () => {};
  ws.onclose = e => {
    clearInterval(pulso);
    if (e.code === 4000) { console.log(hora(), 'Outro computador assumiu a IA do bot. Fechando.'); process.exit(0); }
    console.log(hora(), `Sem ligação com o bot. Tento de novo em ${espera / 1000} s. (Se nunca ligou, confira o segredo IA_KEY.)`);
    setTimeout(ligar, espera); espera = Math.min(espera * 2, 60_000);
  };
}
ligar();
