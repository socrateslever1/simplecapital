"use strict";

/*
 * Gasto por janela + Cofrinho (app/src/main/assets/js/insights.js).
 *
 * Regra do gasto (a mesma do CapitalFlow): despesa efetivada na janela de dias
 * corridos que termina hoje em America/Manaus — dia = hoje, semana = últimos
 * 7 dias, 15 e 30 dias corridos, inclusive, sem lançamento futuro.
 * Transferência entre contas próprias não é gasto e pagamento de fatura
 * (noSpend, operação PAYMENT sincronizada) também não: a compra já contou no
 * cartão. Cofrinho é reserva sobre conta existente: guardar/retirar nunca
 * passa do saldo livre nem do guardado, e não cria saldo novo.
 */

const assert = require("assert");
const {
  SPEND_WINDOWS,
  spendWindowOf,
  spendWindowRange,
  isSpendEntry,
  spendTotal,
  goalProgress,
  goalApply,
} = require("../app/src/main/assets/js/insights.js");

let checks = 0;
const eq = (got, want, msg) => {
  assert.deepStrictEqual(got, want, msg);
  checks++;
};

eq(
  SPEND_WINDOWS.map(w => [w.key, w.days]),
  [
    ["day", 1],
    ["week", 7],
    ["d15", 15],
    ["d30", 30],
  ],
  "janelas dia/semana/15/30"
);
eq(spendWindowOf("d15").days, 15, "janela conhecida");
eq(spendWindowOf("lixo").key, "week", "janela desconhecida cai na semana");

eq(spendWindowRange(1, "2026-12-20"), ["2026-12-20", "2026-12-20"], "dia = hoje");
eq(spendWindowRange(7, "2026-12-20"), ["2026-12-14", "2026-12-20"], "semana = últimos 7 dias corridos");
eq(spendWindowRange(15, "2026-12-20"), ["2026-12-06", "2026-12-20"], "15 dias corridos");
eq(spendWindowRange(30, "2026-01-15"), ["2025-12-17", "2026-01-15"], "30 dias atravessa o ano");

const today = "2026-12-20";
const txns = [
  { type: "expense", amount: 50, date: "2026-12-20", account: "bank" }, // hoje
  { type: "expense", amount: 30, date: "2026-12-14", account: "bank" }, // borda da semana
  { type: "expense", amount: 20, date: "2026-12-13", account: "card" }, // fora da semana, dentro de 15
  { type: "expense", amount: 10, date: "2026-11-25", account: "card" }, // dentro de 30
  { type: "expense", amount: 99, date: "2026-11-20", account: "bank" }, // fora de 30
  { type: "expense", amount: 77, date: "2026-12-21", account: "bank" }, // futuro: nunca conta
  { type: "transfer", amount: 500, date: "2026-12-20", account: "bank", to: "card" }, // contas próprias
  { type: "expense", amount: 800, date: "2026-12-20", account: "bank", noSpend: true }, // pagamento de fatura
  { type: "income", amount: 1000, date: "2026-12-20", account: "bank" },
  { type: "adjust", amount: -40, date: "2026-12-20", account: "bank" },
  { type: "loan", amount: 300, date: "2026-12-20", account: "bank" },
];
eq(spendTotal(txns, [], { days: 1, today }), 50, "gasto de hoje: só despesa efetivada");
eq(spendTotal(txns, [], { days: 7, today }), 80, "gasto da semana inclui a borda, exclui fatura/transferência");
eq(spendTotal(txns, [], { days: 15, today }), 100, "gasto de 15 dias");
eq(spendTotal(txns, [], { days: 30, today }), 110, "gasto de 30 dias");
eq(spendTotal(txns, [], { days: 30, today, accountId: "card" }), 30, "dentro do cartão: só o cartão");
eq(
  spendTotal(txns, [], { days: 30, today, accountId: "bank" }),
  80,
  "dentro da conta: só a conta, sem a fatura paga dela"
);
eq(
  spendTotal(txns, [{ date: "2026-12-19", amount: 5, account: "bank" }], { days: 7, today }),
  85,
  "encargo de empréstimo pago conta como gasto, como na rosca"
);
eq(
  spendTotal(txns, [], { days: 7, today, currency: "USD", currencyOf: id => (id === "bank" ? "BRL" : "USD") }),
  0,
  "inicial soma só a moeda em vista"
);
eq(isSpendEntry({ type: "expense", noSpend: true }), false, "fatura não é gasto novo");
eq(isSpendEntry({ type: "transfer" }), false, "transferência própria não é gasto");
eq(isSpendEntry({ type: "expense" }), true, "despesa comum é gasto");

eq(goalProgress({ target: 1000, saved: 250 }), 25, "progresso da meta");
eq(goalProgress({ target: 1000, saved: 1500 }), 100, "progresso trava em 100%");
eq(goalProgress({ target: 0, saved: 0 }), 0, "meta sem alvo não quebra");
eq(goalApply({ saved: 100 }, 50, 500), { saved: 150, applied: 50 }, "guardar dentro do saldo livre");
eq(goalApply({ saved: 100 }, 600, 500), { saved: 600, applied: 500 }, "guardar nunca passa do saldo livre da conta");
eq(goalApply({ saved: 100 }, 50, 0), null, "sem saldo livre, nada guarda (não inventa saldo)");
eq(goalApply({ saved: 100 }, -40), { saved: 60, applied: -40 }, "retirar parte do guardado");
eq(goalApply({ saved: 100 }, -150), { saved: 0, applied: -100 }, "retirar nunca passa do guardado");
eq(goalApply({ saved: 0 }, -10), null, "retirar de meta vazia não aplica");
eq(goalApply({ saved: 100 }, 0, 500), null, "valor zero não aplica");

console.log("spend-goals.unit: " + checks + " checks passed");
