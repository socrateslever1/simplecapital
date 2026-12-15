"use strict";
/* Contract schedule (PR #1 core on the parity engine): an active agreement's
   installments replace the originals, settled/renegotiated/archived rows are
   never collectible, and the nominal summary matches the schedule. */
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const context = vm.createContext({ console, Intl, Date, Math, Number, String, Array, Object, Set, Map, JSON });
vm.runInContext(fs.readFileSync(path.join(__dirname, "../app/src/main/assets/js/cf-engine.js"), "utf8"), context);
const schedule = context.cfScheduleRows;
assert.equal(typeof schedule, "function", "cfScheduleRows is defined");

/* the 39-installment monthly agreement from PR #1: 39 x 400, five part-paid */
const paidAmounts = [400, 300, 300, 400, 100];
const agreement = {
  id: "agreement",
  loanId: "current",
  status: "ATIVO",
  installments: Array.from({ length: 39 }, (_, i) => ({
    id: "agreement-" + (i + 1),
    agreementId: "agreement",
    number: i + 1,
    dueDate: new Date(Date.UTC(2026, 2, 31 + i * 30)).toISOString().slice(0, 10),
    amount: 400,
    paidAmount: paidAmounts[i] || 0,
    status: paidAmounts[i] === 400 ? "PAGO" : paidAmounts[i] ? "PARCIAL" : "PENDENTE",
  })),
};
const original = [
  {
    id: "original",
    loanId: "current",
    number: 1,
    dueDate: "2026-04-30",
    amount: 13650,
    paidTotal: 0,
    principalRemaining: 10500,
    interestRemaining: 3150,
    status: "LATE",
  },
];
const contract = { id: "current", status: "EM_ACORDO", acordoAtivoId: "agreement" };
const { rows, summary } = schedule(contract, original, agreement, "2026-12-12");
assert.equal(rows.length, 39, "agreement schedule has all 39 installments");
assert.equal(
  rows.some(r => r.id === "original"),
  false,
  "the replaced original installment is not in the schedule"
);
assert.equal(summary.total, 15600);
assert.equal(summary.paid, 1500);
assert.equal(summary.left, 14100);
assert.equal(summary.closedCount, 2, "two installments fully paid");
assert.equal(summary.agreement, true);
assert.equal(rows[0].state, "paid");
assert.equal(rows[0].collectible, false, "a settled installment cannot be received again");
assert.equal(rows[1].collectible, true, "a part-paid installment stays collectible");
assert.ok(summary.overdue > 0, "overdue remainder is reported");
assert.equal(summary.nextDue, rows.find(r => r.collectible).dueDate);

/* settled / renegotiated-without-agreement / archived: nothing collectible */
for (const status of ["PAID", "QUITADO", "FINALIZADO", "CANCELADO", "ENCERRADO", "RENEGOCIADO"]) {
  const out = schedule({ id: "x", status }, original, null, "2026-12-12");
  assert.equal(
    out.rows.every(r => !r.collectible),
    true,
    status + " contract has no collectible installment"
  );
  assert.equal(out.summary.left, 0, status + " left is zero");
}
const archived = schedule({ id: "x", status: "PENDING", isArchived: true }, original, null, "2026-12-12");
assert.equal(
  archived.rows.every(r => !r.collectible),
  true,
  "archived contract has no collectible installment"
);

/* ordinary contract: its own installments, paid ones closed */
const ordinary = schedule(
  { id: "current", status: "PENDING" },
  [
    {
      id: "a",
      number: 1,
      dueDate: "2026-11-01",
      amount: 500,
      paidTotal: 500,
      principalRemaining: 0,
      interestRemaining: 0,
      status: "PAID",
    },
    {
      id: "b",
      number: 2,
      dueDate: "2027-01-01",
      amount: 500,
      paidTotal: 0,
      principalRemaining: 400,
      interestRemaining: 100,
      status: "PENDING",
    },
  ],
  null,
  "2026-12-12"
);
assert.equal(ordinary.summary.agreement, false);
assert.equal(ordinary.rows[0].collectible, false);
assert.equal(ordinary.rows[1].collectible, true);
assert.equal(ordinary.summary.left, 500);
assert.equal(ordinary.summary.nextDue, "2027-01-01");

console.log("cf-schedule: all schedule checks passed");
