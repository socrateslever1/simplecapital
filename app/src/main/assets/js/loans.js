/*
 * loans.js — Loans (you borrowed) and lendings (you lent). A loan is one or more draws (principal entries, each with an
 * optional due date) minus payments; paid / left / status are always derived in loanInfo().
 */
"use strict";

const loan = id => S.loans.find(l => l.id === id);
/* Prazo extra (14/12/2026): situação do contrato CapitalFlow (contratos.prazo_extra_* no Supabase, fonte
   única). Aqui mora só o cache do sync em l.extraTerm, sobrescrito a cada ressync; escrita só pela RPC
   set_contract_extra_term_v1 / cancel_contract_extra_term_v1 (supabase.js). Por padrão NÃO congela nada:
   juros, multa e mora continuam correndo, só para de alertar/cobrar até a data. Com freeze, o banco guarda
   o snapshot do total devido na concessão (frozenAmount) e quitar enquanto vigente honra esse valor;
   expirando sem quitar, os encargos voltam a contar normalmente. Nenhum cálculo local muda. */
function extraTermOf(l) {
  const et = l && l.extraTerm;
  if (!et || typeof et !== "object" || !/^\d{4}-\d{2}-\d{2}$/.test(String(et.until || ""))) return null;
  return {
    until: String(et.until),
    freeze: et.freeze === true,
    frozenAmount:
      et.frozenAmount === null || et.frozenAmount === undefined || et.frozenAmount === ""
        ? null
        : Number.isFinite(Number(et.frozenAmount))
          ? rnd(Number(et.frozenAmount))
          : null,
    note: String(et.note || ""),
    remaining:
      et.remaining === null || et.remaining === undefined || et.remaining === ""
        ? null
        : Number.isFinite(Number(et.remaining))
          ? rnd(Number(et.remaining))
          : null,
    createdAt: String(et.createdAt || ""),
    createdBy: String(et.createdBy || ""),
    updatedAt: String(et.updatedAt || ""),
  };
}
const extraTermActive = l => {
  const et = extraTermOf(l);
  return !!et && et.until >= todayManaus(); // vigência pela data de negócio (America/Manaus), igual à RPC
};
/* "Prazo extra até 15/01" (+ valor congelado, quando congelou): selo da linha e da ficha */
function extraTermLabel(l, i) {
  const et = extraTermOf(l);
  if (!et) return "";
  const ddmm = et.until.slice(8, 10) + "/" + et.until.slice(5, 7);
  let out = "Prazo extra até " + ddmm;
  if (et.freeze && et.remaining !== null)
    out += " · congelado " + hideFig(money(et.remaining, (i && i.cur) || "BRL"), "loan:" + l.id) + " restantes";
  else if (et.freeze && et.frozenAmount !== null)
    out += " · congelado na concessão " + hideFig(money(et.frozenAmount, (i && i.cur) || "BRL"), "loan:" + l.id);
  return out;
}
/* each loan's entries (draws and payments), found in one pass over S.txns and kept while it stays the same list: an
   entry added or removed changes its length, a deletion makes a new list, and amounts are read from the entries live */
let LOANIX = null;
function loanEntries(id) {
  if (!LOANIX || LOANIX.list !== S.txns || LOANIX.n !== S.txns.length) {
    const m = new Map();
    S.txns.forEach(t => {
      if (t.type !== "loan") return;
      if (!m.has(t.loan)) m.set(t.loan, []);
      m.get(t.loan).push(t);
    });
    LOANIX = { list: S.txns, n: S.txns.length, m };
  }
  return LOANIX.m.get(id) || [];
}
/* paid so far, what is left and the status; everything is derived from the loan's entries */
/* a loan/lending is one or more "draws" (principal entries), each with its own amount, date and optional due date. A
   lend's transfer charge (a principal entry linked to its draw, feeOf ↔ feeId) is part of that draw, never a draw of
   its own. Each draw owes its money (its amount + that charge) and its amount on top (onTop: a lend's extra, a borrow's
   charges). Payments, oldest first, go to the draws made by their day, due soonest first (draws without a due date
   last, oldest first); within a draw to its amount, then its charge, then its amount on top, so the amount on top is
   the last money paid back on it. rem[id] is what is still out of each draw (money and top), nextDue the earliest due
   date still unpaid, dueAmt what is due by then (or by today); money / top and moneyLeft / topLeft the loan's, and
   topPaid[payment id] the amount on top each payment covered (income on a lending, spending on a loan: loanParts()),
   topOn the same by day, [payment, day, amount, draw]: the payment's day, or the draw's when credit from an earlier
   payment covers a later draw (nothing is earned or owed on top before the draw). unpaid is everything still owed.
   Written off or forgiven, left is the money still unpaid (the top still unpaid is let go), and a lending's
   feeLeft[draw id] its transfer charge still unpaid (spending, on the draw's day). A loan with no transfer
   charge and no onTop (every loan before data version 8) gives exactly what version 7 gave (tests/e2e/45-charges.js). */
function loanInfo(l) {
  if (l.payable) return cfPayableInfo(l, cfTodayManaus());
  const mine = loanEntries(l.id),
    fee = {}; // draw id -> its transfer charge
  mine.forEach(t => {
    const a = t.principal && !t.feeOf ? addOnOf(t) : null;
    if (a && a.type === "loan" && a.principal && a.loan === l.id) fee[t.id] = a;
  });
  const fees = new Set(Object.values(fee));
  const draws = mine.filter(t => t.principal && !fees.has(t)).sort(byOldest);
  const pays = mine.filter(t => !t.principal);
  const newest = draws[draws.length - 1],
    a = acc(newest ? newest.account : l.account),
    cur = a ? a.currency : S.settings.cur,
    /* what's left, none when it shows as nothing (a third of a cent, after paying the $33.33 shown of $33.333) */
    owed = n => (shown(n, cur) > 0 ? rnd(n) : 0);
  const mon = {},
    top = {};
  draws.forEach(t => {
    mon[t.id] = fee[t.id] ? rnd(t.amount + fee[t.id].amount) : t.amount;
    top[t.id] = t.onTop || 0;
  });
  const sum = m => draws.reduce((s, t) => s + m[t.id], 0),
    total = rnd(draws.reduce((s, t) => s + mon[t.id] + top[t.id], 0)),
    paid = rnd(pays.reduce((s, t) => s + t.amount, 0)),
    all = owed(total - paid);
  const order = draws.slice().sort((x, y) => (x.due ? (y.due ? cmpDay(x.due, y.due) : -1) : y.due ? 1 : 0)),
    mRem = { ...mon },
    tRem = { ...top },
    topPaid = {},
    topOn = [],
    from = []; // the money not yet shared out: [payment, amount], oldest first
  /* n of the money in `from`, oldest first; what covers draw t's amount on top (onTop) is counted on its payment, on
     the later of the payment's day and the draw's */
  const use = (n, t, onTop) => {
    while (n > 0 && from.length) {
      const f = from[0],
        x = Math.min(f[1], n);
      f[1] = rnd(f[1] - x);
      n = rnd(n - x);
      if (onTop && x > 0) {
        const p = f[0],
          day = p.date > t.date ? p.date : t.date,
          last = topOn[topOn.length - 1];
        topPaid[p.id] = rnd((topPaid[p.id] || 0) + x);
        if (last && last[0] === p && last[1] === day) last[2] = rnd(last[2] + x);
        else topOn.push([p, day, x, t]);
      }
      if (f[1] <= 0) from.shift();
    }
  };
  /* a payment goes to the draws made by its day, due soonest first: never to one lent or borrowed after it, whose
     due date would otherwise vanish; anything over is credit, for the draws that came later */
  const take = (by, n) => {
    for (const t of order) {
      if (n <= 0) break;
      if (by && t.date > by) continue;
      const x = Math.min(tRem[t.id] ? rnd(mRem[t.id] + tRem[t.id]) : mRem[t.id], n),
        xm = Math.min(mRem[t.id], x),
        xt = rnd(x - xm);
      mRem[t.id] = rnd(mRem[t.id] - xm);
      tRem[t.id] = rnd(tRem[t.id] - xt);
      use(xm, t, false);
      use(xt, t, true);
      n = rnd(n - x);
    }
    return n;
  };
  let credit = 0;
  pays
    .slice()
    .sort(byOldest)
    .forEach(p => {
      from.push([p, p.amount]);
      credit = take(p.date, rnd(credit + p.amount));
    });
  take("", credit);
  const rem = {};
  draws.forEach(t => (rem[t.id] = owed(mRem[t.id] + tRem[t.id])));
  const owing = order.filter(t => rem[t.id] > 0),
    dueDraw = owing.find(t => t.due) || null,
    nextDue = dueDraw ? dueDraw.due : "",
    by = nextDue > today() ? nextDue : today(),
    dueAmt = rnd(owing.filter(t => t.due && t.due <= by).reduce((s, t) => s + rem[t.id], 0));
  const extra = extraTermOf(l),
    extraActive = extraTermActive(l) && all > 0 && l.status !== "writeoff";
  const st =
    all <= 0
      ? "cleared"
      : l.status === "writeoff"
        ? "writeoff"
        : nextDue && nextDue < today() && !extraActive
          ? "overdue"
          : paid > 0
            ? "partly"
            : "active";
  const moneyLeft = owed(sum(mRem)),
    feeLeft = {};
  if (st === "writeoff" && l.kind === "lend")
    draws.forEach(t => fee[t.id] && (feeLeft[t.id] = owed(Math.min(fee[t.id].amount, mRem[t.id]))));
  const info = {
    draws,
    pays,
    total,
    money: rnd(sum(mon)),
    top: rnd(sum(top)),
    paid,
    left: st === "writeoff" ? owed(total - paid - sum(tRem)) : all,
    unpaid: all,
    moneyLeft,
    topLeft: owed(sum(tRem)),
    topPaid,
    topOn,
    fee,
    feeLeft,
    owes: Object.fromEntries(draws.map(t => [t.id, rnd(mon[t.id] + top[t.id])])),
    cur,
    rem,
    nextDue,
    dueDraw,
    dueAmt,
    st,
    extraTerm: extra,
    extraActive,
    open: st !== "cleared" && st !== "writeoff",
  };
  /* CapitalFlow parity: a synced contract's left/status/next due come from
     cf-engine.js over the cached Supabase metadata, never from the synthetic
     local draw/payment pair (kept only as an offline fallback and for the
     account-balance alignment). Local (non-CF) loans are untouched. */
  const cf = typeof cfSummaryForLoan === "function" ? cfSummaryForLoan(l.id) : null;
  if (cf) {
    info.cf = cf;
    info.cfClass = cf.classification;
    info.daysLate = cf.daysLate;
    info.left = cf.total;
    info.unpaid = cf.total;
    info.paid = cf.paidTotal;
    info.total = cfRound2(cf.total + cf.paidTotal);
    info.moneyLeft = cf.principal;
    info.topLeft = cf.interestAndCharges;
    info.nextDue = cf.nextDue;
    info.dueAmt = cf.dueAmt;
    info.open = cf.open;
    /* prazo extra vigente sobre o contrato sincronizado: selo manda no status
       exibido (nunca overdue/critical), classificação do motor fica em cfClass */
    info.extraActive = extraTermActive(l) && cf.open && l.status !== "writeoff";
    info.st = info.extraActive
      ? cf.paidTotal > 0
        ? "partly"
        : "active"
      : cf.classification === "CRITICO"
        ? "critical"
        : cf.classification === "ATRASADO"
          ? "overdue"
          : cf.classification === "RENEGOCIADO"
            ? "renegotiated"
            : cf.classification === "EM_DIA"
              ? cf.paidTotal > 0
                ? "partly"
                : "active"
              : "cleared";
  }
  return info;
}
/* under the loan sheet's figure, the tab's own parts as chips (docs/specs/charges.md, "The loan sheet"): Lent or
   Borrowed, its transfer charges, its extras or charges on top, each only when it isn't 0; none for a loan without
   add-ons (every loan recorded before data version 8) */
function loanChips(l, i) {
  if (i.cf) {
    /* CapitalFlow decomposition: capital, and interest+charges under the
       same JUROS label CapitalFlow uses */
    const chip = (label, value) =>
      '<div class="lpart"><span class="lpc">' +
      esc(label) +
      '</span><span class="lpv">' +
      esc(money(value, i.cur)) +
      "</span></div>";
    return (
      '<div class="lparts">' +
      chip("Capital", i.cf.principal) +
      chip("Juros+encargos", i.cf.interestAndCharges) +
      "</div>"
    );
  }
  const lend = l.kind === "lend",
    fees = rnd(Object.values(i.fee).reduce((s, f) => s + f.amount, 0));
  if (!(fees > 0) && !(i.top > 0)) return "";
  return partChips(
    [
      [lend ? "tx.lent" : "tx.borrowed", rnd(i.draws.reduce((s, t) => s + t.amount, 0))],
      ["tx.xcharge", fees],
      [lend ? "tx.extra" : "tx.charges", i.top],
    ].filter(p => p[1] > 0),
    i.cur
  );
}
/* "Due · $150.00": the amount only when part of the tab is due then (the date is in the field below), and not while
   balances are hidden */
function dueHead(l, i) {
  if (!i.nextDue) return T("loan.noDueYet");
  return T("tx.due") + (i.dueAmt < i.left && !hidden("loan:" + l.id) ? " · " + money(i.dueAmt, i.cur) : "");
}
function displayPersonName(value) {
  const parts = String(value || "")
    .trim()
    .replace(/\s+/g, " ")
    .split(" ")
    .filter(Boolean);
  if (!parts.length) return "";
  const visibleParts = parts.length > 2 ? [parts[0], parts[parts.length - 1]] : parts;
  const title = part =>
    part
      .split(/([-'’])/)
      .map(piece =>
        piece === "-" || piece === "'" || piece === "’"
          ? piece
          : piece
            ? piece.toLocaleLowerCase("pt-BR").replace(/^./u, c => c.toLocaleUpperCase("pt-BR"))
            : piece
      )
      .join("");
  return visibleParts.map(title).join(" ");
}
function displayLoanNote(value) {
  return String(value || "")
    .replace(/\bMONTHLY\b/g, "Mensal")
    .replace(/\bBIWEEKLY\b/g, "Quinzenal")
    .replace(/\bWEEKLY\b/g, "Semanal")
    .replace(/\bINSTALLMENT_FIXED\b/g, "Parcelado")
    .replace(/\bDAILY_FIXED_TERM\b/g, "Diário")
    .replace(/\[RENEGOCIADO\s+EM\s+/gi, "Renegociado em ")
    .replace(/\]/g, "");
}
function stLabel(l, st) {
  return T("loan.st." + (st === "writeoff" ? (l.kind === "lend" ? "writtenOff" : "forgiven") : st));
}
const loanWho = l => displayPersonName(l.person) || T("loan.someone");
/* where a payment goes by default: the loan's account, or (archived) the first active account in its currency */
const payAccount = (l, i) => {
  const a = acc(l.account);
  return a && !a.archived ? l.account : (activeAccounts().find(x => x.currency === i.cur) || {}).id;
};
/* after a draw is added, edited or deleted: the loan's account is its newest draw's, its date the oldest draw's */
function relinkLoan(id) {
  const l = loan(id),
    d = l ? loanInfo(l).draws : [];
  if (!d.length) return;
  l.account = d[d.length - 1].account;
  l.date = d[0].date;
}
/* why deleting these entries would break a loan, or "" (a loan losing every draw goes as a whole): its remaining
   draws (each with its transfer charge, unless that is deleted, and amount on top) would come to less than was already
   paid back (the extra would silently drop out of it), or a payment would come before its first draw */
function loanBlock(ids) {
  ids = new Set(ids);
  for (const l of S.loans) {
    const i = loanInfo(l),
      keep = i.draws.filter(t => !ids.has(t.id)),
      gone = t => !!i.fee[t.id] && ids.has(i.fee[t.id].id); // a kept draw's transfer charge taken off on its own
    if (!keep.length || (keep.length === i.draws.length && !keep.some(gone))) continue;
    const pays = i.pays.filter(t => !ids.has(t.id)),
      first = pays.map(t => t.date).sort()[0],
      owes = rnd(keep.reduce((s, t) => s + i.owes[t.id] - (gone(t) ? i.fee[t.id].amount : 0), 0));
    if (rnd(pays.reduce((s, t) => s + t.amount, 0)) - owes > Math.max(0, i.paid - i.total) + 0.0005)
      return T("loan.blockPaid", { who: loanWho(l), amount: hideFig(money(i.paid, i.cur), "loan:" + l.id) });
    if (first && first < keep[0].date) return T("loan.blockOrder", { who: loanWho(l), date: dayLabel(first) });
  }
  return "";
}
/* Delete on a row of the loan sheet (never the loan's only draw, nor one already paid back) */
function deleteLoanEntry(id) {
  const t = entry(id),
    l = t && t.type === "loan" && loan(t.loan);
  if (!l || (t.principal && loanInfo(l).draws.length <= 1)) return;
  const no = loanBlock([id]);
  if (no) {
    snack(no);
    return;
  }
  closeSheet();
  withUndo(T(t.principal ? "common.deleted" : "loan.payDeleted"), () => {
    deleteEntries([id]); // a payment's fee goes with it
  });
}
/* "person | what's left", then "● Everyday · Due Tue, Jun 30 | status": the account's dot and name, when it's due (a loan
   that is over: when it was made), the status under the amount. How much of it is due is on the loan's own sheet. */
function loanRow(l, i = loanInfo(l)) {
  if (l.payable) return sbPayableRow(l, i);
  const lend = l.kind === "lend",
    date = dayLabel(i.open ? i.nextDue : l.date),
    when = i.open
      ? i.nextDue
        ? T("loan.rowDue", { date })
        : T("loan.noDue")
      : T(lend ? "loan.lentOn" : "loan.borrowedOn", { date }),
    sub =
      accTag(acc(l.account)) +
      " · " +
      esc(when) +
      (i.cf && i.daysLate > 0 ? " · " + esc(T("loan.daysLate", { count: i.daysLate })) : "");
  const rowBtn =
    '<button class="tx stk' +
    (FX.row === l.id ? " flash" : "") +
    '" data-act="loan-open" data-v="' +
    l.id +
    '" data-drag="loan:' +
    l.id +
    '">' +
    emblem(LOAN_EMB[l.kind], "em") +
    '<span class="mid"><div class="d" dir="auto">' +
    esc(loanWho(l)) +
    '</div><div class="s">' +
    sub +
    "</div></span>" +
    '<span class="a">' +
    figHTML(money(i.open || i.st === "writeoff" ? i.left : i.total, i.cur)) + // written off: what was let go
    '<small><span class="st ' +
    (i.extraActive ? "extra" : i.st) +
    '">' +
    esc(i.extraActive ? extraTermLabel(l, i) : stLabel(l, i.st)) +
    "</span></small></span></button>";
  if (!i.open) return rowBtn;
  /* dívida payable do CapitalFlow: Pagar oficial na linha (A pagar); local segue só na ficha */
  if (!lend && !String(l.id).startsWith("cf-pay-")) return rowBtn;
  return (
    '<div class="loanrow">' +
    rowBtn +
    '<button type="button" class="recvbtn" data-act="' +
    (lend ? "cf-recv-open" : "cf-pay-payable-open") +
    '" data-v="' +
    l.id +
    '">' +
    TH(lend ? "loan.receive" : "capitalflow.payNow") +
    "</button></div>"
  );
}
/* ---- one card per client on the Capital (Assets) list ----
   A client with several open contracts shows as a single card (the sum still owed, the worst status, the next due
   date); tapping it lists the contracts, each with its own Receber. Grouping is presentation only: the contracts
   stay separate loans (and separate CapitalFlow contratos) for receiving and audit. The key is the CapitalFlow
   client id the sync stamps on the loan (clientId, from contratos.client_id). Loans without one group by
   normalised name. If exactly one synced client has that same name, a name-only record is folded into it as
   recovery for older/local records whose client id was not cached yet. Two synced clients who share a name but
   have different client ids never merge. Currency is part of the group, so sums never mix currencies. */
const loanNameKey = name =>
  String(name || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
function loanClientKey(l) {
  if (l.clientId) return "cf:" + l.clientId;
  const name = loanNameKey(l.person);
  return name ? "nome:" + name : "loan:" + l.id;
}
const loanGroupKey = (l, i) => loanClientKey(l) + "|" + i.cur;
/* [loan, info] pairs -> one group per client: {key, who, cur, items, left, lateLeft, nextDue, st}, st the worst of
   the contracts (overdue over partly over active), nextDue the earliest still unpaid, lateLeft what the overdue
   contracts still owe. Item order is kept as given. */
function groupLoansByClient(pairs) {
  const byKey = new Map(),
    rank = { overdue: 0, partly: 1, active: 2 },
    cents = n => Math.round(n * 100) / 100;
  const addPair = (g, pair) => {
    const i = pair[1];
    g.items.push(pair);
    g.left = cents(g.left + i.left);
    if (i.st === "overdue") g.lateLeft = cents(g.lateLeft + i.left);
    if (i.nextDue && (!g.nextDue || i.nextDue < g.nextDue)) g.nextDue = i.nextDue;
    if ((rank[i.st] ?? 2) < (rank[g.st] ?? 2)) g.st = i.st;
  };
  pairs.forEach(pair => {
    const key = loanGroupKey(pair[0], pair[1]);
    if (!byKey.has(key))
      byKey.set(key, {
        key,
        clientKey: loanClientKey(pair[0]),
        nameKey: loanNameKey(pair[0].person),
        who: displayPersonName(pair[0].person) || "Cliente",
        cur: pair[1].cur,
        items: [],
        left: 0,
        lateLeft: 0,
        nextDue: "",
        st: "active",
      });
    addPair(byKey.get(key), pair);
  });
  const groups = [...byKey.values()],
    syncedByName = new Map();
  groups.forEach(g => {
    if (!g.clientKey.startsWith("nome:") && g.nameKey) {
      const nameCur = g.nameKey + "|" + g.cur;
      const list = syncedByName.get(nameCur) || [];
      list.push(g);
      syncedByName.set(nameCur, list);
    }
  });
  const merged = [];
  groups.forEach(g => {
    if (g.clientKey.startsWith("nome:")) {
      const candidates = syncedByName.get(g.nameKey + "|" + g.cur) || [];
      if (candidates.length === 1) {
        g.items.forEach(pair => addPair(candidates[0], pair));
        return;
      }
    }
    merged.push(g);
  });
  return merged;
}
/* whether a client card belongs in a list filter (all/late/soon/part) and search (q already normalised): it does
   when any of its contracts does. Late/soon are the cfBucket buckets (cf-engine.js, the single source the
   totals use): classification and a vigente prazo extra count, not just the next due date. */
function loanGroupMatches(g, flt, q, todayKey, weekCut) {
  return g.items.some(([l, i]) => {
    if (q && !loanNameKey(loanWho(l) + " " + (l.note || "")).includes(q)) return false;
    if (flt === "late" || flt === "soon") return cfBucket(i, todayKey, weekCut) === flt;
    if (flt === "part") return i.paid > 0 && i.left > 0;
    return true;
  });
}
/* the grouped card, after the CapitalFlow client header: name, an overdue badge with what the overdue contracts
   still owe, "+N" for the other contracts, and the client's total debt; tapping expands the contract detail
   below it (DETALHAMENTO DOS CONTRATOS), each contract with its own Receber. No Receber on the header itself:
   receiving stays per contract. The representative loan id travels in data-v; expansion is remembered by it. */
const LOAN_MOD_LABEL = {
  MONTHLY: "Mensal",
  BIWEEKLY: "Quinzenal",
  WEEKLY: "Semanal",
  INSTALLMENT_FIXED: "Parcelado",
  DAILY_FIXED_TERM: "Diário",
};
function loanDueText(i) {
  if (!i.nextDue) return "SEM VENCIMENTO";
  const days = Math.round((+parseISO(i.nextDue) - +parseISO(today())) / 86400000),
    dm = i.nextDue.slice(8, 10) + "/" + i.nextDue.slice(5, 7);
  if (days < 0) return "ATRASADO HÁ " + -days + (-days === 1 ? " DIA" : " DIAS") + " • " + dm;
  if (days === 0) return "VENCE HOJE • " + dm;
  return "FALTAM " + days + (days === 1 ? " DIA" : " DIAS") + " • " + dm;
}
/* one contract inside the detail: modality/rate badge and the official contract number when the sync brought it,
   the capital/interest split, the due text, what is still owed, and Receber. Never show a UUID fragment as a
   contract number: it is an internal id, not a number the debtor knows. */
function loanContractRow(l, i) {
  const seg = String(l.note || "").split(" · "),
    mod = LOAN_MOD_LABEL[(i.cf && i.cf.contract && i.cf.contract.billingCycle) || seg[0]] || "",
    rate = /%$/.test(seg[1] || "") ? seg[1] : "",
    scheduleCount = i.cf && Array.isArray(i.cf.rows) ? i.cf.rows.length : 0,
    scheduleLabel = scheduleCount > 1 ? (i.cf.agreementActive ? "Acordo · " : "") + scheduleCount + " parcelas" : "",
    contractNumber = i.cf && i.cf.contract && i.cf.contract.contractNumber ? String(i.cf.contract.contractNumber) : "",
    split =
      "CAP " +
      hideFig(money(i.moneyLeft, i.cur)) +
      (i.topLeft > 0 ? " + JUROS " + hideFig(money(i.topLeft, i.cur)) : "");
  return (
    '<div class="loanrow"><button class="tx stk" data-act="loan-open" data-v="' +
    esc(l.id) +
    '">' +
    emblem(LOAN_EMB[l.kind], "em") +
    '<span class="mid"><div class="d">' +
    (mod ? '<span class="st active">' + esc(mod + (rate ? " · " + rate : "")) + "</span> " : "") +
    (contractNumber ? '<span class="ct-id">' + esc("#" + contractNumber) + "</span>" : "") +
    '</div><div class="s">' +
    esc(split) +
    (scheduleLabel ? '</div><div class="s">' + esc(scheduleLabel) : "") +
    '</div><div class="s ct-due' +
    (i.st === "overdue" ? " late" : "") +
    '">' +
    esc(loanDueText(i)) +
    "</div></span>" +
    '<span class="a">' +
    figHTML(money(i.left, i.cur)) +
    '<small><span class="st ' +
    i.st +
    '">' +
    esc(stLabel(l, i.st)) +
    '</span></small></span></button><button type="button" class="recvbtn" data-act="cf-recv-open" data-v="' +
    esc(l.id) +
    '">Receber</button></div>'
  );
}
function loanGroupRow(g) {
  const rep = g.items[0][0],
    open = g.items.some(([l]) => l.id === V.loanGrpOpen),
    when = g.nextDue ? T("loan.rowDue", { date: dayLabel(g.nextDue) }) : T("loan.noDue"),
    badge =
      g.lateLeft > 0 ? ' <span class="st overdue">EM ATRASO ' + esc(hideFig(money(g.lateLeft, g.cur))) + "</span>" : "",
    items = g.items
      .slice()
      .sort((a, b) => cmpDay(a[1].nextDue || "9999-12-31", b[1].nextDue || "9999-12-31") || b[1].left - a[1].left);
  return (
    '<div><div class="loanrow"><button class="tx stk' +
    (FX.row === rep.id ? " flash" : "") +
    '" data-act="loan-group-toggle" data-v="' +
    esc(rep.id) +
    '" aria-expanded="' +
    open +
    '">' +
    emblem(LOAN_EMB.lend, "em") +
    '<span class="mid"><div class="d" dir="auto">' +
    esc(g.who) +
    badge +
    ' <span class="grp-more">+' +
    (g.items.length - 1) +
    '</span></div><div class="s">' +
    esc(g.items.length + " contratos · " + when) +
    '</div></span><span class="a"><small class="grp-total-k">DÍVIDA TOTAL</small>' +
    figHTML(money(g.left, g.cur)) +
    '<small><span class="st ' +
    g.st +
    '">' +
    esc(stLabel(rep, g.st)) +
    '</span></small></span><span class="chev grp-chev' +
    (open ? " open" : "") +
    '">' +
    ic("down") +
    "</span></button></div>" +
    (open
      ? '<div class="grp-detail"><div class="grp-detail-h">DETALHAMENTO DOS CONTRATOS</div>' +
        items.map(([l, i]) => loanContractRow(l, i)).join("") +
        /* financial unification (supabase.js): only for a synced client with 2+ unifiable contracts */
        sbUnifyButtonHtml(rep.clientId) +
        "</div>"
      : "") +
    "</div>"
  );
}
/* people you already have an open loan/lending of the same kind + currency with (most recently drawn on first); with
   `chips`, the ones the user took out of the suggestions are left out (typing a hidden name still merges) */
function personCandidates(kind, cur, q, chips) {
  const qq = curFold(q.trim()),
    seen = new Set(),
    out = [];
  S.loans.forEach(l => {
    if (l.kind !== kind || !l.person || String(l.id).startsWith("cf-pay-")) return;
    const i = loanInfo(l);
    if (!i.open || i.cur !== cur) return;
    if (qq && !curFold(l.person).startsWith(qq)) return;
    const key = curFold(l.person);
    if (seen.has(key) || (chips && hiddenNames("people").includes(key))) return;
    seen.add(key);
    out.push({ l, ts: i.draws.length ? i.draws[i.draws.length - 1].ts || 0 : 0 });
  });
  return out
    .sort((a, b) => b.ts - a.ts)
    .slice(0, 6)
    .map(x => x.l);
}
function personSuggest(q) {
  if (!F || F.kind !== "loanf") return;
  const el = $("#f-person-sug");
  if (!el) return;
  const cur = (acc(F.account) || {}).currency,
    list = cur ? personCandidates(F.lk, cur, q || "", true) : [];
  el.hidden = !list.length;
  el.innerHTML = list.map(l => nameChip("people", "f-person-pick", l.id, displayPersonName(l.person))).join("");
}
/* What the lend or borrow form (sc, its sheet) would make owed: {amt, x, top, owed} (a lend's transfer charge x and
   extra top, a borrow's charges top; owed: the tab's after it, so an open tab it adds to counts too), or null until the
   amount is a figure a save keeps (keptAmt()). A row that is empty, not yet a number or shown as 0 adds nothing. */
function loanFormOwed(sc) {
  const cur = (acc(F.account) || {}).currency,
    amt = keptAmt(evalAmt((sc.querySelector("#f-amt") || {}).value || ""), cur);
  if (!(amt > 0)) return null;
  const n = addOnKept(sc, cur),
    lend = F.lk === "lend",
    x = lend ? n.xcharge || 0 : 0,
    top = (lend ? n.extra : n.charges) || 0,
    ml = F.merge && loan(F.merge);
  return { amt, x, top, owed: rnd((ml ? loanInfo(ml).left : 0) + amt + x + top) };
}
/* one-line feedback once a suggestion is picked: what the tab will total once this amount (and its add-ons) is added */
function mergeHint() {
  const el = $("#f-mergehint");
  if (!el || !F) return;
  const l = F.merge && loan(F.merge);
  if (!l) {
    el.hidden = true;
    return;
  }
  const i = loanInfo(l),
    lend = l.kind === "lend",
    o = loanFormOwed($("#sheet .p")),
    tot = o ? o.owed : i.left; // what will be owed: what is still owed now, plus this
  el.hidden = false;
  el.textContent = T(lend ? "loan.mergeLend" : "loan.mergeBorrow", {
    who: displayPersonName(l.person),
    amount: hideFig(money(tot, i.cur)),
  });
}
/* The lend and borrow forms' preview (docs/specs/charges.md, "Previews"), the figures in bold: "● Bkash −৳1,100.00 ·
   Rafi owes ৳1,250.00" (the amount and the transfer charge leave the account; they and the extra are owed), "● Bank
   +৳1,000.00 · you owe Rafi ৳1,100.00" (the amount arrives; it and the charges are owed); "Someone owes …" / "you owe
   …" until a name is typed. Under the account chips until a card opens, then at its bottom; with the hint above it. */
function loanFormPreview() {
  const sc = $("#sheet .p");
  if (!sc || !F || F.kind !== "loanf") return;
  const a = acc(F.account);
  mergeHint();
  addOnCur(sc, a ? a.currency : "");
  const o = a ? loanFormOwed(sc) : null;
  if (!o) return addOnPreview(sc, "");
  const cur = a.currency,
    who = (($("#f-person") || {}).value || "").trim(),
    b = x => "<b>" + esc(x) + "</b>",
    owed = { html: b(F.merge ? hideFig(money(o.owed, cur)) : money(o.owed, cur)) }; // with an open tab: what it owes
  addOnPreview(
    sc,
    accTag(a) +
      " " +
      (F.lk === "lend"
        ? b(signed(-(o.amt + o.x), cur)) + " · " + TH("prev.owes", { who: who || T("loan.someone"), amount: owed })
        : b(signed(o.amt, cur)) +
          " · " +
          (who ? TH("prev.youOweWho", { who, amount: owed }) : TH("prev.youOwe", { amount: owed })))
  );
}
function loanForm(kind, preset) {
  if (!activeAccounts().length) {
    snack(T("account.addFirst"));
    accForm(null, () => loanForm(kind, preset));
    return;
  }
  const lend = kind === "lend",
    last = S.settings.lastAcc,
    def =
      preset && preset.account && acc(preset.account) && !acc(preset.account).archived
        ? preset.account
        : acc(last) && !acc(last).archived
          ? last
          : activeAccounts()[0].id;
  F = { kind: "loanf", lk: kind, account: def, merge: null, notifKey: (preset && preset.notifKey) || "" };
  let h =
    '<label class="field" style="margin-top:0"><span>' +
    TH(lend ? "loan.lentTo" : "loan.borrowedFrom") +
    '</span><input id="f-person" placeholder="' +
    TH("common.name") +
    '" maxlength="40" autocomplete="off" value="' +
    esc((preset && preset.person) || "") +
    '"></label>';
  h += '<div class="chips" id="f-person-sug" hidden></div>';
  h += amtField("f-amt", acc(def).currency, "", { curId: "amt-cur" });
  h += '<p class="hint" id="f-mergehint" hidden></p>';
  const dueLbl = T("tx.due");
  h += '<div class="lbl">' + TH("common.account") + "</div>" + accChips("f-acc", F.account);
  /* the preview under the account chips, then Lend's "+ Transfer charge" and "+ Add an extra" (one card of two rows
     when both) or Borrow's "+ Add charges" (docs/specs/charges.md, "The buttons") */
  h +=
    addOnLine() + addOnCard(lend ? [{ kind: "xcharge" }, { kind: "extra" }] : [{ kind: "charges" }], acc(def).currency);
  h +=
    '<div class="row" style="margin-top:4px"><div class="field"><span>' +
    TH("common.date") +
    "</span>" +
    dateField("f-date", (preset && preset.date) || entryDate(), {
      max: today(),
      now: !(preset && preset.date) || preset.date === today(),
    }) +
    "</div>" +
    '<div class="field"><span>' +
    esc(dueLbl) +
    "</span>" +
    dateField("f-due", "", { min: "today", opt: true, none: T("loan.pickDay"), label: dueLbl }) +
    "</div></div>";
  h +=
    '<label class="field"><input id="f-note" placeholder="' +
    TH("entry.notePh") +
    '" aria-label="' +
    TH("common.note") +
    '" maxlength="80" value="' +
    esc((preset && preset.note) || "") +
    '"></label>';
  h +=
    '<div class="gap"></div><div class="gap"></div><button class="btn" data-act="loan-save">' +
    ic("check") +
    TH(lend ? "loan.saveLend" : "loan.saveBorrow") +
    "</button>";
  openSheet(T(lend ? "loan.newLend" : "loan.newBorrow"), h);
  if (preset && preset.amt) $("#f-amt").value = preset.amt;
  personSuggest((preset && preset.person) || "");
  loanFormPreview();
  setTimeout(() => {
    const el = $("#f-person");
    if (el) el.focus();
  }, 60);
}
function loanOpen(id, focusPay) {
  const payable = loan(id);
  if (payable && payable.payable) return sbOpenPayableDetail(payable);
  if (payable && String(id).startsWith("cf-pay-")) {
    snack("Atualize a sincronização para ver a dívida.");
    return;
  }
  RBC = LPC = null;
  const l = loan(id);
  if (!l) {
    snack(T("loan.gone"));
    return;
  }
  const i = loanInfo(l),
    lend = l.kind === "lend",
    pct = i.total ? Math.min(100, Math.round((i.paid / i.total) * 100)) : 0,
    own = "loan:" + id; // its own sheet: its figures show (PEEK, core.js)
  const synced = String(id).startsWith("cf-loan-");
  const cfSchedule = synced ? sbScheduleHtml(l) : "";
  F = {
    kind: "loan",
    id,
    account: payAccount(l, i),
  };
  const heroLine =
    i.draws.length <= 1
      ? TH(lend ? "loan.youLent" : "loan.youBorrowed", {
          account: { html: accTag(acc(l.account)) },
          date: dayLabel(l.date),
        })
      : TH(lend ? "loan.lendingsSince" : "loan.loansSince", { count: i.draws.length, date: dayLabel(l.date) });
  let h =
    '<div class="hero' +
    (synced ? " cf-compact-hero" : "") +
    '"><div class="t">' +
    heroLine +
    '</div><div class="v">' +
    figHTML(money(i.open || i.st === "writeoff" ? i.left : i.total, i.cur), own) +
    "</div>" +
    /* what the figure is right under it ("left of $630.00 · Partly paid"), then its parts as chips */
    '<div class="t">' +
    (i.open || i.st === "writeoff"
      ? i.left === i.total || hidden(own)
        ? "" // nothing paid back yet: "left of $X" would repeat the figure above it
        : TH(i.open ? "loan.leftOf" : "loan.ofTotal", { total: money(i.total, i.cur) }) + " · "
      : "") +
    '<span class="st ' +
    (i.extraActive ? "extra" : i.st) +
    '">' +
    esc(i.extraActive ? extraTermLabel(l, i) : stLabel(l, i.st)) +
    "</span></div>" +
    loanChips(l, i) +
    "</div>";
  /* how much is paid back: not while hidden, as what is left would follow from it (the opened row does the same) */
  if (!hidden(own))
    h +=
      '<div class="bar" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="' +
      pct +
      '" aria-label="' +
      TH("loan.paidBar") +
      '"><span style="width:' +
      pct +
      '%"></span></div>';
  /* Receber visível cedo (28/12/2026): logo após o resumo, antes do
     cronograma e dos cartões secundários recolhidos abaixo */
  if (synced && i.open) {
    h +=
      '<div class="card out"><button class="btn" data-act="cf-recv-open" data-v="' +
      esc(l.id) +
      '">' +
      ic("check") +
      TH("loan.receive") +
      "</button>" +
      (sbIsConnected() &&
      !cfAgreementActive(sbLoadAgreement(String(id).slice("cf-loan-".length))) &&
      !(i.extraActive && i.extraTerm && i.extraTerm.freeze)
        ? '<button class="btn tonal" data-act="cf-offer-open" data-v="' +
          esc(id) +
          '">' +
          ic("calendar") +
          "Negociar</button>"
        : "") +
      "</div>";
  }
  if (cfSchedule) h += cfSchedule;
  if (i.open) {
    // the draw whose due date the card changes: the one due next, else the newest still (or ever) out
    const dueDraw = i.dueDraw || i.draws.filter(t => i.rem[t.id] > 0).pop() || i.draws[i.draws.length - 1] || null;
    F.dueDraw = dueDraw ? dueDraw.id : null;
    if (synced) h += '<details class="contract-more"><summary>Prazo, prazo extra e cobrança</summary>';
    h +=
      '<div class="card out"><h3 id="loan-due">' +
      esc(dueHead(l, i)) +
      "</h3>" +
      (dueDraw
        ? '<div style="margin-top:10px">' +
          dateField("f-due2", i.nextDue || "", {
            min: "today",
            opt: true,
            none: T("loan.pickDay"),
            label: T("loan.changeDue"),
          }) +
          "</div>"
        : "") +
      "</div>";
    /* Prazo extra: só empréstimo CapitalFlow (cf-loan-); local fica fora (fonte única é o Supabase) */
    if (String(l.id).startsWith("cf-loan-")) {
      const et = i.extraTerm;
      h +=
        '<div class="card out"><h3>' +
        esc(i.extraActive ? extraTermLabel(l, i) : "Prazo extra") +
        '</h3><p class="muted small" style="margin:0">' +
        esc(
          i.extraActive
            ? et.freeze
              ? "Congelado: quitar até a data honra o valor congelado. Se expirar sem quitar, juros, multa e mora voltam a contar normalmente."
              : "Sem congelar: juros, multa e mora continuam correndo; só para de alertar/cobrar até a data."
            : et
              ? "O prazo extra até " +
                et.until.slice(8, 10) +
                "/" +
                et.until.slice(5, 7) +
                " expirou; voltou ao status normal."
              : "Cliente pediu mais tempo? Dê um prazo extra: por padrão nada congela, só para de alertar/cobrar até a data."
        ) +
        (et && et.note ? " · " + esc(et.note) : "") +
        '</p><div class="gap"></div><button class="btn tonal" data-act="cf-extra-open" data-v="' +
        l.id +
        '">' +
        (i.extraActive ? "Alterar prazo extra" : "Dar prazo extra") +
        "</button></div>";
      /* cobrança rápida (WhatsApp/portal/comprovante): cf-collect.js, só lê cache + motor */
      h += cfCollectCardHtml(l, i);
    }
    if (synced) h += "</details>";
    const payAccs = activeAccounts().filter(a => a.currency === i.cur);
    /* payable CapitalFlow: o caminho oficial substitui o pagamento local (que o
       sync sobrescrevia e podia duplicar); sem formulário local para ele */
    if (String(l.id).startsWith("cf-pay-")) {
      h += sbPayPayableBlockHtml(l, i);
    } else if (synced) {
      /* Receber já está no topo da ficha */
    } else
      h +=
        '<div class="card out"><h3>' +
        TH(lend ? "loan.gotBackQ" : "loan.paidBackQ") +
        '</h3><p class="muted small" style="margin:0">' +
        TH("loan.partOk") +
        "</p>" +
        amtField(
          "f-amt",
          i.cur,
          hidden(own) ? "" : amtPre(i.nextDue && i.nextDue <= today() ? i.dueAmt : i.left, i.cur)
        ) +
        '<div class="lbl">' +
        TH("common.account") +
        "</div>" +
        (payAccs.length
          ? accChips("f-acc", F.account, null, payAccs)
          : '<p class="hint">' + TH("loan.noPayAccount", { cur: i.cur }) + "</p>") +
        '<div style="margin-top:12px">' +
        dateField("f-date", today(), { min: i.draws.length ? i.draws[0].date : "", max: today(), now: true }) +
        "</div>" +
        addOnLine() +
        loanAddOnCard(l, null, i.cur, "f") +
        "</div>" +
        /* fora do card: dentro dele o sticky não sobe acima do teclado (item 36) */
        '<div class="gap"></div><button class="btn" data-act="loan-pay">' +
        ic("check") +
        TH("loan.record") +
        "</button>";
  }
  /* a lend's transfer charge is part of its draw: on the draw's line, never a line of its own */
  const hist = S.txns.filter(t => t.type === "loan" && t.loan === l.id && !isAddOn(t)).sort(byNewest);
  h +=
    '<div class="sec">' +
    TH("common.history") +
    '</div><div class="list">' +
    hist
      .map(t => {
        const a = acc(t.account),
          f = t.feeId && entry(t.feeId);
        const r = runBal()[t.id] || {},
          canDel = !t.principal || i.draws.length > 1,
          name = { html: accTag(a) },
          amt = n => ({ amount: money(n, i.cur) }),
          top = t.principal ? 0 : topPaidOf(t.id),
          /* what a line adds (docs/specs/charges.md, "The loan sheet"): a draw's transfer charge and what it owes on
             top; what a payment carries (its transfer charge, a tip, an older paid fee) or covered on top */
          more = (
            t.principal
              ? [
                  TH(lend ? "loan.drawLent" : "loan.drawBorrowed", { account: name, date: dayLabel(t.date) }),
                  f && f.type === "loan" && TH("loan.xchargeAmt", amt(f.amount)),
                  t.onTop > 0 && TH(lend ? "loan.extraAmt" : "loan.chargesAmt", amt(t.onTop)),
                  t.due && TH("loan.dueOn", { date: dayLabel(t.due) }),
                  i.open &&
                    (i.rem[t.id] > 0
                      ? !hidden(own) && TH("loan.leftAmt", { amount: money(i.rem[t.id], i.cur) })
                      : TH("loan.paidOff")),
                  t.note && esc(t.note),
                ]
              : [
                  esc(dayLabel(t.date)),
                  TH(lend ? "loan.intoAcc" : "loan.fromAcc", { account: name }),
                  f && f.type === "expense" && TH(lend ? "loan.chargeAmt" : "loan.xchargeAmt", amt(f.amount)),
                  top > 0 && TH(lend ? "loan.extraIncl" : "loan.chargesIncl", amt(top)),
                  f && f.type === "income" && TH("loan.tipAmt", amt(f.amount)),
                  r.ls === "cleared"
                    ? TH(lend ? "loan.clearedLend" : "loan.clearedBorrow")
                    : !hidden(own) && TH("loan.leftAfter", { amount: money(r.left || 0, i.cur) }),
                ]
          )
            .filter(Boolean)
            .join(" · ");
        return (
          /* the row's head is the button that opens its details (they hold buttons of their own) */
          '<div class="tx exp"><button class="txh" data-act="row-exp" aria-expanded="false">' +
          emblem(t.principal ? LOAN_EMB[l.kind] : { i: "paid", c: "#15a06f" }, "em") +
          '<span class="mid"><div class="d" dir="auto">' +
          TH("loan.row." + (t.principal ? (lend ? "lent" : "borrowed") : lend ? "gotBack" : "paidBack")) +
          "</div>" +
          (t.principal ? "" : '<div class="s">' + loanPill(t) + "</div>") +
          "</span>" +
          '<span class="a ' +
          (t.dir === "in" ? "got" : "spent") +
          '">' +
          esc(money(t.amount, i.cur)) +
          "</span>" +
          '<span class="chev">' +
          ic("down") +
          "</span></button>" +
          '<div class="more">' +
          more +
          '<div class="medit"><button class="btn text" data-act="loandraw-edit" data-v="' +
          t.id +
          '">' +
          ic("edit") +
          TH("common.edit") +
          "</button>" +
          (canDel
            ? '<button class="btn text dng" data-act="loanpay-del" data-v="' +
              t.id +
              '">' +
              ic("delete") +
              TH(t.principal ? "loan.delEntry" : "loan.delPayment") +
              "</button>"
            : "") +
          "</div></div></div>"
        );
      })
      .join("") +
    "</div>";
  if (l.note) h += '<p class="muted small" style="margin:12px 4px 0">' + esc(displayLoanNote(l.note)) + "</p>";
  h += '<div class="gap"></div><div class="gap"></div>';
  if (i.st === "cleared" && i.pays.length)
    h +=
      '<button class="btn tonal" data-act="loan-reopen">' +
      ic("reset") +
      TH("loan.reopenUndo") +
      '</button><div class="gap"></div>';
  if (i.st !== "cleared")
    h +=
      '<button class="btn tonal" data-act="loan-writeoff">' +
      TH(l.status === "writeoff" ? "loan.reopen" : lend ? "loan.writeOffRest" : "loan.forgive") +
      '</button><div class="gap"></div>';
  h += '<button class="btn danger" data-act="loan-del">' + TH(lend ? "loan.delLend" : "loan.delBorrow") + "</button>";
  if (synced) showSheet("#sheet", "sheet cf-loan-sheet", "sheet-bg", "close", loanWho(l), h);
  else openSheet(loanWho(l), h);
  loanPreviews();
  if (focusPay)
    setTimeout(() => {
      const el = $("#f-amt");
      if (el) {
        el.focus();
        el.select();
      }
    }, 60);
}
function loanDrawEdit(txnId) {
  if (!F || F.kind !== "loan") return;
  const l = loan(F.id);
  if (!l) return;
  const t = entry(txnId);
  if (!t) return;
  const i = loanInfo(l),
    lend = l.kind === "lend";
  F.editTxn = txnId;
  F.editAcc = t.account;
  const accs = activeAccounts().filter(a => a.currency === i.cur);
  let h = amtField("ed-amt", i.cur, amtPre(t.amount, i.cur));
  h += '<div class="lbl">' + TH("common.account") + "</div>" + accChips("ed-acc", t.account, null, accs);
  /* a payment can't be older than the first draw */
  const first = !t.principal && i.draws.length ? i.draws[0].date : "";
  h +=
    '<div class="field"><span>' +
    TH("common.date") +
    "</span>" +
    dateField("ed-date", t.date, { min: first, max: today() }) +
    "</div>";
  if (t.principal)
    h +=
      '<div class="field"><span>' +
      TH("tx.due") +
      "</span>" +
      dateField("ed-due", t.due || "", { min: t.date, opt: true, none: T("loan.noDue") }) +
      "</div>";
  /* the form's buttons and cards, open for the add-ons it has (docs/specs/charges.md, "The loan sheet") */
  h += addOnLine() + loanAddOnCard(l, t, i.cur, "ed");
  h +=
    '<div class="gap"></div><button class="btn" data-act="loandraw-save">' +
    ic("check") +
    TH("common.save") +
    "</button>";
  openSheet2(T(t.principal ? (lend ? "loan.editLend" : "loan.editBorrow") : "loan.editPayment"), h);
  loanPreviews();
}
function saveLoanDraw() {
  if (!F || !F.editTxn) return;
  const l = loan(F.id);
  if (!l) return;
  const i = loanInfo(l),
    lend = l.kind === "lend";
  const amt = evalAmt(($("#ed-amt") || {}).value);
  const acc2 = F.editAcc;
  const dateEl = $("#ed-date"),
    date2 = dateEl ? dateEl.dataset.v : "";
  const dueEl = $("#ed-due"),
    setDue = !!dueEl,
    due2 = dueEl ? dueEl.dataset.v || "" : "";
  const missing = [];
  if (!(shown(amt, i.cur) > 0)) missing.push([$("#ed-amt"), T("common.enterAmount")]);
  if (!acc(acc2)) missing.push([$("#ed-acc-box"), T("common.pickAccount")]);
  if (!date2) missing.push([dateEl, T("common.pickDate")]);
  else if (setDue && due2 && due2 < date2) missing.push([dueEl, T("loan.dueBefore")]);
  if (missing.length) {
    missing.forEach(([el, msg], k) => fieldError(el, msg, k === 0));
    return;
  }
  const ao = addOnAmounts($("#sheet2 .p"), i.cur);
  if (!ao) return;
  const txnId = F.editTxn,
    t0 = entry(txnId);
  if (!t0) return;
  /* no payment before the first draw */
  const firstPay = i.pays.map(t => t.date).sort()[0];
  if (t0.principal && firstPay && firstPay < i.draws.map(t => (t.id === txnId ? date2 : t.date)).sort()[0]) {
    fieldError(dateEl, T("loan.payBefore", { date: dayLabel(firstPay) }));
    return;
  }
  /* the entry, then its add-ons as its form has them: a draw's transfer charge (a lend's) and what it owes on top; a
     payment's transfer charge (a loan's), or a lending payment's tip (and an older paid fee, while it keeps one). Its
     add-on goes with it: same account, same day. False when an add-on is refused, with the message for that field in
     refused (an extra's, or a charge's: a borrow's charges on top are charges). */
  let refused = "";
  const mutate = () => {
    const t = entry(txnId);
    if (!t) return false;
    t.amount = amt;
    t.account = acc2;
    t.date = date2;
    if (setDue) {
      if (due2) t.due = due2;
      else delete t.due; // no due day: none kept, not an empty one
    }
    const add = (kind, n, key) => setAddOn(t, kind, n) || ((refused = key), false);
    const ok = t.principal
      ? lend
        ? add("charge", ao.xcharge || 0, "charge.notNumber") && add("top", ao.extra || 0, "extra.notNumber")
        : add("top", ao.charges || 0, "charge.notNumber")
      : lend
        ? add("charge", ao.charge || 0, "charge.notNumber") && add("extra", ao.extra || 0, "extra.notNumber")
        : add("charge", ao.xcharge || 0, "charge.notNumber");
    relinkLoan(l.id);
    return ok;
  };
  /* never more paid back than is owed, the amounts on top counted: the rest would silently drop out of the loan */
  let after = /** @type {any} */ (null); // set inside tryChange's trial
  const ok = tryChange(() => {
    if (mutate() === false) return false;
    after = loanInfo(loan(l.id));
  });
  if (!ok) {
    const row = document.querySelector("#sheet2 .aorow:not([hidden]) input");
    fieldError(row, T(refused || "charge.notNumber"));
    return;
  }
  if (after.paid - after.total > Math.max(0, i.paid - i.total) + 0.0005) {
    fieldError(
      $("#ed-amt"),
      t0.principal
        ? T("loan.alreadyPaid", { amount: hideFig(money(i.paid, i.cur), "loan:" + l.id) })
        : T("loan.onlyLeft", { amount: hideFig(money(rnd(i.unpaid + t0.amount), i.cur)) })
    );
    return;
  }
  guardOverdraw(mutate, date2, () => {
    closeSheet2();
    closeSheet();
    withUndo(T("common.saved"), mutate, { row: l.id });
  });
}
function saveLoan() {
  const v = readVals(),
    person = $("#f-person").value.trim(),
    amt = evalAmt(v.amount),
    due = $("#f-due").dataset.v,
    lend = F.lk === "lend";
  const missing = [];
  if (!person) missing.push([$("#f-person"), T(lend ? "loan.whoLend" : "loan.whoBorrow")]);
  if (!(shown(amt, (acc(F.account) || {}).currency) > 0)) missing.push([$("#f-amt"), T("common.enterAmount")]);
  if (!acc(F.account)) missing.push([$("#f-acc-box"), T("common.pickAccount")]);
  if (!v.date) missing.push([$("#f-date"), T("common.pickDate")]);
  if (missing.length) {
    missing.forEach(([el, msg], i) => fieldError(el, msg, i === 0));
    return;
  }
  if (due && due < v.date) {
    fieldError($("#f-due"), T("loan.dueBefore"));
    return;
  }
  /* the card: a lend's transfer charge and extra, a borrow's charges */
  const ao = addOnAmounts($("#sheet .p"), acc(F.account).currency);
  if (!ao) return;
  const account = F.account,
    acct = acc(account),
    date = v.date,
    note = (v.note || "").trim(),
    x = (lend && ao.xcharge) || 0,
    top = (lend ? ao.extra : ao.charges) || 0;
  let merge = null;
  if (F.merge) {
    const ml = loan(F.merge);
    if (
      ml &&
      !String(ml.id).startsWith("cf-pay-") &&
      ml.kind === F.lk &&
      loanInfo(ml).open &&
      loanInfo(ml).cur === acct.currency
    )
      merge = ml;
  }
  const pid = newId(),
    ts = Date.now(),
    l = merge || { id: newId(), ts, kind: F.lk, person, account, date, note, status: "open" };
  let refused = "";
  const mutate = () => {
    if (!merge) S.loans.push(Object.assign({}, l));
    const t = {
      id: pid,
      ts,
      type: "loan",
      dir: lend ? "out" : "in",
      loan: l.id,
      principal: true,
      amount: amt,
      account,
      date,
    };
    if (due) t.due = due;
    t.note = note;
    S.txns.push(t);
    /* its add-ons, on this draw (also when it adds to an open tab): a lend's transfer charge, lent from the same
       account on the same day, and what the draw owes on top; false when one is refused */
    refused = lend && !setAddOn(t, "charge", x) ? "charge.notNumber" : "";
    if (!refused && !setAddOn(t, "top", top)) refused = lend ? "extra.notNumber" : "charge.notNumber";
    if (merge) relinkLoan(l.id);
    return !refused;
  };
  if (!tryChange(mutate)) {
    // never saved without the add-on it was given: o motivo fica no campo dele
    const row = document.querySelector("#sheet .aorow:not([hidden]) input");
    fieldError(row, T(refused));
    return;
  }
  /* with an add-on, what is owed after it: the tab's, as the preview says */
  const M = n => money(n, acct.currency),
    msg = () =>
      x > 0 || top > 0
        ? T(lend ? "loan.msg.lentOwes" : "loan.msg.borrowedOwe", {
            amount: M(amt),
            who: person,
            owed: hideFig(M(loanInfo(loan(l.id)).left)),
          })
        : T(lend ? "loan.msg.lent" : "loan.msg.borrowed", { amount: M(amt), who: person });
  const notifKey = F.notifKey;
  guardOverdraw(mutate, date, () => {
    S.settings.lastAcc = account;
    if (notifKey && typeof markBankNotifHandled === "function")
      markBankNotifHandled(notifKey, { how: "loan", txId: l.id });
    closeSheet();
    withUndo(msg, mutate, { row: l.id });
    askNotify();
  });
}
function writeOffLoan() {
  const l = loan(F.id);
  if (!l || String(l.id).startsWith("cf-pay-")) return;
  const lend = l.kind === "lend",
    back = l.status === "writeoff";
  closeSheet();
  withUndo(T(back ? "loan.msg.reopened" : lend ? "loan.msg.writtenOff" : "loan.msg.forgiven"), () => {
    const x = loan(l.id);
    x.status = back ? "open" : "writeoff";
  });
}
function deleteLoan() {
  const id = F.id;
  if (String(id).startsWith("cf-pay-")) return;
  closeSheet();
  withUndo(T("common.deleted"), () => {
    deleteEntries(S.txns.filter(t => t.type === "loan" && t.loan === id).map(t => t.id)); // with the payments' fees
    S.loans = S.loans.filter(l => l.id !== id); // even one left without a draw (a hand-made backup)
  });
}
/* Records a payment on loan l with its add-on (add: a loan's transfer charge, a lending's extra, a tip on top), as an
   entry linked both ways through setAddOn(): off or into the same account, on the same day. Fresh objects on every
   call, since a change runs more than once (tried, the overdraw check, then for real). False when the add-on is
   refused (the change is then not saved). */
function addPayment(l, pid, ts, amount, account, date, add) {
  const p = {
    id: pid,
    ts,
    type: "loan",
    dir: l.kind === "lend" ? "in" : "out",
    loan: l.id,
    amount,
    account,
    date,
    note: "",
  };
  S.txns.push(p);
  return !(add > 0) || setAddOn(p, l.kind === "lend" ? "extra" : "charge", rnd(add));
}
/* what a payment of amt on day `date` would cover of loan l's amounts on top (a lending's extra, a loan's charges), by
   the share-out loanInfo() makes; replacing payment id when that one is being edited */
function payCovers(l, amt, date, id) {
  const keep = S.txns,
    p = id
      ? { ...entry(id), amount: amt, date }
      : { id: "?", ts: Date.now(), type: "loan", dir: l.kind === "lend" ? "in" : "out", loan: l.id, amount: amt, date };
  S.txns = keep.filter(t => t.id !== id).concat(p);
  try {
    return loanInfo(l).topPaid[p.id] || 0;
  } finally {
    S.txns = keep;
  }
}
/* The message after a payment of amt (docs/specs/charges.md, "Saving"): with what it covered on top (top) and its add-on
   (add: a transfer charge, or a tip, which adds to the extra's figure), and " · all cleared" when it clears the loan */
function payMsg(l, cur, amt, top, add, done) {
  const M = n => money(n, cur);
  let m;
  if (l.kind === "lend")
    m =
      add > 0 && top > 0
        ? T("loan.msg.gotBackIncl", { amount: M(rnd(amt + add)), extra: M(rnd(top + add)) })
        : add > 0
          ? T("loan.msg.gotBackTip", { amount: M(amt), extra: M(add) })
          : top > 0
            ? T("loan.msg.gotBackIncl", { amount: M(amt), extra: M(top) })
            : T("loan.msg.gotBack", { amount: M(amt) });
  else
    m =
      add > 0 && top > 0
        ? T("loan.msg.paidBackInclX", { amount: M(amt), charges: M(top), charge: M(add) })
        : add > 0
          ? T("loan.msg.paidBackX", { amount: M(amt), charge: M(add) })
          : top > 0
            ? T("loan.msg.paidBackIncl", { amount: M(amt), charges: M(top) })
            : T("loan.msg.paidBack", { amount: M(amt) });
  return m + (done ? " · " + T("loan.msg.allCleared") : "");
}
/* The card's kinds on a loan's forms (docs/specs/charges.md, "Which form offers what"), for a new payment on loan l (t
   null) or entry t being edited: a loan's payment "+ Transfer charge"; a lending's payment "+ Add an extra" (a tip),
   or while it keeps one, the Charge card of a paid fee an older version recorded ("+ Add an extra" once it is
   removed); a lend's draw "+ Transfer charge" and "+ Add an extra" (owed on top); a borrow's draw "+ Add charges". */
function loanAddOnCard(l, t, cur, pre) {
  const lend = l.kind === "lend",
    a = t ? addOnOf(t) : null,
    row = (kind, n, more) => ({ kind, open: n > 0, value: n > 0 ? amtPre(n, cur) : "", ...more });
  if (t && t.principal)
    return addOnCard(
      lend ? [row("xcharge", a ? a.amount : 0), row("extra", t.onTop)] : [row("charges", t.onTop)],
      cur,
      { pre }
    );
  if (!lend) return addOnCard([row("xcharge", a ? a.amount : 0)], cur, { pre });
  const fee = a && a.type === "expense" ? a : null,
    tip = a && a.type === "income" ? a : null;
  return addOnCard(
    (fee ? [row("charge", fee.amount, { once: true })] : []).concat(row("extra", tip ? tip.amount : 0)),
    cur,
    { pre, one: true }
  );
}
/* The previews on the loan sheet's card and on its Edit (docs/specs/charges.md, "Previews"), each one line with the
   figures in bold: a payment's only when it carries an add-on or covers part of an amount on top ("● Bank −৳5,200.00 ·
   loan ৳5,000.00 + transfer charge ৳200.00", "● Bkash +৳1,250.00 · lending ৳1,100.00 + extra ৳150.00"); a draw's as
   its form's ("● Bkash −৳1,100.00 · Rafi owes ৳1,250.00"). Empty until the amount is a number; a card that isn't yet
   one adds nothing. */
function loanPreviews() {
  const l = F && F.kind === "loan" && loan(F.id);
  if (!l) return;
  const one = $("#sheet .p"),
    two = $("#sheet2 .p"),
    t = F.editTxn && entry(F.editTxn);
  if (one && one.querySelector("#f-amt")) addOnPreview(one, loanPreview(l, one, "f", F.account, null));
  if (two && t && two.querySelector("#ed-amt")) addOnPreview(two, loanPreview(l, two, "ed", F.editAcc, t));
}
function loanPreview(l, sc, pre, accId, t) {
  const a = acc(accId),
    amt = a ? keptAmt(evalAmt(sc.querySelector("#" + pre + "-amt").value), a.currency) : 0;
  if (!a || !(amt > 0)) return "";
  const lend = l.kind === "lend",
    cur = a.currency,
    ao = addOnKept(sc, cur),
    b = x => "<b>" + esc(x) + "</b>",
    M = n => ({ html: b(money(n, cur)) }),
    line = (n, part) => accTag(a) + " " + b(signed(n, cur)) + " · " + part;
  if (t && t.principal) {
    const x = (lend && ao.xcharge) || 0,
      owes = rnd(amt + x + (lend ? ao.extra || 0 : ao.charges || 0)),
      who = loanWho(l);
    return lend
      ? line(-(amt + x), TH("prev.owes", { who, amount: M(owes) }))
      : line(amt, TH("prev.youOweWho", { who, amount: M(owes) }));
  }
  const d = sc.querySelector("#" + pre + "-date"),
    top = payCovers(l, amt, (d && d.dataset.v) || today(), t ? t.id : null);
  if (lend) {
    const fee = ao.charge || 0,
      tip = ao.extra || 0;
    if (fee > 0) return line(amt - fee, TH("prev.lendOff", { amount: M(amt), charge: M(fee) }));
    return top + tip > 0
      ? line(amt + tip, TH("prev.lendExtra", { amount: M(rnd(amt - top)), extra: M(rnd(top + tip)) }))
      : "";
  }
  const x = ao.xcharge || 0;
  if (!(top > 0) && !(x > 0)) return "";
  return line(
    -(amt + x),
    top > 0 && x > 0
      ? TH("prev.loanChargesX", { amount: M(rnd(amt - top)), charges: M(top), charge: M(x) })
      : top > 0
        ? TH("prev.loanCharges", { amount: M(rnd(amt - top)), charges: M(top) })
        : TH("prev.loanX", { amount: M(amt), charge: M(x) })
  );
}
function payLoan() {
  const l = loan(F.id);
  if (!l) return;
  if (String(l.id).startsWith("cf-loan-")) {
    if (sbIsConnected()) sbOpenReceiveSheet(l.id);
    else snack("Conecte sua conta para registrar o recebimento.");
    return;
  }
  /* payable CapitalFlow nunca paga pelo caminho local: vai para a RPC oficial */
  if (String(l.id).startsWith("cf-pay-")) {
    sbOpenPayPayableSheet(l.id);
    return;
  }
  const i = loanInfo(l),
    v = readVals(),
    amt = evalAmt(v.amount),
    lend = l.kind === "lend";
  const missing = [];
  if (!(shown(amt, i.cur) > 0)) missing.push([$("#f-amt"), T("common.enterAmount")]);
  if (!acc(F.account))
    missing.push([
      $("#f-acc-box"),
      activeAccounts().some(a => a.currency === i.cur)
        ? T("common.pickAccount")
        : T("loan.noAccountIn", { cur: i.cur }),
    ]);
  if (missing.length) {
    missing.forEach(([el, msg], k) => fieldError(el, msg, k === 0));
    return;
  }
  /* the card: a loan's transfer charge, or a lending's extra (a tip on top) */
  const ao = addOnAmounts($("#sheet .p"), i.cur);
  if (!ao) return;
  const add = (lend ? ao.extra : ao.xcharge) || 0;
  /* asked only when the part over what is owed shows as more than 0 (what a save keeps, keptAmt()): paying the $66.67
     shown on a $66.667 tab, or $33.337 on $33.333, simply clears it, with no "$0.00 more" */
  if (keptAmt(rnd(amt - i.left), i.cur) > 0) {
    overpay(l, i, amt, F.account, v.date || today(), add);
    return;
  }
  const id = l.id,
    account = F.account,
    date = v.date || today(),
    done = shown(amt, i.cur) >= shown(i.left, i.cur),
    pid = newId(),
    ts = Date.now();
  const mutate = () => addPayment(l, pid, ts, amt, account, date, add);
  if (!tryChange(mutate)) {
    const row = document.querySelector("#sheet .aorow:not([hidden]) input");
    fieldError(row, T(lend ? "extra.notNumber" : "charge.notNumber")); // never saved without the add-on it was given
    return;
  }
  saveChecked(mutate, date, payMsg(l, i.cur, amt, payCovers(l, amt, date, null), add, done), { row: id });
}
/* Someone paid back more than they owed, or you did (docs/specs/charges.md, "Paid more than owed"): what is owed is
   i.left, the amounts on top included. The payment of i.left clears this loan with the card's add-on (add), and the
   extra is either on that payment, added to its add-on (a lending's extra on top, counted as income; a loan's
   transfer charge, counted as spending), or a new loan the other way. Either way the account gets or gives the full
   amount. A refused add-on saves nothing (tryChange). */
function overpay(l, i, amt, account, date, add) {
  const lend = l.kind === "lend",
    who = loanWho(l),
    extra = rnd(amt - i.left),
    cur = i.cur,
    pid = newId(),
    nid = newId(),
    qid = newId(),
    ts = Date.now();
  /* the payment that clears this loan, with its add-on (and the extra on it, when that's the answer); false when the
     add-on is refused */
  const clear = more => !(i.left > 0) || addPayment(l, pid, ts, i.left, account, date, rnd(add + (more || 0)));
  const book = (mutate, msg, row) => {
    if (!tryChange(mutate)) {
      snack(T(lend ? "extra.notNumber" : "charge.notNumber")); // never saved without the add-on it was given
      return;
    }
    saveChecked(mutate, date, msg, { row });
  };
  const asLoan = () =>
    book(
      () => {
        if (!clear()) return false;
        S.loans.push({
          id: nid,
          ts,
          kind: lend ? "borrow" : "lend",
          person: l.person,
          account,
          date,
          note: "",
          status: "open",
        });
        S.txns.push({
          id: qid,
          ts: ts + 2,
          type: "loan",
          dir: lend ? "in" : "out",
          loan: nid,
          principal: true,
          amount: extra,
          account,
          date,
          note: "",
        });
      },
      T(lend ? "loan.over.lendToLoan" : "loan.over.loanToLend", {
        who,
        amount: hideFig(money(extra, cur), "loan:" + l.id),
      }),
      nid
    );
  /* the message names the whole add-on, the one typed included, as saved */
  const onIt = () =>
    book(
      () => clear(extra),
      T(lend ? "loan.over.asExtraMsg" : "loan.over.asChargeMsg", {
        who,
        amount: hideFig(money(rnd(add + extra), cur), "loan:" + l.id),
      }),
      l.id
    );
  const k = "loan:" + l.id, // hidden: what is paid over would tell what was left
    v = { who, amount: hideFig(money(extra, cur), k), owed: hideFig(money(i.left, cur), k) };
  choiceDialog(
    T(lend ? "loan.over.theyPaid" : "loan.over.youPaid", v),
    T(lend ? "loan.over.askLendOr" : "loan.over.askBorrowOr", v),
    [
      { role: "main", label: T(lend ? "loan.over.asExtra" : "loan.over.asCharge"), run: onIt },
      { role: "alt", label: T(lend ? "loan.over.asLoan" : "loan.over.asLend"), run: asLoan },
      { role: "out", label: T("common.goBack") },
    ]
  );
}
/* dropped on Cleared: ask how it was cleared, because one way moves money */
function clearLoan(id) {
  const l = loan(id);
  if (!l) return;
  const i = loanInfo(l),
    lend = l.kind === "lend",
    who = loanWho(l);
  if (!i.open) return;
  const account = payAccount(l, i),
    pid = newId(),
    ts = Date.now();
  const paid = () => {
    if (!account) {
      snack(T("loan.noAccountRecord", { cur: i.cur }));
      return;
    }
    /* everything left, the amounts on top included, with a payment's message */
    const mutate = () => {
      addPayment(l, pid, ts, i.left, account, today(), 0);
    };
    guardOverdraw(mutate, today(), () => {
      V.showCleared = true;
      withUndo(payMsg(l, i.cur, i.left, payCovers(l, i.left, today(), null), 0, true), mutate, { row: id });
    });
  };
  const off = () => {
    V.showCleared = true;
    withUndo(
      T(lend ? "loan.msg.writtenOff" : "loan.msg.forgiven"),
      () => {
        loan(id).status = "writeoff";
      },
      { row: id }
    );
  };
  /* with no account in the loan's currency, a payment can't be recorded: only writing it off is offered */
  const v = { who, amount: hideFig(money(i.left, i.cur)), account: account ? acc(account).name : "", cur: i.cur },
    offText = T(lend ? "loan.clear.writeOff" : "loan.clear.forgive");
  askDialog(
    T(lend ? "loan.clear.titleLend" : "loan.clear.titleBorrow", v),
    sentences(
      T(lend ? "loan.clear.owesYou" : "loan.clear.youOwe", v),
      T(account ? (lend ? "loan.clear.into" : "loan.clear.from") : "loan.clear.noAccount", v)
    ),
    account ? T(lend ? "loan.clear.gotAll" : "loan.clear.paidAll") : offText,
    account ? paid : off,
    account ? { alt: [offText, off] } : undefined
  );
}
/* back to open: a written-off one just reopens; a fully paid one drops its latest payment (the user's choice) */
function reopenLoan(id) {
  const l = loan(id);
  if (!l) return;
  const i = loanInfo(l),
    lend = l.kind === "lend",
    who = loanWho(l);
  if (i.st === "writeoff") {
    withUndo(
      T(lend ? "loan.msg.owesAgain" : "loan.msg.oweAgain", { who, amount: hideFig(money(i.unpaid, i.cur)) }), // the top too
      () => {
        loan(id).status = "open";
      },
      { row: id }
    );
    buzz("confirm");
    return;
  }
  if (i.st !== "cleared") return;
  const last = i.pays.slice().sort(byNewest)[0];
  if (!last) return;
  withUndo(
    T(lend ? "loan.msg.owesAgain" : "loan.msg.oweAgain", { who, amount: hideFig(money(last.amount, i.cur)) }),
    () => {
      deleteEntries([last.id]); // with its fee
      loan(id).status = "open";
    },
    { row: id }
  );
  buzz("confirm");
}
/* the snooze, +1 day / +1 week on a due reminder, tapped on day `on` (default today): every unpaid draw due by then,
   else the next one, moves on from whichever is later, its due date or that day */
function extendLoan(l, days, on) {
  on = on || today();
  const i = loanInfo(l),
    due = i.draws.filter(t => i.rem[t.id] > 0 && t.due && t.due <= on), // what the reminder was about
    list = due.length ? due : [i.dueDraw || i.draws[i.draws.length - 1]];
  list.forEach(t => {
    if (t) t.due = addDays(t.due && t.due > on ? t.due : on, days);
  });
}
