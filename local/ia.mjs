// Função "perguntar" do bot.js com uma IA local (Ollama ou llama.cpp, API compatível com a da OpenAI).
import '../src/bot/cardapio.js';
import '../src/bot/bot.js';
import { formatoEstrito } from '../src/formato.js';

/** tempos: lista que recebe quanto cada resposta demorou, em ms. */
export function criarPerguntar({ url = 'http://127.0.0.1:11434', modelo = '', cfg, signal, tempos = [], temperatura = 0.2, exemplos = '' }) {
  // Primeiro o que é igual para todos: o modelo guarda essa parte e responde mais rápido.
  const fixas = Bot.regras({ ...cfg, dia: '', hora: '', cadastro: '', falta: '' });
  const jaTem = new Set(fixas.split('\n'));
  const agora = Bot.regras(cfg).split('\n').filter(l => !jaTem.has(l)).join('\n');
  return async turnos => {
    const t0 = Date.now();
    const r = await fetch(`${url}/v1/chat/completions`, {
      method: 'POST', signal, headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        model: modelo, temperature: temperatura, max_tokens: 1500, reasoning_effort: 'none', chat_template_kwargs: { enable_thinking: false },
        messages: [{ role: 'system', content: `${fixas}${exemplos && `\n\nEXEMPLOS DE ATENDIMENTOS CERTOS (só alguns campos; na sua resposta vai o JSON inteiro)\n${exemplos}`}\n\nNESTA CONVERSA, AGORA\n${agora}` }, ...turnos.slice(1)],
        response_format: { type: 'json_schema', json_schema: { name: 'resposta', strict: true, schema: formatoEstrito() } },
      }),
    });
    if (!r.ok) throw new Error(`IA local: ${r.status} ${(await r.text()).slice(0, 300)}`);
    const d = await r.json();
    tempos.push(Date.now() - t0);
    if (process.env.VER) console.error(JSON.stringify(d.usage), JSON.stringify(d.timings ?? {}), d.choices[0].message.content);
    return JSON.parse(d.choices[0].message.content);
  };
}
