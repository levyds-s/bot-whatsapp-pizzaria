import Anthropic from '@anthropic-ai/sdk';
import './bot/cardapio.js';
import './bot/bot.js';
import { formato } from './formato.js';

const EXTRA = 'Mensagem que começa com [Áudio] foi falada pelo cliente e transcrita por um programa, que pode errar palavras. Entenda pelo cardápio e pelo contexto. Se ficar dúvida em sabor, quantidade, tamanho ou endereço, pergunte só isso. Nunca diga que não ouve áudio. [Áudio que não deu para entender]: peça com gentileza para escrever ou gravar de novo. [Imagem] ou [Documento]: você não vê o conteúdo; se o pedido é no Pix, trate como o comprovante.';

/** Informações da casa para as regras do bot. */
export function casa(env, cadastro, app = null, agora = new Date(), teste = env.MODO_TESTE === 'sim') { // no teste, está sempre aberto
  const p = Object.fromEntries(new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Fortaleza', weekday: 'long', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(agora).map(x => [x.type, x.value]));
  const data = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Fortaleza', year: 'numeric', month: '2-digit', day: '2-digit' }).format(agora);
  return {
    fechadoHoje: !teste && String(env.FECHADO_EM ?? '').split(',').some(d => d.trim() === data),
    dia: teste ? app?.dia || 'sexta-feira' : p.weekday, hora: teste ? app?.hora || '20:00' : `${p.hour}:${p.minute}`,
    // O que está no app vale mais do que o painel do Cloudflare.
    cartao: String((app?.taxaCartao ?? CARDAPIO.taxaCartao ?? 100) / 100), pix: app?.pix || env.CHAVE_PIX || '', pixNome: env.PIX_NOME || '', pixCidade: env.PIX_CIDADE || '', falta: app ? app.falta : env.ACABOU || '',
    resumoNoFim: env.RESUMO_NO_FIM === 'sim', horario: app?.horario || '', tempo: app?.tempo || '', extra: EXTRA + (app?.extra ? `\n- ${app.extra}` : ''), cadastro: cadastro || '',
  };
}

/** Função "perguntar" do bot.js: recebe os turnos e devolve o JSON do modelo já lido. */
export function criarPerguntar(env, cfg, signal) {
  const cliente = new Anthropic({ apiKey: env.ANTHROPIC_API_KEY, timeout: 60_000, maxRetries: 2 });
  // As regras são iguais para todos e ficam em cache. Hora e cadastro mudam, então vão depois.
  const fixas = Bot.regras({ ...cfg, dia: '', hora: '', cadastro: '' });
  const jaTem = new Set(fixas.split('\n'));
  const agora = Bot.regras(cfg).split('\n').filter(l => !jaTem.has(l)).join('\n');
  const model = env.MODELO || 'claude-opus-5-6';
  return async turnos => {
    const r = await cliente.beta.messages.create({
      model, max_tokens: 16000,
      // Se uma recusa por engano acontecer, outro modelo responde na mesma chamada (o Haiku não tem isso).
      ...(model.includes('haiku') ? {} : { betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' }),
      output_config: { effort: 'low', format: { type: 'json_schema', schema: formato() } },
      system: [
        { type: 'text', text: fixas, cache_control: { type: 'ephemeral', ttl: '1h' } },
        { type: 'text', text: 'NESTA CONVERSA, AGORA\n' + agora },
      ],
      messages: turnos.slice(1), // o primeiro são as regras
    }, { signal });
    const u = r.usage;
    console.log('Claude', r.model, r.stop_reason, `entrada ${u.input_tokens}, cache lido ${u.cache_read_input_tokens}, cache gravado ${u.cache_creation_input_tokens}, saída ${u.output_tokens}`);
    if (r.stop_reason === 'refusal') return { resposta: 'Vou chamar uma pessoa da equipe para te ajudar, tá certo?', atendente: 'O bot não pôde responder esta conversa.' };
    if (r.stop_reason !== 'end_turn') throw new Error(`resposta incompleta: ${r.stop_reason}`);
    return JSON.parse(r.content.findLast(b => b.type === 'text').text);
  };
}

/** Erro que não melhora tentando de novo: chave errada, sem crédito, pedido inválido. */
export const erroFixo = e => e instanceof Anthropic.APIError && e.status >= 400 && e.status < 500 && ![408, 409, 429].includes(e.status);
