/*
 * cf-engine.js — CapitalFlow parity engine (pure, no DOM).
 *
 * SimpleCapital is the same debt as CapitalFlow in a simpler layout: every
 * value, status and due date of a synced contract comes from here, ported
 * from CapitalFlow origin/main 03a7aead:
 *   domain/finance/calculations.ts   (calculateTotalDue, balances, paid rules)
 *   domain/finance/lateFeePolicy.ts  (recurring fine + daily mora)
 *   domain/finance/modalities/*      (per-modality interest/charges)
 *   domain/finance/displayedBalance.ts (MONTHLY recorded-partial / renewal)
 *   utils/loanFilterResolver.ts      (ARQUIVADO/QUITADO/CRITICO/ATRASADO/
 *                                     RENEGOCIADO/EM_DIA classification)
 *   services/paymentOffers.service.ts (active payment offer rule)
 *
 * Inputs are the normalized shapes cached by supabase.js (camelCase); raw
 * snake_case rows are also accepted field by field. Money is round2
 * half-up per component, the zero threshold is 0.05, and "today" for debt
 * purposes is the civil date in America/Manaus, never the device date.
 * Deliberately NOT ported: ledger reconciliation deltas
 * (getLoanPrincipal/InterestReconciliationDelta) and the client-group
 * badge, which in CapitalFlow sums stored balances without recalculating.
 */
"use strict";

const CF_ZERO = 0.05;
const CF_PAID_STATUSES = ["PAID", "PAGO", "QUITADO", "QUITADA", "FINALIZADO"];
const CF_META_KEYS = {
  contracts: "sc_cf_contratos",
  installments: "sc_cf_parcelas",
  agreements: "sc_cf_acordos",
};

/* round2 half-up, the CapitalFlow way: Math.round((n + EPSILON) * 100) / 100 */
function cfRound2(n) {
  const v = Number(n);
  if (!Number.isFinite(v)) return 0;
  return Math.round((v + Number.EPSILON) * 100) / 100 + 0;
}
function cfNum(v) {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
}
function cfPick(obj, names) {
  for (const name of names) {
    if (obj && obj[name] !== undefined && obj[name] !== null) return obj[name];
  }
  return undefined;
}
function cfStatus(v) {
  return String(v || "")
    .trim()
    .toUpperCase();
}

/* civil date (YYYY-MM-DD) in America/Manaus; `now` injectable for tests */
function cfTodayManaus(now) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/Manaus",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now || new Date());
  const get = type => (parts.find(p => p.type === type) || {}).value || "";
  return get("year") + "-" + get("month") + "-" + get("day");
}
/* strict date-only: an invalid/missing date is "", never today */
function cfIsoDate(v) {
  const m = String(v || "").match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return "";
  const y = Number(m[1]),
    mo = Number(m[2]),
    d = Number(m[3]);
  const dt = new Date(Date.UTC(y, mo - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== mo - 1 || dt.getUTCDate() !== d) return "";
  return m[1] + "-" + m[2] + "-" + m[3];
}
/* whole civil days from `due` to `ref` (positive = late); invalid due = 0 */
function cfDaysLate(due, ref) {
  const a = cfIsoDate(due),
    b = cfIsoDate(ref) || cfTodayManaus();
  if (!a) return 0;
  const ms = Date.parse(b + "T00:00:00Z") - Date.parse(a + "T00:00:00Z");
  return Math.round(ms / 864e5);
}
function cfAddDays(isoDate, days) {
  const base = cfIsoDate(isoDate);
  if (!base) return "";
  const dt = new Date(Date.parse(base + "T00:00:00Z") + days * 864e5);
  return dt.toISOString().slice(0, 10);
}

/* modality: official strategies, legacy fallbacks, unknown -> MONTHLY */
function cfModality(contract) {
  const raw = cfStatus(cfPick(contract, ["billingCycle", "billing_cycle", "modalidade"]));
  if (
    [
      "MONTHLY",
      "BIWEEKLY",
      "WEEKLY",
      "INSTALLMENT_FIXED",
      "DAILY_FREE",
      "DAILY_FIXED_TERM",
      "DAILY_30_INTEREST",
      "DAILY_30_CAPITAL",
    ].includes(raw)
  )
    return raw;
  if (raw === "DAILY_FIXED") return "DAILY_FREE";
  return "MONTHLY"; /* DAILY (legacy) and anything unknown */
}
function cfSnapshot(contract) {
  let snap = cfPick(contract, ["policiesSnapshot", "policies_snapshot"]);
  if (typeof snap === "string") {
    try {
      snap = JSON.parse(snap);
    } catch (e) {
      snap = null;
    }
  }
  return snap && typeof snap === "object" ? snap : {};
}
function cfFirstPositive(values) {
  const nums = values.map(v => Number(v)).filter(v => Number.isFinite(v));
  const positive = nums.find(v => v > 0);
  return positive !== undefined ? positive : nums.length ? nums[0] : 0;
}
/*
 * Rates in percent. Policy (fine/mora, DAILY_FREE interest): the snapshot
 * value when present, else the contract columns — calculateTotalDue builds
 * its policy exactly that way. The MONTHLY/WEEKLY/BIWEEKLY contracted
 * interest instead reads loan.interestRate, which the CapitalFlow adapter
 * resolves as first positive of columns then snapshot; kept separate here.
 */
function cfRates(contract) {
  const snap = cfSnapshot(contract);
  const colInterest = cfPick(contract, ["interestRate", "interest_rate", "juros_mensal_percent", "juros_aplicado"]);
  const colFine = cfPick(contract, ["finePercent", "fine_percent", "multa_percent"]);
  const colDaily = cfPick(contract, ["dailyInterestPercent", "daily_interest_percent", "mora_diaria_percent"]);
  return {
    interestRate: cfNum(
      snap.interestRate !== undefined && snap.interestRate !== null
        ? snap.interestRate
        : cfFirstPositive([colInterest, snap.interestRate])
    ),
    contractedInterestRate: cfFirstPositive([colInterest, snap.interestRate]),
    finePercent: cfNum(
      snap.finePercent !== undefined && snap.finePercent !== null
        ? snap.finePercent
        : cfFirstPositive([colFine, snap.finePercent])
    ),
    dailyInterestPercent: cfNum(
      snap.dailyInterestPercent !== undefined && snap.dailyInterestPercent !== null
        ? snap.dailyInterestPercent
        : cfFirstPositive([colDaily, snap.dailyInterestPercent])
    ),
  };
}
function cfCapitalOnly(contract) {
  const explicit = cfPick(contract, ["capitalOnlyRecovery", "capital_only_recovery"]);
  if (typeof explicit === "boolean") return explicit;
  return String((contract && contract.notes) || "").includes("[CAPITAL_ONLY_RECOVERY]");
}
function cfInterestFree(contract) {
  return (
    cfPick(contract, ["interestFreeInstallment", "interest_free_installment"]) === true ||
    cfSnapshot(contract).interestFreeInstallment === true
  );
}
function cfAgreementActive(agreement) {
  return !!agreement && ["ACTIVE", "ATIVO"].includes(cfStatus(agreement.status));
}
function cfIsAgreementInstallment(inst) {
  return !!(inst && cfPick(inst, ["agreementId", "acordo_id", "agreement_id"]));
}

/* isInstallmentPaid: paid status, renegotiated/cancelled, or balance <= 0.05 */
function cfIsPaidInstallment(inst, contractStatus) {
  if (!inst) return true;
  if (CF_PAID_STATUSES.includes(cfStatus(contractStatus))) return true;
  const status = cfStatus(inst.status);
  if (CF_PAID_STATUSES.includes(status) || status === "RENEGOCIADO" || status === "CANCELADO") return true;
  if (cfIsAgreementInstallment(inst)) {
    const amount = cfNum(cfPick(inst, ["amount", "valor", "valor_parcela"]));
    const paid = cfNum(cfPick(inst, ["paidAmount", "paid_amount", "valor_pago"]));
    return cfRound2(amount - paid) <= CF_ZERO;
  }
  const principal = cfPick(inst, ["principalRemaining", "principal_remaining"]);
  const interest = cfPick(inst, ["interestRemaining", "interest_remaining"]);
  const late = cfPick(inst, ["lateFeeAccrued", "late_fee_accrued"]);
  if (principal === undefined && interest === undefined && late === undefined) return CF_PAID_STATUSES.includes(status);
  return cfRound2(cfNum(principal) + cfNum(interest) + cfNum(late)) <= CF_ZERO;
}

/* active payment offer: ACTIVE, valid until >= today (Manaus), amount > 0.05 */
function cfOffer(inst, ref) {
  const todayRef = cfIsoDate(ref) || cfTodayManaus();
  const amount = cfRound2(cfNum(cfPick(inst, ["paymentOfferAmount", "payment_offer_amount"])));
  const validUntil = cfIsoDate(cfPick(inst, ["paymentOfferValidUntil", "payment_offer_valid_until"]));
  const type = cfStatus(cfPick(inst, ["paymentOfferType", "payment_offer_type"])) || "SETTLEMENT";
  const active =
    cfStatus(cfPick(inst, ["paymentOfferStatus", "payment_offer_status"])) === "ACTIVE" &&
    !!validUntil &&
    validUntil >= todayRef &&
    amount > CF_ZERO;
  return { active, amount, type, validUntil };
}

/* lateFeePolicy: fine repeats every started 30-day period; mora is daily */
function cfLateCharges(base, finePercent, dailyPercent, daysLate) {
  const days = Math.max(0, Math.floor(cfNum(daysLate)));
  if (days <= 0 || !(base > 0)) return { finePart: 0, moraPart: 0, lateFee: 0 };
  const periods = Math.ceil(days / 30);
  const finePart = finePercent ? cfRound2(base * (finePercent / 100) * periods) : 0;
  const moraPart = cfRound2(base * (dailyPercent / 100) * days);
  return { finePart, moraPart, lateFee: cfRound2(finePart + moraPart) };
}

function cfDueDate(inst) {
  return cfIsoDate(cfPick(inst, ["dueDate", "due_date", "data_vencimento"]));
}
function cfDebtResult(principal, interest, lateFee, finePart, moraPart, daysLate, extra) {
  const p = cfRound2(Math.max(0, cfNum(principal))),
    i = cfRound2(Math.max(0, cfNum(interest))),
    l = cfRound2(Math.max(0, cfNum(lateFee)));
  return Object.assign(
    {
      total: cfRound2(p + i + l),
      principal: p,
      interest: i,
      lateFee: l,
      /* the label CapitalFlow shows as JUROS: interest + charges */
      interestAndCharges: cfRound2(i + l),
      finePart: cfRound2(cfNum(finePart)),
      moraPart: cfRound2(cfNum(moraPart)),
      daysLate: Math.max(0, Math.floor(cfNum(daysLate))),
      recorded: false,
    },
    extra || {}
  );
}

/* agreement installment: remaining amount + 1%/day over the remainder */
function cfAgreementDebt(inst, ref, contractStatus) {
  const amount = cfNum(cfPick(inst, ["amount", "valor", "valor_parcela"]));
  const paid = cfNum(cfPick(inst, ["paidAmount", "paid_amount", "valor_pago"]));
  const principal = cfRound2(Math.max(0, amount - paid));
  const daysLate = Math.max(0, cfDaysLate(cfDueDate(inst), ref));
  const lateFee = cfIsPaidInstallment(inst, contractStatus) ? 0 : cfRound2(principal * 0.01 * daysLate);
  return cfDebtResult(principal, 0, lateFee, lateFee, 0, daysLate);
}

/* the modality calculation (financeDispatcher strategies), before display rules */
function cfModalityDebt(contract, inst, ref) {
  const modality = cfModality(contract);
  const rates = cfRates(contract);
  const daysLate = Math.max(0, cfDaysLate(cfDueDate(inst), ref));
  const principalRem = cfPick(inst, ["principalRemaining", "principal_remaining"]);
  const interestRem = cfNum(cfPick(inst, ["interestRemaining", "interest_remaining"]));

  if (modality === "DAILY_FREE") {
    /* no fine/mora: interest grows by round2(principal * (rate/30)%) a day */
    const principal = cfNum(principalRem !== undefined ? principalRem : cfPick(contract, ["principal"]));
    const dailyCost = cfRound2(principal * (rates.interestRate / 30 / 100));
    const accrued = daysLate > 0 ? cfRound2(daysLate * dailyCost) : 0;
    return cfDebtResult(principal, cfRound2(interestRem + accrued), 0, 0, 0, daysLate);
  }
  if (modality === "MONTHLY" || modality === "WEEKLY" || modality === "BIWEEKLY") {
    const principal = cfNum(principalRem !== undefined ? principalRem : cfPick(contract, ["principal"]));
    let interest = interestRem;
    const paidInterest = cfNum(cfPick(inst, ["paidInterest", "paid_interest"]));
    const contracted =
      principal > 0 && rates.contractedInterestRate > 0
        ? cfRound2(principal * (rates.contractedInterestRate / 100))
        : 0;
    if (interest <= CF_ZERO && paidInterest <= CF_ZERO && contracted > 0) interest = contracted;
    const base = cfRound2(cfRound2(Math.max(0, principal)) + cfRound2(Math.max(0, interest)));
    const charges = cfLateCharges(base, rates.finePercent, rates.dailyInterestPercent, daysLate);
    return cfDebtResult(principal, interest, charges.lateFee, charges.finePart, charges.moraPart, daysLate);
  }
  /* INSTALLMENT_FIXED / DAILY_FIXED_TERM / DAILY_30_*: interest is the stored
     interest_remaining, never recalculated from the rate */
  const principal = cfRound2(Math.max(0, cfNum(principalRem)));
  let interest = cfRound2(Math.max(0, interestRem));
  if (modality === "INSTALLMENT_FIXED" && cfInterestFree(contract)) interest = 0;
  const base = modality === "DAILY_30_CAPITAL" ? principal : cfRound2(principal + interest);
  const charges = cfLateCharges(base, rates.finePercent, rates.dailyInterestPercent, daysLate);
  return cfDebtResult(principal, interest, charges.lateFee, charges.finePart, charges.moraPart, daysLate);
}

/*
 * Displayed debt of one installment (getDisplayedInstallmentDebt):
 * capital-only -> agreement -> frozen unification -> modality, then the two
 * MONTHLY display exceptions. Stored late_fee_accrued is never added on top
 * of the recalculation (it is usually stale/zero and would double-count).
 */
function cfInstallmentDebt(contract, inst, ref, agreement) {
  const todayRef = cfIsoDate(ref) || cfTodayManaus();
  const daysLate = Math.max(0, cfDaysLate(cfDueDate(inst), todayRef));
  if (cfCapitalOnly(contract)) {
    return cfDebtResult(cfNum(cfPick(inst, ["principalRemaining", "principal_remaining"])), 0, 0, 0, 0, daysLate);
  }
  if (cfIsAgreementInstallment(inst)) return cfAgreementDebt(inst, todayRef, contract && contract.status);
  if (cfAgreementActive(agreement) && Array.isArray(agreement.installments) && agreement.installments.length) {
    /* calculateTotalDue on a contract with an active agreement answers with
       the first unpaid agreement installment */
    const target =
      agreement.installments.find(i => !cfIsPaidInstallment(i, contract && contract.status)) ||
      agreement.installments[0];
    return cfAgreementDebt(target, todayRef, contract && contract.status);
  }
  if (cfSnapshot(contract).normalUnificationFrozen) {
    return cfDebtResult(
      cfNum(cfPick(inst, ["principalRemaining", "principal_remaining"])),
      cfNum(cfPick(inst, ["interestRemaining", "interest_remaining"])),
      cfNum(cfPick(inst, ["lateFeeAccrued", "late_fee_accrued"])),
      0,
      0,
      daysLate
    );
  }
  const estimated = cfModalityDebt(contract, inst, todayRef);
  const rawModality = cfStatus(cfPick(contract, ["billingCycle", "billing_cycle", "modalidade"]));
  if (rawModality !== "MONTHLY" || cfIsPaidInstallment(inst, contract && contract.status)) return estimated;

  const paidTotal = cfPick(inst, ["paidTotal", "paid_total"]);
  const lastPayment = cfIsoDate(cfPick(inst, ["lastPaymentDate", "last_payment_date"]));
  const due = cfDueDate(inst);
  const storedPrincipal = cfNum(cfPick(inst, ["principalRemaining", "principal_remaining"]));
  const storedInterest = cfNum(cfPick(inst, ["interestRemaining", "interest_remaining"]));
  const storedLate = cfNum(cfPick(inst, ["lateFeeAccrued", "late_fee_accrued"]));
  const anyPaidPart = [
    "paidPrincipal",
    "paid_principal",
    "paidInterest",
    "paid_interest",
    "paidLateFee",
    "paid_late_fee",
  ].some(name => cfNum(inst && inst[name]) > 0.005);
  const recordedPartial = cfNum(paidTotal) > 0.005 && anyPaidPart && !(lastPayment && due && lastPayment < due);
  if (recordedPartial) {
    /* a recorded partial: re-running the whole overdue period would charge
       the already-paid fees again, so the stored balances are the debt */
    return cfDebtResult(storedPrincipal, storedInterest, storedLate, 0, 0, daysLate, { recorded: true });
  }
  if (lastPayment && due && lastPayment < due && storedLate > estimated.lateFee) {
    /* monthly renewal: the server keeps the unpaid fine in late_fee_accrued
       and charges the greater of it and the current-cycle recalculation */
    return cfDebtResult(estimated.principal, estimated.interest, storedLate, 0, 0, daysLate);
  }
  return estimated;
}

/* what Receber suggests and caps at: active offer amount, else the debt */
function cfReceiveCap(contract, inst, ref, agreement) {
  const offer = cfOffer(inst, ref);
  if (offer.active && !cfIsAgreementInstallment(inst)) return offer.amount;
  return cfInstallmentDebt(contract, inst, ref, agreement).total;
}

/* allocation order of a receipt: interest -> charges -> capital */
function cfAllocate(amount, debt) {
  let remaining = cfRound2(Math.max(0, cfNum(amount)));
  const interest = cfRound2(Math.min(remaining, Math.max(0, cfNum(debt && debt.interest))));
  remaining = cfRound2(remaining - interest);
  const lateFee = cfRound2(Math.min(remaining, Math.max(0, cfNum(debt && debt.lateFee))));
  remaining = cfRound2(remaining - lateFee);
  const principal = cfRound2(Math.min(remaining, Math.max(0, cfNum(debt && debt.principal))));
  remaining = cfRound2(remaining - principal);
  return { interest, lateFee, principal, excess: cfRound2(Math.max(0, remaining)) };
}

function cfSettledByStatus(contract, agreement) {
  const status = cfStatus(contract && contract.status);
  if (CF_PAID_STATUSES.includes(status) || status === "CANCELADO" || status === "ENCERRADO") return true;
  return status === "RENEGOCIADO" && !cfAgreementActive(agreement);
}

/*
 * Contract summary: balance, classification, next due, days late.
 * Balance is the sum of the displayed debt of unpaid installments (the
 * agreement schedule when an agreement is active); settled/cancelled/
 * renegotiated-without-agreement contracts are zero. A payment offer never
 * lowers the contract total, only the chargeable amount of its installment.
 */
function cfContractSummary(contract, installments, agreement, ref) {
  const todayRef = cfIsoDate(ref) || cfTodayManaus();
  const insts = Array.isArray(installments) ? installments : [];
  const agreementActive = cfAgreementActive(agreement);
  const status = contract && contract.status;
  const archived =
    !!(contract && (contract.isArchived || contract.is_archived)) ||
    ["ARQUIVADO", "ARCHIVED"].includes(cfStatus(status));
  const agreementFinalized = !!agreement && ["PAID", "PAGO", "FINALIZADO"].includes(cfStatus(agreement.status));
  const settled = cfSettledByStatus(contract, agreement) || agreementFinalized;

  const schedule = agreementActive && Array.isArray(agreement.installments) ? agreement.installments : insts;
  const rows = schedule.map(inst => {
    const paid = cfIsPaidInstallment(inst, status);
    const debt = settled
      ? cfDebtResult(0, 0, 0, 0, 0, Math.max(0, cfDaysLate(cfDueDate(inst), todayRef)))
      : agreementActive
        ? cfAgreementDebt(inst, todayRef, status)
        : cfInstallmentDebt(contract, inst, todayRef, null);
    return { inst, paid, due: cfDueDate(inst), debt, offer: cfOffer(inst, todayRef) };
  });
  const openRows = rows.filter(
    r => !r.paid && !["RENEGOCIADO", "CANCELADO"].includes(cfStatus(r.inst && r.inst.status))
  );
  const sum = key => cfRound2(openRows.reduce((s, r) => s + cfNum(r.debt[key]), 0));
  const total = settled ? 0 : sum("total");
  const principal = settled ? 0 : sum("principal");
  const interest = settled ? 0 : sum("interest");
  const lateFee = settled ? 0 : sum("lateFee");

  const paidTotal = cfRound2(
    schedule.reduce(
      (s, inst) =>
        s +
        cfNum(
          agreementActive
            ? cfPick(inst, ["paidAmount", "paid_amount", "valor_pago"])
            : cfPick(inst, ["paidTotal", "paid_total"])
        ),
      0
    )
  );
  const nextDue =
    openRows
      .map(r => r.due)
      .filter(Boolean)
      .sort()[0] || "";
  const dueBy = nextDue && nextDue > todayRef ? nextDue : todayRef;
  const dueAmt = cfRound2(openRows.filter(r => r.due && r.due <= dueBy).reduce((s, r) => s + r.debt.total, 0));
  /* delay ignores installments under a valid payment offer (normal contracts) */
  const daysLate = openRows.reduce((max, r) => {
    if (!agreementActive && r.offer.active) return max;
    return Math.max(max, cfDaysLate(r.due, todayRef));
  }, 0);

  let classification;
  const allPaid = !agreementActive && insts.length > 0 && insts.every(i => cfIsPaidInstallment(i, status));
  if (archived) classification = "ARQUIVADO";
  else if (["QUITADO", "PAGO", "PAID"].includes(cfStatus(status)) || allPaid || total <= CF_ZERO || agreementFinalized)
    classification = "QUITADO";
  else if (agreementActive) classification = daysLate >= 30 ? "CRITICO" : daysLate > 0 ? "ATRASADO" : "RENEGOCIADO";
  else classification = daysLate >= 30 ? "CRITICO" : daysLate > 0 ? "ATRASADO" : "EM_DIA";

  return {
    total,
    principal,
    interest,
    lateFee,
    interestAndCharges: cfRound2(interest + lateFee),
    paidTotal,
    classification,
    daysLate: Math.max(0, daysLate),
    nextDue,
    dueAmt,
    open: classification !== "QUITADO" && classification !== "ARQUIVADO" && total > CF_ZERO,
    agreementActive,
    rows,
    openRows,
  };
}

/*
 * Capital-tab totals over contract summaries. "Em atraso" is the sum of the
 * full balance of ATRASADO + CRITICO contracts (CapitalFlow has no such
 * card; this is the derivation), "Vence 7d" the balance of open contracts
 * whose next due date falls in [today, today+7] and are not late.
 */
function cfTotals(summaries, ref) {
  const todayRef = cfIsoDate(ref) || cfTodayManaus();
  const weekCut = cfAddDays(todayRef, 7);
  const open = (summaries || []).filter(s => s && s.open);
  const late = open.filter(s => s.classification === "ATRASADO" || s.classification === "CRITICO");
  const soon = open.filter(s => !late.includes(s) && s.nextDue && s.nextDue >= todayRef && s.nextDue <= weekCut);
  const sum = list => cfRound2(list.reduce((sumAcc, s) => sumAcc + cfNum(s.total), 0));
  return {
    openTotal: sum(open),
    openCount: open.length,
    lateTotal: sum(late),
    lateCount: late.length,
    soonTotal: sum(soon),
    soonCount: soon.length,
  };
}

/* ---- synced metadata cache (written by supabase.js, read by loanInfo) ---- */
let CF_META_CACHE = { raw: "", value: null };
/* the cache only changes on pull/logout; supabase.js invalidates it there,
   so loanInfo does not re-read localStorage on every row */
function cfInvalidateMetaCache() {
  CF_META_CACHE = { raw: "", value: null };
}
function cfLoadMeta() {
  if (CF_META_CACHE.value) return CF_META_CACHE.value;
  if (typeof localStorage === "undefined") return null;
  let rawContracts = "",
    rawInstallments = "",
    rawAgreements = "";
  try {
    rawContracts = localStorage.getItem(CF_META_KEYS.contracts) || "";
    rawInstallments = localStorage.getItem(CF_META_KEYS.installments) || "";
    rawAgreements = localStorage.getItem(CF_META_KEYS.agreements) || "";
  } catch (e) {
    return null;
  }
  const raw = rawContracts + "|" + rawInstallments + "|" + rawAgreements;
  if (CF_META_CACHE.raw === raw) return CF_META_CACHE.value;
  const parse = text => {
    try {
      const value = text ? JSON.parse(text) : null;
      return Array.isArray(value) ? value : value && Array.isArray(value.rows) ? value.rows : [];
    } catch (e) {
      return [];
    }
  };
  const contracts = new Map(
    parse(rawContracts)
      .filter(c => c && c.id)
      .map(c => [c.id, c])
  );
  const installmentsByLoan = new Map();
  parse(rawInstallments).forEach(inst => {
    if (!inst || !inst.loanId) return;
    if (!installmentsByLoan.has(inst.loanId)) installmentsByLoan.set(inst.loanId, []);
    installmentsByLoan.get(inst.loanId).push(inst);
  });
  const agreementsByLoan = new Map();
  parse(rawAgreements).forEach(agreement => {
    if (!agreement || !agreement.loanId) return;
    const current = agreementsByLoan.get(agreement.loanId);
    /* keep the active agreement; otherwise the most recent one */
    if (
      !current ||
      (cfAgreementActive(agreement) && !cfAgreementActive(current)) ||
      String(agreement.createdAt || "") > String(current.createdAt || "")
    )
      agreementsByLoan.set(agreement.loanId, agreement);
  });
  const value = { contracts, installmentsByLoan, agreementsByLoan };
  CF_META_CACHE = { raw, value };
  return value;
}
/* summary for a synced loan id ("cf-loan-<uuid>"), or null without metadata */
function cfSummaryForLoan(loanId, ref) {
  if (!String(loanId || "").startsWith("cf-loan-")) return null;
  const meta = cfLoadMeta();
  if (!meta) return null;
  const cfId = String(loanId).slice("cf-loan-".length);
  const contract = meta.contracts.get(cfId);
  if (!contract) return null;
  const summary = cfContractSummary(
    contract,
    meta.installmentsByLoan.get(cfId) || [],
    meta.agreementsByLoan.get(cfId) || null,
    ref
  );
  summary.contract = contract;
  summary.cfId = cfId;
  return summary;
}

if (typeof module !== "undefined" && module.exports) {
  module.exports = {
    CF_ZERO,
    CF_META_KEYS,
    cfRound2,
    cfTodayManaus,
    cfIsoDate,
    cfDaysLate,
    cfAddDays,
    cfModality,
    cfRates,
    cfCapitalOnly,
    cfAgreementActive,
    cfIsPaidInstallment,
    cfOffer,
    cfLateCharges,
    cfAgreementDebt,
    cfInstallmentDebt,
    cfReceiveCap,
    cfAllocate,
    cfContractSummary,
    cfTotals,
  };
}
