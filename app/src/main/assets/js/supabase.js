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
const SB_PARCELAS_LS = CF_META_KEYS.installments;
const SB_CONTRATOS_LS = CF_META_KEYS.contracts;
const SB_ACORDOS_LS = CF_META_KEYS.agreements;
const SB_META_LS = CF_META_KEYS.meta;
const SB_OUTBOX_LS = "sc_cf_offline_outbox";

let sbBusy = false;
let sbPullBusy = false;
let sbPullPromise = null;
let sbLastAutoSyncAt = 0;
let sbSyncTimer = null;
let sbAutoSyncBound = false;
let sbOutboxBusy = false;
let sbSessionRefresh = null;

/* ---- Supabase Realtime (Phoenix Channels WebSocket, zero external SDK) ---- */
const SB_RT_PAUSE_MS = 60000;
const SB_RT_HEARTBEAT_MS = 30000;
const SB_RT_DEBOUNCE_MS = 350;
const SB_RT_TABLES = [
  { table: "personal_wallet_accounts", filter: "owner_user_id" },
  { table: "personal_wallet_cards", filter: "owner_user_id" },
  { table: "personal_wallet_expenses", filter: "owner_user_id" },
  { table: "personal_wallet_expense_installments", filter: "owner_user_id" },
  { table: "personal_wallet_account_operations", filter: "owner_user_id" },
  { table: "personal_wallet_payables", filter: "owner_user_id" },
  { table: "personal_wallet_payable_payments", filter: "owner_user_id" },
  { table: "contratos", filter: "" },
  { table: "parcelas", filter: "" },
  { table: "acordos_inadimplencia", filter: "" },
  { table: "acordo_parcelas", filter: "" },
  { table: "clientes", filter: "" },
];
let sbRtWs = null;
let sbRtTopic = "";
let sbRtRef = 0;
let sbRtHeartbeat = null;
let sbRtReconnect = null;
let sbRtPause = null;
let sbRtDebounce = null;
let sbRtBackoff = 2000;
let sbRtSubscribedOnce = false;
let sbRtLastToken = "";

/* Erro do servidor em português (28/12/2026, Sócrates: diálogos em inglês com o
   app em pt-BR): o Supabase/PostgREST responde em inglês ("Invalid login
   credentials", "permission denied…") e a mensagem crua ia para o aviso/diálogo.
   Aqui ela vira português: os casos conhecidos têm texto próprio; mensagem em
   português (RPCs do CapitalFlow) passa como veio; inglês desconhecido vira o
   texto de reserva (ou um genérico), com o original no console p/ diagnóstico —
   nunca inglês na tela. */
/** @type {[RegExp, string][]} */
const SB_ERROR_PT = [
  [
    /failed to fetch|networkerror|network request failed|load failed/i,
    "Sem conexão com o servidor. Verifique a internet e tente novamente.",
  ],
  [/invalid login credentials/i, "E-mail ou senha incorretos. Confira e tente de novo."],
  [/email not confirmed/i, "E-mail ainda não confirmado. Abra o link de confirmação enviado para o seu e-mail."],
  [
    /user already registered|already been registered|already exists/i,
    "Este e-mail já tem conta. Entre com a sua senha.",
  ],
  [
    /password should be at least|weak password|password.*too (short|weak)/i,
    "A senha é curta ou fraca demais. Escolha uma senha maior.",
  ],
  [/unable to validate email|invalid email|email address.*invalid/i, "E-mail inválido. Confira o endereço digitado."],
  [/rate limit|too many requests/i, "Muitas tentativas seguidas. Aguarde um pouco e tente de novo."],
  [/jwt expired|invalid jwt|token.*expired|refresh token/i, "Sua sessão expirou. Entre novamente para continuar."],
  [
    /auth session missing|session.*not found|not authenticated|unauthorized/i,
    "Sua sessão expirou. Entre novamente para continuar.",
  ],
  [/permission denied|row-level security|violates row-level/i, "Sem permissão para esta operação nesta conta."],
  [/duplicate key|unique constraint/i, "Já existe um registro igual a este. Confira antes de repetir."],
  [
    /violates foreign key|violates check constraint|violates not-null/i,
    "Os dados não passaram na conferência do servidor. Revise e tente de novo.",
  ],
  [
    /does not exist|schema cache|could not find the function/i,
    "Este recurso ainda não está disponível no servidor. Sincronize e tente mais tarde.",
  ],
  [/statement timeout|timed out|timeout/i, "O servidor demorou demais para responder. Tente novamente."],
  [/invalid input syntax/i, "Algum valor foi recusado pelo servidor. Revise os campos e tente de novo."],
  [/signup.*disabled|signups not allowed/i, "Cadastro novo está fechado no servidor no momento."],
  [/email.*disabled|provider.*not enabled/i, "Este tipo de entrada está desativado no servidor."],
];
function sbErrorMessage(e, fallback) {
  const raw = String((e && e.message) || e || "").trim();
  if (!raw) return fallback || "Algo não deu certo. Tente novamente.";
  if (typeof LOC === "undefined" || LOC.ui !== "pt-BR") return raw; // outros idiomas: como sempre foi
  for (const [re, pt] of SB_ERROR_PT) if (re.test(raw)) return pt;
  /* português (com acento ou palavras da casa) passa como veio; inglês
     desconhecido não vai para a tela */
  const words = raw.toLowerCase().match(/[a-zà-ÿ]+/g) || [],
    en = words.filter(w =>
      /^(the|and|or|you|your|this|that|with|from|will|would|can|cannot|not|are|is|was|were|been|have|has|please|enter|select|choose|required|invalid|error|failed|try|again|account|amount|date|name|value|found|missing|unable|must|should|only|when|before|after|between|under|over|into|about|already|exists|denied|expired|unknown|unexpected)$/.test(
        w
      )
    ).length,
    pt = words.filter(w =>
      /^(não|nao|você|voce|para|com|sem|uma|dos|das|pelo|pela|isso|esse|essa|este|esta|são|sao|foi|pode|deve|digite|escolha|conta|valor|data|nome|erro|falhou|tente|novamente|saldo|contrato|cliente|parcela|pagamento|recebimento|vencimento|insuficiente|encontrado|encontrada|permitido|obrigatório|obrigatorio|inválido|invalido|sincronize|confira|revise)$/.test(
        w
      )
    ).length;
  if (/[à-ÿ]/.test(raw) || pt >= en) return raw;
  console.warn("[SimpleCapital] erro do servidor sem tradução:", raw);
  return fallback || "Algo não deu certo no servidor. Tente novamente.";
}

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
  if (sess && sess.access_token) sbRealtimePushToken(sess.access_token);
  else sbRealtimeClose();
}

/* Logout is a device wipe: the next login starts from a fresh CapitalFlow snapshot. */
function sbClearLocalData() {
  S = blank();
  [
    SB_CLIENTS_LS,
    SB_CARDS_META_LS,
    SB_IP_HANDLE_LS,
    SB_PARCELAS_LS,
    SB_CONTRATOS_LS,
    SB_ACORDOS_LS,
    SB_META_LS,
    SB_OUTBOX_LS,
    "sc_cf_pay_attempts",
    "sc_cf_unify_attempt",
    LS,
    "sc_use_local",
  ].forEach(key => {
    try {
      localStorage.removeItem(key);
    } catch (e) {
      /* ignore storage errors */
    }
  });
  cfInvalidateMetaCache();
  CF_DRAFT = null;
  CF_RECV = null;
  CF_OFFER = null;
  CF_PAY = null;
  CF_UNIFY = null;
  CF_EXTRA = null;
  CF_ORIGINS = [];
  if (typeof aiResetState === "function") aiResetState();
  /* comprovante em memória (texto com link do portal + telefone) também sai no logout */
  if (typeof cfClearReceipt === "function") cfClearReceipt();
  sbRealtimeClose();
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
    /* compra parcelada (item 32): UMA despesa pelo total restante, futuras
       vinculadas pela RPC oficial; parcela inicial no meio do caminho vai
       na marca [PARC_INICIAL:N/M], igual ao CapitalFlow */
    /* só metadado decidido vira parcela na RPC; padrão na descrição de
       lançamento antigo apenas rotula o histórico */
    const parc = t.parc && !t.parc.off && typeof parcOf === "function" ? parcOf(t) : null;
    return {
      id: t.id,
      requestId: sbUuid(),
      kind: "expense",
      cardId: account.slice(8),
      amount: rnd(Number(t.amount)),
      description: desc || "Despesa no cartão",
      category,
      date: t.date || today(),
      installmentCount: parc ? parc.remaining : 1,
      notes:
        parc && parc.n > 1
          ? "[PARC_INICIAL:" + parc.n + "/" + parc.total + "]"
          : t.parc && t.parc.off
            ? "[PARC_OFF]"
            : null,
    };
  }
  return null;
}

function sbQueueLocalChanges() {
  if (!sbIsConnected()) return;
  const prev = sbLoadOutbox();
  const byId = new Map();
  (S.txns || []).forEach(t => {
    if (t && t.id) byId.set(t.id, t);
  });
  const next = [];
  const seen = new Set();
  prev.forEach(queued => {
    if (!queued || !queued.id) return;
    seen.add(queued.id);
    if (queued.sent) {
      next.push(queued);
      return;
    }
    const tx = byId.get(queued.id);
    if (!tx) return; // deleted locally before it was sent
    const fresh = sbQueueItem(tx);
    if (!fresh) return;
    next.push({ ...fresh, requestId: queued.requestId || fresh.requestId });
  });
  (S.txns || []).forEach(t => {
    if (!t || !t.id || seen.has(t.id)) return;
    const item = sbQueueItem(t);
    if (item) {
      next.push(item);
      seen.add(item.id);
    }
  });
  sbSaveOutbox(next);
  if (next.some(item => !item.sent) && !sbOutboxBusy) setTimeout(() => sbFlushOfflineQueue({ silent: true }), 0);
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
              p_installment_count: item.installmentCount || 1,
              p_recurrence: null,
              p_notes: item.notes || null,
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

/*
 * Fatura pagável do cartão: porte de getEffectiveInvoiceCycles +
 * getCardCreditPosition + resolveCardCycleDates/getInvoiceCycleDates
 * (CapitalFlow, components/wallet/invoiceStatementDomain.ts).
 * A RPC personal_wallet_pay_invoice_partial paga UM mês (p_due_month), então o
 * sync guarda, além do agregado exibido, todos os ciclos com saldo (mês, valor,
 * vencimento, vencida?) e o ciclo oferecido por padrão: a vencida mais antiga,
 * se houver; senão o ativo do CF (primeira fatura com saldo ainda não vencida;
 * senão a primeira com saldo). O formulário deixa trocar o ciclo.
 * Sem ciclo conhecido não há chute de mês: o botão fica desabilitado com motivo.
 * O pull só traz parcelas PENDING, mas traz TODAS as despesas não canceladas:
 * um override fechado já quitado (parcela PAID fora do pull) continua registrado
 * pela despesa e suprime as compras absorvidas PENDING daquele mês — sem isso
 * elas somariam uma fatura fantasma de mês já quitado, que a RPC recusa.
 */
function sbCardInvoiceCycles(expenses, installments) {
  const byCard = new Map();
  const expenseById = new Map();
  (expenses || []).forEach(ex => {
    if (ex && ex.id && ex.status !== "CANCELED") expenseById.set(ex.id, ex);
  });
  const openingOverrideOf = new Map(); // cardId|dueMonth -> expense id (snapshot de abertura)
  const closedOverrideMonths = new Set(); // cardId|dueMonth com valor fechado (mesmo já quitado)
  expenseById.forEach(ex => {
    if (ex.entry_type !== "INVOICE_OVERRIDE" || !ex.invoice_due_month || !ex.card_id) return;
    const key = ex.card_id + "|" + String(ex.invoice_due_month).slice(0, 7) + "-01";
    if (ex.is_opening_summary) openingOverrideOf.set(key, ex.id);
    else closedOverrideMonths.add(key);
  });
  (installments || []).forEach(inst => {
    const ex = expenseById.get(inst.expense_id);
    if (!ex || !ex.card_id || inst.status === "CANCELED") return;
    const dueMonth = String(ex.invoice_due_month || inst.due_month || "").slice(0, 7) + "-01";
    if (!/^\d{4}-(0[1-9]|1[0-2])-01$/.test(dueMonth)) return;
    const rem = Math.max(0, rnd(Number(inst.amount || 0) - Number(inst.paid_amount || 0)));
    if (!byCard.has(ex.card_id)) byCard.set(ex.card_id, new Map());
    const cycles = byCard.get(ex.card_id);
    if (!cycles.has(dueMonth))
      cycles.set(dueMonth, { dueMonth, ordinary: 0, override: null, overrideDesc: "", items: [] });
    const cycle = cycles.get(dueMonth);
    if (ex.entry_type === "INVOICE_OVERRIDE") {
      cycle.override = rem;
      cycle.overrideDesc = String(ex.description || "").trim();
    } else if (inst.status === "PENDING" && rem > 0) {
      const absorbedByOpening =
        openingOverrideOf.has(ex.card_id + "|" + dueMonth) &&
        inst.opening_invoice_id === openingOverrideOf.get(ex.card_id + "|" + dueMonth);
      if (!absorbedByOpening) {
        /* lançamentos do extrato do ciclo (seletor Fechada × Atual): as compras
           absorvidas por um override fechado compõem aquela fatura, então entram
           na lista dela mesmo fora da soma (o total é o override) */
        /* parcela deste ciclo (item 32): número atual = inicial da marca
           [PARC_INICIAL:N/M] + posição da parcela gravada; total da compra
           exato quando começou aqui (soma = valor da despesa), aproximado
           no meio do caminho (parcela × total) */
        const tag = String(ex.notes || "").match(/\[PARC_INICIAL:(\d{1,3})\/(\d{1,3})\]/);
        const parcTotal = tag ? Math.trunc(Number(tag[2])) : Math.trunc(Number(ex.installment_count || 1));
        const parcStart = tag ? Math.trunc(Number(tag[1])) : 1;
        let parcN =
          parcTotal >= 2
            ? Math.min(parcTotal, parcStart + Math.max(0, Math.trunc(Number(inst.installment_number || 1)) - 1))
            : 0;
        let parcTotalShown = parcTotal;
        if (!parcN && !String(ex.notes || "").includes("[PARC_OFF]") && typeof parseInstallmentText === "function") {
          /* linha antiga/importada: padrão explícito de extrato na
             descrição ("LOJA 2/10", parcela atual > 1) rotula mesmo com
             count 1 padrão; "em 10x" de compra à vista decidida não */
          const hint = parseInstallmentText(ex.description, "statement");
          if (hint && !hint.ambiguous && (ex.installment_count == null || hint.n > 1)) {
            parcN = hint.n;
            parcTotalShown = hint.total;
          }
        }
        cycle.items.push({
          desc: String(ex.description || "").trim(),
          cat: String(ex.category || "").trim(),
          date: String(ex.expense_date || ex.created_at || "").slice(0, 10),
          amount: ex.is_invoice_credit ? -rem : rem,
          ...(parcN
            ? {
                parcN,
                parcTotal: parcTotalShown,
                parcTotalAmt:
                  parcTotal >= 2 && parcStart === 1 ? rnd(Math.abs(Number(ex.amount || 0))) : rnd(rem * parcTotalShown),
                parcApprox: parcTotal < 2 || parcStart > 1,
              }
            : {}),
        });
        if (!closedOverrideMonths.has(ex.card_id + "|" + dueMonth))
          cycle.ordinary = rnd(cycle.ordinary + (ex.is_invoice_credit ? -rem : rem));
      }
    }
  });
  const out = new Map();
  byCard.forEach((cycles, cardId) => {
    out.set(
      cardId,
      [...cycles.values()]
        .map(c => {
          const opening = openingOverrideOf.has(cardId + "|" + c.dueMonth);
          const amount = c.override !== null ? c.override + (opening ? c.ordinary : 0) : c.ordinary;
          const total = rnd(Math.max(0, amount));
          const items = [...c.items].sort(
            (x, y) => String(x.date).localeCompare(String(y.date)) || x.desc.localeCompare(y.desc)
          );
          if (c.override !== null && opening)
            items.unshift({ desc: c.overrideDesc, cat: "", date: "", amount: c.override, consolidated: true });
          else if (c.override !== null && !items.length && total > 0)
            items.push({ desc: c.overrideDesc, cat: "", date: "", amount: total, consolidated: true });
          else if (c.override !== null && items.length) {
            /* a lista soma o total fechado: a diferença (encargos/ajuste do
               fechamento) vira uma linha própria, nunca some nem inventa compra */
            const diff = rnd(total - items.reduce((sum, item) => sum + item.amount, 0));
            if (diff) items.push({ desc: "", cat: "", date: "", amount: diff, adjustment: true });
          }
          return { dueMonth: c.dueMonth, amount: total, items };
        })
        .sort((a, b) => a.dueMonth.localeCompare(b.dueMonth))
    );
  });
  return out;
}
/* ---- datas do ciclo: porte fiel de invoiceStatementDomain.ts do CF ----
   Precedência: data informada do mês (invoice facts) → regra vigente no mês
   (personal_wallet_card_cycle_settings, anexada ao cartão no pull) → modo do
   cartão (dia fixo ou N dias antes) → ajuste de dia útil bancário nacional.
   closing_day/due_day ausentes em dia fixo = regra incompleta: o CF mantém o
   cálculo anterior e NÃO toma fatura alguma como vencida (notYetDue sempre
   true), mesmo com regra estendida — é o que decide qual mês é o ativo. */
const sbDaysInMonth = (y, m0) => new Date(Date.UTC(y, m0 + 1, 0)).getUTCDate();
const sbAddDaysIso = (day, days) => {
  const d = new Date(day + "T00:00:00Z");
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
};
function sbBrEaster(year) {
  const a = year % 19,
    b = Math.floor(year / 100),
    c = year % 100,
    d = Math.floor(b / 4),
    e = b % 4;
  const f = Math.floor((b + 8) / 25),
    g = Math.floor((b - f + 1) / 3),
    h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4),
    k = c % 4,
    l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31),
    day = ((h + l - 7 * m + 114) % 31) + 1;
  return year + "-" + String(month).padStart(2, "0") + "-" + String(day).padStart(2, "0");
}
const SB_FIXED_HOLIDAYS = new Set(["01-01", "04-21", "05-01", "09-07", "10-12", "11-02", "11-15", "11-20", "12-25"]);
function sbIsBrBusinessDay(day) {
  const weekday = new Date(day + "T00:00:00Z").getUTCDay();
  if (weekday === 0 || weekday === 6) return false;
  if (SB_FIXED_HOLIDAYS.has(day.slice(5, 10))) return false;
  const easter = sbBrEaster(Number(day.slice(0, 4)));
  return ![-48, -47, -2, 60].some(offset => sbAddDaysIso(easter, offset) === day);
}
function sbNextBrBusinessDay(day) {
  let cur = day;
  while (!sbIsBrBusinessDay(cur)) cur = sbAddDaysIso(cur, 1);
  return cur;
}
const sbIsIncompleteFixedDay = card =>
  ((card && card.closing_mode) || "FIXED_DAY") === "FIXED_DAY" &&
  (!(card && card.closing_day) || !(card && card.due_day));
const sbHasExtendedCycleRules = card =>
  !!(
    card &&
    ((card.cycle_settings && card.cycle_settings.length > 0) ||
      (card.closing_mode && card.closing_mode !== "FIXED_DAY") ||
      card.due_business_days ||
      (card.invoice_closing_dates && Object.keys(card.invoice_closing_dates).length > 0) ||
      (card.invoice_due_dates && Object.keys(card.invoice_due_dates).length > 0))
  );
/* resolveCardCycleDates do CF (só chamado com regra estendida completa) */
function sbResolveCardCycleDates(card, dueMonth) {
  const monthKey = String(dueMonth).slice(0, 7) + "-01";
  const [year, month] = monthKey.split("-").map(Number);
  const setting = [...(card.cycle_settings || [])]
    .filter(item => String(item.effective_month).slice(0, 10) <= monthKey)
    .sort((a, b) => String(b.effective_month).localeCompare(String(a.effective_month)))[0];
  const mode = setting ? setting.closing_mode : card.closing_mode || "FIXED_DAY";
  const closingDay = setting ? setting.closing_day : card.closing_day;
  const daysBefore = setting ? setting.closing_days_before_due : (card.closing_days_before_due ?? null);
  const dueDay = setting ? setting.due_day : card.due_day;
  const business = setting ? setting.due_business_days : !!card.due_business_days;
  const sameMonth = value =>
    value && /^\d{4}-\d{2}-\d{2}$/.test(value) && value.slice(0, 7) === monthKey.slice(0, 7) ? value : null;
  const factDue = sameMonth(card.invoice_due_dates && card.invoice_due_dates[monthKey]);
  const factClosing = (card.invoice_closing_dates && card.invoice_closing_dates[monthKey]) || null;
  const nextMonth = new Date(Date.UTC(year, month, 1)).toISOString().slice(0, 10);
  if (!dueDay) return { closingDate: factClosing || nextMonth, dueDate: factDue || monthKey };
  const nominalDue = monthKey.slice(0, 8) + String(Math.min(dueDay, sbDaysInMonth(year, month - 1))).padStart(2, "0");
  const dueDate = factDue || (business ? sbNextBrBusinessDay(nominalDue) : nominalDue);
  if (factClosing) return { closingDate: factClosing, dueDate };
  if (mode === "DAYS_BEFORE_DUE" && daysBefore) return { closingDate: sbAddDaysIso(dueDate, -daysBefore), dueDate };
  if (!closingDay) return { closingDate: nextMonth, dueDate };
  const prior = closingDay >= dueDay;
  const closeMonth = new Date(Date.UTC(year, month - 1 - (prior ? 1 : 0), 1));
  const closeDay = Math.min(closingDay, sbDaysInMonth(closeMonth.getUTCFullYear(), closeMonth.getUTCMonth()));
  return {
    closingDate: closeMonth.toISOString().slice(0, 8) + String(closeDay).padStart(2, "0"),
    dueDate,
  };
}
/* getInvoiceCycleDates do CF: estendida completa resolve; senão dia fixo simples */
function sbInvoiceCycleDates(card, dueMonth) {
  if (sbHasExtendedCycleRules(card) && !sbIsIncompleteFixedDay(card)) return sbResolveCardCycleDates(card, dueMonth);
  const [year, month] = String(dueMonth).slice(0, 7).split("-").map(Number);
  const dueDay = card && card.due_day;
  const due = Math.min(Math.max(Number(dueDay || 1), 1), sbDaysInMonth(year, month - 1));
  const inferredDue = year + "-" + String(month).padStart(2, "0") + "-" + String(due).padStart(2, "0");
  const exact = card && card.invoice_due_dates && card.invoice_due_dates[String(dueMonth).slice(0, 7) + "-01"];
  const dueDate =
    exact && /^\d{4}-\d{2}-\d{2}$/.test(exact) && exact.slice(0, 7) === String(dueMonth).slice(0, 7)
      ? exact
      : inferredDue;
  const referenceDueDay = dueDay ? due : Number(dueDate.slice(8));
  const closing = Math.min(Math.max(Number((card && card.closing_day) || 1), 1), 31);
  const prior = closing >= referenceDueDay;
  const closeMonthDate = new Date(Date.UTC(year, month - 1 - (prior ? 1 : 0), 1));
  const closingDate =
    closeMonthDate.toISOString().slice(0, 8) +
    String(Math.min(closing, sbDaysInMonth(closeMonthDate.getUTCFullYear(), closeMonthDate.getUTCMonth()))).padStart(
      2,
      "0"
    );
  return { closingDate, dueDate };
}
/* vencimento exibido: sem due_day nem data informada não inventa dia (o CF usa
   dia 1 só internamente; a escolha do ciclo segue sbCycleNotYetDue) */
function sbInvoiceDueDate(card, dueMonth) {
  const monthKey = String(dueMonth).slice(0, 7) + "-01";
  const exact = card && card.invoice_due_dates && card.invoice_due_dates[monthKey];
  if (!(card && card.due_day) && !exact) {
    const setting = [...((card && card.cycle_settings) || [])]
      .filter(item => String(item.effective_month).slice(0, 10) <= monthKey)
      .sort((a, b) => String(b.effective_month).localeCompare(String(a.effective_month)))[0];
    if (!(setting && setting.due_day)) return "";
  }
  return sbInvoiceCycleDates(card, dueMonth).dueDate;
}
/* fechamento exibido/classificador Fechada × Atual: mesma cautela do
   vencimento — sem closing_day nem data informada, não inventa dia */
function sbInvoiceClosingDate(card, dueMonth) {
  const monthKey = String(dueMonth).slice(0, 7) + "-01";
  const exact = card && card.invoice_closing_dates && card.invoice_closing_dates[monthKey];
  if (!(card && card.closing_day) && !exact) {
    const setting = [...((card && card.cycle_settings) || [])]
      .filter(item => String(item.effective_month).slice(0, 10) <= monthKey)
      .sort((a, b) => String(b.effective_month).localeCompare(String(a.effective_month)))[0];
    if (!(setting && (setting.closing_day || setting.closing_days_before_due))) return "";
  }
  return sbInvoiceCycleDates(card, dueMonth).closingDate;
}
/* notYetDue do getCardCreditPosition: regra incompleta nunca vence */
function sbCycleNotYetDue(card, dueMonth, todayRef) {
  if (
    !(sbHasExtendedCycleRules(card) && !sbIsIncompleteFixedDay(card)) &&
    (!(card && card.closing_day) || !(card && card.due_day))
  )
    return true;
  return sbInvoiceCycleDates(card, dueMonth).dueDate >= todayRef;
}
function sbPickPayableInvoice(card, cycles) {
  const todayRef = todayManaus();
  const list = (cycles || [])
    .filter(c => c.amount > 0)
    .map(c => {
      const closingDate = sbInvoiceClosingDate(card, c.dueMonth);
      const overdue = !sbCycleNotYetDue(card, c.dueMonth, todayRef);
      return {
        dueMonth: c.dueMonth,
        amount: c.amount,
        dueDate: sbInvoiceDueDate(card, c.dueMonth),
        closingDate,
        overdue,
        /* fechada = fechamento já passou (aguardando pagamento ou vencida);
           sem data de fechamento conhecida, só a vencida conta como fechada */
        closed: closingDate ? closingDate < todayRef : overdue,
        items: Array.isArray(c.items) ? c.items : [],
      };
    });
  if (!list.length) return null;
  /* extrato guardado só dos ciclos que o seletor mostra (fechadas + atual);
     ciclos futuros guardam só mês/valor p/ o formulário de pagamento */
  const currentIdx = list.findIndex(c => !c.closed);
  list.forEach((c, i) => {
    if (!c.closed && i !== currentIdx) c.items = [];
    else if (c.items.length > 300) c.items = c.items.slice(0, 300);
  });
  let activeIdx = list.findIndex(c => !c.overdue);
  if (activeIdx < 0) activeIdx = 0;
  /* padrão de pagamento: a vencida mais antiga primeiro (antes ela era
     inalcançável — pagar a ativa e sincronizar escolhia a ativa de novo) */
  const offered = list.find(c => c.overdue) || list[activeIdx];
  return {
    dueMonth: offered.dueMonth,
    amount: offered.amount,
    dueDate: offered.dueDate,
    overdue: rnd(list.filter(c => c.overdue).reduce((sum, c) => sum + c.amount, 0)),
    cycles: list,
  };
}

/* Posição de crédito do cartão: porte de getCardCreditPosition (CapitalFlow).
   comprometido = soma dos ciclos efetivos (override/abertura já resolvidos em
   sbCardInvoiceCycles) + initial_future_installments_balance − compras marcadas
   para não consumir limite (affects_limit=false). A soma ingênua de parcelas
   contava a fatura fechada E as compras absorvidas dela: no Bradesco
   (limite R$ 10.000, fatura jan/2027 R$ 3.740,20) o comprometido passava do
   limite e o disponível zerava na folha/topo, mesmo atualizado. */
function sbCardCreditPosition(card, expenses, installments, cycles) {
  const limit = rnd(Math.max(0, Number((card && card.credit_limit) || 0)));
  const list = (cycles || sbCardInvoiceCycles(expenses, installments).get(card.id) || []).filter(c => c.amount > 0);
  const initialFuture = Math.max(0, Number(card.initial_future_installments_balance || 0));
  if (!list.length) {
    const current = rnd(Math.max(0, Number(card.current_bill || 0)));
    const committed = rnd(Math.max(0, current + initialFuture));
    return {
      limit,
      current,
      future: rnd(Math.max(0, committed - current)),
      committed,
      available: rnd(Math.max(0, limit - committed)),
    };
  }
  const pick = sbPickPayableInvoice(card, list);
  const active = pick.cycles.find(c => !c.overdue) || pick.cycles[0];
  const current = active.amount;
  const expenseById = new Map();
  (expenses || []).forEach(ex => {
    if (ex && ex.id && ex.card_id === card.id && ex.status !== "CANCELED") expenseById.set(ex.id, ex);
  });
  const closedValueMonths = new Set();
  expenseById.forEach(ex => {
    if (ex.entry_type === "INVOICE_OVERRIDE" && !ex.is_opening_summary && ex.invoice_due_month)
      closedValueMonths.add(String(ex.invoice_due_month).slice(0, 7));
  });
  let outsideLimit = 0;
  (installments || []).forEach(inst => {
    const ex = expenseById.get(inst.expense_id);
    if (
      !ex ||
      ex.affects_limit !== false ||
      ex.is_invoice_credit ||
      (ex.entry_type && ex.entry_type !== "PURCHASE") ||
      inst.status !== "PENDING" ||
      inst.opening_invoice_id ||
      closedValueMonths.has(String(inst.due_month).slice(0, 7))
    )
      return;
    outsideLimit = rnd(outsideLimit + Math.max(0, Number(inst.amount || 0) - Number(inst.paid_amount || 0)));
  });
  const committed = rnd(Math.max(0, list.reduce((sum, c) => sum + c.amount, 0) + initialFuture - outsideLimit));
  return {
    limit,
    current,
    future: rnd(Math.max(0, committed - current)),
    committed,
    available: rnd(Math.max(0, limit - committed)),
  };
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

/*
 * CapitalFlow parity metadata: the structured contract/installment/agreement
 * fields cf-engine.js needs, cached slim (only engine fields; the snapshot
 * keeps only its rate/flag keys) so localStorage stays small. Supabase is
 * the single source: this cache is rewritten whole on every pull and local
 * (non-CF) loans never read it.
 */
function sbNormContract(ct) {
  const snap = ct.policies_snapshot && typeof ct.policies_snapshot === "object" ? ct.policies_snapshot : {};
  const slimSnap = {};
  ["interestRate", "finePercent", "dailyInterestPercent", "normalUnificationFrozen", "interestFreeInstallment"].forEach(
    key => {
      if (snap[key] !== undefined && snap[key] !== null) slimSnap[key] = snap[key];
    }
  );
  return {
    id: ct.id,
    /* Keep an explicit CapitalFlow contract number when available. UUID fragments
       are internal ids and must not be presented as contract numbers. */
    contractNumber: String(
      ct.contract_number || ct.numero_contrato || ct.contractNo || ct.codigo_contrato || ""
    ).trim(),
    clientId: ct.client_id || "",
    billingCycle: String(ct.billing_cycle || ct.modalidade || "MONTHLY").toUpperCase(),
    status: String(ct.status || ""),
    isArchived: !!ct.is_archived,
    unifiedChild: cfIsUnifiedChild(ct),
    principal: cfRound2(Number(ct.principal || 0)),
    totalToReceive: cfRound2(Number(ct.total_to_receive || 0)),
    /* first-positive, like the CapitalFlow adapter: interest_rate=0 with
       juros_mensal_percent=30 means 30, not 0 */
    interestRate: cfFirstPositive([ct.interest_rate, ct.juros_mensal_percent, ct.juros_aplicado, snap.interestRate]),
    finePercent: cfFirstPositive([ct.fine_percent, ct.multa_percent, snap.finePercent]),
    dailyInterestPercent: cfFirstPositive([
      ct.daily_interest_percent,
      ct.mora_diaria_percent,
      snap.dailyInterestPercent,
    ]),
    policiesSnapshot: slimSnap,
    capitalOnlyRecovery:
      typeof ct.capital_only_recovery === "boolean"
        ? ct.capital_only_recovery
        : String(ct.notes || "").includes("[CAPITAL_ONLY_RECOVERY]"),
    interestFreeInstallment: ct.interest_free_installment === true || snap.interestFreeInstallment === true,
    acordoAtivoId: ct.acordo_ativo_id || "",
    /* cobrança rápida (cf-collect.js): contratos select=* já traz estes campos; só faltava
       guardar no cache slim. portal_token é a credencial do link do portal — sai no logout
       junto com o resto do meta (sbClearLocalData) e nunca é gerado/alterado aqui. */
    portalToken: String(ct.portal_token || ""),
    portalShortcode: String(ct.portal_shortcode || ""),
    debtorPhone: String(ct.debtor_phone || ""),
    debtorName: String(ct.debtor_name || ""),
    sourceId: ct.source_id || "",
    ownerId: ct.owner_id || "",
    profileId: ct.profile_id || "",
    startDate: sbIsoDate(ct.start_date || ct.created_at),
    nextDueDate: sbIsoDate(ct.next_due_date),
  };
}
function sbNormParcela(p) {
  return {
    id: p.id,
    /* Accept the parent key used by both current and migrated CapitalFlow rows. */
    loanId: p.loan_id || p.contract_id || p.contrato_id || p.loanId || "",
    number: Number(p.numero_parcela || p.number || p.numero || 0),
    dueDate: sbIsoDate(p.due_date || p.data_vencimento || p.dueDate),
    amount: cfRound2(Number(p.amount ?? p.valor_parcela ?? p.valor ?? 0)),
    scheduledPrincipal: cfRound2(Number(p.scheduled_principal || 0)),
    scheduledInterest: cfRound2(Number(p.scheduled_interest || 0)),
    principalRemaining: cfRound2(Number(p.principal_remaining ?? p.scheduled_principal ?? 0)),
    interestRemaining: cfRound2(Number(p.interest_remaining ?? p.scheduled_interest ?? 0)),
    lateFeeAccrued: cfRound2(Number(p.late_fee_accrued || 0)),
    paidPrincipal: cfRound2(Number(p.paid_principal || 0)),
    paidInterest: cfRound2(Number(p.paid_interest || 0)),
    paidLateFee: cfRound2(Number(p.paid_late_fee || 0)),
    paidTotal: cfRound2(Number(p.paid_total || 0)),
    lastPaymentDate: sbIsoDate(p.last_payment_date),
    status: String(p.status || "PENDING"),
    paymentOfferStatus: String(p.payment_offer_status || ""),
    paymentOfferType: String(p.payment_offer_type || ""),
    paymentOfferValidUntil: sbIsoDate(p.payment_offer_valid_until),
    paymentOfferAmount: cfRound2(Number(p.payment_offer_amount || 0)),
    paymentOfferLateFeeForgiven: cfRound2(Number(p.payment_offer_late_fee_forgiven || 0)),
    paymentOfferFineForgiven: cfRound2(Number(p.payment_offer_fine_forgiven || 0)),
    paymentOfferDailyInterestForgiven: cfRound2(Number(p.payment_offer_daily_interest_forgiven || 0)),
  };
}
function sbNormAgreement(a, agreementInstallments) {
  return {
    id: a.id,
    loanId: a.loan_id || a.contract_id || a.contrato_id || a.loanId || a.contractId || "",
    status: String(a.status || ""),
    createdAt: String(a.created_at || ""),
    installments: (agreementInstallments || [])
      .filter(p => p && (p.acordo_id || p.agreement_id || p.acordoId || p.agreementId) === a.id)
      .map(p => ({
        id: p.id,
        agreementId: p.acordo_id || p.agreement_id || p.acordoId || p.agreementId,
        number: Number(p.numero || p.number || p.numero_parcela || 0),
        dueDate: sbIsoDate(p.data_vencimento || p.due_date || p.dueDate),
        amount: cfRound2(Number(p.valor ?? p.amount ?? 0)),
        paidAmount: cfRound2(Number(p.valor_pago ?? p.paid_amount ?? 0)),
        status: String(p.status || "PENDING"),
      }))
      .sort((x, y) => x.number - y.number),
  };
}
/* returns false when the cache could not be stored (quota), so the pull can warn */
function sbSaveCfMeta(contratos, parcelas, acordos, acordoParcelas) {
  try {
    const normContracts = (contratos || []).filter(ct => ct && ct.id).map(sbNormContract);
    const normAgreements = (acordos || [])
      .filter(a => a && a.id && a.loan_id)
      .map(a => sbNormAgreement(a, acordoParcelas));
    /* localStorage care: installments of settled/archived contracts and of
       contracts under an active agreement (whose schedule replaces them)
       are not needed by the motor, so they are not cached */
    const activeAgreementLoans = new Set(normAgreements.filter(a => cfAgreementActive(a)).map(a => a.loanId));
    const settledLoans = new Set(
      normContracts
        .filter(
          ct =>
            ct.isArchived ||
            ct.unifiedChild ||
            [
              "PAID",
              "PAGO",
              "QUITADO",
              "QUITADA",
              "FINALIZADO",
              "CANCELADO",
              "ENCERRADO",
              "UNIFICADO",
              "CONSOLIDADO",
              "UNIFIED",
            ].includes(String(ct.status || "").toUpperCase()) ||
            activeAgreementLoans.has(ct.id)
        )
        .map(ct => ct.id)
    );
    /* one atomic key: a quota failure leaves the previous snapshot whole
       instead of mixing new contracts with old installments */
    const saved = cfStoreMeta(localStorage, {
      contracts: normContracts,
      installments: (parcelas || [])
        .filter(p => p && p.id && p.loan_id && !settledLoans.has(p.loan_id))
        .map(sbNormParcela),
      agreements: normAgreements,
    });
    if (!saved) throw new Error("localStorage quota");
    return true;
  } catch (e) {
    console.warn("[SimpleCapital][Supabase] parity metadata cache", e && e.message ? e.message : e);
    cfInvalidateMetaCache();
    return false;
  }
}
/* open installments of a contract, earliest due first (Receber order) */
function sbLoadParcelas(cfLoanUuid) {
  const meta = cfLoadMeta();
  const list = (meta && meta.installmentsByLoan.get(cfLoanUuid)) || [];
  return list
    .slice()
    .sort(
      (a, b) =>
        String(a.dueDate || "9999-12-31").localeCompare(String(b.dueDate || "9999-12-31")) || a.number - b.number
    );
}
function sbLoadAgreement(cfLoanUuid) {
  const meta = cfLoadMeta();
  return (meta && meta.agreementsByLoan.get(cfLoanUuid)) || null;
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
  const nowSec = Math.floor(Date.now() / 1000);
  const expiresIn = Number(data.expires_in || 0);
  const sess = {
    access_token: data.access_token,
    refresh_token: data.refresh_token,
    expires_at: expiresIn > 0 ? nowSec + expiresIn : data.expires_at || nowSec + 3600,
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

async function sbEnsureSession(force) {
  if (sbSessionRefresh) return sbSessionRefresh;
  sbSessionRefresh = sbRefreshSession(force);
  try {
    return await sbSessionRefresh;
  } finally {
    sbSessionRefresh = null;
  }
}

/* Payment uses the current access token while it is still valid. Refreshing a
   minute early can fail after token rotation even though the current token can
   still authorize the RPC; the idempotent payment must not be blocked by that
   premature refresh. */
async function sbEnsurePaymentSession() {
  const sess = sbLoadSession();
  const nowSec = Math.floor(Date.now() / 1000);
  if (sess && sess.access_token && (!sess.expires_at || sess.expires_at > nowSec + 5)) return sess;
  return sbEnsureSession(false);
}

async function sbRefreshSession(force) {
  const sess = sbLoadSession();
  if (!sess || !sess.access_token) throw new Error("Conecte sua conta primeiro.");
  const nowSec = Math.floor(Date.now() / 1000);
  if (!force && sess.expires_at && sess.expires_at > nowSec + 60) return sess;
  if (!sess.refresh_token) {
    throw Object.assign(new Error("Sessão expirada. Entre novamente; os dados locais foram preservados."), {
      code: "AUTH_SESSION_EXPIRED",
    });
  }
  const res = await fetch(SB_URL + "/auth/v1/token?grant_type=refresh_token", {
    method: "POST",
    headers: sbHeaders(),
    body: JSON.stringify({ refresh_token: sess.refresh_token }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.access_token) {
    throw Object.assign(
      new Error("Não foi possível validar a sessão. Entre novamente; os dados locais foram preservados."),
      {
        code: "AUTH_SESSION_EXPIRED",
        status: res.status,
      }
    );
  }
  const expiresIn = Number(data.expires_in || 0);
  const next = {
    access_token: data.access_token,
    refresh_token: data.refresh_token || sess.refresh_token,
    expires_at: expiresIn > 0 ? nowSec + expiresIn : data.expires_at || nowSec + 3600,
    user: sess.user,
    lastSync: sess.lastSync || null,
  };
  if (sbLoadSession()?.user?.id !== sess.user.id) throw new Error("A sessão mudou durante a sincronização.");
  sbSaveSession(next);
  return next;
}

async function sbDoSignOut() {
  if (sbOutboxBusy || sbBusy || sbPullBusy || sbLoadOutbox().some(item => !item.sent)) {
    snack("Sincronize os lançamentos pendentes antes de sair.");
    return;
  }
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

function sbSignOut() {
  if (sbOutboxBusy || sbBusy || sbPullBusy || sbLoadOutbox().some(item => !item.sent)) {
    snack("Sincronize os lançamentos pendentes antes de sair.");
    return;
  }
  askDialog(T("capitalflow.disconnect"), T("capitalflow.logoutQ"), T("capitalflow.disconnect"), sbDoSignOut, {
    danger: true,
  });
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

function sbAddMonths(isoDate, months) {
  const base = cfIsoDate(isoDate) || today();
  const [y, mo, d] = base.split("-").map(Number);
  const dt = new Date(Date.UTC(y, mo - 1 + months, 1));
  const last = new Date(Date.UTC(dt.getUTCFullYear(), dt.getUTCMonth() + 1, 0)).getUTCDate();
  dt.setUTCDate(Math.min(d, last));
  return dt.toISOString().slice(0, 10);
}

function sbSuggestDue(startDate, modId) {
  const m = SB_MODALITIES.find(x => x.id === modId) || SB_MODALITIES[0];
  /* CapitalFlow: MONTHLY vence em +30 dias exatos (monthly.calculations.ts);
     INSTALLMENT_FIXED avança mês civil (installmentFixed/index.ts). */
  return m.id === "INSTALLMENT_FIXED"
    ? sbAddMonths(startDate || today(), 1)
    : addDays(startDate || today(), m.stepDays);
}

function sbCalcSchedule(principal, ratePct, modId, count, firstDue, presetIds) {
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
    const due =
      i === 0 ? startDue : m.id === "INSTALLMENT_FIXED" ? sbAddMonths(startDue, i) : addDays(startDue, m.stepDays * i);
    const amt = rnd(sp + si);
    list.push({
      id: (Array.isArray(presetIds) && presetIds[i]) || sbUuid(),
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
    loanId: sbUuid(),
    installmentIds: [],
    attemptedSig: "",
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
        esc(displayPersonName(c.name)) +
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
    "sheet cf-contract",
    "sheet-bg",
    "close",
    "Novo Contrato",
    '<div class="field"><label for="cf-name">Devedor (buscar ou cadastrar)</label><input id="cf-name" type="text" autocomplete="off" placeholder="Digite o nome ou selecione um cliente" value="' +
      esc(d.name) +
      '"><div id="cf-sugs" class="cfsugs"></div></div>' +
      '<div class="field"><label for="cf-phone">WhatsApp</label><input id="cf-phone" type="tel" placeholder="(00) 00000-0000" value="' +
      esc(d.phone) +
      '"></div>' +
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
      '<details class="cf-more"><summary>Mais opções</summary><div class="field"><label for="cf-doc">CPF / CNPJ</label><input id="cf-doc" type="text" placeholder="Opcional" value="' +
      esc(d.doc) +
      '"></div><div class="field"><label for="cf-origin">Origem dos recursos</label><select id="cf-origin">' +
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
      '"></div></div></details>' +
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
    el.innerHTML = "";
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
  const count = Math.max(1, Math.min(120, Math.floor(Number(($("#cf-cnt") && $("#cf-cnt").value) || d.count || 1))));
  const startDate = cfIsoDate(($("#cf-start") && $("#cf-start").value) || d.startDate) || today();
  const firstDue = cfIsoDate(($("#cf-due") && $("#cf-due").value) || d.firstDue) || sbSuggestDue(startDate, d.modality);
  const fine = Number(($("#cf-fine") && $("#cf-fine").value) || d.fine || 0);
  const dailyInt = Number(($("#cf-daily") && $("#cf-daily").value) || d.dailyInt || 0);
  const originRaw = ($("#cf-origin") && $("#cf-origin").value) || d.originVal || "DEFAULT:";
  const missing = [];
  if (!name) missing.push([$("#cf-name"), T("capitalflow.contractDebtor")]);
  if (!Number.isFinite(principal) || !(principal > 0)) missing.push([$("#cf-prin"), T("capitalflow.contractAmount")]);
  if (!Number.isFinite(rate) || rate < 0)
    missing.push([$("#cf-rate"), "Informe uma taxa de juros válida (maior ou igual a zero)."]);
  if (!Number.isFinite(fine) || fine < 0)
    missing.push([$("#cf-fine"), "Informe uma multa válida (maior ou igual a zero)."]);
  if (!Number.isFinite(dailyInt) || dailyInt < 0)
    missing.push([$("#cf-daily"), "Informe uma mora diária válida (maior ou igual a zero)."]);
  if (firstDue < startDate)
    missing.push([$("#cf-due"), "O primeiro vencimento não pode ser anterior à data do empréstimo."]);
  if (missing.length) {
    missing.forEach(([el, msg], i) => fieldError(el, msg, i === 0));
    return;
  }
  const phoneClean = (($("#cf-phone") && $("#cf-phone").value) || d.phone || "").replace(/\D/g, "");
  const docClean = (($("#cf-doc") && $("#cf-doc").value) || d.doc || "").replace(/\D/g, "");
  /* create_contract_atomic_v2 calcula v_fingerprint com p_contract.id e p_installments[].id:
     retry idêntico precisa reusar requestId + loanId + installmentIds; qualquer edição gira tudo. */
  const contractSig = [
    d.clientId || "",
    name,
    phoneClean,
    docClean,
    d.modality,
    principal.toFixed(2),
    rate,
    count,
    startDate,
    firstDue,
    fine,
    dailyInt,
    originRaw,
  ].join("|");
  if (d.attemptedSig && d.attemptedSig !== contractSig) {
    d.requestId = sbUuid();
    d.loanId = sbUuid();
    d.installmentIds = [];
  }
  if (!d.loanId) d.loanId = sbUuid();
  if (!Array.isArray(d.installmentIds) || d.installmentIds.length !== count) {
    d.installmentIds = Array.from({ length: count }, () => sbUuid());
  }
  d.attemptedSig = contractSig;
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
    const sch = sbCalcSchedule(principal, rate, d.modality, count, firstDue, d.installmentIds);
    const [oKindRaw, oIdRaw] = originRaw.split(":");
    const oKind = oKindRaw || "DEFAULT";
    const oId = oKind === "DEFAULT" ? null : oIdRaw || null;
    await sbRpc(
      "create_contract_atomic_v2",
      {
        p_contract: {
          id: d.loanId,
          owner_id: pid,
          operador_responsavel_id: null,
          client_id: clientId,
          status: "ATIVO",
          debtor_name: name,
          debtor_phone: phoneClean || null,
          debtor_document: docClean || null,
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
    const pulled = await sbPullWallet({ silent: true, afterWrite: true });
    snack(
      pulled && pulled.ok
        ? T("capitalflow.contractCreated", { name, amount: money(sch.totalToReceive, "BRL") })
        : T("capitalflow.contractCreated", { name, amount: money(sch.totalToReceive, "BRL") }) +
            " Sincronização pendente — atualize antes de emitir novamente."
    );
  } catch (e) {
    sbBusy = false;
    if (btn) {
      btn.disabled = false;
      btn.textContent = "Emitir Contrato";
    }
    snack(sbErrorMessage(e, T("capitalflow.contractError")));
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

/* strict: an invalid/missing date is "", never today (callers that need a
   ledger date fall back explicitly) */
function sbIsoDate(v) {
  return cfIsoDate(v);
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
  "Prazo extra ainda não está disponível: a atualização do banco será aplicada após a revisão. Nada foi salvo.";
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
  if (contratos.some(ct => ct && Object.prototype.hasOwnProperty.call(ct, "prazo_extra_ate"))) return contratos;
  try {
    const extraRows = await sbRestAll("contratos", "select=id," + SB_EXTRA_TERM_COLS, token);
    return sbMergeExtraTerm(contratos, extraRows);
  } catch (e) {
    if (sbIsMissingExtraTermColumn(e)) return contratos; // pré-migration: sync atual intacto
    throw e;
  }
}

/* Regras de ciclo por mês + datas reais por fatura (withCardCycleData do CF):
   cycle_settings e invoice_due/closing_dates NÃO são colunas do cartão, vivem
   em personal_wallet_card_cycle_settings / personal_wallet_card_invoice_facts.
   Se a leitura falhar, o sync segue mas pagar fatura desabilita (invoice null):
   sem a regra vigente o mês escolhido poderia divergir do CapitalFlow. */
async function sbFetchCardCycleData(token) {
  try {
    const [settings, facts] = await Promise.all([
      sbRestAll(
        "personal_wallet_card_cycle_settings",
        "select=id,card_id,effective_month,closing_mode,closing_day,closing_days_before_due,due_day,due_business_days",
        token
      ),
      sbRestAll("personal_wallet_card_invoice_facts", "select=id,card_id,due_month,due_date,closing_date", token),
    ]);
    return { ok: true, settings: settings || [], facts: facts || [] };
  } catch (e) {
    console.warn("[SimpleCapital][Supabase] card cycle rules", e && e.message ? e.message : e);
    return { ok: false, settings: [], facts: [] };
  }
}
function sbAttachCardCycleData(card, cycleData) {
  const closing = {};
  const due = {};
  (cycleData.facts || []).forEach(fact => {
    if (!fact || fact.card_id !== card.id) return;
    const month = String(fact.due_month).slice(0, 7) + "-01";
    if (fact.closing_date) closing[month] = String(fact.closing_date).slice(0, 10);
    if (fact.due_date) due[month] = String(fact.due_date).slice(0, 10);
  });
  card.cycle_settings = (cycleData.settings || []).filter(setting => setting && setting.card_id === card.id);
  card.invoice_closing_dates = closing;
  card.invoice_due_dates = due;
  return card;
}

async function sbPullWallet(opts) {
  const silent = !!(opts && opts.silent);
  const afterWrite = !!(opts && opts.afterWrite);
  if (sbPullPromise) {
    if (afterWrite) {
      try {
        await sbPullPromise;
      } catch (e) {
        /* ignore stale background pull error before post-write refresh */
      }
    } else if (silent) {
      return sbPullPromise;
    } else {
      return { ok: false, error: "Sincronização já em andamento." };
    }
  }
  sbPullBusy = true;
  if (!silent) render();
  const run = (async () => {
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
        acordos,
        acordoParcelas,
        rawPayables,
        payablePayments,
        payableSources,
        ipCfgRows,
        cardCycleData,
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
        sbRestAll("acordos_inadimplencia", "select=*", token),
        sbRestAll("acordo_parcelas", "select=*", token),
        sbRestAll("personal_wallet_payables", "select=*", token),
        sbRestAll("personal_wallet_payable_payments", "select=*", token),
        sbRestAll("personal_wallet_payable_payment_sources", "select=*", token),
        safeRest("perfis_config_infinitepay", "select=infinitepay_handle&limit=1"),
        sbFetchCardCycleData(token),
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
      const cfMetaSaved = sbSaveCfMeta(contratos || [], parcelas || [], acordos || [], acordoParcelas || []);

      const accColors = ["#082F6B", "#0E7490", "#059669", "#2563EB", "#7C3AED", "#D97706"];
      const cardColors = ["#0F172A", "#4F46E5", "#BE123C", "#0D9488"];

      const importedAccIds = new Set();
      const targetBalances = new Map();

      /* Remove stale cf- accounts/cards/txns/loans before upserting current CapitalFlow snapshot */
      S.accounts = S.accounts.filter(a => !String(a.id).startsWith("cf-"));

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
          /* instituição p/ exibição (item 32): banco mesmo com apelido curto */
          inst: (brand && brand.name) || String(a.bank_name || "").trim(),
          type: sbMapAccType(a.account_type),
          currency: "BRL",
          opening: 0,
          c: brand ? brand.col : accColors[i % accColors.length],
          i: brand ? "bank:" + brand.id : "",
          e: "",
          archived: !!a.archived_at,
        });
      });

      const invoiceCycles = sbCardInvoiceCycles(expenses, installments);
      const cardMeta = {};
      cards.forEach((c, i) => {
        const id = "cf-card-" + c.id;
        importedAccIds.add(id);
        /* ciclos pagáveis (mês + valor + vencimento) p/ personal_wallet_pay_invoice_partial,
         com a regra de ciclo do CF anexada; conta vinculada vira a origem sugerida.
         Sem ciclo — ou sem as regras de ciclo legíveis — invoice fica null e pagar desabilita.
         A posição (fatura atual/futuro/comprometido/disponível) sai dos mesmos ciclos
         efetivos, igual ao getCardCreditPosition do CF — nunca soma ingênua de parcelas. */
        sbAttachCardCycleData(c, cardCycleData);
        const pos = sbCardCreditPosition(c, expenses, installments, invoiceCycles.get(c.id) || []);
        const owed = pos.current;
        cardMeta[id] = {
          limit: pos.limit,
          current: pos.current,
          future: pos.future,
          committed: pos.committed,
          available: pos.available,
          status: String(c.status || ""),
          /* final do cartão p/ casar a sugestão de notificação bancária, quando o
             CapitalFlow o guarda (campo ou apelido "… final 1234") */
          last4: (() => {
            const raw = String(c.last_digits || c.last4 || c.card_last_digits || c.final || "");
            const m = raw.match(/(\d{4})$/) || String(c.nickname || "").match(/final\s*:?\s*(\d{4})\b/i);
            return m ? m[1] : "";
          })(),
          invoice: cardCycleData.ok ? sbPickPayableInvoice(c, invoiceCycles.get(c.id) || []) : null,
          linkedAccount: c.account_id ? "cf-acc-" + c.account_id : "",
        };
        targetBalances.set(id, -owed);
        const brand = findBankBrand(c.institution_key, c.issuer, c.nickname);
        sbUpsertById(S.accounts, {
          id,
          name: (c.nickname || c.issuer || "Cartão").trim(),
          inst: (brand && brand.name) || String(c.issuer || "").trim(),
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
      const outboxNow = sbLoadOutbox();
      const reconciled = new Set(outboxNow.filter(item => remoteRequests.has(item.requestId)).map(item => item.id));
      if (reconciled.size) sbSaveOutbox(outboxNow.filter(item => !reconciled.has(item.id)));
      S.txns = S.txns.filter(t => !String(t.id).startsWith("cf-") && !reconciled.has(t.id));
      S.loans = S.loans.filter(l => !String(l.id).startsWith("cf-"));

      let importedTxns = 0;

      (ops || []).forEach(op => {
        const amt = rnd(Math.abs(Number(op.amount || 0)));
        if (!amt) return;
        const opType = String(op.operation_type || "").toUpperCase();
        const fromId = op.from_account_id ? "cf-acc-" + op.from_account_id : "";
        const toId = op.to_account_id ? "cf-acc-" + op.to_account_id : "";
        const date = sbIsoDate(op.operation_date || op.created_at) || cfTodayManaus();
        const ts = op.created_at ? new Date(op.created_at).getTime() || Date.now() : Date.now();
        const note = String(op.description || "").trim();

        /* origem da operação (item 31): tipo/categoria/contrato crus do
           CapitalFlow acompanham o lançamento p/ derivar a natureza
           (consumo × retornável × transferência) na leitura, sem tocar
           valor/data/saldo. Sem isso, empréstimo concedido virava despesa
           comum e retorno de cliente virava receita pessoal. */
        const origin = {
          ...(opType ? { cfType: opType } : {}),
          ...(String(op.category || "").trim() ? { cfCat: String(op.category).trim() } : {}),
          ...(op.contract_id ? { cfContract: String(op.contract_id) } : {}),
        };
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
            ...origin,
          });
          importedTxns++;
        } else if (
          /* retorno de cliente entra como entrada retornável (LOAN_REPAYMENT
             e INCOME/RECEIPT vinculados), nunca como despesa nem receita */
          (opType === "INCOME" ||
            opType === "RECEIPT" ||
            opType === "LOAN_REPAYMENT" ||
            opType === "DEPOSIT" ||
            opType === "CREDIT" ||
            opType === "IN") &&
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
            ...origin,
          });
          importedTxns++;
        } else if (fromId && importedAccIds.has(fromId)) {
          /* PAYMENT só é liquidação de fatura com categoria de fatura/
             cartão (transferência, noSpend); PAYMENT Outros/vazio continua
             no consumo e no teto sinalizado, igual ao CapitalFlow */
          const nature =
            typeof classifyNature === "function"
              ? classifyNature({ type: "expense", cfType: opType, cfCat: op.category, cfContract: op.contract_id }, "")
              : null;
          sbUpsertById(S.txns, {
            id: "cf-op-" + op.id,
            type: "expense",
            amount: amt,
            account: fromId,
            cat: sbMapCat(op.category),
            date,
            note,
            ts,
            ...origin,
            ...(nature && nature.nature === "transfer" ? { noSpend: true } : {}),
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
          date: sbIsoDate(ex.expense_date || ex.created_at) || cfTodayManaus(),
          note: String(ex.description || "").trim(),
          ts: ex.created_at ? new Date(ex.created_at).getTime() || Date.now() : Date.now(),
          /* origem (item 31): empréstimo financiado no cartão é retornável
             pelo contract_id/categoria, e deduplica o LOAN_DISBURSEMENT */
          cfCard: true,
          /* compra parcelada (item 32): restantes + marca [PARC_INICIAL:N/M]
             derivam número/total/sentido sem migration; total exato quando
             a compra começou aqui, aproximado no meio do caminho */
          ...(() => {
            const tag = String(ex.notes || "").match(/\[PARC_INICIAL:(\d{1,3})\/(\d{1,3})\]/);
            const remaining = Math.max(1, Math.trunc(Number(ex.installment_count || 1)));
            const n = tag ? Math.trunc(Number(tag[1])) : 1;
            const total = tag ? Math.trunc(Number(tag[2])) : remaining;
            if (String(ex.notes || "").includes("[PARC_OFF]")) return { parc: { off: true } };
            if (!(total >= 2 && total <= 48 && n >= 1 && n <= total)) {
              /* count 1 no CapitalFlow é à vista autoritativo: descrição
                 com "em 10x" não recria parcela no histórico */
              const hint =
                typeof parseInstallmentText === "function" ? parseInstallmentText(ex.description, "manual") : null;
              return hint && !hint.ambiguous ? { parc: { off: true } } : {};
            }
            const perCents = Math.round((amt * 100) / Math.max(1, total - n + 1));
            return {
              parc: {
                n,
                total,
                kind: "per",
                perCents,
                ...(n === 1 ? { totalCents: Math.round(amt * 100) } : {}),
              },
            };
          })(),
          ...(String(ex.category || "").trim() ? { cfCat: String(ex.category).trim() } : {}),
          ...(ex.contract_id ? { cfContract: String(ex.contract_id) } : {}),
        });
        importedTxns++;
      });

      /* Map CapitalFlow client contracts -> SimpleCapital lendings. The debt
       itself (balance/status/next due) is derived by cf-engine.js from the
       cached metadata; the synthetic draw/payment pair below only anchors
       the loan in the local ledger (account alignment, offline fallback)
       and is sized so its local remainder matches the engine balance. */
      const defaultLoanAcc = firstActiveAccId || (S.accounts[0] && S.accounts[0].id) || "";
      const clientNameMap = new Map((clients || []).map(c => [c.id, c.name]));
      const cfMeta = cfLoadMeta();

      let importedLoans = 0;
      if (defaultLoanAcc) {
        (contratos || []).forEach(ct => {
          const contract = cfMeta ? cfMeta.contracts.get(ct.id) : null;
          if (!contract) return;
          const summary = cfContractSummary(
            contract,
            (cfMeta && cfMeta.installmentsByLoan.get(ct.id)) || [],
            (cfMeta && cfMeta.agreementsByLoan.get(ct.id)) || null
          );
          /* archived/settled contracts stay in the metadata cache only;
           a renegotiated contract with an active agreement IS imported */
          if (!summary.open) return;
          const principal = cfRound2(Math.abs(Number(ct.principal || 0))) || summary.principal;
          if (!principal && !summary.total) return;
          const paidSum = summary.paidTotal;
          const due = summary.nextDue || contract.nextDueDate || "";
          const onTop = cfRound2(Math.max(0, summary.total + paidSum - principal));
          const loanId = "cf-loan-" + ct.id;
          const person = (clientNameMap.get(ct.client_id) || ct.debtor_name || "Cliente").trim();
          const date = sbIsoDate(ct.start_date || ct.created_at) || cfTodayManaus();
          const ts = ct.created_at ? new Date(ct.created_at).getTime() || Date.now() : Date.now();
          const note = [contract.billingCycle, ct.interest_rate ? ct.interest_rate + "%" : "", ct.notes || ""]
            .filter(Boolean)
            .join(" · ");

          const extraTerm = sbExtraTermFromContract(ct);
          if (extraTerm && extraTerm.freeze) {
            /* restante da condição (acompanha parciais), não o valor da concessão */
            const offers = (parcelas || []).filter(
              x =>
                x &&
                x.loan_id === ct.id &&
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
            /* the CapitalFlow client, so the Capital list groups this client's contracts into one card (loans.js);
             homonyms with different client ids never merge */
            ...(ct.client_id ? { clientId: String(ct.client_id) } : {}),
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
            amount: principal || summary.total,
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
              note: "Recebido",
              ts: ts + 1,
            });
          }
          importedLoans++;
        });
      }
      /* Import obligations separately, including settled ones; movements already come from ops/expenses. */
      for (const payable of cfPayableSnapshot(
        payables,
        payablePayments,
        payableSources,
        expenses,
        ops,
        cfTodayManaus()
      )) {
        sbUpsertById(S.loans, payable);
      }

      /* Align each synced account's opening balance so SimpleCapital matches CapitalFlow's exact current balance */
      const curBals = balances();
      targetBalances.forEach((target, id) => {
        const targetAcc = S.accounts.find(a => a.id === id);
        if (!targetAcc) return;
        const computed = Number(curBals[id] || 0);
        targetAcc.opening = rnd(Number(targetAcc.opening || 0) + (target - computed));
      });

      if (!sess.lastSync && !silent && importedTxns > 0 && V.period === "day") {
        const todayKey = today();
        if (!S.txns.some(t => t.date === todayKey)) V.period = "month";
      }

      sess.lastSync = Date.now();
      sbSaveSession(sess);
      sbClearConfirmedPayAttempts(); // snapshot confirmado: libera o bloqueio pós-pagamento
      save();
      if (!cfMetaSaved)
        snack("Sincronizado, mas sem espaço para guardar os detalhes dos contratos; valores podem ficar defasados.");
      else if (!silent)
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
      return { ok: true };
    } catch (e) {
      const message = sbErrorMessage(e, T("capitalflow.syncError"));
      if (!silent) snack(message);
      return { ok: false, error: message };
    } finally {
      sbPullBusy = false;
      sbPullPromise = null;
      render();
    }
  })();
  sbPullPromise = run;
  return run;
}

function sbRtSend(msg) {
  if (!sbRtWs || sbRtWs.readyState !== 1) return;
  try {
    sbRtWs.send(JSON.stringify(msg));
  } catch (e) {
    /* ignore transient socket send errors */
  }
}

function sbRealtimePushToken(token) {
  if (!token || token === sbRtLastToken) return;
  sbRtLastToken = token;
  if (sbRtWs && sbRtWs.readyState === 1 && sbRtTopic) {
    sbRtSend({ topic: sbRtTopic, event: "access_token", payload: { access_token: token }, ref: String(++sbRtRef) });
  }
}

function sbRealtimeSchedulePull() {
  if (sbRtDebounce) clearTimeout(sbRtDebounce);
  sbRtDebounce = setTimeout(() => {
    sbRtDebounce = null;
    if (document.visibilityState === "hidden" || !sbIsConnected()) return;
    if (sbBusy) {
      sbRealtimeSchedulePull();
      return;
    }
    sbPullWallet({ silent: true, afterWrite: true }).catch(e =>
      console.warn("[SimpleCapital][Realtime] pull", e && e.message ? e.message : e)
    );
  }, SB_RT_DEBOUNCE_MS);
}

function sbRealtimeClose() {
  if (sbRtHeartbeat) {
    clearInterval(sbRtHeartbeat);
    sbRtHeartbeat = null;
  }
  if (sbRtReconnect) {
    clearTimeout(sbRtReconnect);
    sbRtReconnect = null;
  }
  if (sbRtPause) {
    clearTimeout(sbRtPause);
    sbRtPause = null;
  }
  if (sbRtDebounce) {
    clearTimeout(sbRtDebounce);
    sbRtDebounce = null;
  }
  const ws = sbRtWs;
  sbRtWs = null;
  sbRtTopic = "";
  if (ws) {
    ws.onopen = ws.onmessage = ws.onerror = ws.onclose = null;
    try {
      ws.close();
    } catch (e) {
      /* ignore */
    }
  }
}

async function sbRealtimeOpen() {
  if (typeof WebSocket !== "function" || document.visibilityState === "hidden") return;
  if (sbRtWs && (sbRtWs.readyState === 0 || sbRtWs.readyState === 1)) return;
  const cached = sbLoadSession();
  if (!cached || !cached.access_token || !cached.user || !cached.user.id) return;
  let sess = cached;
  try {
    sess = await sbEnsureSession();
  } catch (e) {
    sbRealtimeScheduleReconnect();
    return;
  }
  if (!sess || !sess.access_token || !sess.user || !sess.user.id || document.hidden) return;
  if (sbRtWs && (sbRtWs.readyState === 0 || sbRtWs.readyState === 1)) return;

  const userId = String(sess.user.id);
  const topic = "realtime:sc-" + userId;
  const wsUrl =
    SB_URL.replace(/^https:/, "wss:").replace(/^http:/, "ws:") +
    "/realtime/v1/websocket?apikey=" +
    encodeURIComponent(SB_ANON_KEY) +
    "&vsn=1.0.0";

  let ws;
  try {
    ws = new WebSocket(wsUrl);
  } catch (e) {
    sbRealtimeScheduleReconnect();
    return;
  }
  sbRtWs = ws;
  sbRtTopic = topic;
  sbRtLastToken = sess.access_token;

  ws.onopen = () => {
    if (sbRtWs !== ws) return;
    sbRtBackoff = 2000;
    sbRtSend({
      topic,
      event: "phx_join",
      payload: {
        config: {
          broadcast: { ack: false, self: false },
          presence: { key: "" },
          postgres_changes: SB_RT_TABLES.map(t => ({
            event: "*",
            schema: "public",
            table: t.table,
            ...(t.filter ? { filter: t.filter + "=eq." + userId } : {}),
          })),
        },
        access_token: sess.access_token,
      },
      ref: String(++sbRtRef),
    });
    if (sbRtHeartbeat) clearInterval(sbRtHeartbeat);
    sbRtHeartbeat = setInterval(() => {
      sbRtSend({ topic: "phoenix", event: "heartbeat", payload: {}, ref: String(++sbRtRef) });
    }, SB_RT_HEARTBEAT_MS);
  };

  ws.onmessage = ev => {
    if (sbRtWs !== ws) return;
    let msg;
    try {
      msg = JSON.parse(String(ev.data || ""));
    } catch (e) {
      return;
    }
    if (!msg) return;
    if (msg.event === "postgres_changes") {
      sbRealtimeSchedulePull();
    } else if (msg.event === "phx_reply" && msg.topic === topic && msg.payload && msg.payload.status === "ok") {
      if (sbRtSubscribedOnce) sbRealtimeSchedulePull();
      sbRtSubscribedOnce = true;
    }
  };

  ws.onerror = () => {
    /* onclose handles reconnect with backoff */
  };

  ws.onclose = () => {
    if (sbRtWs !== ws) return;
    sbRtWs = null;
    sbRtTopic = "";
    if (sbRtHeartbeat) {
      clearInterval(sbRtHeartbeat);
      sbRtHeartbeat = null;
    }
    if (document.visibilityState !== "hidden" && sbIsConnected()) sbRealtimeScheduleReconnect();
  };
}

function sbRealtimeScheduleReconnect() {
  if (sbRtReconnect || document.visibilityState === "hidden" || !sbIsConnected()) return;
  const delay = sbRtBackoff;
  sbRtBackoff = Math.min(30000, sbRtBackoff * 2);
  sbRtReconnect = setTimeout(() => {
    sbRtReconnect = null;
    sbRealtimeOpen();
  }, delay);
}

function sbAutoSync() {
  const sync = () => {
    if (document.visibilityState === "hidden") return;
    if (sbBusy || sbPullBusy) return;
    const now = Date.now();
    if (now - sbLastAutoSyncAt < 15000) return;
    const sess = sbLoadSession();
    if (sess && sess.access_token) {
      sbLastAutoSyncAt = now;
      sbFlushOfflineQueue({ silent: true })
        .then(() => sbPullWallet({ silent: true }))
        .then(() => maybeOpenBalanceCheck())
        .catch(e => console.warn("[SimpleCapital][Supabase] automatic sync", e && e.message ? e.message : e));
    }
  };
  const onVisibility = () => {
    if (document.visibilityState === "hidden") {
      if (sbRtPause) clearTimeout(sbRtPause);
      sbRtPause = setTimeout(() => {
        sbRtPause = null;
        sbRealtimeClose();
      }, SB_RT_PAUSE_MS);
      return;
    }
    if (sbRtPause) {
      clearTimeout(sbRtPause);
      sbRtPause = null;
    }
    sbRealtimeOpen();
    sync();
  };
  const onOnline = () => {
    sbRtBackoff = 2000;
    if (sbRtReconnect) {
      clearTimeout(sbRtReconnect);
      sbRtReconnect = null;
    }
    sbRealtimeOpen();
    sync();
  };

  if (sbSyncTimer) clearInterval(sbSyncTimer);
  if (!sbAutoSyncBound) {
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("focus", sync);
    window.addEventListener("online", onOnline);
    sbAutoSyncBound = true;
  }
  sbRealtimeOpen();
  sync();
  sbSyncTimer = setInterval(sync, 5 * 60 * 1000);
}

let DONATE_AMT = 10;
let DONATE_CUSTOM = false;
/* A conta InfinitePay que recebe o apoio é fixa e embutida: quem apoia só escolhe o valor e paga
   (Pix ou cartão, sem precisar ter conta InfinitePay). Nunca editável na tela. */
const SB_DONATE_HANDLE = "socrateslever";

function sbOpenDonateSheet() {
  DONATE_AMT = 10;
  DONATE_CUSTOM = false;
  const presets = [5, 10, 20];
  showSheet(
    "#sheet",
    "sheet",
    "sheet-bg",
    "close",
    T("capitalflow.donateTitle"),
    '<p class="muted small" style="margin:0 0 12px">' +
      TH("capitalflow.donateHint") +
      "</p>" +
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
      '<button type="button" class="stab" data-act="dn-pick" data-v="custom" aria-selected="false">' +
      TH("capitalflow.custom") +
      "</button></div>" +
      '<div class="field" id="dn-custom-wrap" hidden><label for="dn-val">' +
      TH("capitalflow.otherAmount") +
      '</label><input id="dn-val" type="number" step="0.01" min="1" placeholder="25,00"></div>' +
      '<div id="dn-sum" class="cardsub-sum"><span>' +
      TH("capitalflow.donateVia") +
      "</span><b>" +
      esc(money(DONATE_AMT, "BRL")) +
      "</b></div>" +
      '<div class="gap"></div>' +
      '<button class="btn" id="dn-go" data-act="dn-submit">' +
      TH("capitalflow.payInfinite") +
      "</button>"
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
  if (el)
    el.innerHTML =
      "<span>" + TH("capitalflow.donateVia") + "</span><b>" + esc(money(amt > 0 ? amt : 0, "BRL")) + "</b>";
}

async function sbSubmitDonate() {
  const amt = DONATE_CUSTOM ? rnd(Number(($("#dn-val") && $("#dn-val").value) || 0)) : DONATE_AMT;
  const handle = SB_DONATE_HANDLE;
  if (!(amt >= 1)) {
    fieldError($("#dn-val"), T("capitalflow.donationMin"));
    return;
  }
  const btn = $("#dn-go");
  if (btn) {
    btn.disabled = true;
    btn.textContent = T("capitalflow.generatingLink");
  }
  const cents = Math.round(amt * 100);
  const orderNsu = "sc-doacao-" + Date.now();
  const redirectUrl =
    typeof location !== "undefined" && location.hostname && location.hostname !== "appassets.androidplatform.net"
      ? location.href
      : "https://socrateslever1.github.io/simplecapital/";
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
    btn.textContent = T("capitalflow.payInfinite");
  }
  closeSheet();
  window.open(checkoutUrl, "_blank", "noopener");
  snack(T("capitalflow.checkoutOpened", { amount: money(amt, "BRL") }));
}

let CF_RECV = null;

/*
 * Receber (CapitalFlow parity): the suggested amount and the cap are the
 * active payment offer when there is one, otherwise the cf-engine debt of
 * the installment (agreement schedule when an agreement is active),
 * installments ordered by due date. Allocation is interest -> charges ->
 * capital. Agreement receipts go through process_agreement_payment_routed
 * (destination mandatory) and offer receipts through the offer RPCs,
 * mirroring CapitalFlow; a plain receipt uses the V4 server preview and
 * commits exactly the preview reviewed by the user.
 */
function sbReceiveRows(cfLoanId) {
  const meta = cfLoadMeta();
  const contract = meta ? meta.contracts.get(cfLoanId) : null;
  if (!contract) return { contract: null, agreement: null, rows: [] };
  const agreement = sbLoadAgreement(cfLoanId);
  const todayRef = cfTodayManaus();
  if (!cfContractSummary(contract, sbLoadParcelas(cfLoanId), agreement, todayRef).open)
    return { contract, agreement, rows: [] };
  if (cfAgreementActive(agreement)) {
    const rows = (agreement.installments || [])
      .filter(inst => !cfIsPaidInstallment(inst, contract.status))
      .map(inst => {
        const debt = cfAgreementDebt(inst, todayRef, contract.status);
        return { inst, debt, cap: debt.total, offer: { active: false, amount: 0, type: "" }, agreement: true };
      })
      .filter(row => row.cap > CF_ZERO)
      .sort(
        (a, b) =>
          String(a.inst.dueDate || "9999-12-31").localeCompare(String(b.inst.dueDate || "9999-12-31")) ||
          a.inst.number - b.inst.number
      );
    return { contract, agreement, rows };
  }
  const rows = sbLoadParcelas(cfLoanId)
    .filter(inst => !cfIsPaidInstallment(inst, contract.status))
    .map(inst => {
      const debt = cfInstallmentDebt(contract, inst, todayRef, null);
      const offer = cfOffer(inst, todayRef);
      return { inst, debt, cap: offer.active ? offer.amount : debt.total, offer, agreement: false };
    })
    .filter(row => row.cap > CF_ZERO);
  return { contract, agreement: null, rows };
}

const SB_INSTALLMENT_LABEL = { paid: "Quitada", overdue: "Em atraso", partial: "Parcial", pending: "Pendente" };
const SB_INSTALLMENT_BADGE = { paid: "cleared", overdue: "overdue", partial: "partly", pending: "active" };

function sbReceiveRowState(row) {
  const inst = row.inst;
  return inst.dueDate && inst.dueDate < cfTodayManaus()
    ? "overdue"
    : cfNum(row.agreement ? inst.paidAmount : inst.paidTotal) > 0
      ? "partial"
      : "pending";
}

/* Partial use of a special offer is forbidden if discount was allocated
   to overdue charges beyond explicit fine/mora waivers (same database rule). */
function sbOfferRequiresFull(inst) {
  return (
    String(inst.paymentOfferType || "").toUpperCase() === "INTEREST_RENEWAL" ||
    cfNum(inst.paymentOfferLateFeeForgiven) >
      cfNum(inst.paymentOfferFineForgiven) + cfNum(inst.paymentOfferDailyInterestForgiven) + 0.005
  );
}

function sbReceiveRowContent(row, frozen) {
  const inst = row.inst;
  const state = sbReceiveRowState(row);
  return (
    '<span class="cf-installment-main"><strong>' +
    (row.agreement ? "Acordo · Parcela " : "Parcela ") +
    esc(String(inst.number)) +
    '</strong><span class="cf-installment-date">' +
    esc(inst.dueDate ? dayLabel(inst.dueDate) : "—") +
    '</span><span class="st ' +
    SB_INSTALLMENT_BADGE[state] +
    '">' +
    SB_INSTALLMENT_LABEL[state] +
    "</span>" +
    (row.offer.active
      ? "<small>" +
        (frozen ? "Valor congelado" : "Condição especial") +
        (sbOfferRequiresFull(inst) ? " · pagamento integral" : "") +
        "</small>"
      : "") +
    '</span><strong class="cf-installment-amount">' +
    esc(money(row.cap, "BRL")) +
    "</strong>"
  );
}

function sbReceiveInstallmentChips(rows, selected, frozen) {
  if (!rows.length) return '<p class="muted small">Nenhuma parcela pendente encontrada</p>';
  const current = rows.find(row => row.inst.id === selected) || rows[0];
  return (
    '<details class="cf-recv-picker"><summary class="cf-installment-card" data-state="' +
    sbReceiveRowState(current) +
    '"><span class="cf-recv-current-body">' +
    sbReceiveRowContent(current, frozen) +
    '</span><span class="cf-recv-picker-action">Alterar parcela · ' +
    rows.length +
    " em aberto</span></summary>" +
    '<div class="cf-recv-options" role="group" aria-label="Parcelas em aberto">' +
    rows
      .map(
        row =>
          '<button type="button" class="cf-installment-card cf-recv-installment" data-state="' +
          sbReceiveRowState(row) +
          '" data-act="cf-recv-inst" data-v="' +
          esc(row.inst.id) +
          '" aria-pressed="' +
          (row.inst.id === selected) +
          '">' +
          sbReceiveRowContent(row, frozen) +
          "</button>"
      )
      .join("") +
    "</div></details>"
  );
}

/* The contract list is a snapshot for today; the receipt is for its selected date. */
function sbReceiptRowForDate(contract, row, date) {
  const debt = row.agreement
    ? cfAgreementDebt(row.inst, date, contract && contract.status)
    : cfInstallmentDebt(contract, row.inst, date, null);
  return { ...row, debt, cap: row.offer.active ? row.offer.amount : debt.total };
}

/* Forgiveness uses the balance components of the same parity engine. The
   backend still supplies the authoritative preview with the final allocation. */
function sbReceiptTerms(row, mode, custom, settle) {
  const debt = row.debt;
  let late = 0;
  let interest = 0;
  let rpcMode = mode || "NONE";
  if (row.offer.active) return { mode: "NONE", requested: 0, cap: row.cap, debt, settle: false };
  if (row.agreement) {
    const forgive = rpcMode === "AGREEMENT";
    return {
      mode: forgive ? "AGREEMENT" : "NONE",
      requested: 0,
      cap: forgive ? debt.principal : row.cap,
      debt,
      settle: false,
    };
  }
  if (rpcMode === "FINE_ONLY" || rpcMode === "MORA_ONLY") {
    if (debt.lateFee > CF_ZERO && debt.finePart + debt.moraPart < debt.lateFee - CF_ZERO)
      throw new Error(
        "O detalhamento dos encargos não está disponível. Escolha o desconto em valor ou o perdão integral."
      );
    late = rpcMode === "FINE_ONLY" ? debt.finePart : debt.moraPart;
  } else if (rpcMode === "FINE_AND_MORA") late = debt.lateFee;
  else if (rpcMode === "TOTAL_CHARGES") {
    late = debt.lateFee;
    interest = debt.interest;
  } else if (rpcMode === "CUSTOM") {
    const n = Number(custom);
    if (!Number.isFinite(n) || n < 0 || n > debt.lateFee + 0.001 || Math.abs(n * 100 - Math.round(n * 100)) > 0.000001)
      throw new Error("Informe um desconto válido de até duas casas decimais, limitado aos encargos.");
    late = cfRound2(n);
    rpcMode = late > 0 ? "FINE_AND_MORA" : "NONE";
  } else if (rpcMode !== "NONE") throw new Error("Modalidade de desconto inválida.");
  const cap = cfRound2(Math.max(0, debt.total - late - interest));
  return {
    mode: rpcMode,
    requested: late,
    cap,
    debt: { ...debt, interest: cfRound2(debt.interest - interest), lateFee: cfRound2(debt.lateFee - late), total: cap },
    settle: !!settle,
  };
}

/* Settlement offer: mirror CapitalFlow's paymentOffers.service.ts, including
   the distribution of preserved late fees, then use the checked server RPC. */
function sbSettlementOfferTerms(contract, row, mode, value, waive) {
  const inst = row.inst;
  const base = cfRound2(Math.max(0, cfNum(inst.principalRemaining)) + Math.max(0, cfNum(inst.interestRemaining)));
  const fineCalculated = cfRound2(Math.max(0, cfNum(row.debt.finePart)));
  const moraCalculated = cfRound2(Math.max(0, cfNum(row.debt.moraPart)));
  const calculated = cfRound2(fineCalculated + moraCalculated);
  const late = cfRound2(Math.max(calculated, Math.max(0, cfNum(inst.lateFeeAccrued))));
  const fine =
    calculated > 0
      ? cfRound2((late * fineCalculated) / calculated)
      : late > 0 && cfNum(contract.finePercent) > 0
        ? late
        : 0;
  const mora = cfRound2(late - fine);
  const waiveFine = ["FINE_ONLY", "FINE_AND_MORA"].includes(waive);
  const waiveMora = ["MORA_ONLY", "FINE_AND_MORA"].includes(waive);
  const subtotal = cfRound2(base + late - (waiveFine ? fine : 0) - (waiveMora ? mora : 0));
  const n = Number(value);
  if (!Number.isFinite(n) || n < 0 || Math.abs(n * 100 - Math.round(n * 100)) > 0.000001)
    throw new Error("Informe um valor ou percentual válido.");
  if (!["NONE", "TARGET", "VALUE", "PERCENT"].includes(mode)) throw new Error("Modalidade inválida.");
  if (mode === "PERCENT" && n > 100) throw new Error("O percentual deve estar entre 0 e 100.");
  const discount =
    mode === "TARGET"
      ? cfRound2(subtotal - n)
      : mode === "VALUE"
        ? n
        : mode === "PERCENT"
          ? cfRound2((subtotal * n) / 100)
          : 0;
  const amount = cfRound2(subtotal - discount);
  if (discount < 0 || amount <= 0.05) throw new Error("Informe valor maior que R$ 0,05 e até o saldo disponível.");
  return { subtotal, amount, discount, waiveFine, waiveMora, fine, mora };
}

let CF_OFFER = null;
function sbOpenOfferSheet(loanId) {
  const l = loan(loanId);
  if (!l || !String(loanId).startsWith("cf-loan-") || !sbIsConnected()) {
    snack("Conecte sua conta para negociar.");
    return;
  }
  const cfId = String(loanId).slice("cf-loan-".length);
  if (sbPayAttemptFor("receipt", cfId)) {
    snack("Conclua a sincronização ou recuperação do recebimento anterior antes de negociar.");
    return;
  }
  const data = sbReceiveRows(cfId);
  const info = loanInfo(l);
  if (
    data.agreement ||
    !data.rows.length ||
    !data.contract ||
    (info.extraActive && info.extraTerm && info.extraTerm.freeze)
  ) {
    snack("A negociação por condição exige parcelas abertas sem acordo nem prazo congelado.");
    return;
  }
  CF_OFFER = { loanId, cfId, contract: data.contract, rows: data.rows, instId: data.rows[0].inst.id };
  const first = data.rows[0];
  const date = cfTodayManaus();
  showSheet(
    "#sheet",
    "sheet cf-receive-sheet",
    "sheet-bg",
    "close",
    "Condição de recebimento",
    '<label class="field"><span>Parcela</span><select id="of-inst">' +
      data.rows
        .map(
          row =>
            '<option value="' +
            esc(row.inst.id) +
            '">Parcela ' +
            esc(String(row.inst.number)) +
            " · " +
            esc(dayLabel(row.inst.dueDate)) +
            " · " +
            esc(money(row.cap, "BRL")) +
            "</option>"
        )
        .join("") +
      '</select></label><div class="cfrow2"><label class="field"><span>Data combinada</span><input id="of-date" type="date" value="' +
      date +
      '"></label><label class="field"><span>Validade</span><input id="of-until" type="date" value="' +
      esc(first.offer.active ? first.offer.validUntil : date) +
      '"></label></div>' +
      '<label class="field"><span>Dispensar encargos</span><select id="of-waive"><option value="NONE">Não dispensar</option><option value="FINE_ONLY">Multa</option><option value="MORA_ONLY">Mora</option><option value="FINE_AND_MORA">Multa e mora</option></select></label>' +
      '<label class="field"><span>Condição de quitação</span><select id="of-mode"><option value="NONE">Saldo sem desconto adicional</option><option value="TARGET">Valor combinado</option><option value="VALUE">Desconto em reais</option><option value="PERCENT">Desconto em percentual</option></select></label>' +
      '<label class="field" id="of-value-field" hidden><span id="of-value-label">Valor</span><input id="of-value" type="number" min="0" step="0.01" value="0"></label>' +
      '<label class="field"><span>Observação (opcional)</span><textarea id="of-note" maxlength="300" rows="2"></textarea></label>' +
      '<div id="of-preview"></div><p class="muted small" id="of-error"></p><button class="btn" id="of-go" data-act="cf-offer-submit">Salvar condição</button>' +
      '<button class="btn tonal" id="of-cancel" data-act="cf-offer-cancel"' +
      (first.offer.active ? "" : " hidden") +
      ">Cancelar condição vigente</button>"
  );
  sbOfferChange("");
}

function sbOfferChange(id) {
  const o = CF_OFFER;
  if (!o || !$("#of-inst")) return;
  o.instId = $("#of-inst").value;
  const row = o.rows.find(x => x.inst.id === o.instId);
  if (!row) return;
  if (id === "of-inst") {
    $("#of-until").value = row.offer.active ? row.offer.validUntil : cfTodayManaus();
    $("#of-mode").value = "NONE";
    $("#of-value").value = "0";
    $("#of-waive").value = "NONE";
    /* a observação digitada não some ao trocar de parcela (item 36) */
  }
  const mode = $("#of-mode").value;
  $("#of-value-field").hidden = mode === "NONE";
  $("#of-value-label").textContent =
    mode === "TARGET" ? "Valor combinado (R$)" : mode === "PERCENT" ? "Desconto (%)" : "Desconto (R$)";
  const cancel = $("#of-cancel");
  cancel.hidden = !row.offer.active;
  $("#of-go").textContent = row.offer.active ? "Substituir condição vigente" : "Salvar condição";
  try {
    const terms = sbSettlementOfferTerms(o.contract, row, mode, $("#of-value").value, $("#of-waive").value);
    $("#of-error").textContent = "";
    clearFieldError($("#of-value"));
    $("#of-preview").innerHTML =
      '<div class="cf-schedule-metrics">' +
      [
        ["Subtotal", terms.subtotal],
        ["Desconto", terms.discount],
        ["Valor combinado", terms.amount],
      ]
        .map(
          ([label, amount]) => "<div><span>" + label + "</span><strong>" + esc(money(amount, "BRL")) + "</strong></div>"
        )
        .join("") +
      "</div>" +
      (row.offer.active
        ? '<p class="muted small">A condição vigente de ' +
          esc(money(row.offer.amount, "BRL")) +
          " será substituída.</p>"
        : "");
    $("#of-go").disabled = false;
  } catch (e) {
    $("#of-preview").innerHTML = "";
    $("#of-error").textContent = sbErrorMessage(e);
    $("#of-go").disabled = true;
    /* o motivo também fica no campo que o causou, sem roubar o foco da digitação */
    const valueEl = $("#of-value");
    if (valueEl && !$("#of-value-field").hidden) fieldError(valueEl, sbErrorMessage(e), false);
  }
}

async function sbSubmitOffer(cancel) {
  const o = CF_OFFER;
  if (!o || sbBusy || !$("#of-inst")) return;
  const row = o.rows.find(x => x.inst.id === $("#of-inst").value);
  if (!row || sbPayAttemptFor("receipt", o.cfId)) return snack("Sincronize e revise a parcela antes de negociar.");
  if (cancel && !row.offer.active) return;
  const agreedDate = cfIsoDate($("#of-date").value);
  const until = cfIsoDate($("#of-until").value);
  let args;
  try {
    if (cancel) args = { p_loan_id: o.cfId, p_installment_id: row.inst.id, p_reason: "Cancelada pelo operador" };
    else {
      if (!agreedDate || !until || agreedDate > until || until < cfTodayManaus()) {
        const badEl = !agreedDate || agreedDate > until ? $("#of-date") : $("#of-until");
        fieldError(badEl, "Confira a data combinada e a validade: a validade precisa ser hoje ou depois dela.");
        return;
      }
      const terms = sbSettlementOfferTerms(
        o.contract,
        row,
        $("#of-mode").value,
        $("#of-value").value,
        $("#of-waive").value
      );
      args = {
        p_loan_id: o.cfId,
        p_installment_id: row.inst.id,
        p_agreed_date: agreedDate,
        p_valid_until: until,
        p_discount_value: terms.discount,
        p_waive_fine: terms.waiveFine,
        p_waive_daily_interest: terms.waiveMora,
        p_note: $("#of-note").value.trim() || null,
        p_expected_subtotal: terms.subtotal,
        p_expected_amount: terms.amount,
      };
    }
  } catch (e) {
    $("#of-error").textContent = sbErrorMessage(e);
    return;
  }
  sbBusy = true;
  const button = $(cancel ? "#of-cancel" : "#of-go");
  button.disabled = true;
  try {
    const sess = await sbEnsureSession();
    const result = await sbRpc(
      cancel ? "cancel_installment_payment_offer" : "set_installment_payment_offer_checked",
      args,
      sess.access_token
    );
    if (!result || result.success !== true)
      throw new Error("O servidor não confirmou a condição. Sincronize e confira.");
    if (CF_OFFER === o && $("#of-inst")) {
      CF_OFFER = null;
      closeSheet();
    }
    const pulled = await sbPullWallet({ silent: true, afterWrite: true });
    snack(
      pulled && pulled.ok
        ? cancel
          ? "Condição cancelada."
          : "Condição salva e sincronizada."
        : "Condição registrada; sincronize antes de editar novamente."
    );
  } catch (e) {
    const msg =
      e && e.code === "40001"
        ? "Saldo alterado. Sincronize e reabra para revisar o valor combinado."
        : "Não foi possível confirmar a condição. Sincronize antes de tentar novamente: " + sbErrorMessage(e);
    if (CF_OFFER === o && $("#of-error")) $("#of-error").textContent = msg;
    else snack(msg);
  } finally {
    sbBusy = false;
    button.disabled = false;
  }
}

function sbReceiveBreakdown(row) {
  if (!row) return "";
  const parts = [
    ["Capital", row.debt.principal],
    ["Juros", row.debt.interest],
    ["Encargos", row.debt.lateFee],
  ];
  const note = row.offer.active
    ? "Condição especial: " +
      (row.offer.type === "INTEREST_RENEWAL" ? "renovação de juros" : "quitação") +
      " · válida até " +
      dayLabel(row.offer.validUntil) +
      " · " +
      money(row.offer.amount, "BRL")
    : row.debt.daysLate > 0
      ? row.debt.daysLate + (row.debt.daysLate === 1 ? " dia de atraso" : " dias de atraso")
      : "";
  return (
    '<div id="rc-breakdown"><div class="cf-schedule-metrics cf-recv-breakdown">' +
    parts
      .map(
        ([name, value]) =>
          "<div><span>" + name + "</span><strong>" + esc(money(Number(value), "BRL")) + "</strong></div>"
      )
      .join("") +
    "</div>" +
    (note ? '<small class="cf-schedule-note">' + esc(note) + "</small>" : "") +
    "</div>"
  );
}

function sbReceiveDestinationChips(list, selected, required) {
  const bals = balances();
  const choices = list.filter(a => a.type !== "card" && String(a.id).startsWith("cf-acc-"));
  return (
    '<div class="chips cf-recv-chips" id="rc-dest-box" role="group" aria-label="Conta de destino">' +
    (required
      ? ""
      : '<button class="chip" data-act="cf-recv-dest" data-v="" aria-pressed="' +
        !selected +
        '"><span class="chn">Padrão</span></button>') +
    choices
      .map(
        a =>
          '<button class="chip lead acchip acstack" data-act="cf-recv-dest" data-v="' +
          esc(a.id.slice("cf-acc-".length)) +
          '" aria-pressed="' +
          (a.id.slice("cf-acc-".length) === selected) +
          '"' +
          accVar(a) +
          ">" +
          chipEmb(accEmb(a)) +
          '<span class="chn" dir="auto">' +
          esc(a.name) +
          '</span><span class="chbal">' +
          figHTML(money(bals[a.id] || 0, a.currency)) +
          "</span></button>"
      )
      .join("") +
    "</div>"
  );
}

/* Contract sheet schedule (cfScheduleRows): every installment of the current
   schedule — the agreement's when one is active, never the replaced originals
   beside it. A collectible row opens Receber with that installment preselected;
   settled/legacy rows are shown as closed and cannot be received. */
function sbScheduleHtml(l) {
  const cfLoanId = String(l.id).slice("cf-loan-".length);
  const meta = cfLoadMeta();
  const contract = meta ? meta.contracts.get(cfLoanId) : null;
  if (!contract) return '<p class="muted small">Sincronize sua conta para consultar as parcelas deste contrato.</p>';
  const { rows, summary } = cfScheduleRows(
    contract,
    (meta && meta.installmentsByLoan.get(cfLoanId)) || [],
    sbLoadAgreement(cfLoanId)
  );
  if (!rows.length) return '<p class="muted small">Cronograma indisponível. Sincronize sua conta.</p>';
  const own = "loan:" + l.id;
  const figure = value => figHTML(money(value, "BRL"), own);
  const receiptRows = new Map(sbReceiveRows(cfLoanId).rows.map(row => [row.inst.id, row]));
  // The parity engine already returns chronological rows. Partition only the
  // presentation, preserving that order and the original installment IDs.
  const renderRow = row => {
    const receiptRow = receiptRows.get(row.id);
    const canReceive = row.collectible && !!receiptRow && sbIsConnected();
    const inner =
      '<span class="mid"><span class="d">' +
      (row.agreement ? "Acordo · Parcela " : "Parcela ") +
      esc(String(row.number || "—")) +
      " de " +
      summary.count +
      '</span><span class="s">' +
      esc(row.dueDate ? dayLabel(row.dueDate) : "—") +
      ' <span class="st ' +
      SB_INSTALLMENT_BADGE[row.state] +
      '">' +
      esc(SB_INSTALLMENT_LABEL[row.state]) +
      '</span></span><span class="s">Valor: ' +
      figure(row.amount) +
      " · Recebido: " +
      figure(row.paid) +
      '</span></span><span class="a">' +
      figure(row.state === "paid" ? row.paid : receiptRow ? receiptRow.cap : row.remaining) +
      (canReceive
        ? "<small>Receber</small>"
        : row.state === "paid"
          ? "<small>Recebido</small>"
          : row.collectible && receiptRow
            ? "<small>Sem conexão</small>"
            : "<small>Sem cobrança</small>") +
      "</span>";
    const rowAttrs = ' class="tx cf-installment-card" data-state="' + esc(row.state) + '"';
    return canReceive
      ? '<button type="button"' +
          rowAttrs +
          ' data-act="cf-recv-open" data-v="' +
          esc(l.id + "|" + row.id) +
          '">' +
          inner +
          "</button>"
      : "<div" + rowAttrs + ">" + inner + "</div>";
  };
  const open = rows.filter(row => row.state !== "paid");
  const paid = rows.filter(row => row.state === "paid");
  const group = (label, items) =>
    items.length
      ? '<div class="cf-schedule-group"><h4>' +
        label +
        " (" +
        items.length +
        ')</h4><div class="list">' +
        items.map(renderRow).join("") +
        "</div></div>"
      : "";
  return (
    '<div class="sec">' +
    (summary.agreement
      ? "Cronograma do acordo · "
      : contract.billingCycle === "INSTALLMENT_FIXED"
        ? "Contrato parcelado · "
        : "Cronograma · ") +
    summary.count +
    '</div><div class="cf-schedule-metrics">' +
    [
      ["Total previsto", summary.total],
      ["Recebido", summary.paid],
      ["Restante nominal", summary.left],
      ["Vencido nominal", summary.overdue],
    ]
      .map(([name, value]) => "<div><span>" + name + "</span><strong>" + figure(value) + "</strong></div>")
      .join("") +
    '</div><small class="cf-schedule-note">Valores a receber incluem encargos de atraso calculados hoje.</small><div class="cf-schedule-scroll" role="region" aria-label="Parcelas do contrato">' +
    group("Em aberto", open) +
    group("Quitadas", paid) +
    "</div>"
  );
}

/* Modalidade/descrição do recebimento (item 39): leitura do valor sobre
   o mesmo motor — nenhuma regra financeira nova. */
function sbReceiveCurrentRow() {
  return CF_RECV ? CF_RECV.rows.find(x => x.inst.id === CF_RECV.instId) || null : null;
}
function sbReceiveTermsSafe(row) {
  try {
    return sbReceiptTerms(row, CF_RECV.forgiveness, CF_RECV.customForgiveness, CF_RECV.settlement === "settle");
  } catch (e) {
    return sbReceiptTerms(row, "NONE", 0, false);
  }
}
function sbReceiveModality() {
  const row = sbReceiveCurrentRow();
  if (!row || typeof bankNotifReceiptModality !== "function") return "PARTIAL";
  const terms = sbReceiveTermsSafe(row);
  return bankNotifReceiptModality(
    Number(CF_RECV.amount),
    { ...terms.debt, total: terms.cap },
    CF_RECV.contract && CF_RECV.contract.billingCycle,
    !!CF_RECV.agreement
  );
}
function sbReceiveSuggestedDescription() {
  const row = sbReceiveCurrentRow();
  if (typeof bankNotifSuggestedDescription !== "function") return "";
  return bankNotifSuggestedDescription({
    isPix: CF_RECV.method === "PIX",
    payer: CF_RECV.payer,
    clientName: CF_RECV.person,
    modality: sbReceiveModality(),
    installmentNumber: row ? row.inst.number : null,
    agreement: !!CF_RECV.agreement,
    recurring:
      typeof bankNotifRecurring === "function" && bankNotifRecurring(CF_RECV.contract && CF_RECV.contract.billingCycle),
  });
}
function sbReceiveModalityImpact() {
  const row = sbReceiveCurrentRow();
  if (!row) return "";
  const amount = Number(CF_RECV.amount);
  const terms = sbReceiveTermsSafe(row);
  const modality = sbReceiveModality();
  const recurring =
    typeof bankNotifRecurring === "function" && bankNotifRecurring(CF_RECV.contract && CF_RECV.contract.billingCycle);
  if (!(amount > 0)) return "Informe o valor que entrou.";
  if (amount > terms.cap + 0.05)
    return "Acima do total a receber (" + money(terms.cap, "BRL") + "): confira o valor antes de registrar.";
  if (modality === "FULL")
    return CF_RECV.agreement ? "Integral: quita a parcela do acordo." : "Integral: quita a parcela.";
  if (modality === "INTEREST")
    return recurring
      ? "Só os juros: renova o contrato para o próximo ciclo, capital intacto."
      : "Só os juros deste ciclo; o capital continua em aberto.";
  if (modality === "INTEREST_LATE")
    return recurring
      ? "Juros e atraso quitados: renova o contrato para o próximo ciclo."
      : "Juros e atraso quitados; o capital continua em aberto.";
  const charges = terms.debt.interest + terms.debt.lateFee;
  if (amount >= charges - 0.05 && amount - charges > 0.05)
    return "Parcial: quita encargos e abate " + money(amount - charges, "BRL") + " do capital.";
  if (amount < terms.debt.interest - 0.05)
    return (
      "Parcial abaixo dos juros: faltam " +
      money(Math.max(0, terms.debt.interest - amount), "BRL") +
      " de juros — escolha o destino da diferença em Encargos e perdão."
    );
  return "Parcial: quita os encargos do período.";
}
function sbSyncReceiveTools() {
  if (!CF_RECV) return;
  const modality = sbReceiveModality();
  document
    .querySelectorAll('[data-act="cf-recv-modality"]')
    .forEach(b => b.setAttribute("aria-pressed", String(b.getAttribute("data-v") === modality)));
  const impact = $("#rc-modality-impact");
  if (impact) impact.textContent = sbReceiveModalityImpact();
  if (!CF_RECV.descDirty && !CF_RECV.agreement) {
    CF_RECV.description = sbReceiveSuggestedDescription();
    const el = $("#rc-desc");
    if (el && el.value !== CF_RECV.description) el.value = CF_RECV.description;
  }
}
function sbChooseReceiveModality(next) {
  if (!CF_RECV) return;
  const row = sbReceiveCurrentRow();
  if (!row) return;
  const terms = sbReceiveTermsSafe(row);
  const current = sbReceiveModality();
  if (next === "FULL") CF_RECV.amount = String(terms.cap);
  else if (next === "INTEREST") CF_RECV.amount = String(terms.debt.interest);
  else if (next === "INTEREST_LATE") CF_RECV.amount = String(cfRound2(terms.debt.interest + terms.debt.lateFee));
  else if (current !== "PARTIAL") CF_RECV.amount = "";
  const amt = $("#rc-amt");
  if (amt) {
    amt.value = CF_RECV.amount;
    if (next === "PARTIAL") amt.focus();
  }
  CF_RECV.editVersion++;
  sbResetReceivePreview();
  sbRefreshReceiveControls();
}
/* Monta o estado do recebimento oficial (RPCs v4/acordo). embedded=true
   é a folha de conferir notificação: mesmas ferramentas, sem outra
   janela e sem segundo confirmar (item 39). */
function sbSetupReceive(loanId, preselectInstId, preset) {
  const l = loan(loanId);
  if (!l || !String(loanId).startsWith("cf-loan-")) return false;
  if (!sbIsConnected()) {
    snack("Conecte sua conta para registrar o recebimento.");
    return false;
  }
  const cfLoanId = String(loanId).slice("cf-loan-".length);
  const pending = sbPayAttemptFor("receipt", cfLoanId);
  if (pending) {
    if (pending.state === "paid")
      snack("Recebimento anterior confirmado. Sincronize o contrato antes de receber novamente.");
    else sbOpenReceiptRecovery(pending, loanWho(l));
    return false;
  }
  const { contract, agreement, rows } = sbReceiveRows(cfLoanId);
  const info = loanInfo(l);
  const requested = rows.find(row => row.inst.id === preselectInstId);
  if (preselectInstId && !requested) {
    snack("Parcela indisponível para recebimento. Sincronize e revise o contrato.");
    return false;
  }
  const first = requested || rows[0] || null;
  const agreementActive = cfAgreementActive(agreement);
  CF_RECV = {
    requestId: sbUuid(),
    loanId,
    cfLoanId,
    contract,
    agreement: agreementActive ? agreement : null,
    person: loanWho(l),
    rows,
    instId: first ? first.inst.id : "",
    /* preset da notificação: valor do aviso preservado (não sobrescrito
       pelo total), conta destino da instituição e data do aviso */
    amount: preset && preset.amount > 0 ? String(preset.amount) : first ? String(first.cap) : "",
    date:
      preset && preset.date && cfIsoDate(preset.date) && preset.date <= cfTodayManaus() ? preset.date : cfTodayManaus(),
    destAcc: preset && preset.destAcc ? String(preset.destAcc).replace(/^cf-acc-/, "") : "",
    notifKey: (preset && preset.notifKey) || "",
    embedded: !!(preset && preset.embedded),
    payer: (preset && preset.payer) || "",
    description: (preset && preset.description) || "",
    descDirty: !!(preset && preset.descDirty),
    frozen: !!(info.extraActive && info.extraTerm && info.extraTerm.freeze),
    method: (preset && preset.method) || "PIX",
    forgiveness: "NONE",
    customForgiveness: "0",
    settlement: "normal",
    renewalDate: "",
    editVersion: 0,
    businessAction: "",
    preview: null,
    previewSig: "",
  };
  if (CF_RECV.date !== cfTodayManaus())
    CF_RECV.rows = CF_RECV.rows.map(row => sbReceiptRowForDate(CF_RECV.contract, row, CF_RECV.date));
  if (!CF_RECV.descDirty && !CF_RECV.agreement) CF_RECV.description = sbReceiveSuggestedDescription();
  return true;
}
function sbReceiveBodyHtml() {
  const r = CF_RECV;
  const rows = r.rows;
  const first = sbReceiveCurrentRow();
  const agreementActive = !!r.agreement;
  const modality = sbReceiveModality();
  const recurring =
    typeof bankNotifRecurring === "function" && bankNotifRecurring(r.contract && r.contract.billingCycle);
  const modChips = (
    agreementActive
      ? [
          ["FULL", "Integral"],
          ["PARTIAL", "Parcial"],
        ]
      : [
          ["FULL", "Integral"],
          ["INTEREST", recurring ? "Só juros · renovar" : "Só juros"],
          ["INTEREST_LATE", "Juros + atraso"],
          ["PARTIAL", "Parcial"],
        ]
  )
    .map(
      ([v, label]) =>
        '<button type="button" class="chip" data-act="cf-recv-modality" data-v="' +
        v +
        '" aria-pressed="' +
        (modality === v) +
        '"><span class="chn">' +
        label +
        "</span></button>"
    )
    .join("");
  const methodOpts = [
    ["PIX", "Pix"],
    ["CASH", "Dinheiro"],
    ["BANK_TRANSFER", "Transferência"],
    ["CREDIT_CARD", "Cartão"],
    ["BOLETO", "Boleto"],
    ["OTHER", "Outro"],
  ]
    .map(([v, label]) => '<option value="' + v + '"' + (r.method === v ? " selected" : "") + ">" + label + "</option>")
    .join("");
  return (
    /* descrição sugerida editável em cima; acordo/oferta sem campo na
       RPC atual = sem campo falso */
    (!agreementActive && !(first && first.offer.active)
      ? '<label class="field"><span>Descrição</span><textarea id="rc-desc" maxlength="120" rows="2" autocomplete="off">' +
        esc(r.description) +
        "</textarea></label>"
      : "") +
    '<div class="lbl cf-recv-label">' +
    (agreementActive ? "Parcela do acordo" : "Parcela") +
    "</div>" +
    sbReceiveInstallmentChips(rows, r.instId, r.frozen) +
    (r.frozen && rows.some(x => x.offer.active)
      ? '<p class="muted small" id="rc-offer-hint" style="margin:8px 0 0">Valor congelado (condição vigente): o recebimento é limitado ao restante da condição e registrado por ela; acima disso não é aceito enquanto vigente.</p>'
      : "") +
    '<div class="lbl cf-recv-label">Modalidade</div><div class="chips" role="group" aria-label="Modalidade">' +
    modChips +
    '</div><p class="muted small" id="rc-modality-impact" role="status">' +
    esc(sbReceiveModalityImpact()) +
    "</p>" +
    '<div class="cfrow2"><div class="field"><label for="rc-amt">Valor recebido (R$)</label><input id="rc-amt" type="number" step="0.01" min="0.01" value="' +
    esc(r.amount) +
    '"></div><div class="field"><label for="rc-date">Data do recebimento</label><input id="rc-date" type="date" max="' +
    cfTodayManaus() +
    '" value="' +
    esc(r.date) +
    '"></div></div>' +
    (agreementActive || (first && first.offer.active)
      ? ""
      : '<label class="field"><span>Forma de recebimento</span><select id="rc-method">' +
        methodOpts +
        "</select></label>") +
    '<div class="lbl cf-recv-label">Conta que recebeu' +
    (agreementActive ? " <span>(obrigatória no acordo)</span>" : " <span>(opcional)</span>") +
    "</div>" +
    sbReceiveDestinationChips(activeAccounts(), r.destAcc, agreementActive) +
    '<details class="bn-more"><summary>Detalhamento</summary>' +
    sbReceiveBreakdown(first) +
    "</details>" +
    '<details class="bn-more" id="rc-more"><summary>Encargos e perdão</summary>' +
    '<div id="rc-forgiveness-controls"' +
    (!first || first.offer.active ? " hidden" : "") +
    ">" +
    '<label class="field"><span>Desconto e perdão</span><select id="rc-forgive"><option value="NONE">Nenhum</option>' +
    (agreementActive
      ? '<option value="AGREEMENT">Dispensar encargos do acordo</option>'
      : '<option value="FINE_ONLY">Dispensar multa</option><option value="MORA_ONLY">Dispensar mora</option><option value="FINE_AND_MORA">Dispensar multa e mora</option><option value="TOTAL_CHARGES">Dispensar juros e encargos</option><option value="CUSTOM">Desconto em encargos (R$)</option>') +
    '</select></label><label class="field" id="rc-discount-field" hidden><span>Desconto nos encargos (R$)</span><input id="rc-discount" type="number" min="0" step="0.01" value="0"></label>' +
    '<p id="rc-terms-summary" class="muted small"></p></div>' +
    '<div id="rc-v4-controls"' +
    (agreementActive || !first || first.offer.active ? " hidden" : "") +
    ">" +
    '<label class="field"><span>Tratamento do saldo</span><select id="rc-settle"><option value="normal">Receber normalmente</option><option value="settle">Quitar parcela com desconto</option></select></label>' +
    '<label class="field" id="rc-action-field" hidden><span>Como tratar os juros restantes?</span><select id="rc-action"><option value="">Escolha uma opção</option><option value="CAPITALIZE_REMAINDER">Renovar capitalizando o saldo</option><option value="KEEP_REMAINDER_PENDING">Manter saldo pendente</option><option value="RENEW_WITH_DISCOUNT">Renovar com desconto</option></select></label>' +
    '<label class="field" id="rc-renew-date-field" hidden><span>Novo vencimento (opcional)</span><input id="rc-renew-date" type="date"></label>' +
    "</div></details>" +
    '<div id="rc-preview-host"></div>' +
    (rows.length
      ? ""
      : '<p class="muted small" id="rc-none" style="margin:8px 0 0">Nenhuma parcela aberta para receber. Sincronize e confira o contrato.</p>') +
    '<div class="gap"></div>' +
    '<button class="btn" id="rc-go" data-act="cf-recv-submit"' +
    (rows.length ? "" : " disabled") +
    ">Registrar recebimento</button>"
  );
}
function sbOpenReceiveSheet(loanId, preselectInstId) {
  const l = loan(loanId);
  if (!l) return;
  if (!String(loanId).startsWith("cf-loan-")) {
    loanOpen(loanId);
    return;
  }
  if (!sbSetupReceive(loanId, preselectInstId, null)) return;
  showSheet(
    "#sheet",
    "sheet cf-receive-sheet",
    "sheet-bg",
    "close",
    T("loan.receive") + " · " + CF_RECV.person,
    sbReceiveBodyHtml()
  );
  sbResetReceivePreview();
  sbRefreshReceiveControls();
}

/* Invalidate a reviewed quote whenever any input changes. */
function sbResetReceivePreview() {
  if (!CF_RECV) return;
  CF_RECV.preview = null;
  CF_RECV.previewSig = "";
  const host = $("#rc-preview-host");
  if (host) host.innerHTML = "";
  const btn = $("#rc-go");
  if (btn && !sbBusy) {
    const row = CF_RECV.rows.find(x => x.inst.id === CF_RECV.instId);
    btn.textContent = row && !CF_RECV.agreement && !row.offer.active ? "Revisar recebimento" : "Registrar recebimento";
  }
}

function sbRefreshReceiveControls() {
  if (!CF_RECV) return;
  const r = CF_RECV;
  const row = r.rows.find(x => x.inst.id === r.instId);
  const controls = $("#rc-v4-controls");
  if (!controls || !row) return;
  controls.hidden = !!(r.agreement || row.offer.active);
  const forgiveness = $("#rc-forgiveness-controls");
  if (forgiveness) forgiveness.hidden = row.offer.active;
  const custom = $("#rc-discount-field");
  if (custom) custom.hidden = row.offer.active || r.forgiveness !== "CUSTOM";
  const summary = $("#rc-terms-summary");
  let terms;
  try {
    terms = sbReceiptTerms(row, r.forgiveness, r.customForgiveness, r.settlement === "settle");
    if (summary)
      summary.textContent =
        terms.cap === row.cap && !terms.settle
          ? ""
          : "Saldo após o desconto: " +
            money(terms.cap, "BRL") +
            (terms.settle ? ". O restante será perdoado na quitação; revise a prévia." : "");
  } catch (e) {
    terms = sbReceiptTerms(row, "NONE", 0, false);
    if (summary) summary.textContent = sbErrorMessage(e);
  }
  const base = cfReceiptDecision(Number(r.amount), terms.debt, r.contract && r.contract.billingCycle);
  const decision = cfReceiptDecision(
    Number(r.amount),
    terms.debt,
    r.contract && r.contract.billingCycle,
    r.businessAction || "AUTOMATIC"
  );
  const actionField = $("#rc-action-field");
  if (actionField) actionField.hidden = controls.hidden || terms.settle || !base.needsBusinessChoice;
  const renewal = $("#rc-renew-date-field");
  if (renewal)
    renewal.hidden =
      controls.hidden ||
      terms.settle ||
      !["RENEW_KEEP_PENDING", "CAPITALIZE_RENEWAL", "DISCOUNT_RENEWAL"].includes(decision.operationType);
  /* escolha obrigatória do restante não fica escondida no recolhido */
  const more = $("#rc-more");
  if (more && actionField && !actionField.hidden) more.open = true;
  sbSyncReceiveTools();
}

function sbOnRecvChange(id, val) {
  if (!CF_RECV) return;
  const r = CF_RECV;
  r.editVersion++;
  const oldRow = r.rows.find(x => x.inst.id === r.instId);
  let wasSuggested = false;
  if (oldRow) {
    try {
      const oldTerms = sbReceiptTerms(oldRow, r.forgiveness, r.customForgiveness, r.settlement === "settle");
      wasSuggested = cfRound2(Number(r.amount)) === oldTerms.cap;
    } catch (e) {}
  }
  if (id === "rc-inst") {
    r.instId = val;
    r.forgiveness = "NONE";
    r.customForgiveness = "0";
    r.settlement = "normal";
    r.businessAction = "";
    r.renewalDate = "";
    [
      ["#rc-forgive", "NONE"],
      ["#rc-discount", "0"],
      ["#rc-settle", "normal"],
      ["#rc-action", ""],
      ["#rc-renew-date", ""],
    ].forEach(([selector, value]) => {
      const el = $(selector);
      if (el) el.value = value;
    });
    wasSuggested = true;
  } else if (id === "rc-desc") {
    r.description = val;
    r.descDirty = true;
  } else if (id === "rc-amt") r.amount = val;
  else if (id === "rc-date") {
    r.date = val;
    if (cfIsoDate(val) && val <= cfTodayManaus()) {
      r.rows = r.rows.map(row => sbReceiptRowForDate(r.contract, row, val));
      const picker = $(".cf-recv-picker");
      if (picker) picker.outerHTML = sbReceiveInstallmentChips(r.rows, r.instId, r.frozen);
    }
  } else if (id === "rc-dest") r.destAcc = val;
  else if (id === "rc-method") r.method = val;
  else if (id === "rc-action") r.businessAction = val;
  else if (id === "rc-forgive") r.forgiveness = val;
  else if (id === "rc-discount") r.customForgiveness = val;
  else if (id === "rc-settle") r.settlement = val;
  else if (id === "rc-renew-date") r.renewalDate = val;
  const row = r.rows.find(x => x.inst.id === r.instId);
  if (row && ["rc-inst", "rc-date", "rc-forgive", "rc-discount"].includes(id)) {
    const breakdown = $("#rc-breakdown");
    if (breakdown) breakdown.outerHTML = sbReceiveBreakdown(row);
    if (wasSuggested) {
      try {
        r.amount = String(sbReceiptTerms(row, r.forgiveness, r.customForgiveness, r.settlement === "settle").cap);
        if ($("#rc-amt")) $("#rc-amt").value = r.amount;
      } catch (e) {}
    }
  }
  sbResetReceivePreview();
  sbRefreshReceiveControls();
}

function sbPickReceiveInstallment(id) {
  if (!CF_RECV || !CF_RECV.rows.some(row => row.inst.id === id)) return;
  sbOnRecvChange("rc-inst", id);
  const picker = $(".cf-recv-picker");
  const row = CF_RECV.rows.find(item => item.inst.id === id);
  if (picker && row) {
    const summary = picker.querySelector("summary");
    summary.setAttribute("data-state", sbReceiveRowState(row));
    summary.querySelector(".cf-recv-current-body").innerHTML = sbReceiveRowContent(row, CF_RECV.frozen);
    picker.open = false;
  }
  document
    .querySelectorAll('[data-act="cf-recv-inst"]')
    .forEach(b => b.setAttribute("aria-pressed", String(b.getAttribute("data-v") === id)));
}

function sbPickReceiveDestination(id) {
  if (!CF_RECV) return;
  CF_RECV.destAcc = id || "";
  clearFieldError($("#rc-dest-box"));
  CF_RECV.editVersion++;
  sbResetReceivePreview();
  document
    .querySelectorAll('[data-act="cf-recv-dest"]')
    .forEach(b => b.setAttribute("aria-pressed", String(b.getAttribute("data-v") === (id || ""))));
}

/* Caixa Livre source id, resolved the way CapitalFlow does (fontes named
   exactly "caixa livre", not archived, lowest id) */
async function sbCaixaLivreId(ownerId, token) {
  if (!ownerId) return null;
  try {
    const rows = await sbRest(
      "fontes",
      "select=id,name,archived_at&profile_id=eq." + encodeURIComponent(ownerId) + "&archived_at=is.null&order=id.asc",
      token
    );
    const fold = v =>
      String(v || "")
        .toLowerCase()
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .trim();
    const found = (Array.isArray(rows) ? rows : []).find(row => fold(row.name) === "caixa livre");
    return found ? found.id : null;
  } catch (e) {
    return null;
  }
}

async function sbSubmitReceive() {
  if (sbBusy || !CF_RECV) return;
  const r = CF_RECV;
  const pending = sbPayAttemptFor("receipt", r.cfLoanId);
  if (pending) {
    if (pending.state === "paid")
      snack("Recebimento anterior confirmado. Sincronize o contrato antes de receber novamente.");
    else sbOpenReceiptRecovery(pending, r.person);
    return;
  }
  const instId = r.instId;
  const rawAmount = $("#rc-amt") ? Number($("#rc-amt").value) : Number(r.amount);
  const paid = cfRound2(rawAmount);
  const payDate = cfIsoDate($("#rc-date") ? $("#rc-date").value : r.date);
  const destAcc = r.destAcc || "";
  if (!payDate) {
    fieldError($("#rc-date"), "Informe uma data de recebimento válida.");
    return;
  }
  if (!instId) {
    fieldError($(".cf-recv-picker") || $("#rc-amt"), T("capitalflow.installmentPick"));
    return;
  }
  if (!(paid > 0) || !Number.isFinite(rawAmount)) {
    fieldError($("#rc-amt"), T("capitalflow.positiveAmount"));
    return;
  }
  if (Math.abs(rawAmount * 100 - Math.round(rawAmount * 100)) > 0.000001) {
    fieldError($("#rc-amt"), "Informe um valor com até duas casas decimais.");
    return;
  }
  const cachedRow = r.rows.find(x => x.inst.id === instId);
  const row = cachedRow ? sbReceiptRowForDate(r.contract, cachedRow, payDate) : null;
  let terms;
  try {
    if (row) terms = sbReceiptTerms(row, r.forgiveness, r.customForgiveness, r.settlement === "settle");
  } catch (e) {
    fieldError($("#rc-discount"), sbErrorMessage(e));
    return;
  }
  if (!row || paid > terms.cap + 0.001) {
    fieldError(
      $("#rc-amt"),
      row && row.offer.active && r.frozen
        ? "Valor acima do congelado: restam " +
            money(row.cap, "BRL") +
            " nesta parcela até " +
            dayLabel(row.offer.validUntil) +
            ". Informe até esse valor ou altere/cancele o prazo extra."
        : row && row.offer.active
          ? "A condição especial tem saldo de " + money(row.cap, "BRL") + ". Informe valor até esse saldo."
          : "Valor superior ao saldo da parcela ou parcela indisponível. Sincronize e confira."
    );
    return;
  }
  if (!row.offer.active && r.frozen && !r.agreement) {
    /* congelamento vigente sem condição ativa nesta parcela no cache: não furar pelo fluxo normal
       (late_fee_accrued segue crescendo no banco durante o congelamento) */
    snack(
      "Contrato com valor congelado vigente, mas sem condição ativa nesta parcela. Sincronize e confira; se persistir, tente de novo após sincronizar."
    );
    return;
  }
  if (r.agreement && !destAcc) {
    fieldError($("#rc-dest-box"), "Selecione a conta de destino do recebimento do acordo.");
    return;
  }
  if (!cfOfferAllowsDate(row.offer, payDate)) {
    fieldError(
      $("#rc-date"),
      "A condição especial é válida até " +
        dayLabel(row.offer.validUntil) +
        ". A data do recebimento está depois da validade — ajuste a data do recebimento."
    );
    return;
  }
  if (row.offer.active && sbOfferRequiresFull(row.inst) && paid < row.cap - CF_ZERO) {
    fieldError($("#rc-amt"), "Esta condição exige o pagamento integral do valor combinado.");
    return;
  }
  if (payDate > cfTodayManaus()) {
    fieldError($("#rc-date"), "A data do recebimento não pode ser futura.");
    return;
  }
  if (destAcc && !activeAccounts().some(a => a.id === "cf-acc-" + destAcc && a.type !== "card")) {
    fieldError($("#rc-dest-box"), "Conta de destino indisponível. Selecione outra conta.");
    return;
  }
  const v4 = !r.agreement && !row.offer.active;
  const debt = terms.debt;
  const cycle = r.contract && r.contract.billingCycle;
  const baseDecision = cfReceiptDecision(paid, debt, cycle);
  const action = !terms.settle && baseDecision.needsBusinessChoice ? r.businessAction : "AUTOMATIC";
  if (
    v4 &&
    !terms.settle &&
    baseDecision.needsBusinessChoice &&
    !["CAPITALIZE_REMAINDER", "KEEP_REMAINDER_PENDING", "RENEW_WITH_DISCOUNT"].includes(action)
  ) {
    fieldError($("#rc-action"), "Escolha como tratar os juros restantes antes de continuar.");
    return;
  }
  const decision = terms.settle ? { operationType: "SETTLE" } : cfReceiptDecision(paid, debt, cycle, action);
  const isRecurring = v4 && ["CAPITALIZE_RENEWAL", "DISCOUNT_RENEWAL"].includes(decision.operationType);
  const renewalDate = ["RENEW_KEEP_PENDING", "CAPITALIZE_RENEWAL", "DISCOUNT_RENEWAL"].includes(decision.operationType)
    ? r.renewalDate || null
    : null;
  if (renewalDate && (!cfIsoDate(renewalDate) || renewalDate < payDate)) {
    fieldError($("#rc-renew-date"), "Informe um novo vencimento igual ou posterior à data do recebimento.");
    return;
  }
  const v4Args = {
    p_loan_id: r.cfLoanId,
    p_installment_id: instId,
    ...(isRecurring ? { p_business_action: action } : { p_operation_type: decision.operationType }),
    p_amount_received: paid,
    p_payment_method: r.method,
    p_payment_date: payDate,
    p_competence_date: payDate,
    p_forgiveness_mode: terms.mode,
    p_requested_late_fee_forgiven: terms.requested,
    p_manual_due_date: renewalDate,
  };
  const collectBefore = cfCollectData(r.loanId); // comprovante: quitar some com o empréstimo no pull
  const leftBefore = collectBefore ? collectBefore.info.left : 0;
  const recvSig = [
    r.cfLoanId,
    instId,
    paid.toFixed(2),
    payDate,
    destAcc,
    r.agreement ? r.agreement.id + ":" + terms.mode : "",
    row.offer.active ? row.offer.type + ":" + row.offer.validUntil : "",
    v4 ? JSON.stringify(v4Args) : "",
    r.description || "",
  ].join("|");
  if (r.attemptedSig && r.attemptedSig !== recvSig) r.requestId = sbUuid();
  r.attemptedSig = recvSig;
  const previewing = v4 && (!r.preview || r.previewSig !== recvSig);
  const reviewedPreview = r.preview;
  const reviewedVersion = r.editVersion;

  sbBusy = true;
  const btn = $("#rc-go");
  if (btn) {
    btn.disabled = true;
    btn.textContent = previewing ? "Revisando..." : "Recebendo...";
  }
  try {
    const sess = await sbEnsureSession();
    const token = sess.access_token;
    const pid = await sbProfileId(token, sess);
    if (previewing) {
      const quote = await sbRpc(
        isRecurring ? "preview_recurring_receipt_v4" : "preview_financial_operation_v4",
        v4Args,
        token
      );
      if (!quote || quote.success !== true || cfRound2(Number(quote.amount_received)) !== paid)
        throw new Error("A prévia do servidor não corresponde ao valor informado. Revise a parcela.");
      if (
        CF_RECV !== r ||
        !$("#rc-preview-host") ||
        r.attemptedSig !== recvSig ||
        r.editVersion !== reviewedVersion ||
        r.instId !== instId ||
        r.amount !== String($("#rc-amt") && $("#rc-amt").value) ||
        cfRound2(Number(r.amount)) !== paid ||
        r.date !== payDate ||
        r.destAcc !== destAcc ||
        r.method !== v4Args.p_payment_method ||
        (!terms.settle && baseDecision.needsBusinessChoice && r.businessAction !== action)
      ) {
        throw new Error("Os dados do recebimento foram alterados durante a revisão. Prepare uma nova prévia.");
      }
      r.preview = quote;
      r.previewSig = recvSig;
      const host = $("#rc-preview-host");
      if (!host) throw new Error("A janela do recebimento foi fechada. Abra novamente para revisar.");
      const forgiven =
        cfNum(quote.principal_forgiven) + cfNum(quote.interest_forgiven) + cfNum(quote.late_fee_forgiven);
      const lines = [
        ["Recebimento", quote.amount_received],
        ["Capital abatido", quote.principal_paid],
        ["Juros", quote.interest_paid],
        ["Encargos", quote.late_fee_paid],
        ["Desconto", forgiven],
        ["Capitalizado", quote.amount_capitalized],
        ["Saldo da parcela após recebimento", quote.after && quote.after.total],
      ];
      host.innerHTML =
        '<div id="rc-preview" class="card"><h3>Revise antes de confirmar</h3><div class="cf-schedule-metrics">' +
        lines
          .filter(x => Number.isFinite(Number(x[1])) && x[1] !== null && x[1] !== undefined)
          .map(
            ([name, value]) =>
              "<div><span>" + name + "</span><strong>" + esc(money(Number(value), "BRL")) + "</strong></div>"
          )
          .join("") +
        "</div>" +
        (quote.after && quote.after.due_date
          ? '<p class="small">Vencimento: ' + esc(dayLabel(quote.after.due_date)) + "</p>"
          : "") +
        "</div>";
      btn.textContent = "Registrar recebimento";
      btn.disabled = false;
      sbBusy = false;
      host.scrollIntoView({ block: "nearest" });
      return;
    }
    const attempt = {
      kind: "receipt",
      cfId: r.cfLoanId,
      dueMonth: instId,
      sig: recvSig,
      requestId: r.requestId,
      userId: sess.user && sess.user.id,
      amount: paid,
      date: payDate,
      rpc: "",
      args: {},
      route: null,
    };
    if (!attempt.userId) throw new Error("Sessão sem identificação. Conecte novamente.");
    if (r.agreement) {
      attempt.rpc = "process_agreement_payment_routed";
      attempt.args = {
        p_idempotency_key: r.requestId,
        p_agreement_id: r.agreement.id,
        p_installment_id: instId,
        p_amount: paid,
        p_destination_account_id: destAcc,
        p_destination_source_id: null,
        p_forgive_late_fee: terms.mode === "AGREEMENT",
        p_payment_date: payDate,
      };
    } else {
      if (destAcc) {
        attempt.route = {
          p_idempotency_key: r.requestId,
          p_loan_id: r.cfLoanId,
          p_account_id: destAcc,
          p_destination_source_id: null,
        };
      }
      const ownerId = (r.contract && (r.contract.profileId || r.contract.ownerId)) || pid;
      const caixaLivreId = await sbCaixaLivreId(ownerId, token);
      if (row.offer.active) {
        const sourceId = r.contract && r.contract.sourceId;
        if (!sourceId) throw new Error("Fonte do contrato indisponível. Sincronize e confira.");
        attempt.rpc =
          paid < row.cap - CF_ZERO
            ? "process_installment_payment_offer_partial"
            : row.offer.type === "INTEREST_RENEWAL"
              ? "process_interest_renewal_payment_offer"
              : "process_installment_payment_offer";
        attempt.args = {
          p_idempotency_key: r.requestId,
          p_loan_id: r.cfLoanId,
          p_installment_id: instId,
          p_profile_id: ownerId,
          p_operator_id: pid,
          p_amount_paid: paid,
          p_payment_date: payDate,
          p_source_id: sourceId,
          p_caixa_livre_id: caixaLivreId,
        };
      } else {
        attempt.rpc = isRecurring ? "process_recurring_receipt_v4" : "process_financial_operation_v4";
        attempt.args = {
          ...v4Args,
          p_idempotency_key: r.requestId,
          p_caixa_livre_id: caixaLivreId,
          p_reason: (r.description || "").trim() || null,
          p_expected_preview: reviewedPreview,
        };
      }
    }
    await sbRunReceiptAttempt(attempt, token, false);
    /* evento de baixa identifica contrato/parcela; só marca no
       Registrar (a prévia/Revisar não marca nada) */
    if (r.notifKey && typeof markBankNotifHandled === "function")
      markBankNotifHandled(r.notifKey, {
        how: "client",
        loanId: r.loanId,
        installmentId: instId,
        installmentNumber: row.inst.number,
      });
    const isOwnSheet = CF_RECV === r && !!$("#rc-amt");
    if (isOwnSheet) {
      CF_RECV = null;
      closeSheet();
    }
    sbBusy = false;
    const pulled = await sbPullWallet({ silent: true, afterWrite: true });
    /* comprovante simples pós-recebimento (cf-collect.js): saldo restante do motor após o pull;
       se o pull falhou, estimado (saldo de antes − recebido) e avisado na folha, sem esconder */
    const after = pulled && pulled.ok ? (loan(r.loanId) ? loanInfo(loan(r.loanId)).left : 0) : null;
    if (!isOwnSheet) {
      snack(pulled && pulled.ok ? "Recebimento confirmado." : "Recebimento confirmado; sincronize antes de repetir.");
      return;
    }
    cfOpenReceiptSheet(
      r.loanId,
      { amount: paid, date: payDate, remaining: after !== null ? after : Math.max(0, cfRound2(leftBefore - paid)) },
      pulled && pulled.ok
        ? T("capitalflow.receiptCreated", { amount: money(paid, "BRL") })
        : "Recebimento de " +
            money(paid, "BRL") +
            " registrado, mas a sincronização falhou" +
            (pulled && pulled.error ? ": " + pulled.error : ".") +
            " Saldo restante estimado; confira antes de receber de novo.",
      collectBefore
    );
  } catch (e) {
    sbBusy = false;
    if (CF_RECV === r && $("#rc-amt")) {
      sbResetReceivePreview();
      if (btn) btn.disabled = false;
      const unresolved = sbPayAttemptFor("receipt", r.cfLoanId);
      if (unresolved && unresolved.state !== "paid") {
        sbOpenReceiptRecovery(unresolved, r.person);
      }
    }
    snack(sbErrorMessage(e, T("capitalflow.receiptError")));
  }
}

/*
 * ---- Pagar fatura de cartão e dívida (payable) do CapitalFlow ----
 * Escrita só pelas RPCs oficiais confirmadas no repo do CapitalFlow
 * (services/personalWallet.service.ts: payInvoicePartial/payPayable;
 * migrations 20261120001000 e 20261208180000):
 *   personal_wallet_pay_invoice_partial(p_card_id, p_due_month, p_account_id,
 *     p_amount, p_request_id) -> numeric (valor pago). SEM data de pagamento:
 *     o banco registra hoje (America/Manaus); por isso o formulário mostra o
 *     mês da fatura e não um campo de data editável que a RPC ignoraria.
 *   personal_wallet_pay_payable(p_payable_id, p_amount, p_account_id,
 *     p_proof_path, p_request_id, p_payment_date?) -> {outstanding_balance,
 *     idempotent}. Data só retroativa (hoje é omitida, igual ao CF; futura o
 *     banco recusa — agendamento é outro fluxo).
 * p_request_id idempotente: retry com os mesmos dados reusa a chave (replay
 * sem pagar de novo); mudou valor/conta/data/ciclo depois de tentar, chave nova.
 * A tentativa (alvo + assinatura + chave) é PERSISTIDA antes do envio e só sai
 * quando um pull confirma o snapshot: fechar/reabrir (ou o app morrer) depois
 * de um erro ambíguo reabre com os mesmos dados e a mesma chave, em vez de
 * gerar outra e repagar um parcial que talvez já tenha entrado. Pagamento
 * confirmado pela RPC mas com pull falhando fica "paid" persistido e bloqueia
 * reoferecer a mesma fatura/dívida até um pull dar certo.
 */
let CF_PAY = null;
const SB_PAY_ATTEMPTS_LS = "sc_cf_pay_attempts";
function sbLoadPayAttempts() {
  try {
    const raw = localStorage.getItem(SB_PAY_ATTEMPTS_LS);
    const map = raw ? JSON.parse(raw) : {};
    return map && typeof map === "object" && !Array.isArray(map) ? map : {};
  } catch (e) {
    return {};
  }
}
function sbSavePayAttempts(map) {
  try {
    if (map && Object.keys(map).length) localStorage.setItem(SB_PAY_ATTEMPTS_LS, JSON.stringify(map));
    else localStorage.removeItem(SB_PAY_ATTEMPTS_LS);
  } catch (e) {
    /* ignore storage errors */
  }
}
const sbPayAttemptKey = (kind, cfId, dueMonth) => kind + ":" + cfId + ":" + (dueMonth || "");
function sbPayAttemptFor(kind, cfId, dueMonth) {
  const map = sbLoadPayAttempts();
  if (dueMonth !== undefined) return map[sbPayAttemptKey(kind, cfId, dueMonth)] || null;
  const hits = Object.values(map).filter(a => a && a.kind === kind && a.cfId === cfId);
  return hits.sort((x, y) => String(y.updatedAt || "").localeCompare(String(x.updatedAt || "")))[0] || null;
}
function sbStorePayAttempt(attempt) {
  const map = sbLoadPayAttempts();
  map[sbPayAttemptKey(attempt.kind, attempt.cfId, attempt.dueMonth)] = attempt;
  sbSavePayAttempts(map);
}
/* Write-ahead receipt journal: localStorage survives a WebView/process restart.
   Refuse a write if the confirmed request cannot be persisted. */
function sbReadReceiptJournal() {
  try {
    const raw = localStorage.getItem(SB_PAY_ATTEMPTS_LS);
    const map = raw ? JSON.parse(raw) : {};
    if (!map || typeof map !== "object" || Array.isArray(map)) throw new Error("invalid");
    return map;
  } catch (e) {
    throw new Error("Registro local de recebimentos corrompido ou inacessível. Nenhuma nova baixa foi enviada.");
  }
}

function sbPersistReceiptAttempt(attempt, state) {
  const key = sbPayAttemptKey("receipt", attempt.cfId, attempt.dueMonth);
  const map = sbReadReceiptJournal();
  const record = { ...attempt, state, updatedAt: new Date().toISOString() };
  map[key] = record;
  try {
    localStorage.setItem(SB_PAY_ATTEMPTS_LS, JSON.stringify(map));
    const stored = sbPayAttemptFor("receipt", attempt.cfId, attempt.dueMonth);
    if (!stored || stored.requestId !== attempt.requestId || stored.state !== state) throw new Error("storage");
  } catch (e) {
    throw new Error("Não foi possível preservar o recebimento neste dispositivo. Nenhuma nova baixa deve ser enviada.");
  }
}

/* Only a first request with an explicit PostgreSQL/PostgREST rejection can
   be discarded: a recovery has an older, possibly committed request. */
function sbDiscardRejectedReceipt(attempt) {
  const map = sbReadReceiptJournal();
  const key = sbPayAttemptKey("receipt", attempt.cfId, attempt.dueMonth);
  if (!map[key] || map[key].requestId !== attempt.requestId) return;
  delete map[key];
  localStorage.setItem(SB_PAY_ATTEMPTS_LS, JSON.stringify(map));
  if (sbPayAttemptFor("receipt", attempt.cfId, attempt.dueMonth))
    throw new Error("Falha ao liberar a tentativa rejeitada.");
}

/* Positive proof only: the exact operation key and target must match. These
   tables are readable through the authenticated user's existing RLS policies.
   A missing row alone is not proof of failure (the original may be in flight). */
async function sbReceiptProof(attempt, token) {
  const eq = v => encodeURIComponent(String(v));
  const key = eq(attempt.requestId);
  const target = eq(attempt.dueMonth);
  if (attempt.rpc === "process_agreement_payment_routed") {
    const group = attempt.args.p_agreement_id;
    const rows = await sbRest(
      "acordo_pagamentos",
      "select=idempotency_key,acordo_id,parcela_id&" +
        "idempotency_key=eq." +
        key +
        "&acordo_id=eq." +
        eq(group) +
        "&parcela_id=eq." +
        target,
      token
    );
    if (!Array.isArray(rows)) throw new Error("Resposta de reconciliação inválida.");
    return rows.some(
      x => x.idempotency_key === attempt.requestId && x.acordo_id === group && x.parcela_id === attempt.dueMonth
    );
  }
  if (
    attempt.rpc.startsWith("process_installment_payment_offer") ||
    attempt.rpc === "process_interest_renewal_payment_offer"
  ) {
    const rows = await sbRest(
      "installment_payment_offer_history",
      "select=payment_id,loan_id,installment_id,action&payment_id=eq." +
        key +
        "&loan_id=eq." +
        eq(attempt.cfId) +
        "&installment_id=eq." +
        target +
        "&action=in.(PARTIAL,USED)",
      token
    );
    if (!Array.isArray(rows)) throw new Error("Resposta de reconciliação inválida.");
    return rows.some(
      x =>
        x.payment_id === attempt.requestId &&
        x.loan_id === attempt.cfId &&
        x.installment_id === attempt.dueMonth &&
        ["PARTIAL", "USED"].includes(x.action)
    );
  }
  const rows = await sbRest(
    "payment_transactions",
    "select=idempotency_key,contract_id,installment_id,amount,status&idempotency_key=eq." +
      key +
      "&contract_id=eq." +
      eq(attempt.cfId) +
      "&installment_id=eq." +
      target,
    token
  );
  if (!Array.isArray(rows)) throw new Error("Resposta de reconciliação inválida.");
  return rows.some(
    x =>
      x.idempotency_key === attempt.requestId &&
      x.contract_id === attempt.cfId &&
      x.installment_id === attempt.dueMonth &&
      cfRound2(Number(x.amount)) === attempt.amount &&
      x.status === "PAID"
  );
}

async function sbRunReceiptAttempt(attempt, token, recovery) {
  const prior = sbPayAttemptFor("receipt", attempt.cfId);
  if (recovery) {
    if (!prior || prior.requestId !== attempt.requestId || prior.state === "paid")
      throw new Error("Tentativa não disponível para recuperação.");
    attempt = prior; // replay only the original, fully confirmed payload
  } else if (prior) throw new Error("Existe um recebimento anterior aguardando sincronização ou reconciliação.");
  if (
    !attempt.userId ||
    ![
      "process_financial_operation_v4",
      "process_recurring_receipt_v4",
      "process_agreement_payment_routed",
      "process_installment_payment_offer",
      "process_installment_payment_offer_partial",
      "process_interest_renewal_payment_offer",
    ].includes(attempt.rpc) ||
    attempt.args.p_idempotency_key !== attempt.requestId
  ) {
    throw new Error("Tentativa de recebimento inválida.");
  }
  sbPersistReceiptAttempt(attempt, "sending");
  try {
    if (!recovery || !(await sbReceiptProof(attempt, token))) {
      if (attempt.route) {
        const routed = await sbRpc("personal_wallet_set_receipt_destination", attempt.route, token);
        if (routed !== true) throw new Error("O servidor não confirmou o destino do recebimento.");
      }
      const result = await sbRpc(attempt.rpc, attempt.args, token);
      const ok =
        result && (attempt.rpc === "process_agreement_payment_routed" ? result.ok === true : result.success === true);
      if (!ok) throw new Error("O servidor não confirmou o recebimento.");
    }
    sbPersistReceiptAttempt(attempt, "paid");
  } catch (e) {
    // The recurring RPC can reject a replay if its quote is now stale; check
    // positive server evidence again before reporting an unresolved operation.
    if (recovery) {
      try {
        if (await sbReceiptProof(attempt, token)) {
          sbPersistReceiptAttempt(attempt, "paid");
          return;
        }
      } catch (_) {}
    }
    if (
      !recovery &&
      e &&
      e.status >= 400 &&
      e.status < 500 &&
      /^(P0001|22[A-Z0-9]{3}|23[A-Z0-9]{3}|42501|PGRST[0-9]{3})$/.test(String(e.code || ""))
    ) {
      sbDiscardRejectedReceipt(attempt);
    } else sbPersistReceiptAttempt(attempt, "unknown");
    throw e;
  }
}

function sbOpenReceiptRecovery(attempt, person) {
  CF_RECV = null;
  showSheet(
    "#sheet",
    "sheet cf-receive-sheet",
    "sheet-bg",
    "close",
    "Recebimento pendente",
    '<div class="card out"><h3>' +
      esc(person || "Contrato") +
      "</h3><p>" +
      esc(money(attempt.amount, "BRL")) +
      " · " +
      esc(dayLabel(attempt.date)) +
      '</p><p class="muted small">A resposta anterior não foi confirmada. Verifique o servidor e, se necessário, repita a mesma operação com a chave original. Não registre outro valor antes disso.</p></div>' +
      '<button class="btn" id="rc-recover" data-act="cf-recv-recover" data-v="' +
      esc(attempt.cfId) +
      '">Verificar e recuperar</button>'
  );
}

async function sbRecoverReceipt(cfId) {
  if (sbBusy) return;
  const attempt = sbPayAttemptFor("receipt", cfId);
  if (!attempt || attempt.state === "paid") return;
  sbBusy = true;
  const btn = $("#rc-recover");
  if (btn) btn.disabled = true;
  try {
    const sess = await sbEnsureSession();
    if (!sess.user || sess.user.id !== attempt.userId) throw new Error("A tentativa pertence a outra sessão.");
    await sbRunReceiptAttempt(attempt, sess.access_token, true);
    if ($("#rc-recover") === btn) closeSheet();
    const pulled = await sbPullWallet({ silent: true, afterWrite: true });
    snack(
      pulled && pulled.ok
        ? "Recebimento confirmado e sincronizado."
        : "Recebimento confirmado; sincronize antes de repetir."
    );
  } catch (e) {
    snack("Recebimento ainda não reconciliado: " + sbErrorMessage(e));
  } finally {
    sbBusy = false;
    if (btn) btn.disabled = false;
  }
}

/* pull OK = snapshot do servidor: tentativas já pagas saem do bloqueio */
function sbClearConfirmedPayAttempts() {
  const map = sbLoadPayAttempts();
  let changed = false;
  Object.keys(map).forEach(key => {
    if (map[key] && map[key].state === "paid") {
      delete map[key];
      changed = true;
    }
  });
  if (changed) sbSavePayAttempts(map);
}

function sbCfPayAccounts() {
  return activeAccounts().filter(a => a.type !== "card" && String(a.id).startsWith("cf-acc-"));
}
function sbCfPayCards() {
  const meta = sbLoadCardMeta();
  return activeAccounts().filter(
    a =>
      a.type === "card" &&
      String(a.id).startsWith("cf-card-") &&
      String((meta[a.id] && meta[a.id].status) || "").toUpperCase() !== "BLOCKED"
  );
}
function sbCfPaySources() {
  return [...sbCfPayAccounts(), ...sbCfPayCards()];
}
/* motivo pelo qual pagar está indisponível, ou "" se dá para pagar */
function sbPayInvoiceBlockReason(accId) {
  const a = acc(accId);
  if (a && a.archived) return T("capitalflow.payNoInvoice"); // a RPC exige cartão ACTIVE
  const meta = sbLoadCardMeta()[accId];
  if (meta && String(meta.status || "").toUpperCase() === "BLOCKED") return T("capitalflow.payCardBlocked");
  if (!sbIsConnected()) return T("capitalflow.payConnectFirst");
  if (!meta || !meta.invoice || !(meta.invoice.amount > 0)) return T("capitalflow.payNoInvoice");
  const attempt = sbPayAttemptFor("invoice", String(accId).slice("cf-card-".length));
  if (attempt && attempt.state === "paid") return T("capitalflow.paySyncPending");
  if (!sbCfPayAccounts().length) return T("capitalflow.payNoAccount");
  return "";
}
function sbPayPayableBlockReason(loanId) {
  if (!sbIsConnected()) return T("capitalflow.payConnectFirst");
  if (loanId) {
    if (!loan(loanId)?.payable) return "Atualize a sincronização antes de pagar esta dívida.";
    const attempt = sbPayAttemptFor("payable", String(loanId).slice("cf-pay-".length));
    if (attempt && attempt.state === "paid") return T("capitalflow.paySyncPending");
  }
  if (!sbCfPaySources().length) return T("capitalflow.payNoAccount");
  return "";
}
const sbMonthLabel = dueMonth => String(dueMonth || "").slice(5, 7) + "/" + String(dueMonth || "").slice(0, 4);

/* bloco "Pagar fatura" na ficha do cartão CF (sheets.js accOpen) */
function sbPayInvoiceBlockHtml(a) {
  const meta = sbLoadCardMeta()[a.id] || {};
  const inv = meta.invoice || null;
  const reason = sbPayInvoiceBlockReason(a.id);
  const lines = [];
  if (inv && inv.amount > 0) {
    lines.push(
      T("capitalflow.payInvoiceOf", { month: sbMonthLabel(inv.dueMonth), amount: money(inv.amount, "BRL") }) +
        (inv.dueDate ? " · " + T("capitalflow.payDueOn", { date: dayLabel(inv.dueDate) }) : "")
    );
    if (inv.overdue > 0) lines.push(T("capitalflow.payOverdueNote", { amount: money(inv.overdue, "BRL") }));
  }
  if (reason) lines.push(reason);
  return (
    '<div class="card"><h3>' +
    TH("capitalflow.payInvoice") +
    '</h3><p class="muted small" style="margin:0">' +
    esc(lines.join(" ")) +
    '</p><div class="gap"></div><button class="btn" data-act="cf-pay-invoice-open" data-v="' +
    esc(a.id) +
    '"' +
    (reason ? " disabled" : "") +
    ">" +
    TH("capitalflow.payInvoice") +
    "</button></div>"
  );
}
/* Seletor de fatura na ficha do cartão CF: "Fechada" (fechamento já passou,
   aguardando pagamento ou vencida — soma todas as fechadas em aberto) ×
   "Atual (aberta)" (primeiro ciclo ainda acumulando), lado a lado com o total
   de cada uma; tocar troca categorias e lançamentos exibidos. Ciclos futuros
   (parcelas) ficam fora. Sem fatura conhecida, nada é mostrado. */
function sbStatementGroups(a) {
  const meta = sbLoadCardMeta()[a.id] || {};
  const cycles = meta.invoice && Array.isArray(meta.invoice.cycles) ? meta.invoice.cycles : [];
  /* meta de antes desta versão não tem classificação/extrato: sem seletor
     enganoso até a próxima sincronização preencher */
  if (!cycles.length || !cycles.some(c => typeof c.closed === "boolean")) return null;
  const closedCycles = cycles.filter(c => c.closed);
  const current = cycles.find(c => !c.closed) || null;
  const group = list => ({
    cycles: list,
    total: rnd(list.reduce((sum, c) => sum + (Number(c.amount) || 0), 0)),
    items: list.flatMap(c => (Array.isArray(c.items) ? c.items.map(item => ({ ...item, dueMonth: c.dueMonth })) : [])),
  });
  return {
    closed: group(closedCycles),
    current: group(current ? [current] : []),
    future: cycles.filter(c => !c.closed && c !== current).length,
  };
}
function sbStmtBodyHtml(a, tab, groups) {
  const g = tab === "closed" ? groups.closed : groups.current;
  const cycle = g.cycles[0] || null;
  const head = [accInstLabel(a)];
  if (cycle) head.push(T("capitalflow.stmtOfMonth", { month: sbMonthLabel(cycle.dueMonth) }));
  if (tab === "closed" && cycle && cycle.dueDate)
    head.push(T("capitalflow.payDueOn", { date: dayLabel(cycle.dueDate) }));
  if (tab === "closed" && g.cycles.some(c => c.overdue)) head.push(T("capitalflow.stmtOverdue"));
  if (tab === "current" && cycle && cycle.closingDate)
    head.push(T("capitalflow.stmtClosesOn", { date: dayLabel(cycle.closingDate) }));
  if (tab === "current" && cycle && cycle.dueDate)
    head.push(T("capitalflow.payDueOn", { date: dayLabel(cycle.dueDate) }));
  let h = head.length ? '<p class="muted small" style="margin:8px 0 0">' + esc(head.join(" · ")) + "</p>" : "";
  if (!g.items.length) {
    h +=
      '<p class="muted small" style="margin:8px 0 0">' +
      TH(tab === "closed" ? "capitalflow.stmtEmptyClosed" : "capitalflow.stmtEmptyCurrent") +
      "</p>";
  } else {
    /* categorias do ciclo escolhido, maior primeiro */
    const byCat = new Map();
    g.items.forEach(item => {
      const id = item.adjustment || item.consolidated ? "" : sbMapCat(item.cat);
      byCat.set(id, rnd((byCat.get(id) || 0) + (Number(item.amount) || 0)));
    });
    const catRows = [...byCat.entries()]
      .filter(([, total]) => total !== 0)
      .sort((x, y) => y[1] - x[1])
      .map(([id, total]) => {
        const c = id ? cat(id) : null;
        return (
          '<div class="tx stk">' +
          (c ? emblem(c, "em") : emblem({ i: "receipt_long", c: "#5f7389" }, "em")) +
          '<span class="mid"><span class="d">' +
          esc(c ? catName(c) : T("capitalflow.stmtAdjustment")) +
          '</span></span><span class="a">' +
          esc(money(total, "BRL")) +
          "</span></div>"
        );
      })
      .join("");
    if (catRows)
      h +=
        '<div class="lbl" style="margin-top:10px">' +
        TH("capitalflow.stmtCats") +
        '</div><div class="list">' +
        catRows +
        "</div>";
    const multiMonth = g.cycles.length > 1;
    h +=
      '<div class="list" style="margin-top:8px">' +
      g.items
        .map(item => {
          const c = item.adjustment || item.consolidated ? null : cat(sbMapCat(item.cat));
          const desc = item.desc || T(item.adjustment ? "capitalflow.stmtAdjustment" : "capitalflow.stmtConsolidated");
          const sub = [
            item.date ? dayLabel(item.date) : "",
            c ? catName(c) : "",
            item.parcTotal >= 2 ? parcLabel(item.parcN, item.parcTotal) : "",
            item.parcTotal >= 2 && item.parcTotalAmt > 0
              ? T(item.parcApprox ? "parc.totalApprox" : "parc.totalOf", {
                  amount: hideFig(money(item.parcTotalAmt, "BRL")),
                })
              : "",
            multiMonth ? sbMonthLabel(item.dueMonth) : "",
          ]
            .filter(Boolean)
            .join(" · ");
          return (
            '<div class="tx stk">' +
            (c ? emblem(c, "em") : emblem({ i: "receipt_long", c: "#5f7389" }, "em")) +
            '<span class="mid"><span class="d">' +
            esc(desc) +
            "</span>" +
            (sub ? '<span class="s">' + esc(sub) + "</span>" : "") +
            '</span><span class="a">' +
            esc(money(Number(item.amount) || 0, "BRL")) +
            "</span></div>"
          );
        })
        .join("") +
      "</div>";
  }
  if (groups.future > 0)
    h += '<p class="muted small" style="margin:8px 0 0">' + TH("capitalflow.stmtFutureNote") + "</p>";
  return h;
}
function sbInvoiceStatementHtml(a) {
  const groups = sbStatementGroups(a);
  if (!groups) return "";
  const tab =
    F && F.kind === "acc" && F.id === a.id && (F.stmt === "closed" || F.stmt === "current")
      ? F.stmt
      : groups.closed.total > 0
        ? "closed"
        : "current";
  if (F && F.kind === "acc" && F.id === a.id) F.stmt = tab;
  const btn = (key, labelKey, total) =>
    '<button class="chip lead stmtchip" data-act="cf-stmt-tab" data-v="' +
    key +
    '" aria-pressed="' +
    (tab === key) +
    '"><span class="chn">' +
    TH(labelKey) +
    '</span><span class="muted small">' +
    esc(money(total, "BRL")) +
    "</span></button>";
  return (
    '<div class="card" id="cf-stmt"><div class="chips stmtchips" role="group" aria-label="' +
    esc(T("capitalflow.stmtTitle")) +
    '">' +
    btn("closed", "capitalflow.stmtClosed", groups.closed.total) +
    btn("current", "capitalflow.stmtCurrent", groups.current.total) +
    '</div><div id="cf-stmt-body">' +
    sbStmtBodyHtml(a, tab, groups) +
    "</div></div>"
  );
}
function sbStmtPick(tab) {
  if (!F || F.kind !== "acc" || (tab !== "closed" && tab !== "current")) return;
  const a = acc(F.id);
  const groups = a && sbStatementGroups(a);
  const body = $("#cf-stmt-body");
  if (!a || !groups || !body) return;
  F.stmt = tab;
  document
    .querySelectorAll('[data-act="cf-stmt-tab"]')
    .forEach(b => b.setAttribute("aria-pressed", String(b.getAttribute("data-v") === tab)));
  body.innerHTML = sbStmtBodyHtml(a, tab, groups);
  fitFigures(body);
}
/* bloco oficial na ficha da dívida payable CF (loans.js loanOpen): substitui o
   formulário local, que era sobrescrito no sync e podia duplicar o pagamento */
/* Payables have their own view and real history; local loan commands must not edit them. */
function sbPayableDate(date) {
  return date ? date.split("-").reverse().join("/") : "Sem vencimento";
}
function sbPayableOrigin(id, originType) {
  const a = acc(id);
  return a ? accTag(a) + " " + kindTag(a) : esc(originType === "CASH" ? "Dinheiro" : "Origem indisponível");
}
function sbPayableStatus(l, i) {
  return l.payable.status === "CANCELED" ? "Cancelada" : i.st === "cleared" ? "Paga" : stLabel(l, i.st);
}
function sbPayableRow(l, i) {
  const p = l.payable;
  const due = sbPayableDate(p.due);
  return (
    '<div class="loanrow payable-row"><button class="tx stk" data-act="loan-open" data-v="' +
    esc(l.id) +
    '">' +
    emblem(LOAN_EMB.borrow, "em") +
    '<span class="mid"><div class="d">' +
    esc(loanWho(l)) +
    '</div><div class="s">' +
    sbPayableOrigin(l.payOrigin, p.originType) +
    " · " +
    esc(due) +
    '</div></span><span class="a">' +
    figHTML(money(i.open ? i.left : i.total, "BRL")) +
    '<small><span class="st ' +
    i.st +
    '">' +
    esc(sbPayableStatus(l, i)) +
    "</span></small></span></button>" +
    (i.open
      ? '<button class="recvbtn" data-act="cf-pay-payable-open" data-v="' +
        esc(l.id) +
        '">' +
        TH("capitalflow.payNow") +
        "</button>"
      : "") +
    "</div>"
  );
}
function sbPayableHistory(l) {
  const p = l.payable;
  const rows = p.payments
    .map(
      payment =>
        '<div class="tx payable-history"><span class="mid"><div class="d">' +
        (payment.reversed ? "Pagamento estornado" : "Pagamento registrado") +
        '</div><div class="s">' +
        esc(payment.date ? dayLabel(payment.date) : "Data indisponível") +
        "</div>" +
        payment.sources
          .map(
            source =>
              '<div class="s">' +
              sbPayableOrigin(source.account, "") +
              " · " +
              esc(money(source.amount, "BRL")) +
              (source.interest > 0 ? " · Juros " + esc(money(source.interest, "BRL")) : "") +
              "</div>"
          )
          .join("") +
        '</span><span class="a">' +
        esc(money(payment.amount, "BRL")) +
        "</span></div>"
    )
    .join("");
  return (
    '<div class="sec">' +
    TH("common.history") +
    "</div>" +
    (rows ? '<div class="list">' + rows + "</div>" : '<p class="hint">Nenhum pagamento registrado.</p>')
  );
}
function sbPayableDetailHtml(l) {
  const i = loanInfo(l),
    p = l.payable;
  return (
    '<div class="hero"><div class="t">Vencimento: ' +
    esc(sbPayableDate(p.due)) +
    '</div><div class="v">' +
    figHTML(money(i.open ? i.left : i.total, "BRL")) +
    '</div><div class="t">' +
    '<span class="st ' +
    i.st +
    '">' +
    esc(sbPayableStatus(l, i)) +
    '</span></div><div class="t">' +
    sbPayableOrigin(l.payOrigin, p.originType) +
    "</div></div>" +
    (l.note ? '<p class="muted small">' + esc(l.note) + "</p>" : "")
  );
}
function sbPayableActions(l) {
  const i = loanInfo(l);
  if (!i.open || !sbIsConnected() || !l.payable.updatedAt) return "";
  return (
    '<div class="gap"></div><button class="btn tonal" data-act="cf-payable-edit" data-v="' +
    esc(l.id) +
    '">Editar dívida</button>' +
    (i.paid === 0
      ? '<div class="gap"></div><button class="btn danger" data-act="cf-payable-cancel" data-v="' +
        esc(l.id) +
        '">Cancelar dívida</button>'
      : "")
  );
}
function sbOpenPayableDetail(l) {
  if (loanInfo(l).open && !sbPayPayableBlockReason(l.id)) return sbOpenPayPayableSheet(l.id);
  CF_PAY = null;
  openSheet(loanWho(l), sbPayableDetailHtml(l) + sbPayableHistory(l) + sbPayableActions(l));
}
function sbPayableEdit(lid) {
  const l = loan(lid);
  if (!l?.payable || !loanInfo(l).open || !sbIsConnected()) return;
  const p = l.payable;
  CF_PAY = null;
  openSheet(
    "Editar dívida",
    '<div class="field"><label for="pd-name">Credor</label><input id="pd-name" maxlength="160" value="' +
      esc(l.person) +
      '"></div><div class="field"><label for="pd-note">Descrição</label><input id="pd-note" maxlength="240" value="' +
      esc(l.note) +
      '"></div><div class="field"><label for="pd-cat">Categoria</label><input id="pd-cat" maxlength="100" value="' +
      esc(p.category) +
      '"></div><div class="field"><label for="pd-total">Valor total (BRL)</label><input id="pd-total" type="number" min="0.01" step="0.01" value="' +
      p.total +
      '"></div><div class="field"><label for="pd-due">Vencimento</label><input id="pd-due" type="date" value="' +
      esc(p.due) +
      '"></div><button class="btn" data-act="cf-payable-save" data-v="' +
      esc(lid) +
      '">Salvar</button>'
  );
}
async function sbRevisePayable(lid, action) {
  const l = loan(lid);
  if (!l?.payable || !loanInfo(l).open || sbBusy || !sbIsConnected()) return;
  const p = l.payable;
  const patch =
    action === "CANCEL"
      ? {}
      : {
          creditor_name: /** @type {HTMLInputElement} */ ($("#pd-name")).value.trim(),
          description: /** @type {HTMLInputElement} */ ($("#pd-note")).value.trim(),
          category: /** @type {HTMLInputElement} */ ($("#pd-cat")).value.trim(),
          total_amount: Number(/** @type {HTMLInputElement} */ ($("#pd-total")).value),
          due_date: /** @type {HTMLInputElement} */ ($("#pd-due")).value || null,
        };
  if (action === "EDIT") {
    const missing = [];
    if (!patch.creditor_name) missing.push([$("#pd-name"), "Informe o credor."]);
    if (!patch.description) missing.push([$("#pd-note"), "Informe a descrição da dívida."]);
    if (!patch.category) missing.push([$("#pd-cat"), "Informe a categoria."]);
    if (
      !Number.isFinite(patch.total_amount) ||
      patch.total_amount <= loanInfo(l).paid ||
      Math.abs(patch.total_amount * 100 - Math.round(patch.total_amount * 100)) > 0.000001
    )
      missing.push([
        $("#pd-total"),
        loanInfo(l).paid > 0
          ? "O valor total precisa ser maior que o já pago (" +
            money(loanInfo(l).paid, "BRL") +
            "), com até duas casas decimais."
          : "Informe um valor total válido, com até duas casas decimais.",
      ]);
    if (missing.length) {
      missing.forEach(([el, msg], i) => fieldError(el, msg, i === 0));
      return;
    }
  }
  const requestId = sbUuid();
  const apply = async () => {
    if (sbBusy) return;
    sbBusy = true;
    try {
      const sess = await sbEnsureSession();
      await sbRpc(
        "personal_wallet_revise_payable",
        {
          p_payable_id: lid.slice(7),
          p_action: action,
          p_expected_updated_at: p.updatedAt,
          p_request_id: requestId,
          p_patch: patch,
        },
        sess.access_token
      );
      closeSheet();
      const result = await sbPullWallet({ silent: true, afterWrite: true });
      snack(result.ok ? "Dívida atualizada." : "Alteração registrada. Atualize para conferir.");
    } catch (e) {
      snack(sbErrorMessage(e, "Não foi possível atualizar a dívida."));
    } finally {
      sbBusy = false;
    }
  };
  askDialog(
    action === "CANCEL" ? "Cancelar dívida?" : "Salvar alterações?",
    loanWho(l) + " · " + sbPayableDate(p.due),
    action === "CANCEL" ? "Cancelar dívida" : "Salvar",
    apply,
    { cancel: T("common.goBack") }
  );
}

function sbPayPayableBlockHtml(l, i) {
  const reason = sbPayPayableBlockReason(l.id);
  return (
    '<div class="card out"><h3>' +
    TH("capitalflow.payPayableQ") +
    '</h3><p class="muted small" style="margin:0">' +
    esc(T("capitalflow.payPayableHint", { amount: money(i.left, "BRL") }) + (reason ? " " + reason : "")) +
    '</p><div class="gap"></div><button class="btn" data-act="cf-pay-payable-open" data-v="' +
    esc(l.id) +
    '"' +
    (reason ? " disabled" : "") +
    ">" +
    ic("check") +
    TH("capitalflow.payNow") +
    "</button></div>"
  );
}

function sbPayAccountChips(selected, includeCards) {
  const bals = balances();
  const cardMeta = includeCards ? sbLoadCardMeta() : {};
  const accounts = sbCfPayAccounts();
  const cards = includeCards ? sbCfPayCards() : [];
  const chip = (a, sub) =>
    '<button class="chip lead acchip acstack" data-act="cf-pay-acc" data-v="' +
    esc(a.id) +
    '" aria-pressed="' +
    (a.id === selected) +
    '"' +
    accVar(a) +
    ">" +
    chipEmb(accEmb(a)) +
    '<span class="chn" dir="auto">' +
    esc(a.name) +
    '</span><span class="chbal">' +
    figHTML(sub) +
    "</span></button>";
  const accSection = accounts.length
    ? '<div class="lbl cf-recv-label">' +
      esc(T("capitalflow.payFromAccount")) +
      '</div><div class="chips cf-recv-chips" id="pg-acc-box" role="group" aria-label="' +
      esc(T("capitalflow.payFromAccount")) +
      '">' +
      accounts.map(a => chip(a, money(bals[a.id] || 0, a.currency))).join("") +
      "</div>"
    : "";
  const cardSection = cards.length
    ? '<div class="lbl cf-recv-label">' +
      esc(T("liabs.cards")) +
      '</div><div class="chips cf-recv-chips" id="pg-card-box" role="group" aria-label="' +
      esc(T("liabs.cards")) +
      '">' +
      cards
        .map(a => {
          const m = cardMeta[a.id];
          const sub =
            m && m.limit > 0
              ? T("liabs.currentBillAvail", { available: money(m.available || 0, a.currency) }).replace(
                  /^[^·]+·\s*/,
                  ""
                )
              : money(bals[a.id] || 0, a.currency);
          return chip(a, sub);
        })
        .join("") +
      "</div>"
    : "";
  return String(selected || "").startsWith("cf-card-") ? cardSection + accSection : accSection + cardSection;
}

function sbSplitPayHtml(d) {
  const options = selected =>
    '<option value="">Selecionar origem</option>' +
    sbCfPaySources()
      .map(
        a =>
          '<option value="' +
          esc(a.id) +
          '"' +
          (selected === a.id ? " selected" : "") +
          ">" +
          esc(a.name + (a.type === "card" ? " · Cartão" : " · Conta")) +
          "</option>"
      )
      .join("");
  return (
    '<details class="payable-split"' +
    (d.splitOpen ? " open" : "") +
    "><summary>Dividir pagamento / juros do cartão</summary>" +
    '<p class="hint">A origem principal paga o restante. Até duas contas e dois cartões.</p>' +
    '<div class="field"><label for="pg-interest">Juros da origem principal (%)</label><input id="pg-interest" type="number" min="0" max="100" step="0.01" value="' +
    esc(d.primaryInterest || "") +
    '"></div>' +
    [0, 1, 2]
      .map(i => {
        const x = (d.extras || [])[i] || {};
        return (
          '<div class="payable-split-row"><div class="field"><label for="pg-source-' +
          i +
          '">Origem adicional ' +
          (i + 1) +
          '</label><select id="pg-source-' +
          i +
          '">' +
          options(x.account) +
          '</select></div><div class="cfrow2"><div class="field"><label for="pg-part-' +
          i +
          '">Valor (BRL)</label><input id="pg-part-' +
          i +
          '" type="number" min="0.01" step="0.01" value="' +
          esc(x.amount || "") +
          '"></div><div class="field"><label for="pg-rate-' +
          i +
          '">Juros cartão (%)</label><input id="pg-rate-' +
          i +
          '" type="number" min="0" max="100" step="0.01" value="' +
          esc(x.interest || "") +
          '"></div></div></div>'
        );
      })
      .join("") +
    "</details>"
  );
}

function sbDrawPaySheet() {
  const d = CF_PAY;
  if (!d) return;
  const invoice = d.kind === "invoice";
  showSheet(
    "#sheet",
    "sheet",
    "sheet-bg",
    "close",
    (invoice ? T("capitalflow.payInvoice") : T("capitalflow.payNow")) + " · " + d.targetName,
    (!invoice && loan(d.targetId)?.payable ? sbPayableDetailHtml(loan(d.targetId)) : "") +
      '<p class="muted small" style="margin:0 0 8px">' +
      esc(
        invoice
          ? T("capitalflow.payInvoiceOf", { month: sbMonthLabel(d.dueMonth), amount: money(d.ceiling, "BRL") }) +
              (d.dueDate ? " · " + T("capitalflow.payDueOn", { date: dayLabel(d.dueDate) }) : "")
          : "Saldo em aberto: " +
              money(d.ceiling, "BRL") +
              (d.dueDate ? " · Vencimento: " + sbPayableDate(d.dueDate) : "")
      ) +
      "</p>" +
      (d.attemptPending
        ? '<p class="muted small" id="pg-attempt" style="margin:0 0 8px">' +
          esc(T("capitalflow.payAttemptPending")) +
          "</p>"
        : "") +
      (invoice && d.cycles && d.cycles.length > 1
        ? '<div class="lbl cf-recv-label">' +
          esc(T("capitalflow.payCycle")) +
          '</div><div class="chips cf-recv-chips" role="group" aria-label="' +
          esc(T("capitalflow.payCycle")) +
          '">' +
          d.cycles
            .map(
              c =>
                '<button class="chip lead acchip" data-act="cf-pay-cycle" data-v="' +
                esc(c.dueMonth) +
                '" aria-pressed="' +
                (c.dueMonth === d.dueMonth) +
                '"><span class="chn">' +
                esc(sbMonthLabel(c.dueMonth)) +
                '</span><span class="muted small">' +
                esc(money(c.amount, "BRL")) +
                (c.dueDate ? " · " + esc(dayLabel(c.dueDate)) : "") +
                "</span></button>"
            )
            .join("") +
          "</div>"
        : "") +
      '<div class="cfrow2"><div class="field"><label for="pg-amt">' +
      esc(T("capitalflow.payAmount")) +
      '</label><input id="pg-amt" type="number" step="0.01" min="0.01" max="' +
      d.ceiling +
      '" value="' +
      esc(d.amount) +
      '"></div>' +
      '<div class="field"><label for="pg-date">' +
      esc(T("capitalflow.payDate")) +
      '</label><input id="pg-date" type="date" max="' +
      todayManaus() +
      '" value="' +
      esc(d.date) +
      '"></div>' +
      "</div>" +
      sbPayAccountChips(d.account, !invoice) +
      (!invoice ? sbSplitPayHtml(d) : "") +
      '<p class="muted small" id="pg-error" role="alert" style="margin:8px 0 0;color:var(--error,#b3261e)"' +
      (d.error ? "" : " hidden") +
      ">" +
      esc(d.error || "") +
      "</p>" +
      (d.authRequired
        ? '<button class="btn text" type="button" data-act="sb-login" style="width:100%;margin-top:8px">Entrar novamente</button>'
        : "") +
      '<div class="gap"></div>' +
      '<button class="btn" id="pg-go" data-act="cf-pay-submit">' +
      esc(invoice ? T("capitalflow.payInvoice") : T("capitalflow.payNow")) +
      "</button>" +
      (!invoice && loan(d.targetId)?.payable
        ? sbPayableHistory(loan(d.targetId)) + sbPayableActions(loan(d.targetId))
        : "")
  );
}

function sbOpenPayInvoiceSheet(accId, preset) {
  const a = acc(accId);
  if (!a || !String(accId).startsWith("cf-card-")) return;
  const reason = sbPayInvoiceBlockReason(accId);
  if (reason) {
    snack(reason);
    return;
  }
  const meta = sbLoadCardMeta()[accId];
  const inv = meta.invoice;
  const accounts = sbCfPayAccounts();
  const cfId = String(accId).slice("cf-card-".length);
  const cycles =
    inv.cycles && inv.cycles.length
      ? inv.cycles
      : [{ dueMonth: inv.dueMonth, amount: inv.amount, dueDate: inv.dueDate || "", overdue: inv.overdue > 0 }];
  /* tentativa anterior sem confirmação: reabre no mesmo ciclo/dados/chave */
  const attempt = sbPayAttemptFor("invoice", cfId);
  const attemptCycle = attempt && attempt.state !== "paid" ? cycles.find(c => c.dueMonth === attempt.dueMonth) : null;
  const presetCycle = preset && preset.dueMonth ? cycles.find(c => c.dueMonth === preset.dueMonth) : null;
  const cycle = attemptCycle || presetCycle || cycles.find(c => c.dueMonth === inv.dueMonth) || cycles[0];
  /* aviso maior que a fatura: o valor é limitado à fatura, mas avisando */
  const presetOver =
    !attemptCycle && preset && preset.amount > cycle.amount
      ? T("bankNotif.invoiceOver", { notice: money(preset.amount, "BRL"), amount: money(cycle.amount, "BRL") })
      : "";
  CF_PAY = {
    kind: "invoice",
    targetId: accId,
    cfId,
    targetName: a.name,
    cycles,
    dueMonth: cycle.dueMonth,
    dueDate: cycle.dueDate || "",
    ceiling: cycle.amount,
    /* preset da sugestão de notificação: valor do aviso (baixa parcial se
       divergir da fatura) e conta do banco que avisou, ambos trocáveis */
    amount: attemptCycle
      ? String(attempt.amount)
      : preset && preset.amount > 0
        ? String(Math.min(preset.amount, cycle.amount))
        : String(cycle.amount),
    notifKey: (preset && preset.notifKey) || "",
    /* data do pagamento: tentativa anterior, senão a do aviso (notificação),
       senão hoje America/Manaus — visível e editável na folha */
    date:
      attemptCycle && attempt.date
        ? attempt.date
        : preset && preset.date && preset.date <= todayManaus()
          ? preset.date
          : todayManaus(),
    /* sem correspondência (preset local, sem conta vinculada) NÃO chuta a
       primeira cadastrada: fica sem seleção e a folha pede a conta */
    account:
      attemptCycle && accounts.some(x => x.id === attempt.account)
        ? attempt.account
        : preset && preset.account && accounts.some(x => x.id === preset.account)
          ? preset.account
          : meta.linkedAccount && accounts.some(x => x.id === meta.linkedAccount)
            ? meta.linkedAccount
            : "",
    requestId: attemptCycle ? attempt.requestId : sbUuid(),
    attemptedSig: attemptCycle ? attempt.sig : "",
    attemptPending: !!attemptCycle,
    sending: false,
    error: presetOver,
  };
  if (!CF_PAY.account && !CF_PAY.error) CF_PAY.error = T("capitalflow.payPickAccount");
  sbDrawPaySheet();
}

function sbOpenPayPayableSheet(loanId) {
  const l = loan(loanId);
  if (!l || !String(loanId).startsWith("cf-pay-")) return;
  F = null;
  const reason = sbPayPayableBlockReason(loanId);
  if (reason) {
    snack(reason);
    return;
  }
  const i = loanInfo(l);
  if (!i.open || !(i.left > 0)) {
    snack(T("capitalflow.paySettled"));
    return;
  }
  const sources = sbCfPaySources();
  const cfId = String(loanId).slice("cf-pay-".length);
  const attempt = sbPayAttemptFor("payable", cfId, "");
  const pending = attempt && attempt.state !== "paid" ? attempt : null;
  const preferred =
    pending && sources.some(x => x.id === pending.account)
      ? pending.account
      : l.payOrigin && sources.some(x => x.id === l.payOrigin)
        ? l.payOrigin
        : sources.some(x => x.id === l.account)
          ? l.account
          : "";
  CF_PAY = {
    kind: "payable",
    targetId: loanId,
    cfId,
    targetName: loanWho(l),
    cycles: [],
    dueMonth: "",
    dueDate: l.payable ? l.payable.due : i.nextDue,
    extras: pending?.extras || [],
    primaryInterest: pending?.primaryInterest || 0,
    splitOpen: !!(pending?.extras?.length || pending?.primaryInterest),
    ceiling: i.left,
    amount: pending ? String(pending.amount) : String(i.left),
    account: preferred,
    date: pending && pending.date ? pending.date : todayManaus(),
    requestId: pending ? pending.requestId : sbUuid(),
    attemptedSig: pending ? pending.sig : "",
    attemptPending: !!pending,
    sending: false,
    error: "",
  };
  sbDrawPaySheet();
}
function sbPickPayCycle(dueMonth) {
  if (!CF_PAY || CF_PAY.sending || CF_PAY.kind !== "invoice") return;
  const cycle = (CF_PAY.cycles || []).find(c => c.dueMonth === dueMonth);
  if (!cycle || cycle.dueMonth === CF_PAY.dueMonth) return;
  CF_PAY.dueMonth = cycle.dueMonth;
  CF_PAY.dueDate = cycle.dueDate || "";
  CF_PAY.ceiling = cycle.amount;
  CF_PAY.amount = String(cycle.amount);
  CF_PAY.error = "";
  sbDrawPaySheet();
}

function sbOnPayChange(id, val) {
  if (!CF_PAY) return;
  if (id === "pg-amt") CF_PAY.amount = val;
  else if (id === "pg-date") CF_PAY.date = val;
  else if (id === "pg-interest") CF_PAY.primaryInterest = val;
  else {
    const m = /^pg-(source|part|rate)-(0|1|2)$/.exec(id);
    if (m) {
      const i = Number(m[2]);
      CF_PAY.extras ||= [];
      CF_PAY.extras[i] ||= {};
      CF_PAY.extras[i][{ source: "account", part: "amount", rate: "interest" }[m[1]]] = val;
    }
  }
}
function sbPickPayAccount(id) {
  if (!CF_PAY || CF_PAY.sending) return;
  CF_PAY.account = id;
  clearFieldError($("#pg-acc-box"));
  clearFieldError($("#pg-card-box"));
  if (CF_PAY.error === T("capitalflow.payPickAccount")) sbPayError("");
  document
    .querySelectorAll('[data-act="cf-pay-acc"]')
    .forEach(b => b.setAttribute("aria-pressed", String(b.getAttribute("data-v") === id)));
}
function sbPayError(message, fieldEl) {
  if (!CF_PAY) return;
  CF_PAY.error = message;
  const el = $("#pg-error");
  if (el) {
    el.textContent = message;
    el.hidden = !message;
  }
  /* além do texto vermelho, o campo faltante fica destacado e focado */
  if (message && fieldEl)
    fieldError(fieldEl, message, true, false); // motivo já está no #pg-error
  else if (message) snack(message);
}

function sbPaySessionError() {
  const message = "Não foi possível validar a sessão para continuar o pagamento.";
  if (!CF_PAY) return;
  CF_PAY.error = message;
  CF_PAY.authRequired = true;
  sbDrawPaySheet();
}

/* validação + confirmação (valor/conta/alvo) antes de qualquer chamada de dinheiro */
function sbSubmitPay() {
  if (!CF_PAY || CF_PAY.sending) return;
  if (sbBusy) return sbPayError(T("capitalflow.wait"));
  const d = CF_PAY;
  /* campo apagado invalida: não cai para o valor/data anteriores do estado */
  const amtEl = $("#pg-amt");
  const amtText = amtEl ? String(amtEl.value).trim() : String(d.amount || "").trim();
  const rawAmount = amtText === "" ? NaN : Number(amtText);
  const amount = rnd(rawAmount);
  const dateEl = $("#pg-date");
  const date = String(dateEl ? dateEl.value : d.date || "");
  d.amount = amtText;
  d.date = date;
  if (!(rawAmount > 0) || Math.abs(rawAmount * 100 - Math.round(rawAmount * 100)) > 0.000001)
    return sbPayError(T("capitalflow.payAmountInvalid"), $("#pg-amt"));
  if (amount > d.ceiling + 0.000001)
    return sbPayError(T("capitalflow.payAmountOver", { amount: money(d.ceiling, "BRL") }), $("#pg-amt"));
  const validSource =
    d.account &&
    acc(d.account) &&
    (String(d.account).startsWith("cf-acc-") || (d.kind === "payable" && String(d.account).startsWith("cf-card-")));
  if (!validSource) return sbPayError(T("capitalflow.payPickAccount"), $("#pg-acc-box") || $("#pg-card-box"));
  {
    const parsed = new Date(date + "T00:00:00Z");
    if (
      !/^\d{4}-\d{2}-\d{2}$/.test(date) ||
      Number.isNaN(parsed.getTime()) ||
      parsed.toISOString().slice(0, 10) !== date
    )
      return sbPayError(T("capitalflow.payDateInvalid"), $("#pg-date"));
    if (date > todayManaus()) return sbPayError(T("capitalflow.payDateFuture"), $("#pg-date"));
  }
  let sources = null;
  if (d.kind === "payable") {
    const val = id => /** @type {HTMLInputElement} */ ($(id))?.value || "";
    d.primaryInterest = val("#pg-interest");
    d.extras = [0, 1, 2].map(i => ({
      account: val("#pg-source-" + i),
      amount: val("#pg-part-" + i),
      interest: val("#pg-rate-" + i),
    }));
    sources = cfPayablePaymentSources(
      amount,
      d.account,
      d.extras,
      sbCfPaySources().map(a => a.id),
      d.primaryInterest
    );
    if (!sources)
      return sbPayError(
        "Confira as origens, valores e juros. Não repita a mesma conta ou cartão.",
        document.querySelector(".payable-split")
      );
  }
  sbPayError("");
  const accountName = acc(d.account).name;
  const body =
    d.kind === "invoice"
      ? T("capitalflow.payConfirmInvoice", {
          amount: money(amount, "BRL"),
          account: accountName,
          card: d.targetName,
          month: sbMonthLabel(d.dueMonth),
        }) +
        " · " +
        T("capitalflow.payDate") +
        ": " +
        dayLabel(date)
      : T("capitalflow.payConfirmPayable", {
          amount: money(amount, "BRL"),
          account: accountName,
          creditor: d.targetName,
          date: dayLabel(date),
        }) + (d.dueDate ? " · Vencimento da dívida: " + sbPayableDate(d.dueDate) : " · Sem vencimento");
  const sourceSummary =
    sources && (sources.length > 1 || sources.some(x => x.interestRate > 0))
      ? " · " +
        sources
          .map(
            x =>
              (acc((x.kind === "CARD" ? "cf-card-" : "cf-acc-") + x.id)?.name || x.id) +
              ": " +
              money(x.amount, "BRL") +
              (x.interestRate ? " + " + x.interestRate + "% de juros" : "")
          )
          .join(" · ")
      : "";
  askDialog(
    T("capitalflow.payConfirmQ"),
    body + sourceSummary,
    T("capitalflow.payNow"),
    () => sbDoPay(amount, date, sources),
    {
      cancel: T("common.cancel"),
    }
  );
}

async function sbDoPay(amount, date, sources = null) {
  const d = CF_PAY;
  if (!d || d.sending) return; // duplo toque não paga duas vezes
  const split = sources && (sources.length > 1 || sources.some(x => x.interestRate > 0));
  const sig =
    [d.kind, d.cfId, d.dueMonth, d.account, amount.toFixed(2), date].join(":") +
    (split ? ":" + JSON.stringify(sources) : "");
  /* mesma assinatura de uma tentativa persistida (fechou/reabriu, erro ambíguo):
     reusa a chave dela; mudou qualquer dado, é operação nova com chave nova */
  const stored = sbPayAttemptFor(d.kind, d.cfId, d.dueMonth);
  if (stored && stored.sig === sig && stored.state !== "paid") d.requestId = stored.requestId;
  else if (d.attemptedSig && d.attemptedSig !== sig) d.requestId = sbUuid();
  d.attemptedSig = sig;
  d.sending = true;
  sbBusy = true;
  const attemptBase = {
    kind: d.kind,
    cfId: d.cfId,
    targetId: d.targetId,
    dueMonth: d.dueMonth,
    sig,
    requestId: d.requestId,
    amount,
    account: d.account,
    date,
    extras: d.extras || [],
    primaryInterest: d.primaryInterest || 0,
  };
  /* persiste ANTES de enviar: se o app morrer no meio, a reabertura reusa a chave */
  sbStorePayAttempt({ ...attemptBase, state: "sending", updatedAt: new Date().toISOString() });
  const btn = $("#pg-go");
  if (btn) {
    btn.disabled = true;
    btn.textContent = T("capitalflow.paying");
  }
  ["#pg-amt", "#pg-date"].forEach(sel => {
    const el = $(sel);
    if (el) el.disabled = true;
  });
  try {
    let sess;
    try {
      sess = await sbEnsurePaymentSession();
    } catch (authErr) {
      /* Clock skew or an already-rotated refresh token must not block a still-valid
         access token: try the idempotent RPC with the cached token first, and only
         report AUTH_SESSION_EXPIRED if the server itself rejects it with 401. */
      const cached = sbLoadSession();
      if (cached && cached.access_token) sess = cached;
      else throw authErr;
    }
    const callPayRpc = async token => {
      if (d.kind === "invoice") {
        const params = {
          p_card_id: d.cfId,
          p_due_month: d.dueMonth,
          p_account_id: d.account.slice("cf-acc-".length),
          p_amount: amount,
          p_request_id: d.requestId,
        };
        /* hoje é omitido (compatível com a RPC atual); retroativo vai como
           p_payment_date e entra na assinatura de idempotência */
        if (date && date < todayManaus()) params.p_payment_date = date;
        let paid;
        try {
          paid = await sbRpc("personal_wallet_pay_invoice_partial", params, token);
        } catch (e) {
          if (
            params.p_payment_date &&
            /p_payment_date|function.*does not exist|schema cache/i.test(String((e && e.message) || e))
          )
            throw new Error(T("capitalflow.payDateRetroWait"));
          throw e;
        }
        return T("capitalflow.payInvoiceDone", {
          amount: money(Number(paid) || amount, "BRL"),
          card: d.targetName,
          month: sbMonthLabel(d.dueMonth),
        });
      }
      const fromCard = String(d.account).startsWith("cf-card-");
      const params = split
        ? { p_payable_id: d.cfId, p_sources: sources, p_proof_path: null, p_request_id: d.requestId }
        : fromCard
          ? {
              p_payable_id: d.cfId,
              p_card_id: d.account.slice("cf-card-".length),
              p_amount: amount,
              p_proof_path: null,
              p_request_id: d.requestId,
            }
          : {
              p_payable_id: d.cfId,
              p_amount: amount,
              p_account_id: d.account.slice("cf-acc-".length),
              p_proof_path: null,
              p_request_id: d.requestId,
            };
      /* hoje é omitido, igual ao CapitalFlow (resolveRetroactivePaymentDate) */
      if (date && date < todayManaus()) params.p_payment_date = date;
      const res = await sbRpc(
        split
          ? "personal_wallet_pay_payable_split"
          : fromCard
            ? "personal_wallet_pay_payable_from_card"
            : "personal_wallet_pay_payable",
        params,
        token
      );
      const left = res && res.outstanding_balance !== undefined ? Number(res.outstanding_balance) : null;
      return (
        T("capitalflow.payPayableDone", { amount: money(amount, "BRL"), creditor: d.targetName }) +
        (left !== null && Number.isFinite(left)
          ? " " + T("capitalflow.payRemaining", { amount: money(left, "BRL") })
          : "")
      );
    };
    let resultText;
    try {
      resultText = await callPayRpc(sess.access_token);
    } catch (rpcErr) {
      if (rpcErr && rpcErr.status === 401) {
        const refreshed = await sbEnsureSession(true);
        try {
          resultText = await callPayRpc(refreshed.access_token);
        } catch (retryErr) {
          if (retryErr && retryErr.status === 401) retryErr.code = "AUTH_SESSION_EXPIRED";
          throw retryErr;
        }
      } else {
        throw rpcErr;
      }
    }
    /* sugestão de notificação que originou a baixa: tratada (histórico) */
    if (d.notifKey && typeof markBankNotifHandled === "function") markBankNotifHandled(d.notifKey, { how: "invoice" });
    /* RPC confirmou: a tentativa vira "paid" até o pull confirmar o snapshot;
       se o pull falhar, ela bloqueia reoferecer o mesmo alvo (aviso persistente) */
    sbStorePayAttempt({ ...attemptBase, state: "paid", updatedAt: new Date().toISOString() });
    /* sucesso tardio só fecha o PRÓPRIO sheet: se o usuário já está em outro,
       não fecha o sheet alheio nem apaga o estado dele */
    if (CF_PAY === d) {
      CF_PAY = null;
      if ($("#pg-amt")) closeSheet();
    }
    sbBusy = false;
    const pulled = await sbPullWallet({ silent: true, afterWrite: true });
    if (pulled && pulled.ok) snack(resultText);
    else snack(resultText + " " + T("capitalflow.paySyncFailed", { error: (pulled && pulled.error) || "" }).trim());
  } catch (e) {
    /* erro da RPC aparece no formulário, sem fingir sucesso; a tentativa fica
       persistida ("unknown"): retry igual — aqui ou reabrindo — reusa a chave */
    sbBusy = false;
    d.sending = false;
    sbStorePayAttempt({ ...attemptBase, state: "unknown", updatedAt: new Date().toISOString() });
    if (CF_PAY === d && $("#pg-amt")) {
      if (btn) {
        btn.disabled = false;
        btn.textContent = T(d.kind === "invoice" ? "capitalflow.payInvoice" : "capitalflow.payNow");
      }
      ["#pg-amt", "#pg-date"].forEach(sel => {
        const el = $(sel);
        if (el) el.disabled = false;
      });
      if (e && e.code === "AUTH_SESSION_EXPIRED") sbPaySessionError();
      else sbPayError(sbErrorMessage(e, T("capitalflow.rpcError")));
    } else {
      snack(sbErrorMessage(e, T("capitalflow.rpcError")));
    }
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
    snack("Prazo extra é do contrato sincronizado; empréstimo só local não tem prazo extra.");
    return;
  }
  if (!sbIsConnected()) {
    snack("Conecte sua conta para dar prazo extra (fica salvo na nuvem).");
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
    fieldError($("#px-until"), "Escolha uma data de hoje em diante para o prazo extra.");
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
    const pulled = await sbPullWallet({ silent: true, afterWrite: true }); // ressincroniza: o selo vem do banco, não de estado local
    const msg = "Prazo extra salvo até " + until.slice(8, 10) + "/" + until.slice(5, 7) + ".";
    snack(pulled && pulled.ok ? msg : msg + " Sincronize para atualizar a lista.");
  } catch (e) {
    sbBusy = false;
    if (btn) {
      btn.disabled = false;
      btn.textContent = d.active ? "Salvar prazo extra" : "Dar prazo extra";
    }
    snack(sbIsMissingExtraTermRpc(e) ? SB_EXTRA_TERM_PENDING : sbErrorMessage(e));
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
    const pulled = await sbPullWallet({ silent: true, afterWrite: true });
    snack(pulled && pulled.ok ? "Prazo extra cancelado." : "Prazo extra cancelado. Sincronize para atualizar a lista.");
  } catch (e) {
    sbBusy = false;
    if (btn) {
      btn.disabled = false;
      btn.textContent = "Cancelar prazo extra";
    }
    snack(sbIsMissingExtraTermRpc(e) ? SB_EXTRA_TERM_PENDING : sbErrorMessage(e));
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
    TH(SB_AUTH_MODE === "signup" ? "welcome.signup" : "welcome.login"),
    '<p class="muted small" style="margin:0 0 12px">' +
      TH(SB_AUTH_MODE === "signup" ? "capitalflow.authSignupHint" : "capitalflow.authLoginHint") +
      "</p>" +
      '<div class="field"><label for="sb-email">' +
      TH("capitalflow.email") +
      '</label><input id="sb-email" type="email" autocomplete="email" value="' +
      esc((sess && sess.user && sess.user.email) || "") +
      '" placeholder="' +
      TH("capitalflow.emailPlaceholder") +
      '"></div>' +
      '<div class="field"><label for="sb-pass">' +
      TH("capitalflow.password") +
      '</label><input id="sb-pass" type="password" autocomplete="current-password" placeholder="••••••••"></div>' +
      '<div class="gap"></div>' +
      '<button class="btn" data-act="sb-login-submit">' +
      TH(sbBusy ? "capitalflow.wait" : SB_AUTH_MODE === "signup" ? "welcome.signup" : "capitalflow.signInSync") +
      '</button><div class="gap"></div><button class="btn text" data-act="sb-auth-toggle">' +
      TH(SB_AUTH_MODE === "signup" ? "capitalflow.haveAccount" : "capitalflow.noAccount") +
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
  const missing = [];
  if (!email.trim()) missing.push([$("#sb-email"), T("capitalflow.emailPassword")]);
  if (!pass) missing.push([$("#sb-pass"), T("capitalflow.emailPassword")]);
  if (missing.length) {
    missing.forEach(([el, msg], i) => fieldError(el, msg, i === 0));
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
    const pendingPay = CF_PAY;
    closeSheet();
    sbBusy = false;
    await sbPullWallet();
    sbRealtimeOpen();
    if (pendingPay && CF_PAY === pendingPay) {
      pendingPay.error = "";
      pendingPay.authRequired = false;
      sbDrawPaySheet();
    }
  } catch (e) {
    sbBusy = false;
    snack(sbErrorMessage(e, T(SB_AUTH_MODE === "signup" ? "capitalflow.signupError" : "capitalflow.loginError")));
  }
}

function sbSettingsHtml() {
  const sess = sbLoadSession();
  const connected = !!(sess && sess.access_token);
  const when = sess && sess.lastSync ? new Date(sess.lastSync).toLocaleString(LOC.fmt) : "";
  const nClients = sbLoadClients().length;
  return (
    '<div class="card">' +
    (connected
      ? '<p class="small" style="margin:0 0 4px"><b>' +
        TH("capitalflow.connected") +
        "</b> " +
        esc((sess.user && sess.user.email) || T("capitalflow.accountFallback")) +
        "</p>" +
        '<p class="muted small" style="margin:0 0 12px">' +
        (when
          ? TH("capitalflow.lastSync", { when }) +
            (nClients ? " · " + TH("capitalflow.clientsCached", { count: nClients }) : "")
          : TH("capitalflow.autoSync")) +
        "</p>" +
        '<div class="row">' +
        '<button class="btn tonal" data-act="sb-logout"' +
        (sbBusy ? " disabled" : "") +
        ">" +
        TH("capitalflow.disconnect") +
        "</button>" +
        "</div>"
      : '<p class="muted small" style="margin:0 0 12px">' +
        TH("capitalflow.connectHint") +
        '</p><button class="btn" data-act="sb-login">' +
        TH("ai.connect") +
        "</button>") +
    "</div>"
  );
}

/*
 * Financial unification of a client's contracts (distinct from the visual
 * grouping in loans.js, which never touches money): the same official
 * CapitalFlow RPCs, so the consolidated balance/installments live in the
 * Supabase and every original contract keeps its history — the RPCs mark
 * the summed contracts RENEGOCIADO with an audit note and record a
 * UNIFICATION transaction; nothing is deleted. Two modes, exactly like
 * CapitalFlow: keep the normal interest (unify_contracts_keep_interest,
 * idempotent by p_request_id; monthly contracts only) or freeze the
 * consolidated balance (normal_unify_contracts). Values come from the
 * parity engine summary of each contract, never from a local guess.
 */
let CF_UNIFY = null;
const SB_UNIFY_ATTEMPT_LS = "sc_cf_unify_attempt";

function sbUnifyCandidates(clientId) {
  const meta = cfLoadMeta();
  if (!meta || !clientId) return [];
  const out = [];
  meta.contracts.forEach(contract => {
    if (String(contract.clientId || "") !== String(clientId)) return;
    if (contract.isArchived) return;
    if (
      ["RENEGOCIADO", "PAID", "PAGO", "QUITADO", "QUITADA", "FINALIZADO", "CANCELADO", "ENCERRADO"].includes(
        String(contract.status || "").toUpperCase()
      )
    )
      return;
    const agreement = sbLoadAgreement(contract.id);
    if (cfAgreementActive(agreement)) return; // the RPCs refuse active agreements
    const summary = cfContractSummary(contract, meta.installmentsByLoan.get(contract.id) || [], agreement);
    if (!summary.open || summary.total <= CF_ZERO) return;
    out.push({ contract, summary });
  });
  return out.sort((a, b) => b.summary.total - a.summary.total);
}

/* the grouped client card offers unification only when at least two contracts
   can really be unified (same client, open, no active agreement) and connected */
function sbUnifyButtonHtml(clientId) {
  if (!clientId || !sbIsConnected()) return "";
  if (sbUnifyCandidates(clientId).length < 2) return "";
  return (
    '<div class="gap"></div><button class="btn tonal" data-act="cf-unify-open" data-v="' +
    esc(String(clientId)) +
    '">Unificar contratos</button>' +
    '<p class="muted small" style="margin:6px 0 0">Unificação financeira de verdade: saldo e parcelas consolidados no contrato principal, histórico de cada contrato preservado. Não é só o agrupamento visual desta lista.</p>'
  );
}

function sbUnifyTotals(candidates) {
  const sum = key => cfRound2(candidates.reduce((subtotal, c) => subtotal + cfNum(c.summary[key]), 0));
  return { principal: sum("principal"), interest: sum("interest"), lateFee: sum("lateFee"), total: sum("total") };
}

function sbOpenUnifySheet(clientId) {
  const candidates = sbUnifyCandidates(clientId);
  if (candidates.length < 2 || !sbIsConnected()) {
    snack(
      "Unificação exige pelo menos dois contratos abertos do mesmo cliente, sem acordo ativo, com a conta conectada."
    );
    return;
  }
  const monthly = candidates.every(c => String(c.contract.billingCycle || "MONTHLY").toUpperCase() === "MONTHLY");
  CF_UNIFY = {
    clientId: String(clientId),
    candidates,
    mainId: candidates[0].contract.id,
    mode: monthly ? "keep" : "frozen",
    monthly,
    firstDue: addDays(cfTodayManaus(), 30),
    requestId: sbUuid(),
    sending: false,
    person: (loan("cf-loan-" + candidates[0].contract.id) || {}).person || "Cliente",
  };
  sbRenderUnifySheet();
}

function sbRenderUnifySheet() {
  const u = CF_UNIFY;
  if (!u) return;
  const totals = sbUnifyTotals(u.candidates);
  const rows = u.candidates
    .map(
      c =>
        '<button class="chip cf-recv-installment" data-act="cf-unify-main" data-v="' +
        esc(c.contract.id) +
        '" aria-pressed="' +
        (c.contract.id === u.mainId) +
        '"><span class="chn">' +
        (c.contract.id === u.mainId ? "Principal · " : "") +
        "Contrato " +
        esc(String(c.contract.id).slice(0, 8)) +
        " · " +
        esc(money(c.summary.total, "BRL")) +
        "</span></button>"
    )
    .join("");
  showSheet(
    "#sheet",
    "sheet",
    "sheet-bg",
    "close",
    "Unificar contratos · " + u.person,
    '<p class="muted small" style="margin:0 0 8px">Os contratos abaixo viram um só: o saldo é consolidado no contrato principal e os demais são marcados como renegociados, com o histórico de cada um preservado e registro de auditoria. Toque num contrato para ele ser o principal.</p>' +
      '<div class="chips cf-recv-chips" role="group" aria-label="Contrato principal">' +
      rows +
      "</div>" +
      '<div class="lbl cf-recv-label">Como unificar</div>' +
      '<div class="chips cf-recv-chips" role="group" aria-label="Modo de unificação">' +
      (u.monthly
        ? '<button class="chip" data-act="cf-unify-mode" data-v="keep" aria-pressed="' +
          (u.mode === "keep") +
          '"><span class="chn">Somar e manter os juros</span></button>'
        : "") +
      '<button class="chip" data-act="cf-unify-mode" data-v="frozen" aria-pressed="' +
      (u.mode === "frozen") +
      '"><span class="chn">Congelar o saldo consolidado</span></button></div>' +
      '<p class="muted small" style="margin:8px 0 0">' +
      (u.mode === "keep"
        ? "O principal é somado e os juros/mora em aberto ficam na primeira parcela; nos ciclos seguintes a cobrança normal do contrato principal continua."
        : "O total consolidado fica congelado, sem reaplicação de juros ou mora.") +
      "</p>" +
      (u.mode === "keep"
        ? '<div class="field" style="margin-top:10px"><label for="unify-due">Primeiro vencimento</label><input id="unify-due" type="date" value="' +
          esc(u.firstDue) +
          '"></div>'
        : "") +
      '<p class="muted small" id="unify-preview" style="margin:10px 0 0">Principal ' +
      esc(money(totals.principal, "BRL")) +
      " · Juros " +
      esc(money(totals.interest, "BRL")) +
      " · Encargos " +
      esc(money(totals.lateFee, "BRL")) +
      " · Total " +
      esc(money(totals.total, "BRL")) +
      "</p>" +
      '<p class="muted small" id="unify-error" style="margin:8px 0 0"></p>' +
      '<div class="gap"></div><button class="btn" id="unify-go" data-act="cf-unify-submit">Confirmar unificação</button>'
  );
}

function sbPickUnifyMain(id) {
  if (!CF_UNIFY || CF_UNIFY.sending) return;
  const dueEl = $("#unify-due");
  if (dueEl && dueEl.value) CF_UNIFY.firstDue = dueEl.value; // o digitado não some ao redesenhar
  CF_UNIFY.mainId = id;
  sbRenderUnifySheet();
}
function sbPickUnifyMode(mode) {
  if (!CF_UNIFY || CF_UNIFY.sending) return;
  const dueEl = $("#unify-due");
  if (dueEl && dueEl.value) CF_UNIFY.firstDue = dueEl.value;
  CF_UNIFY.mode = mode === "keep" && CF_UNIFY.monthly ? "keep" : "frozen";
  sbRenderUnifySheet();
}

async function sbSubmitUnify() {
  const u = CF_UNIFY;
  if (!u || u.sending || sbBusy) return;
  const dueEl = $("#unify-due");
  if (u.mode === "keep" && dueEl) u.firstDue = dueEl.value || u.firstDue;
  if (u.mode === "keep" && (!u.firstDue || u.firstDue < cfTodayManaus())) {
    fieldError($("#unify-due"), "O primeiro vencimento não pode estar no passado.");
    return;
  }
  const main = u.candidates.find(c => c.contract.id === u.mainId);
  if (!main) return;
  const meta = cfLoadMeta();
  const mainInst = ((meta && meta.installmentsByLoan.get(u.mainId)) || []).find(
    inst => !cfIsPaidInstallment(inst, main.contract.status)
  );
  if (!mainInst) {
    const err = $("#unify-error");
    if (err) err.textContent = "O contrato principal não tem parcela aberta para consolidar. Sincronize e confira.";
    else snack("O contrato principal não tem parcela aberta para consolidar. Sincronize e confira.");
    return;
  }
  const totals = sbUnifyTotals(u.candidates);
  const loanIds = u.candidates.map(c => c.contract.id);
  const sig = [
    u.mode,
    u.mainId,
    loanIds.slice().sort().join(","),
    totals.principal,
    totals.interest,
    totals.lateFee,
    u.firstDue,
  ].join(":");
  /* a mesma tentativa (fechou/reabriu, erro ambíguo) reusa a chave: a RPC com
     juros é idempotente por p_request_id; a congelada recusa repetir porque os
     contratos já saem renegociados — nunca unifica duas vezes */
  try {
    const stored = JSON.parse(localStorage.getItem(SB_UNIFY_ATTEMPT_LS) || "null");
    if (stored && stored.sig === sig && stored.requestId) u.requestId = stored.requestId;
    localStorage.setItem(SB_UNIFY_ATTEMPT_LS, JSON.stringify({ sig, requestId: u.requestId, at: Date.now() }));
  } catch (e) {}
  u.sending = true;
  sbBusy = true;
  const btn = $("#unify-go");
  if (btn) {
    btn.disabled = true;
    btn.textContent = "Unificando…";
  }
  try {
    const sess = await sbEnsureSession();
    const profileId =
      main.contract.profileId ||
      main.contract.ownerId ||
      (await sbRpc("current_profile_id_safe", {}, sess.access_token));
    if (u.mode === "keep") {
      await sbRpc(
        "unify_contracts_keep_interest",
        {
          p_main_loan_id: u.mainId,
          p_loan_ids: loanIds,
          p_main_installment_id: mainInst.id,
          p_principal: totals.principal,
          p_charges: cfRound2(totals.interest + totals.lateFee),
          p_first_due_date: u.firstDue,
          p_profile_id: profileId,
          p_request_id: u.requestId,
        },
        sess.access_token
      );
    } else {
      await sbRpc(
        "normal_unify_contracts",
        {
          p_main_loan_id: u.mainId,
          p_loan_ids: loanIds,
          p_main_installment_id: mainInst.id,
          p_principal: totals.principal,
          p_interest: totals.interest,
          p_late_fee: totals.lateFee,
          p_profile_id: profileId,
        },
        sess.access_token
      );
    }
    try {
      localStorage.removeItem(SB_UNIFY_ATTEMPT_LS);
    } catch (e) {}
    if (CF_UNIFY === u) {
      CF_UNIFY = null;
      closeSheet();
    }
    sbBusy = false;
    const pulled = await sbPullWallet({ silent: true, afterWrite: true });
    snack(
      pulled && pulled.ok
        ? "Contratos unificados: saldo consolidado no contrato principal, histórico preservado."
        : "Contratos unificados, mas a sincronização falhou: sincronize para conferir antes de qualquer nova unificação."
    );
  } catch (e) {
    sbBusy = false;
    u.sending = false;
    const err = $("#unify-error");
    if (err) err.textContent = "A unificação foi cancelada sem alterar os contratos: " + sbErrorMessage(e);
    if (btn) {
      btn.disabled = false;
      btn.textContent = "Confirmar unificação";
    }
  }
}
