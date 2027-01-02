# Changelog

All notable changes to SimpleCapital are listed here. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and versions follow [Semantic Versioning](https://semver.org/).

SimpleCapital is an independent evolution of the original open-source work by [IamAndelib](https://github.com/IamAndelib).

## [1.5.67] — 2026-12-30

### Changed

- Paridade da correção do conector de IA pedida pelo Sócrates em 30/12/2026, sem densidade nova: as instruções de conexão não levam mais a chave (nem no corpo, nem no endereço do conector) — são duas cópias separadas, instruções para a conversa e chave em campo próprio, para colar só no campo de autenticação/Bearer da IA, com aviso de que colar a chave na conversa a deixa exposta no histórico. Dinheiro direto continua nunca pré-marcado e marcar à mão mostra o aviso de risco na hora (a IA paga, transfere e recebe sem aprovação no app). Validade padrão de 1 ano dita na criação e data visível na lista e na folha da chave nova; revogar para a chave na hora, e o novo Trocar chave cria a substituta e revoga a anterior (invalidada), avisando na folha se a revogação falhar. Uso por chave: último uso com a última chamada e o resultado na própria conexão, e a atividade recente mostra ferramenta, resultado e mensagem. Textos nos 9 idiomas; suíte 54 ampliada (77 checks, 360/393/412px e texto 1,3x com prints), sem enfraquecer checks.
AI connector parity: the connection instructions carry no key (not in the text, not in the connector address) — instructions and key are copied separately, the key only into the AI's authentication/Bearer field, with a warning that pasting it in the chat exposes it in the history. Direct money is never pre-checked and checking it shows the risk warning. One-year default validity stated on creation, date visible in the list and on the new-key sheet; revoking stops the key at once, and the new Replace key creates the substitute and revokes the old one. Per-key usage: last use with the last call and its result on the connection itself.

## [1.5.66] — 2026-12-30

### Fixed

- Fatura fechada não paga acompanha a edição do cartão (30/12/2026, ocorrência do Sócrates; só prevenção, dado atual intacto). A causa estava no backend compartilhado: editar vence_dia/fecha_dia depois do fechamento gravava a regra nova valendo só da fatura aberta, então a fechada mantinha o vencimento antigo. A migration do CapitalFlow faz a regra valer da fatura fechada não paga e não vencida; paga ou vencida é histórico. Aqui, o resolvedor espelhado já lê a regra vigente no sync — travado na suíte 59: fatura fechada mostra o vencimento novo e o mês anterior continua no antigo.
Closed unpaid invoice follows a card due-day edit (shared backend rule); paid or overdue history unchanged, locked in suite 59.

## [1.5.65] — 2026-12-28

### Fixed

- Rosca da inicial redonda de verdade e linhas ligando (28/12/2026, Sócrates sobre o print da 1.5.64: "Não esta redondo" e "As linhas nao ligam"). A causa não era o anel pintado (190×189px em 393px): os ícones ficavam no topo dos tiles, a 133px do centro embaixo e 163px em cima, então o conjunto lia como um ovo; e as linhas paravam 3px antes do ícone, as de cima embaixo do % (34px de vão). Agora os centros dos ícones ficam num círculo concêntrico ao donut (150,5px em 393px, igual em volta), com o bloco nome+% reservado embaixo do ícone na inicial e em Configurações (prévia nas mesmas posições, arrastar acompanhando), e cada linha sai da borda da fatia e toca a borda do seu ícone, deslizando pela fatia e ao redor do ícone — e dobrando uma vez ao redor do rótulo quando uma reta cruzaria nome/% (fatia pequena no topo). Sem remover nada: categorias, nomes, percentuais, centro e cores mantidos, donut no tamanho de antes (206px em 393px com nomes, 216px em 412px). Suíte 97 nova (55 checks, 360/393/412px, fonte 1x/1,3x/2x — o app limita o texto a 1,3x): centros equidistantes, vão linha→ícone ≤0,1px, nenhuma linha cruzando outra nem passando por cima de nome/%.
Home ring truly round — category icons on a circle concentric with the donut instead of an egg — and every leader line touching its slice and its icon, bending around the label when a straight line would cross it.

## [1.5.64] — 2026-12-28

### Fixed

- Fila confirmada pelo Sócrates (28/12/2026): ícone B · Barras, diálogos em português e rosca circular. O seletor de apresentação em Ajustes ganha o ícone B escolhido (3 barras horizontais de tamanhos diferentes, verde cheia, azul 72%, âmbar 46%, claro e escuro) na miniatura de Barras, o equivalente real do arco do print — a fileira saldo+arco+carteira+balão não existe nesta main. Diálogos em inglês com o app em pt-BR: a varredura completa (catálogos dos 9 idiomas, literais visíveis, aria/placeholder, strings Android, telas percorridas em pt-BR) achou o inglês vindo do servidor — mensagem crua do Supabase/PostgREST ("Invalid login credentials", "permission denied…") ia para aviso/diálogo/campo em ~15 pontos; agora passa por um tradutor (casos conhecidos em português, mensagem PT da RPC como veio, inglês desconhecido vira a reserva com o original no console), só em pt-BR, outros idiomas intactos. Também: "Outras apresentações e rotação" era PT fixo em todos os idiomas e virou texto de catálogo nos 9; o seletor de moedas caía no nome em inglês quando a web view não conhece a moeda e agora cai no português (162 moedas). Rosca da inicial: medida no print dele (347×346px) e no navegador (360/393/412px, fonte 1.3x/2x) ela já é circular; a caixa da apresentação e o centro ganham trava quadrada (aspect-ratio, sem encolher no flex) para nunca achatar — quem cede altura é o desenho redesenhado menor, conteúdo e cor do centro intactos. Suíte 96 nova (51 checks); snapshot EN regenerado só nas linhas corrigidas.
Bars icon B in the presentation picker, server errors in Portuguese with the app in pt-BR (never raw English on screen), the presentation selector's heading translated in all 9 languages, currency names falling back to Portuguese, and the Home ring locked square so it can never flatten.

## [1.5.63] — 2026-12-28

### Changed

- Fila de simplicidade decidida pelo Sócrates ("Decida", 28/12/2026). Conferência: direção reconhecida sem alternador Pagamento/Recebimento (troca pelo caminho discreto; ambígua mantém o alternador); categoria provável pré-selecionada (aviso/descrição/histórico), corrigível, e sem pista a neutra — gravar nunca trava por categoria. Ao abrir, no máximo uma interrupção (sugestões novas primeiro; conferência de saldos fica no sino se algo já interrompeu). Home: círculo e barras à mostra, outras apresentações e rotação recolhidas em Ajustes (rotação nasce desligada, escolha existente respeitada); barra de saldo com 2 painéis (contas e crédito disponível). Carteira essencial primeiro (contas/cartões/dívidas), gastos/cofrinho/empréstimos tomados/outros bens recolhidos. Ajustes em índice recolhido; IA vira linha-resumo com aprovações pendentes visíveis; teto de consumo só na tela de consumo e atualização só no sino (Ajustes vira atalho). Arrastar chip de conta da inicial sai (não gravava ordem). Resumo: gráfico e categorias à mostra, reflexão/naturezas recolhidas. Ficha do contrato sincronizado: Receber logo após o resumo; prazo/prazo extra/cobrança recolhidos. Nenhuma função removida, nenhuma baixa real.
Simpler by decision: recognised direction and category without toggles or save blocks, one interruption on open, essential-first Home/Wallet/Settings, duplicates collapsed to one place each.

## [1.5.62] — 2026-12-28

### Fixed

- Seis defeitos leves do teste no navegador (28/12/2026), sem remover função: o aviso (snackbar) sai de baixo — onde cobria Dívida/Emprestar na inicial e os campos Moeda/Saldo da folha de conta nova — e vira pílula compacta no topo, sem roubar toque (Desfazer continua tocável); a busca vazia, sem buscas recentes, explica o que digitar em vez de tela em branco; o cartão 5/6 da inicial não repete mais "Patrimônio líquido" dos dois lados (à esquerda vai o destino, Carteira, como nos outros cartões); o teto de consumo antes de escolher moeda mostra "Por dia" / "Em 7 dias" sem parênteses vazios; "0 lançamentos" no plural (o CLDR agrupa o 0 do português com o singular) e a apresentação Barras rotula a contagem como Gastos — ela conta só despesas do período, enquanto o cartão conta todos os lançamentos, empréstimo incluído; Transferir com uma conta só explica antes, num diálogo que dá para fechar, em vez de jogar direto no cadastro de conta nova com só um aviso passageiro. Textos novos nos 9 idiomas; suíte nova 94 (360/393/412px e texto 1.3x) e 34 adaptada ao diálogo, sem enfraquecer checks.
Six small fixes from the browser test pass: the message bar moves to a compact pill at the top so it never covers buttons or fields, empty search explains what to type, the net-worth card stops repeating its caption, cap labels drop empty parentheses before a currency exists, Portuguese counts read "0 lançamentos" and Bars labels its expense-only count as Expenses, and Transfer with one account explains first in a dialog you can leave.

## [1.5.60] — 2026-12-28

### Changed

- Auditoria de identidade (Sócrates, 28/12/2026 00:57 Manaus: "Faz uma auditoria, a identidade do SimpleCapital é o que? Nao é a simplicidade?"). Ruído claro corrigido sem remover função nem quebrar paridade: conexão de IA nova nasce com `money` (com aprovação no app, padrão do CapitalFlow) e nunca `money_direct` pré-marcado; botão Conectar duplicado da seção IA sai; compra no cartão sem reconhecimento mostra "+ Parcelada" discreto em vez do alternador À vista/Parcelada, e parcelada reconhecida sem ambiguidade não repete o alternador "o valor acima é"; chips Empréstimo concedido/Transferência da conferência recolhem em "É outra coisa?"; configuração da caixa de notificações (fontes) recolhe e o interruptor duplicado em Ajustes sai; Novo Contrato mantém nome/WhatsApp/modalidade/principal/juros/parcelas e recolhe CPF/origem/datas/multa/mora (defaults) em "Mais opções", sem prévia vazia explicando o óbvio.
Simple means simple: approval-gated AI money by default, discreet installment entry, collapsed defaults and notification settings, duplicate controls removed.

## [1.5.59] — 2026-12-28

### Changed

- Cliente reconhecido, sem alternador Cliente/Entrada comum (pedido do Sócrates em 28/12/2026 00:31 Manaus: "Se ja reconheceu qual a necessidade de um botao aleatório?", em paridade com o CapitalFlow). Na conferência de recebimento, quando o nome de quem mandou reconhece um único cliente, a tela abre direto como entrada de cliente (cliente sugerido numa linha com selo e Trocar, modalidade e ferramentas na própria tela), sem mostrar os chips Cliente/Entrada comum. Trocar para entrada comum continua possível pelo caminho discreto dentro do Trocar ("Não é pagamento de cliente? Registrar como entrada comum"); ao trocar, o alternador volta para poder retornar. Sem reconhecimento ou com nome ambíguo, o alternador aparece como antes. Suíte 92 ampliada (reconhecido sem alternador nas três larguras, caminho discreto, ida e volta) sem enfraquecer checks; screenshots antes/depois 360/393/412px com dados fictícios fora do repo. Sem migration; nenhuma baixa real.
When the sender is already recognised as a client, the review opens straight as a client receipt with no Client/Common entry toggle; switching to a common entry stays possible inside the Change picker, and the toggle returns once you switch.

## [1.5.58] — 2026-12-27

### Changed

- Conferência limpa (pedidos do Sócrates em 27/12/2026 21:36–21:38 Manaus, prints da tela de conferência de recebimento: "Coloque outro nome, folha não. E olhe nas imagens, esses textos vermelhos, n quero isso. Fora que os clientes assim tbm n, consumindo espaço. Mude isso" + "Essas informações nem precisa"). A configuração "Folha automática ao abrir" vira "Avisos ao abrir o app" (9 idiomas; nenhum "folha" visível restante, inclusive a cor Verde-folha vira Verde-musgo). Os textos vermelhos de aviso saem da tela por completo, nem em tom discreto: linha de origem do aviso/banco/conta sugerida (conferência e conta que recebeu), veredito de duplicidade na conferência (segue na lista e no diálogo ao salvar), aviso de fatura, reconhecimento detalhado (categoria provável/motivo, conta×cartão a conferir), sinal de cliente sugerido e explicação de compra parcelada reconhecida/ambígua — a sugestão continua pré-selecionada e corrigível (conta, cartão, categoria, cliente, parcela), sem texto explicando origem/confiança e sem marca tracejada vermelha; erro real/bloqueio continua visível (campo destacado com motivo, diálogo de duplicidade ao salvar, parcela ambígua exige escolha). A grade de clientes abertos sai: só o cliente sugerido/escolhido numa linha, com selo Sugerido quando é sugestão, e botão Trocar que abre busca + lista recolhida (candidatos ambíguos primeiro; escolher fecha); sem cliente sugerido, "Nenhum cliente escolhido" + Escolher com a mesma busca/lista. Contas seguem nos chips compactos aprovados. Suíte nova 92 (22 checks) + 80/83/85 atualizadas sem enfraquecer (pré-seleção continua travada), vizinhas 70/72/73/75/76/81/91 verdes, snapshot EN só no nome da configuração, lint/unit verdes; screenshots antes/depois 360/393/412px com dados fictícios fora do repo. Sem migration; nenhuma baixa real.

## [1.5.57] — 2026-12-27

### Changed

- Chip de conta compacto (print do Sócrates em 27/12/2026 do chip "RecargaPay R$ 1.820,40" com nome e valor lado a lado: "dava pra ficar o nome em cima e o valor embaixo. Ai diminuia o tamanho do botão"). Nos chips/cartões de conta o nome fica em cima e o valor embaixo, com o emblema à esquerda nas duas linhas e a etiqueta Conta/Cartão à direita: seletor de conta das folhas (lançamento, transferência, empréstimo, pagamento e destino do recebimento — este último passa a mostrar o saldo, como os outros); a fileira de contas da inicial já tinha nome em cima e valor embaixo, com a etiqueta ao lado do valor, e foi conferida no mesmo desenho. Nome longo quebra inteiro dentro da tela, nunca cortado. O botão fica da largura da linha mais larga, não nome + valor somados (chip RecargaPay do seletor media 224px; a suíte trava o teto em 190px). Auditoria em 360/393/412px e texto 1.3x (suíte nova 91, 24 checks): nome acima do valor e sem corte de nome nem valor; suítes vizinhas 36/74/84/85 verdes, lint/unit verdes. Sem migration; nenhuma baixa real.

## [1.5.56] — 2026-12-27

### Added

- Sino com todos os eventos, não só a atualização (pedido do Sócrates em 26/12/2026, paridade com o sino do CapitalFlow): o painel passa a se chamar Notificações e lista, do mais urgente para o menos, parcelas a receber e a pagar (empréstimos locais, contratos e dívidas do CapitalFlow) que vencem em até 2 dias, vencem hoje ou estão vencidas — nunca com prazo extra vigente —, faturas de cartão do CapitalFlow que vencem em até 3 dias ou estão vencidas (some depois de paga aqui, à espera da sincronização), sugestões de notificação ainda por conferir (radar, últimos 7 dias), a conferência de saldos de hoje em aberto, lançamentos planejados a confirmar e o backup automático sem acesso à pasta ou com erro. Vencidas, de hoje e o backup aparecem em destaque; tocar numa linha abre a ficha, a caixa de sugestões, a conferência, o planejamento ou a configuração do backup. O número no sino soma os eventos e a atualização (que continua acesa da detecção até instalar e vem primeiro no painel enquanto espera); o nome falado diz quantos são. Valores seguem o Ocultar saldos. Tudo calculado do que o app já tem, nada gravado nem enviado. Textos nos 9 idiomas; suíte e2e 89.

## [1.5.55] — 2026-12-27

### Fixed

- Seção Consumo fora da frente (item 40 da fila; print do Sócrates em 27/12/2026 08:15 da folha "Pegar dinheiro emprestado": "Identifica o bug. Quero q remova da frente toda essa sessão, deixe dentro de alguma tela onde n atrapalhe"). O bug: a barra Consumo + chips Hoje/7d/15d/30d/Mês da inicial estava numa camada acima da folha e vazava por cima dela, sobrepondo "+ Adicionar taxas". A seção saiu da inicial e de qualquer overlay: o bloco inteiro (Consumo do período, Retornável saiu/voltou, Transf./fatura e alerta do teto, com os chips de período) vive agora dentro da Carteira, no fluxo da página, onde não atrapalha; a folha da conta mantém o bloco como antes e tocar na linha de naturezas segue abrindo posição e teto. Causa corrigida na raiz: folha/modal (e folha sobre folha, pop, calculadora, menu e aviso) ficam acima de qualquer elemento da tela de trás — inclusive a faixa sazonal, que também estava acima da folha. Auditoria em 360/393/412px (suíte 84 reescrita, 38 checks): inicial sem a seção e com o círculo respirando, folha de empréstimo sem nenhum vazamento da tela de trás (grade de pontos sobre o painel), Carteira com a separação completa e troca de período no lugar; suítes vizinhas 24/67/68/69/79 verdes, snapshot EN regenerado (só o bloco Consumo muda de lugar), lint/unit verdes. Sem migration; nenhuma fatura real baixada.

## [1.5.54] — 2026-12-26

### Changed

- Conferir recebimento de cliente em paridade com o CapitalFlow 1.0.1132 (item 39 da fila; pedidos do Sócrates em 26/12/2026 18:29–18:53 Manaus: folha complexa, sem ferramentas de recebimento/modalidade, botão cortado; instituição reconhecia mas o nome do cliente não; "se ja tem o nome do cliente, ja sugere ele. E ai nesse caso ele pagou o juros, renovando o contrato"; "E a descrição tbm"). Folha simples: topo quem mandou + valor, linha única tipo · instituição · conta reconhecida, veredito só no alerta de duplicidade, reconhecimento detalhado recolhido, um primário curto inteiro no rodapé fixo (Revisar recebimento → Registrar recebimento), sem corte em 360/393/412px. Ferramentas embutidas na mesma folha reutilizando o motor oficial (RPCs process_*_v4/acordo, sem outra janela nem segunda entrada na Carteira): modalidade Integral · Só juros · renovar · Juros + atraso · Parcial derivada do valor (valor igual aos juros em ciclo recorrente abre em Só juros · renovar, renovação pelo RENEW_KEEP_PENDING existente; Parcial limpa e foca o valor), valor do aviso preservado, forma Pix/Dinheiro/Transferência/Cartão/Boleto/Outro (Pix do aviso abre em Pix), conta que recebeu pré-selecionada pela instituição única e trocável, data do aviso sem futuro, encargos/perdão e detalhamento recolhidos; acordo com integral/parcial e perdoar encargos existente. Parser nativo extrai quem mandou em mais redações (rótulo pagador/remetente/origem, "recebeu … de NOME", "Pix de NOME", "NOME enviou …", minúsculas, limpeza de genéricos; texto bruto nunca persistido). Nome já sugere o cliente (exact/strong; abreviado único é chute fraco sinalizado "confira"; ambíguo mostra candidatos sem pré-vincular; apelido do devedor casa; contrato sugerido pelo valor total ou só juros quando único). Descrição sugerida editável em cima (quem mandou + modalidade, ex. "Pix recebido de Cliente Exemplo — juros, renovação do contrato (parcela 3)"), seguindo modalidade/cliente até edição manual, gravada como p_reason da operação oficial; entrada comum abre com a descrição sugerida no topo; acordo/oferta sem campo na RPC atual, sem campo falso. Evento de baixa identifica contrato/parcela e só marca no Registrar. Suíte nova 85 (35 checks) + parser nativo; screenshots antes/depois 360/393/412px com dados fictícios fora do repo. Sem migration/RPC nova, nenhuma baixa real; homologação no aparelho pendente.

## [1.5.53] — 2026-12-26

### Changed

- Home sem espremer (item 38 da fila; print do Sócrates em 26/12/2026 14:51: "Tá espremido, sei que pedi a separação dos gastos, mas so deixe ele aparecer se [clicar] no hoje ou no 7 dias etc, clica ai a informação desce suavemente, clicou fora some, sem expremer a tela" + "Olha o círculo, principalmente a parte de debaixo"). Na inicial ficam só o rótulo Consumo e os chips Hoje/7/15/30/Mês; o detalhe da separação (Consumo do período, Retornável saiu/voltou, Transf./fatura e alerta do teto) não fica mais fixo colado nos ícones inferiores do círculo — tocar num período faz a informação descer suavemente num cartão sobre a tela, sem ocupar altura, sem espremer o círculo e sem empurrar −/transferência/+ nem Dívida/Emprestar; tocar fora, Esc ou tocar de novo no mesmo período fecha suavemente e a home volta a respirar; trocar de período com o cartão aberto troca os valores no lugar. Tocar na linha de naturezas do cartão continua abrindo a folha com posição e teto; a folha da conta mantém o bloco inteiro visível como antes. Auditoria em 360/393/412px fechado e aberto (suíte nova 84, 72 checks): ícones do círculo sem corte nem sobreposição, respiro sob os % da fileira inferior, sem vão morto círculo→indicador, cartão sem cobrir os botões inferiores, círculo e botões imóveis ao abrir/fechar; em 360px a rosca cresce de 324 para 352px com o bloco fechado. Sem migration; nenhuma fatura real baixada.

## [1.5.52] — 2026-12-26

### Added

- Leitor de notificação modernizado em paridade com o CapitalFlow 1.0.1130 (item 37 da fila; pedidos do Sócrates em 26/12/2026: "libera essa leitura pra tudo que é banco, o sistema deveria detectar o que tem instalado" + reconhecimento melhor, regras determinísticas primeiro e IA não implementada — o plano de IA já está no CapitalFlow aguardando aprovação dele, nenhum dado financeiro sai do aparelho). Detecção automática de fontes: catálogo de 31 fontes/33 pacotes (19 novos conferidos na Play Store em 26/12: Itaú, Banco do Brasil, CAIXA, CAIXA Tem, Santander, PagBank, Sicoob, Sicredi, Banrisul, Neon, next, Digio, Safra, Banco PAN, Banco BMG, BTG Pactual, XP, Stone, Google Carteira) com `<queries>` espelhado no manifesto; a configuração mostra os instalados neste aparelho primeiro com selo instalado/não instalado e botão "Ligar leitura de todos os instalados"; app financeiro instalado, não marcado e nunca apresentado vira aviso visível "Novo app financeiro detectado" (Ligar leitura/Agora não), nunca lido em silêncio — sem escolha gravada, as fontes lidas continuam sendo as 12 de antes, e a leitura segue permissão do Android + fonte marcada (sem permissão, orienta e abre a tela de autorização, sem contornar). Reconhecimento por tipo: compra em conta/cartão, Pix/transferência enviada/recebida, pagamento de fatura × aviso de fatura (fechou/vence entra como aviso que abre na classificação Baixar fatura dizendo que ainda não é pagamento, sem casar com despesa igual), estorno/reembolso e salário/benefício como recebimento, boleto, saque, tarifa/encargo, recarga, corrida e venda; compra parcelada do item 32 preservada. Conta × cartão explícito ou chute sinalizado "a conferir" (carteira Samsung Pay/Google Carteira avisa que o banco não veio no aviso), quem mandou/recebeu nos dois sentidos (inclusive rotulado destinatário/favorecido/pagador), instituição origem/destino com conta/cartão único pré-selecionado e chute sinalizado como na 1.5.48, categoria provável com motivo na linha do radar e na folha (tipo do aviso, histórico do dono p/ o estabelecimento e palavras do estabelecimento; categoria sincronizada com o nome canônico vence a embutida), pré-selecionada e trocável, sem pista abre sem categoria. Sugestão sempre p/ confirmar, nada lança sozinho, texto bruto nunca persiste (só tipo/modo/final/estabelecimento/valor), sem migration; nenhuma fatura real baixada. Suíte nova 83 trava a classe (38 checks) e os testes do parser nativo cobrem tipos/modo/catálogo.

## [1.5.51] — 2026-12-26

### Changed

- Janela de confirmação e varredura da classe em paridade com o CapitalFlow 1.0.1129 (item 36 da fila; pedido do Sócrates em 26/12/2026: teclado cobrindo botões, salvar/confirmar apagado sem dizer o que falta, obrigatório sem erro visível, corte em largura real). No SimpleCapital não há arquivamento de contrato com justificativa (isso é só do CapitalFlow); a paridade é a classe inteira, tela a tela: o botão de confirmar de toda folha de formulário (lançamento, transferência, empréstimo, conta, categoria, bem, saldo real, pagar empréstimo, meta, guardar/retirar, planejamento, teto, contrato, condição de recebimento, prazo extra, editar dívida, unificar, recebimento, pagar fatura/dívida, conexão com IA, login, doação e emoji) fica fixo acima do teclado, e o rodapé dos diálogos (Cancelar/Confirmar e respostas empilhadas, inclusive data/período/hora) também — antes meta, IA, condição e o diálogo de data cortavam com o teclado aberto, e saldo real/pagar empréstimo ficavam presos dentro do card. Salvar sem preencher destaca cada campo faltante com o motivo logo abaixo, rola até ele e foca, em vez de só um aviso passageiro (bem, conta, categoria, saldo real, encargo/extra, empréstimo e sua edição/pagamento, meta, teto, planejamento, contrato, doação, condição, recebimento, editar dívida, pagar, prazo extra, login, unificar, IA, tipo novo, cor e emoji). Confirmar apagado diz o porquê: recebimento sem parcela aberta, Nova conexão com IA no limite de 10 e Excluir todos os dados sem dados. O digitado não some ao redesenhar: data do unificar ao trocar principal/modo, observação da condição ao trocar de parcela e teto digitado ao alternar o interruptor; meta, guardar/retirar e unificar entraram na guarda anti-fechar acidental. Conferido em 360/393/412px com teclado simulado (janela de 430px): confirmar visível e corte horizontal zero em todas as folhas e diálogos; suíte nova 82 trava a classe (139 checks). Sem migration; nenhuma fatura real baixada.

## [1.5.50] — 2026-12-26

### Added

- Reconhecer compra parcelada + reconhecer a instituição (item 32 da fila, paridade CapitalFlow 1.0.1128; pedido do Sócrates em 25/12/2026): parser compartilhado (parcela N de M, parc. N/M, Nx de R$, em Nx; no extrato também N/M e N de M) com parcela atual, total de parcelas e sentido do valor — padrão nu fora de extrato, "10x" solto e padrões conflitantes são ambíguos sinalizados e corrigíveis na janela de conferência (exige escolher o sentido e confirmar a parcela atual), nunca chutados; data não vira parcela. Radar/histórico mostram instituição, final, Parcela N/M e total da compra; o nativo guarda só número/total/sentido, nunca texto cru. Confirmar grava UMA despesa pelo total restante com as parcelas futuras vinculadas à mesma compra (cartão do CapitalFlow pela RPC oficial com restantes + marca [PARC_INICIAL:N/M]; cartão local pelo metadado do lançamento), consumo conta uma vez sem repetir o total a cada mês nem duplicar no gasto/teto (item 31 preservado). Manual reconhece na descrição (ajuste manual vence; apagar o padrão desfaz); importação existente (backup/extrato da fatura) no mesmo parser, ambíguo sinalizado. Duplicidade casa também pelo valor da parcela, inclusive a parcela seguinte meses depois. Instituição (banco/cartão de origem, com final) exibida em toda notificação/lançamento — radar, histórico, janela, seletores, listas e extrato da fatura — com pré-seleção só em correspondência única e chute sinalizado (folha 1.5.48 preservada). Sem migration; nenhuma fatura real baixada. Ressalva igual à do CapitalFlow: a RPC só recebe valor+quantidade, total/restante exatos, centavos podem redistribuir entre as parcelas restantes.

## [1.5.49] — 2026-12-26

### Changed

- Bloco de gastos de volta na inicial (correção do Sócrates em 26/12/2026, prints da home: "eu nao pedi pra remover os gastos... outra coisa, muito espaço na imagem entre o circulo e o indicador" — a remoção na 1.5.47 foi além do pedido): Consumo com chips Hoje/7/15/30 dias/Mês, retornável saiu/voltou, Transf./fatura e selo do teto voltam compactos (60px, linhas finas, alvo de 48px pelo ::after) logo abaixo do círculo de categorias e acima do indicador de lançamentos/saldo, fechando o vão entre o círculo e o indicador. Círculo respirando: donut segue 216px em 412px e 206px em 393px de largura, e 173px em 360px (com o bloco na 1.5.45 media 164px); sem rolagem nem corte em 360/393/412px, screenshots antes/depois conferidos. Cofrinho continua na Carteira; folha Consumo × retornável, barra da conta, reflexão/relatórios e radar iguais.

## [1.5.48] — 2026-12-26

### Changed

- Folha de conferência de notificação em paridade com o CapitalFlow 1.0.1127 (pedidos do Sócrates em 25/12/2026): sai o chip morto Despesa/Receita que só repetia a direção; a descrição (e a data) sobe para o topo, antes das categorias; a origem do aviso é identificada na folha (banco e final do cartão) com a conta correspondente pré-selecionada — e quando a pré-seleção é chute (maior saldo, várias contas do mesmo banco ou cartão final não encontrado) a folha escreve isso e marca o chip sugerido com contorno tracejado, nunca parecendo certeza; compra desempata para o cartão e Pix/débito/pagamento para a conta quando há várias do mesmo banco. Salvar sem categoria/valor/conta (e nas folhas irmãs: transferência, empréstimo, pagar fatura/dívida e recebimento de cliente) destaca cada campo faltante com o motivo logo abaixo, rola até ele e foca, em vez de só um aviso passageiro; pagar fatura sem conta correspondente não chuta mais a primeira cadastrada, pede a conta; recebimento de cliente avisa quando a conta identificada não é do CapitalFlow em vez de cair em "Padrão" em silêncio. Um botão de confirmar só, fixo sem rolar com a página, também nas folhas de pagar fatura/dívida, unificar contratos e recuperar recebimento. Ícones de categoria conferidos: temáticos e distintos por direção. Janela única, radar denso, classificação Transferência, home sem bloco de naturezas, sino visível e persistência/idempotência preservados; nenhuma fatura real baixada.

## [1.5.47] — 2026-12-25

### Changed

- Inicial sem o bloco de consumo/naturezas/teto (print do Sócrates na 1.5.45, 25/12/2026 à noite: "essas informações não precisam aparecer aqui no SC, por causa do círculo que fica espremido"): saem da home o total de consumo com os chips Hoje/7/15/30 dias/Mês, a linha Retornável saiu/voltou, Transf./fatura e o selo do teto, e a rosca de categorias volta a ocupar a largura útil (medido em 393px: rosca 359→385px, donut 192→206px; em 360px: 307→352px e 164→189px; em 412px já estava no teto da largura e ganha respiro). A lógica do item 31 não muda: a separação consumo × retornável × transferência continua na folha Consumo × retornável (agora aberta de Configurações, com consumo de tudo, posição saiu/voltou/diferença e o teto configurável), na barra da folha de cada conta/cartão, na reflexão/relatórios de gastos e na classificação do radar. O Cofrinho, que morava no fim daquela linha, foi para a Carteira (metas, progresso, guardar/retirar no mesmo lugar das contas).

## [1.5.46] — 2026-12-25

### Changed

- Ícones de empréstimo no tema valores/lucro (opção N aprovada pelo Sócrates em 25/12/2026, depois de rejeitar os desenhos anteriores): botão Emprestar vira degradê verde escuro de dinheiro com nota de dinheiro em círculo suave; aba Empréstimos troca o coração/mão por pilha de moedas verde com seta subindo (lucro crescendo); botão Dívida ganha cartão em contorno dentro de círculo sobre o roxo atual; Carteira mantém a carteira com bolso lateral e Início o preenchido em pílula. Os mesmos emblemas valem onde o significado é o mesmo (linhas e folhas de empréstimo, busca e abas laterais de tablet/deitado). Textos, layout, tamanhos e comportamento intactos; conferido em 393px nos temas escuro e claro, sem corte horizontal.

## [1.5.45] — 2026-12-25

### Changed

- Consumo × retornável × transferência (item 31, paridade CapitalFlow 1.0.1126): três naturezas de saída derivadas da origem, sem migration e sem tocar valor/data/saldo. Consumo é o gasto de fato; empréstimo concedido/contract_id é retornável — fora do gasto pessoal, do diário de gasto, da reflexão, do teto e dos relatórios, com linha própria (saiu/voltou) e posição histórica saiu/já voltou (principal+juros)/diferença; transferência entre contas e pagamento de fatura não são gasto novo. A barra da inicial vira "Consumo" em destaque nos períodos Hoje/7/15/30 dias/Mês, com retornável e transferência/fatura separados logo abaixo; tocar abre a folha com posição, ambíguo sinalizado e teto de consumo diário/semanal configurável (padrão ligado R$ 150/dia e R$ 700/7 dias, desligável, alerta a partir de 80% e ao estourar, sem bloquear lançamento; também em Configurações). Retorno de cliente (LOAN_REPAYMENT/INCOME/RECEIPT vinculado ou categorizado) conta no "já voltou" e sai da receita pessoal; PAYMENT categoria Outros/vazia continua no consumo e no teto, sinalizado para conferência; categoria genérica Empréstimo(s) é consumo ambíguo sinalizado. A sincronização passa a guardar tipo/categoria/contrato da operação e da despesa de cartão, deduplicando empréstimo financiado no cartão e a âncora sintética do contrato contra a operação real. Conferência do radar ganha classificação Transferência corrigível ao lado de consumo/retornável/fatura/cliente. Privacidade cobre todos os valores novos. Nenhuma fatura real baixada.

## [1.5.44] — 2026-12-25

### Changed

- Radar de notificações denso (print do Sócrates 25/12/2026 com 7 itens, "ainda estou achando bem fraca essa tela", paridade CapitalFlow 1.0.1125): cada sugestão vira uma linha compacta de 56px — ícone temático da fonte, descrição/fonte uma vez só (sem "RecargaPay / RecargaPay"), valor com sinal em destaque e hora curta de Manaus — agrupada por dia civil de Manaus (Hoje/Ontem/data) com contagem e total líquido do grupo. Tocar na linha abre a janela única de conferência (direção trocável e classificação despesa/receita, baixar fatura, receber de cliente e empréstimo concedido continuam lá dentro); vincular/ignorar são ações secundárias compactas de 48px com ícone e rótulo, sem botão gigante repetido por item e sem esconder função. Veredito de duplicidade e dica de fatura/cliente só aparecem quando há o que dizer. Histórico tratado recolhido e folha automática "Possíveis gastos e ganhos" usam a mesma linha (folha sem agrupar, com data + hora). Densidade medida com 7 itens fictícios em 360/393/412px (viewport 800px): antes 4 itens inteiros visíveis (cartões de 116–138px), depois os 7 visíveis (linhas de 56–57px), sem corte horizontal. Preservados: persistência, confirmar/vincular/ignorar, pagamento de fatura, recebimento de cliente, direção trocável, folha automática ligável, idempotência, ícones temáticos, janela única com data, cabeçalho enxuto/fechar de 48px, barra inferior e sino de atualização visível (1.5.43). Nenhuma fatura real baixada/confirmada.

## [1.5.43] — 2026-12-25

### Fixed

- Sino de atualização avisa antes do download, com progresso e erro visível (ordem do Sócrates 25/12/2026, paridade CapitalFlow 1.0.1124): detectar uma versão maior acende o sino/badge e a entrada "Atualização disponível — versão X" imediatamente, antes de baixar, e o estado persiste ao sair/voltar/reabrir. O download mostra progresso real (% e MB baixados/de total; sem total conhecido, barra indeterminada honesta com os MB já baixados), depois o estágio "verificando" e só então "pronta para instalar — versão X". Erro de rede, download, integridade (SHA), assinatura, espaço, permissão ou instalação aparece em linguagem simples, nomeando a versão ainda não instalada, com botão "Tentar de novo" de 48px; a checagem periódica/ao abrir/ao abrir o painel não apaga o erro nem reinicia o mesmo download em silêncio (só o botão, ou uma versão diferente, tenta de novo), e processo morto no meio do download/verificação vira erro visível de interrupção, nunca "baixando" eterno nem sino apagado. Canais, checagens de pacote/assinatura/SHA e instalação pela tela do Android preservados; textos nos 9 idiomas.

## [1.5.42] — 2026-12-25

### Changed

- Cabeçalho enxuto e bonito nas folhas (print do Sócrates 24/12/2026, paridade CapitalFlow 1.0.1123): título e fechar circular de 48px integrados na mesma linha, sem pilha acima do conteúdo; subtítulo curto na caixa de sugestões e na folha "Possíveis gastos e ganhos", com "Para conferir (N)" colado nos cartões e conteúdo primeiro. Ações de cada sugestão proporcionais preenchendo a linha (alvo de 48px, sem aglomerado torto à esquerda nem botão cobrindo o cartão) e rodapé da folha automática com botões de mesma altura. Auditoria das irmãs no mesmo padrão: voltar circular de 48px integrado ao título nas Configurações/Histórico/busca, Conferir saldos sem segundo cabeçalho empilhado (saudação e pergunta juntas) e nome da conta sem partir no meio da palavra, janela única de conferência com respiro menor no topo. Barra inferior respirando (indicador maior, 60px e alvo preservados). Sem corte em 360/393/412px. Preservados: janela única sem 2 passos, categorias filtradas por direção sem repetição, campo de data, ícones temáticos (fontes, empréstimo, Outros), persistência, confirmar/vincular/ignorar/descartar, pagamento de fatura, recebimento de cliente, direção trocável, folha automática ligável, idempotência e histórico recolhido só com tratados. Nenhuma fatura real baixada/confirmada.

## [1.5.41] — 2026-12-24

### Changed

- Redesign compacto da caixa de notificações (print do Sócrates 24/12/2026, paridade CapitalFlow 1.0.1122): cartão baixo com ícone temático da fonte (Samsung Pay carteira azul com aproximação, Uber faixa preta, 99 corridas amarelo com carrinho distinto do 99Pay, bancos/RecargaPay pelo logo local), descrição curta, valor com sinal da direção (+ verde no recebimento), veredito curto só quando alerta duplicidade, sem selos NOVO/PENDENTE, ações proporcionais e histórico recolhido só com tratados (confirmada/ignorada/vinculada — pendente não repete embaixo). Sem corte em 360/393/412px. Persistência, confirmar/vincular/ignorar/descartar, pagamento de fatura, recebimento de cliente, direção trocável, checkboxes de fontes, folha automática ligável e idempotência preservados.
- Data visível e editável nas folhas de pagamento de fatura e recebimento de cliente (paridade CF 1.0.1121): pré-preenchida com o dia da notificação ou hoje America/Manaus, validada sem futuro, na assinatura de idempotência e usada no registro (fatura: `p_payment_date` só quando retroativa; hoje omite, compatível com a RPC atual — retroativa aguarda a migration do CapitalFlow e avisa em vez de gravar data errada). Auditoria das demais folhas: conferência, transferência, empréstimo, dívida (payable) e recebimento já tinham campo de data ligado ao lançamento.
- Janela única de conferência sem 2 passos: direção trocável (Pagamento/Recebimento) e classificação (Despesa/Receita, Baixar fatura, Receber de cliente, Empréstimo concedido como saída) no topo da mesma folha, com conta/cartão, categoria filtrada pela direção sem repetição nem rótulo cortado, valor pré-preenchido, data e descrição, confirmando direto no Salvar. Ícones temáticos refeitos e legíveis em tamanho pequeno: Outros = caixa com etiqueta; empréstimo = contrato com moeda saindo (concedido) ou entrando (tomado), também na frente de empréstimos. Textos nos 9 idiomas; suíte e2e 76 nova e 72/73/75 ajustadas. Nenhuma baixa/recebimento real foi executado.

## [1.5.40] — 2026-12-23

### Fixed

- Correções da revisão independente do radar (1.5.39): (1) recebimento de cliente — a conta destino pré-selecionada ia com o prefixo `cf-acc-` e a folha espera o id sem prefixo, então nenhum chip vinha marcado e o envio era barrado; o preset agora vai sem prefixo e a folha normaliza qualquer chamador; (2) idempotência — sugestão já confirmada como baixa de fatura ou recebimento de cliente não oferece mais "Baixar fatura"/"Receber de cliente" (botões somem e as ações têm guarda), então confirmar de novo não baixa/recebe outra vez; (3) agrupamento Pendentes/Histórico não depende mais da ordem da bandeja — pendentes sempre primeiro na caixa; (4) fonte desmarcada some também do histórico, não só das sugestões novas; (5) descartar não sobrescreve mais o estado real — ignorar só vale para pendente, e confirmada/vinculada preservam `how`/`txId`; (6) privacidade — nome de cliente real trocado por nome fictício nos testes/fixtures. Ressalvas: aviso maior que a fatura avisa que a baixa fica limitada ao valor da fatura (antes cortava em silêncio) e pendente com mais de 7 dias não sobe mais sozinho na folha automática todo dia (continua na caixa/histórico). Textos nos 9 idiomas; e2e 75 estendida (chip de destino, idempotência, ordem, filtro do histórico, descarte, aviso de limite e pendente antigo). Nenhuma baixa/recebimento real foi executado.

## [1.5.39] — 2026-12-23

### Added

- Ajustes do radar de notificações (relatos do Sócrates em 23/12/2026 à noite; "os ajustes devem acontecer nos dois" — paridade CapitalFlow × SimpleCapital, só o layout difere): (1) pagamento de fatura na conferência — saída cujo valor casa com fatura aberta/fechada de cartão do mesmo banco, ou cujo aviso diz "fatura" (parser ganha o tipo "Pagamento de fatura"), ganha a classificação e o botão "Baixar fatura", que abre a folha oficial de pagar fatura (RPC `personal_wallet_pay_invoice_partial`) com cartão/fatura/valor/conta pré-selecionados e trocáveis, baixa parcial quando o valor diverge, sem criar despesa nova e nunca baixando sozinho; (2) direção trocável recebimento ↔ pagamento em cada sugestão, gravada e recalculando veredito/conta/classificação; (3) notificações não somem ao sair do app — toda sugestão vista é persistida (histórico local de 90 dias) e os checkboxes de bancos/apps monitorados ficam na configuração da seção, com as notificações primeiro na caixa; (4) folha automática "Possíveis gastos e ganhos" vira opção ligável nas Configurações e na seção (padrão ligado; desligada, as sugestões ficam só na caixa única); (5) recebimento de cliente — o nome do pagador pré-sugere o cliente/contrato aberto e "Receber de cliente" abre a folha oficial de recebimento (RPCs `process_*_v4`/acordo) com valor e conta destino pré-selecionados e trocáveis, com lista de clientes quando não há casamento; (6) histórico consultável com estado (pendente/confirmada/ignorada/vinculada) — ignorar/descartar não apaga, e do histórico dá para lançar, vincular ou descartar depois. Textos novos nos 9 idiomas; suíte e2e 75 nova e teste de parser para fatura. Nenhuma baixa/recebimento real foi executado na implementação.

## [1.5.38] — 2026-12-23

### Changed

- Configurações unificadas (pedido do Sócrates em 23/12/2026: "Unifica, mas deixa a mesma dinâmica do círculo e melhor o conteúdo das novas opções"): as seções "Apresentação da inicial", "Categorias de gasto" e "Categorias de receita" viram uma só, "Apresentação e categorias". No círculo, o próprio círculo organizador interativo serve de prévia — tocar edita, segurar/arrastar move, o centro troca gastos e receitas, botão de adicionar categoria — sem desenhar um segundo círculo de exemplo. Nas outras modalidades, a prévia viva (valores de exemplo, só leitura) vem primeiro e o organizador logo abaixo, com o subtítulo "Organizar categorias de gasto"; categorias de receita e removidas entram como subparte da mesma seção. Conteúdo das novas opções enriquecido na inicial e na prévia (mesmas funções): barras ganham contagem de lançamentos por categoria (×n) e faixa no pé com concentração top 3, categorias usadas e total de lançamentos; mapa de calor ganha faixa com dia mais caro, dias com gasto e o dia da semana que mais gasta; linha do tempo ganha tendência (2ª metade do período contra a 1ª), linha tracejada da média diária e dias com gasto; resumo em texto ganha concentração das três maiores categorias e saldo do período (recebido − gasto). Caixa fixa da inicial sem pular/rolar, alvos ≥48px e textos nos 9 idiomas preservados; a etiqueta "Exemplo" da prévia não cobre mais a média/maior do cabeçalho. Suíte 71 estendida (seção única nas 5 modalidades × 412/393/360px, dinâmica do círculo: editar/centro/arrastar, conteúdo novo) e expectativas de cabeçalhos das suítes 24/46 atualizadas.

## [1.5.37] — 2026-12-23

### Fixed

- Pré-visualização das apresentações nas Configurações (print do Sócrates em 23/12/2026: "a pré-visualização nao acontece"): a seção Apresentação da inicial só tinha miniaturas decorativas pequenas, sem mostrar como cada modalidade fica. Agora a modalidade selecionada aparece renderizada de verdade, em tamanho legível e sem corte, com as categorias reais da pessoa e valores de exemplo determinísticos (etiqueta "Exemplo"; nenhum valor entra em conta alguma) — tocar em Círculo, Barras, Mapa de calor, Linha do tempo ou Resumo em texto troca a prévia na hora. A prévia é só leitura (inert, sem roubar toque nem foco). Auditoria do mesmo padrão de erro: o pisca-pisca sazonal ganhou fundo sólido, para título e conteúdo rolarem por baixo da faixa sem se misturar com as lâmpadas (o "Configurações" do print estava sobreposto). Suíte 71 ganhou checks da prévia viva nas cinco modalidades em 412/393/360px (altura, sem corte horizontal/vertical, alvos ≥48px).

## [1.5.36] — 2026-12-23

### Fixed

- Seletor de conta com todas as opções de recebimento (pedido do Sócrates em 23/12/2026, a partir do print do CapitalFlow em que um recebimento do Nubank caía na 99Pay: "tem q colocar aí todas as opções de recebimento para escolher"): os chips de conta do lançamento (receita, despesa, transferência e empréstimo) agora mostram todas as contas ativas ordenadas da maior para a menor pelo saldo — cartão pelo limite disponível, arquivada por último quando é a conta atual de uma edição — com o saldo visível em cada chip, respeitando o olho de privacidade. A sugestão vinda de notificação pré-seleciona a conta do banco do aviso (entre contas do mesmo banco, a de maior saldo; final do cartão continua desempatando) e, quando não há conta daquele banco — ou a fonte não é um banco, como Uber/99/Samsung Pay sem final —, pré-seleciona a ativa de maior saldo, em vez da primeira cadastrada ou da última usada. Nada muda no que é gravado: continua sendo só pré-preenchimento para revisar e salvar.


## [1.5.35] — 2026-12-23

### Added

- Folha automática de possíveis gastos e ganhos (pedido do Sócrates em 23/12/2026, a partir do print da folha Conferir saldos): ao abrir o app na inicial — e ao voltar a ele —, sem nenhuma folha ou pop aberto e só na versão Android (com a ponte de notificações; no navegador/web nada muda), sugestões novas capturadas das notificações sobem sozinhas numa folha suspensa no estilo da Conferir saldos, listando cada aviso com o veredito de duplicidade (já existe lançamento igual / provável duplicidade / novo, contra lançamentos locais e sincronizados do CapitalFlow) e as ações confirmar (abre pré-preenchido para revisar e salvar), vincular ao lançamento existente e ignorar por item, mais "Ignorar tudo" e "Agora não". Nada é lançado automaticamente. Item já tratado ou ignorado não reaparece; dispensar a folha sem tratar (✕, tocar fora, voltar ou "Agora não") não importuna de novo no mesmo dia em America/Manaus para os mesmos itens, mas um aviso novo depois pode subir sozinho. A folha não empilha sobre outra folha/pop e tem prioridade sobre a conferência de saldos: a Conferir saldos aparece depois que ela fechar, se estiver devida. Reutiliza o radar e a caixa única existentes (Configurações → Sugestões de notificações continua igual); sem autorização do Android para ler notificações, a folha automática não abre — a autorização continua se pedindo na caixa única.

## [1.5.34] — 2026-12-23

### Added

- Paridade do radar de notificações + idempotência real (item 11 da fila): a leitura sob demanda de avisos ganha Samsung Pay (`com.samsung.android.spay`), Uber (`com.ubercab`) e 99 corridas (`com.taxis99`) como sugestões de despesa — pacotes conferidos nas lojas, textos dos avisos presumidos e ainda não validados em aparelho; cupom, desconto, estimativa e motorista a caminho não viram sugestão. Todas as fontes (bancos, 99Pay, InfinitePay e as três novas) se reúnem numa caixa única de sugestões em Configurações → Sugestões de notificações, sem precisar passar pela conferência de saldos (a entrada de lá continua funcionando). Cada sugestão ganha veredito — "já existe lançamento igual", "provável duplicidade" ou "novo" — conferindo os lançamentos existentes, inclusive os sincronizados do CapitalFlow (mesma fonte), pelo critério do CapitalFlow: valor exato em centavos + mesmo dia em America/Manaus, corroborado por final do cartão, estabelecimento e banco quando o aviso os traz (final/banco divergentes não casam), mostrando qual lançamento casou e por quê. Ações por sugestão: confirmar (abre pré-preenchido para revisar e salvar; nada salva sozinho), vincular ao lançamento existente (marca tratado sem criar lançamento novo) e ignorar; "Lançar mesmo assim" fica sempre disponível para compra idêntica legítima. A idempotência é real: salvar reconfere o veredito contra os lançamentos atuais e, havendo casamento, para e pergunta (vincular ou lançar mesmo assim) — confirmar a mesma sugestão duas vezes, ou confirmar aqui algo já lançado no CapitalFlow, não duplica sem decisão explícita diante do lançamento casado. O lançamento confirmado leva a marca "(notificação bancária)" na nota, igual ao CapitalFlow, para o outro app reconhecê-lo.

## [1.5.33] — 2026-12-22

### Added

- Apresentações da inicial dinamizadas (pedido do Sócrates em 22/12/2026): além do círculo de categorias, a inicial mostra o mesmo período — mesma regra de gasto e mesmos totais — em barras horizontais (ranking de categorias com valor e %), mapa de calor (intensidade por dia do período; no ano, mês a mês), linha do tempo dia a dia (com pico marcado, média diária e dias com gasto) e resumo em texto (total, categoria que concentra, dia mais caro e média). Em Configurações → Apresentação da inicial dá para fixar uma modalidade ou ligar a rotação automática a cada 1, 5, 15 ou 30 minutos (desligada por padrão): a troca é um fade na mesma caixa da rosca, só acontece com a inicial visível, nenhuma folha/teclado aberto e sem toque recente — interagir recomeça a espera. Tocar numa categoria continua abrindo o lançamento nela nas barras e no resumo; o cabeçalho de cada apresentação abre a folha Gastos, como o centro da rosca. Inicial fixa sem rolagem, barra inferior de 60px e pisca-pisca sazonal preservados; nenhuma regra de cálculo muda.

## [1.5.32] — 2026-12-22

### Changed

- Correção do tema sazonal: a estação mora no ícone de lançamento, não nos ícones internos. O ícone do SimpleCapital na tela inicial do Android ganha um gorro de Papai Noel bem assentado sobre o SC de 01/12 até 26/12 às 12h e estrela dourada com confetes de 28/12 até 02/01 às 12h (America/Manaus, todo ano), voltando ao ícone normal sozinho fora dessas janelas — a troca é conferida ao abrir o app, após atualizar/reiniciar e num alarme na virada, sem fechar o app nem quebrar atalhos (o alias padrão continua sendo o ícone normal). Os gorros/estrelas que a 1.5.31 pôs nos emblemas de categoria/conta e na navegação saem: nenhum ícone interno muda. Dentro do app fica só um pisca-pisca simples pendurado na borda superior, em faixa própria que não cobre nada (colorido no Natal, dourado no Ano Novo). Nenhuma regra de cálculo muda.

## [1.5.31] — 2026-12-22

### Added

- Ícones sazonais automáticos: gorro de Natal sobre os emblemas de categoria/conta e os ícones da navegação de 01/12 até 26/12 às 12h, e estrela dourada de Ano Novo de 28/12 até 02/01 às 12h, sempre no fuso America/Manaus, voltando ao normal sozinhos fora dessas janelas (todo ano, inclusive com o app aberto na virada). O glifo e a cor de cada categoria não mudam e logotipo de banco fica sem selo; nenhuma regra de cálculo muda.


## [1.5.30] — 2026-12-21

### Changed

- A barra de navegação inferior (Início/Empréstimos/Carteira) fica mais baixa: 76→60px, com o indicador do item atual um pouco menor e menos respiro entre ícone e rótulo. O botão inteiro continua sendo o alvo de toque (60px, acima dos 48px mínimos) e nenhum ícone ou rótulo é cortado, nem em tela estreita. Os 16px devolvidos vão para a inicial fixa, que ganha altura para a rosca de categorias; nenhuma regra de cálculo muda.

## [1.5.29] — 2026-12-21

### Added

- Seletor de fatura visível na ficha do cartão CapitalFlow: "Fechada" × "Atual (aberta)" lado a lado, cada uma com seu total, e tocar troca as categorias e os lançamentos exibidos — a fechada é a que já passou do fechamento e aguarda pagamento (ou está vencida; se houver mais de uma, soma todas), a atual é a que ainda está acumulando, com a data em que fecha. Parcelas de ciclos futuros ficam fora das duas. Os lançamentos vêm do mesmo cálculo de ciclos efetivos do CapitalFlow já usado para pagar (override fechado mostra as compras que o compõem e a diferença de fechamento como linha de ajuste, somando o total). O botão Pagar fatura continua pagando a fechada pelo caminho de sempre, e cartão sem fatura conhecida (local ou sem sincronização) não mostra seletor vazio.
- Notificações bancárias viram sugestão de lançamento para confirmar: a consulta na conferência de saldos agora reconhece também 99Pay (app oficial `com.pay99.wallet`; o app principal da 99 fica fora, porque os avisos dele são de corrida/comida) e InfinitePay (`io.cloudwalk.infinitepaydash`, incluindo venda no cartão como entrada), além dos bancos já suportados. Cada aviso reconhecido ganha "Lançar", que abre a despesa/receita nova pré-preenchida (valor, estabelecimento, data do aviso e conta/cartão casado pelo banco e pelo final do cartão quando dá) para revisar, escolher a categoria e salvar — nada é lançado automaticamente. Aviso já lançado ou ignorado fica marcado neste aparelho como "Já tratado" e não volta como sugestão nova.

## [1.5.28] — 2026-12-21

### Changed

- O círculo de categorias da inicial ocupa o espaço dele (pedido do Sócrates com print da home: "o círculo não está ocupando o espaço como deve"): a caixa da rosca já ia até 4px da borda, mas o donut no meio usava só 48% da largura dela, com um vazio grande entre o círculo e os ícones das categorias. O donut cresce para cerca de 52% da caixa (194→216px numa tela de 412px), encostando nos ícones sem invadir ícone, nome nem percentual — e a área de toque do donut vira o círculo mesmo, sem os cantos da caixa roubarem o toque dos ícones ao redor, em qualquer número de categorias e tamanho de tela. Inicial continua fixa sem rolagem, folha de categoria e teclado como estavam, nenhuma regra de cálculo muda.

## [1.5.27] — 2026-12-21

### Added

- Reflexão de gastos dentro da folha Gastos (nada novo na inicial): veredito determinístico de uma frase, sem IA — quanto o gasto subiu ou caiu em R$ e % contra o período anterior equivalente e qual categoria puxou a mudança — mais as 3 categorias que mais subiram em R$ (não só em %), com o valor no período e o de antes. Períodos da reflexão: Hoje (x ontem), 7 dias e 30 dias (x os 7/30 anteriores) e Mês (mês até hoje x o mesmo trecho do mês passado); os 15 dias seguem só no total da inicial. Sem gasto no período anterior, a frase diz que não há base de comparação em vez de inventar percentual. A janela comparada vai escrita com datas na folha, e a barra de gasto da inicial agora avisa na própria linha ("≠" ao lado do total, com o detalhe no rótulo acessível) quando o total dos chips Hoje/7/15/30 dias e as categorias da rosca estão em janelas diferentes — antes as duas janelas conviviam sem aviso. Mesma regra de gasto de sempre: despesa efetivada por categoria + encargos, transferência entre contas próprias e pagamento de fatura fora. Sem separação cortável x fixo: o app não guarda essa classificação, então a reflexão mostra onde subiu e o corte continua decisão do dono.

## [1.5.26] — 2026-12-20

### Changed

- Inicial fixa com a base mais baixa e o círculo de categorias em destaque (pedido do Sócrates com print da home): Dívida/Emprestar e os botões −/transferência/+ descem de 64/62px para 52px de altura, e topo, chips de conta, faixa de lançamentos/saldo e seletor Hoje/7/15/30 dias apertam junto — cerca de 52px devolvidos à rosca, que também alarga até 4px da borda da tela e fica centrada no espaço dela. Alvos de toque seguem com pelo menos 48px e as cores intactas, tela inicial continua fixa sem rolagem e nenhuma regra de cálculo muda.

## [1.5.25] — 2026-12-20

### Fixed

- Consulta de notificações bancárias na conferência de saldos reconhece o formato atual do Nubank ("Compra no crédito aprovada" / "Compra de R$ 35,00 APROVADA em … para o cartão com final 1073"), que antes escapava do parser, e variantes razoáveis de compra, pagamento e Pix dos bancos suportados (Nubank, C6, Inter, PicPay, Mercado Pago, RecargaPay e Bradesco) — sem afrouxar os bloqueios de código de verificação, compra negada/não aprovada, estorno, agendamento, limite e aviso de fatura/saldo. A prévia agora mostra também o estabelecimento (ou quem enviou/recebeu o Pix) e o final do cartão quando a notificação os traz. Continua sendo só consulta manual e local: nada é lançado automaticamente.

## [1.5.24] — 2026-12-20

### Changed

- Gasto por janela virou linha fina integrada ao resumo existente da inicial, sem cartão próprio grande na frente: a tela inicial volta a ser a de sempre (faixa de contas, rosca, resumo de lançamentos/saldo e botões), com chips pequenos Hoje | 7 | 15 | 30 dias ao lado do total e o atalho do Cofrinho no fim da linha. Mesma regra de cálculo, também dentro de cada conta e cartão.

## [1.5.23] — 2026-12-20

### Added

- Gasto por janela na inicial e dentro de cada conta e cartão: filtro Hoje | 7 dias (semana) | 15 dias | 30 dias (dias corridos terminando hoje em America/Manaus) com o total gasto de tudo ou só daquela conta/cartão. Gasto é despesa efetivada: transferência entre contas próprias não conta e pagamento de fatura também não é gasto novo (a compra já contou no cartão) — a operação de fatura sincronizada do CapitalFlow agora fica fora de todos os totais de gasto, inclusive da rosca.
- Cofrinho com metas de poupança: meta com nome, alvo, guardado e progresso, guardar e retirar, atalho na inicial e seção na Carteira. Guardar reserva parte do saldo de uma conta existente (não é gasto, não muda o saldo, não inventa saldo) e retirar libera a reserva (não é receita). As metas ficam no caderno local e no backup, ligadas à conta — inclusive conta sincronizada.

## [1.5.22] — 2026-12-20

### Changed

- Ícones de categoria redesenhados como sistema próprio em silhueta cheia com detalhe recortado, legíveis no círculo pequeno da rosca — mercado, alimentação, transporte, moradia, contas, compras, educação, saúde, diversão, família, outros, receita e presente, mesmo desenho do CapitalFlow. Família agora são duas pessoas adultas com uma criança à frente, sem parecer polvo. Cores das categorias e layout inalterados.

## [1.5.21] — 2026-12-19

### Fixed

- Abrir uma categoria da rosca deixava a inicial quebrada: a folha de gasto abre, o teclado encolhe a janela e um redesenho nesse meio (uma sincronização chegando) encolhia a rosca atrás da folha para a altura do teclado, ligando o modo compacto. O teclado fechava com a folha aberta e fechar a folha não redesenhava — rosca pequena e um vazio enorme no meio. A inicial atrás da folha agora fica desenhada para a altura cheia da janela, e fechar a folha com a altura mudada de verdade redesenha.

## [1.5.20] — 2026-12-19

### Changed

- Ícones de conta e cartão redesenhados em traço próprio (caderneta com lombada e moeda; cartão com tarja, chip e aproximação), o mesmo desenho do CapitalFlow — sem o templo genérico de banco. Cores e layout inalterados.

## [1.5.19] — 2026-12-19

### Fixed

- Republicação da correção da folha "Conferir saldos" (caso Bradesco) com versionCode novo (10519): a 1.5.18 foi republicada com o mesmo versionCode 10518, então aparelhos com a build anterior da 1.5.18 não recebiam a correção pelo sino e seguiam mostrando Bradesco Cartão R$ 0,00, etiqueta com "(" e zeradas paradas na lista. Com o versionCode maior, a atualização é oferecida e instala por cima, sem perder dados: cartão sem meta sincronizada mostra "— Sincronizando…" (nunca R$ 0,00 fabricado), a folha re-renderiza quando a meta chega com os mesmos valores da faixa do topo, zerada sem movimentação recente sai da lista e a etiqueta Conta/Cartão é pílula simétrica.

- Causa raiz do Bradesco zerado mesmo atualizado: o disponível era soma ingênua de parcelas, contando a fatura fechada por override (jan/2027 R$ 3.740,20) E as compras absorvidas dela — o comprometido passava do limite de R$ 10.000 e o disponível zerava. Agora a posição de crédito é a do CapitalFlow (`getCardCreditPosition`): ciclos efetivos + saldo inicial futuro − compras fora do limite (`affects_limit=false`). Bradesco: usado R$ 7.349,30, disponível R$ 2.650,70, igual nos dois apps.
- Etiqueta Conta/Cartão vira só ícone (banco × cartão com tarja e chip, desenho próprio), sem texto apertando a janela; `aria-label`/`title` mantêm o nome acessível.

## [1.5.18] — 2026-12-18

### Fixed

- Registro durável da tentativa de recebimento antes da escrita; recuperação da mesma operação após falha/reinício, consulta de confirmação pelo identificador oficial e bloqueio de nova baixa ambígua.
- Valores do recebimento recalculados pela data escolhida; condições que exigem pagamento integral não aceitam parcial indevido.
- Corrige regressões de navegação/guarda de alterações e rótulos de conexão; builds e releases só após a aprovação dos testes.
- Folha "Conferir saldos": cartão sem meta sincronizada (caso Bradesco, fatura R$ 3.740,20/disponível R$ 2.650,70) mostra "— Sincronizando…" em vez de R$ 0,00 fabricado, a folha re-renderiza quando a meta chega (mesmos valores da faixa do topo), zerada sem movimentação recente sai da lista, sem nada pra conferir a folha nem abre, e a etiqueta Conta/Cartão vira pílula simétrica (sem o "(" visual). Meta ausente também ordena após valores conhecidos e não entra nos totais de crédito/limite.
- CI: suíte e2e que trava é morta em 12 min e repetida uma vez (job com teto de 75 min), em vez de queimar o limite de 6h; manifestos completos de atualização (oficial e canal de teste) gerados do APK validado e publicados junto dele, com identidade pacote/certificado conferida antes da publicação.
- Cabeçalho mais compacto (56px) e títulos de seção com régua, sem texto seco; tags Conta/Cartão seguem em uma linha.

### Added

- Perdão de multa, mora, todos os encargos ou desconto em valor; quitação da parcela com desconto e vencimento de renovação opcional na prévia V4.
- Negociação de condição de quitação, desconto em reais/percentual ou valor combinado, dispensa de encargos e cancelamento pela RPC oficial com verificação do saldo esperado.

## [1.5.17] — 2026-12-18

### Fixed

- Ficha de contrato sincronizado com cabeçalho compacto, parcelas em cartões, status por cor, quitadas ao final e rolagem única; o valor a receber inclui os encargos do motor.
- Recebimento com seletor recolhível, composição do valor e prévia V4 obrigatória para baixas comuns; renovação com escolha explícita do tratamento de juros. Remove baixa local indevida em contratos CapitalFlow.
- Bloqueia novo recebimento contra dados desatualizados quando a baixa foi confirmada, mas a sincronização seguinte falhou.

## [1.5.16] — 2026-12-18

### Fixed

- Cartões de saldo da tela inicial mais compactos: nome acima, valor e indicador de conta/cartão na mesma linha, sem corte em telas estreitas ou com texto ampliado.

## [1.5.15] — 2026-12-18

### Fixed

- Corrige o corte de saldos longos em telas estreitas e a área de toque da moeda no gráfico.
- Traduz o título dos empréstimos tomados e atualiza a referência de regressão visual para os rótulos compactos.

## [1.5.14] — 2026-12-18

### Fixed

- Cronograma de contratos e acordos: parcelas pendentes em ordem de vencimento, quitadas no final, cores por situação e linhas de leitura separadas.

## [1.5.13] — 2026-12-18

### Fixed

- Rótulo de dívidas localizado e orientação do gráfico acessível sem ocupar espaço na tela.

## [1.5.12] — 2026-12-18

### Fixed

- Dívidas do CapitalFlow separadas dos empréstimos, ordenadas por vencimento, com histórico de pagamentos real e origem correta; não geram mais recebimentos ou débitos fictícios.
- Pagamento com identificação do vencimento, conta/cartão selecionável na própria janela e divisão entre até duas contas e dois cartões.
- Edição e cancelamento de dívidas pela operação oficial do Supabase, respeitando a versão do registro e os pagamentos existentes.
- Indicadores de origem compactos e centro da rosca sem instruções redundantes.

## [1.5.11] — 2026-12-17

### Fixed

- Publicação do APK oficial alinhada ao estado atual do `main`, incluindo as correções recentes de contratos, nomes, parcelas, sincronização e pagamentos.
- Atualizador oficial com nova versão instalável sobre a versão 1.5.10.

## [1.5.10] — 2026-12-16

### Changed

- Resumo financeiro deslizante na tela inicial: contas, cartões, dívidas, empréstimos, patrimônio e resultado do período; sempre começa em contas.
- Flags compactas de conta/cartão e preservação dos logotipos durante a seleção.
- Conferência de saldos em janela suspensa, sem ocupar o espaço do gráfico.
- Consulta local e autorizada a notificações bancárias ativas, sem criar lançamentos automaticamente.
- Cronograma dos contratos sincronizados em destaque, com parcelas, vencimentos, recebimentos e valores nominais separados dos encargos.

## [1.5.9] — 2026-12-15

### Fixed

- Atualização chega: uma checagem que falha (sem rede, limite do canal, publicação pela metade)
  não conta mais como checagem feita — a próxima abertura tenta de novo em vez de esperar a
  janela inteira; e abrir o sino/painel de atualizações checa na hora (só anti-spam curto),
  sem botão "Procurar atualização".
- Resumo da tela inicial: período explícito sob a contagem de lançamentos e "Saldo em contas"
  no lugar de "Total" (o número é a soma dos saldos das contas ativas não-cartão, não o fluxo
  do período; cálculo inalterado).
- Novo Contrato sem scroll e sem "CapitalFlow" nos rótulos visíveis.

## [1.5.8] — 2026-12-15

### Fixed

- Assinatura/atualização: os dois canais (teste `.dev` e oficial) têm identidade permanente
  verificada no CI (pacote, certificado e versionCode) e manifesto completo publicado ao lado
  do APK (`SimpleCapital-main.json` / `SimpleCapital-v<versão>.json`); o app valida o manifesto
  inteiro antes de baixar e nunca oferece APK de canal incompatível, downgrade ou outra chave.
  Download com retentativas e limpeza do parcial. Sem botão manual "Procurar atualização":
  detecção automática ao abrir e a cada 12 horas, sino e notificação quando pronta.
- Unificação financeira de contratos do mesmo cliente (botão no cartão agrupado): saldo e
  parcelas consolidados no contrato principal pelas RPCs oficiais do CapitalFlow, mantendo os
  juros ou congelando o saldo, com histórico de cada contrato original preservado — diferente
  do agrupamento visual da lista. Tag Conta/Cartão em todas as listas mistas e Voltar
  perguntando antes de fechar só na tela inicial.
- Cronograma do contrato na ficha (acordo vigente substitui as parcelas originais, com
  total/recebido/restante e Receber por parcela pré-selecionada); parcela quitada, legada,
  renegociada ou arquivada nunca é coletável.

## [1.5.7] — 2026-12-14

### Fixed

- Cobrança rápida (revisão da PR): o botão de WhatsApp do comprovante pós-quitação não nasce
  mais morto (telefone guardado no snapshot, o empréstimo some no pull), telefone inválido do
  cliente não bloqueia mais o `debtor_phone` válido, prazo extra congelado sem restante conhecido
  não cita mais o valor da concessão como saldo nem encargos correndo, mensagem de atraso usa o
  plural quando o valor soma várias parcelas, comprovante da ficha é rotulado como acumulado da
  parcela (e fica desabilitado com acordo ativo, sem misturar cronogramas) e a saudação trata
  24h como 0h. Logout também descarta o comprovante em memória.
- Suíte e2e verde de novo: anel da Home encolhe no JS (tiles dentro do donut em
  tela baixa), alvos de toque de volta a 48px, drag de empréstimo/cartão e
  dropboxes na aba Capital, startup não quebra com localStorage bloqueado,
  heading CapitalFlow grudando em Configurações, scroll interno só no desktop
  (>=840px) com posição segurada ao deletar, calculadora deitada com 5 linhas,
  pill de status sem cortar a 320px, diálogo de calendário rolável e textos
  que estavam em português fixo agora traduzidos nos 9 idiomas. Testes
  atualizados para o redesign (abas Capital/Contas, side-tabs, About em card,
  apoio InfinitePay, anti-fechar) sem enfraquecer asserções.

- CapitalFlow parity: synced contracts now show the same balance, status
  (including critical/renegotiated), days late, next due date and receipt
  amount as CapitalFlow, with late charges recalculated by a ported motor
  (`js/cf-engine.js`) instead of the stored installment sum. Active payment
  offers cap the receipt, agreement installments are received through the
  routed agreement RPC, and allocation is interest -> charges -> capital.
- Review round on the parity work: a payment offer now blocks a receipt
  dated after its validity (before any destination is recorded), archived
  contracts total zero like settled ones, contract rates resolve
  first-positive like the CapitalFlow adapter (`interest_rate=0` with
  `juros_mensal_percent=30` means 30), the parity metadata cache is written
  atomically in a single key (a quota failure keeps the previous snapshot
  whole), and the Capital tab buckets/totals share one derivation.

### Added

- Atualização automática de verdade, também na versão de teste (antes ela só via o aviso para instalar a
  versão oficial): o app procura atualização ao abrir e a cada 12 horas em segundo plano, baixa sozinho a
  versão nova com progresso visível, confere tamanho, SHA-256, pacote e assinatura antes de oferecer, e
  avisa por notificação e no sino quando está pronta, com as novidades da versão. A instalação termina na
  tela de confirmação do Android (nenhum app instala em silêncio), com orientação para a permissão de
  instalar. Configurações ganhou a seção Atualizações: versão instalada, canal, última procura e
  "Procurar atualização". Downgrade e atualização assinada com outra chave são bloqueados, nunca oferecidos.

- Pagar fatura de cartão e dívida (payable) do CapitalFlow pelas RPCs oficiais
  `personal_wallet_pay_invoice_partial` (ficha do cartão: valor sugerido é o ciclo
  pagável guardado no sync — mês + valor pelo porte de `getEffectiveInvoiceCycles`/
  `getCardCreditPosition` do CapitalFlow — editável para parcial, conta de origem
  `cf-acc-*` obrigatória, confirmação com valor/conta/cartão; a RPC não aceita data,
  o banco registra hoje em America/Manaus) e `personal_wallet_pay_payable` (botão
  Pagar na linha de A pagar e na ficha, substituindo o pagamento local que o sync
  sobrescrevia; data retroativa opcional, futura recusada). `p_request_id`
  idempotente (retry igual reusa a chave, mudou gera outra), botão desabilitado
  durante o envio, erro da RPC visível no formulário sem sucesso fingido, pull
  pós-pagamento e resultado real no aviso. Sem sessão/fatura conhecida/conta CF,
  o botão fica desabilitado com o motivo. Textos nos 9 idiomas, anti-fechar
  acidental no formulário e teste `tests/e2e/59-pagar-capitalflow.js`.
  Revisão da PR: override fechado quitado não vira fatura fantasma das compras
  absorvidas; escolha do ciclo igual ao CapitalFlow (fechamento ausente, dia
  útil, `cycle_settings` e datas reais por fatura lidos no sync); fatura
  vencida anterior é oferecida primeiro, com seletor de ciclo; tentativa de
  pagamento persistida antes do envio (fechar durante o envio bloqueado,
  reabrir após erro reusa a mesma chave, pull falhando não reoferece a mesma
  fatura); cartão bloqueado, valor/data apagados tratados.
- Cobrança rápida na ficha do contrato CapitalFlow: "Cobrar no WhatsApp" abre o wa.me do cliente
  com mensagem pronta em pt-BR (nome, valor devido hoje pelo motor de paridade, vencimento/dias de
  atraso, saldo total e link do portal quando existe), "Copiar link do portal" copia o link no
  formato do CapitalFlow (`capflow.pages.dev/?portal=…&portal_code=…`) e "Comprovante" gera texto
  simples compartilhável (cliente, contrato, valor, data, saldo restante) — também aberto logo
  após um recebimento, com o saldo do motor depois da sincronização. Só leitura: nada movimenta
  dinheiro, nenhum token é gerado aqui (sem telefone/token, a ação fica desabilitada com o motivo
  na tela). Prazo extra vigente suprime a cobrança de atraso: a mensagem vira lembrete neutro do
  prazo combinado. O sync passa a guardar `portal_token`/`portal_shortcode`/`debtor_phone` no cache
  de metadados (o `select=*` já trazia; o telefone do cliente já vinha em `sc_cf_clients`).
- Prazo extra nos empréstimos CapitalFlow: selo "Prazo extra até DD/MM" (com valor congelado quando
  "Congelar tudo"), sem status de atraso nem alerta de vencimento enquanto vigente; dar/alterar/cancelar
  pela ficha do empréstimo, gravando só pelas RPCs `set_contract_extra_term_v1` /
  `cancel_contract_extra_term_v1` no Supabase (fonte única, colunas `contratos.prazo_extra_*`). Por padrão
  nada congela — juros, multa e mora continuam correndo, só para de alertar/cobrar até a data. Recebimento
  sob congelamento é limitado ao restante da condição (`payment_offer_*`) e roteado para as RPCs da
  condição (integral/parcial), como no CapitalFlow; vigência pela data de America/Manaus. Sync com
  fallback pré-migration como defesa: sem as colunas, sincroniza como antes. A migration aditiva já foi
  aplicada em produção pela coordenação (14/12/2026); o merge segue decisão do Sócrates.
- Anti-fechar acidental: fechar um sheet de lançamento/edição de valores (despesa/receita, transferência,
  conta/cartão, saldo real, ativo, categoria, empréstimo local, contrato e recebimento CapitalFlow,
  planejamento, prazo extra, conexão com IA) com alterações não salvas pede "Descartar alterações?" — Continuar editando volta sem perder
  nada, Descartar fecha. Vale para tocar fora, ✕ e voltar do Android/Esc, e também ao trocar de tela a
  partir de um sheet sujo (Histórico/Editar conta com saldo real digitado, Dar prazo extra com pagamento
  digitado, arquivar a conta, perdoar/reabrir/excluir o empréstimo ou um lançamento dele, mudar o
  vencimento na ficha); formulário limpo e salvar fecham direto, sem perguntar.

- Capital list groups a client's open contracts into one card (total debt, overdue badge, "+N"), expanding into a per-contract detail with its own Receber; single-contract clients keep the plain row. Grouping is presentation only — contracts stay separate for receiving and audit. Counts on the filter chips and summary cards now count client cards; money totals are unchanged.
- SimpleCapital can now connect to the shared CapitalFlow account with sign-in or account creation.
- Local mode remains available without an account; the notebook continues saving on the device.
- Settings → AI connections ("Conexões com IA"), the same connections as in CapitalFlow: with a
  CapitalFlow session it lists the active connections (name, token prefix, scopes, last use, expiry),
  creates a new one with CapitalFlow's scopes and defaults (read + write + money_direct + report_admin)
  and shows the one-time connection prompt to copy (the secret is never stored on the device), revokes
  with confirmation, and approves or rejects pending AI actions (`integration_pending_actions` /
  `integration_decide`), with recent activity and connection help. It uses the same Supabase tables and
  RPCs (`integration_tokens`, `create_integration_token`, `revoke_integration_token`) as CapitalFlow;
  without a session the section only explains itself and local mode keeps working.

### Changed

- Contas e cartões ordenados pelo maior valor primeiro (pedido de
  14/12/2026): onde se misturam — topo da Home, conferência de saldo e
  arquivados — a ordem é misturada pelo número exibido (saldo da conta ×
  crédito disponível do cartão, não o limite total), e o chip/linha do
  cartão mostra esse crédito disponível, com tag Conta/Cartão
  diferenciando. Nas listas só de contas vale o saldo; só de cartões
  (abas Contas/Cartões da Home larga, listas completas de A pagar), o
  crédito disponível. Empate por nome; arquivado por último mesmo
  misturado. Só apresentação: nenhum valor muda, e arrastar
  conta/cartão/chip não reordena mais a exibição nem grava ordem
  invisível (a ordem manual salva é ignorada; arrastar para
  arquivar/desarquivar segue valendo).
- Tela inicial fixa no celular em pé (pedido do Sócrates, 14/12/2026): a página não rola — topo,
  chips de conta, rosca de categorias, barra de total, botões −/transferência/+, Dívida/Emprestar e
  a navegação ficam sempre visíveis; só a fileira de chips rola na horizontal (e as linhas do card de
  conferir saldo rolam dentro dele), e quem cede altura em tela curta é a rosca. O confirmador de
  valores (folhas de lançamento, transferência, empréstimo e recebimento) fica suspenso sobre a
  inicial com scroll interno próprio, sem arrastar a página atrás, e o botão de confirmar fica
  grudado embaixo do painel, visível com o teclado aberto; fechar volta para a inicial como estava e
  o anti-fechar acidental ("Descartar alterações?") segue intacto. Só apresentação: nenhum valor,
  saldo ou regra de cálculo muda.
- Support ("Me paga um café") now always pays the embedded InfinitePay account: the InfiniteTag field is gone and not editable, and the payer needs no InfinitePay account (Pix or card at checkout).
- About no longer mentions or links to GitHub.
- The Android package, website, documentation and release metadata now use the SimpleCapital identity.
- The local data store migrates existing device data to the SimpleCapital storage key.

## [1.5.6] — 2026-12-11

### Fixed

- Preserve local data when session refresh fails and reconcile offline operations by request ID.
- Require successful destination selection before recording a receipt; exclude consolidated legacy contracts.
- Paginate financial collections instead of silently truncating history.
- Keep scheduled income and expenses separate from actual balances until confirmation.

## [1.5.5] — 2026-12-09

### Added

- SimpleCapital branding and updated Android/web assets.
- CapitalFlow synchronization for accounts, cards, expenses and loans.
- Separate account, card, lending and debt views in the desktop layout.

### Fixed

- Portuguese account types now distinguish Cartão from Carteira during synchronization, keeping card activity in the card ledger.
- Added a regression check for imported account type mapping.

## [1.5.4] — 2026-12-05

### Added

- Lock SimpleCapital (Settings → Privacy, #42): opening SimpleCapital asks for your fingerprint, face or screen lock. Lock after: right
  away, 1 minute or 5 minutes. While it is on, Recent apps shows an empty card, screenshots are blocked, the widget
  shows dots instead of the balance, and notifications carry no names or amounts. Quick add and notifications ask to
  unlock first. SimpleCapital has no password of its own: the phone's lock always opens it.

## [1.5.3] — 2026-12-03

### Added

- Hide balances (Settings → Privacy): every balance and total shows "••••". While it is on, the top bar has an eye
  that shows them until you leave SimpleCapital, and a ⋮ menu holding History and Settings. Tapping an account, loan or
  asset shows its own figures. The widget hides its balance (Spent today stays), notifications carry no balances,
  and screen readers say "balance hidden".
- A backdated entry can be taken out of a later balance fix: the entry form shows "Part of the Jun 15 fix", a switch
  that says what Save leaves ("Cash stays $431.75"). Switched on, the balance stays and the fix shrinks (with the
  entry's charge); once a fix has taken one in, the switch starts on for the next. The fix, opened, lists what each
  entry took and what is not found yet, or "Fully explained"; the entry says which fix it is part of. Editing or
  deleting such an entry gives the money back, and Undo covers it.
- An account's "Doesn't match?" field can start from the balance shown in grey: swipe across it to fill it in, or
  type + − × ÷ first to work from it ("2,443.00 − 43").

### Changed

- A loan payment, opened, shows what is left as two chips, "Money left" and "Then charges" (or "Then extra"), instead
  of a sentence.
- The loan sheet says what its figure is right under it ("left of $630.00 · Partly paid"), then its parts. While
  balances are hidden it leaves out the paid-back bar, as an opened entry does.
- A new notebook's welcome card is one short line: "Add each account with what it has now."
- Fixing an account's balance again the same day adds to that day's balance fix instead of making a second one.
  Opened, the fix lists each time it was set.

### Fixed

- An opened entry's figures never break across two lines ("BDT 2,443.0 / 0"): a box too narrow moves to a line of its
  own, and a figure too wide for the screen is set a little smaller.
- An account's colour dot stays on the same line as its name (a transfer's "Everyday → Cash" no longer leaves the
  dot at the end of the line above).
- Deleting an entry deep in a long list keeps your place on tablets, on a phone held sideways and in History, and
  Undo puts it back in its spot. Deleting deep in History is faster.

## [1.5.2] — 2026-11-29

### Fixed

- A monthly reminder for a loan or lending with no payback day, missed because the phone was off or a battery saver
  held it, now comes as soon as the phone is back instead of a month later (once, however long it was off).
- A loan or lending written down after its monthly reminder time no longer sends that reminder a minute later, and
  one paid or re-dated on its reminder day isn't reminded that day.
- A reminder already shown doesn't come again when the phone's clock goes back a day (a time zone to the west).
- Changing an asset's value says "Saved" and offers Undo, as every other change does.
- Deleting an entry deep in a long list (Home's entries for a year) keeps your place: the next entry takes its spot,
  and Undo puts it back in its own.
- In a big notebook, editing an entry far down History is as quick as near the top (it no longer redraws every entry
  above it), and search answers its first letter about twice as fast: it prepares while waiting for you to type.
- One search is kept once in the recent searches, as you left it: a suggestion you tapped together with the words
  typed beside it, which come back when you tap it again. A search made after Clear all or ✕ is kept on its own,
  and a suggestion whose chip you removed isn't kept with it.

### Changed

- Loan and lending reminders say "due" with the same word the app uses, in both directions: French, Russian,
  Turkish and Chinese no longer mix in a second word for paying back, and "Set a due date" names a due date in
  French, Turkish, Chinese, German, Spanish and Portuguese too.

## [1.5.1] — 2026-11-14

### Changed

- A new Received entry opens on its categories with none picked, as Spent does, under "What was it?"; it no longer
  starts with Salary.

### Fixed

- The swap button between From and To in a transfer sits midway between them.

## [1.5.0] — 2026-11-14

### Added

- A loan or lending with no payback day gets a reminder once a month, on the day the money was lent, until it is paid
  back, with _Record payment_ and _Set a due date_ buttons.
- **A year** as a period on Home and in History, picked from a grid of years like the months (#41).
- The spending summary's **Year** tab: a year's 12 months as bars you swipe through, the year against the same months
  of the year before, and its categories (#41).
- **Settings → Region → Home opens on:** today, this month or this year (#41).
- An account's colour shows as a dot before its name everywhere an account is named: entries, loan rows, sheets and
  Filters (#37). A picked account in a form is tinted in its own colour, as in Filters.
- Hold and drag to reorder accounts, credit cards, loans, lendings and other assets, and Home's balance chips (#33).
  Home's chips keep an order of their own.
- **Search inside History** (#37), from Home, Assets, Liabilities and History: type words, a payee, a number or a
  month and pick a suggestion to turn it into a History filter, each showing how many entries it leaves. The words that
  matched are marked in the list (and in a loan's or balance fix's note), a typo offers the word it was close to, and
  the last five searches wait under the empty field. Recent searches stay on this phone only: never in backups, device
  transfer, exports or logs.
- **History from all time**, with a period chip and a **Filters** sheet: by account, by kind (spent, received,
  transfers, lent, borrowed, balance fixes), category, person, or the accounts a transfer went between. Each choice
  shows how many entries it leaves; months and days carry their totals as a column: what was received over what was
  spent, one line per currency.
- Search and History small touches:
  - a month or a day typed in the search ("may 2025", "jun 14") is offered as a period, with its entry count;
  - suggestions start from two typed letters (one character in Chinese, Japanese and other scripts without spaces)
    and wait while entries are selected;
  - a recent search keeps the suggestion that was tapped, with its emblem; searches that found nothing are not kept;
    each can be removed with its ✕, and **Clear all** empties the list, both with an Undo;
  - with every entry selected, the button reads **Clear selection**;
  - an entry edited so that it no longer fits the filters says "Saved · no longer in this list" and offers Undo.
- **Archive an entry instead of deleting it.** An archived entry leaves History's list, search and suggestions, and
  nothing else changes: every balance, loan, total, Home, the Summary, the widget, the morning check and the CSV export
  still count it. Deleting asks "Delete this entry?" with one line on what Delete changes, then Delete, **Archive
  instead** or Cancel, once for a whole selection; "Archived" then offers an Undo. Selecting adds **Archive selected**
  beside Delete selected. A charge or extra is archived with its entry.
- **The Archived screen**, from an archive button at the end of History's Filters line while anything is archived:
  the archived entries under their month and day headings, without totals; an opened one offers **Unarchive** and
  Delete.
- **Settings → History → Archived entries in search** (off at first): search also lists archived entries, marked
  "Archived", each with Unarchive and Delete. While selecting they are faded and can't be picked.
- History's bar, its Filters line and the month in view stay at the top while the entries scroll, the next month's
  heading taking over; Settings keeps its bar and the section in view the same way.
- **Charges** and **Extras** as kinds in History's Filters and in search, with their counts; search finds them by
  name and by words such as "fee" or "tip" in each language, and their month and day headings read "Charges" or
  "Extras" with the amount.
- **Suggested names** in the forms: the people under Lent to / Borrowed from, and the payees under Paid to / Received
  from, are compact chips, each with a ✕ that takes the name out of the suggestions (its entries keep it), with an
  Undo.
- **Summary rows open in place** to the newest 5 entries behind their amount, with **Show all** opening History on
  the same period and part.
- **Charges and extras.** Each has its own calculator and a preview of what it adds up to:
  - a **transfer charge** (an ATM or cash-out fee) on a lend, and **Add a charge** on spending, such as VAT or a
    service charge; the fee on a transfer and on a loan payment is now called a transfer charge too;
  - **charges** on a borrow (a fee and interest) and an **extra** on a lend (interest), and an extra on a payback (a
    tip), in a tonal card under the amount;
  - what is owed includes them: a lend's transfer charge and extra, a borrow's charges.
  - CSV export names them: `expense-fee`, `lend-fee`, `lend-extra`, `borrow-fee` and `loan-extra`, one line after
    their entry, in the same columns as before.

### Changed

- Entries read in two lines, the same in History and Home: what it was and how much, then its category and
  account. A tap opens the entry in place (the time it was added, the balance left, a loan's progress, any note on a
  loan or balance fix) with Edit and Delete inside (Edit opens a loan's own sheet).
- **Charges count as spending.** A purchase's charge counts in its category, every other charge in a grey **Charges**
  part on Home's ring and in Summary. An extra you get on top is income. A charge or extra sits inside its entry
  instead of a row of its own, and searching counts entries the same way. Transfers, the money loans and lendings
  move, and balance fixes still never count.
- **Past fees now count.** Fees already recorded on transfers and loan payments count as spending, so earlier days and
  months show more spent. No balance changes.
- A new notebook starts without the Fees category; an existing one keeps it.
- Paid more than you owed, or paid more than was owed to you? SimpleCapital asks: **Track as charge** or **Track as extra** on
  that payment, or a new loan or lending the other way. The income form no longer opens from here.
- The questions that decide what happens to a notebook are stacked, full-width answers that say what each does: a backup
  folder that already holds a backup (Restore / Overwrite / Cancel), a backup that can't be read (Choose another folder
  / Overwrite / Cancel), restoring a file you picked (Cancel / Restore; Restore / Choose another file / Cancel is the auto backup's) and **Delete all data** (Save backup
  / Delete without a backup / Cancel). Overwrite and Delete ask once more before they act, where Cancel and Android's
  Back close everything.
- One name per thing: **Account** on every form (not "Paid from" or "Into"), **Received** for money in (the entry,
  History's filter, "Received categories" in Settings), **Due** for a payback day, **Borrow money** beside Lend money,
  and "At the start of today: $4,182.50" on an account. The account helper texts and Settings' reminder line are
  shorter, and every note field reads the same. The Received form uses Spent's category chip.
- Home's balance bar is stacked: "4 entries ›" on the left, on the right "Total in USD" over the figure, or, with
  several currencies, one line each (the code in one column, the figures in the other). Home's chip row fades at an
  edge where more chips wait.
- Loans and lendings say each thing once: a row reads person and what's left, then the account and due date beside its
  status (Active, Partly paid); the loan's sheet leaves out what the row already says.
- The Summary shows whole amounts on every tab (a compact form such as 12.4K only from five digits), and its Days and
  Months tabs show one day's or one month's categories as a pie, with the total under it. Days is no longer the last 7
  days as bars; use ‹ › to move a day.
- Small marks: History's Select icon is a checklist; the net worth card has no explaining line and the same soft
  container in light and dark; a category's emblem is the button that changes it (a pen over a dark tint, replacing the
  "Change emblem" text); amount fields start with the currency's own decimals ("4,167.50"); negative balances use a
  true minus; an empty notebook's History keeps only Search until the first entry, and the welcome screen only Settings.
- While entries are selected, the period and Filters row stays in place, dimmed and not tappable, so nothing jumps; the
  filter chips continue on the Filters line, with Clear all last. The selection bar shows only the count, so its
  buttons fit in every language on small phones; TalkBack still reads "2 selected".
- An archived account comes back with **Unarchive** (was "Show again"), the same word as for entries; its drop slot
  reads "Drop here to unarchive".
- The Summary draws no chart when nothing is spent: the total, the message and the button say it.
- Net worth and You owe list the notebook's currency first.
- A 1.5.0 backup restored in 1.4.4 keeps every balance. What 1.4.4 doesn't know is left out: the amounts on top of a
  draw (so a lending reads lower there) and the links of charges (a purchase's charge becomes a plain expense).
- History and Home's Year entries list stay quick with years of entries.
- A dragged Home chip swaps places as soon as its own edge passes the middle of the next one.
- The calculator groups numbers as you type them (1,250 + 300), the way your phone writes them.
- Credit cards without a colour of their own are purple, so they no longer look like bank accounts.
- Nothing is cut short or shrunk any more: names, notes, categories, chips, fields, tabs and buttons wrap onto another
  line. On small phones and with large text, entries, accounts and lendings stack from the left.
- Home's account chips show a larger icon, with the name (on two lines if need be) and balance beside it; where the
  date doesn't fit beside the ‹ › arrows, they make room for it.

### Fixed

- Home's ring shows category names whole or leaves them out: they are never cut with "…" or shrunk, and never overlap,
  even with long names and many categories.
- A sheet closes only when the tap began outside it, so dragging from a field's text to beyond the sheet's edge no
  longer closes it.
- A loan or lending reminder says "no due date" and "Due today" the same way everywhere, and on a locked screen reads
  "A loan or lending reminder" without names or amounts.
- Summary closes an opened row when the tab or the period changes.
- With TalkBack, Select, archive, delete, Unarchive, Undo and a long press keep the focus on the next row or the
  matching button instead of throwing it to the top of the page; an entry deleted or archived from its sheet no longer
  comes back with its row opened.
- A double tap on an answer in a dialog no longer also answers the question that answer opens next.
- Android's screen reader reads a locked currency as one sentence ("Currency: USD. Locked: this account has entries").

## [1.4.4] — 2026-11-06

### Fixed

- With the calculator open, tapping "Add a fee" on a transfer or a loan payment, or any other field, opened the phone's
  keyboard under the calculator's keypad, both on screen at once. The calculator now closes first (the sum typed so far
  is worked out and kept), so only one of them shows.

## [1.4.3] — 2026-10-29

### Added

- **Settings → About → Buy me a coffee** opens SimpleCapital's Ko-fi page in the browser, for anyone who wants to support its
  development. SimpleCapital itself still never goes online.

## [1.4.2] — 2026-10-27

### Added

- SimpleCapital speaks Spanish, Brazilian Portuguese, French, German, Russian, Simplified Chinese, Indonesian and Turkish,
  following the phone's language: every screen, notification and the widget, and the store listing. On Android 13
  and later, Settings → Region shows the language and opens Android's setting to pick one just for SimpleCapital. Numbers,
  dates and money keep the phone's own format, also on phones in a language SimpleCapital isn't translated into. The
  translations are drafts, to be reviewed by native speakers.

- A "Paid to" box beside the picked category when spending, and "Received from" when money comes in, offering names
  used before as you type. Entries show it as their title, and the CSV export has it as its last column (`payee`).
- Add a category or an account right from the entry form: the dashed Add tile and chip open the same form as in
  Settings, and the entry comes back with everything typed and the new one picked.

### Changed

- Account chips are a little narrower, so more fit on a row, and a picked one shows a check in its emblem instead of
  growing, so the chips no longer move when one is tapped.
- The example in a new category's name box fits its kind: spending or money in.
- Saved data and backups are version 7 (for the payee); an older SimpleCapital warns before restoring a newer backup.
- Shares and comparisons are written the phone's way (12 %, %12), and counts of a thousand or more are grouped.
- The time picker writes AM and PM the way the phone's language does.
- A search for a person finds names whatever their accents or Turkish dotted and dotless i.
- An emblem search in a script other than Latin finds nothing, instead of listing every emblem.
- Long lists (History over months, a busy notebook) open and scroll faster, and saving an entry in a large notebook
  takes less time.

### Fixed

- Picking the auto backup's folder again no longer turns auto backup off, and a damaged backup in a newly picked
  folder offers to replace it.
- While saved data can't be read, changing a setting no longer hides the problem at the next start or turns auto
  backup off, Restore offers the auto backup first, and restoring a file keeps auto backup on.
- A daily backup missed because the phone was off or SimpleCapital was stopped runs a minute later, not a day later.
- A backup file saved by an editor with a byte-order mark restores.
- A loan payment counts only against what was borrowed or lent by its day, so a later loan keeps its due date.
- A name typed in another case adds to that person's open loan instead of starting a second one.
- A payback day can't be set to yesterday after midnight passes with the form open.
- An amount that rounds to nothing in its currency ($0.004) is no longer saved as $0.00.
- Going back from the low-balance question no longer changes the account offered next time.
- The focus stays on screen when a button turns itself off (Next reaching today), for TalkBack and keyboards.
- A long list (History, a day's entries) keeps the entry you were looking at in place after a save, an Undo or going
  back to it.
- History keeps only listed entries selected, so Delete never removes one out of sight (after midnight, or an Undo).
- The evening nudge and the balance check still come, a minute late, when the phone was off at their time.
- A save that both of the phone's stores refuse is said even the first time.

## [1.4.1] — 2026-10-20

### Fixed

- Currencies:
  - Every currency is listed with its name, also on phones whose Android System WebView leaves most currency names out
    or can't list currencies at all (before version 99), so the Guatemalan quetzal, the Panamanian balboa and the rest
    can be found and chosen everywhere. Newer currencies (Zimbabwean Gold, the new Sierra Leonean leone, the Caribbean
    guilder) can be chosen too.
  - The currency search finds a currency by a country that uses it ("Germany" finds the euro, "Ecuador" the US dollar,
    "Panama" the balboa, then the US dollar), by its name in the phone's language or in English, without accents and
    with other endings ("quetzales", "balboas"), by its code and by its sign ("B/.", "Q"). The best match comes first,
    so Enter picks it: the code typed in full, then a name, then a country, and a retired currency after the one that
    replaced it ("Croatia" lists the euro before the kuna). Names with "&" or "St." can be typed with "and" or
    "Saint", and letters such as ı, ł, ø or full-width ＵＳＤ match their plain forms.
  - Currencies the phone has no sign for show the one used at home: B/. for the Panamanian balboa, S/ for the Peruvian
    sol, Ksh, TSh and USh for the Kenyan, Tanzanian and Ugandan shillings, Cg. for the Caribbean guilder, and a few
    more.
  - The picker lists the currencies of assets under "In use" too.
- Auto backup: changing its folder to one that already holds a SimpleCapital backup no longer writes over that backup when
  the question "Restore it or replace it?" is answered "Not now" or closed. Auto backup stays off until Restore it or
  Replace it.

## [1.4.0] — 2026-10-19

### Added

- A loan payment can carry a fee, such as a sending or cash-out charge: "Add a fee" on the payment card. Like a
  transfer's fee, it comes off the account, shows with the payment in History and is never counted as spending.
- Paid more than you owed? The extra can now also be booked as income (they paid you more: the income form opens, so
  you pick its category) or as that payment's fee (you paid them more), besides a new loan the other way.
- Restore can be undone. Before auto backup first writes into a folder that already holds a SimpleCapital backup (or one that
  can't be read), it asks whether to restore it or replace it, instead of writing over it.
- CSV export: a transfer's received currency and a loan's person, as new last columns; a loan payment's fee is
  "loan-fee".

### Changed

- Buttons, chips and list rows are at least 48px to tap, and calendar days 48px tall where the screen has room; account
  chips, segmented buttons and calendar days are a little taller.
- On a phone held sideways, the date and period pickers show the calendar beside the rest, so a whole month fits with
  days as tall as the screen allows.
- On a short screen (a 16:9 phone, split screen), the calendar's days give up a little height so a whole month and the
  buttons still fit; a picker still too tall for the screen scrolls with a swipe on its calendar.

### Fixed

- Saved data:
  - An entry saved just before SimpleCapital was swiped away from recent apps is no longer lost. Android's web view writes its
    storage a few seconds late, so SimpleCapital now also keeps its own copy of every save, written at once, and opens with
    whichever is newer.
  - If one of those copies can't be read, the other one opens; the unreadable one is kept aside (once) to save as a
    file, and goes once it is saved.
  - A save that fails (phone storage full) now says so, with a button to save a backup file.
  - Amounts SimpleCapital works out itself past a trillion (a balance fix in some currencies) are no longer dropped on the next
    start, and amounts up to 9 trillion can be typed.
  - Delete all data stops when its backup wasn't saved.
  - Restore says how many accounts and entries it will really bring back (counting what it leaves out), and warns
    about a backup from a newer SimpleCapital. A backup file that can't be read no longer blocks Restore: the file picker
    opens. Restore, then Undo, leaves auto backup as it was.
  - Data that couldn't be read at start-up stays offered in Settings until it is saved as a file or deleted, and no
    longer switches auto backup off.
  - Odd backups load the same every time (repeated ids, impossible years, nameless types); deleting an asset can be
    undone.
  - CSV opens in Excel with names in any script, amounts are rounded, and the formula guard also works after spaces.
- Amounts:
  - Text a keyboard inserts in one go (a clipboard suggestion, voice) reads like a paste. Pasted "1,234.567" and
    "0,250" keep their decimals, a currency sign around a pasted amount is dropped, and Arabic and full-width commas
    and Myanmar, Khmer and full-width digits work.
  - Money rounds as shown (1.005 → 1.01, negatives away from zero), and a balance fix that differs only below the
    currency's decimals already matches.
  - Chart labels use the phone's short form (1.5K); every sign sits where the phone's language puts it (after the €
    in Dutch, beside the number in Arabic) and stays on its amount's line; the ring's currency switch stays when the
    donut shows no stats; empty amount fields show a plain "0".
- Loans:
  - Enter in Edit payment no longer records a new payment on the loan underneath.
  - A loan whose leftover is below the currency's smallest coin is cleared, and paying the amount shown clears it
    (no "$0.00 more", no "Partly paid · $0.00 left").
  - Editing a payment's account or day moves its fee with it. The Lend / Borrow form's currency follows the account
    picked. With no account left in a loan's currency, the loan says so and offers only writing it off.
  - No payment can end up before the loan began; the merge hint says what will be owed; a name typed out in full adds
    to that person's open tab; notes on added amounts show; a written-off lending shows what was let go; clearing by
    drag names the account it uses.
  - A new due date moves every amount due by then. +1 day or +1 week on a reminder counts from the day it was tapped,
    and an Undo can't take it back.
- Dates:
  - Dates use the Gregorian calendar on phones set to another one (Persian, Hijri, Buddhist…), keeping the phone's
    other choices such as Latin digits.
  - At midnight with the app open, Home, History, an open form and an open date picker move to the new day.
  - Due reminders show dates in the phone's own order; an entry dated ahead (after crossing time zones) counts on the
    day it was written for the evening reminder; a one-day range of yesterday says Yesterday, and so does the last
    backup's time.
- Screens:
  - Undo no longer sits over a sheet opened after a change, where a tap meant for the sheet could undo it; Undo closes
    open sheets first; an entry deleted meanwhile no longer opens as an empty form; Enter in the icon search only
    searches.
  - With every account archived, Home says so and offers to show them.
  - Long names stay readable in the balance check, Settings and account chips at narrow widths and large text, and
    names in right-to-left scripts keep their direction.
  - Large balances show whole at large text sizes: one too long for its line moves under its label, account chips
    widen to fit it, and a total or amount that still doesn't fit is set a little smaller.
  - A long name wraps in a sheet's title and in dialogs instead of pushing the close button off, and ends in "…" in
    chips with their ✓ kept; "First day of week" uses short day names where the long ones don't fit.
  - A two-finger pinch on the summary chart no longer moves it to another week or month.
  - A fee saved with its transfer's own time lists just above it.
- Android:
  - With auto backup on but its folder out of reach (a new phone, a reinstall), Settings says so and asks for the
    folder again. Folder problems are said instead of looking like a cancel, "Couldn't back up" goes once a backup
    succeeds, and Back up now says when there is nothing ready to save.
  - Back up now and Restore from the backup folder no longer freeze the screen while a slow folder (a cloud drive)
    answers, saves go on during a backup, and two backups in a row never mix up their answers; Restore refuses a file
    that isn't a backup before handing it to the screen, so a large wrong file can't freeze the app.
  - Two exports started at once each save their own file; an export left waiting is deleted after a day.
  - The widget fits its text at large text sizes instead of cutting it off, and still resets at midnight on a day the
    clocks change at midnight.
  - If SimpleCapital's screen keeps stopping, it shows a message with Try again instead of restarting over and over (and a
    screen Android closed while SimpleCapital was out of sight simply reopens).
  - Answers from Android (backup, restore, saved files) reach the screen even after it was rebuilt; a malformed link
    from another app can't crash SimpleCapital.
  - The first-open permissions dialog survives a first launch from the widget; no reminder is set before the app has
    first opened; permission answers stay out of Android's own backup.

### Accessibility

- Screen readers hear values: the donut's totals, ring percentages, the chosen date and currency and a dialog's text;
  chart bars say which one is selected.
- The focus stays on its control when the screen, a calendar or a chart redraws, and goes to its replacement after a
  sheet closes.
- Ring percentages redraw after a light or dark switch.
- The donut's currency switch is 48px tall to tap, and the keyboard's focus ring shows whole in lists and segmented
  buttons.

## [1.3.2] — 2026-10-16

### Fixed

- A transfer's fee (ATM or cash-out charge) no longer counts as spending. It still comes off the account that paid
  it, and History shows it with its transfer ("Bank → Savings"), but it is left out of the ring, the day's
  total, the spending summary, the balance check and the widget, like the transfer itself. Before, it was saved in the
  built-in "Fees" category and showed up under whatever that category had been renamed to, such as "Food".
- Entries keep their time of day again. 1.3.1 dropped it every time the app started, so entries made on the same day
  could show in the wrong order. Entries that lost their time are put back in the order they were written, newest
  first; balances never depended on it.

## [1.3.1] — 2026-10-02

### Fixed

- Money in every currency: amounts keep up to 3 decimals and show in each currency's own (¥1,250, KD 1.250), and a
  rounded-away amount never shows as "−$0.00".
- Amount fields and the calculator write numbers the phone's way (1.234,56 on a German phone, 1 234,56 on a French
  one); either separator key types the decimal point, and a pasted "12,50" or "1.234,56" reads as meant.
- A loan's draw can no longer be deleted (alone or in a multi-select) below what was already paid back, and a payment
  can't be dated before the loan began.
- Undo disappears once something newer is saved, so it can never bring back an older state over it; deleting several
  entries says how many actually went (a transfer's fee goes with it).
- Archiving an account that still holds money asks first, since its balance leaves the totals.
- Backups and saved data from anywhere load safely: unknown settings are ignored, odd values can't stop the notebook
  from opening, impossible dates and amounts are fixed or left out.
- Back closes the top-most thing first (a date picker before the keypad under it); the keypad follows the phone when it
  is turned; messages show above the keypad instead of under it; a quick second tap where a sheet just closed no
  longer opens what was underneath; an operator typed right before another replaces it.
- The morning balance check shows whole account names; date ranges follow the phone's date order and show the year
  when it isn't this one; a tablet with its keyboard open keeps the tablet layout; Delete all data's backup question
  answers "Save backup" or "Skip"; Home starts at its top after the first account.
- Android: Android's own backup is off on Android 7 and 8, which can't keep it encrypted; reminders for different loans
  can no longer replace each other; the daily backup stays scheduled even if a run fails; saving a file no longer
  pauses the app; a missing or updating System WebView shows a message instead of a crash; in split screen SimpleCapital
  keeps working while it is visible; a "+1 day" tapped on a reminder is never undone by the app; light system bars
  from the first frame; WebView usage statistics are turned off.

### Accessibility

- Sheets and dialogs take the screen reader's and keyboard's focus as they open, hide the page behind them, and give
  the focus back when they close.
- Loan history rows, the time wheels, the ring's currency switch, the loan's progress bar and calendar days now say
  what they are and their state; colour swatches have names.
- Ring percentages keep their category's colour but always read at 4.5:1 or more; colour swatches and switches are
  48px to tap.

## [1.3.0] — 2026-10-02

### Added

- Settings → Region: choose the first day of the week (Monday, Sunday or Saturday) for calendars and weekly
  summaries, and 24- or 12-hour time. New notebooks start on Monday and 24-hour (the international standard);
  existing notebooks keep what they showed.

### Changed

- A new notebook starts by choosing its currency instead of a preset one; it becomes the main currency, which can be
  changed in Settings → Region.
- Neutral examples: the account name hint no longer names a bank, and popular currencies are listed by world use.
- Screens of every size: SimpleCapital is checked on small and large phones, foldables and tablets, with normal and large
  text. Text follows the phone's font size up to 130%, so layouts stay usable at the largest settings; long names
  shorten with "…" instead of pushing amounts off screen; buttons grow to fit larger text; the calculator keypad
  matches the sheet's width on tablets; dialogs scroll on short screens.
- Phones can be turned sideways: the ring fills the left of the screen and stays in view while the buttons, balances
  and entries scroll on the right, forms use the full height, and the calculator keypad sits beside the form instead
  of covering it.
- Tablets and unfolded foldables use their room: a side rail replaces the bottom bar, and on wide screens Home shows
  your accounts and the day's entries beside the ring, Assets and Liabilities show their lists side by side, and forms
  open as centred dialogs.
- Category names around the ring are easier to read: never smaller than 10px (9px in a full ring), they follow the
  phone's text size, and a name is shown whole or not at all, never cut off.

## [1.2.7] — 2026-09-30

### Changed

- SimpleCapital no longer asks for the Internet permission: it never used the network, and now it can't.
- The test-build signing key moved out of the repository into a CI secret, and the APK no longer carries Google's
  encrypted dependency-metadata block (both asked for by F-Droid).
- Reproducible builds: F-Droid's own build of a release is byte-for-byte the signed GitHub APK, so F-Droid can ship
  SimpleCapital with the same signature. CI checks this on every push, in F-Droid's build environment.

## [1.2.6] — 2026-09-30

### Changed

- Loan and lending reminders ask for what is due, not the whole tab. If someone owes 300 that is overdue and has
  since borrowed 1000 more, due later, the reminder says 300 and adds "1,300 in all". The loan's row, its due card and
  the suggested payment say 300 too. Payments go to the borrowing due soonest, and each borrowing shows what is left
  of it.
- "+1 day" / "+1 week" on a reminder moves every borrowing that is due by today.

### Fixed

- Once a borrowing with a due date was paid off, its date no longer keeps the whole loan or lending "Overdue". The
  next reminder moves on to the next borrowing's day.
- Reminders still on screen keep up with the app. The balance check shows the new balances after you write something
  down, without a new sound, and goes away after "All match". A due reminder shows the new amount, or goes away once
  that loan or lending is paid. The evening nudge goes away once something is written that day.

## [1.2.5] — 2026-09-28

### Changed

- The balance card on Home ("Do these still match?") appears from your Balance check time, and not at all while that
  reminder is off (it used to show from the first open of the day).

## [1.2.4] — 2026-09-28

### Added

- Once you have a few entries and the daily backup is still off, SimpleCapital suggests turning it on (at most once a week).

### Changed

- Delete all data first offers to back up (OK / No), even when a backup exists, since it may not have your latest
  entries; then it asks once more to be sure (Yes / No). If backing up into the daily backup's folder fails, it offers
  to save a backup file instead.

## [1.2.3] — 2026-09-28

### Fixed

- Vibration strength could feel reversed on some phones (the lighter levels buzzing harder than the stronger ones); it
  now always rises from Light to Strong.

## [1.2.2] — 2026-09-28

### Added

- On first open a small "Permissions" dialog asks for notifications and unrestricted battery (which also lets reminders
  come on time), each with its own "Allow", and Done. Anything left off waits in Settings.

### Changed

- Settings → Reminders shows a small "Permissions" card listing only what's denied, each with an "Allow" button; a row
  disappears once allowed. "Battery is fine" is gone. It also shows while only the daily backup is on.
- The launcher icon fills your launcher's own shape (an adaptive icon, and a themed one on Android 13+) instead of
  sitting small on a light backplate.
- Reminders aren't re-armed when nothing about them changed, and each save turns the notebook into text only once.
- Lighter on battery: the home-screen widget no longer wakes the phone every 30 minutes, the app stops all work while
  in the background, and an unchanged notebook never triggers a backup write.

### Fixed

- The Reminders card in Settings could offer "Allow notifications" although they were allowed; it now checks Android's
  permission itself and updates the moment a permission changes.
- A phone that had never shown Android's notification prompt for SimpleCapital (for example after restoring data) now gets it.
- Reminder notifications showed a plain white dot in the status bar; they now show SimpleCapital's card.
- An evening nudge delivered late, after midnight, no longer says "Nothing written today" about a day that has just
  begun; and there's no nudge before any account exists.
- On phones that clear memory aggressively, a CSV or backup export, a restore or a new backup folder chosen in Android's
  picker is no longer lost when SimpleCapital was closed in the background meanwhile.
- If Android's web engine crashes or is stopped for memory, SimpleCapital restarts its page instead of closing.
- Reminders and the backup are re-armed after a "fast boot" (some HTC, Xiaomi and older phones) and whenever the widget
  refreshes after a restart.

## [1.2.1] — 2026-09-28

### Added

- **Daily auto backup:** pick a folder once and SimpleCapital keeps one file there, "SimpleCapital backup.json", updated every day at
  your time when something changed. It stays after an uninstall. Switching it off and on keeps the folder; "Change"
  picks another; "Back up now" backs up at once.
- **Restore from backup** offers the auto backup file first (with its date and counts), or any other file.
- **Balance check reminder:** a daily notification with your balances; tapping it opens the morning check.
- Settings shows what could keep reminders from arriving (notifications, on-time alarms, battery) with a fix for each.

### Changed

- The time picker is a scroll wheel like your phone's clock (hours : minutes, AM/PM on a 12-hour phone), with any
  minute of the day; times follow the phone's 12 / 24-hour setting.
- Loan and lending due-day reminders come at a time you pick (09:00 until you change it).
- Reminders arrive at the exact time where Android allows it, follow the local time after a time-zone change, and
  each kind has its own notification channel.
- With auto backup on, "Back up now" replaces "Save backup".

### Security

- The app's web view only loads SimpleCapital's own files and has no file, content or location access; web links open in
  the browser and any other kind of link is ignored. Files are read and written only by the app itself, where you
  picked.
- Android's own backup includes SimpleCapital's data only when it is end-to-end encrypted (no more plain `adb backup` copies).
- Notifications show no names or amounts on a lock screen that hides sensitive content.

## [1.2.0] — 2026-09-27

### Added

- **Haptics:** every tap, keypad key, long-press and save gives a crisp click, and dragging a category clicks as it
  passes each slot. Settings → Feel has an on/off switch and a 5-stop strength slider, from your phone's lightest tick
  to a strong pulse; it plays even when the phone's own touch vibration is turned down or off.
- Tap the donut in Settings to choose what the middle of the Home donut shows: spending, income, both, or nothing.
- In History, swipe sideways to move between the account filters (All → each account and back).
- After you save an expense, its category's icon on Home pops once, so you see where the money went.

### Changed

- SimpleCapital opens on its logo, in your light or dark colours, instead of a blank white flash, also from the home-screen
  widget. If SimpleCapital is already running, the widget, quick add and reminders go straight back into it.
- Arranging spending categories in Settings is smoother and more predictable: the dragged category goes to the slot
  it's over, neighbours make way the short way round, tiles slide, and the category glides into place when you let go.
- Tapping a category makes its icon pop and glow instead of showing a grey box; dragging one in Settings lifts just its
  slightly enlarged icon.
- A selected category in the pickers has room between its ring and its name; the About footer is centred.

### Fixed

- **Today** in the Day | Range | Month picker always goes back to today, also from the Month tab (it used to show the
  whole month).
- A currency sign your phone has no font for (e.g. the Kyrgyz som) no longer shows as an empty box; the code is used.
- Opening the calculator on an amount field low in a form could leave the field half hidden behind the keypad.
- Reopening SimpleCapital from Recents after Android closed it no longer pops up an old quick-add form or payment sheet again.

## [1.1.1] — 2026-09-27

### Changed

- Hold ⌫ in the calculator to keep deleting, like on a phone keyboard.
- Long-pressing labels or empty space no longer brings up text-selection handles.
- Targets Android 15 (API 35), as Google Play requires; the app keeps clear of the status bar, navigation bar and
  keyboard now that Android draws apps edge to edge.
- Releases also include an Android App Bundle (.aab) for Google Play.
- Ready for F-Droid and IzzyOnDroid: store texts and screenshots in `fastlane/`, and release version codes fixed in
  `gradle.properties` (1.1.1 = 10101) so anyone rebuilding from source gets the same app.

### Fixed

- Deleting one lending or loan entry of a person in History no longer deletes that person's whole loan and all its
  payments; only the chosen entries go.
- A loan could vanish after restarting if the account of a deleted or edited draw was later deleted. It now follows
  its remaining entries, and loans already in that state are repaired when the app starts.
- Tapping Save with the calculator still open saves its result (12×3 saved nothing before; − and ÷ didn't work either).
- Closing a form with the calculator open no longer leaves it half-active, where the next Back pressed would write
  the old result into a new form.
- The calculator can't start with × ÷ or + any more.
- Editing a loan payment or draw can't make it paid back more than was lent or borrowed (the extra was lost).
- A transfer fee that isn't a number is no longer silently dropped.
- History's account filter resets when its account is gone, instead of showing an empty list.
- A backup file that can't be read now says so.
- Backups are checked more strictly on restore: odd ids, currencies, colours and numbers are cleaned up, so a damaged
  or hand-edited file can't break the app. CSV exports can't be read by a spreadsheet as formulas.
- Faster lists: money formats are built once instead of for every row.

## [1.1.0] — 2026-09-24

### Changed

- Amounts get thousands commas as you type them (123986 reads 123,986), in every amount field. The keypad's "," key
  types the decimal point.
- Calculator: the button next to amount fields is bigger and coloured. While typing, the display scrolls so the caret
  stays in view, and the caret can be held and dragged. The + − × ÷ keys are larger. A bar above the keys shows the
  live result, with a keyboard button that applies it and switches to the phone's keyboard.

## [1.0.0] — 2026-09-24

First public release.

### Features

- **One tap per expense:** up to 24 spending categories around a donut of the day's spending. Tap a category, type the
  amount, save.
- **Accounts in any currency:** bank, mobile wallet (e.g. bKash), cash, credit card, savings, or your own account types,
  each with its own currency. Balances roll over live from day to day, with a morning check that they still match.
- **Transfers** between your own accounts that never count as spending, with the received amount for currency changes and
  an optional fee.
- **Balance fixes:** type what an account really holds and SimpleCapital records the difference.
- **Loans and lendings:** several draws per person, each with its own due date, partial payments, overpayments,
  write-offs, and Assets / Liabilities tabs with net worth.
- **History** for any day, range or month, filtered by account, with multi-select delete.
- **Spending summary:** last 7 days, 8 weeks, or a month by category, compared with the period before.
- **Reminders:** an evening nudge when nothing was written, and due-day reminders with Record payment / +1 day / +1 week.
- **Home-screen widget** with today's balance, today's spending and a quick add.
- **Built-in calculator** on amount fields, with a movable cursor.
- **Your look:** Material You colours on Android 12+, light and dark themes, emblems and colours for every category,
  account and asset.
- **Your data stays yours:** everything is stored on the phone, with JSON backup / restore and CSV export. No account,
  no ads, no tracking, and no network requests.

### Fixed (since the test builds)

- Saved data that included a hidden palette colour failed to load at start-up, showing the welcome screen; the next save
  could then overwrite the real data. Loading now happens after the app is fully set up, and data that still can't be
  read is kept aside and offered as a file instead of being dropped.
- Editing a loan draw could put its due date before the draw's own date.
- Restoring a backup that can't be read now says so.
- When no file picker is available, saving a backup or export now reports that it wasn't saved.

### Changed

- The Onest font is bundled with the app instead of loaded from Google Fonts, so it looks the same offline.
- Test builds install as a separate app, "SimpleCapital Dev", next to the release.

[1.5.1]: https://github.com/socrateslever1/simplecapital/releases/tag/v1.5.1
[1.5.0]: https://github.com/socrateslever1/simplecapital/releases/tag/v1.5.0
[1.4.4]: https://github.com/socrateslever1/simplecapital/releases/tag/v1.4.4
[1.4.3]: https://github.com/socrateslever1/simplecapital/releases/tag/v1.4.3
[1.4.2]: https://github.com/socrateslever1/simplecapital/releases/tag/v1.4.2
[1.4.1]: https://github.com/socrateslever1/simplecapital/releases/tag/v1.4.1
[1.4.0]: https://github.com/socrateslever1/simplecapital/releases/tag/v1.4.0
[1.3.2]: https://github.com/socrateslever1/simplecapital/releases/tag/v1.3.2
[1.3.1]: https://github.com/socrateslever1/simplecapital/releases/tag/v1.3.1
[1.3.0]: https://github.com/socrateslever1/simplecapital/releases/tag/v1.3.0
[1.2.7]: https://github.com/socrateslever1/simplecapital/releases/tag/v1.2.7
[1.2.6]: https://github.com/socrateslever1/simplecapital/releases/tag/v1.2.6
[1.2.5]: https://github.com/socrateslever1/simplecapital/releases/tag/v1.2.5
[1.2.4]: https://github.com/socrateslever1/simplecapital/releases/tag/v1.2.4
[1.2.3]: https://github.com/socrateslever1/simplecapital/releases/tag/v1.2.3
[1.2.2]: https://github.com/socrateslever1/simplecapital/releases/tag/v1.2.2
[1.2.1]: https://github.com/socrateslever1/simplecapital/releases/tag/v1.2.1
[1.2.0]: https://github.com/socrateslever1/simplecapital/releases/tag/v1.2.0
[1.1.1]: https://github.com/socrateslever1/simplecapital/releases/tag/v1.1.1
[1.1.0]: https://github.com/socrateslever1/simplecapital/releases/tag/v1.1.0
[1.0.0]: https://github.com/socrateslever1/simplecapital/releases/tag/v1.0.0
