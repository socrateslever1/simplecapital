"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const path = require("node:path");
const context = vm.createContext({ rnd: n => Math.round(n * 100) / 100 });
vm.runInContext(fs.readFileSync(path.join(__dirname, "../app/src/main/assets/js/supabase.js"), "utf8"), context);
const check = (contract, installment) => context.sbIsCollectibleInstallment(contract, installment);
const active = { id: "current", status: "PENDING" };
const open = { id: "p", loan_id: "current", status: "PARTIAL", principal_remaining: 1700, interest_remaining: 510 };
for (const status of [
  "RENEGOCIADO",
  " RENEGOTIATED ",
  "PAID",
  "QUITADO",
  "FINALIZADO",
  "CANCELED",
  "ARCHIVED",
  "ENCERRADO",
]) {
  assert.equal(check({ ...active, status }, open), false, status);
}
assert.equal(check({ ...active, is_archived: true }, open), false);
assert.equal(check({ ...active, status: "EM_ACORDO" }, open), false);
assert.equal(check({ ...active, acordo_ativo_id: "agreement" }, open), false);
for (const status of ["RENEGOCIADO", "PAID", "QUITADA", "CANCELED", "ARCHIVED"]) {
  assert.equal(check(active, { ...open, status }), false, status);
}
assert.equal(check(active, { ...open, loan_id: "other" }), false);
assert.equal(check(active, { ...open, principal_remaining: 0, interest_remaining: 0, amount: 390 }), false);
assert.equal(check(active, open), true);
assert.equal(check(active, { ...open, principal_remaining: "NaN" }), false);
console.log("legacy-debt-alerts: all eligibility checks passed");

const original = {
  id: "original",
  loan_id: "current",
  due_date: "2026-04-30",
  amount: 13650,
  status: "LATE",
  principal_remaining: 10500,
  interest_remaining: 3150,
};
const contract = { ...active, acordo_ativo_id: "agreement", billing_cycle: "MONTHLY" };
const agreement = { id: "agreement", loan_id: "current", status: "ATIVO", periodicidade: "MENSAL" };
const paidAmounts = [400, 300, 300, 400, 100];
const rows = Array.from({ length: 39 }, (_, i) => ({
  id: "agreement-" + (i + 1),
  acordo_id: agreement.id,
  numero: i + 1,
  due_date: new Date(Date.UTC(2026, 2, 31 + i * 30)).toISOString().slice(0, 10),
  amount: 400,
  paid_amount: paidAmounts[i] || 0,
  status: paidAmounts[i] === 400 ? "PAGO" : paidAmounts[i] ? "PARCIAL" : "PENDENTE",
}));
const schedule = context.sbBuildContractSchedules([original], [contract], [agreement], rows);
assert.equal(schedule.length, 39);
assert.equal(
  schedule.some(p => p.id === original.id),
  false
);
const summary = context.sbContractScheduleSummary(schedule, "2026-12-12");
assert.equal(summary.total, 15600);
assert.equal(summary.paid, 1500);
assert.equal(summary.left, 14100);
assert.equal(summary.overdue, 2100);
assert.equal(summary.closedCount, 2);
assert.equal(summary.agreement, true);
assert.equal(summary.nextDue, "2026-04-30");
assert.equal(context.sbBuildContractSchedules([original], [contract], [], []).length, 0);
const ordinary = context.sbBuildContractSchedules([original], [active], [], []);
assert.equal(ordinary.length, 1);
assert.equal(ordinary[0].agreementId, null);
assert.equal(context.sbContractScheduleSummary(ordinary, "2026-12-12").left, 13650);
console.log("legacy-debt-alerts: agreement schedule and ordinary installment checks passed");
