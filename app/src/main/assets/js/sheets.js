/*
 * sheets.js — Entry sheets: spending / income, transfer, balance fix, the account sheet and account / category / asset
 * forms, and the entries list; the charge and extra card the forms share.
 */
"use strict";

/* archiving an account that still holds money (or owes it) asks first: its balance leaves the totals */
function setArchived(id, on) {
  const a = acc(id);
  if (!a || a.archived === on) return;
  const go = () =>
    withUndo(
      T(on ? "account.archivedMsg" : "account.backMsg", { name: a.name }),
      () => {
        acc(id).archived = on;
      },
      { row: id }
    );
  const bal = balances()[id] || 0;
  if (!on || Math.abs(bal) < 0.0005) return go();
  askDialog(
    T("account.archiveQ", { name: a.name }),
    T(bal > 0 ? "account.archiveHas" : "account.archiveOwes", {
      amount: hideFig(money(Math.abs(bal), a.currency), "acc:" + id),
    }),
    T("account.archive"),
    go
  );
  render(); // a dragged row goes back to its place until the answer
}
function assetForm(id) {
  if (!id && !S.settings.cur) return pickMainCur(() => assetForm());
  const x = id
    ? S.assets.find(a => a.id === id)
    : { name: "", e: "", i: "diamond", c: "#a646c9", value: "", currency: S.settings.cur };
  if (!x) return;
  /* balances hidden: an asset's value starts empty, and kept as it is unless one is typed (saveAsset) */
  const keep = !!id && hidden("asset:" + id);
  F = { kind: "assetf", id, cur: x.currency, i: x.i || "", e: x.e || "", col: x.c || "#a646c9", keep };
  let h =
    emblemEditor({ i: F.i, e: F.e, c: F.col }) +
    '<label class="field"><span>' +
    TH("common.name") +
    '</span><input id="f-aname" value="' +
    esc(x.name) +
    '" maxlength="30" placeholder="' +
    TH("asset.example") +
    '"></label>';
  h +=
    '<div class="row"><div class="field"><span>' +
    TH("common.currency") +
    '</span><button class="fieldbtn" id="f-cur" data-act="pick-assetcur"><span>' +
    esc(x.currency) +
    "</span>" +
    ic("down") +
    "</button></div>" +
    '<label class="field"><span>' +
    TH("asset.worth") +
    '</span><input id="f-aval" inputmode="decimal" autocomplete="off" value="' +
    esc(keep ? "" : x.value) +
    '" placeholder="' +
    (keep ? HIDE_DOTS : "0") +
    '"></label></div>';
  h +=
    '<div class="gap"></div><div class="gap"></div><button class="btn" data-act="asset-save">' +
    TH(id ? "common.save" : "asset.add") +
    "</button>";
  if (id)
    h += '<div class="gap"></div><button class="btn danger" data-act="asset-del">' + TH("common.delete") + "</button>";
  openSheet(T(id ? "asset.edit" : "asset.new"), h);
}
function saveAsset() {
  const name = $("#f-aname").value.trim(),
    raw = $("#f-aval").value.trim(),
    val = raw ? evalAmt(raw) : 0;
  const missing = [];
  if (!name) missing.push([$("#f-aname"), T("common.nameIt")]);
  if (val == null) missing.push([$("#f-aval"), T("asset.notNumber")]);
  if (missing.length) {
    missing.forEach(([el, msg], i) => fieldError(el, msg, i === 0));
    return;
  }
  /* its value was hidden and nothing typed: it stays as it was, never 0 */
  const data = { name, i: F.i, e: F.e, c: F.col, ...(F.keep && !raw ? {} : { value: val }), currency: F.cur },
    id = F.id;
  closeSheet();
  /* "Saved" with Undo, as every other change: a new value typed over the old one can be taken back */
  withUndo(T("common.saved"), () => {
    const x = id && S.assets.find(a => a.id === id);
    if (x) Object.assign(x, data);
    else S.assets.push(Object.assign({ id: newId() }, data));
  });
}
function deleteAsset() {
  const id = F.id;
  closeSheet();
  withUndo(T("asset.deleted"), () => {
    S.assets = S.assets.filter(x => x.id !== id);
  });
}
/* account chips; the picked one is tinted in its account's colour (.acchip); addAct: a dashed "Add account" chip at the end.
   Every option shows, biggest balance first with the balance on the chip (Sócrates, 23/12/2026:
   "tem q colocar aí todas as opções de recebimento para escolher") — same order as the home lists
   (sortMixedAccounts: account balance / card available, archived last), privacy dots included. */
const accChips = (act, sel, disabled, list, addAct) => {
  const b = balances();
  const accounts = sortMixedAccounts(list || activeAccounts(), b);
  /* a selector mixing accounts and cards tags every chip Conta/Cartão, like every mixed list */
  const mixed = accounts.some(a => a.type === "card") && accounts.some(a => a.type !== "card");
  return (
    '<div class="chips accstrip" id="' +
    act +
    '-box">' +
    accounts
      .map(
        a =>
          '<button class="chip lead acchip acstack" data-act="' +
          act +
          '" data-v="' +
          a.id +
          '" aria-pressed="' +
          (a.id === sel) +
          '"' +
          accVar(a) +
          (a.id === disabled ? " disabled" : "") +
          ">" +
          chipEmb(accEmb(a)) +
          '<span class="chn" dir="auto">' +
          esc(accInstLabel(a)) +
          "</span>" +
          '<span class="chbal">' +
          figHTML(mixedFigureOf(a, b)) +
          "</span>" +
          (mixed ? kindTag(a) : "") +
          "</button>"
      )
      .join("") +
    (addAct
      ? '<button class="chip addnew" data-act="' + addAct + '">' + ic("add") + TH("account.add") + "</button>"
      : "") +
    "</div>"
  );
};
function accChoices(...keep) {
  const l = activeAccounts();
  keep.forEach(id => {
    const k = acc(id);
    if (k && k.archived && !l.includes(k)) l.push(k);
  });
  return l;
}
/* the dashed "Add" tile ending a grid of categories (Settings, the entry form) */
const addTile = (act, v) =>
  '<button class="cat tile-add" data-act="' +
  act +
  '" data-v="' +
  esc(v) +
  '" aria-label="' +
  TH("category.add") +
  '"><span class="ci">' +
  ic("add") +
  '</span><span class="cn">' +
  TH("common.add") +
  "</span></button>";
/* the categories of the entry form, the "Add" tile at the end */
const catBtns = (list, sel) =>
  list
    .map(
      c =>
        '<button class="cat" data-act="f-cat" data-v="' +
        esc(c.id) +
        '" aria-pressed="' +
        (c.id === sel) +
        '">' +
        emblem(c, "ci") +
        '<span class="cn" dir="auto">' +
        esc(catName(c)) +
        "</span></button>"
    )
    .join("") + addTile("f-cat-new", "");
const catChipInner = k => emblem(k, "ci") + esc(catName(k)) + ic("down");
/* who was paid ("Paid to") or who paid ("Received from"), with earlier names offered under it as you type
   (payeeSuggest) */
const payeeField = (inc, v) =>
  '<input id="f-payee" maxlength="40" autocomplete="off" dir="auto" placeholder="' +
  TH(inc ? "entry.receivedFrom" : "entry.paidTo") +
  '" aria-label="' +
  TH(inc ? "entry.receivedFrom" : "entry.paidTo") +
  '" value="' +
  esc(v) +
  '">';
const payeeSug = '<div class="chips" id="f-payee-sug" hidden></div>';
/* every payee written so far, once per name whatever its case or accents (curFold), in its newest spelling: names used
   on this kind of entry first, then newest first. Made at the first letter typed, kept while the form is open. */
function payeeIndex() {
  if (F.payees) return F.payees;
  const by = new Map(), // folded name → its payee
    folded = new Map(); // each spelling folded once (thousands of entries, a few hundred names)
  S.txns.forEach(t => {
    if (!t.payee || t.feeOf || (t.type !== "expense" && t.type !== "income")) return;
    const name = t.payee.trim();
    if (!folded.has(name)) folded.set(name, curFold(name));
    const key = folded.get(name);
    if (!by.has(key)) by.set(key, { key, words: curWords(key), date: "", ts: 0 });
    const p = by.get(key);
    if (t.type === F.type) p.same = true;
    if (cmpDay(t.date, p.date) > 0 || (t.date === p.date && (t.ts || 0) >= p.ts)) {
      p.name = name;
      p.date = t.date;
      p.ts = t.ts || 0;
    }
  });
  return (F.payees = [...by.values()].sort(
    (a, b) => (b.same ? 1 : 0) - (a.same ? 1 : 0) || cmpDay(b.date, a.date) || b.ts - a.ts
  ));
}
/* a name offered under a field (a payee, a person): a compact chip (as the Filters sheet's: 34px to see, 48px to tap
   through the row gap), the name that picks it and its own ✕ that takes it out of the suggestions (`kind`: "people" or
   "payees"; hideName) */
const nameChip = (kind, act, v, name) =>
  '<span class="nchip"><button class="nchip-pick" data-act="' +
  act +
  '" data-v="' +
  esc(v) +
  '"><span class="chn" dir="auto">' +
  esc(name) +
  '</span></button><button class="nchip-x" data-act="name-hide" data-v="' +
  kind +
  ":" +
  esc(name) +
  '" aria-label="' +
  esc(T("suggest.removeName", { name })) +
  '">' +
  ic("close") +
  "</button></span>";
/* the names taken out of the suggestions (folded), per kind */
const hiddenNames = kind => S.settings[kind === "people" ? "hiddenPeople" : "hiddenPayees"] || [];
/* a name's ✕: it leaves the suggestions (the entries keep it), with an Undo that leaves the form as it is */
function hideName(kind, name) {
  const key = kind === "people" ? "hiddenPeople" : "hiddenPayees",
    f = curFold(name).trim();
  if (!f || hiddenNames(kind).includes(f)) return;
  const redraw = () => {
    if (kind === "people") personSuggest(($("#f-person") || {}).value || "");
    else payeeSuggest(($("#f-payee") || {}).value || "");
  };
  S.settings[key] = [...hiddenNames(kind), f].slice(-200);
  save();
  redraw();
  const undo = () => {
    S.settings[key] = hiddenNames(kind).filter(x => x !== f);
    save();
    redraw();
    snack(T("common.undone"));
  };
  undo.keep = true; // the open form stays
  snack(T("suggest.removed", { name }), undo);
}
/* up to four earlier payees whose name or one of its words starts with what's typed (not one typed out in full) */
function payeeSuggest(q) {
  const el = $("#f-payee-sug"),
    qq = curFold(q.trim());
  if (!el || !F) return;
  const gone = hiddenNames("payees"),
    list = qq
      ? payeeIndex()
          .filter(
            p => p.key !== qq && !gone.includes(p.key) && (p.key.startsWith(qq) || p.words.some(w => w.startsWith(qq)))
          )
          .slice(0, 4)
      : [];
  el.hidden = !list.length;
  el.innerHTML = list.map(p => nameChip("payees", "f-payee-pick", p.name, p.name)).join("");
}
function pickPayee(name) {
  const el = $("#f-payee");
  if (el) {
    el.value = name;
    el.focus({ preventScroll: true });
  }
  $("#f-payee-sug").hidden = true;
  parcRecognize();
  catSuggestFromText();
}
/* categoria provável pela descrição/histórico (28/12/2026): enquanto ele
   não escolheu na mão, beneficiário/descrição que casam com o histórico
   ou com palavra conhecida pré-selecionam a categoria, corrigível no
   chip; sem pista, nada muda e salvar usa a neutra (saveTx). */
function catSuggestFromText() {
  if (!F || F.kind !== "tx" || F.id || F.catTouched || typeof bankNotifProbableCat !== "function") return;
  const text = [($("#f-payee") || {}).value, ($("#f-note") || {}).value].filter(Boolean).join(" ").trim();
  if (text.length < 3) return;
  const found = bankNotifProbableCat({ kind: "", merchant: text, _dir: F.type === "income" ? "in" : "out" });
  if (!found || found.id === F.cat) return;
  F.cat = found.id;
  const chip = $("#f-catchip"),
    row = $("#f-catrow"),
    grid = $("#f-catgrid"),
    lbl = $("#f-catlbl");
  if (chip && cat(found.id)) chip.innerHTML = catChipInner(cat(found.id));
  if (row) row.hidden = false;
  if (grid) grid.hidden = true;
  if (lbl) lbl.hidden = true;
  setPressed("f-cat", found.id);
}
/* Compra parcelada na folha (item 32, paridade CapitalFlow 1.0.1128):
   reconhecimento na descrição/aviso pré-preenche parcela atual, total e
   sentido do valor até a pessoa mexer nos campos — ajuste manual sempre
   vence, apagar o padrão desfaz. Ambíguo sinaliza e exige escolher o
   sentido e confirmar a parcela atual; nunca chuta. Salvar grava UMA
   despesa pelo total restante com as futuras vinculadas (parc.js). */
function parcBlank() {
  return {
    on: false,
    n: 1,
    total: 2,
    kind: "per",
    ambiguous: false,
    kindChosen: true,
    startConfirmed: true,
    touched: false,
    applied: false,
    recognized: null,
  };
}
function parcFromHint(h) {
  const p = parcBlank();
  p.recognized = h;
  p.n = h.n;
  p.total = h.total;
  p.kind = h.kind === "total" ? "total" : "per";
  p.ambiguous = !!h.ambiguous;
  p.kindChosen = !h.ambiguous;
  p.startConfirmed = !h.ambiguous;
  p.on = true;
  p.applied = !h.ambiguous;
  return p;
}
/* reconhecimento ao vivo na descrição (manual): só enquanto ninguém mexeu
   nos campos de parcela */
function parcRecognize() {
  if (!F || F.kind !== "tx" || F.type !== "expense" || !F.parc || F.parc.touched || F.parc.fromNotif || F.id) return;
  const text = [($("#f-payee") || {}).value, ($("#f-note") || {}).value].filter(Boolean).join(" ");
  let h = parseInstallmentText(text, "manual");
  /* "10x de R$ 90" com valor 1.000 não fecha nem parcela nem total:
     ambíguo, nunca multiplica no chute */
  if (h && !h.ambiguous && h.perCents > 0) {
    const cents = Math.round((evalAmt(($("#f-amt") || {}).value) || 0) * 100);
    if (cents > 0 && cents !== h.perCents && Math.abs(h.perCents * h.total - cents) > h.total)
      h = { ...h, kind: "amb", ambiguous: true, reason: "parc.reasonConflict" };
    else if (cents > 0 && cents !== h.perCents) h = { ...h, kind: "total" };
  }
  const before = JSON.stringify(F.parc);
  if (!h) {
    if (F.parc.applied || F.parc.recognized) F.parc = parcBlank();
  } else if (h.ambiguous) {
    /* ambíguo só sinaliza; não pré-preenche parcela (igual ao CF) */
    const keep = F.parc.applied ? parcBlank() : F.parc;
    const sameAmb =
      keep.recognized && keep.recognized.ambiguous && keep.recognized.n === h.n && keep.recognized.total === h.total;
    F.parc = {
      ...keep,
      recognized: h,
      n: h.n,
      total: h.total,
      ambiguous: true,
      kindChosen: sameAmb ? keep.kindChosen : false,
      startConfirmed: sameAmb ? keep.startConfirmed : false,
    };
  } else {
    F.parc = parcFromHint(h);
  }
  if (JSON.stringify(F.parc) !== before) parcSync();
}
function parcSummaryText() {
  const p = F && F.parc;
  if (!p || !p.on) return "";
  const amt = evalAmt(($("#f-amt") || {}).value);
  const cents = Math.round((Number(amt) || 0) * 100);
  if (!(cents > 0) || !parcValidPair(p.n, p.total)) return "";
  const a = parcAmounts(cents, p.n, p.total, p.kind);
  const cur = (acc(F.account) || {}).currency || "BRL";
  return T("parc.summary", {
    n: p.n,
    total: p.total,
    per: hideFig(money(a.perCents / 100, cur)),
    totalAmt: hideFig(money(a.totalCents / 100, cur)),
    remaining: a.remaining,
    remainingAmt: hideFig(money(a.remainingCents / 100, cur)),
  });
}
function parcBlockHtml() {
  const p = F.parc;
  const a = acc(F.account);
  if (!p || F.type !== "expense" || (!p.on && !p.recognized && (!a || a.type !== "card"))) return "";
  const seg = (act, v, label, pressed) =>
    '<button data-act="' + act + '" data-v="' + v + '" aria-pressed="' + !!pressed + '">' + label + "</button>";
  /* identidade simples (28/12/2026): compra no cartão sem reconhecimento não
     mostra alternador À vista/Parcelada — decisão já tomada vira um botão
     discreto "+ Parcelada", como o "+ taxa". Reconhecida ou ligada, abre. */
  if (!p.on && !p.recognized)
    return (
      '<div class="parc-box"><button type="button" class="btn tonal parc-add" data-act="f-parc-mode" data-v="parc">+ ' +
      TH("parc.modeParc") +
      "</button></div>"
    );
  let h =
    '<div class="parc-box"><div class="bn-dir parc-dir" role="group" aria-label="' +
    TH("parc.modeParc") +
    '">' +
    seg("f-parc-mode", "cash", TH("parc.modeCash"), !p.on) +
    seg("f-parc-mode", "parc", TH("parc.modeParc"), p.on) +
    "</div>";
  if (p.on) {
    h +=
      '<div class="row parc-fields"><label class="field"><span>' +
      TH("parc.current") +
      '</span><input id="f-parc-n" inputmode="numeric" autocomplete="off" value="' +
      p.n +
      '"></label><label class="field"><span>' +
      TH("parc.totalCount") +
      '</span><input id="f-parc-total" inputmode="numeric" autocomplete="off" value="' +
      p.total +
      '"></label></div>' +
      /* reconhecida sem ambiguidade: alternador só ambíguo/manual */
      (!p.recognized || p.ambiguous
        ? '<div class="lbl">' +
          TH("parc.amountIs") +
          '</div><div class="bn-dir parc-dir" role="group" aria-label="' +
          TH("parc.amountIs") +
          '">' +
          seg("f-parc-kind", "per", TH("parc.amountPer"), p.kind === "per" && p.kindChosen) +
          seg("f-parc-kind", "total", TH("parc.amountTotal"), p.kind === "total" && p.kindChosen) +
          "</div>"
        : "");
    if (p.ambiguous && !p.startConfirmed)
      h +=
        '<button class="btn tonal parc-confirm" data-act="f-parc-confirm">' +
        esc(T("parc.confirmCurrent", { n: p.n, total: p.total })) +
        "</button>";
    h += '<p class="parc-summary" id="parc-summary" role="status">' + esc(parcSummaryText()) + "</p>";
  }
  return h + "</div>";
}
function parcSync() {
  const box = $("#f-parc");
  if (box) box.innerHTML = parcBlockHtml();
}
function parcSummarySync() {
  const el = $("#parc-summary");
  if (el) el.textContent = parcSummaryText();
}
function parcMode(v) {
  const p = F.parc;
  if (!p) return;
  p.touched = true;
  p.applied = false;
  const wasOn = p.on;
  p.on = v === "parc";
  /* desligar parcelamento de edição/aviso: o campo estava com o valor da
     parcela; à vista vale o total restante, não uma parcela só */
  if (wasOn && !p.on && F.id && parcValidPair(p.n, p.total)) {
    const cents = Math.round((evalAmt(($("#f-amt") || {}).value) || 0) * 100);
    if (cents > 0) {
      const remaining =
        p.origRemainingCents > 0 &&
        cents === p.origAmtCents &&
        p.n === p.origN &&
        p.total === p.origTotal &&
        p.kind === p.origKind
          ? p.origRemainingCents
          : parcAmounts(cents, p.n, p.total, p.kind).remainingCents;
      const amtEl = $("#f-amt");
      if (amtEl) amtEl.value = amtPre(remaining / 100, "BRL");
      p.cashConvertedFromCents = cents;
      p.cashConvertedCents = remaining;
    }
  }
  /* religar desfaz a conversão se o campo não foi mexido */
  if (!wasOn && p.on && F.id && p.cashConvertedCents > 0) {
    const cents = Math.round((evalAmt(($("#f-amt") || {}).value) || 0) * 100);
    if (cents === p.cashConvertedCents) {
      const amtEl = $("#f-amt");
      if (amtEl) amtEl.value = amtPre(p.cashConvertedFromCents / 100, "BRL");
    }
    p.cashConvertedCents = 0;
    p.cashConvertedFromCents = 0;
  }
  if (p.on && p.recognized && p.recognized.ambiguous) {
    p.n = p.recognized.n;
    p.total = p.recognized.total;
    p.ambiguous = true;
    p.kindChosen = false;
    p.startConfirmed = false;
  }
  parcSync();
}
function parcKind(v) {
  const p = F.parc;
  if (!p) return;
  p.touched = true;
  p.applied = false;
  p.kind = v === "total" ? "total" : "per";
  p.kindChosen = true;
  parcSync();
}
function parcConfirmCurrent() {
  if (!F.parc) return;
  F.parc.touched = true;
  F.parc.startConfirmed = true;
  parcSync();
}
/* draft: the form as it was before Add category / Add account (txQuickAdd), filled back in over everything else.
   Spent has "+ Add a charge" and its card under the account chips (docs/specs/charges.md, "The buttons"), open from
   the start for a purchase that has one; Received has none. */
function txSheet(id, type, catId, draft) {
  if (!id && !activeAccounts().length) {
    snack(T("account.addFirst"));
    accForm(null, () => txSheet(id, type, catId));
    return;
  }
  const t = id ? entry(id) : null;
  if (id && !t) {
    snack(T("entry.gone"));
    return;
  }
  if (t && t.type === "transfer") {
    trSheet(id);
    return;
  }
  if (t && t.type === "adjust") {
    adjSheet(id);
    return;
  }
  if (t && t.type === "loan") {
    loanOpen(t.loan);
    return;
  }
  /* a fee opens what it was charged on: its transfer or its loan */
  if (t && t.feeOf && S.txns.some(x => x.id === t.feeOf)) {
    txSheet(t.feeOf);
    return;
  }
  type = t ? t.type : type;
  const inc = type === "income";
  const last = inc ? S.settings.lastAccIn : S.settings.lastAcc;
  const def = acc(last) && !acc(last).archived ? last : (activeAccounts()[0] || {}).id;
  const d = draft;
  F = {
    kind: "tx",
    id,
    type,
    cat: d ? d.cat : t ? t.cat : catId || null, // provável/neutra pré-selecionada quando há pista; grade continua p/ corrigir
    catTouched: !!(t || catId),
    account: (d && d.account) || (t ? t.account : def),
  };
  if (d && d.fixOpt) F.fixOpt = d.fixOpt;
  if (d && d.notifKey) F.notifKey = d.notifKey; // sugestão de notificação: salvar marca o aviso como tratado
  if (d && d.notifItem) {
    F.notifItem = d.notifItem; // o aviso em si, p/ reconferir duplicidade ao salvar
    F.notifAckTxId = d.notifAckTxId || ""; // casamento já visto ("lançar mesmo assim")
  }
  /* parcela (item 32): rascunho recolocado vence; edição pré-preenche do
     metadado; aviso do radar pré-preenche do reconhecimento (ambíguo
     sinalizado); manual reconhece da descrição ao abrir/digitar */
  F.parc = parcBlank();
  if (d && d.parc) F.parc = { ...parcBlank(), ...d.parc };
  else if (t && t.parc && parcOf(t)) {
    const parc = parcOf(t);
    F.parc = {
      ...parcBlank(),
      on: true,
      n: parc.n,
      total: parc.total,
      kind: parc.kind,
      touched: true,
      /* edição sem mexer no valor não pode mudar centavos: o restante
         gravado vence o recálculo a partir da parcela arredondada */
      origN: parc.n,
      origTotal: parc.total,
      origKind: parc.kind,
      origAmtCents: parc.kind === "total" ? parc.totalCents : parc.perCents,
      origPerCents: parc.perCents,
      origTotalCents: parc.totalCents,
      origRemainingCents: Math.round(Number(t.amount) * 100),
    };
  } else if (!id && d && d.notifItem && typeof bankNotifInst === "function" && bankNotifInst(d.notifItem)) {
    F.parc = { ...parcFromHint(bankNotifInst(d.notifItem)), fromNotif: true };
  }
  const k = F.cat ? cat(F.cat) : null,
    a = acc(F.account),
    fee = inc ? null : addOnOf(t);
  let list = inc ? inCats() : outCats();
  if (k && k.kind === (inc ? "in" : "out") && !list.includes(k)) list = list.concat([k]);
  /* sem categoria repetida na janela: mesmo id ou mesmo nome (acentos/caixa
     ignorados) aparece uma vez só, mantendo a selecionada */
  {
    const seen = new Set();
    list = list.filter(c => {
      const key = catName(c)
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .toLowerCase()
        .trim();
      if (seen.has(c.id) || (seen.has(key) && c.id !== F.cat)) return false;
      seen.add(c.id);
      seen.add(key);
      return true;
    });
  }
  const payee = (d ? d.payee : t ? t.payee : "") || "";
  let h = "";
  let notifClientMode = false;
  let notifClientPanel = "";
  /* Folha simples de conferir (item 39, paridade CapitalFlow 1.0.1132):
     topo quem mandou + valor, linha única tipo · instituição · conta
     reconhecida, veredito só no alerta, resto recolhido, um primário
     curto inteiro no rodapé fixo. Recebimento de cliente traz as
     ferramentas embutidas na mesma folha (motor oficial v4/acordo),
     sem outra janela nem segunda entrada na Carteira. */
  if (!id && d && d.notifItem && typeof bankNotifBrand === "function") {
    const item = d.notifItem;
    const done = typeof bankNotifHandledInfo === "function" ? bankNotifHandledInfo(d.notifKey) : null;
    const invoices = !inc && typeof bankNotifInvoiceCandidates === "function" ? bankNotifInvoiceCandidates(item) : [];
    const clientLoans = inc && typeof bankNotifClientLoans === "function" ? bankNotifClientLoans() : [];
    const suggestion =
      inc && typeof bankNotifClientSuggestion === "function"
        ? bankNotifClientSuggestion(item)
        : { loan: null, candidates: [], strength: null, ambiguous: false };
    const canClient = clientLoans.length && !(done && done.how === "client");
    /* Cliente reconhecido (sugestão única, 28/12/2026: "Se ja
       reconheceu qual a necessidade de um botao aleatório?"): abre
       direto como entrada de cliente, sem alternador Cliente/Entrada
       comum. Trocar para entrada comum continua possível pelo caminho
       discreto dentro do Trocar; sem reconhecimento ou ambíguo, o
       alternador aparece como antes. */
    const recognizedUnique = !!(suggestion.loan && !suggestion.ambiguous);
    F.notifMode = d.notifMode || (canClient && (suggestion.loan || suggestion.ambiguous) ? "client" : "common");
    F.notifLoanId =
      d.notifLoanId !== undefined && d.notifLoanId !== null && d.notifLoanId !== ""
        ? d.notifLoanId
        : suggestion.loan
          ? suggestion.loan.id
          : "";
    F.notifDescDirty = !!d.notifDescDirty;
    notifClientMode = !!(canClient && F.notifMode === "client");
    const who = typeof bankNotifMerchant === "function" ? bankNotifMerchant(item) : "";
    const brandName = bankNotifBrand(item) ? bankNotifBrand(item).name : "";
    const info = typeof bankNotifAccountInfo === "function" ? bankNotifAccountInfo(item) : null;
    const classChip = (act, label, pressed, v) =>
      '<button class="chip lead" data-act="' +
      act +
      '"' +
      (v !== undefined ? ' data-v="' + esc(v) + '"' : "") +
      ' aria-pressed="' +
      !!pressed +
      '"><span class="chn">' +
      label +
      "</span></button>";
    h +=
      '<div class="bn-head"><span class="bn-head-who">' +
      esc(who && who !== brandName ? who : brandName) +
      '</span><span class="bn-head-amt">' +
      esc((inc ? "+" : "−") + money(Number(item.cents) / 100, "BRL")) +
      "</span></div>";
    /* direção reconhecida: sem alternador, só o caminho discreto p/
       trocar (28/12/2026); ambígua/sem reconhecimento: alternador */
    const dirRecognized = typeof bankNotifDirRecognized === "function" && bankNotifDirRecognized(item);
    h +=
      '<div class="bn-review-head">' +
      (dirRecognized
        ? '<button class="bn-dir-swap" data-act="bank-notif-dir" data-v="' +
          (inc ? "out" : "in") +
          '">' +
          (inc ? "Não é recebimento? Registrar como pagamento" : "Não é pagamento? Registrar como recebimento") +
          "</button>"
        : '<div class="bn-dir" role="group" aria-label="' +
          TH("bankNotif.dirLabel") +
          '"><button data-act="bank-notif-dir" data-v="out" aria-pressed="' +
          !inc +
          '">' +
          TH("bankNotif.dirPayment") +
          '</button><button data-act="bank-notif-dir" data-v="in" aria-pressed="' +
          inc +
          '">' +
          TH("bankNotif.dirIncome") +
          "</button></div>") +
      '<div class="bn-class-chips">' +
      (invoices.length && !(done && done.how === "invoice")
        ? invoices.length > 1
          ? invoices
              .map(
                c =>
                  '<button class="chip lead" data-act="bank-notif-class-invoice" data-v="' +
                  esc(c.accId) +
                  "|" +
                  esc(c.dueMonth) +
                  '" aria-pressed="false"><span class="chn">' +
                  TH("bankNotif.invoicePay") +
                  " · " +
                  esc(c.name) +
                  '</span><span class="muted small">' +
                  esc(money(c.amount, "BRL")) +
                  "</span></button>"
              )
              .join("")
          : classChip("bank-notif-class-invoice", TH("bankNotif.invoicePay"), false)
        : "") +
      (canClient && !(recognizedUnique && notifClientMode)
        ? classChip("bank-notif-mode", "Cliente", notifClientMode, "client") +
          classChip("bank-notif-mode", "Entrada comum", !notifClientMode, "common")
        : "") +
      (!inc
        ? '<details class="bn-class-more"><summary>É outra coisa?</summary><div class="bn-class-chips">' +
          (!(done && done.how === "loan") ? classChip("bank-notif-class-loan", TH("bankNotif.classLoan"), false) : "") +
          (!(done && ["transfer", "launched", "linked"].includes(done.how))
            ? classChip("bank-notif-class-transfer", TH("bankNotif.classTransfer"), false)
            : "") +
          "</div></details>"
        : "") +
      "</div></div>";
    if (notifClientMode) {
      const chosen = F.notifLoanId ? loan(F.notifLoanId) : null;
      /* só o cliente sugerido/escolhido à mostra (27/12/2026: grade de
         clientes consumia a tela); Trocar/Escolher abre busca + lista
         recolhida, escolher fecha. Candidatos ambíguos vêm primeiro. */
      const suggested = !!(chosen && suggestion.loan && chosen.id === suggestion.loan.id);
      const candIds = new Set(suggestion.candidates.map(l => l.id));
      const pickList = suggestion.candidates.concat(clientLoans.filter(l => !candIds.has(l.id)));
      notifClientPanel +=
        '<div class="bn-client-pick"><div class="bn-client-current">' +
        (chosen
          ? '<span class="bn-client-name">' +
            esc(loanWho(chosen)) +
            "</span>" +
            (suggested ? '<span class="bn-client-badge">Sugerido</span>' : "")
          : '<span class="bn-client-name muted">Nenhum cliente escolhido</span>') +
        '<button class="btn tonal bn-client-toggle" data-act="bank-notif-client-toggle" aria-expanded="false" aria-controls="bn-client-picker">' +
        (chosen ? "Trocar" : "Escolher") +
        '</button></div><div class="bn-client-picker" id="bn-client-picker" hidden>' +
        '<input id="bn-client-q" class="lsearch bn-client-q" type="search" placeholder="Buscar cliente" aria-label="Buscar cliente" autocomplete="off">' +
        '<div class="bn-client-list" role="group" aria-label="Cliente">' +
        pickList
          .map(
            l =>
              '<button class="bn-client-row" data-act="bank-notif-client-choose" data-v="' +
              esc(l.id) +
              '" data-name="' +
              esc(loanWho(l) + " " + (l.person || "")) +
              '" aria-pressed="' +
              !!(chosen && chosen.id === l.id) +
              '"><span class="bn-client-row-name">' +
              esc(loanWho(l)) +
              "</span>" +
              (suggestion.loan && l.id === suggestion.loan.id ? '<span class="bn-client-badge">Sugerido</span>' : "") +
              "</button>"
          )
          .join("") +
        '<p class="muted small bn-client-none" hidden>Nenhum cliente encontrado.</p></div>' +
        (recognizedUnique
          ? '<button class="bn-client-common" data-act="bank-notif-mode" data-v="common">Não é pagamento de cliente? Registrar como entrada comum</button>'
          : "") +
        "</div></div>";
      if (chosen && typeof sbSetupReceive === "function") {
        const destIsCf = info && String(info.id).startsWith("cf-acc-");
        const okSetup = sbSetupReceive(chosen.id, suggestion.instId || null, {
          amount: evalAmt(d.amt) || Number(item.cents) / 100,
          destAcc:
            d.notifDestAcc !== undefined && d.notifDestAcc !== null
              ? d.notifDestAcc
              : destIsCf
                ? info.id.slice("cf-acc-".length)
                : "",
          date: d.date || bankNotifDay(item),
          notifKey: d.notifKey,
          embedded: true,
          payer: who,
          method:
            d.notifMethod ||
            (/pix/i.test(String(item.kind || ""))
              ? "PIX"
              : /transfer/i.test(String(item.kind || ""))
                ? "BANK_TRANSFER"
                : /boleto/i.test(String(item.kind || ""))
                  ? "BOLETO"
                  : "PIX"),
          description: F.notifDescDirty ? d.note || "" : "",
          descDirty: F.notifDescDirty,
        });
        if (!okSetup) return; // recuperação/bloqueio já abriu a folha dele
        notifClientPanel += sbReceiveBodyHtml();
      } else {
        notifClientPanel += '<div class="gap"></div><button class="btn" id="rc-go" disabled>Escolha o cliente</button>';
      }
    }
  }
  const noteDate =
    '<div class="row notedate"><input id="f-note" placeholder="' +
    TH("entry.notePh") +
    '" maxlength="80" value="' +
    esc(d ? d.note : t ? t.note : "") +
    '" aria-label="' +
    TH("common.note") +
    '"><div class="nd-date">' +
    dateField("f-date", d ? (d.now ? entryDate() : d.date) : t ? t.date : entryDate(), {
      max: today(),
      now: d ? d.now : !t,
    }) +
    "</div></div>";
  if (notifClientMode) {
    h += notifClientPanel;
  } else {
    /* conferência de notificação: descrição sugerida (e data) em cima,
     antes das categorias — é o que ele lê primeiro p/ reconhecer */
    if (!id && d && d.notifItem) h += noteDate;
    h +=
      /* the picked category and who was paid, side by side (the box wraps below when the row is too narrow) */
      '<div class="row catrow" id="f-catrow"' +
      (k ? "" : " hidden") +
      '><button class="catchip" id="f-catchip" data-act="f-showcats" aria-expanded="false">' +
      (k ? catChipInner(k) : "") +
      "</button>" +
      payeeField(inc, payee) +
      "</div>" +
      payeeSug +
      '<div class="lbl" id="f-catlbl" style="margin-top:0"' +
      (k ? " hidden" : "") +
      ">" +
      TH(inc ? "entry.whatIn" : "entry.whatFor") +
      "</div>" +
      '<div class="catgrid" id="f-catgrid" style="margin-top:8px"' +
      (k ? " hidden" : "") +
      ">" +
      catBtns(list, F.cat) +
      "</div>";
    const editAmt =
      t && F.parc.on && parcOf(t)
        ? (F.parc.kind === "total" ? parcOf(t).totalCents : parcOf(t).perCents) / 100
        : t
          ? t.amount
          : 0;
    h += amtField("f-amt", a ? a.currency : "", t ? amtPre(editAmt, a && a.currency) : "", { curId: "amt-cur" });
    h +=
      '<div class="lbl">' +
      TH("common.account") +
      "</div>" +
      accChips("f-acc", F.account, null, accChoices(F.account), "f-acc-new");
    if (!inc) h += '<div id="f-parc">' + parcBlockHtml() + "</div>";
    /* the purchase's charge (the preview is in its card only: none while nothing is added) */
    if (!inc)
      h += addOnCard(
        [
          {
            kind: "charge",
            open: d ? d.charge != null : !!fee,
            value: d ? d.charge || "" : fee ? amtPre(fee.amount, (acc(fee.account) || {}).currency) : "",
          },
        ],
        a ? a.currency : ""
      );
    h += (id || !(d && d.notifItem) ? noteDate : "") + FIXOPT_BOX;
    h +=
      '<div class="gap"></div><div class="gap"></div><button class="btn" data-act="tx-save">' +
      ic("check") +
      TH(id ? "common.saveChanges" : "common.save") +
      "</button>";
    if (id)
      h += '<div class="gap"></div><button class="btn danger" data-act="tx-del">' + TH("common.delete") + "</button>";
  }
  openSheet(T(id ? (inc ? "entry.editIn" : "entry.editOut") : inc ? "entry.newIn" : "entry.newOut"), h);
  const entryLayer = $("#sheet").firstElementChild;
  if (entryLayer) entryLayer.classList.add("entry-sheet");
  /* a conta pré-selecionada aparece na faixa rolável, não escondida à direita */
  {
    const box = $("#f-acc-box"),
      chip = box && box.querySelector('[aria-pressed="true"]');
    if (box && chip) box.scrollLeft = Math.max(0, chip.offsetLeft - (box.clientWidth - chip.clientWidth) / 2);
  }
  if (d && $("#f-amt")) $("#f-amt").value = d.amt; // as it was shown (grouped the phone's way, or a sum like 12+3)
  if (!id && !(d && d.parc) && !(d && d.notifItem)) parcRecognize();
  parcSummarySync();
  txPreview();
  /* anti-fechar: a base é o formulário como abriu — recolocado de um rascunho (Add categoria/conta), a base
     original vem junto, para fechar depois continuar pedindo confirmação do que já estava digitado */
  if (d && d.base != null) SHEET_BASE["#sheet"] = d.base;
  else guardRebase();
  if (notifClientMode && typeof sbResetReceivePreview === "function" && $("#rc-amt")) {
    sbResetReceivePreview();
    sbRefreshReceiveControls();
  }
  if (!id && F.cat && !notifClientMode) focusAmt();
}
/* Spent's preview, at the bottom of its charge's card, the figures in bold: "● Credit card −৳1,150.00 · ৳1,000.00 +
   charge ৳150.00"; none until the amount and the charge are figures a save keeps (keptAmt()) */
function txPreview() {
  fixOptSync();
  const sc = $("#sheet .p");
  if (!sc || !F || F.kind !== "tx" || F.type === "income") return;
  const a = acc(F.account),
    cur = a ? a.currency : "";
  addOnCur(sc, cur);
  const amt = keptAmt(evalAmt(readVals().amount), cur),
    fee = addOnKept(sc, cur).charge || 0;
  if (!a || !(amt > 0) || !(fee > 0)) return addOnPreview(sc, "");
  const b = x => "<b>" + esc(x) + "</b>";
  addOnPreview(
    sc,
    accTag(a) +
      " " +
      b(signed(-rnd(amt + fee), cur)) +
      " · " +
      TH("prev.spend", { amount: { html: b(money(amt, cur)) }, charge: { html: b(money(fee, cur)) } })
  );
}
/* The fix option (fixes.js, docs/specs/plan-limits-cards.md §6.2): under the note and the day, just above Save, one
   card per side of the entry that could be part of a balance fix (a transfer can have one on each side). The whole
   card is the switch: the fix's day as its name, and what Save will leave as its description, worked out again as the
   form changes (no amount yet: the name alone). */
const FIXOPT_BOX = '<div id="fx-opts"></div>';
const FIX_EMB = { i: "balance", c: "#7a8190" }; // a balance fix's emblem, as its rows show it
/* the open form's change as it stands, for its fix option: {mutate, pick, none} (none: the sides with no amount yet,
   worked out with 1 for their direction), or null while it can't be one */
function fixOptDraft() {
  const v = readVals(),
    sc = $("#sheet .p"),
    draft = "fx-draft";
  if (!v.date || !sc || (F.id && !entry(F.id))) return null;
  let mutate, ids, none;
  if (F.kind === "tx") {
    const a = acc(F.account);
    if (!a) return null;
    const inc = F.type === "income",
      rawAmt = keptAmt(evalAmt(v.amount), a.currency),
      /* parcelada: o que sai do saldo é o total restante, não a parcela */
      amt =
        !inc && F.parc && F.parc.on && rawAmt && parcValidPair(F.parc.n, F.parc.total)
          ? parcAmounts(Math.round(rawAmt * 100), F.parc.n, F.parc.total, F.parc.kind).remainingCents / 100
          : rawAmt,
      fee = inc ? 0 : addOnKept(sc, a.currency).charge || 0,
      t = { type: F.type, amount: amt || 1, account: a.id, cat: F.cat || (inc ? "income" : "other"), date: v.date };
    mutate = txMutate(F.id, t, fee, draft, Date.now());
    ids = [a.id];
    none = [!amt, false];
  } else {
    const fa = acc(F.from),
      ta = acc(F.to);
    if (!fa || !ta || fa === ta) return null;
    const amt = keptAmt(evalAmt(v.amount), fa.currency),
      diff = fa.currency !== ta.currency,
      got = diff ? keptAmt(evalAmt(v.toAmount), ta.currency) : amt,
      x = { amount: amt || 1, account: fa.id, to: ta.id, date: v.date, note: "" };
    if (diff) x.toAmount = got || 1;
    mutate = trMutate(F.id, x, addOnKept(sc, fa.currency).xcharge || 0, draft, Date.now());
    ids = [fa.id, ta.id];
    none = [!amt, !amt || !got];
  }
  /* most entries have no fix on or after their day: nothing to work out */
  if (!S.txns.some(x => x.type === "adjust" && ids.includes(x.account) && x.date >= v.date)) return null;
  return { mutate, pick: () => entry(F.id || draft), none };
}
/* side i's card: what Save leaves with the switch as it stands (o: fixOptions()), its figures hidden with the
   balances (only what the fix covers shows: a fix's amount, like an entry's) */
function fixOptCard(i, o, none) {
  const a = acc(o.f.account) || { name: "?", currency: S.settings.cur },
    cur = a.currency,
    b = n => ({ html: "<b>" + esc(money(n, cur)) + "</b>" }),
    account = { html: bdi(a.name) },
    bal = o.on ? o.yes : o.off,
    part = o.on && o.k < Math.abs(o.e) - 0.0005,
    way = T(bal < o.now ? "fix.optDown" : "fix.optUp", { account: a.name }),
    h = hidden();
  let line = "";
  if (none)
    line = F.kind === "tr" ? bdi(a.name) : ""; // no amount yet: a transfer's two cards say which side is which
  else if (part)
    line = h
      ? TH("fix.optCoversHidden", { amount: b(o.k) }) + " · " + esc(way)
      : TH("fix.optCovers", { amount: b(o.k), account, balance: b(bal) });
  else if (shown(bal - o.now, cur) === 0)
    line = h ? TH("fix.optStaysHidden", { account }) : TH("fix.optStays", { account, amount: b(bal) });
  else line = h ? esc(way) : TH("fix.optBecomes", { account, amount: b(bal) });
  const day = o.f.date === today() ? null : monthDay(o.f.date);
  return {
    label: day ? T("fix.opt", { day }) : T("fix.optToday"),
    title: day ? TH("fix.opt", { day: { html: '<span class="nw">' + esc(day) + "</span>" } }) : TH("fix.optToday"),
    line,
  };
}
/* draws the open form's fix option again: a card that stays is updated in place (the focus stays on it) */
function fixOptSync() {
  const box = $("#fx-opts");
  if (!box || !F || (F.kind !== "tx" && F.kind !== "tr")) return;
  const d = fixOptDraft(),
    opts = d ? fixOptions(d.mutate, d.pick, F.fixOpt) : [null, null],
    cards = opts.map((o, i) => o && { ...fixOptCard(i, o, d.none[i]), on: o.on, id: o.f.id });
  if (cards.some((c, i) => !!c !== !!box.querySelector('[data-side="' + i + '"]')))
    box.innerHTML = cards
      .map((c, i) =>
        c
          ? '<button class="fxo" role="switch" data-act="fix-opt" data-side="' +
            i +
            '" aria-describedby="fxo-s' +
            i +
            '">' +
            emblem(FIX_EMB, "em") +
            '<span class="mid"><span class="t"></span><span class="s" id="fxo-s' +
            i +
            '"></span></span><span class="sw" aria-hidden="true"></span></button>'
          : ""
      )
      .join("");
  cards.forEach((c, i) => {
    const el = c && box.querySelector('[data-side="' + i + '"]');
    if (!el) return;
    el.dataset.v = c.id;
    el.setAttribute("aria-checked", c.on);
    el.setAttribute("aria-label", c.label);
    el.querySelector(".t").innerHTML = c.title;
    el.querySelector(".s").innerHTML = c.line;
  });
  fitFigures(box); // a long figure in the line is set smaller, never cut
}
/* the card tapped: its switch flips, for that fix (another fix starts again from its own default) */
function fixOptToggle(el) {
  F.fixOpt = (F.fixOpt || []).slice();
  F.fixOpt[+el.dataset.side] = { id: el.dataset.v, on: el.getAttribute("aria-checked") !== "true" };
  fixOptSync();
}
/* Add category / Add account from the entry form: the same form as in Settings, then back to the entry with all of it
   as it was and the new one picked; closed without saving, back to the entry as it was */
function txDraft() {
  if (CALC && (CALC.id === "f-amt" || CALC.id === "f-charge")) calcClose(CALC.id, calcToggleBtn(CALC.id)); // its sum
  const val = s => ($(s) || {}).value || "",
    dt = $("#f-date"),
    sc = $("#sheet .p");
  return {
    id: F.id,
    type: F.type,
    cat: F.cat,
    account: F.account,
    amt: val("#f-amt") || val("#rc-amt"),
    note: val("#f-note") || val("#rc-desc"),
    payee: val("#f-payee"),
    charge: sc ? addOnTexts(sc).charge : undefined, // as typed while its card is open, else none
    date: dt ? dt.dataset.v : val("#rc-date"),
    now: !!(dt && dt.dataset.now),
    fixOpt: F.fixOpt, // the fix option's switch, as flipped
    notifKey: F.notifKey,
    notifItem: F.notifItem,
    notifAckTxId: F.notifAckTxId,
    notifMode: F.notifMode,
    notifLoanId: F.notifLoanId,
    notifDescDirty: F.notifDescDirty || (typeof CF_RECV !== "undefined" && CF_RECV && CF_RECV.descDirty),
    notifDestAcc: typeof CF_RECV !== "undefined" && CF_RECV && CF_RECV.embedded ? CF_RECV.destAcc : undefined,
    notifMethod: typeof CF_RECV !== "undefined" && CF_RECV && CF_RECV.embedded ? CF_RECV.method : undefined,
    parc: F.parc,
    base: SHEET_BASE["#sheet"], // anti-fechar: a base do "sujo" sobrevive à ida e volta
    back: BACKTO,
  };
}
function txQuickAdd(what) {
  const inc = F.type === "income";
  if (what === "cat" && catsFull(inc ? "in" : "out")) return;
  const dr = txDraft();
  let back = false; // once only: saved (then) or closed (BACKTO), never both
  const reopen = patch => {
    if (back) return;
    back = true;
    sheetSwap = true;
    txSheet(dr.id, dr.type, null, Object.assign({}, dr, patch));
    BACKTO = dr.back; // the entries list this entry came from stays the way back
  };
  BACKTO = { screen: V.screen, open: () => reopen() }; // closed without saving: ✕, Back, a tap outside
  sheetSwap = true;
  if (what === "cat") catForm(null, inc ? "in" : "out", id => reopen({ cat: id }));
  else accForm(null, id => reopen({ account: id }));
}
/* an entry row tapped in a list; from the entries sheet, closing the entry goes back to that list, the focus on its row
   (on the next one, once it is deleted) */
function openEntry(id) {
  const p0 = $("#sheet .p"),
    scroll = (p0 || {}).scrollTop || 0,
    a = p0 && rowAnchor(p0, p0),
    was = dayDrawn("#sheet"),
    list = $("#sheet #ent-list"),
    to = list && rowsAround([id]);
  BACKTO = list
    ? {
        screen: V.screen,
        open: () => {
          entriesSheet([a && a.v, id], was);
          const p = $("#sheet .p");
          if (!p) return;
          p.scrollTop = scroll;
          if (a) toAnchor(a, p, p); // the row it was opened from, where it was
          landFocus(to);
        },
      }
    : null;
  txSheet(id);
}
function pickCat(id) {
  F.cat = id;
  F.catTouched = true;
  clearFieldError($("#f-catgrid"));
  setPressed("f-cat", id);
  const chip = $("#f-catchip");
  chip.innerHTML = catChipInner(cat(id));
  $("#f-catrow").hidden = false;
  chip.setAttribute("aria-expanded", "false");
  $("#f-catgrid").hidden = true;
  $("#f-catlbl").hidden = true;
  focusAmt();
}
/* account chips in the entry and loan forms; the amount's currency label follows the account */
function pickAccount(id) {
  F.account = id;
  setPressed("f-acc", id);
  clearFieldError($("#f-acc-box"));
  const c = $("#amt-cur");
  if (c) c.textContent = acc(id).currency;
  if (F.kind === "loanf") {
    if (F.merge) {
      const ml = loan(F.merge);
      if (!ml || loanInfo(ml).cur !== acc(id).currency) F.merge = null;
    }
    personSuggest(($("#f-person") || {}).value || "");
  }
  if (F.kind === "tx") parcSync();
  formPreview(); // a lend's or borrow's with its hint, Spent's with the card's code
}
function readVals() {
  const g = id => {
    const el = $("#" + id);
    return el ? (el.tagName === "INPUT" ? el.value : el.dataset.v) : undefined;
  };
  return {
    amount: g("f-amt"),
    note: g("f-note"),
    payee: g("f-payee"),
    date: g("f-date"),
    toAmount: g("f-toamt"),
  };
}
/* Charges and extras (docs/specs/charges.md → The buttons, The card, Previews): each kind's words and the field it
   fills ("f-" + f: "f-charge", "f-extra") */
const ADDON = {
  xcharge: {
    f: "charge",
    add: "xcharge.label",
    label: "xcharge.label",
    calc: "xcharge.calc",
    remove: "xcharge.remove",
  },
  charge: { f: "charge", add: "charge.add", label: "charge.label", calc: "charge.calc", remove: "charge.remove" },
  charges: { f: "charge", add: "charges.add", label: "charges.label", calc: "charges.calc", remove: "charges.remove" },
  extra: { f: "extra", add: "extra.add", label: "extra.label", calc: "extra.calc", remove: "extra.remove" },
};
/* the card's name for TalkBack: its one field's, or both ("Transfer charge and extra") */
const addOnName = kinds => (kinds.length > 1 ? T("addOn.both") : kinds.length ? T(ADDON[kinds[0]].label) : "");
/* where a form's preview sits while no card is open: a line under the last field that changes it */
const addOnLine = () => '<div class="aoline"></div>';
/* The tonal card with one or two rows ({kind, value, open, once}): each a small label over a medium figure with the
   currency code before it (cur, the account's; addOnCur() follows the account), its calculator and ✕ at the end and a
   thin line under it, then the preview; under the card, the "+" button of each row that is closed (each comes back
   with ✕, but a row marked once: an older paid fee, which no form adds any more); then the rows' keypads. A form
   opened for an entry that has its add-on opens with the row open. o: {pre} the fields' id prefix ("f": "f-charge";
   "ed" in a second sheet, whose ids must differ from the sheet under it), {one} an entry takes one add-on: while a
   row is open, no other row's button shows. */
function addOnCard(rows, cur, o = {}) {
  let card = "",
    adds = "",
    pads = "";
  rows.forEach(r => {
    const k = ADDON[r.kind],
      id = (o.pre || "f") + "-" + k.f,
      lid = "aol-" + id;
    card +=
      '<div class="aorow" data-k="' +
      r.kind +
      '"' +
      (r.open ? "" : " hidden") +
      '><div class="aof"><span class="aol" id="' +
      lid +
      '">' +
      TH(k.label) +
      '</span><div class="aov"><span class="aocur">' +
      esc(cur) +
      '</span><span class="amtbox"><input id="' +
      id +
      '" inputmode="decimal" autocomplete="off" placeholder="0" value="' +
      esc(r.value || "") +
      '" aria-labelledby="' +
      lid +
      '"><span class="caretmirror" id="cm-' +
      id +
      '" data-act="calc-pos" data-v="' +
      id +
      '" hidden aria-hidden="true"></span></span></div></div>' +
      calcBtn(id, T(k.calc), "aocalc") +
      '<button type="button" class="icon aox" data-act="addon-remove" data-v="' +
      r.kind +
      '" aria-label="' +
      TH(k.remove) +
      '">' +
      ic("close") +
      "</button></div>";
    adds +=
      '<button type="button" class="btn text aoadd" data-act="addon-add" data-v="' +
      r.kind +
      '"' +
      (r.once ? " data-once" : "") +
      (r.open || r.once || (o.one && rows.some(x => x.open)) ? " hidden" : "") +
      ">" +
      ic("add") +
      '<span class="aoat">' +
      TH(k.add) +
      "</span></button>";
    pads += calcPanelHtml(id);
  });
  const open = rows.filter(r => r.open).map(r => r.kind);
  return (
    '<div class="aocard" role="group"' +
    (o.one ? " data-one" : "") +
    (open.length ? ' aria-label="' + esc(addOnName(open)) + '"' : " hidden") +
    ">" +
    card +
    '<div class="aoprev"></div></div><div class="aoadds"' +
    (rows.every(r => r.open || r.once || (o.one && open.length)) ? " hidden" : "") +
    ">" +
    adds +
    "</div>" +
    pads
  );
}
/* in the form sc (its sheet): the row of a kind, and what is typed in each open row ({xcharge: "10"}) */
const addOnRow = (sc, kind) => sc.querySelector('.aorow[data-k="' + kind + '"]');
const addOnTexts = sc =>
  Object.fromEntries(
    [...sc.querySelectorAll(".aocard:not([hidden]) .aorow:not([hidden])")].map(r => [
      r.dataset.k,
      r.querySelector("input").value.trim(),
    ])
  );
/* what the open rows of the card in sc hold, {xcharge: 10}: each a number ≥ 0 (0 when empty or shown as 0 in cur, which
   saves as nothing), or null when one can't be read or is below 0 (said why: the charge's words for a transfer charge,
   a charge and charges, the extra's for an extra) */
function addOnAmounts(sc, cur) {
  const out = {},
    texts = addOnTexts(sc);
  for (const k in texts) {
    const n = texts[k] ? evalAmt(texts[k]) : 0,
      ex = k === "extra";
    if (n == null || n < 0) {
      const row = addOnRow(sc, k);
      fieldError(
        row && row.querySelector("input"),
        n == null ? T(ex ? "extra.notNumber" : "charge.notNumber") : T(ex ? "extra.negative" : "charge.negative")
      );
      return null;
    }
    out[k] = keptAmt(n, cur);
  }
  return out;
}
/* What a save keeps of amount n in currency cur: n, or 0 when it isn't a number or shows as 0 or less there (the forms'
   check, shown(n, cur) > 0: ¥0.4 saves as nothing), so a preview never counts what won't be saved */
const keptAmt = (n, cur) => (n != null && shown(n, cur) > 0 ? n : 0);
/* what each open row of the card in sc adds to its form's preview, {xcharge: 10}: what saving it keeps
   (addOnAmounts()), 0 for a row that is empty, not yet a number, below 0 or shown as 0 in cur */
const addOnKept = (sc, cur) =>
  Object.fromEntries(Object.entries(addOnTexts(sc)).map(([k, v]) => [k, keptAmt(evalAmt(v), cur)]));
/* the currency code before every figure in the card follows the account */
const addOnCur = (sc, cur) => sc.querySelectorAll(".aocard .aocur").forEach(e => (e.textContent = cur));
/* opens or closes one row: the card shows while a row is open, a closed row's button comes back under it (never a row
   marked once; none while a row is open, on a card for one add-on) */
function addOnShow(sc, kind, on) {
  const row = addOnRow(sc, kind),
    card = row.closest(".aocard"),
    adds = sc.querySelector(".aoadds");
  row.hidden = !on;
  const open = [...card.querySelectorAll(".aorow")].filter(r => !r.hidden).map(r => r.dataset.k);
  [...adds.children].forEach(
    b =>
      (b.hidden =
        open.includes(b.dataset.v) || b.hasAttribute("data-once") || (card.hasAttribute("data-one") && open.length > 0))
  );
  card.hidden = !open.length;
  if (open.length) card.setAttribute("aria-label", addOnName(open));
  else card.removeAttribute("aria-label");
  adds.hidden = ![...adds.children].some(b => !b.hidden);
  formPreview();
}
/* "+ Transfer charge" and the others: the row opens in the button's place with its field focused (Android's keyboard,
   so the keypad closes first: never both on screen) */
function addOnAdd(sc, kind) {
  if (CALC) calcClose(CALC.id, calcToggleBtn(CALC.id));
  addOnShow(sc, kind, true);
  addOnRow(sc, kind).querySelector("input").focus();
}
/* ✕: the row empties and closes, its button comes back with the focus; a keypad open on the row closes, one open on
   another field names it again or goes back to today's bar */
function addOnRemove(sc, kind) {
  const inp = addOnRow(sc, kind).querySelector("input");
  if (CALC && CALC.inp === inp) calcClose(CALC.id, calcToggleBtn(CALC.id));
  inp.value = "";
  addOnShow(sc, kind, false);
  const back =
    sc.querySelector('.aoadd[data-v="' + kind + '"]:not([hidden])') || sc.querySelector(".aoadd:not([hidden])");
  if (back) back.focus();
  if (CALC) calcMirrorSync(CALC.id);
  calcLooks();
}
/* the form's preview (html), under its last field until a card opens, then at the bottom of the card: never twice */
function addOnPreview(sc, html) {
  const card = sc.querySelector(".aocard"),
    inCard = !!card && !card.hidden,
    line = sc.querySelector(".aoline"),
    prev = card && card.querySelector(".aoprev");
  if (line) line.innerHTML = inCard ? "" : html;
  if (prev) prev.innerHTML = inCard ? html : "";
}
/* the open form's preview, worked out again */
function formPreview() {
  if (F && F.kind === "tr") trPreview();
  else if (F && F.kind === "loan") loanPreviews();
  else if (F && F.kind === "loanf") loanFormPreview();
  else if (F && F.kind === "tx") txPreview();
}
/* transfer between own accounts, with optional fee; draft (radar, item 31)
   pré-preenche valor/conta de origem/data/nota e marca a sugestão ao salvar */
function trSheet(id, draft) {
  const act = activeAccounts();
  if (!id && act.length < 2) {
    /* explain first, in a dialog that can be left: never straight into the new-account form with only a toast saying why */
    askDialog(T("transfer.needTwo"), T("transfer.needTwoHint"), T("account.add"), () => accForm(null, () => trSheet()));
    return;
  }
  const t = id ? entry(id) : null;
  const fee = addOnOf(t);
  const f = t ? t.account : draft && acc(draft.from) ? draft.from : (act[0] || {}).id;
  const to = t ? t.to : (act.find(a => a.id !== f) || {}).id;
  F = { kind: "tr", id, from: f, to, notifKey: (draft && draft.notifKey) || "" };
  const list = accChoices(f, to);
  let h =
    '<div class="lbl" style="margin-top:4px">' +
    TH("transfer.from") +
    "</div>" +
    accChips("tr-from", F.from, null, list);
  h +=
    '<div class="trswap"><button class="icon" data-act="tr-swap" aria-label="' +
    TH("transfer.swap") +
    '">' +
    ic("swapv") +
    "</button></div>";
  h += '<div class="lbl">' + TH("transfer.to") + "</div>" + accChips("tr-to", F.to, F.from, list);
  h += amtField("f-amt", "", t ? amtPre(t.amount, (acc(t.account) || {}).currency) : draft ? draft.amt : "", {
    curId: "tr-cur",
    label: T("transfer.sent"),
  });
  h +=
    '<label class="field" id="recv-wrap" hidden><span id="recv-lbl"></span><input id="f-toamt" inputmode="decimal" autocomplete="off" placeholder="0" value="' +
    esc(t && t.toAmount != null ? amtPre(t.toAmount, (acc(t.to) || {}).currency) : "") +
    '"></label>';
  /* the preview under the amount (and what arrived), then "+ Transfer charge" and its card, which takes the preview */
  h += addOnLine();
  h += addOnCard(
    [{ kind: "xcharge", open: !!fee, value: fee ? amtPre(fee.amount, (acc(fee.account) || {}).currency) : "" }],
    ""
  );
  h +=
    '<div class="row notedate"><input id="f-note" placeholder="' +
    TH("entry.notePh") +
    '" maxlength="80" value="' +
    esc(t ? t.note : draft ? draft.note || "" : "") +
    '" aria-label="' +
    TH("common.note") +
    '"><div class="nd-date">' +
    dateField("f-date", t ? t.date : draft && draft.date ? draft.date : entryDate(), {
      max: today(),
      now: !t && !(draft && draft.date),
    }) +
    "</div></div>" +
    FIXOPT_BOX;
  h +=
    '<div class="gap"></div><div class="gap"></div><button class="btn" data-act="tr-save">' +
    ic("check") +
    TH(id ? "common.saveChanges" : "transfer.ok") +
    "</button>";
  if (id)
    h += '<div class="gap"></div><button class="btn danger" data-act="tr-del">' + TH("common.delete") + "</button>";
  openSheet(T(id ? "transfer.edit" : "transfer.title"), h);
  const transferLayer = $("#sheet").firstElementChild;
  if (transferLayer) transferLayer.classList.add("transfer-sheet");
  trSync();
  guardRebase(); // a prévia pode ter criado o switch do ajuste: ele nasce na base, não sujo
  if (!id) focusAmt();
}
/* reflect From/To in the open transfer sheet: chips, currencies, received-amount field, preview */
function trPickFrom(id) {
  F.from = id;
  clearFieldError($("#tr-from-box"));
  if (F.to === id)
    F.to = [...$("#sheet").querySelectorAll('[data-act="tr-to"]')].map(b => b.dataset.v).find(x => x !== id);
  trSync();
}
function trSync() {
  const fa = acc(F.from),
    ta = acc(F.to),
    diff = !!(fa && ta && fa.currency !== ta.currency);
  setPressed("tr-from", F.from);
  $("#sheet")
    .querySelectorAll('[data-act="tr-to"]')
    .forEach(b => {
      b.setAttribute("aria-pressed", b.dataset.v === F.to);
      b.disabled = b.dataset.v === F.from;
    });
  $("#tr-cur").textContent = fa ? fa.currency : "";
  $("#recv-wrap").hidden = !diff;
  if (diff) $("#recv-lbl").innerHTML = TH("transfer.arrived", { account: { html: accTag(ta) }, cur: ta.currency });
  addOnCur($("#sheet"), fa ? fa.currency : "");
  trPreview();
}
/* "● Bkash −৳1,010.00 · ● Bank +৳1,000.00": what leaves From (the transfer charge counted) and what arrives in To
   ("+ ?" until it is typed, between two currencies); empty until the amount is a number */
function trPreview() {
  fixOptSync();
  const sc = $("#sheet"),
    fa = acc(F.from),
    ta = acc(F.to),
    v = readVals(),
    amt = fa ? keptAmt(evalAmt(v.amount), fa.currency) : 0;
  if (!fa || !ta || !(amt > 0)) return addOnPreview(sc, "");
  const fee = addOnKept(sc, fa.currency).xcharge || 0,
    got = fa.currency !== ta.currency ? keptAmt(evalAmt(v.toAmount), ta.currency) : amt,
    b = x => "<b>" + esc(x) + "</b>";
  addOnPreview(
    sc,
    accTag(fa) +
      " " +
      b(signed(-rnd(amt + fee), fa.currency)) +
      " · " +
      accTag(ta) +
      " " +
      b(got > 0 ? signed(got, ta.currency) : "+ ?")
  );
}
/* view / delete a balance fix */
function adjSheet(id) {
  const t = entry(id);
  if (!t) return;
  const a = acc(t.account);
  F = { kind: "adj", id };
  openSheet(
    T("fix.title"),
    '<div class="hero"><div class="t">' +
      accTag(a) +
      " · " +
      esc(dayLabel(t.date)) +
      '</div><div class="v">' +
      esc(signed(t.amount, a ? a.currency : "")) +
      "</div></div>" +
      '<p class="muted small" style="text-align:center">' +
      TH("fix.about") +
      "</p>" +
      '<button class="btn danger" data-act="adj-del">' +
      TH("fix.delete") +
      "</button>"
  );
}
/* account: live balance, set actual balance, transfer, edit */
function accOpen(id) {
  const a = acc(id);
  if (!a) return;
  const bal = balances()[id],
    start = balances(today())[id],
    own = "acc:" + id; // its own sheet: its figures show (PEEK, core.js)
  F = { kind: "acc", id };
  let h =
    '<div class="hero">' +
    emblem(accEmb(a), "cprev") +
    '<div class="t">' +
    esc(typeName(a.type)) +
    " · " +
    esc(a.currency) +
    (a.archived ? " · " + TH("account.archivedTag") : "") +
    '</div><div class="v">' +
    figHTML(money(bal, a.currency), own) +
    "</div>" +
    (start !== bal && !hidden(own) // hidden: what it started the day with would show what it holds
      ? '<div class="t">' + TH("account.startedWith", { amount: money(start, a.currency) }) + "</div>"
      : "") +
    "</div>";
  /* gasto desta conta/cartão na janela escolhida (insights.js) */
  h += spendBarHtml(a.id) + '<div class="gap"></div>';
  const reserved = reservedOn(a.id);
  if (reserved > 0)
    h +=
      '<p class="hint" style="margin:0 4px">Cofrinho: ' +
      esc(money(reserved, a.currency)) +
      " reservados em metas nesta conta (saldo livre: " +
      esc(money(Math.max(0, bal - reserved), a.currency)) +
      ").</p>" +
      '<div class="gap"></div>';
  /* cartão CapitalFlow: seletor Fechada × Atual + pagar a fatura pela RPC oficial (supabase.js) */
  if (String(a.id).startsWith("cf-card-"))
    h += sbInvoiceStatementHtml(a) + sbPayInvoiceBlockHtml(a) + '<div class="gap"></div>';
  h += parcFutureHtml(a);
  h +=
    '<div class="card"><h3>' +
    TH("account.mismatch") +
    '</h3><p class="muted small" style="margin:0">' +
    TH("account.mismatchHint") +
    "</p>" +
    amtField("f-actual", a.currency, "", {
      label: T("account.actual"),
      placeholder: hidden(own) ? "" : groupDigits(amtPre(bal, a.currency)),
      fill: hidden(own) ? "" : amtPre(bal, a.currency), // a swipe or an operator starts from it (hintFill)
    }) +
    '<div class="preview" id="fix-prev"></div></div>' +
    /* fora do card: dentro dele o sticky não sobe acima do teclado (item 36) */
    '<div class="gap"></div><button class="btn" data-act="fix-save">' +
    TH("account.update") +
    "</button>";
  h +=
    '<div class="gap"></div><div class="row">' +
    (a.archived
      ? '<button class="btn tonal" data-act="acc-unarch">' + icUnarchive() + TH("archive.unarchive") + "</button>"
      : '<button class="btn tonal" data-act="acc-arch">' + icArchive() + TH("account.archive") + "</button>") +
    '<button class="btn tonal" data-act="hist-acc" data-v="' +
    a.id +
    '">' +
    ic("list") +
    TH("common.history") +
    "</button></div>";
  h +=
    '<div class="gap"></div><button class="btn text" data-act="acc-form" data-v="' +
    a.id +
    '">' +
    ic("edit") +
    TH("account.edit") +
    "</button>";
  openSheet(accInstLabel(a), h);
}
/* "Set actual balance": records the difference as a balance fix dated today; one already set today takes it as one
   more step (fixFold: one fix per account per day) */
function saveFix() {
  const a = acc(F.id),
    val = evalAmt($("#f-actual").value);
  if (val == null) {
    fieldError($("#f-actual"), T("account.typeNow"));
    return;
  }
  const d = rnd(val - balances()[F.id]);
  if (shown(d, a.currency) === 0) {
    fieldError($("#f-actual"), T("account.matches"));
    return;
  }
  const id = F.id,
    xid = newId(),
    ts = Date.now(),
    mutate = () => {
      const x = { id: xid, ts, type: "adjust", amount: d, account: id, date: today(), note: "" },
        f = S.txns.find(t => fixFolds(t) && t.account === id && t.date === x.date);
      if (f) fixFold(f, x, S.txns);
      else S.txns.push(x);
    };
  saveChecked(mutate, today(), T("account.setTo", { name: a.name, amount: hideFig(money(val, a.currency)) }), {
    row: id,
  });
}
function fixPreview() {
  const el = $("#fix-prev");
  if (!el || !F || F.kind !== "acc") return;
  const a = acc(F.id),
    v = evalAmt($("#f-actual").value);
  if (v == null) {
    el.textContent = "";
    return;
  }
  const d = rnd(v - balances()[F.id]);
  el.textContent =
    shown(d, a.currency) === 0
      ? T("account.matchesFull")
      : hidden("acc:" + F.id) // the fix's size would give the balance away: only which way it goes
        ? T(d > 0 ? "fix.optUp" : "fix.optDown", { account: a.name })
        : T(d > 0 ? "account.fixAdds" : "account.fixRemoves", { amount: money(Math.abs(d), a.currency) });
}
/* the main currency: from Settings and the welcome card, and asked first when a new notebook's first account or
   asset is added before one was chosen */
function pickMainCur(next) {
  curPicker(
    S.settings.cur,
    c => {
      S.settings.cur = c;
      V.cur = null;
      commit();
      if (next) next();
    },
    T(S.settings.cur ? "settings.mainCur" : "welcome.yourCur")
  );
}
/* then: what to go on with once a new account is saved (the entry, transfer or loan that needed it) */
function accForm(id, then, presetType) {
  if (!id && !S.settings.cur) return pickMainCur(() => accForm(id, then, presetType));
  const isCardPreset = !id && presetType === "card";
  const a = id
    ? acc(id)
    : { name: "", type: isCardPreset ? "card" : firstType(), currency: S.settings.cur, opening: "" };
  const used = id && S.txns.some(t => t.account === id || t.to === id);
  /* balances hidden: an account's starting balance starts empty, and kept as it is unless one is typed (saveAccount) */
  const keep = !!id && hidden("acc:" + id);
  F = {
    kind: "accf",
    id,
    type: a.type,
    cur: a.currency,
    i: a.i || "",
    e: a.e || "",
    col: a.c || typeCol(a.type),
    iSet: !!(a.i || a.e),
    cSet: !!a.c,
    then,
    keep,
  };
  if (!F.i && !F.e) F.i = typeIcon(a.type);
  let h =
    emblemEditor({ i: F.i, e: F.e, c: F.col }) +
    '<label class="field"><span>' +
    TH("common.name") +
    '</span><input id="f-name" value="' +
    esc(a.name) +
    '" placeholder="' +
    TH(isCardPreset ? "account.cardExample" : "account.example") +
    '" maxlength="30"></label>';
  h +=
    '<div class="lbl">' +
    TH("account.type") +
    '</div><div class="chips" id="f-types">' +
    visTypes(a.type)
      .map(k => typeChip(k, a.type))
      .join("") +
    '<button class="chip addnew" data-act="type-new">' +
    ic("add") +
    TH("type.addNew") +
    "</button></div>";
  h +=
    '<div class="row"><div class="field"><span>' +
    TH("common.currency") +
    '</span><button class="fieldbtn" id="f-cur" data-act="pick-acccur"' +
    (used ? ' aria-label="' + TH("account.curLockedAria", { currency: a.currency }) + '" disabled' : "") +
    "><span>" +
    esc(a.currency) +
    "</span>" +
    (used ? ic("lock") : ic("down")) +
    "</button></div>" +
    '<label class="field"><span>' +
    TH(id ? "account.opening" : "account.balanceNow") +
    '</span><input id="f-open" inputmode="decimal" autocomplete="off" value="' +
    esc(keep || a.opening === "" ? "" : a.opening) +
    '" placeholder="' +
    (keep ? HIDE_DOTS : "0") +
    '"></label></div>';
  h += '<p class="hint">' + TH(id ? "account.openingHint" : "account.cardHint") + "</p>";
  h +=
    '<div class="gap"></div><button class="btn" data-act="acc-save">' +
    TH(id ? "common.save" : isCardPreset ? "account.addCard" : "account.add") +
    "</button>";
  if (id) {
    if (!used)
      h += '<div class="gap"></div><button class="btn danger" data-act="acc-del">' + TH("account.delete") + "</button>";
  }
  openSheet(T(id ? "account.edit" : isCardPreset ? "account.newCard" : "account.new"), h);
}
function saveAccount() {
  const name = $("#f-name").value.trim();
  /* its starting balance was hidden and nothing typed: it stays as it was, never 0 (every balance would move) */
  const raw = $("#f-open").value.trim(),
    o = raw ? evalAmt(raw) : F.keep ? acc(F.id).opening : 0;
  const missing = [];
  if (!name) missing.push([$("#f-name"), T("account.nameIt")]);
  if (o == null) missing.push([$("#f-open"), T("account.notNumber")]);
  if (missing.length) {
    missing.forEach(([el, msg], i) => fieldError(el, msg, i === 0));
    return;
  }
  const data = {
      name,
      type: F.type,
      currency: F.cur,
      opening: o,
      i: F.iSet ? F.i : "",
      e: F.iSet ? F.e : "",
      c: F.cSet ? F.col : "",
    },
    was = F.id,
    then = F.then;
  const go = () => {
    /* an edit: "Saved" with Undo, as an asset's (a starting balance typed over the old one can be taken back) */
    if (was) {
      closeSheet();
      withUndo(T("account.saved"), () => Object.assign(acc(was), data));
      return;
    }
    const first = !activeAccounts().length;
    const nid = newId();
    S.accounts.push(Object.assign({ id: nid, archived: false }, data));
    if (first) S.settings.lastCheck = today(); // its balance was just typed: no "do they still match?" today
    closeSheet();
    commit();
    if (first) scrollTo(0, 0); // the welcome page was scrolled: Home starts at its top
    snack(T("account.added", { name }));
    if (then) then(nid);
  };
  if (o < 0 && data.type !== "card" && !(was && acc(was).opening === o))
    askDialog(
      T("account.belowZero"),
      T("account.belowZeroQ", { name, amount: signed(o, data.currency) }),
      T("common.saveAnyway"),
      go,
      { cancel: T("common.goBack") }
    );
  else go();
}
/* only accounts without entries can be deleted (deleting would change other balances through transfers); the rest are archived */
function deleteAccount() {
  const id = F.id;
  if (S.txns.some(t => t.account === id || t.to === id)) return;
  askDialog(
    T("account.deleteQ"),
    T("account.deleteBody"),
    T("common.delete"),
    () => {
      S.accounts = S.accounts.filter(a => a.id !== id);
      closeSheet();
      commit();
      snack(T("account.deleted"));
    },
    { danger: true }
  );
}
/* then: after a new one is saved, gets its id (the entry form's Add, txQuickAdd) */
function catForm(id, kind, then) {
  const used = new Set(S.cats.map(x => String(x.c).toLowerCase())),
    free = PALETTE.find(x => !used.has(x)) || PALETTE[S.cats.length % PALETTE.length];
  const c = id
    ? S.cats.find(x => x.id === id)
    : { name: "", e: "🏷️", i: "label", c: free, kind: kind === "in" ? "in" : "out" };
  if (!c) return;
  F = { kind: "catf", id, ck: c.kind, col: c.c, i: c.i || "", e: c.e, then };
  let h = emblemEditor(c);
  h +=
    '<label class="field"><span>' +
    TH("common.name") +
    '</span><input id="f-cname" value="' +
    esc(catName(c)) +
    '" maxlength="16" placeholder="' +
    TH(c.kind === "in" ? "category.exampleIn" : "category.exampleOut") +
    '"></label>';
  h +=
    '<div class="gap"></div><div class="gap"></div><button class="btn" data-act="cat-save">' +
    TH(id ? "common.save" : "category.add") +
    "</button>";
  if (id)
    h += '<div class="gap"></div><button class="btn danger" data-act="cat-del">' + TH("common.remove") + "</button>";
  openSheet(T(id ? "category.edit" : c.kind === "in" ? "category.newIn" : "category.newOut"), h);
}
function saveCat() {
  const name = $("#f-cname").value.trim(),
    e = F.e || "🏷️",
    i = F.i,
    then = F.then; // read before closeSheet() clears F
  let added = null;
  if (!name) {
    fieldError($("#f-cname"), T("common.nameIt"));
    return;
  }
  if (F.id) {
    const c = S.cats.find(x => x.id === F.id),
      d = CATS.find(x => x.id === F.id);
    /* a built-in name left as shown keeps its English default, so it goes on following SimpleCapital's language */
    const keep = d && c.name === d.name && name === catName(c);
    Object.assign(c, { name: keep ? c.name : name, e, i, c: F.col });
  } else {
    const c = { id: "c" + newId(), name, e, i, c: F.col, kind: F.ck };
    const lastVis = S.cats.map(x => x.kind === F.ck && !x.hidden).lastIndexOf(true);
    S.cats.splice(lastVis + 1, 0, c);
    added = c.id;
  }
  closeSheet();
  commit();
  if (added && then) then(added);
}
/* built-in categories and ones with entries are hidden (old entries keep their emblem); unused custom ones are deleted */
function removeCat() {
  const c = S.cats.find(x => x.id === F.id);
  if (!c) return;
  if (S.cats.filter(x => x.kind === c.kind && !x.hidden).length <= 1) {
    snack(T("category.keepOne"));
    return;
  }
  if (CATS.some(d => d.id === c.id) || S.txns.some(t => t.cat === c.id)) c.hidden = true;
  else S.cats = S.cats.filter(x => x !== c);
  closeSheet();
  commit();
  snack(T("category.removed", { name: catName(c) }));
}
/* a hidden category's "bring back" chip in Settings */
function restoreCat(id) {
  const c = S.cats.find(x => x.id === id);
  if (!c) return;
  if (catsFull(c.kind)) return;
  c.hidden = false;
  commit();
  snack(T("category.back", { name: catName(c) }));
}
/* the period's entries in a sheet; coming back to it (at: the ids of the row that was in view and the row to focus;
   was: how many entries it had drawn), its rows are drawn through those (drawTo), the rest as the end comes near */
function entriesSheet(at, was) {
  RBC = LPC = null;
  V.open = "";
  rowsClose($("#app")); // one open row at a time: not the page's behind this list
  const list = periodTxns().sort(byNewest);
  openSheet(
    periodLabel(),
    '<div id="ent-list"></div>' +
      dayList(list, "#sheet", drawTo(list, at, was)) +
      '<div class="gap"></div><button class="btn text" data-act="go" data-v="history">' +
      TH("entries.fullHistory") +
      "</button>"
  );
  dayWatch("#sheet");
}
function saveTx() {
  const v = readVals(),
    amt = evalAmt(v.amount);
  /* salvar sem categoria/valor/conta: cada campo faltante fica destacado
     com o motivo embaixo (não só aviso passageiro), foco no primeiro */
  const missing = [];
  /* sem categoria escolhida/provável: neutra, sem travar a gravação */
  if (!F.cat && typeof bankNotifNeutralCat === "function") F.cat = bankNotifNeutralCat(F.type === "income");
  if (!(shown(amt, (acc(F.account) || {}).currency) > 0)) missing.push([$("#f-amt"), T("common.enterAmount")]);
  if (!acc(F.account)) missing.push([$("#f-acc-box"), T("common.pickAccount")]);
  if (missing.length) {
    missing.forEach(([el, msg], i) => fieldError(el, msg, i === 0));
    return;
  }
  /* a purchase's charge: an empty card, or one that shows as 0, saves none (and an edit's goes) */
  const inc = F.type === "income",
    ao = inc ? {} : addOnAmounts($("#sheet .p"), acc(F.account).currency);
  if (!ao) return;
  const fee = ao.charge || 0;
  if (!v.date) {
    fieldError($("#f-date"), T("common.pickDate"));
    return;
  }
  /* compra parcelada (item 32): valida número/total/sentido e converte o
     valor informado no total restante — UMA despesa, consumo uma vez,
     futuras vinculadas pelo metadado/RPC, sem repetir o total por mês */
  let saveAmt = amt,
    saveParc = null;
  /* ambíguo reconhecido e ainda sem decisão (nem Parcelada nem À vista
     tocados): não salva à vista em silêncio */
  if (!inc && F.parc && !F.parc.on && F.parc.recognized && F.parc.recognized.ambiguous && !F.parc.touched) {
    fieldError($("#f-parc"), T("parc.errKind"));
    return;
  }
  if (!inc && F.parc && F.parc.on) {
    const p = F.parc;
    if (!parcValidPair(p.n, p.total)) {
      fieldError($("#f-parc"), T("parc.errRange"));
      return;
    }
    if (p.ambiguous && !p.kindChosen) {
      fieldError($("#f-parc"), T("parc.errKind"));
      return;
    }
    if (p.ambiguous && !p.startConfirmed) {
      fieldError($("#f-parc"), T("parc.errCurrent"));
      return;
    }
    if (!acc(F.account) || acc(F.account).type !== "card") {
      fieldError($("#f-acc-box"), T("parc.errCard"));
      return;
    }
    const cents = Math.round(amt * 100);
    saveAmt =
      F.id &&
      p.origRemainingCents > 0 &&
      cents === p.origAmtCents &&
      p.n === p.origN &&
      p.total === p.origTotal &&
      p.kind === p.origKind
        ? p.origRemainingCents / 100
        : parcAmounts(cents, p.n, p.total, p.kind).remainingCents / 100;
    saveParc = parcMeta(p.n, p.total, p.kind, cents);
    if (
      F.id &&
      cents === p.origAmtCents &&
      p.n === p.origN &&
      p.total === p.origTotal &&
      p.kind === p.origKind &&
      p.origTotalCents > 0
    ) {
      saveParc.perCents = p.origPerCents;
      saveParc.totalCents = p.origTotalCents;
    }
  }
  /* À vista decidido sobre descrição com padrão de parcela (ou edição que
     desligou): marcador explícito p/ o histórico não recriar a parcela */
  if (!inc && !saveParc) {
    const hint = parseInstallmentText([(v.payee || "").trim(), (v.note || "").trim()].join(" "), "manual");
    if (hint || (F.id && entry(F.id) && entry(F.id).parc)) saveParc = { off: true };
  }
  if (F.id && !S.txns.some(x => x.id === F.id)) {
    closeSheet();
    snack(T("entry.gone"));
    return;
  }
  /* Idempotência real da sugestão de notificação: o veredito é reconferido agora,
     contra os lançamentos atuais (locais + sincronizados do CapitalFlow). Se algo
     igual/provável apareceu depois que a sugestão foi aberta — a mesma sugestão
     confirmada de novo, ou o lançamento feito no CapitalFlow que sincronizou —
     salvar para e pergunta: vincular ao que existe ou lançar mesmo assim. */
  if (!F.id && F.notifItem && typeof bankNotifVerdict === "function") {
    const verdict = bankNotifVerdict(F.notifItem);
    if (verdict.entry && verdict.entry.id !== F.notifAckTxId) {
      const notifKey = F.notifKey;
      askDialog(
        T(verdict.level === "exact" ? "bankNotif.verdictExact" : "bankNotif.verdictProbable"),
        T("bankNotif.saveWarn", { entry: bankNotifEntryLabel(verdict.entry) }),
        T("bankNotif.launchAnyway"),
        () => {
          F.notifAckTxId = verdict.entry.id;
          saveTx();
        },
        {
          cancel: T("common.goBack"),
          alt: [
            T("bankNotif.link"),
            () => {
              markBankNotifHandled(notifKey, { how: "linked", txId: verdict.entry.id });
              snack(T("bankNotif.linked"));
              closeSheet(); // BACKTO reabre a caixa/conferência com o selo de vinculado
            },
          ],
        }
      );
      return;
    }
  }
  /** @type {any} */
  const t = {
      type: F.type,
      amount: saveAmt,
      account: F.account,
      cat: F.cat,
      date: v.date,
      note: (v.note || "").trim(),
      ...(saveParc ? { parc: saveParc } : {}),
    },
    payee = (v.payee || "").trim(); // the box takes 40 characters; a longer one (an old backup) stays as written
  if (payee) t.payee = payee;
  const id = F.id,
    nid = newId(),
    mutate = txMutate(id, t, fee, nid, Date.now());
  if (!inc && !tryChange(mutate)) {
    snack(T("charge.notNumber")); // never saved without the charge it was given
    return;
  }
  /* the entry, and taken out of a balance fix where its switch is on (fixSave) */
  const { m, said } = fixSave(
    mutate,
    () => entry(id || nid),
    id
      ? T("common.saved")
      : signed(inc ? amt : -rnd(saveAmt + fee), acc(t.account).currency) + // the total, as the row shows it
          " · " +
          catName(cat(t.cat))
  );
  const notifKey = F.notifKey;
  guardOverdraw(m, t.date, () => {
    // the account to offer next time, once saved (not when Go back answers a question)
    if (t.type === "income") S.settings.lastAccIn = t.account;
    else S.settings.lastAcc = t.account;
    if (notifKey && typeof markBankNotifHandled === "function")
      markBankNotifHandled(notifKey, { how: "launched", txId: id || nid });
    closeSheet();
    buzz("confirm");
    withUndo(said, m, { row: id || nid, cat: t.cat });
  });
}
/* Spent's or Received's change: entry t (an edit of entry id gives what it took out of a balance fix back first, as its
   switch may take it out again; a new one gets nid and ts), then a purchase's charge fee (its account, day and
   category; false when it is refused) */
const txMutate = (id, t, fee, nid, ts) =>
  id
    ? () => {
        const old = entry(id);
        fixGiveBack(old);
        Object.assign(old, t);
        if (!t.payee) delete old.payee; // cleared
        if (!t.parc) delete old.parc; // parcelada desligada na edição
        return t.type === "income" || setAddOn(old, "charge", fee);
      }
    : () => {
        const n = Object.assign({ id: nid, ts }, t);
        S.txns.push(n);
        return t.type === "income" || setAddOn(n, "charge", fee);
      };
function saveTr() {
  const v = readVals(),
    fa = acc(F.from),
    ta = acc(F.to);
  const amt = evalAmt(v.amount);
  const missing = [];
  if (!fa) missing.push([$("#tr-from-box"), T("transfer.pickBoth")]);
  if (!ta) missing.push([$("#tr-to-box"), T("transfer.pickBoth")]);
  else if (fa && F.from === F.to) missing.push([$("#tr-to-box"), T("transfer.pickTwo")]);
  if (!(shown(amt, fa ? fa.currency : "") > 0)) missing.push([$("#f-amt"), T("transfer.enterSent")]);
  if (!v.date) missing.push([$("#f-date"), T("common.pickDate")]);
  if (missing.length) {
    missing.forEach(([el, msg], i) => fieldError(el, msg, i === 0));
    return;
  }
  const diff = fa.currency !== ta.currency;
  let got = null;
  if (diff) {
    got = evalAmt(v.toAmount);
    if (!(shown(got, ta.currency) > 0)) {
      fieldError($("#f-toamt"), T("transfer.enterArrived", { cur: ta.currency }));
      return;
    }
  }
  /* the transfer charge: an empty card, or one that shows as 0, saves none */
  const ao = addOnAmounts($("#sheet"), fa.currency);
  if (!ao) return;
  const fee = ao.xcharge || 0;
  const id = F.id,
    nid = newId(),
    x = { amount: amt, account: F.from, to: F.to, date: v.date, note: (v.note || "").trim() };
  if (diff) x.toAmount = got;
  const mutate = trMutate(id, x, fee, nid, Date.now());
  if (!tryChange(mutate)) {
    snack(T("charge.notNumber")); // never saved without the charge it was given
    return;
  }
  /* the transfer, and taken out of a balance fix on each side whose switch is on (fixSave) */
  const { m, said } = fixSave(
    mutate,
    () => entry(id || nid),
    id ? T("common.saved") : T("transfer.done", { amount: money(amt, fa.currency), account: ta.name })
  );
  if (F.notifKey && typeof markBankNotifHandled === "function")
    markBankNotifHandled(F.notifKey, { how: "transfer", txId: id || nid });
  saveChecked(m, x.date, said, { row: id || nid });
}
/* a transfer's change: x ({amount, account, to, date, note, toAmount between two currencies}) as entry id (an edit
   gives what it took out of balance fixes back first, as its switches may take it out again) or as a new one (nid, ts),
   then its transfer charge fee: from From, on its day, just after it; none when 0 (false when it is refused) */
const trMutate = (id, x, fee, nid, ts) => () => {
  let t = id ? entry(id) : null;
  if (t) fixGiveBack(t);
  else {
    t = { id: nid, ts };
    S.txns.push(t);
  }
  Object.assign(t, { type: "transfer" }, x);
  if (x.toAmount == null) delete t.toAmount;
  return setAddOn(t, "charge", fee);
};
/* Deleting asks first, once for a whole selection (ids: History's rows, so its count is theirs; an add-on goes with its
   entry): the title, one line warning what Delete changes (an account's balance, and the loan for a loan or lending
   entry), then Delete (go(false)), Archive instead (go(true): the entries leave History and nothing else changes,
   archiveEntries()) and Cancel. o.archive false leaves Archive instead out (for entries already archived).
   Cancel and Back change nothing; the focus goes back to the Delete that asked. */
function deleteAsk(ids, go, o = {}) {
  const count = ids.length,
    t = count === 1 && entry(ids[0]),
    lend = t && t.type === "loan" && (loan(t.loan) || {}).kind === "lend",
    warn =
      count > 1
        ? "entries.warnMany"
        : lend
          ? "entries.warnLend"
          : t && t.type === "loan"
            ? "entries.warnBorrow"
            : "entries.warnOne";
  /* a balance fix's linked entries stay, without their links (deleteEntries) */
  const stays =
      (warn === "entries.warnOne" || warn === "entries.warnMany") && ids.every(id => fixCovers(entry(id) || {})),
    sel = new Set(ids),
    linked = S.txns.filter(
      x => !sel.has(x.id) && ((x.fromFix && sel.has(x.fromFix)) || (x.fromFix2 && sel.has(x.fromFix2)))
    ).length;
  choiceDialog(
    count === 1 ? T("entries.delThis") : T("entries.delTitle", { count }),
    T(stays ? "fix.deleteStays" : warn) + (linked ? " " + T("fix.deleteLinked", { count: linked }) : ""),
    [
      { role: "destroy", label: T("common.delete"), run: () => go(false) },
      o.archive !== false && { role: "alt", label: T("entries.archiveInstead"), run: () => go(true) },
      { role: "out", label: T("common.cancel") },
    ].filter(Boolean)
  );
}
/* Delete in an opened row: the entry goes with its fee (and a loan's only draw takes its loan), with an Undo, as in
   History's selection, unless loanBlock() refuses it (Archive instead is always offered, but not for an entry already
   archived: the Archived screen); the list is drawn again where it was */
function rowDelete(id) {
  const t = entry(id);
  if (!t) return;
  /* the entries sheet drawn again, where it was scrolled to: after the delete, and after its Undo, which closes the
     layers first (events.js), so it opens the sheet again only if it was open when Undo was tapped (not when it was
     closed meanwhile) and the screen is the same. The screen's list (History, the Archived screen, Home's pane) is
     drawn again by the change itself (render) */
  const p = $("#sheet #ent-list") && $("#sheet .p"),
    scroll = p ? p.scrollTop : 0,
    a = p && rowAnchor(p, p),
    was = dayDrawn("#sheet"),
    screen = V.screen,
    /* where the row sat in the sheet's panel, else from the top of whatever scrolls the screen's list (the window,
       or main/the pane on desktop): after the delete, the row that follows takes that spot, and after its Undo the
       row itself (a scroll offset alone doesn't hold in a list drawn anew, deep in a year; nor does render()'s
       rowAnchor, when the row in view is the one deleted) */
    own = (p || $("#app")).querySelector('.tx.en[data-v="' + CSS.escape(id) + '"]'),
    host = p || (own && scrollHost(own)),
    at = own ? own.getBoundingClientRect().top - (host ? host.getBoundingClientRect().top : 0) : null,
    redraw = (undone, listed, row) => {
      if (undone && ((p && !listed) || V.screen !== screen || $("#sheet").innerHTML)) return;
      if (p) entriesSheet([a && a.v, id, row], was);
      const q = p ? $("#sheet .p") : null;
      if (p && !q) return;
      if (q) q.scrollTop = scroll;
      if (!row || at == null || !drawThrough(q ? $("#sheet") : $("#app"), row)) return;
      if (!q) HOLDS.forEach(stop => stop()); // the row render() held in the window goes: this one takes the spot
      toAnchor({ v: row, top: at }, q || $("#app"), q || undefined);
    };
  deleteAsk(
    [id],
    arch => {
      const no = !arch && loanBlock([id]); // archiving never changes a loan: only Delete can be refused
      if (no) {
        snack(no);
        return;
      }
      /* the rows that went (an add-on is inside its entry), archived or not: more than this one when a loan's
         payments go too */
      let n = 0;
      const to = rowsAround([id]);
      withUndo(
        () => (arch ? T("entries.archived") : n > 1 ? T("history.deleted", { count: n }) : T("common.deleted")),
        () => {
          n = entryRows(S.txns).length;
          if (arch) archiveEntries([id], true);
          else deleteEntries([id]);
          n -= entryRows(S.txns).length;
          V.open = "";
        },
        null,
        listed => redraw(true, listed, id) // Undo: the row back in its own place
      );
      redraw(false, false, (to.find(x => x && x.row && x.row !== id) || {}).row); // the next row in its place
      landFocus(to);
    },
    { archive: !t.archived }
  );
}
