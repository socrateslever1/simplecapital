# SimpleCapital — Arquivo de Continuação para IAs (Handoff)

> **Última atualização:** 2026-12-14  
> **Repositório:** `C:\Users\socra\Documents\Github\simplecapital`  
> **Projeto irmão (referência de marca, logos de bancos e Supabase):** `C:\Users\socra\Documents\Github\CapitalFlow`

---

## Continuidade — 19/12/2026 (retomada: publicar a 1.5.18)

- Causas dos workflows: 50417369935 (commit 1.5.17) falhou nos testes 56 (timeout esperando `#f-amt`, campo de baixa local removido) e 64 (rótulo visível citando CapitalFlow em supabase.js) — ambos já corrigidos no commit 1.5.18 (44e465f). 50424366390 (44e465f) travou na suíte 22-layout (última concluída: 21-region) e queimou o limite de 6h do job; nenhuma suíte tinha timeout. Correção: `tests/e2e/run.js` mata suíte travada em 12 min (grupo de processos, Chromium junto), repete uma vez e só então reprova; job `check` com `timeout-minutes: 75`.
- Manifesto de atualização: `builds/SimpleCapital-main.json` estava parado na 1.5.8-dev.96 (15/12) porque o workflow nunca gerava manifestos — o app caía no fallback `.txt`/digest. Agora o CI gera e valida o manifesto completo dos dois canais a partir do APK já verificado (pacote, versionCode crescente, tamanho, SHA-256 do APK e do certificado, commit, canal, data, changelog): oficial como asset `SimpleCapital-v<versão>.json` da release, teste como `SimpleCapital-main.json` ao lado do APK na branch builds, com identidade do APK de teste (`.dev` + certificado fixo `TEST_CERT_SHA256`) conferida antes de publicar.
- Meta de cartão ausente ≠ R$ 0,00: `cardAvailableOf` retorna `null` (desconhecido) sem meta sincronizada; strip da Home, folha de conferência, arquivados e aba Crédito mostram "—", ordenam após valores conhecidos e os totais de crédito/limite somam só conhecidos (sem nenhum conhecido, total é "—"). Snapshot EN regenerado (53 ocorrências de `$0.00` viraram `—`).
- Lacunas históricas confrontadas (matriz linhas 22–27): criação avançada de acordos, quitação em lote atômica e renovação por juros seguem fora; homologação em aparelho (instalar por cima preservando dados/sessão, sino→download→Instalar) continua pendente e não se confunde com compilação verde.

## Continuidade — 18/12/2026 (1.5.18)

- Recebimento: journal durável antes da primeira escrita, recuperação explícita por chave + prova nas tabelas autorizadas (payment_transactions, acordo_pagamentos, installment_payment_offer_history), sem repetir baixa confirmada; rejeição definitiva na primeira tentativa libera a edição.
- Data de recebimento recalcula dívida e altera sugestão se o valor ainda era o padrão. Perdão de multa/mora, personalizado de encargos, quitação com desconto e vencimento opcional são enviados à prévia V4.
- Negociação de condição de quitação com valor combinado, desconto em reais ou percentual e dispensa de encargos: RPC checked compara subtotal e valor esperado atomicamente; cancelamento pela RPC específica. Ofertas cujo desconto incide além das dispensas nos encargos exigem quitação integral.
- Duas regressões do CI 1.5.17: o teste 56 esperava um campo de baixa local deliberadamente removido; agora percorre o recebimento oficial e verifica a guarda. O teste 64 reprovava um rótulo de conexão, corrigido. Workflow não inicia build/release antes de lint e todos os testes aprovados.
- Não foi usada a RPC legada create_acordo_inadimplencia_atomic: não consolida rubricas de capital/juros/encargos nem desativa parcelas originais, arredonda todas as parcelas igualmente e não cobre a renegociação moderna. Ainda faltam criação avançada de acordos, quitação em lote atômica e condição de renovação por juros. Homologação em aparelho e cenário financeiro de teste permanece necessária. Nenhuma alteração de dados reais foi executada.

## Continuidade — 18/12/2026 (1.5.17)

- Cronograma e seletor de recebimento usam cartões distintos, com situação, valor a receber e sem scroll interno concorrente. Pagas ficam ao final; valores devem refletir o mesmo cap exibido ao receber.
- Baixa comum sincronizada migrou do caminho antigo para as RPCs V4 com prévia e confirmação. A escolha de negócio nos recebimentos recorrentes replica `services/payments/receiptDecision.ts` do CapitalFlow. Acordos/ofertas continuam nas RPCs específicas.
- A criação/edição de condições e acordos, descontos avulsos e quitação em lote não foram portadas nesta entrega. Homologação financeira real no aparelho continua necessária; nenhum recebimento real foi executado para os testes.
- Versão anterior 1.5.16 já contém a correção da flag Conta/Cartão na tela inicial, validada pelo teste 65.

## 1. Contexto e Arquitetura

O **SimpleCapital** é um fork/evolução do app open-source **SimpleCapital** (shell Android nativo com `WebView` + interface 100% em HTML, CSS e JavaScript puro em `app/src/main/assets`, sem bundler nem framework).

- **Princípio de produto:** SimpleCapital = interface rápida (1–3 toques) usando o **contrato de dados oficial do CapitalFlow** (mesmas tabelas e RPCs atômicos). Recursos complexos (jurídico, assinaturas, acordos, cobrança WhatsApp, portal do cliente, cofre de cartões, equipes) ficam exclusivamente no CapitalFlow.
- **Comandos principais:**
  - Web dev server: `npm run dev` (`tools/dev-server.js` → `http://localhost:8000`)
  - Lint / dead-code / tipos / formatação: `npm run lint` e `npm run format`
  - Testes E2E (Playwright): `npm test`
  - APK Android debug: `.\gradlew.bat assembleDebug`
  - Regenerar catálogos i18n web: `python tools/gen_i18n.py`

---

## 2. O que já foi implementado

### 2.1. Rebrand e Identidade Visual SimpleCapital
- Renomeação para **SimpleCapital** em `index.html`, `js/screens.js`, `l10n/web/*.json`, `js/i18n/*.js` e `app/src/main/res/values*/strings.xml`.
- Ícone vetorial **SC** inspirado no CapitalFlow (`#082F6B` → `#061E49` + turquesa `#18EDAF` → `#03D8BF`) em `favicon.svg`, `docs/logo.svg`, drawables Android (`ic_logo.xml`, `ic_launcher_fg.xml`, `ic_launcher_mono.xml`, `splash_icon.xml`) e `@color/brand`.
- Tela inicial atualizada com logo **SC**, texto *"Organize seu capital"* e atalho direto **Conectar ao CapitalFlow**.

### 2.2. Logos dos 24 Bancos Brasileiros (importados do CapitalFlow)
- **24 SVGs recortados** em `app/src/main/assets/img/banks/`:
  `amazonia`, `bb`, `bmg`, `bradesco`, `btg`, `bv`, `c6`, `caixa`, `infinitepay`, `inter`, `itau`, `jota`, `mercadopago`, `neon`, `nubank`, `original`, `pagbank`, `pan`, `picpay`, `recargapay`, `santander`, `sicoob`, `sicredi`, `stone`.
- Registrados em `js/emblems.js` (`BANK_LOGOS`, `bankLogo()`, `findBankBrand()`) com chave `bank:<id>`, aceitos por `migrate()` em `js/state.js` e exibidos:
  1. **Automaticamente** nas contas e cartões sincronizados do CapitalFlow.
  2. **No topo do seletor "Escolha um ícone"** (`iconPicker`) com busca por nome/apelido do banco.

### 2.3. Integração Supabase — Etapa 1 concluída (Leitura Fiel)
- **Arquivo:** `app/src/main/assets/js/supabase.js` (REST direto em `https://hzchchbxkhryextaymkn.supabase.co`, sem CDN).
- **CSP e permissões:** `connect-src https://hzchchbxkhryextaymkn.supabase.co` em `index.html` e `INTERNET` em `AndroidManifest.xml`.
- **Mapeamento implementado (pull idempotente com prefixo `cf-`):**

| Tabela Supabase (CapitalFlow) | Destino no SimpleCapital | Regra aplicada |
| --- | --- | --- |
| `personal_wallet_accounts` | `S.accounts` (`cf-acc-<id>`) | Saldo alinhado a `balance`, logo automático via `findBankBrand()`, moeda `BRL`. |
| `personal_wallet_cards` + `personal_wallet_expense_installments` | `S.accounts` (`cf-card-<id>`, `type: "card"`) | Saldo calculado pela soma das parcelas `PENDING` (`amount - paid_amount`), com fallback para `current_bill`/`used_limit`; logo automático. |
| `personal_wallet_account_operations` | `S.txns` (`cf-op-<id>`) | Até 500 operações não anuladas (`transfer`, `income`, `expense`). |
| `personal_wallet_expenses` | `S.txns` (`cf-exp-<id>`) | Até 500 compras de cartão não canceladas (`expense`). |
| `clientes` | `localStorage["sc_cf_clients"]` (`sbLoadClients()`) | Base de clientes (`id, name, phone, document, cpf, cnpj, email`) pronta para o seletor de empréstimo. |
| `contratos` + `parcelas` | `S.loans` (`cf-loan-<id>`, `kind: "lend"`) + `S.txns` | Contratos ativos não arquivados com `principal`, `onTop` (juros), `paid_total` e próximo vencimento. |
| `personal_wallet_payables` | `S.loans` (`cf-pay-<id>`, `kind: "borrow"`) + `S.txns` | Contas a pagar pessoais em aberto (`PENDING`/`PARTIAL`/`OVERDUE`). |

### 2.4. Conexões com IA nas Configurações (2026-12-14)
- **Arquivo:** `app/src/main/assets/js/ai-connections.js` (carregado depois de `supabase.js`; seção em
  Configurações logo após o card CapitalFlow, via `aiSettingsHtml()` em `screens.js` e ações `ai-*` em
  `events.js`). Não toca `supabase.js`: usa a sessão e os helpers (`sbLoadSession`, `sbEnsureSession`,
  `sbRest`, `sbRpc`, `SB_URL`) que já existem.
- **Mesmo contrato do CapitalFlow** (`services/chatIntegration.service.ts` +
  `features/wallet/pages/WalletIntegrationsPage.tsx` + `features/wallet/domain/assistantConnectionPrompt.ts`,
  lidos na `main` do CapitalFlow em 14/12/2026): tabelas `integration_tokens`,
  `integration_pending_actions` (limite 20) e `integration_audit` (limite 15); RPCs
  `create_integration_token(p_name, p_scopes)` → `{id, secret, prefix}`,
  `revoke_integration_token(p_id)` e `integration_decide(p_pending, p_approve)`.
- **Escopos idênticos aos do CapitalFlow** — `read`, `write`, `money_direct`, `money`, `report_admin`,
  nessa ordem no formulário, com o mesmo padrão inicial (`read + write + money_direct + report_admin`,
  `read` sempre ligado e ligar um escopo de dinheiro liga `write`) e o teto de 10 conexões ativas.
  **Atenção:** esse padrão inclui `money_direct` (dinheiro sem aprovação no app), igual ao CapitalFlow
  hoje; se o padrão mudar lá (revert cirúrgico pendente), mudar `AI_DEFAULT_SCOPES` aqui junto.
- **Segredo nunca persistido:** existe só no DOM da folha "Prompt de conexão" (textarea oculta que os
  botões Copiar prompt / Copiar endereço do conector leem; se a cópia automática falhar, ela aparece
  selecionada). Fechar a folha por qualquer caminho apaga. Prompt e link são os do CapitalFlow palavra
  por palavra: `SB_URL + /functions/v1/capitalflow-mcp/<secret>` e `.../openapi.json` na ajuda.
- **Aprovações pendentes incluídas** (aprovar/recusar com `integration_decide`, resumo e validade na
  tela, uma escrita por vez e lista relida do servidor depois). Sem polling de 15s como no CapitalFlow:
  a seção recarrega ao voltar às Configurações se a última leitura tiver mais de 15s, no botão
  Atualizar e depois de cada ação — para não reconstruir a tela sob o dedo. Erro de leitura fica na
  própria seção (com Tentar novamente; num refresh que falha, a última lista continua na tela) e sem
  sessão a seção só explica que precisa conectar, sem quebrar o modo local.
- **i18n:** textos novos em `ai.*` nos 9 catálogos `l10n/web/*.json` (+ `python3 tools/gen_i18n.py`);
  o prompt de conexão continua o texto em português do CapitalFlow em qualquer idioma. Rótulos das
  ferramentas nas aprovações/auditoria mostram o nome cru da ferramenta (ex.: `pagar_conta`) ao lado do
  resumo do servidor, sem o mapa de rótulos amigáveis do CapitalFlow.
- **Teste:** `tests/e2e/54-ai-connections.js` (Supabase mockado na rede: sem sessão, lista, aprovar,
  criar/copiar prompt sem persistir o segredo, revogar com confirmação, erro + retry).

---

## 3. Próximas Etapas (Contrato Oficial de Escrita)

### Etapa 2 — Concluída (Base de Clientes + Novo Contrato oficial + `CONSTRAINTS.md`)
- **`CONSTRAINTS.md`** criado na raiz com os gates obrigatórios (`npm run lint`, WebView 87+, RPCs atômicos e checagem visual).
- **Modal `Novo Contrato · CapitalFlow`** (`js/supabase.js`, `js/events.js`, `css/app.css`):
  - Acionado pelo botão **Emprestar** (`data-act="loan-new" data-v="lend"`) quando há sessão Supabase ativa (se desconectado, mantém o fluxo local original).
  - **Devedor:** busca instantânea na base `clientes` (`sc_cf_clients`) + cadastro rápido automático em `clientes` se for cliente novo (WhatsApp + CPF/CNPJ).
  - **Condições:** 5 modalidades oficiais (**Mensal** `MONTHLY`, **Quinzenal** `BIWEEKLY`, **Semanal** `WEEKLY`, **Parcelado** `INSTALLMENT_FIXED`, **Diário** `DAILY_FIXED_TERM`), Principal, Juros %, Nº parcelas, Origem dos recursos (`list_capital_advance_origins_v1`), Data do empréstimo, 1º Vencimento sugerido automaticamente, Multa (2%) e Mora diária (1%), com preview ao vivo.
  - **Emissão:** chama **`create_contract_atomic_v2`** com `p_request_id` idempotente e ressincroniza automaticamente.
- **UI atualizada:** navegação **Início · Empréstimos · Carteira**, submenu financeiro de Cartões (**Faturas · Crédito · Comprometido**), Configurações ajustadas no desktop (`<= 640px`), bloco **Sobre** dedicado e modal de doação **Me paga um café** via **InfinitePay** (R$ 5, R$ 10, R$ 20 e personalizado, com `webhook_url` apontando para `infinitepay-webhook` do CapitalFlow).
- **Receber parcela direto na lista de empréstimos (Concluído):** botão rápido **Receber** em cada linha de empréstimo em aberto (`app/src/main/assets/js/loans.js` + `sbOpenReceiveSheet()` em `supabase.js`), pré-preenchendo a parcela em aberto (`parcelas` em `sc_cf_parcelas`), conta de destino (`personal_wallet_set_receipt_destination`) e baixa atômica via **`process_payment_atomic_v2`** com `p_idempotency_key`.
- **Notificação de doação no usuário master (Concluído no código):** `C:\Users\socra\Documents\Github\CapitalFlow\supabase\functions\infinitepay-webhook\index.ts` trata `order_nsu` com prefixo `sc-doacao-`, valida o pagamento na InfinitePay e dispara notificação no sininho (`notificacoes`, `item_type: "doacao"`) e fila do WhatsApp (`whatsapp_queue`) para o perfil master. *(Requer `supabase functions deploy infinitepay-webhook` no repo CapitalFlow para publicar em produção.)*

### Etapa 3 — Escrita Bidirecional da Carteira
- **Despesa / Receita / Transferência em conta:** chamar RPC `personal_wallet_record_account_operation` com `p_request_id`.
- **Compra no cartão:** chamar RPC `personal_wallet_create_expense` (1x padrão ou seletor de parcelas).
- ~~**Pagar dívida pessoal:** chamar RPC `personal_wallet_pay_payable`.~~ **Concluído** (ver seção 7),
  junto com pagar fatura de cartão (`personal_wallet_pay_invoice_partial`).

### O que FICA DE FORA (exclusivo do CapitalFlow)
- `documentos_juridicos`, `assinaturas_documento`, `acordos_inadimplencia`, `campaigns`, `portal_sessions`, `cardVault`, `equipes`, `team_members`.

### Decisões mantidas intencionalmente
- `applicationId 'app.simplecapital.expenses'` (Gradle) e `LS = "simplecapital:v1"` (`localStorage`) preservados até a fase de publicação do APK próprio.


---

## 4. Prazo extra (14/12/2026, pedido do Sócrates)

Situação nova do contrato: cliente pediu mais tempo (ex.: prazo até janeiro para quitar). **Fonte única é o
Supabase do CapitalFlow** ("para não ficar solto"): colunas em `contratos` (`prazo_extra_ate`,
`prazo_extra_congelar`, `prazo_extra_valor_congelado`, `prazo_extra_nota`, `prazo_extra_criado_em`,
`prazo_extra_criado_por`, `prazo_extra_atualizado_em`) + RPCs atômicas com histórico/auditoria no banco.
CapitalFlow e SimpleCapital leem/escrevem no mesmo lugar; no SimpleCapital `l.extraTerm` é só **cache do
sync** (sobrescrito a cada ressync, preservado no `migrate()` só para `cf-loan-*`), nunca estado local
paralelo. Empréstimo puramente local fica **fora de escopo** (sem fingir que é o mesmo dado).

- **Regra:** por padrão **não congela nada** — juros, multa e mora continuam correndo; só para de
  alertar/cobrar até a data. Toggle **"Congelar tudo"** (desligado por padrão): snapshot do total devido na
  concessão; quitar enquanto vigente honra o valor congelado; expirando sem quitar, encargos voltam a
  contar normalmente (texto na UI). Nenhum cálculo local de saldo/juros muda.
- **Sync (`sbFetchContratos`):** `select=*` atual + probe `select=id,prazo_extra_*` com merge por id.
  **Fallback pré-migration:** coluna inexistente (42703/PGRST204) → sync segue como antes, sem prazo extra.
- **Status/exibição:** vigente (`prazo_extra_ate >= hoje`) → selo "Prazo extra até DD/MM" (+ "congelado R$ X"),
  `loanInfo().st` nunca `overdue`, fora dos buckets atraso/7-dias e dos lembretes de vencimento
  (`bridge.js`). Expirou → status derivado normal automaticamente.
- **Ação:** ficha do empréstimo CF → "Dar/Alterar prazo extra" (data, toggle, observação) chama
  `set_contract_extra_term_v1 {p_loan_id, p_until, p_freeze, p_note, p_request_id}`; cancelar chama
  `cancel_contract_extra_term_v1 {p_loan_id, p_reason, p_request_id}`; `p_request_id` idempotente (retry sem
  mudar reusa; mudou após tentativa, gera novo). Após sucesso, ressincroniza. RPC ausente (PGRST202) →
  erro claro "ainda não está disponível… Nada foi salvo".
- **Migration:** a migration aditiva (lado CapitalFlow) já foi **aplicada em produção pela coordenação**
  (14/12/2026), sem esperar o merge; o fallback pré-migration fica só como defesa. **Merge desta PR segue
  decisão do Sócrates.**
- **Recebimento congelado (revisão independente, P1-2):** o congelamento vive como condição
  `SETTLEMENT` por parcela (`parcelas.payment_offer_*`); o sync guarda `paymentOffer*` no cache de
  metadados (`sc_cf_meta_v3`, `sbNormParcela`) e o **restante da condição** (`extraTerm.remaining`, acompanha parciais) para o selo. Receber
  parcela com condição vigente sugere/limita ao restante e roteia integral →
  `process_installment_payment_offer`, parcial → `process_installment_payment_offer_partial` (renovação →
  `process_interest_renewal_payment_offer`), espelhando `payments.service.ts` do CapitalFlow (destino antes,
  mesma chave; `p_profile_id` do dono, `p_operator_id` = profile id de quem opera — histórico da condição
  tem FK para `perfis`, auth uid quebra quando `perfis.id ≠ auth.uid` —, `p_source_id` da fonte do
  contrato, Caixa Livre resolvido em `fontes`). Limiar de parcial igual ao CapitalFlow: até R$ 0,05 abaixo
  do restante é integral (a RPC parcial rejeita `>= restante − 0,05`); abaixo disso, parcial. Nunca
  `process_payment_atomic_v2` com alocação do cliente sob condição vigente — o
  `late_fee_accrued` segue crescendo no banco e furaria o congelado. Congelado vigente sem condição ativa
  no cache bloqueia com erro claro. Expirada a condição, volta o fluxo normal. Após sucesso, ressincroniza
  (USED/restante/prazo limpo vêm do banco).
- **Data de vigência:** America/Manaus (`todayManaus()`, Intl), igual às RPCs — não a data local do aparelho.
- **Testes:** `tests/e2e/53-prazo-extra.js` (vigente/expirado/congelado, fallback, RPC ausente/sucesso/cancelar,
  recebimento congelado integral/parcial/acima/bloqueado/expirado, data Manaus, restante no selo).

---

## 5. Paridade CapitalFlow × SimpleCapital (2026-12-14, branch `fix/paridade-capitalflow-20261214`)

Ordem do Sócrates: "tudo casar perfeitamente, um seja a cópia do outro mas
dentro de outro layout". CapitalFlow é a fonte da verdade (motor conferido
em `origin/main` 03a7aead). Motor portado em `js/cf-engine.js` (puro,
testável em Node); sync guarda metadados estruturados em
`sc_cf_contratos`/`sc_cf_parcelas`/`sc_cf_acordos` (slim, reescritos a cada
pull; Supabase segue fonte única, loans locais intactos).

### Matriz divergência → conserto

| Divergência | Conserto |
| --- | --- |
| Saldo = `total_to_receive − Σ paid_total`, sem encargos (faltavam R$ 135,20 no exemplo real) | `left` = Σ dívida exibida do motor; exemplo trava em teste: 1.019,20 / 676,00 / **2.475,20** |
| Sync descartava cliente_id, modalidade, taxas, status, acordos, ofertas | Metadados completos cacheados (incl. `policies_snapshot` slim, capital-only, interest-free, `acordo_ativo_id`, source/owner) + busca de `acordos_inadimplencia`/`acordo_parcelas`; `cliente_id` gravado p/ a frente de agrupamento |
| Status só open/overdue do aparelho, sem dias/crítico/renegociado; nextDue incluía CANCELADO | Classificação CF (ARQUIVADO→QUITADO→CRITICO≥30d→ATRASADO→RENEGOCIADO→EM_DIA), dias de atraso e selos na linha, nextDue = menor vencimento não pago |
| Encargos = `late_fee_accrued` gravado (defasado) | Recálculo por modalidade (multa recorrente/30d + mora sobre principal+juros; DAILY_30_CAPITAL só principal; DAILY_FREE sem multa/mora; INSTALLMENT_FIXED/DAILY_FIXED_TERM juros gravados; MONTHLY/WEEKLY/BIWEEKLY juros contratados quando zerados), exceções MONTHLY (parcial registrado = saldos gravados; renovação = max(gravado, recalculado)); nunca soma gravado + recalculado |
| Totais/filtros somavam `left` sem encargos | Em aberto = Σleft ativos; Em atraso = Σleft ATRASADO+CRITICO (CF não tem esse cartão — derivação documentada em `cfTotals`); Vence 7d por nextDue em [hoje Manaus, +7]; busca/contagens sobre os mesmos valores |
| Receber: 1ª parcela por número, valor gravado, teto igual, rateio encargos→juros→capital, fallback `\|\| amt` | Parcelas por vencimento (grade do acordo quando ativo); sugerido/teto = oferta ativa ou dívida do motor; decomposição Capital/Juros/Encargos; rateio **juros→encargos→capital**; sem fallback quebrado; erro visível se o pull pós-baixa falhar |
| Oferta/acordo nem buscados | Oferta ativa (ACTIVE, validade ≥ hoje Manaus, > 0,05) limita o Receber sem reduzir a dívida total e tira a parcela do atraso; baixa de oferta pelas RPCs oficiais (parcial só SETTLEMENT); acordo via `process_agreement_payment_routed` com destino obrigatório |
| Hoje do aparelho; data inválida virava hoje; `rnd` 3 casas | Hoje financeiro America/Manaus; data inválida = vazia (fallback explícito só em data de lançamento); round2 por componente; limiar 0,05 |

### Pendências (documentadas, não escondidas)

- **Baixa comum segue `process_payment_atomic_v2`.** A RPC atual do CF é
  `process_financial_operation_v4` + `preview_financial_operation_v4`, mas
  trocar com segurança exige o fluxo preview→expected-preview, resolução do
  caixa livre e a escolha de negócio do recebimento recorrente
  (`receiptDecision.ts`: capitalizar/renovar/manutenção). Sem isso, valores
  exibidos já casam; o rateio enviado é o do motor.
- **Deltas de reconciliação via ledger** (`getLoanPrincipal/InterestReconciliationDelta`,
  fonte `transacoes`) não portados — saldo é Σ parcelas do motor.
- **Selo "EM ATRASO R$ 910" do grupo no CF é inconsistência dele** (primeiro
  contrato, saldos gravados sem recálculo) — não reproduzido de propósito.
- Agrupamento por cliente é frente paralela (PR própria); esta frente só
  grava `cliente_id`. Prazo extra (seção 4) mergeou junto: `cfBucket` honra
  `extraActive` e o Receber mantém o guard do congelamento.
- Sem teste contra o Supabase real nesta frente: RPCs de acordo/oferta
  espelham as chamadas do CF, mas a primeira baixa real deve ser conferida
  no aparelho (valor, destino e pull pós-baixa).

### Rodada de revisão independente (2026-12-14, mesma branch/PR #5)

Motor aprovado sem P1; corrigidos os achados do Receber/cache:

- **P2.3 oferta × data:** `cfOfferAllowsDate` + bloqueio no
  `sbSubmitReceive` antes de gravar destino/chamar RPC quando
  `paymentDate > payment_offer_valid_until` (CapitalFlow
  `services/payments.service.ts`: `offerValidUntil >= paymentDateStr`).
  Mensagem clara com a validade; teste unitário + e2e 55.
- **P3.4 arquivado:** `cfContractSummary` zera total/capital/juros/encargos/
  dueAmt de arquivado (e quitado já zerava). Teste travando.
- **P3.5 cache atômico:** metadados gravados numa chave única
  `sc_cf_meta_v3` (`cfStoreMeta`); falha de quota mantém o snapshot anterior
  inteiro e o aviso visível do pull; chaves legadas viram só fallback de
  leitura e são removidas após a gravação. Teste com storage falso/quota.
- **P3.6 taxas first-positive:** `sbNormContract` usa `cfFirstPositive`
  igual ao adapter do CF (`dbAdapters.ts`): `interest_rate=0` +
  `juros_mensal_percent=30` → 30 (idem multa/mora). Teste.
- **P3.9 fonte única de totais:** `cfBucket`/`cfTotals` no motor; filtros,
  ordenação e cartões Em atraso/Vence 7d da tela derivam deles (saldo
  `left`, nunca o `total` bruto do `loanInfo`). Sem mudança de números.
- **P3.7 `legalInterestAmount`:** campo morto na prática (ver
  `CONSTRAINTS.md`) — tipo + soma em `calculateTotalDue`, mas o adapter do
  CF nunca mapeia de `acordo_parcelas` e não há coluna nas migrations.
  Nada a cachear/somar até existir coluna real.

Evidência das RPCs (somente leitura, nenhum dado alterado):

- **P2.1 `process_agreement_payment_routed`:** o conector Supabase
  (`custom.supabase`) só enxerga o projeto CICOM; a consulta read-only a
  `pg_proc` no projeto do CapitalFlow retornou **403** (sem privilégio) —
  assinatura em produção NÃO verificada por esse caminho. No repo do CF, a
  migration `20261212003000_agreement_explicit_receipt_destination.sql`
  (linha 722) define exatamente os parâmetros que o SC envia
  (`p_idempotency_key, p_agreement_id, p_installment_id, p_amount,
  p_destination_account_id, p_destination_source_id, p_forgive_late_fee,
  p_payment_date`), idênticos à chamada do próprio CF
  (`features/agreements/services/agreementService.ts:104`). Falta: acesso
  read-only ao projeto CF (token Management API da conta dona ou SQL no
  painel) ou a primeira baixa de acordo conferida no aparelho.
- **P2.2 `process_payment_atomic_v2`:** definição **ausente** do repo do CF
  (nenhuma migration; só a assinatura gerada em `supabase_types.ts:5563`,
  que casa com os parâmetros enviados). Não dá para provar pelo repo que
  ela aloca `p_late_fee_amount`/juros recalculados acima do
  `late_fee_accrued` gravado (ex.: gravado 0, motor R$ 109,20).
  **Homologação pendente explícita:** 1 recebimento cheio + 1 parcial em
  contrato atrasado real, decisão/aparelho do Sócrates, conferindo saldo,
  destino e pull pós-baixa. Idem para a primeira baixa de acordo/oferta.
---

## 6. Anti-fechar acidental (2026-12-14, branch `feat/anti-fechar-acidental-20261214`)

- **Mecanismo compartilhado em `js/layers.js`:** `showSheet` tira uma foto do estado ao abrir
  (`sheetSnapshot`: valores dos campos — inclusive os checkboxes de escopo da conexão IA, sem id, pela
  chave `data-ai-scope` —, datas, chips/abas/switches marcados, `F`, `CF_DRAFT`, `CF_RECV`);
  "sujo" é diferir dessa foto, então padrões/automáticos (data de hoje, juros 20%, vencimento sugerido,
  parcela pré-preenchida) não sujam sozinhos. Só os gestos do usuário chamam
  `requestCloseSheet()`/`requestCloseSheet2()` (backdrop e ✕ em `events.js`, voltar/Esc em `goBack`,
  `bridge.js`); `closeSheet()`/`closeSheet2()` seguem forçando — salvar e desfazer fecham sem perguntar.
  Trocar de sheet/tela a partir de sheet sujo também pergunta, via `guardNavigate()` em `events.js`:
  Histórico e Editar conta a partir do saldo real digitado, Dar prazo extra a partir do pagamento digitado
  no empréstimo; pelo mesmo padrão, arquivar/desarquivar a conta, perdoar/reabrir/excluir o empréstimo ou
  um lançamento dele e mudar o vencimento na ficha (redesenha e perderia o pagamento). Excluir o que está
  sendo editado e cancelar o prazo extra seguem diretos (são a ação pedida); Add categoria/conta e editar
  lançamento do empréstimo (sheet2) preservam o digitado e não perguntam. Escolher "hoje" explicitamente
  no seletor de data não suja (mesmo marcador `now` do padrão). Diálogo via `askDialog` ("Descartar alterações?" / Continuar editando / Descartar, chaves
  `common.discardQ|discardBody|keepEditing|discard` nos 9 catálogos; regenerar com `tools/gen_i18n.py`).
- **Cobertos:** despesa/receita, transferência, conta/cartão criar/editar, saldo real da conta, ativo,
  categoria, empréstimo local criar, receber no sheet do empréstimo, editar lançamento do empréstimo
  (sheet2), contrato CapitalFlow criar, recebimento CapitalFlow, planejamento, prazo extra, criar conexão com IA. A base sobrevive ao
  Add categoria/conta a partir do lançamento (`txDraft.base` em `sheets.js`).
- **Fora (de propósito):** listas/visões, filtros do Histórico (fechar descarta por desenho), seletores do
  sheet2 (moeda/ícone aplicam na hora), login, doação/apoio, ajuste de saldo (ver/excluir). Não há botão
  Cancelar nem gesto de arrastar para fechar nos sheets. Fechar a aba/app (beforeunload) não pergunta.
- **Testes:** `tests/e2e/56-discard-guard.js` (sujo pergunta em backdrop/✕/voltar, limpo fecha direto,
  continuar preserva, descartar fecha, salvar não pergunta, pt-BR; escopo IA sozinho suja e voltar ao
  padrão limpa; navegação suja pergunta e Descartar navega; vencimento sobre pagamento digitado; "hoje"
  explícito limpo). Suítes que fechavam formulário sujo adaptadas para descartar explicitamente
  (01, 06, 07, 10, 12, 13, 14): a 01 roda até o fim com os mesmos 11 FAIL de baseline da main
  (65 checks = 64 + 1 novo); 06/07/10 morrem cedo no mesmo ponto/checks da main (baseline), antes dos
  trechos adaptados. Lint verde.
- **Conflitos:** esta frente não toca `supabase.js`/`screens.js`/`loans.js` (arquivos quentes das frentes
  paralelas). Durante a tarefa, #5 (paridade), #2 (prazo extra), #3 (apoio) e #4 (Conexões IA) mergearam na
  main; a branch foi rebaseada sobre a main nova — conflitos só em `CHANGELOG.md`/`CONTINUACAO.md` e nos
  i18n gerados (resolvidos regenerando com `tools/gen_i18n.py`). Resta a #6 (agrupamento por cliente):
  conflito provável só textual em CHANGELOG/CONTINUACAO/catálogos, se ela também mexer neles; ordem entre
  esta e a #6 é indiferente.

### Suíte verde + versão oficial (2026-12-14)
- Baseline vermelha fechada na branch `fix/suite-verde-oficial-20261214`: bugs reais corrigidos no app
  (anel Home, 48px, drag/dropboxes, LS bloqueado, sticky/scroll interno >=840px, calc landscape,
  pill 320px, diálogo calendário, i18n PT hardcoded) e testes atualizados p/ o redesign sem enfraquecer.
- Objetivo: Lint/e2e verde na main dispara o job Signed release e publica a v1.5.6 oficial assinada.
  APK oficial tem assinatura diferente do debug de teste: trocar exige desinstalar a versão de teste
  (exportar backup antes se houver dado local que não esteja no Supabase).
---

## 7. Agrupamento de contratos por cliente na aba Capital (2026-12-14, branch `feat/agrupa-contratos-cliente-20261214`)

- **Pedido:** cliente com mais de um contrato vira **uma só conta/cartão do cliente** na lista da aba Capital (antes: um cartão por contrato, cada um com Receber; o antigo toggle "Por cliente" só punha cabeçalho e mantinha os cartões — foi removido, o agrupamento é o comportamento padrão).
- **Cartão agrupado** (espelho do cabeçalho do CapitalFlow, visual do SimpleCapital): nome, selo **EM ATRASO R$ …** (soma do que os contratos vencidos ainda devem), indicador **+N** (demais contratos), **DÍVIDA TOTAL** (soma em aberto de todos os contratos do cliente), pior status e próximo vencimento. Tocar expande **DETALHAMENTO DOS CONTRATOS**: um cartão por contrato com selo de modalidade/taxa e `#id` curto (quando o sync trouxe), quebra **CAP + JUROS**, prazo (**ATRASADO HÁ X DIAS • DD/MM** / **FALTAM X DIAS**), valor e **Receber** (mesmo fluxo `sbOpenReceiveSheet`/`process_payment_atomic_v2`). Cliente com um contrato só continua exatamente como antes.
- **Chave de agrupamento:** `clientId` no loan local, gravado pelo sync a partir de `contratos.client_id` (`supabase.js`) e preservado no `migrate()` (`state.js`). Sem `clientId` (empréstimo local), agrupa por nome normalizado (sem acento/caixa/espaços extras). Homônimos com `clientId` diferente **não** agrupam; empréstimo local não entra no cartão de cliente sincronizado de mesmo nome. Moeda faz parte da chave (somas nunca misturam moedas). Agrupamento é **só apresentação**: contratos seguem separados no Supabase/CapitalFlow.
- **Busca/filtros:** o cartão aparece se **algum** contrato casa (Todos/Em atraso/7 dias/Parciais e busca por nome); o total do cartão soma **todos** os contratos abertos do cliente, não só os que casam. **Contagens** dos chips e dos cartões do topo (Em atraso/Vence 7d/Ativos) contam **cartões de cliente**, como a lista mostra; os **totais em dinheiro** continuam somando contrato a contrato, sem mudança.
- **Divergência de valores conhecida (não corrigida nesta mod):** o valor em aberto exibido é `total_to_receive − Σ paid_total` (principal + juros − pago), **sem multa/mora**. O sync já traz `parcelas.late_fee_accrued` (guardado em `sc_cf_parcelas` como `late`, usado só no Receber: `principal_remaining + interest_remaining + late`), mas o mapeamento para `S.loans` ignora encargos. Somar o `late_fee_accrued` guardado **não** reproduz o CapitalFlow: lá o saldo exibido estima multa % + mora diária ao vivo por modalidade (`calculateTotalDue`/`displayedBalance.ts`), com exceções (parcial mensal registrado usa os saldos guardados; renovação mensal usa o maior entre multa preservada e estimativa). Caminho seguro: RPC/view no CapitalFlow devolvendo o saldo exibido por contrato (fonte única), ou portar o cálculo com testes de paridade — frente de paridade separada.
- **Testes:** `tests/loan-grouping.unit.js` (28 checks: agrupamento, total/pior status, homônimos, nome normalizado, moeda, busca/filtros), ligado no gate via script `unit` do `tests/package.json` (rodado pelo `npm test`, junto do `capital-plans.unit.js`), e `tests/e2e/57-agrupa-contratos.js` (17 checks no app). Evidência da consolidação (§13): lint e suíte completa verdes sobre a `main` atual.
---

## 8. Atualização automática (2026-12-14, branch `feat/atualizacao-automatica-20261214`)

Ordem do Sócrates: "implementa atualização automática no SC". Antes, `UpdateJob` só rodava na build
oficial (release) e a build de teste — a que ele usa — só via "Versão de teste: instale a versão oficial
assinada para receber atualizações"; como a release oficial ainda não existe, ninguém recebia atualização.

- **Canais (nunca cruzam — pacote e assinatura diferentes):** build de teste (`.dev`, chave debug fixa)
  segue o **canal de teste** = build mais nova da `main` publicada na branch `builds`
  (`SimpleCapital-main.apk`); release assinada segue o **canal oficial** = última release estável.
  Quando a oficial existir, ela se atualiza sozinha por esse canal; migrar do teste para a oficial segue
  manual (backup → desinstalar teste → instalar oficial → restaurar), porque são apps diferentes.
- **Metadados do canal de teste:** o passo de publicação do CI (`build-apk.yml`, branch `builds`) deve
  publicar `SimpleCapital-main.json` ao lado do APK — **mudança pronta mas fora desta PR**: o token da
  sessão não tem escopo `workflow` e o push foi recusado; falta o Sócrates aprovar/aplicar esse trecho
  (patch entregue à coordenação). Até lá vale o fallback `.apk.txt` abaixo, que já atualiza de verdade.
  Com o JSON: `versionName`, `versionCode` (número do run, igual ao
  APK), `size`, `sha256`, `certSha256` (certificado de assinatura) e `commit`. Com isso o app recusa
  downgrade e assinatura divergente **antes** de baixar. Publicações antigas (só `.apk.txt`) têm fallback:
  compara o commit com `BuildConfig.GIT_SHA` (novo, via `GITHUB_SHA` no Gradle), baixa e verifica
  pacote/assinatura/versionCode no arquivo; build que não é mais nova é lembrada pelo commit
  (`rejectedCommit`) para não baixar de novo a cada checagem.
- **Fluxo (`UpdateJob.java` + regras puras em `UpdateLogic.java`):** checagem ao abrir (no máximo 1×/hora)
  e JobScheduler periódico de **12h** (rede qualquer, bateria não-baixa, persistido; substitui o job de
  15 min anterior) → versão nova: notificação + sino → download automático com **progresso** (painel e
  notificação) → verificação tamanho/SHA-256/pacote/assinatura/versionCode → notificação "pronta" →
  toque abre o painel → **Instalar** abre o instalador do Android (confirmação final é sempre do usuário;
  sem permissão de instalar, vai para a tela do Android e o painel orienta a voltar e tocar de novo).
  Notas da versão oficial vêm do corpo da release, limpas (sem links/host) por `UpdateLogic.cleanNotes`.
- **Tela:** mesmo cartão no sino e em **Configurações → Atualizações** (versão instalada, canal, última
  procura, "Procurar atualização", progresso, notas, estágios: atual/procurando/disponível/baixando/
  pronta/permissão/assinatura divergente/indisponível/erro). Textos em `update.*` nos 9 catálogos i18n;
  notificações nativas em `strings.xml` dos 9 idiomas. Nenhuma menção visível ao host de download.
- **Testes:** `UpdateLogicTest` (canal, comparação de versão nova/igual/downgrade, assinatura divergente
  bloqueia, certificado, progresso, notas) e `tests/e2e/58-auto-update.js` (ponte mockada: todos os
  estágios, progresso, permissão, assinatura sem botão de instalar, pt-BR).
- **Pendências:** merge do Sócrates; a primeira build de teste com o atualizador precisa vir da `main`
  pós-merge (é o CI dela que publica o `.json`; antes disso o fallback `.txt` cobre); validar no aparelho
  (baixar/instalar por cima mantendo dados, permissão de instalar); release oficial v1.5.6 segue
  dependendo da suíte Lint/e2e verde na main.

---

## 9. Pagar fatura e dívida (payable) do CapitalFlow (2026-12-14, branch `feat/pagar-fatura-payable-cf-20261214`)

Fecha a pendência "pagar dívida pessoal" da Etapa 3 e o pagamento de fatura, que
faltava: o SC sincronizava cartões/payables mas não pagava nenhum dos dois (o
pagamento local na ficha do payable era sobrescrito no sync).

- **RPCs confirmadas no repo do CapitalFlow** (`origin/main`): serviço
  `services/personalWallet.service.ts` (`payInvoicePartial`/`payPayable`) +
  migrations `20261120001000_wallet_invoice_credits_and_statement_installments.sql`
  (`personal_wallet_pay_invoice_partial(p_card_id, p_due_month, p_account_id,
  p_amount, p_request_id) -> numeric`, idempotente por `p_request_id`, teto =
  saldo do ciclo, conta opcional no banco mas **obrigatória aqui**) e
  `20261208180000_wallet_payable_payment_date.sql`
  (`personal_wallet_pay_payable(p_payable_id, p_amount, p_account_id,
  p_proof_path, p_request_id, p_payment_date? DEFAULT NULL) ->
  {outstanding_balance, idempotent}`; data só retroativa, hoje omitida igual ao
  `resolveRetroactivePaymentDate` do CF, futura recusada).
- **Fatura é por ciclo:** a RPC paga um `p_due_month`, então o sync guarda em
  `sc_cf_cards_meta[id].invoice` todos os ciclos com saldo
  `{dueMonth, amount, dueDate, overdue, cycles[]}` + `linkedAccount`/`status`,
  pelo porte de `getEffectiveInvoiceCycles`/`getCardCreditPosition`/
  `resolveCardCycleDates` (`sbCardInvoiceCycles`/`sbPickPayableInvoice`/
  `sbInvoiceCycleDates` em `supabase.js`: crédito abate, override fechado manda,
  abertura soma compra nova não absorvida). O pull só traz parcelas `PENDING`,
  mas traz as despesas não canceladas: override fechado **quitado** continua
  registrado pela despesa e suprime as compras absorvidas daquele mês (sem
  fatura fantasma). Regras de ciclo portadas: `closing_day` ausente (regra
  incompleta nunca vence, igual ao CF), `due_business_days` (dia útil bancário
  nacional, com feriados móveis), fechamento N dias antes e
  `cycle_settings.due_day` vigente — `cycle_settings` e as datas reais por
  fatura não são colunas do cartão: o pull lê
  `personal_wallet_card_cycle_settings` + `personal_wallet_card_invoice_facts`
  (como o `withCardCycleData` do CF); se essa leitura falhar, o sync segue mas
  pagar fatura desabilita. Padrão de pagamento: **a vencida mais antiga
  primeiro**, com seletor de ciclo no formulário; sem vencida, o ativo do CF
  (primeira com saldo não vencida, senão a primeira com saldo). Sem ciclo
  conhecido (ex.: só `current_bill` sem parcelas) **não chuta mês**: botão
  desabilitado com motivo; cartão `BLOCKED` também desabilita com motivo.
- **Sem campo de data na fatura:** a RPC não aceita data de pagamento (o banco
  registra hoje em America/Manaus); o formulário mostra mês/vencimento e avisa
  isso, em vez de um campo editável ignorado. Payable tem data (retroativa).
- **UI:** ficha do cartão CF ganha bloco "Pagar fatura" (`sheets.js` +
  `sbPayInvoiceBlockHtml`); payable ganha botão **Pagar** na linha de A pagar e
  na ficha (`loans.js`), onde o formulário local foi **removido** para `cf-pay-*`
  e `payLoan()` redireciona para o oficial — sem duplicar. Sheet compartilhado
  (`CF_PAY` em `supabase.js`): valor sugerido = fatura/saldo, teto, conta origem
  `cf-acc-*` em chips (vinculada do cartão/origem do payable como padrão),
  confirmação com valor/conta/alvo, erro da RPC inline sem fechar, sucesso fecha
  (só o próprio sheet), faz pull e avisa o resultado real (payable mostra o
  `outstanding_balance` da RPC). Valor/data apagados invalidam, sem cair para o
  anterior. Pull pós-pagamento falhando deixa aviso persistente e não reoferece
  a mesma fatura/dívida até um pull dar certo.
- **Idempotência/duplo toque:** `p_request_id` por operação; a tentativa (alvo +
  assinatura + chave) é persistida em `sc_cf_pay_attempts` **antes** do envio e
  só sai quando um pull confirma — fechar durante o envio é bloqueado, e
  fechar/reabrir depois de erro ambíguo reabre com os mesmos dados/chave
  (mudou valor/conta/data/ciclo, chave nova). Botão/campos desabilitados +
  guarda `sending` durante o envio.
- **i18n/anti-fechar:** textos `capitalflow.pay*` nos 9 catálogos
  (`tools/gen_i18n.py`); formulário entra no guard de descarte (`#pg-amt` em
  `layers.js`, snapshot com estado `CF_PAY`).
- **Teste:** `tests/e2e/59-pagar-capitalflow.js` (Supabase mockado stateful:
  ciclo no sync, parcial/total, erro + retry mesma chave, duplo toque, teto,
  desabilitado com motivo, payable linha/ficha sem local, retroativo/futuro,
  payloads exatos, ciclos override/crédito/abertura, override quitado sem
  fantasma, closing ausente/dia útil/`cycle_settings`, vencida anterior
  pagável com seletor, fechar durante envio, reabrir após erro reusando a
  chave, pull falhando sem reoferecer, `BLOCKED`, valor/data apagados). Sem
  teste contra o Supabase real: conferir a primeira fatura/payable pagos no
  aparelho.
- **Fora:** registro manual de fatura sem débito, pagamento de payable com
  cartão/dividido/comprovante, destino do restante da fatura (rolar/parcelar),
  editar/excluir lançamentos `cf-*` na ficha (segue local e sobrescrito no
  sync, como antes).
- **Conflitos prováveis:** toca `supabase.js` (sync/meta + sheet), `loans.js`
  (linha/ficha), `sheets.js` (ficha do cartão), `events.js`, `layers.js`,
  catálogos i18n, CHANGELOG/CONTINUACAO/CONSTRAINTS. Com a #6 (agrupamento,
  `loans.js`/`screens.js`) e a frente de ordenação saldo/crédito (`screens.js`/
  meta de cartões) o conflito tende a ser textual nesses arquivos; com a #8
  (atualização automática) não há arquivo comum esperado além de docs/i18n.
  Não toca `screens.js`.

---

## 10. Ordenar por maior saldo/crédito (2026-12-14, branch `feat/ordenar-saldo-credito-20261214`)

Pedido do Sócrates (14/12 19:05, print da seção Cartões do CapitalFlow): "Primeiro as contas que tem mais
dinheiro e os cartoes que tem mais credito. No simplecapital, na parte de cima ficam as contam, entao Primeiro
as q tem mais, se houver nessa lista de certao, coloca uma tag que diferencia". Complemento dele no mesmo dia
(20:14, vídeo da tela inicial): a fileira de cima mistura contas e cartões e deve ser ordenada pelo **maior
valor primeiro, misturada** (saldo da conta / crédito disponível do cartão, pelo número exibido), com o cartão
com tag visível "Cartão" — a primeira versão da PR (contas primeiro, depois cartões) foi reprovada na revisão
independente por isso e corrigida nesta branch.

- **Critério (número exibido, igual à PR #184 do CapitalFlow):** conta pelo saldo exibido
  (`balances()[id]`), cartão pelo crédito **disponível** (meta sincronizada `available` de
  `sbLoadCardMeta()`, o mesmo número de "Crédito disponível"/"Disp." em `cardsBlock` — nunca o limite total
  quando diferem; cartão local sem meta mostra 0 e ordena como 0). Helpers em `js/screens.js`:
  `sortAccountsByBalance`, `sortCardsByAvailable`, `mixedValueOf`, `sortMixedAccounts`, `kindTag`. Só
  apresentação: ordena cópias, `S.accounts`/saldos/cálculos intactos. Empate estável por nome.
- **Onde vale:** onde contas e cartões se misturam — topo da Home no celular (strip), cartão de conferência
  de saldo (`checkCard`) e arquivados — um comparador único (`sortMixedAccounts`) mistura os dois tipos pelo
  maior valor (`mixedValueOf`: saldo × disponível), arquivado rebaixado como primeira chave global (por
  último mesmo misturado, por maior que seja o valor), e o chip/linha do cartão nesses lugares exibe o
  crédito disponível pelo qual ordena (não o saldo/fatura), para a ordem bater com o número visível; conta
  segue exibindo o saldo. Nas listas de um tipo só: abas Contas/Cartões da Home larga e listas completas de
  A pagar (contas por saldo; cartões nas três sub-abas Faturas/Crédito/Comprometido sempre pelo disponível,
  não pela figura da sub-aba).
- **Fora de escopo (seletores, sem mudança):** `accChips` (escolha de lançamento nos formulários),
  `capitalPlanOptions` (select do planejamento), destino de recebimento (`sbReceiveDestinationChips`),
  filtros do histórico e a notificação de conferência (`checkText` em `bridge.js`) — são escolha/alerta,
  não lista de resumo/completa.
- **Tag Conta × Cartão:** a lista de cartões só tem cartões de verdade (`type === "card"`), então nela não há
  tag; a tag (pill `.st.kindtag`, chaves `account.tagAccount`/`account.tagCard` nos 9 catálogos +
  `tools/gen_i18n.py`) aparece onde contas e cartões se misturam: strip do topo e arquivados com as duas
  (Conta/Cartão); na conferência de saldo só o cartão leva tag "Cartão" — nome + tag Conta + saldo + Fix não
  cabe mais na linha da conferência (suíte 28), e é a tag do cartão que diferencia a figura de crédito
  disponível. Na strip a tag é 0.65rem (≥10px a 1×; 0.62rem reprovava na suíte 22).
- **Ordem manual superseded:** arrastar conta/cartão/chip não reordena mais a exibição e não grava mais ordem
  invisível (`rowDrop` em `js/gestures.js`: drop entre linhas só volta para a ordem pelo valor, sem tocar
  `S.accounts` nem `settings.chipOrder`; drop na caixa de seção segue arquivando/desarquivando; um
  `chipOrder` salvo de antes é mantido por compatibilidade mas ignorado). Teste 39 adaptado a esse
  comportamento sem apagar checks de gesto (lift/tick/swipe seguem travados, e agora trava também que o drag
  não grava ordem; empréstimos e outros ativos continuam reordenáveis por drag). Se o Sócrates quiser que o
  drag manual vença a ordenação, é decisão dele numa frente seguinte.
- **Teste:** `tests/e2e/60-ordenar-saldo-credito.js` (número 58: main até 56, PR #8 já usa 57; PR #6 usa 54).
  Trava ordem misturada no topo/conferência/arquivados com as figuras visíveis descendendo junto, listas de
  um tipo só, abas larga, disponível × limite, empate por nome, arquivado por último mesmo misturado, tags
  en/pt-BR e apresentação sem tocar armazenamento.
- **Conflitos prováveis:** PR #6 (agrupamento) mexe em `screens.js`/`state.js`/CHANGELOG/CONTINUACAO — conflito
  textual possível em `screens.js` (áreas distintas: empréstimos × contas/cartões) e nos docs; PR #8
  (atualização automática) mexe nos catálogos i18n e gerados — conflito textual nas chaves novas, resolver
  mantendo as duas e regenerando com `tools/gen_i18n.py`.

---

## 11. Cobrança rápida: WhatsApp + portal + comprovante (14/12/2026, branch `feat/cobranca-rapida-whatsapp-20261214`)

Pedido do Sócrates; escopo seguro sem movimentar dinheiro e sem Edge Function nova. Arquivo novo
`js/cf-collect.js` (carregado depois de `supabase.js`); ganchos mínimos em `loans.js` (card na
ficha, logo após o card de prazo extra), `events.js` (ações `cf-collect-*`/`cf-receipt-*`) e
`supabase.js` (cache + comprovante pós-recebimento). Não toca as frentes de agrupamento (#6),
atualização automática (#8) nem ordenação saldo/crédito; conflito provável com elas é só textual
em CHANGELOG/CONTINUACAO/catálogos i18n (regenerar com `tools/gen_i18n.py`), e com quem mexer na
ficha em `loans.js`/`events.js`/`sbSubmitReceive`.

- **Dados (evidência):** `clientes select=*` já gravava a linha inteira em `sc_cf_clients`
  (telefone incluso) e `contratos select=*` já trazia `portal_token`/`portal_shortcode`/
  `debtor_phone` — só o cache slim descartava. Aditivo: `sbNormContract` guarda
  `portalToken`/`portalShortcode`/`debtorPhone` em `sc_cf_meta_v3` (sai no logout com o meta).
  Nenhuma busca nova, nenhuma escrita. Telefone: `clientes.phone` e, reserva,
  `contratos.debtor_phone`; normalização nacional 10–11 dígitos → prefixo 55 (como o hub do
  CapitalFlow), internacional não-BR ou inválido → ação desabilitada com motivo, nunca inventa.
- **Link do portal:** formato conferido no CapitalFlow (`utils/portalLink.ts` +
  `utils/publicAppUrl.ts`): `https://capflow.pages.dev/?portal=<token>&portal_code=<shortcode>`
  (domínio = `DEFAULT_PUBLIC_APP_ORIGIN`; se a build de lá usar `VITE_PUBLIC_APP_ORIGIN` outro,
  acompanhar aqui). Sem token/shortcode: desabilitado com motivo — gerar token é escrita no
  contrato (o CapitalFlow gera ao copiar; contrato novo criado aqui já nasce com token/shortcode
  e o pull seguinte cacheia). Token no localStorage é credencial do portal: mesmo nível dos dados
  de cliente já cacheados, limpo no logout.
- **Mensagem WhatsApp pt-BR fixa** (padrão das telas CF do SC e do hub de mensagens do
  CapitalFlow; rótulos da tela são i18n `capitalflow.collect*` nos 9 catálogos): saudação pela
  hora de Manaus, primeiro nome, valor devido hoje do motor (`dueAmt`, com saldo total `left`
  quando maior), vencimento/dias de atraso, bloco do portal. **Prazo extra vigente suprime a
  cobrança de atraso** (escolha documentada): botão continua, mensagem neutra citando o prazo
  combinado e o saldo (congelado: restante da condição), ficha avisa. wa.me é navegação externa
  (`window.open`, padrão do apoio InfinitePay; Android manda https fora do host p/ `ACTION_VIEW`
  no `MainActivity`), CSP inalterada.
- **Comprovante simples em texto** (sem PDF): cliente, contrato (8 primeiros do id), valor, data,
  saldo restante e portal. Pós-recebimento: abre após a RPC+pull com o saldo do motor (quitar
  some com o empréstimo no pull, por isso o snapshot é capturado antes; pull falhou → saldo
  estimado avisado na folha, sem esconder o aviso antigo). Da ficha: último recebimento do cache
  (parcela com `lastPaymentDate` mais recente, valor pago acumulado dela); sem dado, desabilitado.
  Copiar/compartilhar (Web Share com fallback p/ copiar) e enviar no WhatsApp.
- **Fora desta rodada (próximos passos):** PIX QR/copia-e-cola e checkout InfinitePay de parcela
  (exigem Edge Function/RPC de cobrança do CapitalFlow), régua automática (fila
  `whatsapp_queue`/campanhas ficam lá), criar acordo/oferta, gerar token do portal aqui.
- **Revisão independente (P2/P3, corrigidos):** telefone do comprovante guardado no snapshot
  (`CF_RECEIPT.phone`) — pós-quitação o empréstimo some no pull e re-derivar nascia morto;
  `clientes.phone` inválido não bloqueia a reserva válida de `debtor_phone` (valida cada fonte);
  congelado cita `remaining`, sem ele o valor da concessão só rotulado como concessão (parcial
  abate) e sem nenhum dos dois nenhum valor — nunca `left` com encargos furando o congelamento;
  `dueAmt` somado = "parcelas vencidas desde…" (singular só com 1 vencida); comprovante da ficha
  rotulado/aviso de acumulado da parcela e, com acordo ativo, desabilitado com motivo (cronograma
  do acordo não tem data de pagamento no cache; não misturar com o original); saudação trata
  `24h` como `0h`; logout (`sbClearLocalData`) descarta o comprovante em memória.
- **Teste:** `tests/e2e/61-cobranca-rapida.js` (53 checks: mensagem com valor do motor
  1.695,20/2.475,20, plural/singular das vencidas, prazo extra neutro e congelado com/sem
  `remaining`, fallback `debtor_phone`, acordo ativo, sem telefone/portal/recebimento desabilita
  com motivo, link copiado, comprovante da ficha acumulado e pós-recebimento com pull mockado,
  pull falhando com saldo estimado, quitação que some no pull com WhatsApp do snapshot, limpeza
  no logout, cache do pull).

## 12. Tela inicial fixa + confirmador suspenso (2026-12-14, branch `feat/tela-inicial-fixa-confirmador-suspenso-20261214`)

Pedido do Sócrates com vídeo da inicial: "Deixe fixa essa tela, o confirmador de valores deixe suspenso
acima com um scroll interno." Só apresentação/comportamento de tela; nenhum valor, saldo ou regra muda,
e nenhum texto novo (sem i18n).

- **O que era o "confirmador de valores" no código:** as folhas `.sheet` (`showSheet` em `layers.js`) de
  lançamento (`txSheet`, `entry-sheet`), transferência (`transfer-sheet`), empréstimo local e — pelo
  mesmo padrão — recebimento CapitalFlow (`sbOpenReceiveSheet`, `cf-recv-submit`) e demais folhas de
  valores. Elas já eram overlay fixo com scroll no painel `.p`; faltava não arrastar a página atrás e
  o confirmar não sumir atrás do teclado/scroll.
- **Inicial fixa (celular em pé, <600px, com contas ativas):** `body.homefix` (toggle em `drawScreen`,
  `screens.js`): body `100dvh` sem rolagem, `main` em coluna exatamente entre topo e navegação, rosca
  com margens auto absorvendo a sobra. Quem cede altura é a rosca: `fitHomeRing` mede o excesso e
  redesenha menor (piso 160px na homefix, subindo com o nº de categorias para os tiles não se
  encostarem; 240px nos demais modos — rosca cheia encolhida perde o % e o ícone cede, como o nome já
  sumia), com muitas categorias quem compacta é o resto (`body.homecompact`), e em último caso o card
  de conferir saldo cede com as linhas rolando dentro dele (`.ckrows`, teto `min(220px,30dvh)`;
  confirmar sempre visível; tela curta com texto grande espreme o card sem saudação/pergunta). Só a fileira de chips (`.strip`) rola na horizontal. Tela curta (<=680px de altura):
  respiros e Dívida/Emprestar compactam. Sem contas (boas-vindas), todas arquivadas, deitado e tablet
  (dois painéis) seguem como antes; fora da inicial nada fica fixo.
- **Confirmador suspenso:** `.sheet` com `touch-action:none` (arrastar o fundo não rola a página atrás),
  `.p` com `touch-action:pan-y` + `overscroll-behavior:contain` e `max-height:94dvh` (scroll interno
  próprio); botão de confirmar das folhas de valores (`tx-save`, `tr-save`, `cf-recv-submit`,
  `loan-save`, `loan-pay`, `loandraw-save`, `acc-save`, `asset-save`, `cat-save`, `capital-save`,
  `fix-save`) com `position:sticky;bottom` dentro do painel — visível sem rolar até o fim e acima do
  teclado (janela encolhe: `adjustResize` no Android + `interactive-widget=resizes-content` no
  viewport). Fechar não redesenha a inicial: volta exatamente como estava (período, total, scroll
  lateral dos chips). Anti-fechar acidental intacto (nenhum caminho de fechar mudou).
- **Snapshot EN (90) regenerado:** só o estado `home-check` muda — com o card de conferir saldo a
  rosca encolhe para a tela fixa caber e os nomes das categorias somem (como já sumiam quando não
  cabiam inteiros); o % e o aria-label com % continuam.
- **Teste 22 atualizado:** o verificador de sobreposição/toque ganhou a exceção do confirmar suspenso
  (igual à do rodapé grudado dos Filtros `.hfs-foot` e à da calculadora: o conteúdo rola atrás dele e é
  alcançado rolando a folha). Nenhum outro teste foi enfraquecido; a 04 tem um flake pré-existente no
  toque do chip Today (reproduz na main sem esta frente).
- **Teste:** `tests/e2e/62-tela-fixa-confirmador.js` — inicial sem scroll de página e tudo visível em
  393x852/360x640/320x568/412x915 e com card de saldo, chips rolando na horizontal, folha suspensa com
  scroll interno sem mover a inicial, confirmar visível com "teclado" (janela encolhida), sujo pergunta
  e Continuar preserva, Descartar volta à inicial idêntica, transferência/empréstimo idem, aba Capital
  não fixa.
- **Conflitos prováveis:** #6 agrupamento e frente de ordenação saldo/crédito mexem em `screens.js`
  (esta frente: `drawScreen`/`fitHomeRing`/`checkCard` `.ckrows`) e `css/app.css`; #8 atualização
  automática não toca nesses arquivos (conflito só se mexer em CHANGELOG/CONTINUACAO). Merge segue a
  fila do Sócrates; validar no aparelho (teclado real) após merge.

---

## 13. Consolidação num único commit (14/12/2026, ordem do Sócrates)

As PRs #6 (agrupamento por cliente), #8 (atualização automática), #10 (pagar
fatura/payable pelas RPCs oficiais), #11 (ordenação maior saldo/crédito +
tag Conta/Cartão), #12 (cobrança WhatsApp/portal/comprovante) e #13 (tela
inicial fixa + confirmador suspenso) foram fundidas num **único commit**
sobre a `main` `e57959a` (suíte verde, oficial v1.5.6 já publicada),
com bump para **1.5.7/10507** no mesmo commit: ao mergear, o Signed
release publica a v1.5.7 e a atualização chega pela notificação no app
(pedido do Sócrates 14/12 22:52 — nada de link de APK avulso), preservando o que já estava na main: paridade CapitalFlow,
prazo extra, anti-fechar acidental, apoio InfinitePay embutido e Conexões
com IA. Método daqui em diante (Sócrates, 14/12 21:09): **um só PR por
sistema**, terminar uma coisa e começar outra em sequência, sem frentes
paralelas.

- **Suítes e2e renumeradas** (colisões 54/57/58/59): 57-agrupa-contratos,
  58-auto-update, 59-pagar-capitalflow, 60-ordenar-saldo-credito,
  61-cobranca-rapida, 62-tela-fixa-confirmador. Referências atualizadas.
- **Filtro do agrupamento** (Em atraso/7 dias) usa `cfBucket`
  (`cf-engine.js`, fonte única dos totais): classificação CapitalFlow e
  prazo extra vigente contam, não só o próximo vencimento — a #6 era
  anterior à paridade/prazo extra. Contagens dos chips/cartões do topo
  contam cartões de cliente; dinheiro segue `cfTotals` contrato a
  contrato. Rótulos dos chips são os i18n (a #6 tinha pt fixo); textos
  `assets.client`/`assets.byClient` removidos dos 9 catálogos (toggle
  "Por cliente" não existe mais).
- **Snapshot EN (90) regenerado**: sai o toggle "By client" (#6) e, na tela
  de conferir saldo a 360×800, os nomes das categorias da rosca somem
  porque a rosca cede altura na Home fixa (#13) — `aria-label` permanece.
- **Datas das suítes 53/55** relativas ao hoje de America/Manaus (correção
  que entrou pela branch da #8): era a causa do Lint/e2e vermelho das PRs
  #10/#12 na janela 00h–04h UTC, não regressão delas.
- **Limitação conhecida (não forçada):** o trecho que publica
  `SimpleCapital-main.json` mexe em `.github/workflows/build-apk.yml` e o
  token não tem escopo `workflow`. O fallback do app cobre (commit +
  verificação no arquivo baixado); aplicar o trecho do CI quando houver
  token com escopo — ver §8.
- **Heads conferidos por último (14/12 22:22, "consolide, pq vamos acabar
  deixando de fora"):** a primeira montagem absorveu versões anteriores de
  três frentes; foram portadas as correções finais das PRs — #10
  `31fa2af` (ciclo igual ao CF, vencida pagável primeiro, tentativa
  persistida), #12 `37be590` (snapshot do comprovante, fallback de
  telefone, congelado honesto) e #13 `63f188f` final (rosca sem tiles se
  encostarem, `homecompact`, card espremido, confirmar volta ao lugar com
  a calculadora aberta, exceção do confirmar suspenso na suíte 22).
  #6 `483c9f4`, #8 `f4a0d9a` e #11 `e725dc3` já estavam inteiros
  (e2e idênticas salvo renumeração/adaptação). Continua **um commit só**.
- **Pendente:** revisão independente desta consolidação, merge (um commit
  na main), fechar as PRs absorvidas (#6/#8/#10/#11/#12/#13; #1 fora) e
  validação no aparelho (primeira fatura/payable pagos, atualização
  automática por cima, teclado sobre o confirmar, Home fixa em tela
  curta).

---

## 14. Consolidação definitiva: assinatura, canais e pendências (14/12/2026 23:12, ordem do Sócrates)

Um commit sobre a consolidação da §13 (PR #14), sem reescrever histórico:

- **Auditoria de assinatura (`apksigner verify --verbose --print-certs`, 14/12):**
  - Oficial v1.5.6: `app.simplecapital.expenses`, versionCode 10506, v2, 1 assinante
    `CN=SimpleCapital` RSA 4096, certificado SHA-256
    `0f52f4e351edadd0182017f2e51525056df22ccc7ccea85632c67bf7e1d5844b`
    (= variável `RELEASE_CERT_SHA256`), APK SHA-256
    `e6039307b5174d719155cfd6bff3e7f8ce9d06fa35ccc6ab3a30f5cd1262678e`.
  - Teste atual (`builds/SimpleCapital-main.apk` e o da branch de consolidação):
    `app.simplecapital.expenses.dev`, versionCode = número do run do CI, v2, 1 assinante
    `CN=SimpleCapital Dev` RSA 2048, certificado SHA-256
    `cfda878dd28a3fc991ed53172351c43837f4f9675f1e2ef612878b583e910eec`
    (= variável `TEST_CERT_SHA256`, registrada em 14/12).
  - **Causa raiz da incompatibilidade antiga:** antes de 14/12 cada build de teste saía com uma
    chave debug descartável diferente (ex.: pré-release v1.5.5 certificado `b6a35b0f…`, build
    `3b811bd` certificado `fb4c2bab…`, mesmo pacote `.dev`): o Android recusa instalar por cima
    (`INSTALL_FAILED_UPDATE_INCOMPATIBLE`). Quem tem uma dessas builds antigas instalada não
    atualiza por cima de nenhuma build nova — a migração é manual e única (backup no app →
    desinstalar a antiga → instalar a atual → restaurar); nunca é o caminho padrão nem automático.
    Desde a chave fixa de teste (secret `DEBUG_KEYSTORE_BASE64`, 14/12) toda build de teste
    atualiza a anterior por cima, preservando dados.
  - **Recuperação de chaves:** as chaves privadas vivem só nos secrets do repositório
    (`RELEASE_KEYSTORE_BASE64`/`RELEASE_KEYSTORE_PASSWORD` desde 11/12 e
    `DEBUG_KEYSTORE_BASE64` desde 14/12 — esta última é a única cópia conhecida). Os
    certificados públicos verificáveis são as variáveis `RELEASE_CERT_SHA256` e
    `TEST_CERT_SHA256` acima; o CI bloqueia publicar APK cujo certificado, pacote ou
    versionCode divirja (sem fallback debug silencioso: sem o secret, nada é publicado no
    canal de teste; sem a chave de release, o job oficial falha). Perder um secret sem backup
    significa não poder mais atualizar as instalações daquele canal por cima — guardar cópia
    fora do GitHub é decisão do Sócrates, não trocar a chave.
- **Canais nunca cruzam:** teste (`.dev`, chave de teste) segue `builds/SimpleCapital-main.apk`
  + `SimpleCapital-main.json`; oficial segue a última release estável +
  `SimpleCapital-v<versão>.json`. Manifesto completo nos dois canais (versionName, versionCode,
  applicationId, url, size, sha256 do APK, certSha256, commit, channel, publishedAt,
  changelog), gerado pelo CI do APK exato publicado e validado inteiro pelo app antes de baixar
  (`UpdateLogic.manifestValid`); manifesto divergente bloqueia, não adivinha. Release antiga sem
  manifesto cai no digest do asset + verificação do arquivo baixado. Download com retentativas
  (3, removendo o parcial), verificação tamanho/SHA-256/pacote/assinatura/versionCode maior,
  sino + notificação de pronta, Instalar → confirmação do Android, dados preservados.
  **Sem botão manual "Procurar atualização"** na UI (detecção automática ao abrir e a cada 12h;
  a recuperação técnica é reabrir o app (checa 1×/hora) ou o job de 12h).
- **PR #1 absorvida no que era legítimo:** cronograma vigente na ficha do contrato
  (`cfScheduleRows` no motor de paridade + `sbScheduleHtml`): acordo ativo substitui as
  parcelas originais (39 parcelas do exemplo, total/recebido/restante/vencido/encerradas),
  tocar numa parcela aberta abre o Receber com ela pré-selecionada (acordo segue pela RPC
  `process_agreement_payment_routed`), parcela quitada/legada/renegociada/arquivada nunca é
  coletável. O restante da #1 já estava na main pela paridade (§5) ou regrediria o motor
  (override de `loanInfo`), por isso não foi portado. Teste `tests/cf-schedule.unit.js` no gate.
- **CI (`build-apk.yml`):** identidade do APK de teste verificada antes de publicar (pacote
  `.dev`, versionCode do run, certificado = `TEST_CERT_SHA256`) e manifesto publicado ao lado;
  oficial verifica pacote `app.simplecapital.expenses`, certificado, não-debuggable,
  versionCode estritamente maior que a última release estável e manifesto consistente como
  asset da release. F-Droid reprodutível e lint/e2e/unitários seguem como estavam.
- **Unificação financeira (23:22):** distinta do agrupamento visual — botão "Unificar
  contratos" no cartão agrupado (≥2 contratos abertos do mesmo cliente, sem acordo ativo,
  conectado), folha com contrato principal, modo (somar mantendo juros × congelar saldo),
  primeiro vencimento e prévia pelo motor de paridade; escrita só pelas RPCs oficiais já em
  produção no CapitalFlow (`unify_contracts_keep_interest`, idempotente por `p_request_id`, e
  `normal_unify_contracts`), sem migration nova. Originais viram RENEGOCIADO com nota de
  auditoria e transação UNIFICATION — histórico preservado, nada apagado. Teste e2e 63.
- **Tag Conta/Cartão em todas as listas mistas:** strip da Home, conferência de saldo (conta
  e cartão), arquivados e chips seletores mistos. **Voltar:** fecha pop/calculadora/janela
  suspensa primeiro (perguntando se sujo), depois busca/seleção/tela, e só na raiz pergunta
  "Fechar o SimpleCapital?" (`Android.exitApp`).
- **Matriz de rastreabilidade:** `docs/matriz-rastreabilidade-20261214.md` (todos os pedidos,
  situação com evidência; atualizar SHA/situação na publicação).

- **Fato novo 15/12 01:03 — "o SC ainda não tem o fluxo de atualização interna" (P0):**
  diagnóstico com evidência: (1) a build de teste que ele usa, anterior à 1.5.7, tinha o
  atualizador **desligado** (`BuildConfig.DEBUG` retornava em schedule/checkSoon/install,
  estágio "debug") — nenhum fluxo existia no aparelho; (2) as builds da #8 já tinham o fluxo,
  mas o gate `code < 0` bloqueava o fallback `.txt` (-2) e o `SimpleCapital-main.json` não era
  publicado (workflow sem escopo) — nunca oferecia; corrigido na main (`offersUpdate`, squash
  `5c7baa3`); (3) a oficial v1.5.7 saiu sem manifesto asset (mesmo bloqueio de workflow) e usa
  o fallback por digest. Correções: manifesto do canal de teste **publicado** na branch builds
  (`SimpleCapital-main.json`, dev.90, commit 5c7baa3, certificado/sha conferidos por apksigner)
  e guarda de manifesto obsoleto no app (commit do manifesto × commit do `.txt`; divergiu, cai
  no fallback verificado). Migração assistida única para quem está numa build antiga: instalar
  por cima uma vez a build atual do seu canal (teste dev.90 ou oficial 1.5.7, dados preservados
  por serem mesmo pacote/assinatura); daí em diante o fluxo é automático. Prova completa
  (detecção→sino→download→validação→pronta→Instalar→dados) é o critério de pronto — não
  declarar pronto só pela absorção da #8.
