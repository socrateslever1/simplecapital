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
  REFLECT_PERIODS,
  reflectRanges,
  spendReflection,
  reflectionVerdict,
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

/* ---- reflexão de gastos: veredito + top 3 altas em R$ x período anterior ---- */
eq(
  REFLECT_PERIODS.map(p => p.key),
  ["day", "week", "d30", "month"],
  "reflexão em Hoje/7/30 dias e mês (15 dias fica só no total)"
);
eq(
  reflectRanges("day", "2026-12-21"),
  { cur: ["2026-12-21", "2026-12-21"], prev: ["2026-12-20", "2026-12-20"] },
  "hoje x ontem"
);
eq(
  reflectRanges("week", "2026-12-21"),
  { cur: ["2026-12-15", "2026-12-21"], prev: ["2026-12-08", "2026-12-14"] },
  "7 dias x 7 anteriores, sem sobrepor"
);
eq(
  reflectRanges("d30", "2026-01-15"),
  { cur: ["2025-12-17", "2026-01-15"], prev: ["2025-11-17", "2025-12-16"] },
  "30 dias x 30 anteriores atravessando o ano"
);
eq(
  reflectRanges("month", "2026-12-21"),
  { cur: ["2026-12-01", "2026-12-21"], prev: ["2026-11-01", "2026-11-21"] },
  "mês até hoje x mesmo trecho do mês passado"
);
eq(
  reflectRanges("month", "2026-03-31"),
  { cur: ["2026-03-01", "2026-03-31"], prev: ["2026-02-01", "2026-02-28"] },
  "mês anterior mais curto trava no fim dele"
);

const fmt = v => "R$ " + v.toFixed(2).replace(".", ",");
const names = { food: "Alimentação", transport: "Transporte", fun: "Diversão", bills: "Contas" };
const nameOf = c => names[c] || c;

/* categoria subindo: alta ordenada por R$, não por % (Diversão +300% de pouco
   fica atrás de Alimentação +R$ 120) */
const rising = spendReflection(
  [
    { date: "2026-12-18", amount: 420, cat: "food" },
    { date: "2026-12-10", amount: 300, cat: "food" },
    { date: "2026-12-19", amount: 80, cat: "fun" },
    { date: "2026-12-09", amount: 20, cat: "fun" },
    { date: "2026-12-20", amount: 150, cat: "transport" },
    { date: "2026-12-11", amount: 200, cat: "transport" },
    { date: "2026-11-01", amount: 999, cat: "bills" }, // fora das duas janelas
  ],
  "week",
  "2026-12-21"
);
eq([rising.total, rising.prevTotal, rising.delta], [650, 520, 130], "totais da reflexão da semana");
eq(
  rising.risers.map(c => [c.cat, c.delta]),
  [
    ["food", 120],
    ["fun", 60],
  ],
  "top altas por R$ gasto a mais, não por %"
);
eq(
  reflectionVerdict(rising, fmt, nameOf),
  "Nos últimos 7 dias você gastou R$ 130,00 a mais que nos 7 dias anteriores (+25%), puxado por Alimentação (+R$ 120,00).",
  "veredito de alta em uma frase"
);

/* categoria caindo: veredito de queda nomeia a maior queda */
const falling = spendReflection(
  [
    { date: "2026-12-05", amount: 100, cat: "food" },
    { date: "2026-11-05", amount: 260, cat: "food" },
    { date: "2026-12-06", amount: 50, cat: "fun" },
    { date: "2026-11-06", amount: 40, cat: "fun" },
  ],
  "month",
  "2026-12-21"
);
eq([falling.total, falling.prevTotal, falling.delta], [150, 300, -150], "totais da reflexão do mês");
eq(
  falling.fallers.map(c => [c.cat, c.delta]),
  [["food", -160]],
  "maior queda em R$"
);
eq(
  reflectionVerdict(falling, fmt, nameOf),
  "Neste mês, até hoje, você gastou R$ 150,00 a menos que no mesmo trecho do mês passado (−50%), com a maior queda em Alimentação (−R$ 160,00).",
  "veredito de queda em uma frase"
);

/* sem base anterior: não inventa percentual, diz que não há comparação */
const noBase = spendReflection([{ date: "2026-12-21", amount: 90, cat: "food" }], "day", "2026-12-21");
eq([noBase.hasBase, noBase.pct, noBase.risers[0].pct], [false, null, null], "sem base: pct nulo, categoria nova");
eq(
  reflectionVerdict(noBase, fmt, nameOf),
  "Sem base de comparação: não houve gasto no período anterior; neste, foram R$ 90,00, com Alimentação respondendo por R$ 90,00.",
  "veredito sem base anterior"
);
eq(
  reflectionVerdict(spendReflection([], "d30", "2026-12-21"), fmt, nameOf),
  "Sem gasto neste período nem no anterior — nada para comparar ainda.",
  "veredito sem gasto nenhum"
);
eq(
  reflectionVerdict(
    spendReflection(
      [
        { date: "2026-12-21", amount: 50, cat: "food" },
        { date: "2026-12-20", amount: 50, cat: "food" },
      ],
      "day",
      "2026-12-21"
    ),
    fmt,
    nameOf
  ),
  "O gasto ficou igual ao período anterior: R$ 50,00 nos dois trechos comparados.",
  "veredito de empate"
);

/* top 3 é teto de verdade: 4 altas, só as 3 maiores em R$ aparecem */
const fourRisers = spendReflection(
  [
    { date: "2026-12-21", amount: 500, cat: "food" },
    { date: "2026-12-20", amount: 100, cat: "food" },
    { date: "2026-12-21", amount: 300, cat: "transport" },
    { date: "2026-12-20", amount: 100, cat: "transport" },
    { date: "2026-12-21", amount: 200, cat: "fun" },
    { date: "2026-12-20", amount: 100, cat: "fun" },
    { date: "2026-12-21", amount: 150, cat: "bills" },
    { date: "2026-12-20", amount: 100, cat: "bills" },
  ],
  "day",
  "2026-12-21"
);
eq(
  fourRisers.risers.map(c => [c.cat, c.delta]),
  [
    ["food", 400],
    ["transport", 200],
    ["fun", 100],
  ],
  "top 3 altas corta a quarta"
);
/* variação mínima nunca vira +0% ao lado do R$ */
eq(
  reflectionVerdict(
    spendReflection(
      [
        { date: "2026-12-21", amount: 100.01, cat: "food" },
        { date: "2026-12-20", amount: 100, cat: "food" },
      ],
      "day",
      "2026-12-21"
    ),
    fmt,
    nameOf
  ).includes("(+<0,1%)"),
  true,
  "alta de 1 centavo mostra <0,1%, não 0%"
);

console.log("spend-goals.unit: " + checks + " checks passed");
