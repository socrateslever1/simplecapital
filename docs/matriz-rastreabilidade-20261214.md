# Matriz de rastreabilidade — SimpleCapital (14/12/2026)

Ordem do Sócrates (23:12 e 23:22): nenhum pedido concluído sem evidência.
Situações: **publicado** (em produção), **homologado** (teste funcional verde,
aguardando publicação), **implementado**, **em implementação**, **pendente**,
**bloqueado** (com causa concreta). Base: `main` `e57959a` (v1.5.6 oficial) +
PR #14 `5a8c6cc` (consolidação 1.5.7) + commit de pendências desta consolidação
definitiva sobre a PR #14. Atualizar SHA/situação a cada publicação.

| # | Pedido | PR/branch | Arquivos principais | Situação | SHA | Teste funcional | Homologação | Produção |
|---|---|---|---|---|---|---|---|---|
| 1 | Agrupamento por cliente (visual, contratos separados no Supabase) | #6 → #14 | `loans.js`, `screens.js`, `supabase.js` (clientId) | homologado | 5a8c6cc | e2e 57 + unit loan-grouping (28) | CI PR #14 verde | aguarda merge/publicação 1.5.7 |
| 2 | Atualização automática (sino, download automático, verificação, Instalar, sem botão manual) | #8 → #14 + pendências | `UpdateJob.java`, `UpdateLogic.java`, `bridge.js` | **em implementação (P0, fato novo 15/12 01:03: "ainda não tem o fluxo")** | main 5c7baa3 + pendências | e2e 58, UpdateLogicTest | diagnóstico: build de teste pré-1.5.7 tinha updater desligado (`BuildConfig.DEBUG`); builds #8 tinham gate que bloqueava o fallback txt e manifesto ausente — fluxo nunca apareceu no aparelho. Correções na main (offersUpdate) e manifesto do canal teste publicado em builds (dev.90); prova completa pendente no emulador/aparelho | oficial v1.5.7 publicada (sem manifesto asset; fallback digest); teste dev.90 + SimpleCapital-main.json publicados |
| 3 | Ordenação maior saldo/crédito + tag Conta/Cartão | #11 → #14 + pendências | `screens.js` (sortMixedAccounts/kindTag), `sheets.js` (chips), `app.css` | homologado | 5a8c6cc + pendências | e2e 60, 28 | tag com ícone (carteira × cartão, aria-label) em todas as listas mistas (strip, conferência, arquivados, chips mistos) | aguarda 1.5.7 |
| 4 | Tela inicial fixa + confirmador suspenso | #13 → #14 | `screens.js`, `sheets.js`, `layers.js`, CSS | homologado | 5a8c6cc | e2e 62, 22 | CI PR #14 verde | aguarda 1.5.7 |
| 5 | Pagar fatura/payable pelas RPCs oficiais | #10 → #14 | `supabase.js` | homologado | 5a8c6cc | e2e 59 | CI PR #14 verde | aguarda 1.5.7 |
| 6 | Cobrança WhatsApp/portal/comprovante | #12 → #14 | `cf-collect.js`, `supabase.js` | homologado | 5a8c6cc | e2e 61 | CI PR #14 verde | aguarda 1.5.7 |
| 7 | Prazo extra (não congela por padrão, fonte única Supabase) | #2 mergeada | `supabase.js`, `cf-engine.js` | publicado | 32293cc (main) | e2e 53 | main | v1.5.6 |
| 8 | Paridade CapitalFlow (valores/status/Receber) | #5 mergeada | `cf-engine.js`, `supabase.js` | publicado | 1f23700 (main) | e2e 55 + unit cf-parity (94) | main | v1.5.6 |
| 9 | Anti-fechar acidental | #7 mergeada | `layers.js`, `sheets.js` | publicado | 17c3c6c (main) | e2e 10/06 | main | v1.5.6 |
| 10 | Apoio InfinitePay embutido, sem GitHub visível | #3 mergeada | `screens.js`, `supabase.js` | publicado | 2a28cea (main) | e2e 31/58 (sem menção ao host) | main | v1.5.6 |
| 11 | Conexões com IA | #4 mergeada | `ai-connections.js` | publicado | e79edd4 (main) | e2e da suíte | main | v1.5.6 |
| 12 | Oficial assinada (suíte verde) | #9 mergeada | `build-apk.yml`, gradle | publicado | e57959a | Lint/e2e + Signed release + F-Droid | release v1.5.6 14/12 19:22 Manaus | **v1.5.6 em produção** |
| 13 | Assinatura P0/canais (identidade permanente, manifesto, CI bloqueando divergência) | pendências sobre #14 | `build-apk.yml`, `UpdateJob/Logic`, variáveis `RELEASE_CERT_SHA256`/`TEST_CERT_SHA256` | implementado | pendências | apksigner audit (CONTINUACAO §14), UpdateLogicTest | aguardando CI do commit | teste: chave fixa desde 14/12; oficial: chave permanente desde 11/12 |
| 14 | #1 acordos/cronograma/recebimento por parcela | #1 → pendências | `cf-engine.js` (cfScheduleRows), `supabase.js` (sbScheduleHtml), `loans.js` | homologado | pendências | unit cf-schedule + e2e 61 (cronograma do acordo) | local verde | aguarda 1.5.7 |
| 15 | Alertas legados/quitados/renegociados/unificados indevidos | #1/#5 + pendências | `cf-engine.js` (cfIsPaidInstallment/cfScheduleRows), `supabase.js` (import só abertos) | homologado | main + pendências | unit cf-schedule (bloqueios), e2e 55 | local/main verde | parcial em v1.5.6; cronograma em 1.5.7 |
| 16 | Unificação **financeira** de contratos (auditoria/histórico preservados) | pendências (RPCs CF existentes) | `supabase.js` (sbUnify*), `loans.js` (botão no grupo), `events.js` | homologado | pendências | e2e 63 (RPC mockada, valores do motor) | local verde; sem migration nova (RPCs `unify_contracts_keep_interest`/`normal_unify_contracts` já em produção no CF) | aguarda 1.5.7 |
| 17 | Padronização visual/navegação (cabeçalhos, janelas suspensas, Voltar fecha janela, confirmação só na raiz) | #13/#14 + pendências | `screens.js` (tabBar/appbar), `layers.js`, `bridge.js` (goBack), `MainActivity.java` (exitApp) | homologado | 5a8c6cc + pendências | e2e 22/62; goBack por inspeção + lint | CI PR #14 verde | aguarda 1.5.7 |
| 18 | Página institucional | pages.yml | `docs/index.html` | publicado | main | deploy GitHub Pages | — | socrateslever1.github.io/simplecapital |

## Bloqueios/ressalvas honestas

- Builds de teste **anteriores a 14/12** (chave descartável por build) não atualizam por cima
  de nenhuma build atual: migração manual única com backup (CONTINUACAO §14). Não é simulável
  nem automatizável sem apagar dados.
- Validação no aparelho do Sócrates (instalar por cima mantendo dados/sessão, teclado sobre o
  confirmar, Home fixa) continua sendo a homologação final de uso real; o emulador cobre a
  instalação por cima por canal.
- `DEBUG_KEYSTORE_BASE64` é a única cópia conhecida da chave de teste: backup fora do GitHub é
  decisão do Sócrates (não trocar a chave).

| 19 | Resumo da tela inicial: período explícito + "Saldo em contas" (era "Total em BRL"; o número é a soma dos saldos das contas ativas não-cartão, não fluxo do período) + separação vertical + toque abre o extrato do período | pedido 15/12 02:58 | `screens.js` balBar, `app.css`, i18n ×9 | implementado | branch consolida/proximo-ciclo-20261215 | e2e 90 snapshot + 04/08/22/46/48 ajustadas ao novo rótulo | cálculo inalterado, só rótulo/hierarquia | publicado na 1.5.9 |
| 20 | Novo Contrato sem scroll + título só "Novo Contrato" + sem "CapitalFlow" nos rótulos visíveis (varredura i18n ×9 e textos fixos; sync/RPC e textos legais intactos) | pedido 15/12 03:14 (vídeo) | `supabase.js` sbDrawContractSheet/sbOpenSheet, `screens.js` seção Conta e sincronização, `app.css` .cf-contract, `l10n/web/*.json` ×9 + i18n gerado | implementado | branch consolida/proximo-ciclo-20261215 | e2e 64 (30 checks: sem scroll 412x915/393x852/360x740/360x640, Emitir grudado com teclado, título/rótulos sem o nome) + relacionadas 62/56/54/32/33/61/59/53/63/24/90 | validação no aparelho pendente | publicado na 1.5.9 |
| 21 | Chegada da atualização: checagem que falha não suprime a nova tentativa na próxima abertura (lastCheck só quando o canal responde) e abrir o sino/painel checa na hora (anti-spam curto, sem botão manual) | 15/12 manhã (1.5.8 publicada 02:56 Manaus não chegou até 08:15 na 1.5.7) | `UpdateJob.java` check/checkSoon, `MainActivity.java` bridge checkUpdate, `bridge.js` openUpdatePanel | implementado | branch consolida/proximo-ciclo-20261215 | e2e 58 (abrir o painel checa; card de Configurações não) | a 1.5.7 instalada segue com o gate antigo até instalar a 1.5.9 | publicado na 1.5.9 |

## Retomada 19/12/2026 (publicar a 1.5.18; última publicada era a 1.5.17)

| # | Pedido | Origem | Arquivos principais | Situação | Teste funcional | Homologação | Produção |
|---|---|---|---|---|---|---|---|
| 22 | Compilação verde: workflow 50417369935 (testes 56/64) e 50424366390 (suíte 22 travada, job de 6h cancelado) | 19/12 | `tests/e2e/run.js` (timeout 12 min + 1 repetição), `build-apk.yml` (`timeout-minutes: 75`) | implementado | suítes 56/58/60/64/65 + unitários locais verdes | CI do commit consolidado | aguarda publicação 1.5.18 |
| 23 | Manifesto de atualização parado na 1.5.8 (`builds/SimpleCapital-main.json` dev.96) | 19/12 | `build-apk.yml` (manifesto oficial + teste gerados do APK validado, identidade conferida) | implementado | e2e 58; conferência ao vivo pós-publicação | sino/download/instalar no aparelho pendente | aguarda 1.5.18 |
| 24 | Bradesco zerado na folha "Conferir saldos" (fatura R$ 3.740,20, disponível R$ 2.650,70; folha mostrava R$ 0,00): meta ausente nunca vira zero, folha re-renderiza quando a meta chega, zerada sem movimento fora, "(" da etiqueta corrigido, folha não abre sem nada pra conferir | 19/12 14:03 (ordem direta) | `screens.js` (`cardAvailableOf` null, `checkRows`, `refreshBalanceCheck`), `app.css` (kindtag pílula simétrica), i18n `home.syncing` ×9 | implementado | e2e 60-ordenar bloco nomeado Bradesco (24 checks) + 62/48 + snapshot 90 | aparelho pendente | aguarda 1.5.18 |
| 25 | Contratos parcelados: identificação visual, cores por situação, pagas no final | histórico | `supabase.js`/`loans.js` (1.5.14/1.5.17) | publicado | e2e 60-cronograma | aparelho pendente | v1.5.17 |
| 26 | Cabeçalhos altos, tags deformadas, seções como texto seco | histórico | `app.css` (appbar 56px, `.sec` com régua, kindtag 1 linha) | implementado | e2e 60 (tag 1 linha), 22-layout no CI | aparelho pendente | aguarda 1.5.18 |
| 27 | Compatibilidade financeira integral via RPCs oficiais, sem duplicar regra no frontend | histórico | `supabase.js` (V4/ofertas/acordos), `cf-engine.js` (só exibição/paridade) | parcial documentado | unit cf-parity/cf-receipt-journal, e2e 53/55/59 | cenário financeiro real pendente | v1.5.17 + 1.5.18 |

Lacunas que seguem abertas (não esconder): criação avançada de acordos, quitação em lote
atômica, condição de renovação por juros (CONTINUACAO 18/12), homologação em aparelho da
atualização automática completa e do recebimento real. Compilação verde ≠ homologado.

## 19/12/2026 noite — Bradesco causa raiz, 1.5.19 e cofrinho

| # | Pedido | Origem | Arquivos principais | Situação | Teste funcional | Homologação | Produção |
|---|---|---|---|---|---|---|---|
| 28 | Bradesco ainda R$ 0,00 após atualizar: causa raiz era o sync somando parcelas ingenuamente (fatura fechada por override jan/2027 R$ 3.740,20 + compras absorvidas), comprometido passava do limite R$ 10.000 e o disponível zerava. Posição agora é a do CapitalFlow (`getCardCreditPosition`): ciclos efetivos + saldo inicial futuro − `affects_limit=false`. Não é erro do Supabase: banco guarda `used_limit`/`available_limit` recalculados pela função privada e o CF lê R$ 2.650,70 da mesma origem; o SC ignorava a coluna e recalculava errado | 19/12 18:58–19:11 (prints + "Viu se n é erro do supa?") | `supabase.js` (`sbCardCreditPosition`) | implementado | e2e 60-ordenar bloco Bradesco posição (usado 7.349,30/disponível 2.650,70) | aparelho pendente | v1.5.19 (10519) |
| 29 | Etiqueta Conta/Cartão só com ícone, sem texto apertando a janela; ícones melhores (banco × cartão com tarja/chip, desenho próprio — Gemini/Nano Banana não acessível nesta sessão) | 19/12 19:03 | `screens.js` (`KIND_ICONS`), `app.css` | implementado | e2e 60/65 (texto vazio, aria-label) + snapshot 90 | aparelho pendente | v1.5.19 |
| 30 | Cofrinho com metas e poupança | 19/12 19:45 (fila de ideias); ordem "Faça tudo" 20/12 | `insights.js` (`S.goals`), `state.js` (migrate/undo), `screens.js` (Carteira), `events.js` | implementado no SC: meta (nome/alvo/guardado/progresso), guardar/retirar como reserva sobre conta existente — sem lançamento, sem mudar saldo, sem inventar saldo; local + backup, ligado ao id da conta (inclusive `cf-acc-`). Sem tabela/RPC no Supabase do CF ainda: quando existir, migrar daqui | unit spend-goals + e2e 67 | aparelho pendente | v1.5.23 (10523) |
| 31 | "Tem algo escondido que não está ativado?" | 19/12 19:46 | — | auditado: nenhuma feature flag desligada, nenhum TODO/FIXME, dead-code do lint verde (nada morto). Escondido atrás de permissão/configuração, mas ativável: leitura de notificações de banco (prévia, pede acesso a notificações), widget, QuickAdd, bloqueio biométrico, ocultar saldos. Roadmap 1.6.0 "Plan" ainda não implementado (docs/roadmap.md) | busca flags/TODO/manifest 19/12 | — | — |

## 20/12/2026 — "Faça tudo": gasto por janela e cofrinho (SimpleCapital)

| # | Pedido | Origem | Arquivos principais | Situação | Teste funcional | Homologação | Produção |
|---|---|---|---|---|---|---|---|
| 32 | Gasto por dia/semana/15/30 dias na inicial (tudo) e dentro de cada conta e cartão; mesma regra do CapitalFlow: despesa efetivada em dias corridos até hoje (America/Manaus), sem transferência entre contas próprias nem pagamento de fatura como gasto novo | 20/12 ordem "Faça tudo" | `insights.js` (`spendTotal`/`spendBarHtml`), `screens.js`, `sheets.js` (`accOpen`), `supabase.js` (operação `PAYMENT` entra `noSpend`), `state.js` (`isSpend` fora da fatura, inclusive rosca) | implementado; janela lembrada (`settings.spendWin`), inicial soma a moeda em vista | unit spend-goals (28 checks) + e2e 67; vizinhos 04/52/60/62/65/66/90 verdes | aparelho pendente | v1.5.23 (10523) |
| 33 | Manifesto automático no CI (patch workflow 1.5.18) | 20/12 ordem "Faça tudo" | `.github/workflows/build-apk.yml` (patch atualizado em `~/workspace/simplecapital-workflow-manifesto.patch`, aplica limpo sobre 8c7886d) | **bloqueado por escopo**: push tentado 20/12 e recusado pelo GitHub — "refusing to allow an OAuth App to create or update workflow `.github/workflows/build-apk.yml` without `workflow` scope" (token só gist/read:org/repo). Manifesto oficial da 1.5.23 gerado do APK validado, anexado à release e conferido ao vivo; automação entra quando o token ganhar escopo workflow ou o commit for empurrado por outra via | conferência ao vivo do manifesto v1.5.23 (sha256/size/cert batendo) | aparelho pendente | v1.5.23 |
