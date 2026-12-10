/*
 * supabase.js — Direct REST integration with CapitalFlow's Supabase project (Auth + Personal Wallet + Clients & Loans sync).
 * Uses browser fetch() with no external SDK/CDN so it works in both desktop browsers and the Android WebView.
 */
"use strict";

const SB_URL = "https://hzchchbxkhryextaymkn.supabase.co";
const SB_ANON_KEY =
  "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Imh6Y2hjaGJ4a2hyeWV4dGF5bWtuIiwicm9sZSI6ImFub24iLCJpYXQiOjE3Njc3NTk2ODcsImV4cCI6MjA4MzMzNTY4N30.kX6FlTuPkl7XfycwVuZN2mI6e3ed8NaDUoyAHy9L3nc";
const SB_LS = "sc_supabase_session";
const SB_CLIENTS_LS = "sc_cf_clients";

let sbBusy = false;

function sbLoadSession() {
  try {
    const raw = localStorage.getItem(SB_LS);
    return raw ? JSON.parse(raw) : null;
  } catch (e) {
    return null;
  }
}

function sbSaveSession(sess) {
  try {
    if (sess) localStorage.setItem(SB_LS, JSON.stringify(sess));
    else localStorage.removeItem(SB_LS);
  } catch (e) {
    /* ignore storage errors */
  }
}

function sbSaveClients(list) {
  try {
    localStorage.setItem(SB_CLIENTS_LS, JSON.stringify(list || []));
  } catch (e) {
    /* ignore storage errors */
  }
}

function sbLoadClients() {
  try {
    const raw = localStorage.getItem(SB_CLIENTS_LS);
    return raw ? JSON.parse(raw) : [];
  } catch (e) {
    return [];
  }
}

function sbHeaders(token) {
  const h = {
    apikey: SB_ANON_KEY,
    "Content-Type": "application/json",
  };
  if (token) h.Authorization = "Bearer " + token;
  return h;
}

async function sbSignIn(email, password) {
  const res = await fetch(SB_URL + "/auth/v1/token?grant_type=password", {
    method: "POST",
    headers: sbHeaders(),
    body: JSON.stringify({ email: String(email || "").trim(), password: String(password || "") }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.access_token) {
    throw new Error(data.error_description || data.msg || data.message || "Falha ao entrar no Supabase.");
  }
  const sess = {
    access_token: data.access_token,
    refresh_token: data.refresh_token,
    expires_at: data.expires_at || Math.floor(Date.now() / 1000) + Number(data.expires_in || 3600),
    user: {
      id: data.user && data.user.id ? data.user.id : "",
      email: (data.user && data.user.email) || String(email || "").trim(),
    },
    lastSync: null,
  };
  sbSaveSession(sess);
  return sess;
}

async function sbEnsureSession() {
  const sess = sbLoadSession();
  if (!sess || !sess.access_token) throw new Error("Conecte sua conta CapitalFlow primeiro.");
  const nowSec = Math.floor(Date.now() / 1000);
  if (sess.expires_at && sess.expires_at > nowSec + 60) return sess;
  if (!sess.refresh_token) {
    sbSaveSession(null);
    throw new Error("Sessão expirada. Entre novamente.");
  }
  const res = await fetch(SB_URL + "/auth/v1/token?grant_type=refresh_token", {
    method: "POST",
    headers: sbHeaders(),
    body: JSON.stringify({ refresh_token: sess.refresh_token }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.access_token) {
    sbSaveSession(null);
    throw new Error("Sessão expirada. Entre novamente.");
  }
  const next = {
    access_token: data.access_token,
    refresh_token: data.refresh_token || sess.refresh_token,
    expires_at: data.expires_at || nowSec + Number(data.expires_in || 3600),
    user: sess.user,
    lastSync: sess.lastSync || null,
  };
  sbSaveSession(next);
  return next;
}

async function sbSignOut() {
  const sess = sbLoadSession();
  sbSaveSession(null);
  if (sess && sess.access_token) {
    try {
      await fetch(SB_URL + "/auth/v1/logout", {
        method: "POST",
        headers: sbHeaders(sess.access_token),
      });
    } catch (e) {
      /* ignore network errors on logout */
    }
  }
  render();
  snack("Desconectado do CapitalFlow.");
}

async function sbRest(table, query, token) {
  const res = await fetch(SB_URL + "/rest/v1/" + table + (query ? "?" + query : ""), {
    method: "GET",
    headers: sbHeaders(token),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.message || "Erro ao ler " + table + " (HTTP " + res.status + ")");
  }
  return res.json();
}

function sbMapAccType(raw) {
  const t = String(raw || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toUpperCase();
  if (t.includes("POUP") || t.includes("SAV")) return "savings";
  if (t.includes("CRED") || t.includes("CARD") || /\bCARTAO\b/.test(t)) return "card";
  if (t.includes("CASH") || t.includes("DINH")) return "cash";
  if (t.includes("WALLET") || t.includes("CARTEIR") || t.includes("PIX") || t.includes("DIG")) return "wallet";
  return "bank";
}

function sbMapCat(rawName) {
  const n = String(rawName || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
  const byName = S.cats.find(
    c =>
      c.name &&
      c.name
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .toLowerCase() === n
  );
  if (byName) return byName.id;
  if (/aliment|comida|restaur|lanche|ifood|caf/.test(n)) return "food";
  if (/mercad|super|feira|grocer/.test(n)) return "groceries";
  if (/transp|uber|99|combust|gasol|onibus|metro/.test(n)) return "transport";
  if (/saude|farmac|medic|hosp|dent/.test(n)) return "health";
  if (/alug|morad|casa/.test(n)) return "housing";
  if (/luz|agua|energia|inter|conta|bolet|bill/.test(n)) return "bills";
  if (/compr|roupa|loja|shop/.test(n)) return "shopping";
  if (/lazer|cinem|viag|jog|entreten|fun/.test(n)) return "fun";
  if (/educ|curso|livro|escol/.test(n)) return "education";
  if (/famil/.test(n)) return "family";
  return (S.cats.find(c => c.id === "other") || S.cats[0] || { id: "other" }).id;
}

function sbIsoDate(v) {
  const s = String(v || "");
  const m = s.match(/^(\d{4}-\d{2}-\d{2})/);
  return m ? m[1] : iso(new Date());
}

function sbUpsertById(list, item) {
  const idx = list.findIndex(x => x.id === item.id);
  if (idx >= 0) list[idx] = item;
  else list.push(item);
}

function sbFilterReset(rows, resetArchive, collection) {
  if (!resetArchive || resetArchive.restored_at) return rows || [];
  const ids = resetArchive.hidden_ids && resetArchive.hidden_ids[collection];
  if (!Array.isArray(ids) || !ids.length) return rows || [];
  const excluded = new Set(ids.filter(id => typeof id === "string"));
  return (rows || []).filter(r => r && !excluded.has(r.id));
}

async function sbPullWallet(opts) {
  const silent = !!(opts && opts.silent);
  if (sbBusy) return;
  sbBusy = true;
  if (!silent) render();
  try {
    const sess = await sbEnsureSession();
    const token = sess.access_token;

    const safeRest = (table, query) =>
      sbRest(table, query, token).catch(err => {
        console.warn("[SimpleCapital][Supabase]", table, err && err.message ? err.message : err);
        return [];
      });

    const [
      resetRows,
      rawAccounts,
      rawCards,
      rawOps,
      rawExpenses,
      rawInstallments,
      clients,
      contratos,
      parcelas,
      rawPayables,
    ] = await Promise.all([
      safeRest(
        "personal_wallet_reset_archives",
        "select=archived_at,hidden_ids,restored_at&restored_at=is.null&limit=1"
      ),
      sbRest("personal_wallet_accounts", "select=*&order=created_at.asc", token),
      safeRest("personal_wallet_cards", "select=*&order=created_at.asc"),
      safeRest("personal_wallet_account_operations", "select=*&voided_at=is.null&order=operation_date.desc&limit=500"),
      safeRest("personal_wallet_expenses", "select=*&status=neq.CANCELED&order=expense_date.desc&limit=500"),
      safeRest("personal_wallet_expense_installments", "select=*&status=eq.PENDING&limit=2000"),
      safeRest("clientes", "select=*&order=name.asc&limit=1000"),
      safeRest("contratos", "select=*&order=created_at.desc&limit=500"),
      safeRest("parcelas", "select=*&limit=2000"),
      safeRest("personal_wallet_payables", "select=*&order=due_date.asc&limit=500"),
    ]);

    const walletReset = Array.isArray(resetRows) && resetRows.length ? resetRows[0] : null;
    const accounts = sbFilterReset(rawAccounts, walletReset, "accounts").filter(a => !a.archived_at);
    const cards = sbFilterReset(rawCards, walletReset, "cards").filter(
      c => c.status !== "CANCELED" && c.status !== "ARCHIVED"
    );
    const ops = sbFilterReset(rawOps, walletReset, "accountOperations").filter(
      op => !op.voided_at && !op.voids_operation_id
    );
    const expenses = sbFilterReset(rawExpenses, walletReset, "expenses").filter(ex => ex.status !== "CANCELED");
    const installments = sbFilterReset(rawInstallments, walletReset, "installments");
    const payables = sbFilterReset(rawPayables, walletReset, "payables");

    if (!S.settings.cur) S.settings.cur = "BRL";
    sbSaveClients(clients || []);

    const accColors = ["#082F6B", "#0E7490", "#059669", "#2563EB", "#7C3AED", "#D97706"];
    const cardColors = ["#0F172A", "#4F46E5", "#BE123C", "#0D9488"];

    const importedAccIds = new Set();
    const targetBalances = new Map();

    /* Remove stale cf- accounts/cards/txns/loans before upserting current CapitalFlow snapshot */
    S.accounts = S.accounts.filter(a => !String(a.id).startsWith("cf-"));

    /* Compute current open bill per card (PENDING installments due up to current month; respects invoice credits) */
    const curMonthCut = today().slice(0, 7) + "-31";
    const expenseById = new Map();
    expenses.forEach(ex => {
      if (ex.id) expenseById.set(ex.id, ex);
    });
    const cardDueNowMap = new Map();
    installments.forEach(inst => {
      const ex = expenseById.get(inst.expense_id);
      if (!ex || !ex.card_id) return;
      const dueM = String(inst.due_month || "");
      if (dueM && dueM > curMonthCut) return;
      const rem = Math.max(0, Number(inst.amount || 0) - Number(inst.paid_amount || 0));
      if (!rem) return;
      const delta = ex.is_invoice_credit ? -rem : rem;
      cardDueNowMap.set(ex.card_id, rnd((cardDueNowMap.get(ex.card_id) || 0) + delta));
    });

    let firstActiveAccId = "";
    (accounts || []).forEach((a, i) => {
      const id = "cf-acc-" + a.id;
      importedAccIds.add(id);
      if (!firstActiveAccId && !a.archived_at) firstActiveAccId = id;
      const bal = rnd(Number(a.balance || 0));
      targetBalances.set(id, bal);
      const brand = findBankBrand(a.institution_key, a.bank_name, a.nickname);
      sbUpsertById(S.accounts, {
        id,
        name: (a.nickname || a.bank_name || "Conta").trim(),
        type: sbMapAccType(a.account_type),
        currency: "BRL",
        opening: 0,
        c: brand ? brand.col : accColors[i % accColors.length],
        i: brand ? "bank:" + brand.id : "",
        e: "",
        archived: !!a.archived_at,
      });
    });

    cards.forEach((c, i) => {
      const id = "cf-card-" + c.id;
      importedAccIds.add(id);
      const owed = rnd(Math.max(0, cardDueNowMap.has(c.id) ? cardDueNowMap.get(c.id) : Number(c.current_bill || 0)));
      targetBalances.set(id, -owed);
      const brand = findBankBrand(c.institution_key, c.issuer, c.nickname);
      sbUpsertById(S.accounts, {
        id,
        name: (c.nickname || c.issuer || "Cartão").trim(),
        type: "card",
        currency: "BRL",
        opening: 0,
        c: brand ? brand.col : cardColors[i % cardColors.length],
        i: brand ? "bank:" + brand.id : "",
        e: "",
        archived: c.status === "CANCELED" || c.status === "ARCHIVED",
      });
    });

    /* Remove stale cf- transactions and loans before re-upserting clean state */
    S.txns = S.txns.filter(t => !String(t.id).startsWith("cf-"));
    S.loans = S.loans.filter(l => !String(l.id).startsWith("cf-"));

    let importedTxns = 0;

    (ops || []).forEach(op => {
      const amt = rnd(Math.abs(Number(op.amount || 0)));
      if (!amt) return;
      const opType = String(op.operation_type || "").toUpperCase();
      const fromId = op.from_account_id ? "cf-acc-" + op.from_account_id : "";
      const toId = op.to_account_id ? "cf-acc-" + op.to_account_id : "";
      const date = sbIsoDate(op.operation_date || op.created_at);
      const ts = op.created_at ? new Date(op.created_at).getTime() || Date.now() : Date.now();
      const note = String(op.description || "").trim();

      if (opType === "TRANSFER" && fromId && toId && importedAccIds.has(fromId) && importedAccIds.has(toId)) {
        sbUpsertById(S.txns, {
          id: "cf-op-" + op.id,
          type: "transfer",
          amount: amt,
          account: fromId,
          to: toId,
          toAmount: amt,
          date,
          note,
          ts,
        });
        importedTxns++;
      } else if (
        (opType === "INCOME" || opType === "DEPOSIT" || opType === "CREDIT" || opType === "IN") &&
        (toId || fromId) &&
        importedAccIds.has(toId || fromId)
      ) {
        sbUpsertById(S.txns, {
          id: "cf-op-" + op.id,
          type: "income",
          amount: amt,
          account: toId || fromId,
          cat: "income",
          date,
          note,
          ts,
        });
        importedTxns++;
      } else if (fromId && importedAccIds.has(fromId)) {
        sbUpsertById(S.txns, {
          id: "cf-op-" + op.id,
          type: "expense",
          amount: amt,
          account: fromId,
          cat: sbMapCat(op.category),
          date,
          note,
          ts,
        });
        importedTxns++;
      }
    });

    expenses.forEach(ex => {
      if (ex.entry_type === "INVOICE_OVERRIDE" || ex.is_invoice_credit) return;
      const amt = rnd(Math.abs(Number(ex.amount || 0)));
      const cardAccId = ex.card_id ? "cf-card-" + ex.card_id : "";
      if (!amt || !cardAccId || !importedAccIds.has(cardAccId)) return;
      sbUpsertById(S.txns, {
        id: "cf-exp-" + ex.id,
        type: "expense",
        amount: amt,
        account: cardAccId,
        cat: sbMapCat(ex.category),
        date: sbIsoDate(ex.expense_date || ex.created_at),
        note: String(ex.description || "").trim(),
        ts: ex.created_at ? new Date(ex.created_at).getTime() || Date.now() : Date.now(),
      });
      importedTxns++;
    });

    /* Map CapitalFlow active client loans (contratos + parcelas) -> SimpleCapital lendings */
    const defaultLoanAcc = firstActiveAccId || (S.accounts[0] && S.accounts[0].id) || "";
    const clientNameMap = new Map((clients || []).map(c => [c.id, c.name]));
    const parcelasByLoan = new Map();
    (parcelas || []).forEach(p => {
      if (!p.loan_id) return;
      const arr = parcelasByLoan.get(p.loan_id) || [];
      arr.push(p);
      parcelasByLoan.set(p.loan_id, arr);
    });

    let importedLoans = 0;
    if (defaultLoanAcc) {
      (contratos || []).forEach(ct => {
        if (ct.is_archived) return;
        const st = String(ct.status || "").toUpperCase();
        if (st === "CANCELADO" || st === "QUITADO" || st === "PAGO") return;
        const principal = rnd(Math.abs(Number(ct.principal || 0)));
        if (!principal) return;
        const plist = parcelasByLoan.get(ct.id) || [];
        const totalRecv = rnd(Number(ct.total_to_receive || 0));
        const paidSum = rnd(plist.reduce((s, p) => s + Number(p.paid_total || 0), 0));
        const pendingDates = plist
          .filter(p => String(p.status || "").toUpperCase() !== "PAID")
          .map(p => sbIsoDate(p.due_date || p.data_vencimento))
          .filter(Boolean)
          .sort();
        const due = pendingDates[0] || (ct.next_due_date ? sbIsoDate(ct.next_due_date) : "");
        const onTop = totalRecv > principal ? rnd(totalRecv - principal) : 0;
        const loanId = "cf-loan-" + ct.id;
        const person = (clientNameMap.get(ct.client_id) || ct.debtor_name || "Cliente").trim();
        const date = sbIsoDate(ct.start_date || ct.created_at);
        const ts = ct.created_at ? new Date(ct.created_at).getTime() || Date.now() : Date.now();
        const mod = ct.billing_cycle || ct.modalidade || "";
        const note = [mod, ct.interest_rate ? ct.interest_rate + "%" : "", ct.notes || ""].filter(Boolean).join(" · ");

        sbUpsertById(S.loans, {
          id: loanId,
          ts,
          kind: "lend",
          person,
          account: defaultLoanAcc,
          date,
          note,
          status: "open",
        });
        sbUpsertById(S.txns, {
          id: "cf-ld-" + ct.id,
          type: "loan",
          loan: loanId,
          dir: "out",
          principal: true,
          amount: principal,
          ...(onTop > 0 ? { onTop } : {}),
          ...(due ? { due } : {}),
          account: defaultLoanAcc,
          date,
          note,
          ts,
        });
        if (paidSum > 0) {
          sbUpsertById(S.txns, {
            id: "cf-lp-" + ct.id,
            type: "loan",
            loan: loanId,
            dir: "in",
            principal: false,
            amount: paidSum,
            account: defaultLoanAcc,
            date,
            note: "Recebido (CapitalFlow)",
            ts: ts + 1,
          });
        }
        importedLoans++;
      });

      /* Map CapitalFlow open personal payables -> SimpleCapital borrows (Dívidas) */
      (payables || []).forEach(pb => {
        const pst = String(pb.status || "").toUpperCase();
        if (pst === "PAID" || pst === "CANCELED") return;
        const total = rnd(Math.abs(Number(pb.total_amount || pb.amount || 0)));
        const remaining = rnd(Math.abs(Number(pb.outstanding_balance ?? total)));
        if (!total || remaining <= 0) return;
        const accId =
          pb.origin_account_id && importedAccIds.has("cf-acc-" + pb.origin_account_id)
            ? "cf-acc-" + pb.origin_account_id
            : defaultLoanAcc;
        const loanId = "cf-pay-" + pb.id;
        const date = sbIsoDate(pb.created_at || pb.due_date);
        const due = pb.due_date ? sbIsoDate(pb.due_date) : "";
        const ts = pb.created_at ? new Date(pb.created_at).getTime() || Date.now() : Date.now();
        const paid = rnd(Math.max(0, total - remaining));

        sbUpsertById(S.loans, {
          id: loanId,
          ts,
          kind: "borrow",
          person: (pb.creditor_name || "Credor").trim(),
          account: accId,
          date,
          note: String(pb.description || "").trim(),
          status: "open",
        });
        sbUpsertById(S.txns, {
          id: "cf-pd-" + pb.id,
          type: "loan",
          loan: loanId,
          dir: "in",
          principal: true,
          amount: total,
          ...(due ? { due } : {}),
          account: accId,
          date,
          note: String(pb.description || "").trim(),
          ts,
        });
        if (paid > 0) {
          sbUpsertById(S.txns, {
            id: "cf-pp-" + pb.id,
            type: "loan",
            loan: loanId,
            dir: "out",
            principal: false,
            amount: paid,
            account: accId,
            date,
            note: "Pago (CapitalFlow)",
            ts: ts + 1,
          });
        }
        importedLoans++;
      });
    }

    /* Align each synced account's opening balance so SimpleCapital matches CapitalFlow's exact current balance */
    const curBals = balances();
    targetBalances.forEach((target, id) => {
      const targetAcc = S.accounts.find(a => a.id === id);
      if (!targetAcc) return;
      const computed = Number(curBals[id] || 0);
      targetAcc.opening = rnd(Number(targetAcc.opening || 0) + (target - computed));
    });

    if (importedTxns > 0) {
      const todayKey = today();
      if (!S.txns.some(t => t.date === todayKey)) {
        V.period = "month";
        if (S.settings.home === "day") S.settings.home = "month";
      }
    }

    sess.lastSync = Date.now();
    sbSaveSession(sess);
    save();
    if (!silent)
      snack(
        "Sincronizado: " +
          (accounts ? accounts.length : 0) +
          " contas, " +
          (cards ? cards.length : 0) +
          " cartões, " +
          importedTxns +
          " lanç., " +
          (clients ? clients.length : 0) +
          " clientes, " +
          importedLoans +
          " empr."
      );
  } catch (e) {
    if (!silent) snack(String((e && e.message) || e || "Erro ao sincronizar com CapitalFlow."));
  } finally {
    sbBusy = false;
    render();
  }
}

function sbAutoSync() {
  const sess = sbLoadSession();
  if (sess && sess.access_token) sbPullWallet({ silent: true });
}

function sbOpenSheet() {
  const sess = sbLoadSession();
  showSheet(
    "#sheet",
    "sheet",
    "sheet-bg",
    "sheet-close",
    "CapitalFlow · Supabase",
    '<p class="muted small" style="margin:0 0 12px">Use o mesmo e-mail e senha do CapitalFlow para sincronizar contas, cartões, clientes e empréstimos.</p>' +
      '<div class="field"><label for="sb-email">E-mail</label><input id="sb-email" type="email" autocomplete="email" value="' +
      esc((sess && sess.user && sess.user.email) || "") +
      '" placeholder="voce@exemplo.com"></div>' +
      '<div class="field"><label for="sb-pass">Senha</label><input id="sb-pass" type="password" autocomplete="current-password" placeholder="••••••••"></div>' +
      '<div class="gap"></div>' +
      '<button class="btn" data-act="sb-login-submit">' +
      (sbBusy ? "Conectando..." : "Entrar e sincronizar") +
      "</button>"
  );
  setTimeout(() => {
    const inp = $("#sb-email");
    if (inp) inp.focus();
  }, 50);
}

async function sbSubmitLogin() {
  if (sbBusy) return;
  const email = ($("#sb-email") && $("#sb-email").value) || "";
  const pass = ($("#sb-pass") && $("#sb-pass").value) || "";
  if (!email.trim() || !pass) {
    snack("Informe e-mail e senha.");
    return;
  }
  sbBusy = true;
  try {
    await sbSignIn(email, pass);
    closeSheet();
    sbBusy = false;
    await sbPullWallet();
  } catch (e) {
    sbBusy = false;
    snack(String((e && e.message) || e || "Falha no login."));
  }
}

function sbSettingsHtml() {
  const sess = sbLoadSession();
  const connected = !!(sess && sess.access_token);
  const when = sess && sess.lastSync ? new Date(sess.lastSync).toLocaleString(LOC.fmt) : "";
  const nClients = sbLoadClients().length;
  return (
    '<div class="sec">CapitalFlow · Supabase</div>' +
    '<div class="card">' +
    (connected
      ? '<p class="small" style="margin:0 0 4px"><b>Conectado:</b> ' +
        esc((sess.user && sess.user.email) || "Conta CapitalFlow") +
        "</p>" +
        '<p class="muted small" style="margin:0 0 12px">' +
        (when
          ? "Última sincronização: " + esc(when) + (nClients ? " · " + nClients + " clientes em cache" : "")
          : "Pronto para sincronizar contas, cartões, clientes e empréstimos.") +
        "</p>" +
        '<div class="row">' +
        '<button class="btn" data-act="sb-sync"' +
        (sbBusy ? " disabled" : "") +
        ">" +
        (sbBusy ? "Sincronizando..." : "Sincronizar agora") +
        "</button>" +
        '<button class="btn tonal" data-act="sb-logout"' +
        (sbBusy ? " disabled" : "") +
        ">Desconectar</button>" +
        "</div>"
      : '<p class="muted small" style="margin:0 0 12px">Conecte ao Supabase do CapitalFlow para importar contas, cartões, clientes e empréstimos.</p>' +
        '<button class="btn" data-act="sb-login">Conectar ao CapitalFlow</button>') +
    "</div>"
  );
}
