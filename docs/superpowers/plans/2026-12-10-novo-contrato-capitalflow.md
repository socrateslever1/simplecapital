# Novo Contrato (Empréstimos CapitalFlow) & Blindagem de Qualidade — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use `superpowers:executing-plans` or `superpowers:subagent-driven-development` to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Blindar o repositório com `CONSTRAINTS.md` e implementar o formulário **Novo Contrato** no SimpleCapital (Devedor + Condições com as 5 modalidades do CapitalFlow), gravando de forma atômica no Supabase via `create_contract_atomic_v2`.

**Architecture:** Reutiliza o cliente REST direto em `app/src/main/assets/js/supabase.js` (zero CDN/bundler, compatível com WebView 87+) e abre um modal dedicado para emissão de contrato quando o usuário estiver conectado ao CapitalFlow (mantendo o fluxo local original se estiver desconectado). Todas as alterações passam por `npm run lint` (ESLint + `dead-code.js` + `tsc` + Prettier) e verificação no Chrome DevTools.

**Tech Stack:** Plain HTML/CSS/JS (ES2022, classic scripts), Supabase PostgREST + RPC (`list_capital_advance_origins_v1`, `create_contract_atomic_v2`, `clientes`), Node/Playwright (`tests/`).

## Global Constraints

- Zero dependências de CDN em runtime (`script-src 'self'`, `img-src 'self'`, `connect-src https://hzchchbxkhryextaymkn.supabase.co`).
- Compatibilidade mínima: Android System WebView 87+ (sem `:has()` ou APIs CSS/JS mais novas; validado por `node tests/lint.js`).
- `npm run lint` (`lint.js`, `dead-code.js`, `tsc -p .`, `prettier --check`) deve passar com 0 erros antes de concluir qualquer tarefa.
- Nunca gravar saldos ou contratos com `UPDATE`/`INSERT` solto: emissão de contrato usa exclusivamente `create_contract_atomic_v2` com `p_request_id` idempotente.
- Coluna 3 do CapitalFlow (Garantias, Fotos, Docs/PDF, Assinaturas, Acordos) permanece fora do SimpleCapital.

## Review Focus

- Cliente novo vs existente: se o usuário digitar um nome que não existe em `clientes`, deve criar o cliente em `clientes` (com `owner_id`, `name`, `phone`, `document`) antes de chamar `create_contract_atomic_v2` — sem duplicar por diferença de maiúsculas/acentos.
- Duplo clique em **Emitir Contrato**: usar `p_request_id` estável (UUID gerado por abertura do modal) e trava `sbBusy` para impedir contrato duplicado.
- Mudança de modalidade (**Mensal / Quinzenal / Semanal / Parcelado / Diário**): recalcular automaticamente a sugestão do **1º vencimento**, quantidade padrão de parcelas e preview (valor da parcela + total a receber).
- Origens de recursos (`list_capital_advance_origins_v1`): suportar tanto `CAPITAL_SOURCE` (`fontes`) quanto `WALLET_ACCOUNT` (`personal_wallet_accounts`), exibindo aviso claro se o saldo ficar negativo (igual ao CapitalFlow).
- Modo offline / desconectado: se não houver sessão Supabase ativa, o botão **Emprestar** continua abrindo o formulário local padrão do SimpleCapital sem quebrar nada.

---

### Task 1: Criar `CONSTRAINTS.md` (contrato de qualidade do projeto)

**Files:**
- Create: `CONSTRAINTS.md`

**Interfaces:**
- Produces: regras verificáveis de qualidade, compatibilidade WebView 87+, contratos Supabase (RPCs obrigatórios) e checklist pré-entrega.

- [ ] **Step 1:** Criar `CONSTRAINTS.md` na raiz com os gates objetivos (`npm run lint`, WebView 87+, regras de RPC atômico do CapitalFlow, verificação visual desktop + mobile).
- [ ] **Step 2:** Conferir que o arquivo está claro, curto e referenciado em `CONTINUACAO.md`.

---

### Task 2: Motor de parcelas, busca de origens e RPC de criação em `supabase.js`

**Files:**
- Modify: `app/src/main/assets/js/supabase.js`

**Interfaces:**
- Consumes: `sbEnsureSession()`, `sbHeaders()`, `sbPullWallet()`, `sbLoadClients()`, `rnd()`, `addDays()`, `today()`
- Produces:
  - `sbRpc(name, params, token)` — wrapper genérico `POST /rest/v1/rpc/<name>`
  - `sbLoadOrigins()` — chama `list_capital_advance_origins_v1` e retorna origens disponíveis (fontes + contas da carteira)
  - `sbEnsureClient({ id, name, phone, document })` — retorna `client_id` existente ou cria novo em `clientes`
  - `sbCalcSchedule({ principal, rate, modality, count, startDate, firstDueDate, skipSundays })` — gera array de parcelas (`numero_parcela`, `due_date`, `amount`, `scheduled_principal`, `scheduled_interest`, `principal_remaining`, `interest_remaining`, `late_fee_accrued`) e `totalToReceive`
  - `sbCreateContract(input)` — envia payload oficial para `create_contract_atomic_v2` com `p_request_id` e chama `sbPullWallet({ silent: true })`

- [ ] **Step 1:** Implementar `sbRpc`, `sbLoadOrigins`, `sbEnsureClient`, `sbCalcSchedule` e `sbCreateContract` em `app/src/main/assets/js/supabase.js` respeitando os nomes exatos de `contracts.service.ts`.
- [ ] **Step 2:** Rodar `npm run lint` e confirmar 0 erros de ESLint/TS/Prettier.

---

### Task 3: Interface do modal **Novo Contrato** (Devedor + Condições)

**Files:**
- Create/Modify: `app/src/main/assets/js/supabase.js` (funções `sbOpenContractSheet()`, `sbContractPreview()`, `sbSubmitContract()`)
- Modify: `app/src/main/assets/js/events.js` (delegar `loan-new` com `v === "lend"` quando conectado, além de eventos `cf-mod`, `cf-client-pick`, `cf-contract-submit` e `input` live preview)
- Modify: `app/src/main/assets/css/app.css` (estilos compactos para os 5 chips de modalidade, lista de sugestões de cliente e card de resumo do contrato)

**Interfaces:**
- Consumes: `showSheet()`, `closeSheet()`, `snack()`, `sbLoadClients()`, `sbLoadOrigins()`, `sbCalcSchedule()`, `sbCreateContract()`
- Produces: modal **Novo Contrato** com:
  1. **Devedor:** busca instantânea em `clientes` (nome/telefone/CPF) + campos rápidos de WhatsApp e CPF/CNPJ quando for cliente novo.
  2. **Condições:** 5 modalidades (**Mensal · Quinzenal · Semanal · Parcelado · Diário**), Principal, Juros (%) mensal, Nº de parcelas, Origem dos recursos, Data do empréstimo, 1º Vencimento (sugerido automaticamente pela modalidade), Multa (2%) e Mora diária (1%).
  3. **Resumo em tempo real:** valor da parcela e total a receber + botão **Emitir Contrato**.

- [ ] **Step 1:** Implementar o modal, preview em tempo real e handlers de clique/input.
- [ ] **Step 2:** Rodar `npm run format && npm run lint` e garantir 0 erros e 0 CSS/JS morto.

---

### Task 4: Verificação ponta a ponta e atualização do `CONTINUACAO.md`

**Files:**
- Modify: `CONTINUACAO.md`

- [ ] **Step 1:** Rodar `npm run lint` (ESLint + `dead-code.js` + `tsc` + Prettier).
- [ ] **Step 2:** Abrir no navegador / Chrome DevTools em desktop e mobile, validar ausência de erros de console, abertura do modal **Novo Contrato**, troca das 5 modalidades, preview de parcelas e encaixe na tela.
- [ ] **Step 3:** Atualizar `CONTINUACAO.md` marcando Etapa 2 como concluída.
