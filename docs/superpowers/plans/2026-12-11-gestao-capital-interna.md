

# Gestão de capital interno — Plano de implementação

> **Para agentes de implementação:** use `superpowers:executing-plans` para executar este plano tarefa por tarefa. Cada etapa deve ser acompanhada de um teste verificável.

**Objetivo:** trazer para o modo local o mesmo manejo de capital do CapitalFlow, com previsões recorrentes, contas a pagar/receber, parcelas, faturas e baixa financeira sem duplicação.

**Arquitetura:** o SimpleCapital continuará tendo um único livro local de lançamentos. Um novo conjunto de registros de planejamento guardará a origem de cada previsão e gerará lançamentos somente quando o usuário confirmar ou quando a regra automática da data for aplicada. A sincronização com o CapitalFlow usará IDs estáveis e manterá lançamentos importados separados dos locais, como já ocorre com `cf-*`.

**Tecnologias:** JavaScript vanilla existente, `localStorage`, Playwright E2E e Supabase RPC/REST já usados pelo projeto.

**Referências:** `app/src/main/assets/js/supabase.js`, `state.js`, `screens.js`, `sheets.js`, `loans.js`, `events.js` e o modelo de parcelas já usado pelo CapitalFlow.

## Restrições globais

- O modo local deve continuar funcionando sem login e sem rede.
- O modo conectado deve sincronizar automaticamente, sem exigir botão manual.
- Pagar uma fatura deve ser uma transferência entre conta e cartão; nunca uma segunda despesa.
- A mesma previsão não pode ser gerada duas vezes, mesmo após reiniciar ou sincronizar.
- O saldo do cartão deve separar fatura atual, parcelas futuras e limite disponível.
- Em português do Brasil, todos os títulos, alertas e estados novos devem usar a tradução ativa.
- Dados locais devem ser removidos ao sair da conta; ao entrar, o snapshot remoto deve ser baixado novamente.

## Foco de revisão

- Virada do mês e recorrências no dia 29, 30 ou 31.
- Lançamento offline seguido de login e sincronização.
- Pagamento parcial e total de fatura sem duplicar a despesa.
- Parcela cancelada, atrasada, quitada ou com juros/multa.
- Repetição da mesma operação após recarregar o app.

---

### Tarefa 1: modelo local de previsões e recorrências

**Arquivos:**
- Criar: `app/src/main/assets/js/plans.js`
- Modificar: `app/src/main/assets/js/state.js`, `app/src/main/assets/js/main.js`, `app/src/main/assets/index.html`
- Testar: `tests/e2e/52-capital-plans.js`

**Interfaces:**
- `S.plans`: registros `{id, kind, title, amount, account, card, category, start, dueDay, cadence, installments, nextDate, active, generated}`.
- `planNextDate(plan, date)`: calcula a próxima ocorrência preservando o dia escolhido e ajustando meses curtos.
- `planGenerateDue(date)`: gera cada ocorrência ainda não materializada, usando uma chave idempotente `planId:YYYY-MM-DD`.
- `planSave`, `planEdit`, `planPause`, `planDelete`: operações locais com persistência e undo.

- [ ] Criar teste para salário mensal, assinatura mensal e entrada quinzenal.
- [ ] Criar teste para dia 31 em fevereiro e mês com 30 dias.
- [ ] Criar teste que reinicia o app e comprova que a mesma ocorrência não duplica.
- [ ] Implementar armazenamento, migração de dados e geração idempotente.
- [ ] Rodar `node e2e/run.js 52` e verificar aprovação.

### Tarefa 2: tela de capital previsto

**Arquivos:**
- Modificar: `app/src/main/assets/js/screens.js`, `sheets.js`, `events.js`, `css/app.css`
- Modificar: `app/src/main/assets/js/i18n/pt-BR.js` e catálogos de idioma
- Testar: `tests/e2e/53-capital-plans-ui.js`

**Interfaces:**
- Nova área “Planejado” com abas `A receber`, `A pagar`, `Recorrentes` e `Parcelas`.
- Ações `plan-new`, `plan-save`, `plan-toggle`, `plan-generate` e `plan-delete`.
- O atalho `+` continuará registrando um lançamento imediato; a opção recorrente ficará em “Adicionar” para não misturar previsão com movimento já ocorrido.

- [ ] Testar criação, edição, pausa e exclusão de uma previsão.
- [ ] Testar confirmação de uma ocorrência sem alterar as demais.
- [ ] Implementar tela responsiva no mesmo padrão das folhas atuais, sem `<select>` nativo para escolhas visuais.
- [ ] Traduzir estados vazios, recorrências e alertas.
- [ ] Rodar `node e2e/run.js 53` e verificar aprovação.

### Tarefa 3: faturas e pagamento interno do cartão

**Arquivos:**
- Modificar: `app/src/main/assets/js/screens.js`, `sheets.js`, `events.js`, `state.js`
- Testar: `tests/e2e/54-card-bills.js`

**Interfaces:**
- `cardBill(cardId, month)` retorna despesas, parcelas, créditos, total aberto e saldo restante.
- `cardPayBill(cardId, accountId, amount, date)` cria uma transferência conta → cartão e marca somente a parcela paga; não cria nova despesa.
- `cardBillStatus(cardId, month)` retorna aberta, parcial ou quitada.

- [ ] Testar compra à vista, parcelada, crédito de fatura e pagamento parcial.
- [ ] Testar pagamento total e confirmar que o histórico mostra a despesa apenas uma vez.
- [ ] Implementar a folha “Fatura” com mês, itens, total, pagamento e saldo restante.
- [ ] Reaproveitar as abas já existentes de fatura atual, comprometido e crédito disponível.
- [ ] Rodar `node e2e/run.js 54` e verificar aprovação.

### Tarefa 4: dívidas, empréstimos e contas a receber

**Arquivos:**
- Modificar: `app/src/main/assets/js/loans.js`, `screens.js`, `sheets.js`, `supabase.js`
- Testar: `tests/e2e/55-capital-settlements.js`

**Interfaces:**
- As parcelas locais devem usar o mesmo calendário e os mesmos estados do CapitalFlow: prevista, parcial, atrasada e quitada.
- `settleInstallment(id, amount, accountId, date)` cria o movimento financeiro e reduz o restante da parcela de forma idempotente.
- Recebimentos de contratos e pagamentos de dívidas devem funcionar offline e entrar na fila quando houver conexão.

- [ ] Testar pagamento parcial, pagamento total e pagamento atrasado.
- [ ] Testar recebimento em conta diferente da conta padrão.
- [ ] Implementar a mesma leitura de modalidade, juros, multa e mora já utilizada no CapitalFlow.
- [ ] Mapear IDs locais e remotos sem apagar lançamentos locais durante o pull.
- [ ] Rodar `node e2e/run.js 55` e verificar aprovação.

### Tarefa 5: sincronização automática e migração

**Arquivos:**
- Modificar: `app/src/main/assets/js/supabase.js`, `bridge.js`, `state.js`, `backup.js`
- Testar: `tests/e2e/56-capital-sync.js`

**Interfaces:**
- Outbox idempotente para previsões, baixas e pagamentos feitos offline.
- Pull remoto que reconstrói o snapshot sem duplicar lançamentos locais já enviados.
- Migração de dados existentes sem alterar lançamentos antigos.

- [ ] Testar modo offline, reconexão e segunda sincronização.
- [ ] Testar saída da conta, limpeza local e novo download ao entrar novamente.
- [ ] Atualizar backup/restauração incluindo previsões e identificadores de baixa.
- [ ] Rodar `npm run lint`, `npm test` e `./gradlew.bat assembleDebug`.

### Tarefa 6: revisão e publicação

- [ ] Revisar o diff focando em duplicação de lançamentos e virada de mês.
- [ ] Rodar a suíte E2E completa.
- [ ] Gerar APK debug e, quando o keystore oficial existir, APK release assinado.
- [ ] Atualizar README, changelog e página institucional com a funcionalidade.
- [ ] Fazer commit e push na `main` somente com todas as verificações verdes.
