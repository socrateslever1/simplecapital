# SimpleCapital — Quality & Integration Constraints (`CONSTRAINTS.md`)

Este contrato define o padrão mínimo que **toda alteração** no SimpleCapital deve respeitar antes de ser considerada concluída.

## 1. Gates Técnicos Obrigatórios
- **`npm run lint` deve sair com código 0** (`node lint.js`, `node dead-code.js`, `tsc -p .`, `prettier --check`).
- **Nunca silenciar regras** com `eslint-disable`, `@ts-ignore` ou remoção de checagens para ficar verde.
- **Compatibilidade Android System WebView 87+:** não usar seletores/APIs CSS ou JS incompatíveis (ex.: `:has()`).
- **Zero dependências de CDN em runtime:** respeitar a CSP em `app/src/main/assets/index.html` (`script-src 'self'`, `img-src 'self'`, `connect-src https://hzchchbxkhryextaymkn.supabase.co`).

## 2. Contrato de Dados com o CapitalFlow (Supabase)
- **Leitura fiel da carteira:** sempre aplicar `personal_wallet_reset_archives` (`hidden_ids`), ignorar registros `voided_at` / `voids_operation_id` / `CANCELED` e calcular cartões separando **Fatura atual**, **Crédito disponível** e **Comprometido**.
- **Escrita exclusivamente por RPCs atômicos oficiais:**
  - Novo contrato: `create_contract_atomic_v2` (com `p_request_id` idempotente).
  - Origens de recursos: `list_capital_advance_origins_v1`.
  - Operações em conta: `personal_wallet_record_account_operation` (com `p_request_id`).
  - Despesa no cartão: `personal_wallet_create_expense`.
  - Recebimento de parcela: `process_payment_atomic_v2` / `process_payment_v3_selective`.
  - Prazo extra em contrato: `set_contract_extra_term_v1` / `cancel_contract_extra_term_v1` (com `p_request_id` idempotente; fonte única `contratos.prazo_extra_*`, sem estado local paralelo).
- **Nunca fazer `UPDATE` direto em saldos** de contas, cartões ou fontes.
- **Escopo enxuto:** recursos complexos (jurídico, assinaturas, garantias, fotos/PDFs, acordos, cobrança WhatsApp, portal do cliente) ficam exclusivamente no CapitalFlow.

## 3. UI & Regressão Visual
- **Desktop (`>= 840px`):** barra de navegação no topo (`z-index: 5`, sempre abaixo de modais `.sheet`/`.pop`), página sem rolagem externa (`100dvh`) e scroll interno por coluna/tela.
- **Mobile (`< 600px`):** Home encaixada acima da barra inferior sem cortar botões de ação.
- **Offline / desconectado:** se não houver sessão Supabase ativa, os fluxos locais do SimpleCapital devem continuar funcionando normalmente.
