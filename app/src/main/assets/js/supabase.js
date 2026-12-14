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
const SB_CARDS_META_LS = "sc_cf_cards_meta";
const SB_IP_HANDLE_LS = "sc_cf_infinitepay_handle";
const SB_PARCELAS_LS = "sc_cf_parcelas";
const SB_OUTBOX_LS = "sc_cf_offline_outbox";

let sbBusy = false;
let sbSyncTimer = null;
let sbAutoSyncBound = false;
let sbOutboxBusy = false;
let sbSessionRefresh = null;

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

/* Logout is a device wipe: the next login starts from a fresh CapitalFlow snapshot. */
function sbClearLocalData() {
  S = blank();
  [SB_CLIENTS_LS, SB_CARDS_META_LS, SB_IP_HANDLE_LS, SB_PARCELAS_LS, SB_OUTBOX_LS, LS, "sc_use_local"].forEach(key => {
    try {
      localStorage.removeItem(key);
    } catch (e) {
      /* ignore storage errors */
    }
  });
  save();
}

function sbLoadOutbox() {
  try {
    const raw = localStorage.getItem(SB_OUTBOX_LS);
    const list = raw ? JSON.parse(raw) : [];
    return Array.isArray(list) ? list : [];
  } catch (e) {
    return [];
  }
}

function sbSaveOutbox(list) {
  try {
    if (list.length) localStorage.setItem(SB_OUTBOX_LS, JSON.stringify(list));
    else localStorage.removeItem(SB_OUTBOX_LS);
  } catch (e) {
    /* ignore storage errors */
  }
}

function sbQueueItem(t) {
  if (!t || !t.id || String(t.id).startsWith("cf-") || t.type === "loan") return null;
  const type =
    t.type === "transfer" ? "TRANSFER" : t.type === "income" ? "INCOME" : t.type === "expense" ? "EXPENSE" : "";
  if (!type || !(Number(t.amount) > 0)) return null;
  const account = String(t.account || "");
  const to = String(t.to || "");
  const desc = String(t.note || (type === "INCOME" ? "Receita" : type === "TRANSFER" ? "Transferência" : "Despesa"))
    .trim()
    .slice(0, 240);
  const category = typeof catName === "function" ? String(catName(t.cat) || "Outros").slice(0, 100) : "Outros";
  if (type === "TRANSFER") {
    if (!account.startsWith("cf-acc-") || !to.startsWith("cf-acc-")) return null;
    return {
      id: t.id,
      requestId: sbUuid(),
      kind: "operation",
      type,
      fromAccount: account.slice(7),
      toAccount: to.slice(7),
      amount: rnd(Number(t.amount)),
      description: desc || "Transferência",
      category,
      date: t.date || today(),
    };
  }
  if (type === "INCOME" && account.startsWith("cf-acc-")) {
    return {
      id: t.id,
      requestId: sbUuid(),
      kind: "operation",
      type,
      fromAccount: null,
      toAccount: account.slice(7),
      amount: rnd(Number(t.amount)),
      description: desc || "Receita",
      category,
      date: t.date || today(),
    };
  }
  if (type === "EXPENSE" && account.startsWith("cf-acc-")) {
    return {
      id: t.id,
      requestId: sbUuid(),
      kind: "operation",
      type,
      fromAccount: account.slice(7),
      toAccount: null,
      amount: rnd(Number(t.amount)),
      description: desc || "Despesa",
      category,
      date: t.date || today(),
    };
  }
  if (type === "EXPENSE" && account.startsWith("cf-card-")) {
    return {
      id: t.id,
      requestId: sbUuid(),
      kind: "expense",
      cardId: account.slice(8),
      amount: rnd(Number(t.amount)),
      description: desc || "Despesa no cartão",
      category,
      date: t.date || today(),
    };
  }
  return null;
}

function sbQueueLocalChanges() {
  if (!sbIsConnected()) return;
  const outbox = sbLoadOutbox();
  const known = new Set(outbox.map(item => item.id));
  (S.txns || []).forEach(t => {
    if (known.has(t.id)) return;
    const item = sbQueueItem(t);
    if (item) {
      outbox.push(item);
      known.add(item.id);
    }
  });
  sbSaveOutbox(outbox);
  if (outbox.some(item => !item.sent) && !sbOutboxBusy) setTimeout(() => sbFlushOfflineQueue({ silent: true }), 0);
}

async function sbFlushOfflineQueue(opts) {
  if (sbOutboxBusy || !sbIsConnected()) return;
  const silent = !!(opts && opts.silent);
  const outbox = sbLoadOutbox().filter(item => !item.sent);
  if (!outbox.length) return;
  sbOutboxBusy = true;
  try {
    const sess = await sbEnsureSession();
    for (const item of outbox) {
      if (sbLoadSession()?.user?.id !== sess.user.id) break;
      try {
        if (item.kind === "expense") {
          await sbRpc(
            "personal_wallet_create_expense",
            {
              p_description: item.description,
              p_amount: item.amount,
              p_category: item.category,
              p_expense_date: item.date,
              p_due_date: null,
              p_account_id: null,
              p_card_id: item.cardId,
              p_status: "PENDING",
              p_installment_count: 1,
              p_recurrence: null,
              p_notes: null,
              p_request_id: item.requestId,
            },
            sess.access_token
          );
        } else {
          await sbRpc(
            "personal_wallet_record_account_operation",
            {
              p_type: item.type,
              p_from_account: item.fromAccount,
              p_to_account: item.toAccount,
              p_amount: item.amount,
              p_description: item.description,
              p_category: item.category,
              p_operation_date: item.date,
              p_request_id: item.requestId,
            },
            sess.access_token
          );
        }
        if (sbLoadSession()?.user?.id !== sess.user.id) break;
        // Keep the original request ID until the server snapshot confirms the operation.
        sbSaveOutbox(sbLoadOutbox().map(q => (q.id === item.id ? { ...q, sent: true } : q)));
      } catch (e) {
        console.warn("[SimpleCapital][Supabase] offline outbox", e && e.message ? e.message : e);
      }
    }
    if (!silent && sbLoadOutbox().every(item => item.sent)) snack(T("capitalflow.offlineSynced"));
  } catch (e) {
    console.warn("[SimpleCapital][Supabase] offline sync", e && e.message ? e.message : e);
  } finally {
    sbOutboxBusy = false;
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

function sbSaveCardMeta(mapObj) {
  try {
    localStorage.setItem(SB_CARDS_META_LS, JSON.stringify(mapObj || {}));
  } catch (e) {
    /* ignore storage errors */
  }
}

function sbLoadCardMeta() {
  try {
    const raw = localStorage.getItem(SB_CARDS_META_LS);
    return raw ? JSON.parse(raw) : {};
  } catch (e) {
    return {};
  }
}

function sbSaveIpHandle(h) {
  try {
    const clean = String(h || "")
      .trim()
      .replace(/^[@$]+/, "");
    if (clean) localStorage.setItem(SB_IP_HANDLE_LS, clean);
  } catch (e) {
    /* ignore */
  }
}

function sbLoadIpHandle() {
  try {
    return localStorage.getItem(SB_IP_HANDLE_LS) || "";
  } catch (e) {
    return "";
  }
}

function sbSaveParcelas(list) {
  try {
    const slim = (list || [])
      .filter(
        p =>
          p &&
          p.id &&
          p.loan_id &&
          !["PAID", "PAGO", "QUITADO", "QUITADA", "CANCELADO", "CANCELED", "RENEGOCIADO"].includes(
            String(p.status || "").toUpperCase()
          )
      )
      .map(p => ({
        id: p.id,
        loan_id: p.loan_id,
        n: Number(p.numero_parcela || 1),
        due: sbIsoDate(p.due_date || p.data_vencimento),
        amt: rnd(Number(p.amount || p.valor_parcela || 0)),
        pRem: rnd(Number(p.principal_remaining ?? p.scheduled_principal ?? 0)),
        iRem: rnd(Number(p.interest_remaining ?? p.scheduled_interest ?? 0)),
        late: rnd(Number(p.late_fee_accrued || 0)),
        st: String(p.status || "PENDING"),
        /* condição de recebimento (congelamento do prazo extra vive aqui: SETTLEMENT por parcela);
           ausente/pré-migration -> vazio, recebimento segue o fluxo normal */
        oSt: String(p.payment_offer_status || ""),
        oType: String(p.payment_offer_type || ""),
        oUntil: String(p.payment_offer_valid_until || "").slice(0, 10),
        oAmt: p.payment_offer_amount == null ? null : rnd(Number(p.payment_offer_amount)),
      }));
    localStorage.setItem(SB_PARCELAS_LS, JSON.stringify(slim));
  } catch (e) {
    /* ignore */
  }
}

function sbLoadParcelas(cfLoanUuid) {
  try {
    const raw = localStorage.getItem(SB_PARCELAS_LS);
    const list = raw ? JSON.parse(raw) : [];
    return list.filter(p => p.loan_id === cfLoanUuid).sort((a, b) => a.n - b.n);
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
    throw new Error(data.error_description || data.msg || data.message || T("capitalflow.loginError"));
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
  const previous = sbLoadSession();
  if (previous && previous.user.id !== sess.user.id) {
    if (sbLoadOutbox().some(item => !item.sent))
      throw new Error("Existem lançamentos pendentes da conta anterior. Sincronize antes de trocar de usuário.");
    sbClearLocalData();
  }
  sbSaveSession(sess);
  localStorage.removeItem("sc_use_local");
  return sess;
}

async function sbSignUp(email, password) {
  const res = await fetch(SB_URL + "/auth/v1/signup", {
    method: "POST",
    headers: sbHeaders(),
    body: JSON.stringify({ email: String(email || "").trim(), password: String(password || "") }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error_description || data.msg || data.message || "Não foi possível criar a conta.");
  if (!data.access_token) return { confirmation: true, email: String(email || "").trim() };
  return sbSignIn(email, password);
}

async function sbEnsureSession() {
  if (sbSessionRefresh) return sbSessionRefresh;
  sbSessionRefresh = sbRefreshSession();
  try {
    return await sbSessionRefresh;
  } finally {
    sbSessionRefresh = null;
  }
}

async function sbRefreshSession() {
  const sess = sbLoadSession();
  if (!sess || !sess.access_token) throw new Error("Conecte sua conta CapitalFlow primeiro.");
  const nowSec = Math.floor(Date.now() / 1000);
  if (sess.expires_at && sess.expires_at > nowSec + 60) return sess;
  if (!sess.refresh_token) {
    throw new Error("Sessão expirada. Entre novamente; os dados locais foram preservados.");
  }
  const res = await fetch(SB_URL + "/auth/v1/token?grant_type=refresh_token", {
    method: "POST",
    headers: sbHeaders(),
    body: JSON.stringify({ refresh_token: sess.refresh_token }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.access_token) {
    throw new Error("Não foi possível renovar a sessão. Entre novamente; os dados locais foram preservados.");
  }
  const next = {
    access_token: data.access_token,
    refresh_token: data.refresh_token || sess.refresh_token,
    expires_at: data.expires_at || nowSec + Number(data.expires_in || 3600),
    user: sess.user,
    lastSync: sess.lastSync || null,
  };
  if (sbLoadSession()?.user?.id !== sess.user.id) throw new Error("A sessão mudou durante a sincronização.");
  sbSaveSession(next);
  return next;
}

async function sbSignOut() {
  if (sbOutboxBusy || sbBusy || sbLoadOutbox().some(item => !item.sent)) {
    snack("Sincronize os lançamentos pendentes antes de sair.");
    return;
  }
  if (typeof confirm === "function" && !confirm(T("capitalflow.logoutQ"))) return;
  const sess = sbLoadSession();
  sbSaveSession(null);
  sbClearLocalData();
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
  snack(T("capitalflow.loggedOut"));
}

async function sbRest(table, query, token) {
  const res = await fetch(SB_URL + "/rest/v1/" + table + (query ? "?" + query : ""), {
    method: "GET",
    headers: sbHeaders(token),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw Object.assign(new Error(err.message || T("capitalflow.readError", { table })), {
      code: err.code || "",
      details: err.details || "",
      hint: err.hint || "",
      status: res.status,
    });
  }
  return res.json();
}

/* Keyset pagination avoids the fixed REST row limit and offset drift when rows are inserted. */
async function sbRestAll(table, query, token) {
  const rows = [];
  let cursor = "";
  for (;;) {
    const page = await sbRest(
      table,
      query + "&order=id.asc&limit=500" + (cursor ? "&id=gt." + encodeURIComponent(cursor) : ""),
      token
    );
    if (!Array.isArray(page)) throw new Error("Resposta inválida de " + table);
    if (!page.length) return rows;
    rows.push(...page);
    const last = String(page[page.length - 1].id || "");
    if (!last || last === cursor) throw new Error("Paginação inválida de " + table);
    cursor = last;
  }
}

async function sbRpc(name, params, token) {
  const res = await fetch(SB_URL + "/rest/v1/rpc/" + name, {
    method: "POST",
    headers: sbHeaders(token),
    body: JSON.stringify(params || {}),
  });
  const data = await res.json().catch(() => null);
  if (!res.ok) {
    throw Object.assign(new Error((data && (data.message || data.details || data.hint)) || T("capitalflow.rpcError")), {
      code: (data && data.code) || "",
      details: (data && data.details) || "",
      hint: (data && data.hint) || "",
      status: res.status,
    });
  }
  return data;
}

function sbUuid() {
  if (typeof crypto !== "undefined" && crypto.randomUUID) return crypto.randomUUID();
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, ch => {
    const r = (Math.random() * 16) | 0;
    return (ch === "x" ? r : (r & 0x3) | 0x8).toString(16);
  });
}

function sbIsConnected() {
  const sess = sbLoadSession();
  return !!(sess && sess.access_token);
}

const SB_MODALITIES = [
  { id: "MONTHLY", label: "Mensal", stepDays: 30, defaultCount: 1, monthly: true },
  { id: "BIWEEKLY", label: "Quinzenal", stepDays: 15, defaultCount: 2, monthly: false },
  { id: "WEEKLY", label: "Semanal", stepDays: 7, defaultCount: 4, monthly: false },
  { id: "INSTALLMENT_FIXED", label: "Parcelado", stepDays: 30, defaultCount: 3, monthly: true },
  { id: "DAILY_FIXED_TERM", label: "Diário", stepDays: 1, defaultCount: 20, monthly: false },
];

function sbSuggestDue(startDate, modId) {
  const m = SB_MODALITIES.find(x => x.id === modId) || SB_MODALITIES[0];
  return addDays(startDate || today(), m.stepDays);
}

function sbCalcSchedule(principal, ratePct, modId, count, firstDue) {
  const p = rnd(Math.max(0, Number(principal || 0)));
  const r = Math.max(0, Number(ratePct || 0));
  const m = SB_MODALITIES.find(x => x.id === modId) || SB_MODALITIES[0];
  const n = Math.max(1, Math.min(120, Math.floor(Number(count || m.defaultCount) || 1)));
  const startDue = firstDue || sbSuggestDue(today(), modId);
  const totalInterest = rnd(p * (r / 100) * (m.id === "INSTALLMENT_FIXED" ? n : 1));
  const totalToReceive = rnd(p + totalInterest);
  const basePrin = rnd(p / n);
  const baseInt = rnd(totalInterest / n);
  const list = [];
  let remP = p,
    remI = totalInterest;
  for (let i = 0; i < n; i++) {
    const isLast = i === n - 1;
    const sp = isLast ? rnd(remP) : basePrin;
    const si = isLast ? rnd(remI) : baseInt;
    remP = rnd(remP - sp);
    remI = rnd(remI - si);
    const due = i === 0 ? startDue : addDays(startDue, m.stepDays * i);
    const amt = rnd(sp + si);
    list.push({
      id: sbUuid(),
      numero_parcela: i + 1,
      due_date: due,
      amount: amt,
      scheduled_principal: sp,
      scheduled_interest: si,
      principal_remaining: sp,
      interest_remaining: si,
      late_fee_accrued: 0,
    });
  }
  return {
    installments: list,
    totalInterest,
    totalToReceive,
    installmentAmount: list.length ? list[0].amount : 0,
  };
}

let CF_DRAFT = null;
let CF_ORIGINS = [];

async function sbProfileId(token, sess) {
  try {
    const pid = await sbRpc("current_profile_id_safe", {}, token);
    if (typeof pid === "string" && pid.length >= 32) return pid;
  } catch (e) {
    /* fallback to auth user id */
  }
  return (sess && sess.user && sess.user.id) || "";
}

async function sbEnsureClient(profileId, token, draft) {
  const cleanName = String(draft.name || "").trim();
  const cleanPhone = String(draft.phone || "").replace(/\D/g, "");
  const cleanDoc = String(draft.doc || "").replace(/\D/g, "");
  if (draft.clientId) return draft.clientId;
  const cached = sbLoadClients();
  const fold = s =>
    String(s || "")
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
      .trim();
  const hit = cached.find(c => fold(c.name) === fold(cleanName));
  if (hit && hit.id) return hit.id;
  const createdClientId = sbUuid();
  const res = await fetch(SB_URL + "/rest/v1/clientes", {
    method: "POST",
    headers: { ...sbHeaders(token), Prefer: "return=minimal" },
    body: JSON.stringify({
      id: createdClientId,
      owner_id: profileId,
      name: cleanName,
      phone: cleanPhone || null,
      document: cleanDoc || null,
    }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error((err && err.message) || "Não foi possível cadastrar o cliente.");
  }
  return createdClientId;
}

function sbOpenContractSheet() {
  const start = today();
  CF_DRAFT = {
    requestId: sbUuid(),
    clientId: "",
    name: "",
    phone: "",
    doc: "",
    modality: "MONTHLY",
    principal: "",
    rate: "20",
    count: "1",
    originVal: "DEFAULT:",
    startDate: start,
    firstDue: sbSuggestDue(start, "MONTHLY"),
    fine: "2",
    dailyInt: "1",
  };
  sbDrawContractSheet();
  sbFetchOriginsForSheet();
}

async function sbFetchOriginsForSheet() {
  try {
    const sess = await sbEnsureSession();
    const pid = await sbProfileId(sess.access_token, sess);
    const list = await sbRpc("list_capital_advance_origins_v1", { p_profile_id: pid }, sess.access_token);
    CF_ORIGINS = Array.isArray(list) ? list.filter(o => o && o.selectable) : [];
    const sel = $("#cf-origin");
    if (sel) sel.innerHTML = sbOriginOptionsHtml();
  } catch (e) {
    CF_ORIGINS = [];
  }
}

function sbOriginOptionsHtml() {
  const opts = ['<option value="DEFAULT:">Capital padrão (Saldo contábil)</option>'];
  CF_ORIGINS.forEach(o => {
    const val = o.kind + ":" + o.origin_id;
    const avail =
      o.available != null && Number.isFinite(Number(o.available)) ? " · " + money(Number(o.available), "BRL") : "";
    opts.push('<option value="' + esc(val) + '">' + esc((o.label || o.institution || o.kind) + avail) + "</option>");
  });
  return opts.join("");
}

function sbClientSugHtml(q) {
  const list = sbLoadClients();
  const norm = String(q || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
  if (!norm) return "";
  const hits = list
    .filter(c =>
      String(c.name || "")
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .toLowerCase()
        .includes(norm)
    )
    .slice(0, 5);
  if (!hits.length) return "";
  return hits
    .map(
      c =>
        '<button type="button" class="cfsug" data-act="cf-client-pick" data-v="' +
        esc(c.id) +
        '"><span>' +
        esc(c.name) +
        '</span><small class="muted">' +
        esc(c.phone || c.document || "") +
        "</small></button>"
    )
    .join("");
}

function sbDrawContractSheet() {
  const d = CF_DRAFT;
  if (!d) return;
  const mods = SB_MODALITIES.map(
    m =>
      '<button type="button" class="stab" data-act="cf-mod" data-v="' +
      m.id +
      '" aria-selected="' +
      (d.modality === m.id) +
      '">' +
      esc(m.label) +
      "</button>"
  ).join("");
  showSheet(
    "#sheet",
    "sheet",
    "sheet-bg",
    "close",
    "Novo Contrato · CapitalFlow",
    '<div class="field"><label for="cf-name">Devedor (buscar ou cadastrar)</label><input id="cf-name" type="text" autocomplete="off" placeholder="Digite o nome ou selecione um cliente" value="' +
      esc(d.name) +
      '"><div id="cf-sugs" class="cfsugs"></div></div>' +
      '<div class="cfrow2"><div class="field"><label for="cf-phone">WhatsApp</label><input id="cf-phone" type="tel" placeholder="(00) 00000-0000" value="' +
      esc(d.phone) +
      '"></div><div class="field"><label for="cf-doc">CPF / CNPJ</label><input id="cf-doc" type="text" placeholder="Opcional" value="' +
      esc(d.doc) +
      '"></div></div>' +
      '<div class="lbl">Modalidade</div><div class="sidetabs" id="cf-mods">' +
      mods +
      "</div>" +
      '<div class="cfrow3"><div class="field"><label for="cf-prin">Principal (R$)</label><input id="cf-prin" type="number" step="0.01" min="0" placeholder="500" value="' +
      esc(d.principal) +
      '"></div><div class="field"><label for="cf-rate">Juros (%)</label><input id="cf-rate" type="number" step="0.1" min="0" value="' +
      esc(d.rate) +
      '"></div><div class="field"><label for="cf-cnt">Parcelas</label><input id="cf-cnt" type="number" step="1" min="1" max="120" value="' +
      esc(d.count) +
      '"></div></div>' +
      '<div class="field"><label for="cf-origin">Origem dos recursos</label><select id="cf-origin">' +
      sbOriginOptionsHtml() +
      "</select></div>" +
      '<div class="cfrow2"><div class="field"><label for="cf-start">Data do empréstimo</label><input id="cf-start" type="date" value="' +
      esc(d.startDate) +
      '"></div><div class="field"><label for="cf-due">Vencimento (1º)</label><input id="cf-due" type="date" value="' +
      esc(d.firstDue) +
      '"></div></div>' +
      '<div class="cfrow2"><div class="field"><label for="cf-fine">Multa (%)</label><input id="cf-fine" type="number" step="0.1" min="0" value="' +
      esc(d.fine) +
      '"></div><div class="field"><label for="cf-daily">Mora diária (%)</label><input id="cf-daily" type="number" step="0.1" min="0" value="' +
      esc(d.dailyInt) +
      '"></div></div>' +
      '<div id="cf-prev" class="cardsub-sum"></div>' +
      '<div class="gap"></div>' +
      '<button class="btn" id="cf-submit" data-act="cf-contract-submit">' +
      (sbBusy ? "Emitindo..." : "Emitir Contrato") +
      "</button>"
  );
  sbUpdateContractPreview();
}

function sbUpdateContractPreview() {
  if (!CF_DRAFT) return;
  const p = Number(($("#cf-prin") && $("#cf-prin").value) || 0);
  const r = Number(($("#cf-rate") && $("#cf-rate").value) || 0);
  const n = Number(($("#cf-cnt") && $("#cf-cnt").value) || 1);
  const due = ($("#cf-due") && $("#cf-due").value) || CF_DRAFT.firstDue;
  const sch = sbCalcSchedule(p, r, CF_DRAFT.modality, n, due);
  const el = $("#cf-prev");
  if (!el) return;
  if (p > 0) {
    el.innerHTML =
      "<span>" +
      sch.installments.length +
      "x de " +
      esc(money(sch.installmentAmount, "BRL")) +
      "</span><b>Total: " +
      esc(money(sch.totalToReceive, "BRL")) +
      "</b>";
  } else {
    el.innerHTML = "<span>Informe o principal para calcular</span><b>R$ 0,00</b>";
  }
}

function sbOnContractInput(id, val) {
  if (!CF_DRAFT) return;
  if (id === "cf-name") {
    CF_DRAFT.name = val;
    CF_DRAFT.clientId = "";
    const box = $("#cf-sugs");
    if (box) box.innerHTML = sbClientSugHtml(val);
  } else if (id === "cf-phone") CF_DRAFT.phone = val;
  else if (id === "cf-doc") CF_DRAFT.doc = val;
  else if (id === "cf-prin") CF_DRAFT.principal = val;
  else if (id === "cf-rate") CF_DRAFT.rate = val;
  else if (id === "cf-cnt") CF_DRAFT.count = val;
  else if (id === "cf-origin") CF_DRAFT.originVal = val;
  else if (id === "cf-start") {
    CF_DRAFT.startDate = val;
    CF_DRAFT.firstDue = sbSuggestDue(val, CF_DRAFT.modality);
    const dueEl = $("#cf-due");
    if (dueEl) dueEl.value = CF_DRAFT.firstDue;
  } else if (id === "cf-due") CF_DRAFT.firstDue = val;
  else if (id === "cf-fine") CF_DRAFT.fine = val;
  else if (id === "cf-daily") CF_DRAFT.dailyInt = val;
  sbUpdateContractPreview();
}

function sbPickContractMod(modId) {
  if (!CF_DRAFT) return;
  const m = SB_MODALITIES.find(x => x.id === modId);
  if (!m) return;
  CF_DRAFT.modality = m.id;
  CF_DRAFT.count = String(m.defaultCount);
  CF_DRAFT.firstDue = sbSuggestDue(CF_DRAFT.startDate, m.id);
  const cntEl = $("#cf-cnt");
  if (cntEl) cntEl.value = CF_DRAFT.count;
  const dueEl = $("#cf-due");
  if (dueEl) dueEl.value = CF_DRAFT.firstDue;
  const mods = $("#cf-mods");
  if (mods)
    mods.querySelectorAll("[data-act='cf-mod']").forEach(btn => {
      btn.setAttribute("aria-selected", String(btn.getAttribute("data-v") === m.id));
    });
  sbUpdateContractPreview();
}

function sbPickContractClient(clientId) {
  if (!CF_DRAFT) return;
  const c = sbLoadClients().find(x => x.id === clientId);
  if (!c) return;
  CF_DRAFT.clientId = c.id;
  CF_DRAFT.name = c.name || "";
  CF_DRAFT.phone = c.phone || "";
  CF_DRAFT.doc = c.document || c.cpf || c.cnpj || "";
  if ($("#cf-name")) $("#cf-name").value = CF_DRAFT.name;
  if ($("#cf-phone")) $("#cf-phone").value = CF_DRAFT.phone;
  if ($("#cf-doc")) $("#cf-doc").value = CF_DRAFT.doc;
  if ($("#cf-sugs")) $("#cf-sugs").innerHTML = "";
}

async function sbSubmitContract() {
  if (sbBusy || !CF_DRAFT) return;
  const d = CF_DRAFT;
  const name = String(($("#cf-name") && $("#cf-name").value) || d.name || "").trim();
  const principal = rnd(Number(($("#cf-prin") && $("#cf-prin").value) || d.principal || 0));
  const rate = Number(($("#cf-rate") && $("#cf-rate").value) || d.rate || 0);
  const count = Math.max(1, Math.floor(Number(($("#cf-cnt") && $("#cf-cnt").value) || d.count || 1)));
  const startDate = ($("#cf-start") && $("#cf-start").value) || d.startDate || today();
  const firstDue = ($("#cf-due") && $("#cf-due").value) || d.firstDue || sbSuggestDue(startDate, d.modality);
  const fine = Number(($("#cf-fine") && $("#cf-fine").value) || d.fine || 0);
  const dailyInt = Number(($("#cf-daily") && $("#cf-daily").value) || d.dailyInt || 0);
  const originRaw = ($("#cf-origin") && $("#cf-origin").value) || d.originVal || "DEFAULT:";
  if (!name) {
    snack(T("capitalflow.contractDebtor"));
    return;
  }
  if (!(principal > 0)) {
    snack(T("capitalflow.contractAmount"));
    return;
  }
  sbBusy = true;
  const btn = $("#cf-submit");
  if (btn) {
    btn.disabled = true;
    btn.textContent = "Emitindo...";
  }
  try {
    const sess = await sbEnsureSession();
    const token = sess.access_token;
    const pid = await sbProfileId(token, sess);
    const clientId = await sbEnsureClient(pid, token, {
      clientId: d.clientId,
      name,
      phone: ($("#cf-phone") && $("#cf-phone").value) || d.phone,
      doc: ($("#cf-doc") && $("#cf-doc").value) || d.doc,
    });
    const sch = sbCalcSchedule(principal, rate, d.modality, count, firstDue);
    const [oKindRaw, oIdRaw] = originRaw.split(":");
    const oKind = oKindRaw || "DEFAULT";
    const oId = oKind === "DEFAULT" ? null : oIdRaw || null;
    const loanId = sbUuid();
    await sbRpc(
      "create_contract_atomic_v2",
      {
        p_contract: {
          id: loanId,
          owner_id: pid,
          operador_responsavel_id: null,
          client_id: clientId,
          status: "ATIVO",
          debtor_name: name,
          debtor_phone: (($("#cf-phone") && $("#cf-phone").value) || d.phone || "").replace(/\D/g, "") || null,
          debtor_document: (($("#cf-doc") && $("#cf-doc").value) || d.doc || "").replace(/\D/g, "") || null,
          principal,
          original_principal: principal,
          interest_rate: rate,
          fine_percent: fine,
          daily_interest_percent: dailyInt,
          billing_cycle: d.modality,
          amortization_type: "JUROS",
          start_date: startDate,
          total_to_receive: sch.totalToReceive,
          notes: "Emitido via SimpleCapital",
          is_archived: false,
          skip_weekends: false,
          interest_free_installment: false,
          portal_token: sbUuid(),
          portal_shortcode: String(Math.floor(100000 + Math.random() * 900000)),
          created_at: new Date().toISOString(),
        },
        p_installments: sch.installments,
        p_profile_id: pid,
        p_request_id: d.requestId,
        p_origin_kind: oKind,
        p_origin_id: oId,
        p_card_total: oKind === "CARD" ? principal : null,
        p_card_installments: 1,
      },
      token
    );
    CF_DRAFT = null;
    closeSheet();
    sbBusy = false;
    await sbPullWallet({ silent: true });
    snack(T("capitalflow.contractCreated", { name, amount: money(sch.totalToReceive, "BRL") }));
  } catch (e) {
    sbBusy = false;
    if (btn) {
      btn.disabled = false;
      btn.textContent = "Emitir Contrato";
    }
    snack(String((e && e.message) || e || T("capitalflow.contractError")));
  }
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

/* ---- Prazo extra (contratos.prazo_extra_* + RPCs set/cancel_contract_extra_term_v1) ----
   Fonte única é o Supabase do CapitalFlow; aqui só cache do sync (l.extraTerm) e escrita pela RPC.
   Pré-migration: as colunas ainda não existem em produção até a coordenação aplicar a migration
   aditiva (após revisão/testes); o probe abaixo falha por coluna inexistente e o sync segue com o
   select atual, sem prazo extra. Depois da migration, o mesmo código passa a trazer os campos. */
const SB_EXTRA_TERM_COLS =
  "prazo_extra_ate,prazo_extra_congelar,prazo_extra_valor_congelado,prazo_extra_nota," +
  "prazo_extra_criado_em,prazo_extra_criado_por,prazo_extra_atualizado_em";
function sbIsMissingExtraTermColumn(e) {
  const msg = String((e && e.message) || "") + " " + String((e && e.details) || "");
  return (
    (e && (e.code === "42703" || e.code === "PGRST204")) ||
    (/prazo_extra_/.test(msg) && /(does not exist|not find|não existe|schema cache)/i.test(msg))
  );
}
function sbIsMissingExtraTermRpc(e) {
  const msg = String((e && e.message) || "") + " " + String((e && e.details) || "");
  return (
    (e && e.code === "PGRST202") ||
    (/(set|cancel)_contract_extra_term_v1/.test(msg) &&
      /(could not find|does not exist|not find|schema cache)/i.test(msg))
  );
}
const SB_EXTRA_TERM_PENDING =
  "Prazo extra ainda não está disponível no CapitalFlow: a migration/RPC será aplicada pela coordenação após a revisão. Nada foi salvo.";
function sbExtraTermFromContract(ct) {
  if (!ct || !ct.prazo_extra_ate) return null;
  const until = String(ct.prazo_extra_ate).slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(until)) return null;
  const frozen = ct.prazo_extra_valor_congelado;
  return {
    until,
    freeze: ct.prazo_extra_congelar === true || ct.prazo_extra_congelar === "true",
    frozenAmount: frozen === null || frozen === undefined || frozen === "" ? null : rnd(Number(frozen)),
    note: String(ct.prazo_extra_nota || ""),
    createdAt: String(ct.prazo_extra_criado_em || ""),
    createdBy: String(ct.prazo_extra_criado_por || ""),
    updatedAt: String(ct.prazo_extra_atualizado_em || ""),
  };
}
function sbMergeExtraTerm(contratos, extraRows) {
  const byId = new Map((extraRows || []).map(r => [r.id, r]));
  return (contratos || []).map(ct => {
    const ex = byId.get(ct.id);
    return ex ? { ...ct, ...ex } : ct;
  });
}
async function sbFetchContratos(token) {
  const contratos = await sbRestAll("contratos", "select=*", token);
  try {
    const extraRows = await sbRestAll("contratos", "select=id," + SB_EXTRA_TERM_COLS, token);
    return sbMergeExtraTerm(contratos, extraRows);
  } catch (e) {
    if (sbIsMissingExtraTermColumn(e)) return contratos; // pré-migration: sync atual intacto
    throw e;
  }
}

async function sbPullWallet(opts) {
  const silent = !!(opts && opts.silent);
  if (sbBusy) return;
  sbBusy = true;
  if (!silent) render();
  try {
    const sess = await sbEnsureSession();
    const token = sess.access_token;

    // Abort the entire snapshot on any failed collection instead of replacing valid data with empty arrays.
    const safeRest = (table, query) => sbRest(table, query, token);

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
      ipCfgRows,
    ] = await Promise.all([
      safeRest(
        "personal_wallet_reset_archives",
        "select=archived_at,hidden_ids,restored_at&restored_at=is.null&limit=1"
      ),
      sbRestAll("personal_wallet_accounts", "select=*", token),
      sbRestAll("personal_wallet_cards", "select=*", token),
      sbRestAll("personal_wallet_account_operations", "select=*&voided_at=is.null", token),
      sbRestAll("personal_wallet_expenses", "select=*&status=neq.CANCELED", token),
      sbRestAll("personal_wallet_expense_installments", "select=*&status=eq.PENDING", token),
      sbRestAll("clientes", "select=*", token),
      sbFetchContratos(token),
      sbRestAll("parcelas", "select=*", token),
      sbRestAll("personal_wallet_payables", "select=*", token),
      safeRest("perfis_config_infinitepay", "select=infinitepay_handle&limit=1"),
    ]);

    if (sbLoadSession()?.user?.id !== sess.user.id) throw new Error("A sessão mudou durante a sincronização.");
    rawAccounts.sort((a, b) => String(a.created_at || "").localeCompare(String(b.created_at || "")));
    rawCards.sort((a, b) => String(a.created_at || "").localeCompare(String(b.created_at || "")));
    clients.sort((a, b) => String(a.name || "").localeCompare(String(b.name || "")));
    if (Array.isArray(ipCfgRows) && ipCfgRows[0] && ipCfgRows[0].infinitepay_handle) {
      sbSaveIpHandle(ipCfgRows[0].infinitepay_handle);
    }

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
    sbSaveParcelas(parcelas || []);

    const accColors = ["#082F6B", "#0E7490", "#059669", "#2563EB", "#7C3AED", "#D97706"];
    const cardColors = ["#0F172A", "#4F46E5", "#BE123C", "#0D9488"];

    const importedAccIds = new Set();
    const targetBalances = new Map();

    /* Remove stale cf- accounts/cards/txns/loans before upserting current CapitalFlow snapshot */
    S.accounts = S.accounts.filter(a => !String(a.id).startsWith("cf-"));

    /* Compute current open bill AND future installments per card (matches CapitalFlow getCardCreditPosition) */
    const curMonthCut = today().slice(0, 7) + "-31";
    const expenseById = new Map();
    expenses.forEach(ex => {
      if (ex.id) expenseById.set(ex.id, ex);
    });
    const cardDueNowMap = new Map();
    const cardFutureMap = new Map();
    installments.forEach(inst => {
      const ex = expenseById.get(inst.expense_id);
      if (!ex || !ex.card_id) return;
      const rem = Math.max(0, Number(inst.amount || 0) - Number(inst.paid_amount || 0));
      if (!rem) return;
      const delta = ex.is_invoice_credit ? -rem : rem;
      const dueM = String(inst.due_month || "");
      if (dueM && dueM > curMonthCut) {
        cardFutureMap.set(ex.card_id, rnd((cardFutureMap.get(ex.card_id) || 0) + delta));
      } else {
        cardDueNowMap.set(ex.card_id, rnd((cardDueNowMap.get(ex.card_id) || 0) + delta));
      }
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

    const cardMeta = {};
    cards.forEach((c, i) => {
      const id = "cf-card-" + c.id;
      importedAccIds.add(id);
      const owed = rnd(Math.max(0, cardDueNowMap.has(c.id) ? cardDueNowMap.get(c.id) : Number(c.current_bill || 0)));
      const initFuture = Math.max(
        Number(c.initial_future_installments_balance || 0),
        Number(c.opening_unallocated_amount || 0)
      );
      const future = rnd(Math.max(0, (cardFutureMap.get(c.id) || 0) + initFuture));
      const limit = rnd(Math.max(0, Number(c.credit_limit || 0)));
      const committed = rnd(Math.max(0, owed + future));
      const available = rnd(Math.max(0, limit - committed));
      cardMeta[id] = { limit, current: owed, future, committed, available };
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
    sbSaveCardMeta(cardMeta);

    /* Remove stale cf- transactions and loans before re-upserting clean state */
    const remoteRequests = new Set([...ops, ...expenses].map(row => row.request_id).filter(Boolean));
    const reconciled = new Set(
      sbLoadOutbox()
        .filter(item => remoteRequests.has(item.requestId))
        .map(item => item.id)
    );
    S.txns = S.txns.filter(t => !String(t.id).startsWith("cf-") && !reconciled.has(t.id));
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
        if (["CANCELADO", "CANCELED", "QUITADO", "QUITADA", "PAGO", "PAID", "RENEGOCIADO"].includes(st)) return;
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

        const extraTerm = sbExtraTermFromContract(ct);
        if (extraTerm && extraTerm.freeze) {
          /* restante da condição (acompanha parciais), não o valor da concessão */
          const offers = plist.filter(
            x =>
              String(x.payment_offer_status || "").toUpperCase() === "ACTIVE" &&
              String(x.payment_offer_valid_until || "").slice(0, 10) >= todayManaus() &&
              Number(x.payment_offer_amount || 0) > 0
          );
          extraTerm.remaining = offers.length
            ? rnd(offers.reduce((sum, x) => sum + Number(x.payment_offer_amount || 0), 0))
            : null;
        }
        sbUpsertById(S.loans, {
          id: loanId,
          ts,
          kind: "lend",
          person,
          account: defaultLoanAcc,
          date,
          note,
          status: "open",
          ...(extraTerm ? { extraTerm } : {}),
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
    snack(String((e && e.message) || e || T("capitalflow.syncError")));
  } finally {
    sbBusy = false;
    render();
  }
}

function sbAutoSync() {
  const sync = () => {
    if (document.visibilityState === "hidden") return;
    const sess = sbLoadSession();
    if (sess && sess.access_token) {
      sbFlushOfflineQueue({ silent: true })
        .then(() => sbPullWallet({ silent: true }))
        .catch(e => console.warn("[SimpleCapital][Supabase] automatic sync", e && e.message ? e.message : e));
    }
  };

  if (sbSyncTimer) clearInterval(sbSyncTimer);
  if (!sbAutoSyncBound) {
    document.addEventListener("visibilitychange", sync);
    window.addEventListener("focus", sync);
    sbAutoSyncBound = true;
  }
  sync();
  sbSyncTimer = setInterval(sync, 5 * 60 * 1000);
}

let DONATE_AMT = 10;
let DONATE_CUSTOM = false;

function sbOpenDonateSheet() {
  DONATE_AMT = 10;
  DONATE_CUSTOM = false;
  const handle = sbLoadIpHandle();
  const presets = [5, 10, 20];
  showSheet(
    "#sheet",
    "sheet",
    "sheet-bg",
    "close",
    "Apoiar o SimpleCapital",
    '<p class="muted small" style="margin:0 0 12px">Escolha um valor para apoiar o desenvolvimento do SimpleCapital com checkout seguro pela InfinitePay.</p>' +
      '<div class="sidetabs" id="dn-opts">' +
      presets
        .map(
          v =>
            '<button type="button" class="stab" data-act="dn-pick" data-v="' +
            v +
            '" aria-selected="' +
            (!DONATE_CUSTOM && DONATE_AMT === v) +
            '">R$ ' +
            v +
            "</button>"
        )
        .join("") +
      '<button type="button" class="stab" data-act="dn-pick" data-v="custom" aria-selected="false">Personalizado</button></div>' +
      '<div class="field" id="dn-custom-wrap" hidden><label for="dn-val">Outro valor (R$)</label><input id="dn-val" type="number" step="0.01" min="1" placeholder="25,00"></div>' +
      '<div class="field"><label for="dn-handle">InfiniteTag (InfinitePay)</label><input id="dn-handle" type="text" placeholder="suatag" value="' +
      esc(handle) +
      '"></div>' +
      '<div id="dn-sum" class="cardsub-sum"><span>Doação via InfinitePay</span><b>' +
      esc(money(DONATE_AMT, "BRL")) +
      "</b></div>" +
      '<div class="gap"></div>' +
      '<button class="btn" id="dn-go" data-act="dn-submit">Pagar com InfinitePay</button>'
  );
}

function sbPickDonate(v) {
  const wrap = $("#dn-custom-wrap");
  if (v === "custom") {
    DONATE_CUSTOM = true;
    if (wrap) wrap.hidden = false;
    const inp = $("#dn-val");
    if (inp) inp.focus();
  } else {
    DONATE_CUSTOM = false;
    DONATE_AMT = Number(v) || 10;
    if (wrap) wrap.hidden = true;
  }
  const opts = $("#dn-opts");
  if (opts)
    opts.querySelectorAll("[data-act='dn-pick']").forEach(btn => {
      btn.setAttribute("aria-selected", String(btn.getAttribute("data-v") === String(v)));
    });
  sbUpdateDonateSum();
}

function sbUpdateDonateSum() {
  const amt = DONATE_CUSTOM ? rnd(Number(($("#dn-val") && $("#dn-val").value) || 0)) : DONATE_AMT;
  const el = $("#dn-sum");
  if (el) el.innerHTML = "<span>Doação via InfinitePay</span><b>" + esc(money(amt > 0 ? amt : 0, "BRL")) + "</b>";
}

async function sbSubmitDonate() {
  const amt = DONATE_CUSTOM ? rnd(Number(($("#dn-val") && $("#dn-val").value) || 0)) : DONATE_AMT;
  const handle = String(($("#dn-handle") && $("#dn-handle").value) || sbLoadIpHandle() || "")
    .trim()
    .replace(/^[@$]+/, "");
  if (!(amt >= 1)) {
    snack(T("capitalflow.donationMin"));
    return;
  }
  if (!handle) {
    snack(T("capitalflow.donationHandle"));
    return;
  }
  sbSaveIpHandle(handle);
  const btn = $("#dn-go");
  if (btn) {
    btn.disabled = true;
    btn.textContent = "Gerando link InfinitePay...";
  }
  const cents = Math.round(amt * 100);
  const orderNsu = "sc-doacao-" + Date.now();
  const redirectUrl = typeof location !== "undefined" ? location.href : "";
  const webhookUrl = SB_URL + "/functions/v1/infinitepay-webhook";
  const items = [{ quantity: 1, price: cents, description: "Apoio SimpleCapital" }];
  let checkoutUrl = "";
  try {
    const res = await fetch("https://api.checkout.infinitepay.io/links", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ handle, order_nsu: orderNsu, redirect_url: redirectUrl, webhook_url: webhookUrl, items }),
    });
    const data = await res.json().catch(() => null);
    if (res.ok && data && data.url) checkoutUrl = String(data.url);
  } catch (e) {
    /* fallback to direct InfinitePay checkout URL if CORS blocks API */
  }
  if (!checkoutUrl) {
    const q = new URLSearchParams({
      items: JSON.stringify(items.map(i => ({ name: i.description, price: i.price, quantity: i.quantity }))),
      order_nsu: orderNsu,
      redirect_url: redirectUrl,
    });
    checkoutUrl = "https://checkout.infinitepay.io/" + encodeURIComponent(handle) + "?" + q.toString();
  }
  if (btn) {
    btn.disabled = false;
    btn.textContent = "Pagar com InfinitePay";
  }
  closeSheet();
  window.open(checkoutUrl, "_blank", "noopener");
  snack(T("capitalflow.checkoutOpened", { amount: money(amt, "BRL") }));
}

let CF_RECV = null;

/* Condição de recebimento ativa da parcela (espelho de payments.service.ts do CapitalFlow):
   ACTIVE, valor > 0, validade >= hoje em America/Manaus e >= data do pagamento. O congelamento do
   prazo extra é uma condição SETTLEMENT por parcela; late_fee_accrued pode seguir crescendo no banco,
   quem manda no recebimento é payment_offer_amount (restante da condição, cai nas parciais). */
function sbOfferOf(p, payDate) {
  if (!p || String(p.oSt || "").toUpperCase() !== "ACTIVE") return null;
  const amt = p.oAmt == null ? 0 : rnd(Number(p.oAmt));
  const until = String(p.oUntil || "").slice(0, 10);
  if (!(amt > 0.05) || !/^\d{4}-\d{2}-\d{2}$/.test(until)) return null;
  if (until < todayManaus()) return null; // expirada: fluxo normal, encargos voltaram
  return { amt, until, type: String(p.oType || "SETTLEMENT").toUpperCase(), payDateOk: !payDate || until >= payDate };
}
const sbParcelaDue = p => {
  const offer = sbOfferOf(p);
  return offer ? offer.amt : rnd(p.pRem + p.iRem + p.late) || p.amt;
};
/* Caixa Livre do dono, como resolveCaixaLivreIdFromDB do CapitalFlow (fontes pelo nome) */
async function sbCaixaLivreId(ownerId, token) {
  if (!ownerId) return null;
  try {
    const rows = await sbRest(
      "fontes",
      "select=id,name,type,archived_at&profile_id=eq." +
        encodeURIComponent(ownerId) +
        "&name=ilike.*caixa%20livre*&archived_at=is.null&order=id.asc",
      token
    );
    const norm = v =>
      String(v || "")
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .toLowerCase()
        .trim();
    const hit = (Array.isArray(rows) ? rows : []).find(r => norm(r.name) === "caixa livre");
    return hit && hit.id ? hit.id : null;
  } catch (e) {
    return null;
  }
}

function sbReceiveInstallmentChips(list, selected) {
  if (!list.length)
    return '<div class="chips cf-recv-chips"><span class="muted">Nenhuma parcela pendente encontrada</span></div>';
  return (
    '<div class="chips cf-recv-chips" role="group" aria-label="Parcela">' +
    list
      .map(p => {
        const offer = sbOfferOf(p);
        const rem = sbParcelaDue(p);
        return (
          '<button class="chip cf-recv-installment" data-act="cf-recv-inst" data-v="' +
          esc(p.id) +
          '" aria-pressed="' +
          (p.id === selected) +
          '"><span class="chn">Parcela ' +
          p.n +
          " · Venc. " +
          esc(dayLabel(p.due)) +
          " · " +
          esc(money(rem, "BRL")) +
          (offer ? " · congelado" : "") +
          "</span></button>"
        );
      })
      .join("") +
    "</div>"
  );
}

function sbReceiveDestinationChips(list, selected) {
  const choices = list.filter(a => a.type !== "card" && String(a.id).startsWith("cf-acc-"));
  return (
    '<div class="chips cf-recv-chips" role="group" aria-label="Conta de destino">' +
    '<button class="chip" data-act="cf-recv-dest" data-v="" aria-pressed="' +
    !selected +
    '"><span class="chn">Padrão do CapitalFlow</span></button>' +
    choices
      .map(
        a =>
          '<button class="chip lead acchip" data-act="cf-recv-dest" data-v="' +
          esc(a.id.slice("cf-acc-".length)) +
          '" aria-pressed="' +
          (a.id.slice("cf-acc-".length) === selected) +
          '"' +
          accVar(a) +
          ">" +
          chipEmb(accEmb(a)) +
          '<span class="chn" dir="auto">' +
          esc(a.name) +
          "</span></button>"
      )
      .join("") +
    "</div>"
  );
}

function sbOpenReceiveSheet(loanId) {
  const l = loan(loanId);
  if (!l) return;
  if (!String(loanId).startsWith("cf-loan-") || !sbIsConnected()) {
    loanOpen(loanId);
    return;
  }
  const cfLoanId = String(loanId).slice("cf-loan-".length);
  const plist = sbLoadParcelas(cfLoanId);
  const info = loanInfo(l);
  const first = plist[0] || null;
  const defAmt = first ? sbParcelaDue(first) : info.left;
  CF_RECV = {
    requestId: sbUuid(),
    loanId,
    cfLoanId,
    person: loanWho(l),
    plist,
    instId: first ? first.id : "",
    amount: defAmt > 0 ? String(defAmt) : "",
    date: todayManaus(),
    destAcc: "",
    frozen: !!(info.extraActive && info.extraTerm && info.extraTerm.freeze),
  };
  showSheet(
    "#sheet",
    "sheet",
    "sheet-bg",
    "close",
    "Receber · " + CF_RECV.person,
    '<div class="lbl cf-recv-label">Parcela</div>' +
      sbReceiveInstallmentChips(plist, CF_RECV.instId) +
      (plist.some(x => sbOfferOf(x))
        ? '<p class="muted small" id="rc-offer-hint" style="margin:8px 0 0">Valor congelado (condição vigente): o recebimento é limitado ao restante da condição e registrado por ela; acima disso não é aceito enquanto vigente.</p>'
        : "") +
      '<div class="cfrow2"><div class="field"><label for="rc-amt">Valor recebido (R$)</label><input id="rc-amt" type="number" step="0.01" min="0.01" value="' +
      esc(CF_RECV.amount) +
      '"></div><div class="field"><label for="rc-date">Data</label><input id="rc-date" type="date" value="' +
      esc(CF_RECV.date) +
      '"></div></div>' +
      '<div class="lbl cf-recv-label">Conta de destino <span>(opcional)</span></div>' +
      sbReceiveDestinationChips(activeAccounts(), CF_RECV.destAcc) +
      '<div class="gap"></div>' +
      '<button class="btn" id="rc-go" data-act="cf-recv-submit"' +
      (plist.length ? "" : " disabled") +
      ">Confirmar recebimento</button>"
  );
}

function sbOnRecvChange(id, val) {
  if (!CF_RECV) return;
  if (id === "rc-inst") {
    CF_RECV.instId = val;
    const p = CF_RECV.plist.find(x => x.id === val);
    if (p) {
      CF_RECV.amount = String(sbParcelaDue(p));
      if ($("#rc-amt")) $("#rc-amt").value = CF_RECV.amount;
    }
  } else if (id === "rc-amt") CF_RECV.amount = val;
  else if (id === "rc-date") CF_RECV.date = val;
  else if (id === "rc-dest") CF_RECV.destAcc = val;
}

function sbPickReceiveInstallment(id) {
  sbOnRecvChange("rc-inst", id);
  document
    .querySelectorAll('[data-act="cf-recv-inst"]')
    .forEach(b => b.setAttribute("aria-pressed", String(b.getAttribute("data-v") === id)));
}

function sbPickReceiveDestination(id) {
  if (!CF_RECV) return;
  CF_RECV.destAcc = id || "";
  document
    .querySelectorAll('[data-act="cf-recv-dest"]')
    .forEach(b => b.setAttribute("aria-pressed", String(b.getAttribute("data-v") === (id || ""))));
}

async function sbSubmitReceive() {
  if (sbBusy || !CF_RECV) return;
  const r = CF_RECV;
  const instId = r.instId;
  const paid = rnd(Number(($("#rc-amt") && $("#rc-amt").value) || r.amount || 0));
  const payDate = ($("#rc-date") && $("#rc-date").value) || r.date || todayManaus();
  const destAcc = r.destAcc || "";
  if (!instId) {
    snack(T("capitalflow.installmentPick"));
    return;
  }
  if (!(paid > 0)) {
    snack(T("capitalflow.positiveAmount"));
    return;
  }
  const p = r.plist.find(x => x.id === instId);
  if (!p) {
    snack("Parcela indisponível. Sincronize e confira.");
    return;
  }
  /* Condição vigente (inclui o congelamento do prazo extra) manda no recebimento, espelhando o
     CapitalFlow: sugere/limita ao restante da condição e roteia integral/parcial para a RPC da
     condição — nunca process_payment_atomic_v2 com alocação do cliente, que furaria o congelado
     (late_fee_accrued segue crescendo no banco durante o congelamento). */
  const offer = sbOfferOf(p, payDate);
  if (offer && !offer.payDateOk) {
    snack(
      "A condição congelada vale até " +
        offer.until.slice(8, 10) +
        "/" +
        offer.until.slice(5, 7) +
        "; a data do recebimento não pode passar da validade."
    );
    return;
  }
  if (offer && paid > offer.amt + 0.005) {
    snack(
      "Valor acima do congelado: restam " +
        money(offer.amt, "BRL") +
        " nesta parcela até " +
        offer.until.slice(8, 10) +
        "/" +
        offer.until.slice(5, 7) +
        ". Informe até esse valor ou altere/cancele o prazo extra."
    );
    return;
  }
  if (!offer && r.frozen) {
    /* congelamento vigente sem condição ativa nesta parcela no cache: não furar pelo fluxo normal */
    snack(
      "Contrato com valor congelado vigente, mas sem condição ativa nesta parcela. Sincronize e confira; se persistir, receba pelo CapitalFlow."
    );
    return;
  }
  if (!offer && paid > rnd(p.pRem + p.iRem + p.late)) {
    snack("Valor superior ao saldo da parcela ou parcela indisponível. Sincronize e confira.");
    return;
  }
  /* limiar do CapitalFlow: até 5 centavos abaixo do restante é integral — a RPC parcial rejeita
     valor >= restante − 0,05, então rotear 1–5 centavos para ela só produziria erro */
  const isPartialOffer = !!offer && rnd(offer.amt - paid) > 0.05;
  if (isPartialOffer && offer.type !== "SETTLEMENT") {
    snack("Renovação por juros exige o valor completo da condição.");
    return;
  }
  let rem = paid;
  const latePaid = rnd(Math.min(rem, p.late || 0));
  rem = rnd(rem - latePaid);
  const intPaid = rnd(Math.min(rem, p.iRem || 0));
  rem = rnd(rem - intPaid);
  const prinPaid = rnd(rem);

  sbBusy = true;
  const btn = $("#rc-go");
  if (btn) {
    btn.disabled = true;
    btn.textContent = "Recebendo...";
  }
  try {
    const sess = await sbEnsureSession();
    const token = sess.access_token;
    const pid = await sbProfileId(token, sess);
    const opId = (sess.user && sess.user.id) || pid;
    if (destAcc) {
      await sbRpc(
        "personal_wallet_set_receipt_destination",
        {
          p_idempotency_key: r.requestId,
          p_loan_id: r.cfLoanId,
          p_account_id: destAcc,
          p_destination_source_id: null,
        },
        token
      );
    }
    if (offer) {
      /* dono/fonte do contrato (a RPC exige p_profile_id do dono e p_source_id da fonte do contrato;
         p_source_id nulo cai para a fonte do contrato no servidor) + Caixa Livre do dono */
      let ownerId = pid;
      let sourceId = null;
      try {
        const rows = await sbRest(
          "contratos",
          "select=profile_id,owner_id,source_id&id=eq." + encodeURIComponent(r.cfLoanId) + "&limit=1",
          token
        );
        const ct = Array.isArray(rows) && rows[0] ? rows[0] : null;
        if (ct) {
          ownerId = ct.profile_id || ct.owner_id || pid;
          sourceId = ct.source_id || null;
        }
      } catch (e) {
        /* sem leitura do contrato, a RPC valida perfil/fonte e recusa se divergir */
      }
      const caixaLivreId = await sbCaixaLivreId(ownerId, token);
      const offerRpc = isPartialOffer
        ? "process_installment_payment_offer_partial"
        : offer.type === "INTEREST_RENEWAL"
          ? "process_interest_renewal_payment_offer"
          : "process_installment_payment_offer";
      await sbRpc(
        offerRpc,
        {
          p_idempotency_key: r.requestId,
          p_loan_id: r.cfLoanId,
          p_installment_id: instId,
          p_profile_id: ownerId,
          /* operador é o profile id (pid), como no CapitalFlow: o histórico da condição tem FK
             para perfis; o auth uid (opId) quebra quando perfis.id ≠ auth.uid */
          p_operator_id: pid,
          p_amount_paid: paid,
          p_payment_date: payDate,
          p_source_id: sourceId,
          p_caixa_livre_id: caixaLivreId,
        },
        token
      );
    } else {
      await sbRpc(
        "process_payment_atomic_v2",
        {
          p_idempotency_key: r.requestId,
          p_installment_id: instId,
          p_interest_amount: intPaid,
          p_late_fee_amount: latePaid,
          p_loan_id: r.cfLoanId,
          p_operator_id: opId,
          p_payment_date: payDate,
          p_principal_amount: prinPaid,
          p_profile_id: pid,
        },
        token
      );
    }
    CF_RECV = null;
    closeSheet();
    sbBusy = false;
    await sbPullWallet({ silent: true }); // condição USED/restante e prazo limpo refletem do banco
    snack(T("capitalflow.receiptCreated", { amount: money(paid, "BRL") }));
  } catch (e) {
    sbBusy = false;
    if (btn) {
      btn.disabled = false;
      btn.textContent = "Confirmar recebimento";
    }
    snack(String((e && e.message) || e || T("capitalflow.receiptError")));
  }
}

/* ---- Prazo extra: dar / alterar / cancelar (só empréstimo CF, escrita só pela RPC atômica) ---- */
let CF_EXTRA = null;

function sbExtraHintHtml() {
  if (!CF_EXTRA) return "";
  return CF_EXTRA.freeze
    ? "Congelar tudo: o banco guarda o total devido de hoje; quitar até a data honra esse valor congelado. Se expirar sem quitar, juros, multa e mora voltam a contar normalmente."
    : "Sem congelar (padrão): juros, multa e mora continuam correndo; o prazo extra só para de alertar/cobrar até a data.";
}
function sbDrawExtraTermSheet() {
  const d = CF_EXTRA;
  if (!d) return;
  showSheet(
    "#sheet",
    "sheet",
    "sheet-bg",
    "close",
    "Prazo extra · " + d.person,
    '<div class="field"><label for="px-until">Prazo extra até</label><input id="px-until" type="date" min="' +
      todayManaus() +
      '" value="' +
      esc(d.until) +
      '"></div>' +
      '<div class="field" style="display:flex;align-items:center;gap:12px"><div style="flex:1"><label for="px-freeze">Congelar tudo</label>' +
      '<p class="muted small" id="px-hint" style="margin:0">' +
      esc(sbExtraHintHtml()) +
      '</p></div><button type="button" class="sw" id="px-freeze" role="switch" data-act="cf-extra-freeze" aria-checked="' +
      !!d.freeze +
      '" aria-label="Congelar tudo"></button></div>' +
      '<label class="field"><span>Observação (opcional)</span><input id="px-note" maxlength="500" placeholder="Ex.: cliente pediu prazo até janeiro para quitar" value="' +
      esc(d.note) +
      '"></label>' +
      '<div class="gap"></div>' +
      '<button class="btn" id="px-go" data-act="cf-extra-submit">' +
      (d.active ? "Salvar prazo extra" : "Dar prazo extra") +
      "</button>" +
      (d.active
        ? '<div class="gap"></div><button class="btn danger" id="px-cancel" data-act="cf-extra-cancel">Cancelar prazo extra</button>'
        : "")
  );
}
function sbOpenExtraTermSheet(loanId) {
  const l = loan(loanId);
  if (!l) return;
  if (!String(loanId).startsWith("cf-loan-")) {
    snack("Prazo extra é do contrato CapitalFlow; empréstimo só local não tem prazo extra.");
    return;
  }
  if (!sbIsConnected()) {
    snack("Conecte ao CapitalFlow para dar prazo extra (fica salvo no Supabase).");
    return;
  }
  const i = loanInfo(l),
    et = i.extraTerm;
  CF_EXTRA = {
    requestId: sbUuid(),
    cancelRequestId: sbUuid(),
    attempted: false,
    loanId,
    cfLoanId: String(loanId).slice("cf-loan-".length),
    person: loanWho(l),
    active: i.extraActive,
    until: i.extraActive && et ? et.until : addDays(todayManaus(), 30),
    freeze: i.extraActive && et ? !!et.freeze : false, // novo prazo: Congelar tudo desligado por padrão
    note: i.extraActive && et ? et.note || "" : "",
    note0: i.extraActive && et ? et.note || "" : "",
  };
  sbDrawExtraTermSheet();
}
function sbOnExtraChange(id, val) {
  if (!CF_EXTRA) return;
  if (id === "px-until") CF_EXTRA.until = val;
  else if (id === "px-note") CF_EXTRA.note = val;
  else return;
  /* mudou depois de uma tentativa: novo p_request_id, para não reusar idempotência com outros parâmetros */
  if (CF_EXTRA.attempted) {
    CF_EXTRA.requestId = sbUuid();
    CF_EXTRA.cancelRequestId = sbUuid();
    CF_EXTRA.attempted = false;
  }
}
function sbToggleExtraFreeze() {
  if (!CF_EXTRA) return;
  CF_EXTRA.freeze = !CF_EXTRA.freeze;
  if (CF_EXTRA.attempted) {
    CF_EXTRA.requestId = sbUuid();
    CF_EXTRA.attempted = false;
  }
  const sw = $("#px-freeze");
  if (sw) sw.setAttribute("aria-checked", String(!!CF_EXTRA.freeze));
  const hint = $("#px-hint");
  if (hint) hint.textContent = sbExtraHintHtml();
}
async function sbSubmitExtraTerm() {
  if (sbBusy || !CF_EXTRA) return;
  const d = CF_EXTRA;
  const until = ($("#px-until") && $("#px-until").value) || d.until || "";
  const note = String(($("#px-note") && $("#px-note").value) || d.note || "").trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(until) || until < todayManaus()) {
    snack("Escolha uma data de hoje em diante para o prazo extra.");
    return;
  }
  d.until = until;
  d.note = note;
  d.attempted = true;
  sbBusy = true;
  const btn = $("#px-go");
  if (btn) {
    btn.disabled = true;
    btn.textContent = "Salvando...";
  }
  try {
    const sess = await sbEnsureSession();
    await sbRpc(
      "set_contract_extra_term_v1",
      {
        p_loan_id: d.cfLoanId,
        p_until: until,
        p_freeze: !!d.freeze,
        p_note: note || null,
        p_request_id: d.requestId,
      },
      sess.access_token
    );
    CF_EXTRA = null;
    closeSheet();
    sbBusy = false;
    await sbPullWallet({ silent: true }); // ressincroniza: o selo vem do banco, não de estado local
    snack("Prazo extra salvo até " + until.slice(8, 10) + "/" + until.slice(5, 7) + ".");
  } catch (e) {
    sbBusy = false;
    if (btn) {
      btn.disabled = false;
      btn.textContent = d.active ? "Salvar prazo extra" : "Dar prazo extra";
    }
    snack(sbIsMissingExtraTermRpc(e) ? SB_EXTRA_TERM_PENDING : String((e && e.message) || e));
  }
}
async function sbCancelExtraTerm() {
  if (sbBusy || !CF_EXTRA) return;
  const d = CF_EXTRA;
  const typed = String(($("#px-note") && $("#px-note").value) || "").trim();
  const reason = typed && typed !== d.note0 ? typed : ""; // observação antiga não vira motivo do cancelamento
  d.attempted = true;
  sbBusy = true;
  const btn = $("#px-cancel");
  if (btn) {
    btn.disabled = true;
    btn.textContent = "Cancelando...";
  }
  try {
    const sess = await sbEnsureSession();
    await sbRpc(
      "cancel_contract_extra_term_v1",
      { p_loan_id: d.cfLoanId, p_reason: reason || null, p_request_id: d.cancelRequestId },
      sess.access_token
    );
    CF_EXTRA = null;
    closeSheet();
    sbBusy = false;
    await sbPullWallet({ silent: true });
    snack("Prazo extra cancelado.");
  } catch (e) {
    sbBusy = false;
    if (btn) {
      btn.disabled = false;
      btn.textContent = "Cancelar prazo extra";
    }
    snack(sbIsMissingExtraTermRpc(e) ? SB_EXTRA_TERM_PENDING : String((e && e.message) || e));
  }
}

let SB_AUTH_MODE = "login";
function sbOpenSheet(mode) {
  SB_AUTH_MODE = mode === "signup" ? "signup" : "login";
  const sess = sbLoadSession();
  showSheet(
    "#sheet",
    "sheet",
    "sheet-bg",
    "close",
    "SimpleCapital · CapitalFlow",
    '<p class="muted small" style="margin:0 0 12px">' +
      (SB_AUTH_MODE === "signup"
        ? "Crie sua conta para usar os mesmos dados do CapitalFlow em todos os seus dispositivos."
        : "Entre para sincronizar contas, cartões, clientes e empréstimos com o CapitalFlow.") +
      "</p>" +
      '<div class="field"><label for="sb-email">E-mail</label><input id="sb-email" type="email" autocomplete="email" value="' +
      esc((sess && sess.user && sess.user.email) || "") +
      '" placeholder="voce@exemplo.com"></div>' +
      '<div class="field"><label for="sb-pass">Senha</label><input id="sb-pass" type="password" autocomplete="current-password" placeholder="••••••••"></div>' +
      '<div class="gap"></div>' +
      '<button class="btn" data-act="sb-login-submit">' +
      (sbBusy ? "Aguarde..." : SB_AUTH_MODE === "signup" ? "Criar conta" : "Entrar e sincronizar") +
      '</button><div class="gap"></div><button class="btn text" data-act="sb-auth-toggle">' +
      (SB_AUTH_MODE === "signup" ? "Já tenho conta · Entrar" : "Ainda não tenho conta · Criar conta") +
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
    snack(T("capitalflow.emailPassword"));
    return;
  }
  sbBusy = true;
  try {
    const result = SB_AUTH_MODE === "signup" ? await sbSignUp(email, pass) : await sbSignIn(email, pass);
    if (result && result.confirmation) {
      sbBusy = false;
      snack(T("capitalflow.accountCreated"));
      SB_AUTH_MODE = "login";
      sbOpenSheet("login");
      return;
    }
    closeSheet();
    sbBusy = false;
    await sbPullWallet();
  } catch (e) {
    sbBusy = false;
    snack(
      String(
        (e && e.message) || e || T(SB_AUTH_MODE === "signup" ? "capitalflow.signupError" : "capitalflow.loginError")
      )
    );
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
          : "Sincronização automática ativa para contas, cartões, clientes e empréstimos.") +
        "</p>" +
        '<div class="row">' +
        '<button class="btn tonal" data-act="sb-logout"' +
        (sbBusy ? " disabled" : "") +
        ">Desconectar</button>" +
        "</div>"
      : '<p class="muted small" style="margin:0 0 12px">Conecte ao Supabase do CapitalFlow para importar contas, cartões, clientes e empréstimos.</p>' +
        '<button class="btn" data-act="sb-login">Conectar ao CapitalFlow</button>') +
    "</div>"
  );
}
