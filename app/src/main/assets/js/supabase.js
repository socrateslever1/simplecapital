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

async function sbRpc(name, params, token) {
  const res = await fetch(SB_URL + "/rest/v1/rpc/" + name, {
    method: "POST",
    headers: sbHeaders(token),
    body: JSON.stringify(params || {}),
  });
  const data = await res.json().catch(() => null);
  if (!res.ok) {
    throw new Error(
      (data && (data.message || data.details || data.hint)) || "Erro RPC " + name + " (HTTP " + res.status + ")"
    );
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
    snack("Informe ou selecione o devedor.");
    return;
  }
  if (!(principal > 0)) {
    snack("Informe um valor principal maior que zero.");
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
    snack("Contrato emitido no CapitalFlow (" + name + " · " + money(sch.totalToReceive, "BRL") + ").");
  } catch (e) {
    sbBusy = false;
    if (btn) {
      btn.disabled = false;
      btn.textContent = "Emitir Contrato";
    }
    snack(String((e && e.message) || e || "Erro ao emitir contrato."));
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
    snack("Informe e-mail e senha.");
    return;
  }
  sbBusy = true;
  try {
    const result = SB_AUTH_MODE === "signup" ? await sbSignUp(email, pass) : await sbSignIn(email, pass);
    if (result && result.confirmation) {
      sbBusy = false;
      snack("Conta criada. Confirme seu e-mail e depois entre.");
      SB_AUTH_MODE = "login";
      sbOpenSheet("login");
      return;
    }
    closeSheet();
    sbBusy = false;
    await sbPullWallet();
  } catch (e) {
    sbBusy = false;
    snack(String((e && e.message) || e || (SB_AUTH_MODE === "signup" ? "Falha ao criar a conta." : "Falha no login.")));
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
