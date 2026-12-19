"use strict";

/* CapitalFlow parity fixtures: the numbers here are the CapitalFlow motor's
   answers (origin/main 03a7aead), including the real client example from
   14/12/2026. Run: node tests/cf-parity.unit.js */

const assert = require("assert");
const {
  cfRound2,
  cfTodayManaus,
  cfIsoDate,
  cfModality,
  cfOffer,
  cfInstallmentDebt,
  cfReceiveCap,
  cfAllocate,
  cfReceiptDecision,
  cfContractSummary,
  cfScheduleRows,
  cfIsUnifiedChild,
  cfTotals,
  cfOfferAllowsDate,
  cfFirstPositive,
  cfBucket,
  cfStoreMeta,
  CF_META_KEYS,
} = require("../app/src/main/assets/js/cf-engine.js");

let checks = 0;
const eq = (actual, expected, label) => {
  assert.deepStrictEqual(actual, expected, label + ": " + JSON.stringify(actual) + " !== " + JSON.stringify(expected));
  checks++;
};

const TODAY = "2026-12-14";
const monthly = {
  id: "c1",
  clientId: "cli-1",
  billingCycle: "MONTHLY",
  status: "ATIVO",
  principal: 1800,
  interestRate: 30,
  finePercent: 2,
  dailyInterestPercent: 1,
  policiesSnapshot: { interestRate: 30, finePercent: 2, dailyInterestPercent: 1 },
};
const inst = (number, principal, interest, dueDate, extra) =>
  Object.assign(
    {
      id: "p" + number,
      loanId: "c1",
      number,
      dueDate,
      amount: principal + interest,
      scheduledPrincipal: principal,
      scheduledInterest: interest,
      principalRemaining: principal,
      interestRemaining: interest,
      lateFeeAccrued: 0,
      paidPrincipal: 0,
      paidInterest: 0,
      paidLateFee: 0,
      paidTotal: 0,
      lastPaymentDate: "",
      status: "PENDING",
      paymentOfferStatus: "",
      paymentOfferType: "",
      paymentOfferValidUntil: "",
      paymentOfferAmount: 0,
    },
    extra || {}
  );

/* the real example: CAP 700+210 due 04/12 (10d late), 500+150 due 12/12 (2d),
   plus 260 and 520 on time -> client debt 2.475,20 (the 135,20 of charges
   the old sync dropped) */
const example = [
  inst(1, 700, 210, "2026-12-04"),
  inst(2, 500, 150, "2026-12-12"),
  inst(3, 200, 60, "2027-01-04"),
  inst(4, 400, 120, "2027-01-12"),
];
const first = cfInstallmentDebt(monthly, example[0], TODAY);
eq(first.total, 1019.2, "example first total");
eq(first.finePart, 18.2, "example fine 2% of 910");
eq(first.moraPart, 91, "example mora 1%/day x10 of 910");
eq(first.lateFee, 109.2, "example charges");
eq(first.interestAndCharges, 319.2, "JUROS label = interest + charges");
eq(cfInstallmentDebt(monthly, example[1], TODAY).total, 676, "example second total");
const summary = cfContractSummary(monthly, example, null, TODAY);
eq(summary.total, 2475.2, "example contract/client debt");
eq(summary.principal, 1800, "example principal");
eq(summary.lateFee, 135.2, "example charges total");
eq(summary.classification, "ATRASADO", "example classification");
eq(summary.daysLate, 10, "example days late");
eq(summary.nextDue, "2026-12-04", "example next due");
eq(summary.dueAmt, 1695.2, "example due amount (both late installments)");
eq(cfReceiveCap(monthly, example[0], TODAY), 1019.2, "receive suggestion = engine debt");
eq(
  cfAllocate(300, first),
  { interest: 210, lateFee: 90, principal: 0, excess: 0 },
  "allocation interest->charges->capital"
);
eq(cfAllocate(1019.2, first), { interest: 210, lateFee: 109.2, principal: 700, excess: 0 }, "full allocation");

/* totals: Em atraso = ATRASADO+CRITICO full balance; Vence 7d window */
const soonSummary = cfContractSummary(monthly, [inst(1, 100, 30, "2026-12-20")], null, TODAY);
const criticalSummary = cfContractSummary(monthly, [inst(1, 100, 30, "2026-11-14")], null, TODAY);
eq(criticalSummary.classification, "CRITICO", "critical at 30 days");
eq(criticalSummary.daysLate, 30, "critical days");
eq(
  cfContractSummary(monthly, [inst(1, 100, 30, "2026-11-15")], null, TODAY).classification,
  "ATRASADO",
  "29 days is late, not critical"
);
const totals = cfTotals([summary, soonSummary, criticalSummary], TODAY);
eq(totals.openCount, 3, "totals open count");
eq(totals.lateCount, 2, "totals late count (atrasado+critico)");
eq(totals.lateTotal, cfRound2(2475.2 + criticalSummary.total), "totals late sum");
eq(totals.soonCount, 1, "totals soon count");
eq(totals.soonTotal, 130, "totals soon sum");

/* recurring fine: a second period starts on day 31 */
const day31 = cfInstallmentDebt(monthly, inst(1, 700, 210, "2026-11-13"), TODAY);
eq(day31.finePart, 36.4, "fine x2 periods at 31 days");
eq(day31.moraPart, 282.1, "mora 31 days");

/* MONTHLY interest recalculated when nothing stored/paid yet */
eq(cfInstallmentDebt(monthly, inst(1, 700, 0, "2027-01-04"), TODAY).interest, 210, "contracted interest fallback");
eq(
  cfInstallmentDebt(monthly, inst(1, 700, 0, "2027-01-04", { paidInterest: 210, paidTotal: 210 }), TODAY).interest,
  0,
  "paid interest is not recalculated"
);

/* MONTHLY recorded partial: stored balances win over recalculation */
const partial = inst(1, 500, 100, "2026-12-04", {
  lateFeeAccrued: 40,
  paidPrincipal: 200,
  paidInterest: 110,
  paidLateFee: 69.2,
  paidTotal: 379.2,
  lastPaymentDate: "2026-12-10",
});
const partialDebt = cfInstallmentDebt(monthly, partial, TODAY);
eq(partialDebt.recorded, true, "recorded partial flag");
eq(partialDebt.total, 640, "recorded partial uses stored balances");
/* monthly renewal (last payment before due): late fee is max(stored, recalculated) */
const renewal = inst(1, 700, 210, "2026-12-04", {
  lateFeeAccrued: 150,
  paidInterest: 210,
  paidTotal: 210,
  lastPaymentDate: "2026-11-20",
});
eq(cfInstallmentDebt(monthly, renewal, TODAY).lateFee, 150, "renewal keeps greater stored late fee");
eq(
  cfInstallmentDebt(monthly, Object.assign({}, renewal, { lateFeeAccrued: 50 }), TODAY).lateFee,
  109.2,
  "renewal recalculates when greater"
);

/* DAILY_FREE: no fine/mora, interest += days x round2(principal x rate/30) */
const dailyFree = Object.assign({}, monthly, { billingCycle: "DAILY_FREE", interestRate: 30 });
const dfDebt = cfInstallmentDebt(dailyFree, inst(1, 900, 0, "2026-12-04"), TODAY);
eq(dfDebt.interest, 90, "daily free accrued interest 10 x 9,00");
eq(dfDebt.lateFee, 0, "daily free has no charges");
eq(dfDebt.total, 990, "daily free total");
eq(cfModality({ billingCycle: "DAILY_FIXED" }), "DAILY_FREE", "legacy DAILY_FIXED");
eq(cfModality({ billingCycle: "DAILY" }), "MONTHLY", "legacy DAILY");
eq(cfModality({ billingCycle: "WHATEVER" }), "MONTHLY", "unknown modality falls back to monthly");

/* DAILY_30_CAPITAL: charges base is principal only */
const d30 = Object.assign({}, monthly, { billingCycle: "DAILY_30_CAPITAL" });
const d30Debt = cfInstallmentDebt(d30, inst(1, 700, 210, "2026-12-04"), TODAY);
eq(d30Debt.finePart, 14, "daily30 capital fine on principal");
eq(d30Debt.moraPart, 70, "daily30 capital mora on principal");

/* INSTALLMENT_FIXED: stored interest only; interest-free zeroes it */
const fixed = Object.assign({}, monthly, { billingCycle: "INSTALLMENT_FIXED" });
eq(cfInstallmentDebt(fixed, inst(1, 700, 0, "2027-01-04"), TODAY).interest, 0, "fixed never recalculates interest");
eq(
  cfInstallmentDebt(Object.assign({}, fixed, { interestFreeInstallment: true }), inst(1, 700, 210, "2027-01-04"), TODAY)
    .interest,
  0,
  "interest-free installment"
);

/* capital-only recovery and frozen unification */
eq(
  cfInstallmentDebt(Object.assign({}, monthly, { capitalOnlyRecovery: true }), example[0], TODAY).total,
  700,
  "capital-only is principal only"
);
eq(
  cfInstallmentDebt(
    Object.assign({}, monthly, { policiesSnapshot: { normalUnificationFrozen: true } }),
    inst(1, 700, 210, "2026-12-04", { lateFeeAccrued: 33 }),
    TODAY
  ).total,
  943,
  "frozen unification uses stored balances"
);

/* active offer: caps the receipt, never lowers the contract total, and the
   installment does not count as late */
const offerInst = inst(1, 700, 210, "2026-12-04", {
  paymentOfferStatus: "ACTIVE",
  paymentOfferType: "SETTLEMENT",
  paymentOfferValidUntil: "2026-12-20",
  paymentOfferAmount: 950,
});
eq(cfOffer(offerInst, TODAY).active, true, "offer active");
eq(cfReceiveCap(monthly, offerInst, TODAY), 950, "receive suggestion = offer amount");
const offerSummary = cfContractSummary(monthly, [offerInst], null, TODAY);
eq(offerSummary.total, 1019.2, "offer does not lower contract total");
eq(offerSummary.classification, "EM_DIA", "offer installment is not late");
eq(
  cfOffer(Object.assign({}, offerInst, { paymentOfferValidUntil: "2026-12-13" }), TODAY).active,
  false,
  "expired offer"
);
eq(
  cfReceiveCap(monthly, Object.assign({}, offerInst, { paymentOfferValidUntil: "2026-12-13" }), TODAY),
  1019.2,
  "expired offer falls back to debt"
);

/* agreement: 1%/day over the remainder; classification by its schedule */
const agreement = {
  id: "a1",
  loanId: "c1",
  status: "ATIVO",
  installments: [
    {
      id: "a1p1",
      agreementId: "a1",
      number: 1,
      dueDate: "2026-12-04",
      amount: 500,
      paidAmount: 100,
      status: "PENDING",
    },
    { id: "a1p2", agreementId: "a1", number: 2, dueDate: "2027-01-04", amount: 500, paidAmount: 0, status: "PENDING" },
  ],
};
const agrSummary = cfContractSummary(Object.assign({}, monthly, { status: "RENEGOCIADO" }), example, agreement, TODAY);
eq(agrSummary.total, 940, "agreement balance 400+40 charges + 500");
eq(agrSummary.classification, "ATRASADO", "agreement late classification");
eq(agrSummary.nextDue, "2026-12-04", "agreement next due");
const agrOnTime = cfContractSummary(
  Object.assign({}, monthly, { status: "RENEGOCIADO" }),
  example,
  Object.assign({}, agreement, {
    installments: [
      {
        id: "a1p1",
        agreementId: "a1",
        number: 1,
        dueDate: "2027-01-04",
        amount: 500,
        paidAmount: 0,
        status: "PENDING",
      },
    ],
  }),
  TODAY
);
eq(agrOnTime.classification, "RENEGOCIADO", "agreement on time is renegotiated");
eq(
  cfContractSummary(Object.assign({}, monthly, { status: "RENEGOCIADO" }), example, null, TODAY).total,
  0,
  "renegotiated without agreement is zero"
);

/* settled / archived / residue */
eq(
  cfContractSummary(Object.assign({}, monthly, { status: "QUITADO" }), example, null, TODAY).classification,
  "QUITADO",
  "settled status"
);
eq(
  cfContractSummary(Object.assign({}, monthly, { isArchived: true }), example, null, TODAY).classification,
  "ARQUIVADO",
  "archived first"
);
eq(
  cfContractSummary(monthly, [inst(1, 0.04, 0, "2026-12-04")], null, TODAY).classification,
  "QUITADO",
  "residue <= 0,05"
);
eq(
  cfContractSummary(monthly, [inst(1, 700, 210, "2026-12-04", { status: "CANCELADO" })], null, TODAY).total,
  0,
  "cancelled installment ignored (next due included it before)"
);

/* dates: Manaus civil today; invalid is never today */
eq(cfTodayManaus(new Date("2026-12-14T02:30:00Z")), "2026-12-13", "Manaus is UTC-4");
eq(cfTodayManaus(new Date("2026-12-14T05:00:00Z")), "2026-12-14", "Manaus morning");
eq(cfIsoDate("2026-02-30"), "", "invalid calendar date");
eq(cfIsoDate(""), "", "missing date");
eq(cfIsoDate("2026-12-04T10:00:00Z"), "2026-12-04", "timestamp date part");

/* --- review round 14/12 (PR #5): P2.3 offer x date, P3.4/5/6/9 --- */

/* P2.3: offer valid until 20/12 does not allow a payment dated after it,
   even though it is still active today (CapitalFlow: validUntil >= date) */
const activeOffer = cfOffer(offerInst, TODAY);
eq(cfOfferAllowsDate(activeOffer, "2026-12-20"), true, "offer allows payment on validity day");
eq(cfOfferAllowsDate(activeOffer, "2026-12-21"), false, "offer blocks payment after validity");
eq(cfOfferAllowsDate(activeOffer, TODAY), true, "offer allows payment today");
eq(cfOfferAllowsDate({ active: false }, "2027-01-01"), true, "no offer, no date block");
eq(cfOfferAllowsDate(activeOffer, ""), false, "offer blocks missing payment date");

/* P3.4: archived is zero like settled, not just closed */
const archivedSummary = cfContractSummary(Object.assign({}, monthly, { isArchived: true }), example, null, TODAY);
eq(archivedSummary.total, 0, "archived total is zero");
eq(archivedSummary.principal, 0, "archived principal is zero");
eq(archivedSummary.lateFee, 0, "archived charges are zero");
eq(archivedSummary.dueAmt, 0, "archived due amount is zero");
eq(archivedSummary.open, false, "archived is closed");
eq(cfContractSummary(Object.assign({}, monthly, { status: "QUITADO" }), example, null, TODAY).total, 0, "settled zero");
eq(
  cfContractSummary(Object.assign({}, monthly, { status: "ARQUIVADO" }), example, null, TODAY).total,
  0,
  "archived-by-status total is zero"
);

/* P3.6: first-positive rates (interest_rate=0, juros_mensal_percent=30 -> 30) */
eq(cfFirstPositive([0, 30, null]), 30, "first positive wins over zero");
eq(cfFirstPositive([25, 30]), 25, "first positive keeps order");
eq(cfFirstPositive([0, 0]), 0, "all zero stays zero");
eq(cfFirstPositive(["2", null]), 2, "numeric strings coerce");

/* P3.9: one bucket/totals source for screen infos and summaries alike;
   loanInfo gross total must never replace the balance */
eq(cfBucket({ open: true, cfClass: "CRITICO", nextDue: "2026-11-14" }, TODAY, "2026-12-21"), "late", "bucket critico");
eq(cfBucket({ open: true, cfClass: "EM_DIA", nextDue: "2026-12-20" }, TODAY, "2026-12-21"), "soon", "bucket soon");
eq(cfBucket({ open: true, nextDue: "2026-12-10" }, TODAY, "2026-12-21"), "late", "bucket local late");
eq(cfBucket({ open: false, cfClass: "ATRASADO" }, TODAY, "2026-12-21"), "done", "bucket closed");
const infoTotals = cfTotals(
  [
    { open: true, cfClass: "ATRASADO", nextDue: "2026-12-04", total: 9999, left: 2475.2 },
    { open: true, cfClass: "EM_DIA", nextDue: "2026-12-20", total: 130, left: 130 },
    { open: true, nextDue: "2026-12-10", total: 500, left: 200 },
  ],
  TODAY
);
eq(infoTotals.lateTotal, 2675.2, "totals use balance, not gross total");
eq(infoTotals.lateCount, 2, "totals late count mixes cf and local");
eq(infoTotals.soonTotal, 130, "totals soon sum");
eq(infoTotals.openTotal, 2805.2, "totals open sum");

/* P3.5: metadata is one atomic key; quota failure touches nothing */
const fakeStorage = seed => {
  const data = Object.assign({}, seed || {});
  return {
    data,
    getItem: k => (k in data ? data[k] : null),
    setItem: (k, v) => {
      data[k] = String(v);
    },
    removeItem: k => delete data[k],
  };
};
const store = fakeStorage({ [CF_META_KEYS.contracts]: "old", [CF_META_KEYS.installments]: "old" });
eq(cfStoreMeta(store, { contracts: [{ id: "c1" }], installments: [], agreements: [] }), true, "atomic store ok");
eq(JSON.parse(store.data[CF_META_KEYS.meta]).contracts[0].id, "c1", "atomic store payload");
eq(CF_META_KEYS.contracts in store.data, false, "legacy keys removed after atomic write");
const quotaStore = fakeStorage({ [CF_META_KEYS.contracts]: "old-contracts", [CF_META_KEYS.meta]: "old-meta" });
quotaStore.setItem = () => {
  throw new Error("QuotaExceededError");
};
eq(cfStoreMeta(quotaStore, { contracts: [{ id: "new" }], installments: [], agreements: [] }), false, "quota fails");
eq(quotaStore.data[CF_META_KEYS.contracts], "old-contracts", "quota failure leaves legacy snapshot whole");
eq(quotaStore.data[CF_META_KEYS.meta], "old-meta", "quota failure leaves previous snapshot whole");

/* Unified child contracts (CapitalFlow isUnifiedChildLoan parity): absorbed
   contracts must stay closed/zeroed even if their status wasn't changed or an
   old active agreement row still exists, while the main unified contract stays open */
for (const marker of [
  "[UNIFICADO EM a1b2c3d4]",
  "[LEGADO_PARCELAMENTO:a1b2c3d4;STATUS_ANTERIOR:ATIVO] Contrato unificado no parcelamento a1b2c3d4.",
  "[LEGADO_UNIFICACAO_NORMAL:a1b2c3d4] Contrato unificado no contrato principal.",
  "[UNIFICADO_COM_JUROS:a1b2c3d4] Contrato somado ao contrato principal.",
  "Contrato migrado para a unificação a1b2c3d4",
]) {
  const child = {
    id: "child-1",
    billingCycle: "MONTHLY",
    status: "ATIVO",
    isArchived: false,
    principal: 500,
    interestRate: 20,
    notes: marker,
  };
  const childInsts = [
    {
      id: "ci1",
      loanId: "child-1",
      dueDate: "2026-12-04",
      principalRemaining: 500,
      interestRemaining: 100,
      status: "PENDING",
    },
  ];
  const staleAg = {
    id: "ag-old",
    loanId: "child-1",
    status: "ACTIVE",
    installments: [{ id: "ai1", dueDate: "2026-12-04", amount: 600, paidAmount: 0, status: "PENDING" }],
  };
  eq(cfIsUnifiedChild(child), true, "unified child marker detected: " + marker.slice(0, 24));
  const sum = cfContractSummary(child, childInsts, staleAg, TODAY);
  eq(sum.open, false, "unified child is not open: " + marker.slice(0, 24));
  eq(sum.total, 0, "unified child total is zero: " + marker.slice(0, 24));
  eq(sum.agreementActive, false, "unified child ignores stale agreement: " + marker.slice(0, 24));
  eq(
    cfScheduleRows(child, childInsts, staleAg, TODAY).rows.some(r => r.collectible),
    false,
    "unified child has no collectible rows: " + marker.slice(0, 24)
  );
}
const mainUnified = {
  id: "main-1",
  billingCycle: "MONTHLY",
  status: "PENDING",
  isArchived: false,
  principal: 1500,
  interestRate: 20,
  notes: "[UNIFICACAO_JUROS_NORMAIS] 3 contrato(s) somados; cobranca normal mantida.",
};
const mainInsts = [
  {
    id: "mi1",
    loanId: "main-1",
    dueDate: "2027-01-04",
    principalRemaining: 1500,
    interestRemaining: 300,
    status: "PENDING",
  },
];
eq(cfIsUnifiedChild(mainUnified), false, "main unified contract is not treated as child");
eq(cfContractSummary(mainUnified, mainInsts, null, TODAY).open, true, "main unified contract stays open");

const recurringDebt = { principal: 1000, interest: 200, lateFee: 50 };
const decision = (amount, cycle, action) => cfReceiptDecision(amount, recurringDebt, cycle, action);
eq(decision(1250, "MONTHLY").operationType, "KEEP_PENDING", "full receipt");
eq(decision(200, "MONTHLY").operationType, "RENEW_KEEP_PENDING", "monthly interest renews with charges pending");
eq(decision(200, "WEEKLY").operationType, "KEEP_PENDING", "weekly charges remain pending");
eq(decision(100, "MONTHLY").needsBusinessChoice, true, "insufficient interest requires explicit choice");
eq(decision(100, "MONTHLY", "CAPITALIZE_REMAINDER").operationType, "CAPITALIZE_RENEWAL", "capitalize");
eq(decision(100, "MONTHLY", "RENEW_WITH_DISCOUNT").operationType, "DISCOUNT_RENEWAL", "renew with discount");
eq(decision(100, "MONTHLY", "KEEP_REMAINDER_PENDING").operationType, "KEEP_PENDING", "keep pending");
eq(decision(100, "INSTALLMENT_FIXED").operationType, "KEEP_PENDING", "fixed installment never renews");
eq(
  cfReceiptDecision(100, { principal: 1000, interest: 0, lateFee: 0 }, "MONTHLY").operationType,
  "PRINCIPAL_REDUCTION",
  "principal only"
);

console.log("cf-parity.unit: " + checks + " checks passed");
