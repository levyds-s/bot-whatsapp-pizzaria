# Bot de pedidos da pizzaria (WhatsApp)

Recebe as mensagens do WhatsApp (API da Meta), conversa com o cliente usando o Claude, entende áudios e entrega o pedido ao aplicativo da comanda. Roda no Cloudflare Workers e é publicado sozinho a cada mudança no `main`.

## Como funciona

1. A mensagem chega em `src/worker.js`, que confere a assinatura da Meta e só atende os números de `NUMEROS`.
2. Cada telefone tem uma conversa (`src/conversa.js`). Ela espera 2,5 s para juntar mensagens seguidas, transcreve os áudios (`src/audio.js`, Whisper no Workers AI) e chama o bot.
3. As regras e as contas ficam em `src/bot/`, copiados do ensaio. O Claude (`src/claude.js`) só entende a conversa; quem faz as contas é o código.
4. O cliente sempre vê o pedido por escrito antes de confirmar, mesmo quando pede por áudio.
5. O pedido confirmado vai para uma fila (`src/fila.js`), que o computador da loja busca a cada 5 s. O cliente só recebe "pedido anotado" quando a comanda responde. Um atendente ainda confere antes da cozinha.

6. O cardápio, as taxas dos bairros e a taxa do cartão vêm do app da comanda, renovados a cada 10 minutos. A cópia em `src/bot/cardapio.js` só vale até a loja se conectar pela primeira vez. Se um preço mudar no meio da conversa, o cliente vê o pedido de novo antes de confirmar.

As fotos em `public/cardapio/` têm preços impressos e **não** mudam sozinhas: troque a foto quando mudar um preço no app.

## Aba "Responder" do app da comanda

Na mesma busca de 5 s, o app novo manda `conversas: { desde }`, `comandos` e `casa`, e recebe também `conversas: { tudo, ate, lista }` e `feitos`. App antigo não manda `conversas` e continua recebendo só as tarefas.

- **Conversas:** cada mudança em `src/conversa.js` publica uma cópia na fila. O app só recebe o que mudou depois de `desde`.
- **Comandos** `{ id, conversa, tipo, texto }`: `responder`, `assumir`, `devolver` (ao bot), `cadastro` (endereço do cliente) e `nova` (encerra a conversa). O mesmo `id` nunca é feito duas vezes.
- **Casa:** acabou hoje, taxa do cartão, Pix, horário, tempo de entrega e outras informações, preenchidos no app. Valem mais do que o painel do Cloudflare. Dia e hora só valem no modo de teste.
- `GET /comanda/midia?conversa=&id=`: foto ou documento que o cliente mandou, com a mesma chave.

Quando o bot chama uma pessoa, ele para de responder àquela conversa até alguém tocar em "Devolver ao bot". A conversa sai do bot e do app da comanda 24 h depois da última mensagem, e continua no histórico do app Conversas.

## App "Conversas"

`/conversas/` é um app para ler, no celular, tudo o que o bot e os clientes escreveram, e para assumir uma conversa, responder e devolver ao bot, mesmo fora do Wi-Fi e com o computador da loja desligado. No iPhone: abrir no Safari, Compartilhar, "Adicionar à Tela de Início". A página (`public/conversas/`) é pública e não tem dados; `src/painel.js` só entrega as conversas a quem entrou com `CONVERSAS_SENHA`. A entrada vale 30 dias, 10 senhas erradas bloqueiam aquela rede por 15 minutos, e trocar a senha derruba todos os celulares. Mostra também as conversas antigas, sem prazo, com busca.

A lista mostra um dia por vez e abre em hoje; as setas ou a data trocam o dia, que vira às 4h, como na comanda. Aberta a conversa, as de outros dias só aparecem em "Ver conversas anteriores". A busca olha todos os dias. Quem ficou sem resposta ontem aparece como um botão no alto da lista de hoje.

Também confirma ou recusa o pedido (precisa do app da comanda 1.0.21 no computador da loja). A tela mostra o pedido como está na comanda, e o toque vira a tarefa `POST /bot/decisao` com a `versao` vista. Quem decide é a comanda: ela recusa versão velha e não imprime duas vezes. Com o computador desligado, o botão não funciona, e uma confirmação sem resposta vence em 45 segundos, para não imprimir horas depois.

Com o pedido na cozinha, um botão avisa o cliente: "está pronto" na retirada, "saiu" na entrega (precisa da comanda 1.0.24). O toque só muda a situação na comanda, com a tarefa `POST /bot/decisao` e a `acao` `pronto` ou `saiu`; a mensagem ao cliente é o aviso único que ela já pede quando a equipe muda a situação no app dela. A comanda conta cada mudança em `andamento:<pedidoId>`, e o app acompanha. Com o computador desligado, o botão não funciona nem fica para depois.

**Faltou item:** quando o cliente diz que faltou algo na entrega, o bot procura o pedido em `/bot/situacao`, pergunta qual item se não der para saber, e pede à comanda (1.0.28) o aviso impresso na cozinha, com a tarefa `POST /bot/faltou`. Uma pessoa assume a conversa, e o motivo diz se o aviso saiu na impressora. Com a comanda mais antiga, só chama a pessoa.

Com o app na tela, ele deixa aberto um WebSocket em `/conversas/api/avisos`. Cada mensagem ali só quer dizer "busque agora" e não leva dados. A busca de tempo em tempo continua, a cada 15 segundos com a ligação aberta e a cada 4 sem ela.

O app confere a cada 5 minutos, e ao voltar para a tela, se há versão nova no servidor, e recarrega sozinho quando ninguém está escrevendo nem ouvindo um áudio. "Devolver ao bot" só aparece com uma pessoa atendendo, e avisa quando a IA local está desligada.

No rodapé da conversa, a seta com um traço recolhe o motivo da chamada e os avisos do pedido, para sobrar espaço para as mensagens. A escolha vale para o aparelho. Pedido a conferir e aviso que falhou aparecem sempre.

O sino no alto da lista ativa as notificações naquele aparelho (Web Push, `src/push.js`, sem serviço de fora). Toca quando um pedido chega para conferir e quando um cliente espera uma pessoa, e lembra depois de 5, 15, 30 e 60 minutos se ninguém responder. "Ok" e "obrigado" depois da resposta não tocam. O aviso não leva nome, telefone nem mensagem visíveis, porque aparece na tela bloqueada. No iPhone e no iPad só funciona pela Tela de Início (sistema 16.4 ou mais novo); no Android e no Windows, pelo navegador; o APK ainda não recebe. As chaves são criadas sozinhas e ficam no objeto `Fila`. Trocar `CONVERSAS_SENHA` desliga os avisos dos aparelhos antigos.

Também toca se o computador da loja, a IA ou o app da comanda pararem (`src/vigia.js`). O Cloudflare confere de minuto em minuto, das 17h15 às 22h, menos na terça e nos dias sem abrir. Avisa depois de uns 2 a 4 minutos parado, lembra em 5, 15, 30 e 60 minutos e conta quando voltou. A queda do servidor da IA com a ponte aberta só é vista na hora com a ponte nova no computador; com a antiga, depois de duas respostas seguidas com erro.

"Hoje não abre" fecha a pizzaria só naquele dia (vira à meia-noite): o bot avisa quem escrever e não anota pedido, mesmo com o computador da loja desligado. Vale mais que `FECHADO_EM`, então também serve para abrir em um dia daquela lista. O número de teste continua sempre aberto.

"Acabou hoje" marca, pelo cardápio, o que o bot não pode vender. Vale na hora e vira a tarefa `POST /bot/falta` (comanda 1.0.26), que guarda no mesmo campo "Acabou hoje" das informações da casa. Com uma comanda mais antiga, vale só para o bot, até alguém mudar o campo por lá ou o dia virar (4h).

### No Android

`android/` é um APK que abre `/conversas/` em tela cheia; o app muda junto com o serviço, sem APK novo. Para gerar: `CONVERSAS_CHAVE=<arquivo> CONVERSAS_CHAVE_SENHA=<senha> gradle assembleRelease` dentro de `android/`. A chave de assinatura não fica no repositório: sem a mesma chave, o celular não aceita a versão nova por cima da antiga. `assembleDebug` abre o `wrangler dev` do computador, na porta 8799.

O histórico fica em `src/historico.js`: um objeto com o texto de todas as conversas e um por cliente com as fotos, os PDFs e os áudios, copiados da Meta assim que chegam (ela só guarda por 7 dias). Os arquivos param de ser guardados em 4 GB, para sobrar espaço para o bot no plano grátis (5 GB); o texto continua. A lixeira no alto da conversa apaga tudo daquele cliente. O áudio toca no iPhone e no iPad a partir do sistema 18.4.

## Segredos (painel do Cloudflare, tipo Secret, nunca no código)

| Nome | O que é |
| --- | --- |
| `VERIFY_TOKEN` | Palavra inventada, repetida na tela de webhooks da Meta |
| `APP_SECRET` | Chave secreta do app da Meta. Sem ela, todas as mensagens são recusadas |
| `WA_TOKEN` | Token de acesso da Meta |
| `ANTHROPIC_API_KEY` | Chave da API do Claude. Sem ela, no modo de teste, o bot só responde "Recebi: ..." |
| `IA_KEY` | Conteúdo de `chave-ia.txt`, criado pela ponte da IA local. Com ela, o bot usa a IA do computador da loja, e não o Claude |
| `CONVERSAS_SENHA` | Senha do app Conversas, com 12 letras ou mais. Sem ela, o app não abre |
| `COMANDA_KEY` | Chave copiada em Ajustes do app da comanda. Sem ela, o pedido não sai do bot |

## Ajustes

Em `wrangler.jsonc`: `MODO_TESTE`, `NUMEROS`, `MODELO` e `RESPOSTA_CURTA` (`nao` volta à resposta inteira da IA local) e `RESUMO_NO_FIM` (`nao` volta a mostrar o resumo assim que souber itens e endereço). Opcionais, no painel: `CHAVE_PIX` (como Secret) e `ACABOU` (o que acabou hoje, separado por vírgula), usados enquanto o app não mandar os dele.

**Cobrança no Pix:** depois que o cliente confirma e a loja recebe o pedido, o bot manda o cartão de cobrança do WhatsApp (`order_details`), com o total e o botão de copiar o Pix. Se a Meta recusar o cartão, o código vai em texto, sozinho em uma mensagem. A documentação dela pede Pix dinâmico, de banco, e o nosso é estático, então confira com `#pix` no modo de teste. O valor vem da conta do código, nunca da IA. Se o pedido mudar, vai um código novo. A chave é a do app ou `CHAVE_PIX`; se ela não for um CPF, CNPJ, celular, e-mail ou chave aleatória válidos, o bot manda só a chave escrita. Um número de 11 dígitos que serve para CPF e celular também cai nesse caso: escreva `+55...` ou `000.000.000-00`. `PIX_NOME` e `PIX_CIDADE` (Secrets opcionais) trocam o nome e a cidade escritos no código. O bot não sabe se o dinheiro caiu: o atendente confere.

Com `MODO_TESTE` em `sim`, a pizzaria está sempre aberta, `#nova` recomeça a conversa, `#pedido` manda um pedido falso à comanda sem usar a IA (só precisa de `COMANDA_KEY`), `#pix` manda uma cobrança de R$ 0,01 para conferir e o bot manda avisos marcados com `[teste]`. Com `NUMEROS_TESTE` preenchido, isso vale só para esses números; os outros atendem clientes de verdade, no horário da casa.

## IA local (sem custo)

`local/ponte.mjs` roda no computador com a placa de vídeo, ao lado do llama.cpp, e liga para `/ia` do bot (`src/ia-local.js`). Nenhuma porta é aberta no computador. No sirius, o servidor usa `-c 24576 -np 3 --no-kv-unified -ngl 99 --jinja --cache-ram 0 --load-mode none --ctx-checkpoints 4 --spec-type ngram-mod --spec-ngram-mod-n-match 8 --spec-ngram-mod-n-min 4 --spec-ngram-mod-n-max 32`, e a ponte abre com `--paralelo 3`. Se ele estiver desligado, o bot tenta por uns segundos e chama uma pessoa. Depois de cada resposta, a ponte relê as regras na vaga que ficou livre: sem isso, uma conversa longa faz o servidor esquecê-las, e o cliente seguinte espera uns 18 s. Se o cliente escreve de novo enquanto a IA pensa, o bot cancela a pergunta antiga e a vaga fica livre. Com `PENSAR_CEDO` em "sim" (`wrangler.jsonc`), a IA começa durante a pausa que junta as mensagens, se estiver livre, e a resposta só sai no fim dela. Aumentar `--ctx-checkpoints` não resolve e gasta a RAM. `local/pagina.mjs` abre em `http://127.0.0.1:8082` a página de ensaio respondida por essa IA, sem WhatsApp; em `/varios`, ela manda mensagens em até 10 chats ao mesmo tempo e mostra o tempo de cada um. `local/roteiro.mjs` faz os pedidos de teste direto no modelo. Os exemplos das conversas ficam só no computador, fora deste repositório.

## Testes

`npm install` e `npm test`. A Meta, o Claude, a transcrição e a comanda são simulados.
