# Bot de pedidos da pizzaria (WhatsApp)

Serviço que recebe as mensagens do WhatsApp (API da Meta) e responde. Roda no Cloudflare Workers, publicado a partir deste repositório.

## Estado atual: ligado à comanda, ainda sem conversa

O bot responde `Recebi: <mensagem>` a cada mensagem e já troca dados com o PC do balcão. Ainda não usa IA nem monta pedidos a partir da conversa.

## Ligação com a comanda

O PC do balcão chama `POST /comanda/tarefas` a cada 5 segundos, leva os pedidos da fila e devolve as respostas. Nada na rede da loja fica aberto para a internet. Se o PC estiver desligado, o pedido espera na fila. O bot também guarda uma cópia do cardápio e das taxas, renovada a cada 10 minutos. O formato das mensagens está no README da comanda.

Para ligar:

1. O PC precisa da versão da comanda com "Pedidos do WhatsApp (bot)" em Ajustes.
2. No app aberto no PC, toque em "Copiar chave do bot" e salve no Cloudflare como o segredo `COMANDA_KEY`.
3. No mesmo lugar, preencha o endereço `https://bot-whatsapp-pizzaria.<sua-conta>.workers.dev` e salve.

Para testar com um pedido falso, ponha a chave em `local/.env` e rode:

`node local/pedido-teste.mjs https://bot-whatsapp-pizzaria.<sua-conta>.workers.dev`

O pedido aparece na comanda como "TESTE DO BOT", aguardando conferência. Recuse para ele não ir à cozinha.

## Segredos (no painel do Cloudflare, nunca no código)

| Nome | O que é |
| --- | --- |
| `VERIFY_TOKEN` | Palavra inventada, repetida na tela de webhooks da Meta |
| `APP_SECRET` | Chave secreta do app da Meta (Configurações do app > Básico) |
| `WA_TOKEN` | Token de acesso da Meta (o temporário serve para teste; depois, token permanente de usuário do sistema) |
| `COMANDA_KEY` | Chave do bot, copiada em Ajustes no app aberto no PC do balcão |

Sem `APP_SECRET`, o serviço recusa todas as mensagens (só aceita as assinadas pela Meta). Sem `COMANDA_KEY`, recusa o PC do balcão.

## Endereço do webhook

`https://bot-whatsapp-pizzaria.<sua-conta>.workers.dev/` — campo de inscrição: `messages`.

## Teste no computador (túnel temporário)

1. `copy local\.env.exemplo local\.env` e preencha os valores.
2. `node local/servidor.mjs` (precisa do Node 18 ou mais novo). Usa a porta 8788.
3. Em outra janela: `cloudflared tunnel --url http://127.0.0.1:8788` e copie o endereço `https://....trycloudflare.com`.
4. Na Meta, troque a URL de retorno do webhook por esse endereço. Para voltar ao Cloudflare, ponha de novo o endereço `.workers.dev`.

Nunca aponte o túnel para a porta 8787: o servidor da comanda confia em quem chega como 127.0.0.1.

## Testes do código

`npm test` (Node 22, sem instalar nada).
