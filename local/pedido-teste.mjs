// Manda um pedido falso para a comanda e mostra a resposta dela.
// Uso: node local/pedido-teste.mjs https://bot-whatsapp-pizzaria.<sua-conta>.workers.dev
//      (sem endereço, usa o servidor local em http://127.0.0.1:8788)
// Lê COMANDA_KEY de local/.env
import fs from 'node:fs';

const base = (process.argv[2] || 'http://127.0.0.1:8788').replace(/\/+$/, '');
const arq = new URL('.env', import.meta.url);
const texto = fs.existsSync(arq) ? fs.readFileSync(arq, 'utf8') : '';
const chave = texto.match(/^\s*COMANDA_KEY\s*=\s*(\S+)/m)?.[1];
if (!chave) sair('Falta COMANDA_KEY em local/.env');

function sair(msg) {
  console.error(msg);
  process.exit(1);
}

async function chamar(metodo, caminho) {
  let r;
  try {
    r = await fetch(base + caminho, { method: metodo, headers: { Authorization: `Bearer ${chave}` } });
  } catch {
    sair(`Sem conexão com ${base}`);
  }
  const corpo = await r.json().catch(() => ({}));
  if (!r.ok) sair(`Erro ${r.status}: ${corpo.erro || 'resposta inesperada do serviço'}`);
  return corpo;
}

const s = await chamar('GET', '/comanda/situacao');
console.log(`Última visita da comanda: ${s.ultimaVisita ? new Date(s.ultimaVisita).toLocaleString('pt-BR') : 'nenhuma'}`);
console.log(`Cardápio: ${s.itens} itens e ${s.bairros} bairros`);

const { id } = await chamar('POST', '/comanda/teste');
console.log('Pedido de teste na fila. Esperando a comanda...');
for (let i = 0; i < 30; i++) {
  await new Promise(ok => setTimeout(ok, 1000));
  const r = await chamar('GET', `/comanda/teste?id=${id}`);
  if (!r.pronta) continue;
  if (r.status !== 200) sair(`A comanda recusou (${r.status}): ${(r.corpo?.erros || []).join('; ')}`);
  console.log(`Chegou! Pedido #${r.corpo.numero}, situação "${r.corpo.estado}", total R$ ${(r.corpo.total / 100).toFixed(2).replace('.', ',')}`);
  process.exit(0);
}
sair('A comanda não respondeu em 30 segundos. O pedido continua na fila e chega quando ela conectar.');
