"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const path = require("node:path");
const context = vm.createContext({});
vm.runInContext(fs.readFileSync(path.join(__dirname, "../app/src/main/assets/js/supabase.js"), "utf8"), context);
const check = (contract, installment) => context.sbIsCollectibleInstallment(contract, installment);
const active = { id: "current", status: "PENDING" };
const open = { id: "p", loan_id: "current", status: "PARTIAL", principal_remaining: 1700, interest_remaining: 510 };
for (const status of ["RENEGOCIADO", " RENEGOTIATED ", "PAID", "QUITADO", "FINALIZADO", "CANCELED", "ARCHIVED", "ENCERRADO"]) {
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
