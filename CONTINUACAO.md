# SimpleCapital — Arquivo de Continuação para IAs (Handoff)

> **Última atualização:** 2026-12-09  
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

## 4. Agrupamento de contratos por cliente na aba Capital (2026-12-14, branch `feat/agrupa-contratos-cliente-20261214`)

- **Pedido:** cliente com mais de um contrato vira **uma só conta/cartão do cliente** na lista da aba Capital (antes: um cartão por contrato, cada um com Receber; o antigo toggle "Por cliente" só punha cabeçalho e mantinha os cartões — foi removido, o agrupamento é o comportamento padrão).
- **Cartão agrupado** (espelho do cabeçalho do CapitalFlow, visual do SimpleCapital): nome, selo **EM ATRASO R$ …** (soma do que os contratos vencidos ainda devem), indicador **+N** (demais contratos), **DÍVIDA TOTAL** (soma em aberto de todos os contratos do cliente), pior status e próximo vencimento. Tocar expande **DETALHAMENTO DOS CONTRATOS**: um cartão por contrato com selo de modalidade/taxa e `#id` curto (quando o sync trouxe), quebra **CAP + JUROS**, prazo (**ATRASADO HÁ X DIAS • DD/MM** / **FALTAM X DIAS**), valor e **Receber** (mesmo fluxo `sbOpenReceiveSheet`/`process_payment_atomic_v2`). Cliente com um contrato só continua exatamente como antes.
- **Chave de agrupamento:** `clientId` no loan local, gravado pelo sync a partir de `contratos.client_id` (`supabase.js`) e preservado no `migrate()` (`state.js`). Sem `clientId` (empréstimo local), agrupa por nome normalizado (sem acento/caixa/espaços extras). Homônimos com `clientId` diferente **não** agrupam; empréstimo local não entra no cartão de cliente sincronizado de mesmo nome. Moeda faz parte da chave (somas nunca misturam moedas). Agrupamento é **só apresentação**: contratos seguem separados no Supabase/CapitalFlow.
- **Busca/filtros:** o cartão aparece se **algum** contrato casa (Todos/Em atraso/7 dias/Parciais e busca por nome); o total do cartão soma **todos** os contratos abertos do cliente, não só os que casam. **Contagens** dos chips e dos cartões do topo (Em atraso/Vence 7d/Ativos) contam **cartões de cliente**, como a lista mostra; os **totais em dinheiro** continuam somando contrato a contrato, sem mudança.
- **Divergência de valores conhecida (não corrigida nesta mod):** o valor em aberto exibido é `total_to_receive − Σ paid_total` (principal + juros − pago), **sem multa/mora**. O sync já traz `parcelas.late_fee_accrued` (guardado em `sc_cf_parcelas` como `late`, usado só no Receber: `principal_remaining + interest_remaining + late`), mas o mapeamento para `S.loans` ignora encargos. Somar o `late_fee_accrued` guardado **não** reproduz o CapitalFlow: lá o saldo exibido estima multa % + mora diária ao vivo por modalidade (`calculateTotalDue`/`displayedBalance.ts`), com exceções (parcial mensal registrado usa os saldos guardados; renovação mensal usa o maior entre multa preservada e estimativa). Caminho seguro: RPC/view no CapitalFlow devolvendo o saldo exibido por contrato (fonte única), ou portar o cálculo com testes de paridade — frente de paridade separada.
- **Testes:** `tests/loan-grouping.unit.js` (24 checks: agrupamento, total/pior status, homônimos, nome normalizado, moeda, busca/filtros), ligado no gate via script `unit` do `tests/package.json` (rodado pelo `npm test`, junto do `capital-plans.unit.js`), e `tests/e2e/54-agrupa-contratos.js` (17 checks no app). Evidência após correção de revisão: `npm run lint` verde (lint + dead-code + tsc + prettier) e `npm --prefix tests test -- 54` verde (unit 24 + 4 checks, e2e 54 17 checks). Suíte e2e completa: 27/53 na branch, com as 26 falhas idênticas às do baseline da `main` (nenhuma falha nova).
