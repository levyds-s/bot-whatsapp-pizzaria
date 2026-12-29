# Bot de pedidos da pizzaria (WhatsApp)

Serviço que recebe as mensagens do WhatsApp (API da Meta) e responde. Roda no Cloudflare Workers, publicado a partir deste repositório.

## Estado atual: teste de recebimento

Por enquanto o bot só responde `Recebi: <mensagem>`, para conferir que a Meta entrega as mensagens. Ainda não usa IA nem fala com a comanda.

## Segredos (no painel do Cloudflare, nunca no código)

| Nome | O que é |
| --- | --- |
| `VERIFY_TOKEN` | Palavra inventada, repetida na tela de webhooks da Meta |
| `APP_SECRET` | Chave secreta do app da Meta (Configurações do app > Básico) |
| `WA_TOKEN` | Token de acesso da Meta (o temporário serve para teste; depois, token permanente de usuário do sistema) |

Sem `APP_SECRET`, o serviço recusa todas as mensagens (só aceita as assinadas pela Meta).

## Endereço do webhook

`https://bot-whatsapp-pizzaria.<sua-conta>.workers.dev/` — campo de inscrição: `messages`.

## Teste no computador (túnel temporário)

1. `copy local\.env.exemplo local\.env` e preencha os três valores.
2. `node local/servidor.mjs` (precisa do Node 18 ou mais novo). Usa a porta 8788.
3. Em outra janela: `cloudflared tunnel --url http://127.0.0.1:8788` e copie o endereço `https://....trycloudflare.com`.
4. Na Meta, troque a URL de retorno do webhook por esse endereço. Para voltar ao Cloudflare, ponha de novo o endereço `.workers.dev`.

Nunca aponte o túnel para a porta 8787: o servidor da comanda confia em quem chega como 127.0.0.1.
