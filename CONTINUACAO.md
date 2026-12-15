# SimpleCapital — Arquivo de Continuação para IAs (Handoff)

> **Última atualização:** 2026-12-14  
> **Repositório:** `C:\Users\socra\Documents\Github\simplecapital`  
> **Projeto irmão (referência de marca, logos de bancos e Supabase):** `C:\Users\socra\Documents\Github\CapitalFlow`

---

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

### Etapa 3 — Próximo passo (Escrita Bidirecional da Carteira)
- **Despesa / Receita / Transferência em conta:** chamar RPC `personal_wallet_record_account_operation` com `p_request_id`.
- **Compra no cartão:** chamar RPC `personal_wallet_create_expense` (1x padrão ou seletor de parcelas).
- **Pagar dívida pessoal:** chamar RPC `personal_wallet_pay_payable`.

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

## 7. Ordenar por maior saldo/crédito (2026-12-14, branch `feat/ordenar-saldo-credito-20261214`)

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
- **Teste:** `tests/e2e/58-ordenar-saldo-credito.js` (número 58: main até 56, PR #8 já usa 57; PR #6 usa 54).
  Trava ordem misturada no topo/conferência/arquivados com as figuras visíveis descendendo junto, listas de
  um tipo só, abas larga, disponível × limite, empate por nome, arquivado por último mesmo misturado, tags
  en/pt-BR e apresentação sem tocar armazenamento.
- **Conflitos prováveis:** PR #6 (agrupamento) mexe em `screens.js`/`state.js`/CHANGELOG/CONTINUACAO — conflito
  textual possível em `screens.js` (áreas distintas: empréstimos × contas/cartões) e nos docs; PR #8
  (atualização automática) mexe nos catálogos i18n e gerados — conflito textual nas chaves novas, resolver
  mantendo as duas e regenerando com `tools/gen_i18n.py`.
