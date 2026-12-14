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
  `SETTLEMENT` por parcela (`parcelas.payment_offer_*`); o sync guarda `oSt/oType/oUntil/oAmt` no cache de
  parcelas e o **restante da condição** (`extraTerm.remaining`, acompanha parciais) para o selo. Receber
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
