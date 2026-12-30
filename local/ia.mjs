// Conversa com a IA local (llama.cpp ou Ollama, API compatível com a da OpenAI).
import { montarPergunta, lerResposta } from '../src/instrucoes.js';

/** Manda uma pergunta de montarPergunta ao modelo e devolve o texto (um JSON). */
export async function chamarModelo({ fixas, agora, mensagens, formato }, { url, modelo = '', exemplos = '', signal, temperatura = 0.2, maximo = 1500, vaga }) {
  const ensino = exemplos && `\n\nEXEMPLOS DE ATENDIMENTOS CERTOS (só alguns campos; na sua resposta vai o JSON inteiro)\n${exemplos}`;
  const r = await fetch(`${url}/v1/chat/completions`, {
    method: 'POST', signal, headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      model: modelo, temperature: temperatura, max_tokens: maximo, id_slot: vaga, reasoning_effort: 'none', chat_template_kwargs: { enable_thinking: false },
      messages: [{ role: 'system', content: `${fixas}${ensino}\n\nNESTA CONVERSA, AGORA\n${agora}` }, ...mensagens],
      response_format: { type: 'json_schema', json_schema: { name: 'resposta', strict: true, schema: formato } },
    }),
  });
  if (!r.ok) throw new Error(`IA local: ${r.status} ${(await r.text()).slice(0, 300)}`);
  const d = await r.json();
  if (process.env.VER) console.error(JSON.stringify(d.usage), JSON.stringify(d.timings ?? {}), d.choices[0].message.content);
  return d.choices[0].message.content;
}

/** Função "perguntar" do bot.js. tempos: lista que recebe quanto cada resposta demorou, em ms. */
export function criarPerguntar({ cfg, tempos = [], curto, mudancas, ...ia }) {
  return async (turnos, atual) => {
    const t0 = Date.now(), texto = await chamarModelo(montarPergunta(cfg, turnos, { curto, mudancas, atual }), ia);
    tempos.push(Date.now() - t0);
    return lerResposta(texto);
  };
}
