"use strict";
const assert = require("node:assert/strict");
const engine = require("../app/src/main/assets/js/cf-engine");
const rows = [
  {
    id: "feb",
    creditor_name: "Microsoft",
    due_date: "2027-02-11",
    total_amount: 60,
    outstanding_balance: 60,
    status: "PENDING",
    origin_type: "CARD",
    origin_card_id: "bv",
  },
  {
    id: "jan",
    creditor_name: "Microsoft",
    due_date: "2027-01-11",
    total_amount: 60,
    outstanding_balance: 60,
    status: "PENDING",
    origin_type: "CARD",
    origin_card_id: "bv",
  },
  {
    id: "dec",
    creditor_name: "Microsoft",
    due_date: "2026-12-11",
    total_amount: 60,
    outstanding_balance: 0,
    status: "PAID",
    origin_type: "CARD",
    origin_card_id: "bv",
  },
];
assert.equal(typeof engine.cfPayableSnapshot, "function", "debts need an independent canonical snapshot");
const debts = engine.cfPayableSnapshot(
  rows,
  [{ id: "p", payable_id: "dec", amount: 60, card_id: "bv", expense_id: "e", paid_at: "2026-12-18T03:18:56Z" }],
  [],
  [{ id: "e", expense_date: "2026-12-11" }],
  [],
  "2026-12-18"
);
assert.deepEqual(
  debts.map(d => d.id),
  ["cf-pay-jan", "cf-pay-feb", "cf-pay-dec"]
);
assert.equal(debts[2].account, "cf-card-bv");
assert.equal(debts[2].payable.remaining, 0);
assert.equal(debts[2].payable.payments[0].date, "2026-12-11");
assert.equal(debts[2].payable.payments[0].sources[0].account, "cf-card-bv");
assert.equal(debts[0].payable.payments.length, 0);
const late = engine.cfPayableSnapshot(
  [{ ...rows[2], status: "PENDING", outstanding_balance: 60 }],
  [],
  [],
  [],
  [],
  "2026-12-18"
)[0];
assert.equal(engine.cfPayableInfo(late, "2026-12-18").st, "overdue");
assert.equal(engine.cfPayableInfo(debts[2], "2026-12-18").open, false);
assert.equal(engine.cfPayableInfo(debts[0], "2026-12-18").left, 60);
console.log("cf-payables: recurring debts, exact source, actual history and status passed");
assert.equal(typeof engine.cfPayablePaymentSources, "function");
assert.deepEqual(
  engine.cfPayablePaymentSources(
    60,
    "cf-acc-a",
    [{ account: "cf-card-bv", amount: "25.50", interest: "2" }],
    ["cf-acc-a", "cf-card-bv"]
  ),
  [
    { kind: "ACCOUNT", id: "a", amount: 34.5, interestRate: 0 },
    { kind: "CARD", id: "bv", amount: 25.5, interestRate: 2 },
  ]
);
assert.equal(
  engine.cfPayablePaymentSources(60, "cf-acc-a", [{ account: "cf-acc-a", amount: "20" }], ["cf-acc-a"]),
  null
);
assert.equal(
  engine.cfPayablePaymentSources(60, "cf-acc-a", [{ account: "cf-card-bv", amount: "60" }], ["cf-acc-a", "cf-card-bv"]),
  null
);
console.log("cf-payables: split payment validation passed");
