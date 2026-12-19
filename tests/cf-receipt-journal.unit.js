"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const files = ["cf-engine", "supabase"].map(name =>
  fs.readFileSync(path.join(__dirname, "../app/src/main/assets/js/" + name + ".js"), "utf8")
);
const disk = new Map();
const storage = {
  getItem: key => disk.get(key) || null,
  setItem: (key, value) => disk.set(key, value),
  removeItem: key => disk.delete(key),
};
function boot() {
  const ctx = vm.createContext({ console, localStorage: storage });
  files.forEach(file => vm.runInContext(file, ctx));
  return ctx;
}
const request = {
  kind: "receipt",
  cfId: "loan",
  dueMonth: "inst",
  requestId: "idempotent-key",
  sig: "original-confirmation",
  userId: "user",
  rpc: "process_recurring_receipt_v4",
  args: { p_idempotency_key: "idempotent-key", p_loan_id: "loan", p_installment_id: "inst", p_amount_received: 100 },
  route: null,
  amount: 100,
};
(async () => {
  let ctx = boot();
  // Simulate server committing, but client losing the reply. The journal must already exist.
  let writes = 0;
  ctx.sbRpc = async (name, args) => {
    writes++;
    assert.equal(name, request.rpc);
    assert.equal(args.p_idempotency_key, request.requestId);
    const pending = ctx.sbPayAttemptFor("receipt", "loan", "inst");
    assert.equal(pending.state, "sending", "write-ahead journal before RPC");
    throw new Error("network reply lost");
  };
  await assert.rejects(() => ctx.sbRunReceiptAttempt(request, "token", false), /network reply lost/);
  assert.equal(ctx.sbPayAttemptFor("receipt", "loan", "inst").state, "unknown");
  // New browser process: no in-memory or sessionStorage state remains.
  ctx = boot();
  const pending = ctx.sbPayAttemptFor("receipt", "loan", "inst");
  assert.equal(pending.requestId, request.requestId);
  ctx.sbRest = async (table, query) => {
    assert.equal(table, "payment_transactions");
    assert.match(query, /idempotency_key=eq.idempotent-key/);
    assert.match(query, /contract_id=eq.loan/);
    assert.match(query, /installment_id=eq.inst/);
    return [
      { idempotency_key: request.requestId, contract_id: "loan", installment_id: "inst", amount: 100, status: "PAID" },
    ];
  };
  ctx.sbRpc = async () => {
    writes++;
    throw new Error("must not replay confirmed receipt");
  };
  await ctx.sbRunReceiptAttempt(pending, "token", true);
  assert.equal(writes, 1, "positive server proof prevents duplicate write");
  assert.equal(ctx.sbPayAttemptFor("receipt", "loan", "inst").state, "paid");
  disk.clear();

  // A retry whose server has no proof reuses exactly the stored request.
  ctx = boot();
  ctx.sbRpc = async () => {
    throw new Error("connection lost");
  };
  await assert.rejects(() => ctx.sbRunReceiptAttempt(request, "token", false), /connection lost/);
  ctx = boot();
  ctx.sbRest = async () => [];
  ctx.sbRpc = async (name, args) => {
    assert.equal(name, request.rpc);
    assert.equal(args.p_idempotency_key, request.requestId);
    assert.equal(args.p_amount_received, 100);
    return { success: true };
  };
  await ctx.sbRunReceiptAttempt(ctx.sbPayAttemptFor("receipt", "loan", "inst"), "token", true);
  assert.equal(ctx.sbPayAttemptFor("receipt", "loan", "inst").state, "paid");
  disk.clear();

  // A definite, first-request RLS/validation rejection is not an ambiguous commit.
  ctx = boot();
  ctx.sbRpc = async () => {
    throw Object.assign(new Error("validation rejected"), { status: 400, code: "P0001" });
  };
  await assert.rejects(() => ctx.sbRunReceiptAttempt(request, "token", false), /validation rejected/);
  assert.equal(ctx.sbPayAttemptFor("receipt", "loan", "inst"), null);
  ctx.sbRpc = async () => {
    throw new Error("lost response");
  };
  await assert.rejects(() => ctx.sbRunReceiptAttempt(request, "token", false), /lost response/);
  const changed = { ...request, requestId: "different", sig: "different" };
  await assert.rejects(() => ctx.sbRunReceiptAttempt(changed, "token", false), /anterior/);
  assert.equal(ctx.sbPayAttemptFor("receipt", "loan", "inst").requestId, request.requestId);
  disk.clear();

  // A blocked or full device store must fail closed rather than send a receipt.
  ctx = boot();
  ctx.localStorage = {
    getItem: () => null,
    setItem: () => {
      throw new Error("disk full");
    },
  };
  let unsafeCalls = 0;
  ctx.sbRpc = async () => {
    unsafeCalls++;
    return { success: true };
  };
  await assert.rejects(() => ctx.sbRunReceiptAttempt(request, "token", false), /preservar|armazenar|registrar/i);
  assert.equal(unsafeCalls, 0);
  // Corruption of the durable journal must not be silently overwritten.
  ctx = boot();
  let corruptStore = "{broken";
  ctx.localStorage = {
    getItem: () => corruptStore,
    setItem: (_, value) => {
      corruptStore = value;
    },
  };
  ctx.sbRpc = async () => {
    throw new Error("must not write with corrupt journal");
  };
  await assert.rejects(
    () => ctx.sbRunReceiptAttempt(request, "token", false),
    /preservar|armazenar|registrar|corromp/i
  );
  assert.equal(corruptStore, "{broken", "do not overwrite corrupt journal");
  ctx = boot();
  const offerWithLateDiscount = ctx.sbNormParcela({
    id: "p",
    payment_offer_type: "SETTLEMENT",
    payment_offer_late_fee_forgiven: 15,
    payment_offer_fine_forgiven: 5,
    payment_offer_daily_interest_forgiven: 5,
  });
  assert.equal(ctx.sbOfferRequiresFull(offerWithLateDiscount), true);
  assert.equal(ctx.sbOfferRequiresFull({ ...offerWithLateDiscount, paymentOfferLateFeeForgiven: 10 }), false);

  // A prior payment date must display and validate the earlier debt, not today's cap.
  ctx = boot();
  const contract = {
    billingCycle: "MONTHLY",
    status: "ATIVO",
    principal: 1000,
    interestRate: 20,
    finePercent: 2,
    dailyInterestPercent: 1,
  };
  const inst = { id: "inst", dueDate: "2026-12-04", principalRemaining: 1000, interestRemaining: 200 };
  const original = {
    inst,
    cap: 1344,
    debt: ctx.cfInstallmentDebt(contract, inst, "2026-12-14", null),
    offer: { active: false },
    agreement: false,
  };
  const dated = ctx.sbReceiptRowForDate(contract, original, "2026-12-06");
  assert.equal(dated.debt.daysLate, 2);
  assert.equal(dated.debt.lateFee, 48, "fine 24 + two daily charges of 12");
  assert.equal(dated.cap, 1248);
  assert.equal(original.cap, 1344, "does not mutate source row");
  const fine = ctx.sbReceiptTerms(dated, "FINE_ONLY", 0, false);
  assert.equal(fine.requested, 24);
  assert.equal(fine.cap, 1224);
  const mora = ctx.sbReceiptTerms(dated, "MORA_ONLY", 0, false);
  assert.equal(mora.requested, 24);
  assert.equal(mora.cap, 1224);
  const both = ctx.sbReceiptTerms(dated, "FINE_AND_MORA", 0, false);
  assert.equal(both.requested, 48);
  assert.equal(both.cap, 1200);
  const total = ctx.sbReceiptTerms(dated, "TOTAL_CHARGES", 0, false);
  assert.equal(total.cap, 1000);
  const partial = ctx.sbReceiptTerms(dated, "CUSTOM", 13.25, false);
  assert.equal(partial.mode, "FINE_AND_MORA");
  assert.equal(partial.requested, 13.25);
  assert.equal(partial.cap, 1234.75);
  assert.throws(() => ctx.sbReceiptTerms(dated, "CUSTOM", 50, false), /encargos/i);
  const settlement = ctx.sbReceiptTerms(dated, "NONE", 0, true);
  assert.equal(settlement.settle, true);
  // Checked offer converts user-entered percentage to exact cents before calling the backend.
  const offerRow = { ...dated, inst: { ...inst, lateFeeAccrued: 60 } };
  const offer = ctx.sbSettlementOfferTerms(contract, offerRow, "PERCENT", 10, "FINE_ONLY");
  // 60 stored charges split 30/30 against the calculated 24/24; waive fine 30.
  assert.equal(offer.subtotal, 1230);
  assert.equal(offer.amount, 1107);
  assert.equal(offer.discount, 123);
  assert.equal(offer.waiveFine, true);
  assert.equal(offer.waiveMora, false);
  const exact = ctx.sbSettlementOfferTerms(contract, offerRow, "TARGET", 1000, "NONE");
  assert.equal(exact.subtotal, 1260);
  assert.equal(exact.discount, 260);
  assert.throws(() => ctx.sbSettlementOfferTerms(contract, offerRow, "TARGET", 1300, "NONE"), /valor/i);
  assert.throws(() => ctx.sbSettlementOfferTerms(contract, offerRow, "PERCENT", 100, "NONE"), /valor/i);
  console.log("cf-receipt-terms: historical date, fine, mora, full and custom forgiveness passed");
  console.log("cf-receipt-journal: restart, server reconciliation, exact replay, storage failure passed");
})().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
