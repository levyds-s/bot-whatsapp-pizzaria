import fs from 'fs'; import assert from 'assert';
for (const f of ['cardapio.js','bot.js']) (0,eval)(fs.readFileSync(new URL('../src/bot/'+f,import.meta.url),'utf8'));
const {validar,nova,responder}=Bot; let n=0; const t=async(nome,f)=>{await f();n++;console.log('ok',nome)};
const P=(o)=>({tipo:'entrega',cliente:'Ana',endereco:'Rua A, 10',referencia:'',bairro:'Centro',pagamento:'pix',trocoPara:null,itens:[{nome:'Calabresa',tamanho:'G',qtd:1}],obs:'',...o});
const R=(o={})=>({resposta:'Certo!',pedido:P(),clienteConfirmou:false,atendente:null,resumo:'x',...o});
const conv=(...m)=>{const c=nova();for(const x of m)c.msgs.push({de:'cliente',texto:x});return c};
const fila=(...rs)=>{const f=async()=>{f.n++;return structuredClone(rs.shift())};f.n=0;return f};
await t('meio a meio cobra o maior + borda x qtd',()=>{const v=validar(P({itens:[{nome:'calabresa',segundoSabor:'Maria Bonita',tamanho:'g',borda:'catupiry',qtd:2}]}));assert.equal(v.subtotal,9200);assert.equal(v.total,10100)});
await t('retirada sem taxa',()=>assert.equal(validar(P({tipo:'retirada',bairro:''})).total,3100));
await t('troco menor que o total pergunta de novo',async()=>{const c=conv('troco pra 20');const r=()=>R({pedido:P({pagamento:'dinheiro',trocoPara:20})});await responder(c,{},fila(r(),r()));assert.equal(c.estado,'bot');assert(c.msgs.at(-1).texto.includes('troco para quanto'));assert.equal(c.pedido.trocoPara,null)});
await t('item, bairro e tamanho inválidos',()=>{for(const o of [{itens:[{nome:'Sushi'}]},{bairro:'Marte'},{itens:[{nome:'Mista'}]},{itens:[{nome:'Borda cheddar'}]},{itens:[{nome:'X-Egg',borda:'cheddar'}]},{itens:[{nome:'X-Egg',qtd:-1}]}])assert(validar(P(o)).erros.length,JSON.stringify(o))});
await t('troco',()=>{assert(validar(P({pagamento:'dinheiro',trocoPara:20})).erros.length);assert.equal(validar(P({pagamento:'dinheiro',trocoPara:0})).completo,true);assert(validar(P({pagamento:'dinheiro'})).falta.length)});
await t('fluxo: mostra comanda, confirma, vai para conferência',async()=>{const c=conv('quero');await responder(c,{},fila(R()));assert(c.msgs.at(-1).texto.includes('Total: R$ 40,00'));assert.equal(c.estado,'bot');c.msgs.push({de:'cliente',texto:'sim'});await responder(c,{},fila(R({clienteConfirmou:true})));assert.equal(c.estado,'conferir')});
await t('não confirma sem ter visto a comanda',async()=>{const c=conv('sim');await responder(c,{},fila(R({clienteConfirmou:true})));assert.equal(c.estado,'bot');assert(c.msgs.at(-1).texto.includes('Total'))});
await t('mudança depois da comanda fecha sem outro sim',async()=>{const c=conv('quero');await responder(c,{},fila(R()));c.msgs.push({de:'cliente',texto:'sim, mas troca por uma mista P'});await responder(c,{},fila(R({clienteConfirmou:true,pedido:P({itens:[{nome:'Mista',tamanho:'P',qtd:1}]})})));assert.equal(c.estado,'conferir');assert(c.msgs.at(-1).texto.includes('Mista')&&c.msgs.at(-1).texto.includes(Bot.brl(Bot.validar(c.pedido,{}).total)))});
await t('uma confirmação só: o que fecha e o que ainda mostra a comanda',async()=>{
  const cal={nome:'Calabresa',tamanho:'G',qtd:1},coca={nome:'Coca-Cola 1L',qtd:1},vai=async(fala,r)=>{const c=conv('quero');await responder(c,{},fila(R({pedido:P({itens:[cal,{nome:'Bauru',qtd:1}]})})));c.msgs.push({de:'cliente',texto:fala});await responder(c,{},fila(R(r)));return c};
  const mais=P({itens:[cal,{nome:'Bauru',qtd:2}]});
  for(const [fala,pedido] of [['põe mais um bauru',mais],['tira o bauru',P({itens:[cal]})],['é na rua B 22',P({endereco:'Rua B, 22',itens:[cal,{nome:'Bauru',qtd:1}]})],['vou pagar em dinheiro, sem troco',P({pagamento:'dinheiro',trocoPara:0,itens:[cal,{nome:'Bauru',qtd:1}]})]]){const c=await vai(fala,{pedido,resposta:'Certo! [[COMANDA]] Tudo certo?'}),x=c.msgs.at(-1).texto;assert.equal(c.estado,'conferir',fala);assert(x.includes(Bot.brl(Bot.validar(pedido,{}).total))&&!x.includes('Tudo certo?')&&!x.includes('Posso confirmar'),x)}
  for(const [fala,r] of [['põe mais um bauru, demora?',{pedido:mais}],['põe mais um bauru, peraí que ainda vou ver',{pedido:mais}],['põe mais um bauru',{pedido:mais,resposta:'Quer com qual molho?'}],['põe uma coisa a mais',{pedido:P({itens:[{nome:'Bauru',qtd:2}]})}],['obrigado',{resposta:'De nada!',pedido:P({itens:[cal,{nome:'Bauru',qtd:1}]})}]]){const c=await vai(fala,r);assert.equal(c.estado,'bot',fala)}});
await t('total inventado é corrigido',async()=>{const c=conv('quanto?');const f=fila(R({resposta:'Dá R$ 47,30'}),R({resposta:'Veja:'}));await responder(c,{},f);assert.equal(f.n,2);assert(!c.msgs.at(-1).texto.includes('47,30'))});
await t('erro repetido chama atendente e não mostra o valor',async()=>{const c=conv('x');await responder(c,{},fila(R({resposta:'R$ 47,30'}),R({resposta:'R$ 47,30'})));assert.equal(c.estado,'atendente');assert(!c.msgs.at(-1).texto.includes('47'))});
await t('pedido de atendente com valor inventado não vaza',async()=>{const c=conv('desconto');await responder(c,{},fila(R({resposta:'Faço por R$ 12,34',atendente:'desconto'})));assert.equal(c.estado,'atendente');assert(!c.msgs.at(-1).texto.includes('12,34'))});
await t('resposta quebrada não derruba',async()=>{const c=conv('x');await responder(c,{},fila(null,{pedido:{itens:'a'}}));assert.equal(c.estado,'atendente')});
await t('agradecer depois não reabre; mudar reabre',async()=>{const c=conv('q');await responder(c,{},fila(R()));await responder(c,{},fila(R({clienteConfirmou:true})));await responder(c,{},fila(R({resposta:'De nada!'})));assert.equal(c.estado,'conferir');await responder(c,{},fila(R({pedido:P({obs:'interfone 2'})})));assert.equal(c.estado,'bot')});
await t('mostra o total sem pagamento, e dizer Pix confirma',async()=>{const c=conv('2 bauru, rua 9, 120');const sem=P({pagamento:null,cliente:'',bairro:'Residencial Raquel de Queiroz',itens:[{nome:'Bauru',qtd:2}]});await responder(c,{},fila(R({pedido:sem})));assert(c.msgs.at(-1).texto.includes('Total: R$ 25,00'));assert(c.msgs.at(-1).texto.includes('Pix, cartão ou dinheiro'));c.msgs.push({de:'cliente',texto:'pix'});await responder(c,{pix:'chave-teste'},fila(R({pedido:{...sem,pagamento:'pix'},clienteConfirmou:true})));assert.equal(c.estado,'conferir');assert(c.msgs.at(-1).texto.includes('chave-teste'))});
await t('sem chave, o atendente manda',async()=>{const c=conv('x');await responder(c,{},fila(R()));await responder(c,{},fila(R({clienteConfirmou:true})));assert(c.msgs.at(-1).texto.includes('te mandam a chave Pix'))});
await t('dinheiro sem saber o troco não fecha',async()=>{const c=conv('x');const p=P({pagamento:'dinheiro'});await responder(c,{},fila(R({pedido:p})));await responder(c,{},fila(R({pedido:p,clienteConfirmou:true,resposta:'Precisa de troco?'})));assert.equal(c.estado,'bot')});
await t('item em falta não passa',()=>{const p=P({itens:[{nome:'Pão recheado frango',qtd:4}]});assert.equal(validar(p,{falta:'coxinha, pão recheado frango'}).erros.length,1);assert.equal(validar(p,{falta:'coxinha'}).erros.length,0)});
await t('retirada pede nome, entrega não; cartão vale',()=>{assert(validar(P({tipo:'retirada',cliente:''})).falta.includes('nome'));assert(validar(P({cliente:'',pagamento:'cartao'})).completo)});
await t('fotos do cardápio viram mensagem à parte',async()=>{const c=conv('me manda as fotos do cardápio');await responder(c,{},fila(R({resposta:'Segue! [[CARDAPIO]]',pedido:{}})));assert.equal(c.msgs.at(-1).tipo,'cardapio');assert.equal(c.msgs.at(-2).texto,'Segue!')});
await t('preços reais do dia conferem',()=>{const T=(itens)=>validar(P({bairro:'Residencial Raquel de Queiroz',itens})).total;assert.deepEqual([T([{nome:'Carne de sol',tamanho:'G'}]),T([{nome:'Residencial carne de sol'}]),T([{nome:'Pão recheado carne de sol',qtd:4},{nome:'Cajuína 1L'}]),T([{nome:'X-Misto de bacon',qtd:2}]),T([{nome:'Residencial frango',qtd:2}]),T([{nome:'Pastel queijo'},{nome:'Pitchulinha'}])],[3400,1600,4300,2500,2700,1300])});
await t('nome igual em pizza e adicional',()=>{const V=i=>validar(P({itens:[i]}));for(const nome of ['Bacon','Calabresa','Frango','Carne de sol']){assert(V({nome}).erros[0].includes('categoria'));const a=V({nome,categoria:'Adicionais'});assert.equal(a.erros.length,0);assert(a.subtotal<=450);assert(V({nome,tamanho:'G'}).subtotal>=3100);assert(V({nome,categoria:'Pizzas'}).erros[0].includes('tamanho'))}assert.equal(V({nome:'Bauru',categoria:'errada'}).subtotal,1200)});
await t('taxa da máquina só no cartão',()=>{const i=[{nome:'Pastel frango'}];const V=(pagamento,cartao)=>validar(P({pagamento,trocoPara:0,bairro:'Residencial Raquel de Queiroz',itens:i}),{cartao}).total;assert.deepEqual([V('cartao','1,00'),V('debito','1'),V('pix','1,00'),V('dinheiro','1'),V('cartao',''),V('cartao','abc')],[1000,1000,900,900,900,900])});
await t('pãozinho acabou: todos ou só um sabor',()=>{const V=(nome,falta)=>validar(P({itens:[{nome}]}),{falta}).erros.length;assert.deepEqual([V('Pão recheado misto','pãozinho'),V('Pão recheado misto','pãozinho de frango'),V('Pão recheado frango','Pãozinho de frango'),V('Pastel carne de sol','pastel carne'),V('Pastel frango','pãozinho')],[1,0,1,0,0])});
await t('cartão depois da comanda avisa o total novo',async()=>{const c=conv('x');const p=P({pagamento:null});await responder(c,{cartao:'1,00'},fila(R({pedido:p})));await responder(c,{cartao:'1,00'},fila(R({pedido:{...p,pagamento:'cartao'},clienteConfirmou:true})));assert.equal(c.estado,'conferir');assert(c.msgs.at(-1).texto.includes('R$ 41,00'))});
await t('só a foto da parte pedida',async()=>{const c=conv('tem quais pizzas?');await responder(c,{},fila(R({resposta:'Temos essas: [[CARDAPIO:pizzas]]',pedido:{}})));assert.deepEqual(c.msgs.at(-1).fotos,['pizzas']);assert.equal(c.msgs.at(-2).texto,'Temos essas:')});
await t('cardápio completo tem as 5 fotos, sem chamar pessoa',async()=>{const c=conv('cardápio');await responder(c,{},fila(R({resposta:'[[CARDAPIO]]',pedido:{}})));assert.equal(c.msgs.at(-1).fotos.length,5);assert.equal(c.estado,'bot')});
await t('foto do cardápio não se repete sem o cliente pedir',async()=>{
  const c=nova(),m=async(texto,resposta)=>{c.msgs.push({de:'cliente',texto});const n=c.msgs.length;await responder(c,{},fila(R({resposta,pedido:{}})));return c.msgs.slice(n).filter(x=>x.fotos).flatMap(x=>x.fotos).length};
  assert.deepEqual([await m('boa noite','Boa noite! Me manda seu pedido. [[CARDAPIO]]'),await m('manda o cardápio','Segue! [[CARDAPIO]]'),await m('vou dar uma olhada','Fique à vontade! Dúvida sobre os sabores, é só perguntar. [[CARDAPIO]]'),
    await m('já vi o cardápio','Qual vai ser? [[CARDAPIO]]'),await m('3 pastel de queijo','Anotei os sabores. [[CARDAPIO:pasteis]]'),await m('tem pastel de calabresa?','Não tem, viu? [[CARDAPIO:pasteis]]'),await m('manda o cardápio de novo','Aqui! [[CARDAPIO]]'),await m('não abriu','Vou mandar outra vez. [[CARDAPIO:pizzas]]'),await m('quais pizzas tem?','Essas: [[CARDAPIO:pizzas]]')],[0,5,0,0,0,0,5,1,1]);
  const e=nova();e.msgs.push({de:'cliente',texto:'vou dar uma olhada'});await responder(e,{},fila(R({resposta:'Fique à vontade! Dúvida sobre os sabores, é só perguntar. [[CARDAPIO]]',pedido:{}})));assert(!e.msgs.some(x=>x.fotos));
  const d=nova();d.msgs.push({de:'cliente',texto:'tem pizza?'});await responder(d,{},fila(R({resposta:'Tem sim! [[CARDAPIO:pizzas]]',pedido:{}})));assert.deepEqual(d.msgs.at(-1).fotos,['pizzas']);d.msgs.push({de:'cliente',texto:'e bebida, tem?'});await responder(d,{},fila(R({resposta:'Tem! [[CARDAPIO:bebidas]]',pedido:{}})));assert.deepEqual(d.msgs.at(-1).fotos,['bebidas'])});
await t('misto de calabresa: pergunta qual, uma vez',async()=>{
  const X=(nome,qtd=1)=>P({bairro:'Residencial Raquel de Queiroz',itens:[{nome,qtd},{nome:'Coca-cola lata',qtd:1}]});
  const c=conv('2 misto de calabresa e uma coca lata');await responder(c,{},fila(R({pedido:X('X-Misto de calabresa',2)})));
  const m=c.msgs.at(-1).texto;assert(m.includes('Misto-calabresa')&&m.includes('R$ 11,00')&&m.includes('R$ 12,00'));assert(!m.includes('Total'));assert.deepEqual(c.pedido.itens.map(i=>i.nome),['Coca-cola lata']);assert.equal(c.estado,'bot');
  c.msgs.push({de:'cliente',texto:'o misto de calabresa simples'});await responder(c,{},fila(R({pedido:X('Misto-calabresa',2)})));assert(c.msgs.at(-1).texto.includes('Total: R$ 29,00'));
  const e=conv('1 misto de calabresa, rua 12 88');await responder(e,{},fila(R({pedido:X('X-Misto de calabresa')})));assert(e.msgs.at(-1).texto.includes('Qual você quer?'));
  for(const [fala,nome] of [['um x-misto de calabresa','X-Misto de calabresa'],['um misto-calabresa','Misto-calabresa'],['um misto de frango sem carne','Misto frango'],['misto de bacon de 12','X-Misto de bacon'],['pão misto de calabresa','X-Misto de calabresa']]){const d=conv(fala);await responder(d,{},fila(R({pedido:X(nome)})));if(!fala.startsWith('pão'))assert(d.msgs.at(-1).texto.includes('Total'),fala)}});
await t('cardápio escrito é trocado por foto',async()=>{for(const l of ['- Mista: R$ 31,00\n- Mussarela: R$ 31,00\n- Calabresa: R$ 31,00\n- Frango: R$ 33,00','Mista 31, Mussarela 31, Calabresa 31, Frango 33']){const c=conv('sabores?');const f=fila(R({resposta:l,pedido:{}}),R({resposta:'Veja: [[CARDAPIO:pizzas]]',pedido:{}}));await responder(c,{},f);assert.equal(f.n,2);assert.equal(c.msgs.at(-1).tipo,'cardapio')}});
await t('preço de um item e comanda não contam como cardápio',async()=>{const c=conv('o bauru tá quanto hoje?');const f=fila(R({resposta:'O Bauru é R$ 12,00.',pedido:{}}));await responder(c,{},f);assert.equal(f.n,1);const d=conv('x');const g=fila(R({pedido:P({itens:['Bauru','X-Egg','Mistão','Americano','X-Misto'].map(nome=>({nome}))})}));await responder(d,{},g);assert.equal(g.n,1)});
await t('horário: 17h30 às 22h, menos terça',()=>{const F=(dia,hora)=>Bot.regras({dia,hora}).includes('ESTÁ FECHADO');assert.deepEqual([F('sexta-feira','17:29'),F('sexta-feira','17:30'),F('domingo','21:59'),F('domingo','22:00'),F('terça-feira','20:00'),F()],[true,false,false,true,true,false])});
await t('mensagens com respiro',async()=>{const c=conv('x');await responder(c,{},fila(R({resposta:'Anotei aqui.[[COMANDA]]Tudo certo?'})));const m=c.msgs.at(-1).texto;assert(m.startsWith('Anotei aqui.\n\n*Seu pedido*'));assert(m.endsWith('\n\nTudo certo?'));assert(!/\n{3}/.test(m));await responder(c,{},fila(R({clienteConfirmou:true})));assert(c.msgs.at(-1).texto.split('\n\n').length>=2)});
await t('acréscimo informa só o novo total',async()=>{const c=conv('uma calabresa G');const p=P({endereco:'',bairro:'',pagamento:null});await responder(c,{},fila(R({resposta:'Me passa a rua e o número.',pedido:p})));assert(c.msgs.at(-1).texto.includes('*R$ 31,00* mais a entrega'));const b={...p,itens:[{...p.itens[0],borda:'cheddar'}]};await responder(c,{},fila(R({resposta:'Coloquei a borda. Fica em [[TOTAL]].',pedido:b})));const m=c.msgs.at(-1).texto;assert(m.includes('R$ 37,00'));assert.equal(m.match(/R\$/g).length,1);await responder(c,{},fila(R({resposta:'E o endereço?',pedido:b})));assert.equal(c.msgs.at(-1).texto,'E o endereço?')});
await t('comanda do cliente tem um valor só, com tudo somado',()=>{const p=P({pagamento:'cartao',itens:[{nome:'Bauru',qtd:2},{nome:'Pitchulinha'}]});const cfg={cartao:'1,00'};const m=Bot.comanda(p,validar(p,cfg));assert.equal(m.match(/R\$/g).length,1);assert(m.includes('Total: R$ 38,00'))});
await t('tamanhos do app fora das pizzas e borda por tamanho',()=>{const antes=CARDAPIO;try{globalThis.CARDAPIO={bairros:antes.bairros,itens:[{nome:'Suco',categoria:'Bebidas',precos:{'300ML':500,'500ML':700}},{nome:'Mista',categoria:'Pizzas',precos:{P:2000,G:3000}},{nome:'Doce',categoria:'Pizzas',precos:{P:2500}},{nome:'Borda cheddar',categoria:'Bordas',precos:{P:400,G:800}}]};const V=i=>validar(P({tipo:'retirada',itens:[i]}));assert.equal(V({nome:'Suco',tamanho:'500ml'}).total,700);assert(V({nome:'Suco'}).erros[0].includes('300ML, 500ML'));assert.equal(V({nome:'Mista',tamanho:'G',borda:'cheddar'}).total,3800);assert.equal(V({nome:'Mista',tamanho:'G',segundoSabor:'Doce'}).erros.length,1)}finally{globalThis.CARDAPIO=antes}});
await t('código Pix igual ao exemplo do manual do Banco Central',()=>{
  assert.equal(Bot.codigoPix({chave:'123e4567-e12b-12d1-a456-426655440000',nome:'Fulano de Tal',cidade:'BRASILIA'}),'00020126580014br.gov.bcb.pix0136123e4567-e12b-12d1-a456-4266554400005204000053039865802BR5913Fulano de Tal6008BRASILIA62070503***63041D3D');
  const c=Bot.codigoPix({chave:'loja@exemplo.com',valor:3250,nome:'Pizzaria São João do Sertão Grande'});assert(c.includes('540532.50'));assert(c.includes('5925Pizzaria Sao Joao do Sert'));
  for(const valor of [0,-1,1.5,NaN,null])assert.equal(Bot.codigoPix({chave:'loja@exemplo.com',valor}),'')});
await t('chave Pix: aceita os formatos certos e recusa os duvidosos',()=>{const k=Bot.chavePix;
  assert.equal(k('(88) 99999-0000'),'+5588999990000');assert.equal(k('+55 88 99999-0000'),'+5588999990000');assert.equal(k('88999991234'),'+5588999991234');assert.equal(k('5588999990000'),'+5588999990000');
  assert.equal(k('529.982.247-25'),'52998224725');assert.equal(k('52998224725'),'52998224725');assert.equal(k('11.222.333/0001-81'),'11222333000181');assert.equal(k('12.ABC.345/01DE-35'),'12ABC34501DE35');
  assert.equal(k('Loja@Exemplo.com'),'loja@exemplo.com');
  for(const x of ['','chave-teste','loja@pix','529.982.247-26','111.111.111-11','11222333000180','88999990000 (Ana)','88999990079'])assert.equal(k(x),'',x)});
const PIX={pix:'loja@exemplo.com'},codigos=c=>c.msgs.filter(m=>m.tipo==='pix').map(m=>m.texto);
const diz=async(c,texto,...r)=>{c.msgs.push({de:'cliente',texto});await responder(c,PIX,fila(...r))};
await t('cobrança: código sozinho, com o total, só depois do sim',async()=>{const c=conv('quero');await responder(c,PIX,fila(R()));assert.equal(codigos(c).length,0);
  await diz(c,'sim',R({clienteConfirmou:true}));assert.equal(c.msgs.at(-1).texto,Bot.codigoPix({chave:PIX.pix,valor:4000}));assert(c.msgs.at(-2).texto.includes('R$ 40,00'));
  await diz(c,'ok',R({resposta:'De nada!',clienteConfirmou:true}));assert.equal(codigos(c).length,1);
  await diz(c,'já fiz o pix',R({resposta:'Vou conferir!'}));assert.equal(codigos(c).length,1);
  await diz(c,'manda o código de novo',R({resposta:'Aqui:'}));assert.equal(codigos(c).length,2);
  await diz(c,'põe mais uma',R({pedido:P({itens:[{nome:'Calabresa',tamanho:'G',qtd:2}]})}));assert.equal(codigos(c).length,3);assert.equal(codigos(c).at(-1),Bot.codigoPix({chave:PIX.pix,valor:7100}));assert(c.msgs.at(-2).texto.includes('não pague este'));
  await diz(c,'vou no dinheiro',R({clienteConfirmou:true,pedido:P({pagamento:'dinheiro',trocoPara:0,itens:[{nome:'Calabresa',tamanho:'G',qtd:2}]})}));assert.equal(codigos(c).length,3);assert(c.msgs.at(-1).texto.includes('desconsiderar'))});
await t('sem Pix não há cobrança, e a IA não escreve código',async()=>{const c=conv('x'),D=o=>R({pedido:P({pagamento:'dinheiro',trocoPara:0}),...o});await responder(c,PIX,fila(D()));await diz(c,'sim',D({clienteConfirmou:true}));assert.equal(codigos(c).length,0);
  const d=conv('x'),f=fila(R({resposta:'00020126 br.gov.bcb.pix'}),R({resposta:'Veja:'}));await responder(d,PIX,f);assert.equal(f.n,2);assert(!d.msgs.at(-1).texto.includes('bcb'))});
await t('mensagem simples responde na hora, sem a IA',async()=>{
  const usa=async(c,cfg={},r=R({resposta:'da IA',pedido:c.pedido}))=>{const f=fila(r,r);await responder(c,cfg,f);return f.n};
  const aberto={hora:'19:00',dia:'sexta-feira'};
  for(const x of ['oi','Boa noite!','olá, tudo bem?','cardápio','Boa noite, me manda o cardápio por favor','tem cardápio?','quanto é o bauru?','quanto custa o x-egg'])assert.equal(await usa(conv(x)),0,x);
  for(const x of ['estão abertos?','qual o horário de vocês?'])assert.equal(await usa(conv(x),aberto),0,x);
  const p=conv('quanto é o x-egg?');await usa(p);assert(p.msgs.at(-1).texto.includes('R$ '));
  assert(await usa(conv('estão abertos?'),{...aberto,extra:'- Hoje fecha às 20h'})>0);assert.equal(await usa(conv('estão abertos?'),{...aberto,extra:'- música ao vivo'}),0);
  for(const x of ['oi quero uma calabresa g','cardápio de pizzas','quanto é a calabresa?','quanto é a calabresa g e o bauru','quanto é a entrega?','quanto é a pizza','boa noite, tem pastel?','manda o cardápio e 2 bauru','sim','pix'])assert(await usa(conv(x))>0,x);
  assert(await usa(conv('oi'),{hora:'15:00',dia:'sexta-feira'})>0);assert(await usa(conv('quanto é o bauru?'),{falta:'bauru'})>0);
  const o=conv('oi');await usa(o);o.msgs.push({de:'cliente',texto:'boa noite'});assert.equal(await usa(o),0);assert(!o.msgs.at(-1).texto.includes('Boa noite')&&!o.msgs.at(-1).texto.includes('Que bom'));o.msgs.push({de:'cliente',texto:'tudo bem?'});assert(await usa(o)>0);const q=conv('Oi, quero fazer um pedido');assert.equal(await usa(q),0);assert(/pedido|querer/.test(q.msgs.at(-1).texto))});
await t('adicional que ninguém pediu não é cobrado',async()=>{
  const m=(...a)=>P({itens:[{nome:'Mista',tamanho:'G',qtd:1,borda:'cheddar'},...a.map(nome=>({nome,categoria:'Adicionais',qtd:1}))]});
  const c=conv('uma mista grande','e coloca borda de cheddar'),f=fila(R({pedido:m('Bacon')}),R({pedido:m()}));await responder(c,{},f);assert.equal(f.n,2);assert(!c.msgs.at(-1).texto.includes('Bacon'));assert.equal(c.pedido.itens.length,1);
  for(const [fala,nome] of [['mista com bacon','Bacon'],['põe beicon','Bacon'],['com catupiri a mais','Catupiry'],['mais 2 ovos','Ovo'],['extra de mussarela','Queijo'],['com carne a mais','Carne de sol'],['batata palha','Batata palha']]){const d=conv(fala),g=fila(R({pedido:m(nome)}));await responder(d,{},g);assert.equal(g.n,1,fala);assert.equal(d.pedido.itens.length,2)}
  const e=conv('uma mista');e.msgs.push({de:'bot',texto:'Quer pôr bacon?'},{de:'cliente',texto:'quero'});const h=fila(R({pedido:m('Bacon')}));await responder(e,{},h);assert.equal(h.n,1)});
await t('adicional que já é item sai da observação',async()=>{
  const x=(obs,o='',...mais)=>P({itens:[{nome:'X-Burguer',qtd:1,obs},{nome:'Ovo',categoria:'Adicionais',qtd:1,obs:o},...mais]});
  for(const [p,fica] of [[x('com mais um ovo','no X-Burguer'),''],[x('sem salada, ovo a mais'),'sem salada'],[x('sem ovo'),'sem ovo'],[x('ovo bem passado'),'ovo bem passado'],[x('com ovo','',{nome:'Bauru',qtd:1}),'com ovo']]){const c=conv('x-burg com mais um ovo');await responder(c,{},fila(R({pedido:p})));assert.equal(c.pedido.itens[0].obs,fica);assert.equal(c.pedido.itens[1].nome,'Ovo')}});
await t('"sim" fecha com a comanda mostrada, sem a IA mexer no pedido',async()=>{
  const x=()=>P({itens:[{nome:'X-Burguer',qtd:1},{nome:'Ovo',categoria:'Adicionais',qtd:1,obs:'no X-Burguer'},{nome:'Bauru',qtd:1}]}),abre=async resposta=>{const c=conv('um x-burg com ovo a mais e um bauru');await responder(c,{},fila(R({pedido:x(),resposta})));c.msgs.push({de:'cliente',texto:'sim'});return c};
  for(const a of ['Confere se tá certinho?','Confirma o pedido?\n\n[[COMANDA]]\n\nTudo certo?','Anotei!','Confere se tá tudo certo pra eu fechar sua\n\n[[COMANDA]]\n\n?','Deixa eu conferir seu pedido aqui, viu?\n\n[[COMANDA]]','Deixa eu anotar aqui então, viu?\n\n[[COMANDA]]\n\nComo é no Pix, pode mandar o comprovante aqui.']){const c=await abre(a),f=fila();await responder(c,{},f);assert.equal(f.n,0,a);assert.equal(c.estado,'conferir',a);assert.equal(c.pedido.itens.length,3)}
  const c=await abre('Anotei!');c.msgs.at(-1).texto='demora?';await responder(c,{},fila(R({pedido:x(),resposta:'Até 60 minutos, viu?'})));assert(c.msgs.at(-1).texto.endsWith('Posso confirmar o pedido?'));c.msgs.push({de:'cliente',texto:'sim'});const z=fila();await responder(c,{},z);assert.equal(z.n,0);assert.equal(c.estado,'conferir');
  for(const a of ['[[COMANDA]]\n\nTudo certo? Quer uma bebida?','[[COMANDA]]\n\nQuer colocar borda?','Confere aí?\n\n[[COMANDA]]\n\nVai querer borda de cheddar?']){const c=await abre(a),f=fila(R({pedido:x(),resposta:'Qual?'}));await responder(c,{},f);assert.equal(f.n,1,a);assert.equal(c.estado,'bot',a)}});
await t('"sim, manda logo" fecha; observação só muda se o cliente pedir',async()=>{
  const x=(o,oi='')=>P({itens:[{nome:'X-Burguer',qtd:1,obs:oi},{nome:'Ovo',categoria:'Adicionais',qtd:1,obs:o},{nome:'Bauru',qtd:1}]}),abre=async()=>{const c=conv('um x-burg com ovo a mais e um bauru');await responder(c,{},fila(R({pedido:x('no X-Burguer'),resposta:'Anotei!'})));return c};
  for(const fala of ['sim, manda logo','isso, obrigado','pode mandar, por favor','sim pode fazer']){const c=await abre(),f=fila();c.msgs.push({de:'cliente',texto:fala});await responder(c,{},f);assert.equal(f.n,0,fala);assert.equal(c.estado,'conferir',fala)}
  const c=await abre();c.msgs.push({de:'cliente',texto:'sim, tô cheio de fome'});await responder(c,{},fila(R({pedido:x(''),clienteConfirmou:true})));assert.equal(c.estado,'conferir');assert.equal(c.pedido.itens[1].obs,'no X-Burguer');
  for(const [fala,obs] of [['sim, mas sem cebola','sem cebola'],['sim, capricha no molho','caprichar no molho']]){const d=await abre();d.msgs.push({de:'cliente',texto:fala});await responder(d,{},fila(R({pedido:x('no X-Burguer',obs),clienteConfirmou:true})));assert.equal(d.estado,'conferir',fala);assert.equal(d.pedido.itens[0].obs,obs)}
  for(const fala of ['sim, manda uma coca','sim, manda mais um']){const d=await abre(),f=fila(R({pedido:x('no X-Burguer')}));d.msgs.push({de:'cliente',texto:fala});await responder(d,{},f);assert.equal(f.n,1,fala)}});
await t('no Bôto, só vale o lado da pista que o cliente disse',async()=>{
  const b=bairro=>P({bairro}),ATE='Bôto, até a pista',APOS='Bôto, após a pista (só de dia)';
  const c=conv('uma calabresa G, rua A 10, no Bôto, pix');await responder(c,{},fila(R({pedido:b(ATE),resposta:'Fica até a pista ou depois dela?'})));assert(!c.msgs.at(-1).texto.includes('Seu pedido'));assert.equal(c.pedido.bairro,'');
  c.msgs.push({de:'cliente',texto:'sim'});await responder(c,{},fila(R({pedido:b(ATE),resposta:'Certo!',clienteConfirmou:true})));assert.equal(c.estado,'bot');assert.equal(c.msgs.at(-1).texto,'No Bôto, a entrega muda depois da pista. Você mora *antes* ou *depois* da pista?');
  c.msgs.push({de:'cliente',texto:'depois'});await responder(c,{},fila(R({pedido:b(APOS)})));assert.equal(c.pedido.bairro,APOS);assert(!c.msgs.at(-1).texto.includes('só de dia'));assert(c.msgs.at(-1).texto.includes('Seu pedido'));
  const d=conv('calabresa G, rua A 10, Bôto antes da pista, pix');await responder(d,{},fila(R({pedido:b(ATE)})));assert.equal(d.pedido.bairro,ATE);
  const g=conv('calabresa G, rua A 10, no Bôto, pix');for(let i=0;i<3;i++){await responder(g,{},fila(R({pedido:b(ATE),resposta:'É até a pista mesmo?',clienteConfirmou:true})));g.msgs.push({de:'cliente',texto:'sim'})}assert.equal(g.estado,'atendente');
  const h=conv('calabresa G, rua A 10, no Bôto, pix. demora quanto?');await responder(h,{},fila(R({pedido:b(ATE),resposta:'Até 60 minutos. Posso confirmar seu pedido?\n\nÉ até a pista mesmo?'})));assert(/^Até 60 minutos\.\n\nNo Bôto/.test(h.msgs.at(-1).texto));
  const e=conv('calabresa G no pix');await responder(e,{cadastro:'Rua A, 10, bairro '+ATE},fila(R({pedido:b(ATE)})));assert.equal(e.pedido.bairro,ATE)});
await t('"vou pegar" é retirada: não pede endereço, pede o nome',async()=>{
  const G=()=>P({tipo:'entrega',cliente:'',endereco:'',bairro:'',pagamento:null});
  for(const fala of ['Quero uma pizza  de calabresa, vou pegar','calabresa G, passo aí pra pegar','calabresa G. vou buscar','calabresa G, retiro no local','calabresa G, meu marido vai buscar','calabresa G, eu pego aí','calabresa G, retirada','calabresa G, vou pegar às 20h','calabresa G e vou passar aí pra buscar','calabresa G, vou pegar no balcão','calabresa G, eu mesma pego','calabresa G, passo já já pra pegar','calabresa G, pode deixar que eu busco']){
    const c=conv(fala),f=fila(R({pedido:G(),resposta:'Tamanho G anotado! 🍕\n\nAgora só preciso do seu endereço e como você prefere pagar (pix, cartão ou dinheiro).'}));await responder(c,{},f);const x=c.msgs.at(-1).texto;
    assert.equal(c.pedido.tipo,'retirada',fala);assert.equal(f.n,1);assert(!/endereço|entrega/i.test(x),x);assert(/nome/.test(x)&&!/pagar|pix/i.test(x)&&x.includes('R$ 31,00'),x)}
  for(const fala of ['vou pegar uma calabresa G','quero pegar uma calabresa G','vou querer uma calabresa','não vou buscar, manda pra rua A 10','vocês vêm buscar?','vou pegar, aliás, manda entregar na rua A','vou retirar a cebola','eu pego um x-egg','quero buscar uma pizza','vou pegar o cartão']){const c=conv(fala);await responder(c,{},fila(R({pedido:G(),resposta:'Qual o endereço?'})));assert.equal(c.pedido.tipo,'entrega',fala)}
  const d=conv('calabresa G, vou pegar, pix');await responder(d,{cadastro:'Rua A, 10, bairro Centro'},fila(R({pedido:P({cliente:''}),resposta:'Qual seu nome?'})));assert.equal(d.pedido.tipo,'retirada');assert.equal(d.pedido.endereco,'');
  d.msgs.push({de:'cliente',texto:'Ana'});await responder(d,{},fila(R({pedido:P({tipo:'retirada',endereco:'',bairro:''}),resposta:'Anotei!'})));assert(d.msgs.at(-1).texto.includes('Retirada na pizzaria, em nome de Ana'));assert(d.msgs.at(-1).texto.includes('R$ 31,00'));
  const e=conv('vou pegar');await responder(e,{},fila(R({pedido:G()})));e.msgs.push({de:'cliente',texto:'mudei de ideia, rua A 10, pix'});await responder(e,{},fila(R({pedido:P()})));assert.equal(e.pedido.tipo,'entrega')});
await t('muda de retirada para entrega mesmo sem a IA mandar o tipo',async()=>{
  const abre=async()=>{const c=conv('uma calabresa G, vou buscar');await responder(c,{},fila(R({pedido:P({tipo:'retirada',cliente:'',endereco:'',bairro:'',pagamento:null})})));assert.equal(c.pedido.tipo,'retirada');return c};
  for(const [fala,novo] of [['mudei de ideia, entrega na rua 9 120, pix',{endereco:'Rua 9, 120',pagamento:'pix'}],['melhor mandar: rua 9 120, pix',{endereco:'Rua 9, 120',pagamento:'pix'}]]){const c=await abre();c.msgs.push({de:'cliente',texto:fala});await responder(c,{},fila({resposta:'Confere?',pedido:novo,clienteConfirmou:false,atendente:null}));assert.equal(c.pedido.tipo,'entrega',fala);const x=c.msgs.at(-1).texto;assert(x.includes('R$ 32,00')&&!/retirada/.test(x),x)}
  for(const fala of ['não precisa de entrega','vocês fazem entrega?','Ana, pix']){const c=await abre();c.msgs.push({de:'cliente',texto:fala});await responder(c,{},fila({resposta:'Certo.',pedido:{},clienteConfirmou:false,atendente:null}));assert.equal(c.pedido.tipo,'retirada',fala)}});
await t('na retirada, paga quando vier buscar',async()=>{
  const p=(o={})=>P({tipo:'retirada',endereco:'',bairro:'',pagamento:null,...o}),abre=async(fala='calabresa G, vou pegar, Ana',o={},resposta='Anotei! Como vai ser o pagamento?')=>{const c=conv(fala);await responder(c,{pix:'x',cartao:'1,00'},fila(R({pedido:p(o),resposta,resumo:undefined})));return c},diz=async(c,texto,...rs)=>{c.msgs.push({de:'cliente',texto});const f=fila(...rs);await responder(c,{pix:'x'},f);return f.n};
  for(const r of ['Anotei! Como vai ser o pagamento?','Confere:\n\n[[COMANDA]]\n\nVai pagar no Pix, cartão ou dinheiro?']){const a=await abre(undefined,{},r),x=a.msgs.at(-1).texto;assert(x.includes('Pagamento na retirada')&&x.includes('quando vier buscar')&&!/cartão ou dinheiro|vai ser o pagamento/.test(x),x);
    assert.equal(await diz(a,'sim'),0);assert.equal(a.estado,'conferir');assert.equal(a.pedido.pagamento,null);assert(a.msgs.at(-1).texto.includes('paga quando vier'));assert(!/Chave Pix/.test(a.msgs.at(-1).texto));assert(a.resumo.includes('Paga na retirada'))}
  const b=await abre();assert.equal(await diz(b,'pix'),0);assert.equal(b.pedido.pagamento,'pix');assert(b.msgs.at(-1).texto.includes('Pix'));
  const d=await abre('calabresa G, vou pegar, Ana, pago no pix quando for buscar',{pagamento:'pix'});assert.equal(d.pedido.pagamento,null);
  const e=await abre('calabresa G, vou pegar, Ana, no cartão',{pagamento:'credito'},'Anotei!');assert(e.msgs.at(-1).texto.includes('R$ 32,00'));assert(e.msgs.at(-1).texto.includes('Cartão de crédito, na retirada'));
  const g=await abre('calabresa G, vou pegar, Ana, em dinheiro',{pagamento:'dinheiro'},'Anotei!');assert(validar(g.pedido,{}).completo);
  assert(!validar(P({pagamento:null}),{}).completo);assert(!validar(P({pagamento:'dinheiro'}),{}).completo)});
await t('pergunta o pagamento uma vez só',async()=>{
  const c=conv('x');await responder(c,{},fila(R({pedido:P({pagamento:null}),resposta:'Nome anotado, Ana!\n\nComo você vai fazer o pagamento? Pode ser no Pix, cartão ou dinheiro.'})));const x=c.msgs.at(-1).texto;assert(x.startsWith('Nome anotado, Ana!'));assert.equal(x.match(/Pix/g).length,1,x)});
await t('adicional que era item não vira observação de graça',async()=>{
  const x=(o,...a)=>P({itens:[{nome:'X-Burguer',qtd:1,obs:o},...a,{nome:'Bauru',qtd:1}]}),ovo={nome:'Ovo',categoria:'Adicionais',qtd:1,obs:'no X-Burguer'};
  const c=conv('x-burg com ovo e um bauru');await responder(c,{},fila(R({pedido:x('',ovo)})));c.msgs.push({de:'cliente',texto:'sim, tô cheio de fome'});const f=fila(R({pedido:x('com ovo')}),R({pedido:x('',ovo),clienteConfirmou:true}));await responder(c,{},f);assert.equal(f.n,2);assert.equal(c.pedido.itens.length,3);
  const d=conv('x-burg com ovo e um bauru');await responder(d,{},fila(R({pedido:x('',ovo)})));d.msgs.push({de:'cliente',texto:'tira o ovo'});const g=fila(R({pedido:x('sem ovo')}));await responder(d,{},g);assert.equal(g.n,1);assert.equal(d.pedido.itens.length,2)});
await t('uma confirmação só: sem repetir o que o cliente já disse, e o lembrete sai uma vez',async()=>{
  for(const r of ['Só me confirma se o pagamento vai ser por Pix mesmo?','Só para confirmar, o endereço é na Rua A, 10, tá certo?','Vou confirmar o pedido abaixo, tá certo?','Anotei!\n\n[[COMANDA]]\n\nSó me confirma se o endereço é esse mesmo, por favor?','Confere o seu pedido abaixo?\n\n[[COMANDA]]','[[COMANDA]]\n\nTá certo? Quer mais alguma coisa?']){const c=conv('x');await responder(c,{},fila(R({resposta:r})));const x=c.msgs.at(-1).texto;assert.equal(x.match(/\?/g).length,1,x);assert(x.endsWith('Tudo certo?'),x)}
  const c=conv('x');await responder(c,{},fila(R({resposta:'Anotei!'})));const diz=async(f,r)=>{c.msgs.push({de:'cliente',texto:f});await responder(c,{},fila(R({resposta:r})));return c.msgs.at(-1).texto};
  assert.equal(await diz('demora?','Até 60 minutos.'),'Até 60 minutos.\n\nPosso confirmar o pedido?');assert.equal(await diz('e tem refrigerante?','Tem sim!'),'Tem sim!')});
await t('obrigado não fecha; aceita cartão não troca o pagamento; mudança fecha mesmo com pergunta repetida da IA',async()=>{
  const b=[{nome:'Bauru',qtd:2}],e={cliente:'',endereco:'Rua 9, 120',bairro:'Residencial Raquel de Queiroz',itens:b},abre=async(r='Anotei!')=>{const c=conv('2 bauru, rua 9 120, pix');await responder(c,{cartao:'1,00'},fila(R({pedido:P(e),resposta:r})));return c};
  const diz=async(c,f,o)=>{c.msgs.push({de:'cliente',texto:f});await responder(c,{cartao:'1,00'},fila(R({pedido:P(e),...o}),R({pedido:P(e),...o})));return c.msgs.at(-1).texto};
  const jeito=await abre('Anotei! [[COMANDA]] O preparo só começa depois do comprovante, tá bom?');assert(jeito.msgs.at(-1).texto.endsWith('Tudo certo?'));
  const a=await abre();assert.equal(await diz(a,'obrigado',{resposta:'De nada!',clienteConfirmou:true}),'De nada!\n\nPosso confirmar o pedido?');assert.equal(a.estado,'bot');await diz(a,'sim',{clienteConfirmou:true});assert.equal(a.estado,'conferir');
  const c=await abre();assert.equal(await diz(c,'demora quanto?',{resposta:'Até 60 minutos.\n\nPodemos confirmar o pedido?'}),'Até 60 minutos.\n\nPodemos confirmar o pedido?');
  assert.equal(await diz(c,'aceita cartão?',{resposta:'Aceitamos sim! Tem R$ 1,00 da maquininha. [[COMANDA]] Tudo certo?',pedido:P({...e,pagamento:'cartao'})}),'Aceitamos sim! Tem R$ 1,00 da maquininha.');assert.equal(c.pedido.pagamento,'pix');assert.equal(c.estado,'bot');
  await diz(c,'então pode ser no cartão',{pedido:P({...e,pagamento:'cartao'})});assert.equal(c.estado,'conferir');assert.equal(Bot.validar(c.pedido,{cartao:'1,00'}).total,2600);
  const d=await abre();await diz(d,'vou buscar aí, meu nome é Ana',{resposta:'Tudo bem, Ana! O pagamento continua no Pix?',pedido:P({tipo:'retirada',endereco:'',bairro:'',itens:b})});assert.equal(d.estado,'conferir');
  const pix=await abre('Anotei! O sistema vai te mandar o valor e a chave Pix agora. Aí é só mandar o comprovante depois que eu te aviso.');assert(/^Anotei!\n\n\*Seu pedido/.test(pix.msgs.at(-1).texto)&&pix.msgs.at(-1).texto.endsWith('Tudo certo?'));
  const g=await abre();await diz(g,'vou buscar aí, meu nome é Ana',{resposta:'Ah, vai buscar sim? Anotei seu nome aqui, Ana.',pedido:P({tipo:'retirada',endereco:'',bairro:'',itens:b})});assert.equal(g.estado,'conferir');
  for(const q of ['Ah, vai buscar aí? Tá certo, Ana!','Certo, Ana! Pode ser assim?']){const k=await abre();await diz(k,'vou buscar aí, meu nome é Ana',{resposta:q,pedido:P({tipo:'retirada',endereco:'',bairro:'',itens:b})});assert.equal(k.estado,'conferir',q)}
  const n2=await abre('Anotei! [[COMANDA]] O sistema vai te mandar o valor e a chave Pix agora, aí é só mandar o comprovante. Tudo certo?');assert(!n2.msgs.at(-1).texto.includes('sistema'));
  const n3=await abre('Anotei! [[COMANDA]] O sistema vai te mandar o valor e a chave Pix agora, tá certo?');assert(!n3.msgs.at(-1).texto.includes('sistema')&&n3.msgs.at(-1).texto.endsWith('Tudo certo?'));
  const ft=conv('tem pastel de calabresa?');await responder(ft,{},fila(R({resposta:'Tem o Residencial! [[CARDAPIO:pizzas]]',pedido:P({itens:[]})})));assert.deepEqual(ft.msgs.find(m=>m.fotos)?.fotos,['pasteis']);
  const h=await abre('🍕\n\n[[COMANDA]]\n\nO preparo só começa depois que o comprovante chegar, tá certo?\n\nTudo certo?');assert(h.msgs.at(-1).texto.startsWith('*Seu pedido*')&&h.msgs.at(-1).texto.endsWith('comprovante chegar.\n\nTudo certo?'),h.msgs.at(-1).texto);
  assert.equal(await diz(h,'obrigado',{resposta:'De nada! Já estou passando o pedido para a cozinha. 🍕 Podemos seguir com o pedido?'}),'De nada!\n\nPosso confirmar o pedido?')});
{
const b=q=>[{nome:'Bauru',qtd:q}],E={cliente:'',endereco:'Rua 9, 120',bairro:'Residencial Raquel de Queiroz'},K={cartao:'1,00',...PIX};
const pronto=(min=5,o={})=>{const c=conv('2 bauru, rua 9 120, pix');c.msgs.push({de:'bot',texto:'Pedido confirmado, já estamos preparando! 🍕'});return Object.assign(c,{estado:'cozinha',confirmado:Date.now()-min*6e4,numero:7,cobrado:'x',pedido:P({...E,itens:b(2),...o})})};
const diz=async(c,f,o)=>{const q=o===undefined?fila():fila(R({pedido:c.pedido,...o}),R({pedido:c.pedido,...o}));c.msgs.push({de:'cliente',...(typeof f==='string'?{texto:f}:f)});const n=c.msgs.length;await responder(c,K,q);return Object.assign(new String(c.msgs.slice(n).map(m=>m.texto).join('|')),{n:q.n})};
await t('depois do pedido confirmado o bot continua, sem chamar ninguém',async()=>{
  for(const [f,min,y] of [['obrigado',5,'Por nada'],['ok',90,'Combinado'],['demora muito?',20,'até 60 minutos'],['já saiu?',10,'avisa por aqui'],['boa tarde',10,'já foi confirmado'],['já paguei',5,'confere o comprovante'],[{texto:'[Imagem]',midia:{id:'1'}},5,'Recebi'],['manda o pix de novo',5,Bot.codigoPix({chave:PIX.pix,valor:2500})]]){const c=pronto(min),x=await diz(c,f);assert(x.includes(y),x);assert.equal(c.estado,'cozinha',f);assert.equal(x.n,0)}
  const c=pronto(),x=await diz(c,'vocês abrem amanhã?',{resposta:'Abrimos sim, das 17h30 às 22h. [[COMANDA]] Posso confirmar o pedido?'});assert.equal(String(x),'Abrimos sim, das 17h30 às 22h.');assert.equal(c.estado,'cozinha');
  const d=pronto(),y=await diz(d,'aceita cartão?',{resposta:'Aceitamos sim!',pedido:P({...E,itens:b(2),pagamento:'cartao'})});assert.equal(String(y),'Aceitamos sim! No cartão tem só uma taxa da maquininha de R$ 1,00 por pedido.');assert.equal(d.pedido.pagamento,'pix');assert.equal(d.estado,'cozinha')});
await t('depois do pedido confirmado: problema, cancelar, pessoa e atraso chamam alguém',async()=>{
  for(const [f,min] of [['veio errado',40],['faltou o refrigerante',50],['chegou tudo frio',50],['quero cancelar o pedido',3],['quero falar com alguém',3],['me arruma um desconto?',5],['cadê meu pedido?',75],['ainda não chegou',80]]){const c=pronto(min),x=await diz(c,f);assert.equal(c.estado,'atendente',f);assert(/uma pessoa/.test(x),x)}
  const c=pronto();await diz(c,'tenho alergia a ovo, tem ovo?',{resposta:'x'});assert.equal(c.estado,'atendente')});
await t('muito depois, "boa tarde" ou um item é outro pedido, sem os itens do anterior',async()=>{
  const c=pronto(86),x=await diz(c,'boa tarde');assert(/^Oi|^Boa/.test(x)&&!x.includes('confirmado'),x);assert.equal(c.estado,'bot');assert.equal(c.outro,'novo');assert.equal(c.pedido.itens.length,0);assert.equal(c.pedido.endereco,'Rua 9, 120');assert.equal(c.msgs.length,4);
  delete c.outro;let vi;c.msgs.push({de:'cliente',texto:'uma calabresa G, pix'});await responder(c,K,async t=>{vi=JSON.stringify(t.slice(1));return R({resposta:'Anotei!',pedido:P({...E,itens:[{nome:'Calabresa',tamanho:'G',qtd:1}]})})});assert(!/2 bauru/i.test(vi)&&/boa tarde/.test(vi));assert(c.msgs.at(-1).texto.endsWith('Tudo certo?'));assert.equal(c.msgs[0].texto,'2 bauru, rua 9 120, pix');
  const d=pronto(10);await diz(d,'quero fazer outro pedido, um bauru',{resposta:'Anotei!',pedido:P({...E,itens:b(1)})});assert.equal(d.outro,'novo');assert.equal(d.pedido.itens[0].qtd,1);assert(!d.altera)});
await t('mudança em pedido confirmado: a equipe confere, sem prometer, e o Pix cobra só a diferença',async()=>{
  const c=pronto(),x=await diz(c,'põe mais um bauru',{resposta:'Certo!',pedido:P({...E,itens:b(3)})});assert.equal(c.estado,'conferir');assert.equal(c.outro,'mudanca');assert(x.includes('R$ 37,00')&&x.includes('se ainda dá tempo')&&x.includes('só a diferença')&&!x.includes('br.gov.bcb'),x);
  assert.equal(c.altera.total,2500);const m=Bot.mudancaAceita(c,K);assert(m[0].texto.includes('R$ 12,00'));assert.equal(m[1].texto,Bot.codigoPix({chave:PIX.pix,valor:1200}));assert(!c.altera);assert.equal(c.valorPix,1200);
  const d=pronto();await diz(d,'tira um bauru',{pedido:P({...E,itens:b(1)})});assert.equal(d.estado,'conferir');const n=Bot.mudancaAceita(d,K);assert.equal(n.length,1);assert(n[0].texto.includes('diferença de R$ 12,00'));
  const e=pronto(5,{pagamento:'dinheiro',trocoPara:0});await diz(e,'é na rua 9 130',{pedido:P({...E,endereco:'Rua 9, 130',pagamento:'dinheiro',trocoPara:0,itens:b(2)})});assert.equal(e.estado,'conferir');assert.equal(Bot.mudancaAceita(e,K).length,1);
  const f=pronto(),y=await diz(f,'dá tempo de colocar mais um bauru?',{resposta:'Vou ver!',pedido:P({...E,itens:b(3)})});assert.equal(f.estado,'bot');assert(y.startsWith('Posso pedir essa mudança para a equipe')&&y.endsWith('Tudo certo?')&&!y.includes('Vou ver'),y);assert((await diz(f,'sim',{clienteConfirmou:true})).includes('se ainda dá tempo'));assert.equal(f.estado,'conferir');
  const g=pronto();await diz(g,'dá tempo de colocar mais um bauru?',{resposta:'Vou ver!',pedido:P({...E,itens:b(3)})});await diz(g,'deixa pra lá');assert.equal(g.estado,'cozinha');assert.equal(g.pedido.itens[0].qtd,2);
  const k=pronto(),z=await diz(k,'quero mudar pra cartão',{pedido:P({...E,itens:b(2),pagamento:'cartao'})});assert(z.includes('Pagamento: cartão')&&z.includes('Se ainda não pagou o Pix')&&!z.includes('ficou assim'),z);
  const l=pronto();assert((await diz(l,'é na rua 9 130',{pedido:P({...E,endereco:'Rua 9, 130',itens:b(2)})})).includes('continua *R$ 25,00'));
  const o=conv('x-egg com bacon a mais'),eg={nome:'X-Egg',qtd:1},bc={nome:'Bacon',categoria:'Adicionais',qtd:1};await responder(o,{},fila(R({pedido:P({itens:[eg,{...bc,obs:'no X-Egg'}]})})));await diz(o,'e uma coca de 1 litro',{pedido:P({itens:[eg,bc,{nome:'Bauru',qtd:1}]})});assert.equal(o.pedido.itens[1].obs,'no X-Egg');
  const h=pronto();await diz(h,'cancela um bauru',{pedido:P({...E,itens:b(1)})});assert.equal(h.estado,'conferir');
  const i=pronto();await diz(i,'coloquei o endereço errado, é rua 9 130',{pedido:P({...E,endereco:'Rua 9, 130',itens:b(2)})});assert.equal(i.estado,'conferir')});
}
await t('situação do pedido vem da comanda',async()=>{
  const ped=(situacao,min=10,o={})=>({numero:7,tipo:'entrega',situacao,criado:Date.now()-min*6e4,...o}),vai=async(f,lista,estado='bot')=>{const c=conv(f);c.estado=estado;c.confirmado=Date.now();assert(Bot.querSituacao(c),f);c.situacao=lista;const q=fila();await responder(c,{},q);assert.equal(q.n,0);return[c.msgs.at(-1).texto,c.estado]};
  for(const [f,l,y,e] of [['já saiu?',[ped('preparando')],'sendo preparado','bot'],['cadê meu pedido?',[ped('saiuEntrega',50)],'já saiu para entrega','bot'],['meu pedido já tá pronto?',[ped('pronto',20,{tipo:'retirada'})],'pode vir buscar','bot'],['cadê meu pedido?',[ped('aberto')],'com a equipe','bot'],
    ['cadê meu pedido?',[ped('preparando',75)],'Desculpa a demora','atendente'],['cadê meu pedido?',[ped('finalizado')],'já entregue','atendente'],['cadê meu pedido?',[ped('cancelado')],'cancelado','atendente'],['cadê meu pedido?',[],'Não achei','atendente'],['cadê meu pedido?',[ped('preparando',10,{numero:9}),ped('saiuEntrega',40),ped('cancelado')],'O pedido nº 7 já saiu','bot']]){const [x,z]=await vai(f,l);assert(x.includes(y),x);assert.equal(z,e,x)}
  assert.equal((await vai('demora muito?',[ped('preparando')],'cozinha'))[1],'cozinha');
  for(const f of ['quero uma calabresa G, demora?','demora quanto a entrega?','oi','meu pedido veio errado','quero cancelar meu pedido'])assert(!Bot.querSituacao(conv(f)),f)});
await t('faltou item: avisa a cozinha, pergunta qual quando não dá para saber, e não confunde com outra coisa',async()=>{
  const I=[{qtd:1,nome:'Calabresa (G)',categoria:'Pizzas'},{qtd:1,nome:'1/2 Frango + 1/2 Mista (G)',categoria:'Pizzas'},{qtd:2,nome:'Coca-Cola 1 litro',categoria:'Bebidas'}];
  const ped=(situacao='saiuEntrega',o={})=>({id:'wa-1',numero:7,tipo:'entrega',estado:'confirmado',situacao,criado:Date.now()-20*6e4,itens:I,...o});
  const diz=async(c,f,l=[ped()])=>{if(c.msgs.at(-1).texto!==f)c.msgs.push({de:'cliente',texto:f});assert(Bot.querSituacao(c),f);c.situacao=l;const q=fila();await responder(c,{},q);assert.equal(q.n,0,f);delete c.situacao;return c.msgs.at(-1).texto};
  const nova=(f,estado='bot')=>Object.assign(conv(f),{estado,confirmado:Date.now()-20*6e4});
  for(const [f,...itens] of [['boa noite, faltou a coca no meu pedido',I[2]],['faltou o refrigerante',I[2]],['a pizza chegou mas não veio a coca',I[2]],['a coca não veio, só a pizza',I[2]],['veio sem o refri',I[2]],['faltou a calabresa e a coca',I[0],I[2]],['esqueceram de mandar a pizza de frango',I[1]],['faltaram as pizzas',I[0],I[1]],['minha coca faltou',I[2]],['faltou o ketchup']])
    for(const e of ['bot','cozinha']){const c=nova(f,e),x=await diz(c,f);assert.equal(c.estado,'atendente',f);assert(x.includes('avisar a cozinha')&&x.includes('uma pessoa'),x);assert.deepEqual(c.avisoCozinha.itens.map(y=>y.split(' (o pedido')[0]),itens.map(y=>y.nome),f);assert.equal(c.avisoCozinha.pedido,'wa-1');assert(c.motivo.includes('nº 7'))}
  for(const [f,y] of [['faltou um item','qual item faltou'],['faltou uma pizza','Calabresa (G) ou 1/2 Frango + 1/2 Mista (G)'],['só veio a coca','qual item faltou']]){
    const c=nova(f,'cozinha'),x=await diz(c,f);assert(x.includes(y),x);assert.equal(c.estado,'cozinha');assert(!c.avisoCozinha);
    const d=structuredClone(c);await diz(d,'a calabresa');assert.equal(d.estado,'atendente');assert.deepEqual(d.avisoCozinha.itens,['Calabresa (G)']);assert(d.avisoCozinha.fala.startsWith(f));
    const e=structuredClone(c);assert((await diz(e,'achei aqui, desculpa')).startsWith('Que bom'));assert.equal(e.estado,'cozinha');assert(!e.faltou&&!e.avisoCozinha)}
  // Sem aviso impresso: em preparo, comanda antiga, sem pedido, ingrediente, e o pedido inteiro que não chegou.
  for(const [f,l] of [['faltou a coca',[ped('preparando')]],['faltou a coca',[ped('saiuEntrega',{itens:undefined,id:undefined})]],['faltou a coca',[]],['a pizza veio sem queijo',[ped()]],['não veio minha pizza nem a coca, não veio nada',[ped('cancelado')]]]){const c=nova(f,'cozinha');await diz(c,f,l);assert(!c.avisoCozinha,f);assert.equal(c.estado,'atendente',f)}
  {const c=nova('faltou a coca');await diz(c,'faltou a coca',[ped('preparando',{criado:Date.now()-45*6e4})]);assert(c.avisoCozinha)}
  {const c=nova('faltou a coca');await diz(c,'faltou a coca',[ped('preparando',{id:'wa-2',numero:8}),ped('finalizado')]);assert.equal(c.avisoCozinha.pedido,'wa-1')}
  for(const f of ['faltou energia aí?','não mandaram o cardápio','faltou o troco','não faltou nada, obrigado','falta muito?','faltou dizer o número','faltou a coca, quero cancelar','não chegou ainda'])assert(!Bot.querSituacao(nova(f))||f==='não chegou ainda',f)});
await t('a comanda não pede para conferir duas vezes',async()=>{
  const e=conv('x');await responder(e,{},fila(R({resposta:'Confirma o pedido?'})));assert(e.msgs.at(-1).texto.includes('Total:')&&e.msgs.at(-1).texto.match(/\?/g).length===1);
  const c=conv('x');await responder(c,{},fila(R({resposta:'Confere se o pedido tá certinho?\n\n[[COMANDA]]\n\nTudo certo?'})));assert.equal(c.msgs.at(-1).texto.match(/\?/g).length,1);assert(!c.msgs.at(-1).texto.includes('Confere'));
  const d=conv('x');await responder(d,{},fila(R({resposta:'Anotei!\n\n[[COMANDA]]\n\nTudo certo?'})));assert(d.msgs.at(-1).texto.endsWith('Tudo certo?'))});
await t('misto-bacon é o sem carne, mesmo que a IA erre',async()=>{
  const X='X-Misto de bacon',S='Misto-bacon';for(const [fala,vem,fica] of [['um misto-bacon e um pepsi',X,S],['2 misto bacon',X,S],['um x-misto bacon',X,X],['um misto bacon com carne',X,X],['um misto bacon de 12 reais',X,X],['um pastel misto bacon',X,X],['um misto-bacon',S,S]]){
    const c=conv(fala);await responder(c,{},fila(R({pedido:P({itens:[{nome:vem,qtd:1}]})})));assert.equal(c.pedido.itens[0].nome,fica,fala);assert(c.msgs.at(-1).texto.includes('Total'),fala)}});
await t('alergia: texto fixo e uma pessoa, sem indicar comida',async()=>{
  for(const x of ['meu filho tem alergia a ovo, qual pizza ele pode comer?','tem algo sem glúten?','sou intolerante a lactose, quero uma mista G']){const c=conv(x),r=R({resposta:'A Mista não leva ovo, pode comer! [[CARDAPIO:pizzas]]'});await responder(c,{},fila(r,r));assert.equal(c.estado,'atendente',x);const m=c.msgs.at(-1);assert(m.texto.includes('uma pessoa da equipe')&&!m.texto.includes('Mista'));assert(!c.msgs.some(m=>m.fotos));assert(c.motivo.includes('alergia'));assert.equal(c.pedido.itens.length,1)}
  const e=conv('alergia a ovo');await responder(e,{},fila(null,R({resposta:'R$ 47,30',pedido:P({itens:[{nome:'Sushi'}]})})));assert.equal(e.estado,'atendente');assert(e.msgs.at(-1).texto.includes('ingredientes'));assert.equal(e.pedido.itens.length,0);
  const d=conv('uma mista G');await responder(d,{},fila(R()));assert.equal(d.estado,'bot')});
await t('observação que só repete o misto não muda a comanda',async()=>{
  const p=(nome,obs)=>P({itens:[{nome,qtd:1,obs}]}),c=conv('um x-misto de bacon');await responder(c,{},fila(R({pedido:p('X-Misto de bacon','')})));c.msgs.push({de:'cliente',texto:'isso, com carne'});await responder(c,{},fila(R({pedido:p('X-Misto de bacon','com carne'),clienteConfirmou:true})));assert.equal(c.estado,'conferir');
  const d=conv('um x-misto de bacon sem carne');await responder(d,{},fila(R({pedido:p('X-Misto de bacon','sem carne')})));assert.equal(d.pedido.itens[0].obs,'sem carne')});
await t('pergunta não confirma o pedido, mesmo que a IA diga que sim',async()=>{
  const abre=async()=>{const c=conv('quero');await responder(c,{},fila(R({resposta:'Anotei!'})));return c};
  const diz=async(c,texto,resposta)=>{c.msgs.push({de:'cliente',texto});const f=fila(...[1,2].map(()=>R({resposta,clienteConfirmou:true})));await responder(c,{},f);return c.msgs.at(-1).texto};
  for(const [x,y] of [['vocês já mandaram pra cozinha?','Ainda não, só vou mandar pra cozinha depois que você confirmar, viu?'],['vcs ja mandaram pra cozinha','Ainda não, só vou mandar pra cozinha depois que você confirmar.'],['demora quanto pra ficar pronto','A entrega leva até 60 minutos.'],['pode ser no pix?','Pode sim!'],['aceita cartão também?','Aceita sim.']]){
    const c=await abre(),m=await diz(c,x,y);assert.equal(c.estado,'bot',x);assert(m.startsWith(y),m);assert(/confirmar/.test(m),m);assert(!m.includes('anotado'));
    assert((await diz(c,'sim','Certo!')).includes('pedido anotado'),x);assert.equal(c.estado,'conferir')}
  const e=await abre();e.msgs.push({de:'cliente',texto:'demora quanto?'});await responder(e,{},fila(R({resposta:'Até 60 minutos, viu?'})));assert.equal(e.msgs.at(-1).texto,'Até 60 minutos, viu?\n\nPosso confirmar o pedido?');
  e.msgs.push({de:'cliente',texto:'e onde fica?'});await responder(e,{},fila(R({resposta:'No Residencial. Só falta você confirmar.'})));assert.equal(e.msgs.at(-1).texto,'No Residencial. Só falta você confirmar.');
  for(const x of ['sim','pode mandar','tá certo, pode fazer','isso mesmo, vou esperar','já pode mandar','vocês podem mandar']){const c=await abre();await diz(c,x,'Certo!');assert.equal(c.estado,'conferir',x)}
  const c=await abre();await diz(c,'sim','Certo!');const m=await diz(c,'demora muito?','Até 60 minutos.');assert.equal(c.estado,'conferir');assert(m.includes('até 60 minutos')&&m.includes('com a equipe'),m)});
await t('espera menos só quando a mensagem está completa',()=>{
  assert.deepEqual(['cardápio','quanto é o bauru?','oi','boa noite','uma calabresa g'].map(x=>Bot.completa(conv(x),{})),[true,true,false,false,false]);assert.equal(Bot.completa({...nova(),msgs:[{de:'cliente',audio:'a'}]},{}),false);
  const dep=x=>({...conv(x),estado:'cozinha',confirmado:Date.now(),pedido:P()});assert.deepEqual(['já saiu?','cadê meu pedido?','manda mais uma coca'].map(x=>Bot.completa(dep(x),{})),[true,true,false])});
await t('sim na hora só fecha logo depois da comanda',async()=>{
  const abre=async(resposta,ped=P())=>{const c=conv('quero');await responder(c,{},fila(R({resposta,pedido:ped})));return c};
  const diz=async(c,texto,r)=>{c.msgs.push({de:'cliente',texto});const f=fila(r,r);await responder(c,{},f);return f.n};
  const a=await abre('Anotei![[COMANDA]]Tudo certo?');assert.equal(await diz(a,'sim',R()),0);assert.equal(a.estado,'conferir');
  const b=await abre('Anotei![[COMANDA]]Tudo certo? Vai querer borda?');assert.equal(await diz(b,'sim',R({resposta:'Qual borda?'})),1);assert.equal(b.estado,'bot');
  const d=await abre('Anotei![[COMANDA]]Tudo certo?');assert.equal(await diz(d,'sim, mas troca por mista',R({resposta:'Troquei'})),1);assert.equal(d.estado,'bot');
  const e=await abre('Anotei![[COMANDA]]Tudo certo?');await diz(e,'demora muito?',R({resposta:'Até 60 minutos.'}));assert.equal(await diz(e,'ok',R({resposta:'Posso confirmar?'})),1);assert.equal(e.estado,'bot');
  const g=await abre('Anotei!',P({pagamento:null}));assert.equal(await diz(g,'no pix',R()),0);assert.equal(g.pedido.pagamento,'pix');assert.equal(g.estado,'conferir');
  const h=await abre('Anotei!',P({pagamento:null}));assert.equal(await diz(h,'dinheiro',R({pedido:P({pagamento:'dinheiro'}),resposta:'Precisa de troco?'})),1);assert.equal(h.estado,'bot')});
await t('resposta só com o que mudou: junta ao pedido e monta o resumo',async()=>{
  const curta=(pedido,o={})=>({resposta:'Certo!',pedido,clienteConfirmou:false,atendente:null,...o}),c=conv('quero');
  await responder(c,{},fila(curta(P())));await responder(c,{},fila(curta({pagamento:'credito'})));
  assert.equal(c.pedido.endereco,'Rua A, 10');assert.equal(c.pedido.pagamento,'credito');assert.equal(c.pedido.itens.length,1);
  await responder(c,{},fila(curta({itens:[{nome:'Mista',tamanho:'P',qtd:1}]})));
  assert.equal(c.pedido.itens.length,1);assert(c.resumo.includes('Mista'));assert(c.resumo.includes('antes era 1x Pizza Calabresa'));
  await responder(c,{},fila(curta({},{clienteConfirmou:true})));assert.equal(c.estado,'conferir')});
await t('frase cortada antes da comanda',async()=>{const c=conv('quero');await responder(c,{},fila(R({resposta:'Anotei! O total ficou em [[COMANDA]]. Quer mais alguma coisa?'})));const x=c.msgs.at(-1).texto;assert(!/total ficou/i.test(x));assert(!/\n\.|^\./m.test(x));assert(x.endsWith('Tudo certo?')&&!x.includes('Quer mais'))});
await t('adicional na observação é corrigido; sim não muda a comanda; cartão fecha com o novo total',async()=>{
  const c=conv('x-egg com bacon a mais');const f=fila(R({pedido:P({itens:[{nome:'X-Egg',qtd:1,obs:'bacon a mais'}]})}),R({pedido:P({itens:[{nome:'X-Egg',qtd:1},{nome:'Bacon',categoria:'Adicionais',qtd:1}]})}));
  await responder(c,{},f);assert.equal(f.n,2);assert.equal(c.estado,'bot');assert(c.msgs.at(-1).texto.includes('Bacon'));
  c.msgs.push({de:'cliente',texto:'sim'});const g=fila(R({resposta:'Ok',pedido:P({itens:[{nome:'X-Egg',qtd:1,obs:'com bacon'},{nome:'Bacon',categoria:'Adicionais',qtd:1}]}),clienteConfirmou:true}));
  await responder(c,{},g);assert.equal(c.estado,'conferir');assert.equal(c.pedido.itens[0].obs??'','');
  const d=conv('quero'),k={cartao:'1,00'};await responder(d,k,fila(R()));d.msgs.push({de:'cliente',texto:'melhor no cartão'});await responder(d,k,fila(R({pedido:P({pagamento:'credito'}),clienteConfirmou:true})));
  assert.equal(d.estado,'conferir');assert(d.msgs.at(-1).texto.includes(Bot.brl(Bot.validar(d.pedido,k).total)));
  const e=conv('desconto?');await responder(e,{},fila(R({resposta:'Vou ver isso.',atendente:'desconto'})));assert(e.msgs.at(-1).texto.includes('equipe'))});
await t('tira pergunta de pagamento já dito e cozinha antes do sim',async()=>{const c=conv('2 bauru, pix');await responder(c,{},fila(R({resposta:'Anotei! Já estou enviando para a cozinha. Vai ser por Pix mesmo?[[COMANDA]]Tudo certo?'})));const x=c.msgs.at(-1).texto;assert(!x.includes('cozinha'));assert(!x.includes('Pix mesmo'));assert(x.startsWith('Anotei!'));assert(x.includes('Seu pedido'));assert(x.includes('Tudo certo?'))});
await t('frases de preparo que valem ficam',async()=>{for(const [frase,fica] of [['O preparo começa assim que você mandar o comprovante.',true],['Leva até 60 minutos, contando o preparo.',true],['Vai para a cozinha depois que você confirmar?',true],['Já mandei para a cozinha.',false],['Seu pedido já está em preparo.',false],['Estou enviando seu pedido.',false]]){const c=conv('quanto tempo leva o preparo?');await responder(c,{},fila(R({resposta:'Certo! '+frase,pedido:P({pagamento:null})})));assert.equal(c.msgs.at(-1).texto.includes(frase),fica,frase)}});
// ---- Casos tirados das conversas do primeiro dia com clientes (sem os dados deles) ----
{
const RQ='Residencial Raquel de Queiroz',E={cliente:'',endereco:'Rua 9, 120',bairro:RQ},vz={...E,endereco:'',bairro:'',tipo:null,pagamento:null};
const vai=async(c,f,...rs)=>{c.msgs.push({de:'cliente',...(typeof f==='string'?{texto:f}:f)});const n=c.msgs.length,q=fila(...rs.map(r=>R({pedido:c.pedido,...r})));await responder(c,{cartao:'1,00',...PIX},q);return Object.assign(new String(c.msgs.slice(n).map(m=>m.texto).join('|')),{n:q.n})};
const X=(o={})=>P({...E,itens:[{nome:'X-Egg',qtd:1}],...o});
await t('refrigerante por tamanho sai do cardápio, sem a IA',async()=>{
  for(const [f,tem,nao] of [['Qual é os refrigerante que vocês têm de 2 l',['Coca-cola','Cajuína'],['Guaraná','Laranja']],['quais refri de 1 litro tem?',['Guaraná','Pepsi','Cajuína Laranja'],[]],['tem refrigerante de lata?',['Coca-cola','Guaraná'],['Cajuína']]]){const c=nova(),x=await vai(c,f);assert.equal(x.n,0,f);for(const y of tem)assert(x.includes(y),x);for(const y of nao)assert(!x.includes(y),x)}
  const x=await vai(nova(),'tem o que pra beber?',{resposta:'Temos Coca-cola 2L, Guaraná 2L, Cajuína 2L e Cajuína Laranja 2L. 🥤\n\nQual você quer?',pedido:X(vz)});assert(!x.includes('Guaraná')&&!x.includes('Laranja')&&x.includes('Cajuína e Coca-cola')&&x.includes('Qual você quer?'),x);
  for(const y of ['Guaraná 2L não temos, só de 1 litro.','Temos Guaraná 1L e Coca-cola lata.','A Cajuína Laranja 1L é ótima.'])assert((await vai(nova(),'me diz das bebidas',{resposta:y,pedido:X(vz)})).includes(y),y)});
await t('pizzas citadas com o preço errado são corrigidas',async()=>{
  const c=nova(),x=await vai(c,'quero uma de 23',{resposta:'A de R$ 23,00 pode ser Calabresa, Mussarela, Bolonhesa ou Bacon. Qual sabor?',pedido:X({...vz,itens:[]})},{resposta:'Por R$ 23,00 tem Bolonhesa, Bacon e Frango. Qual sabor?',pedido:X({...vz,itens:[]})});assert.equal(x.n,2);assert(!x.includes('Calabresa'));
  assert.equal((await vai(nova(),'quero uma de 23',{resposta:'Por R$ 23,00 tem Bolonhesa, Bacon e Frango. Qual sabor?',pedido:X({...vz,itens:[]})})).n,1)});
await t('com sabor ou tamanho em aberto, não mostra a comanda nem fecha sozinho',async()=>{
  const piz=tam=>({nome:'Calabresa',categoria:'Pizzas',tamanho:tam,qtd:1}),q4={nome:'4 Queijos',tamanho:'G',qtd:1},c=nova();
  let x=await vai(c,'uma calabresa e uma 4 queijos grande, rua 9 120, pix',{resposta:'Qual o tamanho da pizza de calabresa?',pedido:X({itens:[piz('M'),q4]})});assert(!x.includes('Total'),x);assert.equal(c.estado,'bot');
  x=await vai(c,'G',{resposta:'Certo!',pedido:X({itens:[piz('G'),q4]})});assert(x.includes('Total')&&x.endsWith('Tudo certo?'),x);assert.equal(c.estado,'bot');await vai(c,'sim');assert.equal(c.estado,'conferir');
  const d=nova(),coca={nome:'Coca-Cola 2L',qtd:1};x=await vai(d,'uma coca 2 litros e uma pizza, rua 9 120, troco pra 100',{resposta:'Qual sabor de pizza você quer?\n\n[[COMANDA]]',pedido:X({pagamento:'dinheiro',trocoPara:100,itens:[coca]})});assert(!x.includes('Total'),x);assert.equal(d.mostrada,'')});
await t('repetir o troco não anuncia o pedido de novo',async()=>{
  const p=X({pagamento:'dinheiro',trocoPara:100}),c=nova();await vai(c,'x-egg, rua 9 120, troco pra 100',{pedido:p});await vai(c,'sim');assert.equal(c.estado,'conferir');
  const x=await vai(c,'troco pra 100',{pedido:p,clienteConfirmou:true});assert(!x.includes('Prontinho')&&x.includes('já está anotado'),x);assert.equal(c.estado,'conferir')});
await t('pagamento dividido: valores, Pix só da parte, troco só do dinheiro',async()=>{
  const F={cartao:'1,00',...PIX},diz=async(c,f,o={})=>{const n=c.msgs.length+1;c.msgs.push({de:'cliente',texto:f});await responder(c,F,fila(...[1,2].map(()=>R({pedido:c.pedido,...o}))));return c.msgs.slice(n).map(m=>m.texto).join('|')};
  // [fala, partes esperadas] com x-egg entregue: R$ 12,00, ou R$ 13,00 com cartão
  for(const [f,...e] of [['metade no pix e metade no dinheiro, sem troco','R$ 6,00 no Pix e R$ 6,00 em dinheiro'],['5 vai ser no pix e 7 vai ser no cartão','R$ 5,00 no Pix e R$ 8,00 no cartão'],['no pix 5 e no dinheiro 7, sem troco','R$ 5,00 no Pix e R$ 7,00 em dinheiro'],['7,50 no pix e o resto no débito','R$ 7,50 no Pix e R$ 5,50 no cartão de débito'],['5 no pix e o resto em dinheiro, troco pra 10','R$ 5,00 no Pix e R$ 7,00 em dinheiro (troco para R$ 10,00)']]){
    const c=nova(),x=await diz(c,'x-egg, rua 9 120. '+f,{pedido:X()});assert(x.includes(e[0])&&x.includes('Tudo certo?'),f+': '+x);assert(!x.includes('br.gov'))}
  for(const itens of [[{nome:'X-Egg',qtd:5},{nome:'X-Egg',qtd:7}],[{nome:'X-Egg',qtd:7}]]){const c=nova(),x=await diz(c,'x-egg pra rua 9 120. 5 vai ser no pix e 7 vai ser no cartão',{pedido:X({itens})});assert(x.includes('1x X-Egg')&&x.includes('R$ 13,00'),x);assert.equal(c.pedido.itens.length,1)}
  for(const f of ['2 x-egg no pix','2 x-egg, no pix','2 x-egg e pago no pix','2 x-egg pix','2 x-egg no dinheiro','quero 2 x-egg no cartão','2 x-egg no pix e 1 coca no dinheiro','2 x-egg. metade no pix e metade no cartão']){const c=nova();await diz(c,f,{pedido:X({itens:[{nome:'X-Egg',qtd:2}]})});assert.equal(c.pedido.itens[0].qtd,2,f);assert.equal(!!c.pedido.divide,f.includes('metade'),f)}
  {const c=nova();await diz(c,'5 x-egg pra rua 9 120. 5 no pix e o resto no cartão',{pedido:X({itens:[{nome:'X-Egg',qtd:5}]})});assert.equal(c.pedido.itens[0].qtd,5)}
  let c=nova(),x=await diz(c,'x-egg, rua 9 120. uma parte no pix e outra no dinheiro',{pedido:X()});assert(x.includes('R$ 12,00')&&x.includes('Quanto vai ser no Pix e quanto em dinheiro?'),x);
  x=await diz(c,'5 no pix',{pedido:X({trocoPara:7})});assert(x.includes('troco?')&&!x.includes('troco para'),x);x=await diz(c,'não');assert(x.includes('R$ 5,00 no Pix e R$ 7,00 em dinheiro')&&!x.includes('troco para'),x);
  assert.equal(c.estado,'conferir');const pix=c.msgs.find(m=>m.tipo==='pix');assert.equal(pix.pix.total,500);assert(pix.texto.includes('54045.00'),pix.texto);assert(x.includes('R$ 12,00'),x);
  c=nova();x=await diz(c,'x-egg, rua 9 120. 5 no pix e 20 no cartão',{pedido:X()});assert(x.includes('Quanto vai ser'),x);x=await diz(c,'5 no pix');assert(x.includes('R$ 5,00 no Pix e R$ 8,00 no cartão'),x);
  x=await diz(c,'melhor tudo no pix',{pedido:X()});assert(!c.pedido.divide&&c.pedido.pagamento==='pix',x);
  c=nova();x=await diz(c,'x-egg, rua 9 120. dá pra dividir o pagamento?',{pedido:X({pagamento:null})});assert(x.includes('Quanto vai ser em cada uma'),x);x=await diz(c,'5 no pix e o resto no cartão');assert(x.includes('R$ 8,00 no cartão'),x);
  c=nova();await diz(c,'x-egg rua 9 120. 5 no pix, 6 no cartão e 1 real em espécie',{pedido:X()});assert.equal(c.estado,'atendente');
  for(const f of ['x-egg, rua 9 120 pix','x-egg rua 9 120, troco pra 50 dinheiro','rua 9 120 pix ou cartão']){const c=nova();await vai(c,f,{pedido:X()});assert.equal(c.estado,'bot',f);assert(!c.pedido.divide,f)}});
await t('quadra dita depois entra no endereço',async()=>{
  const c=nova();await vai(c,'x-egg, rua 9 120',{pedido:X({endereco:'Rua 9, 120',pagamento:null})});const x=await vai(c,'Quadra i',{resposta:'Anotado a quadra também!'});assert.equal(c.pedido.endereco,'Rua 9, 120, quadra I');assert(x.includes('quadra I'),x);
  for(const [f,e] of [['rua 9, quadra h, 120','Rua 9, Quadra H, 120'],['rua 9 120, perto da quadra de esportes','Rua 9, 120']]){const d=nova();await vai(d,'x-egg pix '+f,{pedido:X({endereco:e})});assert.equal(d.pedido.endereco,e)}});
await t('"meu marido paga aí": pergunta se leva ou se entrega; "ele vem buscar?" "sim" é retirada',async()=>{
  const it=[{nome:'Exagerado',qtd:1}],abre=async()=>{const c=nova();await vai(c,'quero um exagerado',{resposta:'Qual o endereço?',pedido:X({...vz,itens:it})});const x=await vai(c,'o meu marido vai pagar aí viu',{resposta:'Só preciso do seu endereço.',pedido:X({...vz,tipo:'entrega',itens:it})});assert(x.includes('já leva o pedido, ou é para entregar?')&&!x.includes('endereço'),x);return c};
  for(const f of ['ele já leva','vai buscar','leva']){const c=await abre();await vai(c,f,{resposta:'Certo! Qual o endereço?',pedido:X({...vz,itens:it})});assert.equal(c.pedido.tipo,'retirada',f);assert(c.msgs.at(-1).texto.includes('nome')&&!c.msgs.at(-1).texto.includes('endereço'));
    c.msgs.push({de:'atendente',texto:'Qual o nome, por gentileza'});const y=await vai(c,'Ana',{resposta:'Certo!'});assert.equal(c.pedido.cliente,'Ana');assert(y.includes('Total: R$ 18,00')&&!y.includes('com a entrega'),y)}
  for(const f of ['é pra entregar','entrega na rua 9 120','não, só vai pagar']){const c=await abre();await vai(c,f,{resposta:'Certo!',pedido:X({pagamento:null,itens:it})});assert.equal(c.pedido.tipo,'entrega',f);assert(c.pedido.obs.includes('pagar na pizzaria'))}
  const d=nova();await vai(d,'quero um exagerado',{resposta:'Qual o endereço?',pedido:X({...vz,itens:it})});d.msgs.push({de:'atendente',texto:'Ele vem buscar, isso?'});await vai(d,'Sim',{resposta:'Certo!',pedido:X({...vz,tipo:'entrega',endereco:RQ,bairro:RQ,itens:it})});assert.equal(d.pedido.tipo,'retirada');assert.equal(d.pedido.endereco,'');
  const e=nova();await vai(e,'x-egg',{resposta:'Qual o endereço?',pedido:X(vz)});await vai(e,'minha mãe vai pagar aqui em casa, rua 9 120',{pedido:X({pagamento:null})});assert.equal(e.pedido.tipo,'entrega')});
await t('nome do bairro não serve de endereço',async()=>{const c=nova(),x=await vai(c,'x-egg no pix',{resposta:'Anotei!',pedido:X({endereco:RQ})});assert(!x.includes('com a entrega')&&x.includes('rua e o número'),x)});
await t('o que a equipe combinou vale: "pode ser" fecha sem perguntar de novo',async()=>{
  const pao=(nome,obs='')=>X({itens:[{nome,qtd:1,obs}]}),c=nova();await vai(c,'pãozinho de carne de sol, rua 9 120, pix',{pedido:pao('Pão recheado carne de sol')});await vai(c,'sim');Object.assign(c,{estado:'cozinha',confirmado:Date.now(),numero:9});
  c.msgs.push({de:'atendente',texto:'Só vou ter um pãozinho misto, desculpa o imprevisto'});const x=await vai(c,'pode ser',{resposta:'Certo! Quer mais alguma coisa?',pedido:pao('Pão recheado misto','sem carne de sol')});assert.equal(c.estado,'conferir');assert(!x.includes('Tudo certo?'),x);assert.equal(c.pedido.itens[0].obs,'')});
await t('"certo" e "beleza" depois do pedido ficam sem resposta; "obrigado" e pergunta não',async()=>{
  const c=nova();await vai(c,'x-egg, rua 9 120, pix',{pedido:X()});await vai(c,'sim');
  for(const f of ['ok','tá bom'])assert.equal(String(await vai(c,f)),'',f);Object.assign(c,{estado:'cozinha',confirmado:Date.now(),numero:9});c.msgs.push({de:'bot',texto:'Pedido confirmado!'});
  for(const f of ['Certo','Beleza','ok 👍'])assert.equal(String(await vai(c,f)),'',f);assert((await vai(c,'obrigado')).includes('Por nada'));assert.equal(c.estado,'cozinha')});
await t('"pastel especial" é o Residencial; de outro sabor não entra',async()=>{
  const it=nome=>X({...vz,itens:[{nome,qtd:1}]});
  for(const [f,vem,fica] of [['um pastel especial de frango','Pastel especial 3 queijos','Residencial frango'],['um pastel especial de carne de sol','Pastel carne de sol','Residencial carne de sol'],['um pastel especial de 3 queijos','Pastel especial 3 queijos','Pastel especial 3 queijos'],['um pastel especial de frango','Residencial frango','Residencial frango']]){const c=nova();await vai(c,f,{pedido:it(vem)},{pedido:it(vem)});assert.deepEqual(c.pedido.itens.map(i=>i.nome),[fica],f);assert.equal(c.estado,'bot')}
  const c=nova(),x=await vai(c,'um pão de frango',{resposta:'Anotei o de 3 queijos!',pedido:it('Pão recheado 3 queijos')},{resposta:'Qual você quer?',pedido:it('Pão recheado 3 queijos')});assert.equal(x.n,2);assert.equal(c.pedido.itens.length,0);
  assert.equal((await vai(nova(),'um pastel de frango',{resposta:'Anotei!',pedido:it('Pastel mineiro frango')})).n,1)});
await t('resumo só quando o cliente não quer mais nada',async()=>{
  const F={resumoNoFim:true},v2=async(c,f,...rs)=>{c.msgs.push({de:'cliente',texto:f});const n=c.msgs.length,q=fila(...rs.map(r=>R({pedido:c.pedido,...r})));await responder(c,{cartao:'1,00',...PIX,...F},q);return Object.assign(new String(c.msgs.slice(n).map(m=>m.texto).join('|')),{n:q.n})};
  const egg={nome:'X-Egg',qtd:1},coca={nome:'Coca-Cola 1L',qtd:1},c=nova();
  let x=await v2(c,'um x-egg',{resposta:'Boa pedida! O total fica em [[TOTAL]].\n\nQual o endereço?',pedido:X(vz)});assert(!/total/i.test(x)&&x.includes('Qual o endereço?'),x);
  x=await v2(c,'rua 9 120',{resposta:'Anotei!\n\n[[COMANDA]]\n\nTudo certo?',pedido:X({pagamento:null})});assert(!/Total|Tudo certo/.test(x)&&x.includes('mais alguma coisa?')&&x.includes('Pix, cartão ou dinheiro?'),x);
  x=await v2(c,'e uma coca de 1 litro',{resposta:'Coloquei a coca.',pedido:X({pagamento:null,itens:[egg,coca]})});assert(!/Total|Pix/.test(x)&&x.endsWith('Mais alguma coisa?'),x);
  x=await v2(c,'pix');assert.equal(x.n,0);assert(x.includes('Total: R$ 22,00')&&x.endsWith('Tudo certo?'),x);assert.equal(c.estado,'bot');
  await v2(c,'sim');assert.equal(c.estado,'conferir');
  const d=nova();x=await v2(d,'um x-egg, rua 9 120, pix',{pedido:X()});assert(!/Total/.test(x)&&x.endsWith('mais alguma coisa?'),x);x=await v2(d,'só isso');assert.equal(x.n,0);assert(x.includes('Total: R$ 12,00'),x);
  const e=nova();x=await v2(e,'só um x-egg mesmo, só isso. rua 9 120, pix',{pedido:X()});assert(x.includes('Total'),x);
  const g=nova();await v2(g,'um x-egg, rua 9 120, pix',{pedido:X()});x=await v2(g,'sim',{resposta:'O que mais?'});assert(!/Total/.test(x),x);x=await v2(g,'quanto deu?',{resposta:'Por enquanto, [[TOTAL]].'});assert(x.includes('R$ 12,00')&&!x.includes('Seu pedido'),x);
  const h=nova();await v2(h,'um x-egg, rua 9 120',{pedido:X({pagamento:null})});x=await v2(h,'não',{resposta:'Certo!'});assert(!/Total/.test(x)&&x.includes('Pix, cartão ou dinheiro?')&&!x.includes('mais alguma'),x);x=await v2(h,'pix',{resposta:'Certo!',pedido:X()});assert(x.includes('Total: R$ 12,00'),x);
  assert(Bot.regras(F).includes('resumo final')&&!Bot.regras({}).includes('resumo final'))});
await t('uma pergunta por vez, sem repetir nem prometer',async()=>{
  const F={resumoNoFim:true},v2=async(c,f,r)=>{c.msgs.push({de:'cliente',texto:f});const n=c.msgs.length;await responder(c,{cartao:'1,00',...PIX,...F},fila(R({pedido:c.pedido,...r})));return c.msgs.slice(n).map(m=>m.texto).join('|')};
  let c=nova(),x=await v2(c,'um pastel, rua 9 120, pix',{resposta:'Você quer o pastel médio ou o Residencial?\n\nVai querer mais alguma coisa?',pedido:X({itens:[{nome:'Pastel frango',qtd:1}]})});assert(x.endsWith('Residencial?')&&!x.includes('mais alguma'),x);
  c=nova();x=await v2(c,'coca lata e uma pizza, rua 9 120',{resposta:'Só falta me falar o sabor e o tamanho da pizza.\nVai querer mais alguma coisa?',pedido:X({pagamento:null})});assert(!x.includes('mais alguma'),x);
  c=nova();x=await v2(c,'x-egg, rua 9 120',{resposta:'Já deixei seu lanche separado aqui! Anotei.\n\nSó falta me dizer a forma de pagamento. O endereço é rua 9 120?',pedido:X({pagamento:null})});assert(!/separado|falta|endereço/.test(x)&&x.split('?').length===4,x);
  c=nova();x=await v2(c,'x-egg, rua 9 120, troco pra 50',{resposta:'Anotei! É no Pix?',pedido:X({pagamento:null,trocoPara:50})});assert.equal(c.pedido.pagamento,'dinheiro');assert(!x.includes('Pix'),x);
  c=nova();x=await v2(c,'x-egg, rua 9 120',{resposta:'Confere na comanda abaixo:\n\n[[COMANDA]]\n\nQual o seu endereço e o nome da rua?',pedido:X()});assert(!/abaixo|endereço/.test(x)&&x.endsWith('mais alguma coisa?'),x);
  c=nova();c.msgs.push({de:'bot',texto:'Me manda seu pedido, o endereço e como prefere pagar.'});x=await v2(c,'um x-egg',{resposta:'Anotei! Qual o endereço? Vai pagar no Pix ou cartão?',pedido:X({...vz,itens:[{nome:'X-Egg',qtd:1}]})});assert(x.includes('Qual o endereço?')&&!x.includes('Pix'),x);
  c=nova();x=await v2(c,'x-egg, rua 9 120, pix',{resposta:'X-Egg anotado!\nComo vai ser a entrega, me passa o seu nome e o bairro, por favor.',pedido:X()});assert(!x.includes('nome')&&x.includes('mais alguma coisa?'),x);
  c=nova();x=await v2(c,'uma mista M, rua 9 120, pix',{resposta:'Mista de tamanho M anotada, viu? Já anotei seu endereço.',pedido:X({itens:[{nome:'Mista',tamanho:'M',qtd:1}]})});assert(x.endsWith('mais alguma coisa?'),x);
  c=nova();x=await v2(c,'1 coca de 1 litro',{resposta:'Anotado a Coca-cola de 1L também, viu?',pedido:X({...vz,itens:[{nome:'Coca-Cola 1L',qtd:1}]})});assert(x.includes('Me passa a rua e o número?'),x);
  c=nova();x=await v2(c,'eu vou querer uma pizza de 23 reais',{});assert(x.includes('Tamanho P')&&x.includes('Frango')&&!/Calabresa|Mussarela/.test(x),x);
  c=nova();x=await v2(c,'um x-egg, tem? rua 9 120 pix',{resposta:'Tem sim![[CARDAPIO:sanduiches]]',pedido:X()});assert(!x.includes('foto'),x)});
await t('"tá perto?" procura a situação, e o comprovante tem resposta certa',async()=>{
  for(const f of ['Tá perto?','Já está perto','fiz o pedido às 20:00'])assert(Bot.querSituacao({...conv(f),estado:'cozinha',confirmado:Date.now(),pedido:X()}),f);
  const c=nova();await vai(c,'x-egg, rua 9 120, pix',{pedido:X()});await vai(c,'sim');assert(!Bot.falouDoPix(c));const x=await vai(c,{texto:'[Imagem]',midia:{id:'1'}});assert.equal(x.n,0);assert(x.includes('confere o comprovante')&&!x.includes('cozinha'));assert(Bot.falouDoPix(c))});
await t('fora do horário não fecha pedido, mesmo que a IA aceite',async()=>{
  const cfg={dia:'sexta-feira',hora:'16:00'},c=conv('uma calabresa G, rua 9 120, pix');await responder(c,cfg,fila(R()));assert.equal(c.msgs.at(-1).texto,Bot.FECHADO);assert.equal(c.estado,'bot');assert.equal(c.pedido.itens.length,1);
  c.msgs.push({de:'cliente',texto:'sim'});await responder(c,cfg,fila(R({clienteConfirmou:true})));assert.equal(c.estado,'bot');
  c.msgs.push({de:'cliente',texto:'e agora?'});await responder(c,{dia:'sexta-feira',hora:'18:05'},fila(R()));assert(c.msgs.at(-1).texto.includes('*Total:'));
});
await t('falta o número da casa: pergunta uma vez e junta ao endereço',async()=>{
  const c=conv('x-egg, rua 9, pix'),q=o=>P({bairro:'Residencial Raquel de Queiroz',itens:[{nome:'X-Egg',qtd:1}],...o});
  await responder(c,{},fila(R({pedido:q({endereco:'Rua 9'})})));assert.equal(c.msgs.at(-1).texto,'Qual é o número da casa?');
  c.msgs.push({de:'cliente',texto:'é o 120'});await responder(c,{},fila(R({pedido:{endereco:'120'}})));assert.equal(c.pedido.endereco,'Rua 9, 120');assert(c.msgs.at(-1).texto.includes('Rua 9, 120'));
  const d=conv('x-egg, rua 9, pix');await responder(d,{},fila(R({pedido:q({endereco:'Rua 9'})})));d.msgs.push({de:'cliente',texto:'não tem número'});await responder(d,{},fila(R({pedido:{}})));assert(d.msgs.at(-1).texto.includes('*Total:'));
  for(const o of [{endereco:'Rua 9, 120'},{endereco:'Avenida 80'},{endereco:'Rua 9',referencia:'esquina da praça'},{endereco:'Rua das Flores, 12'},{endereco:'Sítio São José'}]){const e=conv('x-egg, pix');await responder(e,{},fila(R({pedido:q(o)})));assert(e.msgs.at(-1).texto.includes('*Total:'),o.endereco)}
  const f=conv('x-egg, pix');await responder(f,{cadastro:'Rua 9, perto da praça'},fila(R({pedido:q({endereco:'Rua 9'})})));assert(f.msgs.at(-1).texto.includes('*Total:'));
});
await t('divisão por extenso, troco inventado, "sim sim", fim do pedido e alergia negada',async()=>{
  const q=o=>P({bairro:'Residencial Raquel de Queiroz',pagamento:null,...o}),vai=async(fala,o={},cfg={})=>{const c=conv(fala);await responder(c,cfg,fila(R({pedido:q(o)}),R({pedido:q(o)})));return c};
  assert.deepEqual((await vai('calabresa G, vinte no pix e doze em dinheiro sem troco')).pedido.divide,[{forma:'pix',valor:2000},{forma:'dinheiro',valor:1200}]);
  assert.deepEqual((await vai('calabresa G, vinte e cinco no pix e o resto no cartão')).pedido.divide[0],{forma:'pix',valor:2500});
  assert(!(await vai('dois bauru no pix')).pedido.divide);
  assert.equal((await vai('calabresa G no dinheiro',{pagamento:'dinheiro',trocoPara:50})).pedido.trocoPara,null);
  assert.equal((await vai('calabresa G, troco pra 50',{pagamento:'dinheiro',trocoPara:50})).pedido.trocoPara,50);
  assert.equal((await vai('calabresa G, troco pra cem',{pagamento:'dinheiro',trocoPara:100})).pedido.trocoPara,100);
  for(const s of ['sim sim','simm','👍','👍🏽']){const c=await vai('calabresa G',{pagamento:'pix'});c.msgs.push({de:'cliente',texto:s});await responder(c,{},fila());assert.equal(c.estado,'conferir',s)}
  for(const s of ['n','pronto','é isso','somente isso','não precisa','nenhuma','fechou','apenas isso','tá bom assim']){const c=await vai('calabresa G no pix',{pagamento:'pix'},{resumoNoFim:true});assert(!c.msgs.at(-1).texto.includes('Total:'));c.msgs.push({de:'cliente',texto:s});await responder(c,{resumoNoFim:true},fila(R({pedido:{}})));assert(c.msgs.at(-1).texto.includes('*Total:'),s)}
  assert.notEqual((await vai('calabresa G, não tenho alergia a nada')).estado,'atendente');assert.equal((await vai('não tenho alergia, mas meu filho é alérgico a leite')).estado,'atendente');
});
await t('"o de sempre" e "mesmo endereço": a IA recebe o último pedido só quando o cliente fala nele',async()=>{
  const ant=P({endereco:'Rua 9, 120',bairro:'Residencial Raquel de Queiroz',itens:[{nome:'Bauru',categoria:'Sanduíches',qtd:2,obs:'sem ovo'}]});
  const nota=async(fala,{anterior=ant,cfg={},pedido}={})=>{const c=conv(fala);c.anterior=anterior;if(pedido)c.pedido=pedido;let u='';await responder(c,cfg,async x=>{u=x.at(-1).content;return R({pedido:{}})});return u};
  for(const f of ['quero o de sempre','o mesmo de ontem por favor','manda igual da última vez','repete meu pedido','quero o mesmo pedido da outra vez','boa noite, quero o mesmo','o mesmo que eu pedi ontem','meu pedido de sempre']){const u=await nota(f);assert(u.includes('último pedido deste cliente foi')&&u.includes('sem ovo')&&u.includes('Rua 9, 120'),f)}
  for(const f of ['2 bauru, rua 9 120','um x-egg e outro igual sem ovo','da última vez veio frio','o mesmo sabor nas duas','vocês abrem sexta?'])assert(!(await nota(f)).includes('último pedido'),f);
  assert((await nota('quero o de sempre',{anterior:null})).includes('Não invente'));
  assert((await nota('um bauru, mesmo endereço')).includes('última entrega foi: Rua 9, 120'));
  assert(!(await nota('um bauru, mesmo endereço',{cfg:{cadastro:'Rua 5, 10'}})).includes('última entrega'));
  assert(!(await nota('quero o mesmo da outra vez',{pedido:P()})).includes('último pedido'))});
const casaR='Residencial Raquel de Queiroz',I=(nome,o={})=>({nome,qtd:1,...o});
const ver=async(c,fala,r,cfg={})=>{c.msgs.push({de:'cliente',texto:fala});let u='';const f=async x=>{u=x.at(-1).content;return R({...r,pedido:{...r.pedido}})};const i=c.msgs.length;await responder(c,cfg,f);return {x:c.msgs.slice(i).map(m=>m.texto).join('\n'),u}};
await t('fatos do cardápio vão prontos para a IA, só quando ele pergunta',async()=>{
  const u=async(f,cfg)=>(await ver(nova(),f,{pedido:{}},cfg)).u;
  let x=await u('qual pizza não tem cebola?');assert(x.includes('pizzas sem cebola: Especial (')&&x.includes('dá para tirar'),x);
  x=await u('to com vontade de carne de sol, o que me indica');assert(x.includes('Nordestino (R$ 19,00)')&&x.includes('Maria Bonita')&&!/com carne:/.test(x),x);
  x=await u('tem pastel de calabresa?');assert(x.includes('Residencial frango (R$ 13,00)')&&!x.includes('pizzas com'),x);
  x=await u('tem suco de laranja?');assert(x.includes('goiaba R$ 5,00')&&x.includes('cajá'),x);
  x=await u('tem pizza doce?');assert(x.includes('não existe pizza doce'),x);
  x=await u('e a cajuína é quanto?');assert(x.includes('Cajuína 1L R$ 10,00')&&x.includes('Cajuína 2L R$ 14,00'),x);
  x=await u('qual o sanduíche mais barato?');assert(x.includes('mais barato é Hambúrguer'),x);
  x=await u('qual pizza leva bacon?',{falta:'bacon'});assert(!x.includes('Bacon (')&&x.includes('Maria Bonita'),x);
  for(const f of ['uma pizza de calabresa G','vocês abrem amanhã?','tenho alergia a ovo, qual pizza tem ovo?'])assert(!(await u(f)).includes('FATOS'),f)});
await t('contas são do código: dinheiro que ele tem e soma errada da IA',async()=>{
  const itens=[I('Bauru'),I('Coca-cola lata')],p={tipo:'entrega',itens};
  let x=(await ver(nova(),'tenho 20 reais, dá pra um bauru e uma coca lata com entrega?',{resposta:'Somam R$ 16,00.',pedido:p},{resumoNoFim:true})).x;assert(x.startsWith('Dá sim! Fica R$ 19,00'),x);
  x=(await ver(nova(),'só tenho 15 reais, dá pra um bauru e uma coca lata?',{resposta:'Dá sim!',pedido:p})).x;assert(x.includes('faltariam R$ 4,00'),x);
  x=(await ver(nova(),'quanto fica um bauru e uma coca lata?',{resposta:'Os dois somam R$ 16,00.',pedido:p},{resumoNoFim:true})).x;assert(x.includes('somam R$ 18,00')&&!x.includes('16'),x);
  x=(await ver(nova(),'tenho 50 reais, o que você indica?',{resposta:'Uma Calabresa G!',pedido:{}})).x;assert(x.startsWith('Uma Calabresa'),x)});
await t('"mais um igual sem ovo", "tc p 50", coca sem tamanho',async()=>{
  const c=nova(),pg={tipo:'entrega',endereco:'Rua 9, 120',bairro:casaR,pagamento:'pix'};
  await ver(c,'um x-egg',{pedido:{tipo:'entrega',itens:[I('X-Egg',{categoria:'Sanduíches'})]}});await ver(c,'e mais um igual só que sem ovo',{pedido:{itens:[I('X-Egg',{categoria:'Sanduíches'}),I('X-Misto',{categoria:'Sanduíches',obs:'sem ovo'})]}});
  assert.deepEqual(c.pedido.itens.map(i=>[i.nome,i.obs]),[['X-Egg',''],['X-Egg','sem ovo']]);
  const d=nova();await ver(d,'1 calabresa g p rua 9 120 tc p 50',{pedido:{...pg,pagamento:'dinheiro',trocoPara:0,itens:[I('Calabresa',{tamanho:'G'})]}});assert.equal(d.pedido.trocoPara,50);
  const e=nova();let x=(await ver(e,'2 bauru e uma coca, rua 9 120, pix. aceita cartão?',{resposta:'Aceitamos sim!',pedido:{...pg,itens:[I('Bauru',{qtd:2}),I('Coca-cola 1L')]}})).x;assert(x.includes('Aceitamos sim!')&&x.includes('em lata, de 1 litro ou de 2 litros?'),x);assert.equal(e.pedido.itens.length,1);
  x=(await ver(e,'a grande',{resposta:'Anotei!',pedido:{itens:[I('Bauru',{qtd:2}),I('Coca-cola 2L')]}})).x;assert.equal(e.pedido.itens.length,2);assert(!x.includes('em lata'),x);
  for(const [f,n] of [['uma coca de 14','Coca-cola 2L'],['uma coca lata','Coca-cola lata'],['uma pepsi','Pepsi 1L'],['uma coca grande','Coca-cola 2L']]){const g=nova();await ver(g,f+', rua 9 120, pix',{pedido:{...pg,itens:[I(n)]}});assert.equal(g.pedido.itens.length,1,f)}});
await t('a resposta diz o que anotou quando a IA não diz',async()=>{
  const cfg={resumoNoFim:true},pg={tipo:'entrega',endereco:'Rua 9, 120',bairro:casaR,pagamento:'pix'},c=nova();
  let x=(await ver(c,'uma calabresa M e uma mista P, rua 9 120, pix',{resposta:'Deixa eu conferir aqui...',pedido:{...pg,itens:[I('Calabresa',{tamanho:'M'}),I('Mista',{tamanho:'P'})]}},cfg)).x;assert.equal(x,'Anotei 1 Pizza Calabresa (M) e 1 Pizza Mista (P).\n\nVai querer mais alguma coisa?');
  x=(await ver(c,'muda a primeira pra G e tira a cebola da outra',{resposta:'Mudanças feitas! 🍕',pedido:{itens:[I('Calabresa',{tamanho:'G'}),I('Mista',{tamanho:'P',obs:'sem cebola'})]}},cfg)).x;assert.equal(x,'Ficou assim: 1 Pizza Calabresa (G) e 1 Pizza Mista (P) (sem cebola).\n\nMais alguma coisa?');
  x=(await ver(c,'e uma coca lata',{resposta:'Coca-cola lata anotada!',pedido:{itens:[...c.pedido.itens,I('Coca-cola lata')]}},cfg)).x;assert(x.startsWith('Coca-cola lata anotada!'),x);
  x=(await ver(nova(),'2 bauru e um x-tudo, rua 9 120, pix',{resposta:'X-tudo não temos, mas o Exagerado é bem completo. Quer ele?',pedido:{...pg,itens:[I('Bauru',{qtd:2})]}},cfg)).x;assert(x.startsWith('Anotei 2 Bauru.')&&x.includes('Exagerado'),x)});
await t('conta pedida sem itens volta para a IA, e "fica por ." nunca sai',async()=>{
  const cfg={resumoNoFim:true};let c=conv('quanto dá 2 bauru e uma coca lata?');const f=fila(R({resposta:'O total fica em [[TOTAL]].',pedido:{}}),R({resposta:'Fica em [[TOTAL]].',pedido:{itens:[I('Bauru',{qtd:2}),I('Coca-cola lata')]}}));
  await responder(c,cfg,f);assert.equal(f.n,2);assert(c.msgs.at(-1).texto.includes('R$ 30,00* mais a entrega'),c.msgs.at(-1).texto);
  c=conv('quanto dá 2 bauru e uma coca lata?');await responder(c,cfg,fila(R({resposta:'Boa! O total fica em [[TOTAL]].',pedido:{}}),R({resposta:'Boa! O total fica em [[TOTAL]].',pedido:{}})));assert(!/fica em/.test(c.msgs.at(-1).texto));
  c=conv('quanto fica uma de frango G com borda de catupiry entregue no centro?');await responder(c,cfg,fila(R({resposta:'Fica [[TOTAL]] com a entrega.',pedido:{bairro:'Centro',itens:[I('Frango',{categoria:'Pizzas',tamanho:'G',borda:'Borda catupiry'})]}})));assert(c.msgs.at(-1).texto.includes('R$ 48,00'),c.msgs.at(-1).texto)});
await t('sugestão só entra depois do sim; pastel de frango é o médio; frases que confundem saem',async()=>{
  const cfg={resumoNoFim:true},pg={tipo:'entrega',endereco:'Rua 9, 120',bairro:casaR,pagamento:'pix'};
  let c=nova(),x=(await ver(c,'um misto simples e um x-tudo, rua 9 120, pix',{resposta:'X-Tudo não temos, mas o Exagerado é bem completo. Pode ser esse?',pedido:{...pg,itens:[I('Misto simples'),I('Exagerado')]}},cfg)).x;assert.deepEqual(c.pedido.itens.map(i=>i.nome),['Misto simples']);assert(x.startsWith('Anotei 1 Misto simples.')&&x.includes('Pode ser esse?'),x);
  await ver(c,'pode ser',{resposta:'Anotei!',pedido:{itens:[I('Misto simples'),I('Exagerado')]}},cfg);assert.equal(c.pedido.itens.length,2);
  x=(await ver(nova(),'um pastel de frango, rua 9 120, pix',{resposta:'Quer o médio ou o Residencial?',pedido:{...pg,itens:[I('Pastel frango')]}},cfg)).x;assert.equal(x,'Anotei 1 Pastel frango.\n\nVai querer mais alguma coisa?');
  x=(await ver(nova(),'boa noite, um x-egg, rua 9 120, pix',{resposta:'Boa noite! Com certeza! X-Egg anotado, viu? Já está quase pronto.',pedido:{...pg,itens:[I('X-Egg')]}},cfg)).x;assert(x.startsWith('Boa noite!')&&!/quase/.test(x),x);
  c=nova();await ver(c,'2 bauru, rua 9 120, pix',{pedido:{...pg,itens:[I('Bauru',{qtd:2})]}});x=(await ver(c,'demora quanto?',{resposta:'Até 60 minutos. Como você já confirmou o pedido, me manda o comprovante.',pedido:{}})).x;assert(x.startsWith('Até 60 minutos.')&&!/comprovante/.test(x),x);
  c=nova();await ver(c,'2 bauru, rua 9 120 quadra i, pix',{pedido:{...pg,obs:'quadra I',itens:[I('Bauru',{qtd:2})]}});assert.equal(c.pedido.obs,'');assert.equal(c.pedido.endereco,'Rua 9, 120, quadra I')});
await t('x-tudo não existe, promessa sem confirmação e observação que confunde',async()=>{
  const cfg={resumoNoFim:true},pg={tipo:'entrega',endereco:'Rua 9, 120',bairro:casaR,pagamento:'pix'};
  let c=nova(),x=(await ver(c,'um misto simples e um x-tudo, rua 9 120, pix',{resposta:'Anotei o Misto e o Exagerado!',pedido:{...pg,itens:[I('Misto simples'),I('Exagerado')]}},cfg)).x;assert(x.startsWith('Anotei 1 Misto simples.')&&x.includes('X-tudo não temos')&&x.endsWith('Pode ser ele?'),x);assert.equal(c.pedido.itens.length,1);
  await ver(c,'pode ser',{resposta:'Anotei o Exagerado!',pedido:{itens:[I('Misto simples'),I('Exagerado')]}},cfg);assert.equal(c.pedido.itens.length,2);
  for(const [f,n] of [['um x-burg','X-Burguer'],['um x-eg','X-Egg'],['x-calabresa','X-Misto de calabresa'],['um xis burguer','X-Burguer']]){const d=nova();await ver(d,f+', rua 9 120, pix',{pedido:{...pg,itens:[I(n)]}},cfg);assert.equal(d.pedido.itens.length,1,f)}
  c=nova();await ver(c,'2 bauru, rua 9 120, pix',{pedido:{...pg,itens:[I('Bauru',{qtd:2})]}});x=(await ver(c,'obrigado',{resposta:'Imagina! Já mandei seu pedido para a cozinha, te aviso assim que sair.',pedido:{}})).x;assert(!/cozinha/.test(x)&&x.includes('Posso confirmar'),x);
  c=nova();await ver(c,'1 exagerado e 1 bauru, rua 9 120, pix',{pedido:{...pg,itens:[I('Exagerado'),I('Bauru')]}},cfg);await ver(c,'não quero mais o bauru',{pedido:{obs:'tirar Bauru',itens:[I('Exagerado')]}},cfg);assert.equal(c.pedido.obs,'');
  c=nova();await ver(c,'3 bauru, rua 9 120, 20 no pix e o resto em dinheiro, sem troco',{pedido:{...pg,obs:'Pagar R$ 20,00 no Pix e o restante em dinheiro',itens:[I('Bauru',{qtd:3})]}},cfg);assert.equal(c.pedido.obs,'');assert.equal(c.pedido.divide.length,2);
  c=nova();await ver(c,'um x-egg',{pedido:{itens:[I('X-Egg')]}},cfg);x=(await ver(c,'mais um igual só que sem ovo',{resposta:'Anotei o X-Egg e o X-Misto sem ovo.',pedido:{itens:[I('X-Egg'),I('X-Misto',{obs:'sem ovo'})]}},cfg)).x;assert(x.startsWith('Anotei 1 X-Egg (sem ovo).')&&!x.includes('X-Misto'),x)});
}
await t('aceita cartão sempre avisa da taxa, uma vez só',async()=>{
  const cfg={cartao:'1,00'},vazioP=P({endereco:'',bairro:'',pagamento:null,itens:[]}),vai=async(fala,resposta,cf=cfg,c=conv(fala))=>{await responder(c,cf,fila(R({pedido:vazioP,resposta})));return c};
  let c=await vai('aceita cartão?','Boa noite! Aceitamos sim! Vai querer o quê?'),x=c.msgs.at(-1).texto;assert(x.startsWith('Boa noite! Aceitamos sim! No cartão tem só uma taxa da maquininha de R$ 1,00 por pedido. Vai querer'),x);
  x=(await vai('pode ser no cartão?','Combinado!')).msgs.at(-1).texto;assert(x.startsWith('Combinado! No cartão tem só uma taxa'),x);
  for(const z of ['No cartão tem uma taxa de R$ 1,00 da maquininha, mas no débito é direto.','No débito não tem taxa.','A taxa é só no crédito.']){x=(await vai('aceita débito?','Aceitamos sim! '+z+' Vai querer o quê?')).msgs.at(-1).texto;assert.equal(x,'Aceitamos sim! No cartão, crédito ou débito, tem uma taxa da maquininha de R$ 1,00 por pedido. Vai querer o quê?')}
  x=(await vai('aceita cartão?','Aceitamos crédito e débito, com taxa de R$ 1,00 da maquininha. No Pix não tem taxa.')).msgs.at(-1).texto;assert(x.endsWith('No Pix não tem taxa.')&&x.startsWith('Aceitamos crédito e débito, com'),x);
  c.msgs.push({de:'cliente',texto:'e aceita débito?'});await vai('', 'Aceitamos sim!',cfg,c);assert(!c.msgs.at(-1).texto.includes('taxa'));
  for(const [f,r,cf] of [['aceita cartão?','Aceitamos! Tem uma taxa de R$ 1,00 da máquina.',cfg],['aceita cartão?','Aceitamos sim!',{}],['aceita pix?','Aceitamos sim!',cfg]]){x=(await vai(f,r,cf)).msgs.at(-1).texto;assert.equal((x.match(/taxa/g)??[]).length,r.includes('taxa')?1:0,x)}
  c=conv('2 bauru');c.estado='cozinha';c.confirmado=Date.now()-3e5;c.pedido=P();c.msgs.push({de:'bot',texto:'Pedido confirmado!'},{de:'cliente',texto:'aceita cartão?'});await responder(c,cfg,fila(R({resposta:'Aceitamos sim!'})));x=c.msgs.at(-1).texto;assert(x.includes('R$ 1,00')&&c.pedido.pagamento==='pix',x);
});
await t('frase cortada pela comanda sai inteira',async()=>{
  for(const [a,b] of [['Beleza, tá certo! Só um detalhe: no cartão tem uma taxa de R$ 1,00 da maquininha.\n\nConfirma se está tudo certinho para eu fechar sua [[COMANDA]]?','da maquininha.\n\n*Seu pedido*'],['Anotei! Dá uma olhada [[COMANDA]] Tudo certo?','Dá uma olhada\n\n*Seu pedido*'],['Ficou assim:\n\n[[COMANDA]]\n\nTudo certo?','Ficou assim:\n\n*Seu pedido*']]){const c=conv('calabresa G, rua A 10, cartão');await responder(c,{cartao:'1,00'},fila(R({pedido:P({pagamento:'cartao'}),resposta:a}),R({pedido:P({pagamento:'cartao'}),resposta:a})));const x=c.msgs.at(-1).texto;assert(x.includes(b)&&!x.includes('fechar sua')&&/Tudo certo\?$/.test(x),x)}
});
await t('faixa de preço do suco vem do cardápio',async()=>{
  const diz=async(resposta,cfg={})=>{const c=conv('o que tem de bebida?');await responder(c,cfg,fila(R({pedido:P({endereco:'',bairro:'',pagamento:null,itens:[]}),resposta})));return c.msgs.at(-1).texto};
  assert((await diz('Se preferir suco, temos os de 400ml entre R$ 5,00 e R$ 7,00.')).includes('entre R$ 5,00 e R$ 6,00.'));
  let y=await diz('Os sucos de 400ml custam R$ 5,00 (goiaba, manga, acerola e maracujá) e as vitaminas também variam entre R$ 6,00 e R$ 7,00. Também temos Cajuína de 1L por R$ 10,00.');
  assert(y.startsWith('Os sucos de 400 ml custam R$ 5,00 (goiaba, manga e acerola) e R$ 6,00 (maracujá e cajá) e as vitaminas também variam entre R$ 6,00 e R$ 7,00. Também temos Cajuína'),y);
  for(const z of ['Os sucos de goiaba, manga e acerola são R$ 5,00, e os de maracujá e cajá são R$ 6,00.','O suco de maracujá 400ml custa R$ 6,00.'])assert((await diz(z)).includes(z),z);
  assert((await diz('Sucos e vitaminas de R$ 5,00 a R$ 7,00.')).includes('R$ 7,00'));
  assert((await diz('Suco de R$ 5,00 a R$ 7,00.',{falta:'Suco maracujá 400ml, Suco cajá 400ml'})).includes('por R$ 5,00'));
});
await t('"Avenida 80" é a casa 80 da avenida',async()=>{
  const B='Residencial Raquel de Queiroz',vai=async(endereco,resposta='Anotei!')=>{const c=conv('x-egg, '+endereco+', pix');await responder(c,{},fila(R({pedido:P({endereco,bairro:B,itens:[{nome:'X-Egg',qtd:1}]}),resposta})));return c};
  for(const [a,b] of [['Avenida 80','Avenida, nº 80'],['av 80','Avenida, nº 80'],['Av. 80','Avenida, nº 80'],['Avenida, nº 80','Avenida, nº 80'],['Avenida, 80','Avenida, nº 80'],['Avenida casa 80','Avenida, nº 80'],['Avenida número 80','Avenida, nº 80'],['Avenida 80, quadra B','Avenida, nº 80, quadra B'],['Avenida 9, 120','Avenida 9, 120'],['Avenida 9, nº 120','Avenida 9, nº 120'],['Avenida 9, casa 120','Avenida 9, casa 120'],['Avenida Brasil, 80','Avenida Brasil, 80'],['Rua 9, 120','Rua 9, 120']]){const c=await vai(a),x=c.msgs.at(-1).texto;assert.equal(c.pedido.endereco,b);assert(x.includes(b)&&!/número da casa/.test(x),x)}
  const c=await vai('Avenida 80','Anotei! Qual o número da casa?');assert(!/Qual o número/.test(c.msgs.at(-1).texto));
  const d=await vai('Rua 9');assert.equal(d.msgs.at(-1).texto,'Qual é o número da casa?');
});
await t('"quero esse" com mais de uma opção pergunta qual',async()=>{
  const vazioP=P({tipo:null,endereco:'',bairro:'',pagamento:null,itens:[]}),vai=async(bot,fala,nome,extra={})=>{const c=conv('tem pastel de calabresa?');c.msgs.push({de:'bot',texto:bot},{de:'cliente',texto:fala});c.pedido={...c.pedido};await responder(c,{},fila(R({pedido:{...vazioP,...extra,itens:[{nome,qtd:1}]},resposta:'Anotei!'})));return c};
  const tres='Temos os residenciais de frango, carne de sol e carne, que levam calabresa. Qual você quer?',nomes='Temos o Residencial frango (R$ 13,00), o Residencial carne de sol e o Residencial carne.';
  for(const b of [tres,nomes,'Não temos o pastel de calabresa, mas o Residencial frango (R$ 13,00) leva calabresa e bacon, e o Residencial carne de sol (R$ 15,00) também leva, e o Residencial carne também. Qual deles você prefere?'])for(const f of ['quero esse então','pode ser esse','vou querer esse, rua 9 120, pix']){const c=await vai(b,f,'Residencial frango'),x=c.msgs.at(-1).texto;assert(x.includes('Qual deles você quer: *Residencial frango*, *Residencial carne de sol* ou *Residencial carne*?'),x);assert.equal(c.pedido.itens.length,0)}
  const e=await vai(tres,'quero esse, rua 9 120, pix','Residencial frango',{tipo:'entrega',endereco:'Rua 9, 120',pagamento:'pix'});assert.equal(e.pedido.endereco,'Rua 9, 120');
  for(const [b,f,n] of [['Temos o Residencial frango, que leva frango, carne e calabresa.','quero esse então','Residencial frango'],['Temos o Residencial carne de sol.','quero esse','Residencial carne de sol'],[tres,'quero esse de frango','Residencial frango'],['A Nordestina leva carne de sol e calabresa.','quero essa','Nordestina']]){const c=await vai(b,f,n);assert(!c.msgs.at(-1).texto.includes('Qual deles'),c.msgs.at(-1).texto)}
});
await t('não pede o comprovante antes da chave',async()=>{
  const vai=async(resposta,fala='calabresa G, rua A 10, pix')=>{const c=conv(fala);await responder(c,{resumoNoFim:true},fila(R({resposta})));return c.msgs.at(-1).texto};
  const x=await vai('Anotei! Pode mandar o comprovante do Pix quando puder!');assert(!x.includes('comprovante')&&x.startsWith('Anotei'),x);
  assert(!(await vai('Pode mandar o comprovante do Pix quando puder!')).includes('comprovante'));
  assert((await vai('O preparo começa depois que o comprovante for conferido.','calabresa G, rua A 10, pix. demora?')).includes('comprovante'));
  assert(!(await vai('Anotei! Já estou passando o pedido para a cozinha, tá certo?')).includes('cozinha'));
  assert((await vai('Pode mandar o comprovante por aqui.','calabresa G, rua A 10, pix. mando o comprovante por aqui?')).includes('comprovante'));
});
await t('observação que só repete a quantidade ou a divisão sai',async()=>{
  const c=conv('deixa um x-burguer só');await responder(c,{},fila(R({pedido:P({itens:[{nome:'X-Burguer',qtd:1,obs:'Tirar 1 unidade'}]})})));assert.equal(c.pedido.itens[0].obs,'');
  const d=conv('deixa sem ovo');await responder(d,{},fila(R({pedido:P({itens:[{nome:'X-Egg',qtd:1,obs:'tirar 1 ovo'}]})})));assert.equal(d.pedido.itens[0].obs,'tirar 1 ovo');
  const e=conv('3 bauru, 20 no pix e o resto em dinheiro, sem troco');await responder(e,{},fila(R({pedido:P({obs:'Pix de R$ 20,00',itens:[{nome:'Bauru',qtd:3}]})})));assert.equal(e.pedido.obs,'');
});
await t('pagamento dividido explica a taxa do cartão',async()=>{
  const B='Residencial Raquel de Queiroz',cfg={cartao:'1,00'},c=conv('x-egg pra rua 9 120. 5 vai ser no pix e 7 vai ser no cartão');await responder(c,cfg,fila(R({pedido:P({endereco:'Rua 9, 120',bairro:B,itens:[{nome:'X-Egg',qtd:1}]})})));
  assert(c.msgs.at(-1).texto.includes('R$ 5,00 no Pix e R$ 8,00 no cartão (já com a taxa de R$ 1,00 da maquininha)'),c.msgs.at(-1).texto);
});
console.log(n,'testes;',Bot.regras({}).length,'caracteres de regras');
