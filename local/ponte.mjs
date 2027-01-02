// Liga a IA deste computador ao bot do WhatsApp. Deixe aberto enquanto o bot atende.
// node local/ponte.mjs [--url http://127.0.0.1:8081] [--modelo nome] [--exemplos exemplos.txt] [--bot https://...] [--paralelo 1]
// A chave fica em chave-ia.txt, criada na primeira vez. Copie para o segredo IA_KEY no Cloudflare.
import fs from 'node:fs';
import crypto from 'node:crypto';
import { chamarModelo } from './ia.mjs';
import { criarFila } from './fila.mjs';

const arg = (n, padrao) => { const i = process.argv.indexOf('--' + n); return i > 0 ? process.argv[i + 1] : padrao; };
const url = arg('url', 'http://127.0.0.1:8081'), bot = arg('bot', 'https://bot-whatsapp-pizzaria.levyholandads-010.workers.dev');
const exemplos = arg('exemplos') ? fs.readFileSync(arg('exemplos'), 'utf8').trim() : '';
const arquivo = arg('chave', 'chave-ia.txt');
if (!fs.existsSync(arquivo)) fs.writeFileSync(arquivo, crypto.randomBytes(32).toString('hex'));
const chave = fs.readFileSync(arquivo, 'utf8').trim();
const hora = () => new Date().toLocaleTimeString('pt-BR');
/** Mostra na janela e guarda em ponte.log. Nada da conversa vai para lá. */
function registrar(...l) {
  console.log(hora(), ...l);
  try { fs.appendFileSync('ponte.log', [new Date().toLocaleDateString('pt-BR'), hora(), ...l].join(' ') + '\n'); } catch {}
}

const vagas = Number(arg('paralelo', 1)), fila = criarFila(vagas, aquecerVaga); // quantas perguntas por vez na placa de vídeo

// Aquecer: a primeira pergunta de cada vaga lê as regras inteiras (uns 12 s). Fazemos isso ao ligar, com as últimas regras recebidas.
// Depois de cada resposta a vaga relê as regras (0,4 s), porque uma conversa longa faz o servidor esquecer essa parte.
// O arquivo só tem as regras da casa: nada de conversa nem de cliente.
const REGRAS = 'ultimas-regras.json';
let regras = fs.existsSync(REGRAS) ? fs.readFileSync(REGRAS, 'utf8') : '';
function lembrar({ fixas, formato }) {
  const novas = JSON.stringify({ fixas, formato });
  if (novas !== regras) fs.writeFileSync(REGRAS, regras = novas);
}
async function aquecerVaga(vaga) {
  if (!regras) return;
  const p = { ...JSON.parse(regras), agora: '', mensagens: [{ role: 'user', content: 'oi' }] };
  await chamarModelo(p, { url, modelo: arg('modelo', ''), exemplos, maximo: 1, vaga, signal: AbortSignal.timeout(80_000) });
}
async function aquecer() {
  if (!regras) return;
  for (let i = 0; i < 90; i++) { // o servidor da IA pode ainda estar abrindo
    if (await fetch(url + '/health').then(r => r.ok, () => false)) break;
    await new Promise(ok => setTimeout(ok, 2000));
  }
  await Promise.all(Array.from({ length: vagas }, () => fila(aquecerVaga)));
  registrar('IA aquecida.');
}
const DESISTE = 90_000; // o mesmo tempo que o bot espera (src/ia-local.js)
const ativas = new Map(); // perguntas em andamento, para cancelar quando o cliente escreve de novo
let espera = 1000;
function ligar() {
  const ws = new WebSocket(bot.replace(/^http/, 'ws') + '/ia', { headers: { authorization: 'Bearer ' + chave } });
  let pulso, vivo = true, parada;
  // O servidor da IA fechou ou travou? O bot avisa o celular do Levy.
  const olhar = async () => {
    const agora = !(await fetch(url + '/health', { signal: AbortSignal.timeout(10_000) }).then(r => r.ok, () => false));
    if (agora === parada || ws.readyState !== 1) return;
    if (agora || parada) registrar(agora ? 'O servidor da IA não responde.' : 'O servidor da IA voltou.');
    ws.send(JSON.stringify({ parada: parada = agora }));
  };
  ws.onopen = () => {
    espera = 1000; registrar('Ligado ao bot do WhatsApp.');
    ws.send(JSON.stringify({ aceita: 'cancelar' }));
    pulso = setInterval(() => { if (!vivo) return ws.close(); vivo = false; ws.send('ping'); olhar(); }, 30_000);
    ws.send('ping'); olhar();
  };
  ws.onmessage = ({ data }) => {
    vivo = true;
    if (data === 'pong') return;
    const p = JSON.parse(data), chegou = Date.now();
    if (p.cancela) return ativas.get(p.cancela)?.abort();
    const corta = new AbortController(); ativas.set(p.id, corta);
    lembrar(p);
    fila(async vaga => {
      if (corta.signal.aborted || ws.readyState !== 1 || Date.now() - chegou > DESISTE) return; // o bot já desistiu desta
      const t0 = Date.now();
      let r;
      try { r = { texto: await chamarModelo(p, { url, modelo: arg('modelo', ''), exemplos, vaga, signal: AbortSignal.any([corta.signal, AbortSignal.timeout(80_000)]) }) }; }
      catch (e) { r = { erro: e.message }; }
      if (corta.signal.aborted) return registrar('Cancelada: o cliente escreveu de novo.');
      registrar(r.erro ? 'Falhou: ' + r.erro : `Respondeu em ${((Date.now() - t0) / 1000).toFixed(1)} s`); // nada da conversa aparece aqui
      if (ws.readyState === 1) ws.send(JSON.stringify({ id: p.id, ms: Date.now() - chegou, ...r }));
    }).finally(() => ativas.delete(p.id));
  };
  ws.onerror = () => {};
  ws.onclose = e => {
    clearInterval(pulso);
    if (e.code === 4000) { registrar('Outro computador assumiu a IA do bot. Fechando.'); process.exit(0); }
    registrar(`Sem ligação com o bot. Tento de novo em ${espera / 1000} s. (Se nunca ligou, confira o segredo IA_KEY.)`);
    setTimeout(ligar, espera); espera = Math.min(espera * 2, 60_000);
  };
}
aquecer().catch(e => registrar('Não aqueceu a IA:', e.message));
ligar();
