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
  - Pagar fatura de cartão: `personal_wallet_pay_invoice_partial(p_card_id, p_due_month,
    p_account_id, p_amount, p_request_id)` — um ciclo por vez (ciclos mês+valor do
    sync, porte de `getEffectiveInvoiceCycles`/`getCardCreditPosition`/
    `resolveCardCycleDates`, incl. override quitado suprimindo absorvidas, closing
    ausente, dia útil e `cycle_settings`/invoice facts lidos no pull; vencida mais
    antiga oferecida primeiro, com seletor); sem data de pagamento (o banco registra
    hoje em America/Manaus), conta de origem obrigatória aqui (o registro manual sem
    débito do CapitalFlow fica fora), teto = saldo do ciclo. Tentativa persistida
    antes do envio (`sc_cf_pay_attempts`): mesma assinatura reusa o `p_request_id`
    mesmo fechando/reabrindo; pagamento confirmado sem pull não é reoferecido.
  - Pagar dívida pessoal (payable): `personal_wallet_pay_payable(p_payable_id, p_amount,
    p_account_id, p_proof_path, p_request_id, p_payment_date?)` — data só retroativa
    (hoje é omitida, igual ao CapitalFlow); o caminho local nunca paga payable CF.
  - Recebimento de parcela: `process_payment_atomic_v2` / `process_payment_v3_selective` (baixa comum; migração p/
    `process_financial_operation_v4` pendente — exige preview/expected-preview,
    caixa livre e escolha de negócio do recebimento recorrente).
  - Recebimento de acordo: `process_agreement_payment_routed` (destino obrigatório).
  - Condição especial (oferta): `process_installment_payment_offer[_partial]` /
    `process_interest_renewal_payment_offer`.
  - Valores/status de contrato sincronizado vêm do motor de paridade
    (`js/cf-engine.js`, porte do CapitalFlow), nunca de soma local de saldos gravados.
  - Oferta × data: recebimento por condição especial só com
    `payment_offer_valid_until >= data do pagamento` (regra do
    `payments.service` do CapitalFlow); data posterior é bloqueada antes de
    gravar destino ou chamar RPC.
  - `legalInterestAmount` (parcela de acordo) é campo morto na prática:
    existe no tipo `AgreementInstallment` e é somado em
    `calculateTotalDue`, mas o adapter do CapitalFlow
    (`services/adapters/dbAdapters.ts`) nunca o mapeia de `acordo_parcelas`
    e não há coluna `legal_interest_amount` nas migrations/tipos gerados —
    sempre `?? 0`. Não cachear/somar no SimpleCapital até existir coluna real.
  - Homologação pendente da baixa comum: a definição de
    `process_payment_atomic_v2` não está no repo do CapitalFlow (só a
    assinatura em `supabase_types.ts`), então não está provado que ela aceita
    `p_late_fee_amount`/juros recalculados pelo motor acima do
    `late_fee_accrued` gravado. Antes do merge/uso real: 1 recebimento cheio
    + 1 parcial em contrato atrasado real, conferidos no aparelho.
  - Prazo extra em contrato: `set_contract_extra_term_v1` / `cancel_contract_extra_term_v1` (com `p_request_id` idempotente; fonte única `contratos.prazo_extra_*`, sem estado local paralelo).
- **Nunca fazer `UPDATE` direto em saldos** de contas, cartões ou fontes.
- **Escopo enxuto:** recursos complexos (jurídico, assinaturas, garantias, fotos/PDFs, régua automática de cobrança, tela do portal do cliente) ficam exclusivamente no CapitalFlow; acordo/oferta só são recebidos aqui, não criados/editados. Exceção (14/12/2026, pedido do Sócrates): **cobrança rápida** na ficha do contrato — WhatsApp com mensagem pronta, copiar link do portal já existente e comprovante simples em texto (`js/cf-collect.js`), só leitura do cache/motor, sem movimentar dinheiro, sem gerar token e sem Edge Function nova. Prazo extra vigente suprime a cobrança de atraso (mensagem neutra).

## 3. UI & Regressão Visual
- **Desktop (`>= 840px`):** barra de navegação no topo (`z-index: 5`, sempre abaixo de modais `.sheet`/`.pop`), página sem rolagem externa (`100dvh`) e scroll interno por coluna/tela.
- **Mobile (`< 600px`):** Home encaixada acima da barra inferior sem cortar botões de ação.
- **Offline / desconectado:** se não houver sessão Supabase ativa, os fluxos locais do SimpleCapital devem continuar funcionando normalmente.
