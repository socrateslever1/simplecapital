/* global module */
/* capital.js — local planning primitives shared by recurring entries, due dates and settlements. */
"use strict";

const CAPITAL_CADENCES = Object.freeze({
  DAILY: 1,
  WEEKLY: 7,
  BIWEEKLY: 14,
  MONTHLY: "month",
});

function capitalDate(value) {
  const s = String(value || "");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) throw new Error("Invalid capital date");
  const [y, m, d] = s.split("-").map(Number);
  const date = new Date(Date.UTC(y, m - 1, d));
  if (capitalIso(date) !== s) throw new Error("Invalid capital date");
  return date;
}

function capitalIso(date) {
  return date.toISOString().slice(0, 10);
}

function capitalDays(date, amount) {
  const next = new Date(date.getTime());
  next.setUTCDate(next.getUTCDate() + amount);
  return next;
}

function capitalMonthly(date, anchorDay) {
  const next = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 1));
  const last = new Date(Date.UTC(next.getUTCFullYear(), next.getUTCMonth() + 1, 0)).getUTCDate();
  next.setUTCDate(Math.min(anchorDay, last));
  return next;
}

function capitalNextDate(date, cadence) {
  const start = capitalDate(date);
  const step = CAPITAL_CADENCES[cadence] || CAPITAL_CADENCES.MONTHLY;
  return capitalIso(step === "month" ? capitalMonthly(start, start.getUTCDate()) : capitalDays(start, step));
}

function capitalDueOccurrences(plan, until) {
  const start = capitalDate(plan.start);
  const end = capitalDate(until);
  const max = Math.max(0, Math.min(120, Number(plan.count || 0)));
  const out = [];
  let cursor = start;
  for (let i = 0; cursor <= end && (!max || i < max); i++) {
    out.push(capitalIso(cursor));
    const step = CAPITAL_CADENCES[plan.cadence] || CAPITAL_CADENCES.MONTHLY;
    cursor = step === "month" ? capitalMonthly(cursor, start.getUTCDate()) : capitalDays(cursor, step);
  }
  return out;
}

function capitalApplyPayment(bill, amount) {
  const total = Math.max(0, Number(bill && bill.total) || 0);
  const paid = Math.max(0, Number(bill && bill.paid) || 0);
  const payment = Math.min(Math.max(0, Number(amount) || 0), Math.max(0, total - paid));
  const nextPaid = Math.round((paid + payment) * 100) / 100;
  return { paid: nextPaid, remaining: Math.round((total - nextPaid) * 100) / 100 };
}

function capitalPlanTxId(planId, date) {
  return planId + "-" + date;
}

if (typeof module !== "undefined" && module.exports) {
  module.exports = { capitalNextDate, capitalDueOccurrences, capitalApplyPayment, capitalPlanTxId };
}

/* The browser half is deliberately small: a plan is only a rule for creating ordinary SimpleCapital entries. */
function capitalPlanOptions() {
  return S.accounts
    .filter(a => !a.archived)
    .map(a => '<option value="' + esc(a.id) + '">' + esc(a.name) + " · " + esc(a.currency) + "</option>")
    .join("");
}

function capitalPlanPending(plan) {
  const generated = new Set(plan.generated || []);
  return capitalDueOccurrences(plan, today()).filter(d => !generated.has(d)).length;
}

function capitalPendingCount() {
  return (S.plans || []).reduce((n, p) => n + (p.active ? capitalPlanPending(p) : 0), 0);
}

function openCapitalListSheet() {
  F = { kind: "capital-list" };
  openSheet(T("assets.planning"), '<div id="capital-sheet-body">' + capitalView() + "</div>");
}

function capitalRefreshSheet() {
  const box = $("#capital-sheet-body");
  if (!box) return;
  box.innerHTML = capitalView();
  fitFigures(box);
}

function capitalPlanForm() {
  const accounts = capitalPlanOptions();
  if (!accounts) return snack(T("account.addFirst"));
  if ($("#capital-sheet-body")) BACKTO = { screen: V.screen, open: openCapitalListSheet };
  openSheet(
    "Novo planejamento",
    '<div class="field"><label for="cp-title">Descrição</label><input id="cp-title" placeholder="Salário, aluguel, assinatura…"></div>' +
      '<div class="row"><label class="field"><span>Tipo</span><select id="cp-kind"><option value="income">Recebimento</option><option value="expense">Saída</option><option value="transfer">Transferência</option></select></label>' +
      '<label class="field"><span>Valor</span><input id="cp-amount" inputmode="decimal" placeholder="0,00"></label></div>' +
      '<label class="field"><span>Conta ou cartão</span><select id="cp-account">' +
      accounts +
      '</select></label><label class="field" id="cp-to-wrap"><span>Destino da transferência</span><select id="cp-to">' +
      accounts +
      "</select></label>" +
      '<div class="row"><label class="field"><span>Primeiro vencimento</span><input id="cp-start" type="date" value="' +
      today() +
      '"></label><label class="field"><span>Repetição</span><select id="cp-cad"><option value="MONTHLY">Mensal</option><option value="BIWEEKLY">Quinzenal</option><option value="WEEKLY">Semanal</option><option value="DAILY">Diária</option></select></label></div>' +
      '<label class="field"><span>Quantidade (0 = contínuo)</span><input id="cp-count" type="number" min="0" max="120" value="0"></label>' +
      '<div class="gap"></div><button class="btn" data-act="capital-save">Salvar planejamento</button>'
  );
  const kind = $("#cp-kind"),
    to = $("#cp-to-wrap");
  const refresh = () => (to.style.display = kind.value === "transfer" ? "" : "none");
  kind.addEventListener("change", refresh);
  refresh();
}

function capitalSavePlan() {
  const title = $("#cp-title").value.trim(),
    kind = $("#cp-kind").value,
    amount = evalAmt($("#cp-amount").value.trim()),
    account = $("#cp-account").value,
    to = $("#cp-to").value,
    start = $("#cp-start").value,
    cadence = $("#cp-cad").value,
    count = Math.max(0, Math.min(120, Math.floor(Number($("#cp-count").value) || 0)));
  const missing = [];
  if (!title) missing.push([$("#cp-title"), "Dê uma descrição ao planejamento."]);
  if (amount == null || amount <= 0) missing.push([$("#cp-amount"), "Digite um valor válido."]);
  if (!account) missing.push([$("#cp-account"), "Escolha a conta ou cartão."]);
  if (kind === "transfer" && account && account === to)
    missing.push([$("#cp-to"), "O destino precisa ser outra conta."]);
  if (!start) missing.push([$("#cp-start"), "Escolha o primeiro vencimento."]);
  if (missing.length) {
    missing.forEach(([el, msg], i) => fieldError(el, msg, i === 0));
    return;
  }
  closeSheet();
  withUndo("Planejamento salvo", () => {
    S.plans.push({
      id: "plan-" + newId(),
      kind,
      title,
      amount,
      account,
      ...(kind === "transfer" ? { to } : {}),
      category: kind === "income" ? "income" : "other",
      start,
      cadence,
      count,
      nextDate: start,
      active: true,
      generated: [],
    });
  });
}

/* Planning never changes real balances until the user confirms a specific occurrence. */
function capitalConfirmDue(planId) {
  const plan = (S.plans || []).find(p => p.id === planId && p.active);
  if (!plan) return;
  const generated = new Set(plan.generated || []);
  const date = capitalDueOccurrences(plan, today()).find(d => !generated.has(d));
  if (!date) return snack("Nenhum vencimento pendente.");
  const from = acc(plan.account),
    to = plan.kind === "transfer" ? acc(plan.to) : null;
  if (!from || from.archived || (plan.kind === "transfer" && (!to || to.archived || to.currency !== from.currency)))
    return snack("Confira as contas e moedas do planejamento.");
  const id = capitalPlanTxId(plan.id, date);
  const legacyId = plan.id + ":" + date;
  askDialog("Confirmar lançamento", "Confirmar realização de " + plan.title + " em " + date + "?", "Confirmar", () => {
    if (!S.txns.some(t => t.id === id || t.id === legacyId)) {
      const tx = {
        id,
        type: plan.kind,
        amount: plan.amount,
        account: plan.account,
        date,
        note: plan.title,
        ts: Date.now(),
        ...(plan.kind === "transfer" ? { to: plan.to, toAmount: plan.amount } : {}),
        ...(plan.kind === "income" ? { cat: "income" } : {}),
        ...(plan.kind === "expense" ? { cat: plan.category || "other" } : {}),
      };
      S.txns.push(tx);
    }
    generated.add(date);
    plan.generated = [...generated];
    commit();
    snack("Lançamento confirmado.");
  });
}

function capitalView() {
  const plans = S.plans || [],
    rows = plans.length
      ? '<div class="list">' +
        plans
          .map(p => {
            const a = acc(p.account),
              to = p.to && acc(p.to),
              pending = capitalPlanPending(p);
            return (
              '<div class="cap-item' +
              (p.active ? "" : " paused") +
              '"><div class="cap-top"><span class="mid"><div class="d">' +
              esc(p.title) +
              '</div><div class="s">' +
              esc(p.kind === "income" ? "Recebimento" : p.kind === "expense" ? "Saída" : "Transferência") +
              " · " +
              esc(a ? a.name : "Conta removida") +
              (to ? " → " + esc(to.name) : "") +
              " · " +
              esc(
                p.cadence === "MONTHLY"
                  ? "Mensal"
                  : p.cadence === "BIWEEKLY"
                    ? "Quinzenal"
                    : p.cadence === "WEEKLY"
                      ? "Semanal"
                      : "Diário"
              ) +
              '</div></span><span class="a">' +
              figHTML(money(p.amount, a ? a.currency : S.settings.cur)) +
              '</span><button class="icon" data-act="capital-del" data-v="' +
              esc(p.id) +
              '" aria-label="Excluir planejamento">' +
              ic("delete") +
              '</button></div><div class="cap-foot"><span class="s">' +
              pending +
              " pendente(s)</span>" +
              '<div class="cap-acts">' +
              (p.active && pending
                ? '<button class="btn text" data-act="capital-confirm" data-v="' +
                  esc(p.id) +
                  '">Confirmar realização</button>'
                : "") +
              '<button class="btn text" data-act="capital-toggle" data-v="' +
              esc(p.id) +
              '">' +
              (p.active ? "Pausar" : "Reativar") +
              "</button></div></div></div>"
            );
          })
          .join("") +
        "</div>"
      : '<div class="empty">Nenhum recebimento, saída ou transferência planejado.</div>';
  return (
    '<div class="sec">Capital planejado</div><p class="hint">Vencimentos previstos não alteram o saldo. Confirme a realização para registrar no histórico.</p>' +
    rows +
    '<button class="btn text" data-act="capital-open" style="margin-top:4px">' +
    ic("add") +
    "Adicionar planejamento</button>"
  );
}
