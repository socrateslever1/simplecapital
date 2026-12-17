"use strict";

const assert = require("assert");
const {
  capitalNextDate,
  capitalDueOccurrences,
  capitalApplyPayment,
  capitalPlanTxId,
} = require("../app/src/main/assets/js/capital.js");

assert.strictEqual(capitalNextDate("2026-01-31", "MONTHLY"), "2026-02-28");
assert.deepStrictEqual(capitalDueOccurrences({ start: "2026-01-31", cadence: "MONTHLY", count: 0 }, "2026-04-01"), [
  "2026-01-31",
  "2026-02-28",
  "2026-03-31",
]);
assert.deepStrictEqual(capitalDueOccurrences({ start: "2026-03-01", cadence: "WEEKLY", count: 3 }, "2026-03-31"), [
  "2026-03-01",
  "2026-03-08",
  "2026-03-15",
]);
assert.deepStrictEqual(capitalApplyPayment({ total: 100, paid: 40 }, 60), { paid: 100, remaining: 0 });
assert.deepStrictEqual(capitalApplyPayment({ total: 100, paid: 40 }, 20), { paid: 60, remaining: 40 });
const txId = capitalPlanTxId("plan-salary", "2026-03-01");
assert.strictEqual(txId, "plan-salary-2026-03-01");
assert.match(txId, /^[A-Za-z0-9-]{1,64}$/);
console.log("capital-plans.unit: 6 checks passed");
