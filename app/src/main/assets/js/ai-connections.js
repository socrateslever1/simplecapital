/*
 * ai-connections.js — Settings → AI connections ("Conexões com IA"), the same connections the CapitalFlow
 * app manages (features/wallet/pages/WalletIntegrationsPage.tsx + services/chatIntegration.service.ts):
 * the same Supabase tables (integration_tokens, integration_pending_actions, integration_audit) and RPCs
 * (create_integration_token, revoke_integration_token, integration_decide), reached with the CapitalFlow
 * session supabase.js already keeps. Nothing here is stored on the device: the list lives in memory for
 * the session, and a new connection's secret exists only inside the sheet that shows it once.
 */
"use strict";

/* CapitalFlow's scopes, in the order its create form lists them. The defaults are CapitalFlow's too
   (auditoria de identidade 28/12/2026): read + write + money + report_admin — money is approval-gated;
   money_direct (no approval) is a manual opt-in, never pre-checked in the simple app. */
const AI_SCOPES = ["read", "write", "money_direct", "money", "report_admin"];
const AI_DEFAULT_SCOPES = ["read", "write", "money", "report_admin"];
const AI_SCOPE_KEYS = {
  read: ["ai.scopeRead", "ai.scopeReadHelp"],
  write: ["ai.scopeWrite", "ai.scopeWriteHelp"],
  money_direct: ["ai.scopeMoneyDirect", "ai.scopeMoneyDirectHelp"],
  money: ["ai.scopeMoney", "ai.scopeMoneyHelp"],
  report_admin: ["ai.scopeReportAdmin", "ai.scopeReportAdminHelp"],
};
/* the permission names inside the connection prompt: CapitalFlow's SCOPE_LABEL, word for word, because
   the prompt itself is CapitalFlow's Portuguese text (aiPrompt below) in every language */
const AI_SCOPE_PROMPT_LABEL = {
  read: "Consultar conta pessoal",
  write: "Criar e lançar (Carteira, Clientes e Contratos)",
  money: "Pagar e receber (com aprovação no app)",
  money_direct: "Pagar, transferir e receber direto pelo chat",
  report_admin: "Reportar erros e inconsistências ao Admin",
};
const AI_MAX_ACTIVE = 10; // CapitalFlow's cap on connections in use

/* the section's in-memory state, keyed to the signed-in user so a different account never sees the
   previous one's connections; status: idle (never loaded) | loading | ready | error */
let AI_CONN = {
  userId: "",
  status: "idle",
  tokens: [],
  pending: [],
  audit: [],
  error: "",
  busy: false,
  confirmRevoke: "",
  confirmRotate: "",
  loadedAt: 0,
  queued: false,
};
/* a forced reload asked for while a load is already running (the reload after a write) is queued, not
   dropped: the running load may hold a pre-write snapshot, so the list is read again when it lands.
   Whoever forced it waits on these until that fresh read is done. */
let AI_LOAD_WAITERS = [];
/* signing out (or switching account) abandons a queued reload: release whoever was waiting on it */
function aiDropQueued() {
  AI_CONN.queued = false;
  const waiters = AI_LOAD_WAITERS;
  AI_LOAD_WAITERS = [];
  waiters.forEach(resolve => resolve());
}
/* the create form's chosen scopes while its sheet is open (the name is read from the input) */
let AI_FORM_SCOPES = AI_DEFAULT_SCOPES.slice();

/* the connector address carries no key: the key travels only in the authentication (Bearer) field of
   the AI's connector setup, never in the prompt pasted into a chat and never in a URL */
const aiConnectorBase = () => SB_URL + "/functions/v1/capitalflow-mcp";
const aiOpenApiUrl = () => aiConnectorBase() + "/openapi.json";

/* the connection instructions pasted into an AI chat (CapitalFlow's prompt, key-free since 30/12/2026):
   the connector address and the rules, with the key named only as the Bearer value to paste into the
   authentication field. Built on the spot and never stored. */
function aiPrompt(scopes) {
  const base = aiConnectorBase();
  const permissions = scopes.map(s => AI_SCOPE_PROMPT_LABEL[s]).filter(Boolean);
  return [
    "Você vai operar a MINHA conta pessoal no CapitalFlow (Carteira, clientes, contratos e faturas), em meu nome, usando as ferramentas do CapitalFlow.",
    "",
    "COMO CONECTAR",
    "- Endereço do conector (sem chave no endereço): " + base,
    "- Autenticação: Bearer. A minha chave pessoal vai colada só no campo de autenticação do conector, nunca nesta conversa.",
    "- Se você aceita conectores (MCP): adicione esse endereço como conector e informe a chave no campo de autenticação/Bearer.",
    "- Se você só faz requisições web: envie POST para " +
      base +
      '/tools/NOME_DA_FERRAMENTA com corpo JSON e o cabeçalho "Authorization: Bearer SUA_CHAVE", com a chave que eu informei no campo de autenticação. A lista de ferramentas e dos campos está em ' +
      base +
      "/openapi.json.",
    "- Se você não consegue conectar nem chamar ferramentas, diga isso agora, em uma frase. Não invente respostas.",
    "",
    "REGRAS",
    "1. Mexa apenas na minha conta. A chave só enxerga ela; nunca tente acessar dados de outra pessoa.",
    "2. Consulte antes de lançar (resumo_carteira e as ferramentas listar_*). Se faltar valor, data, conta ou cartão, ou houver dúvida, pergunte antes.",
    '3. Nunca diga que fez algo sem ver "ok: true" na resposta. Mostre o resultado real: valor, conta, data e identificador.',
    "4. Dinheiro (pagar, transferir, receber) só quando eu pedir claramente. Se a resposta disser que aguarda aprovação, avise que preciso aprovar no app, em Conectar assistentes de IA.",
    "5. Se errar um lançamento, use desfazer_lancamento e me conte o que desfez.",
    "6. Não repita nem peça a chave nesta conversa; ela fica só no campo de autenticação.",
    "7. Se encontrar erro ou inconsistência no sistema, use registrar_ocorrencia_admin.",
    "",
    "PERMISSÕES DESTA CHAVE: " + (permissions.length ? permissions.join("; ") : "somente consulta") + ".",
    "",
    "COMECE chamando resumo_carteira e me diga, em uma frase, o que você vê. Depois aguarde o meu pedido.",
  ].join("\n");
}

const aiShortDate = value =>
  value
    ? new Date(value).toLocaleString(LOC.fmt, {
        day: "2-digit",
        month: "2-digit",
        hour: "2-digit",
        minute: "2-digit",
      })
    : T("ai.never");
const aiDay = value => (value ? new Date(value).toLocaleDateString(LOC.fmt) : T("ai.never"));
const aiExpired = token => !!token.expires_at && new Date(token.expires_at).getTime() <= Date.now();
const aiActiveTokens = () => AI_CONN.tokens.filter(t => !t.revoked_at && !aiExpired(t));
const aiWaiting = () =>
  AI_CONN.pending.filter(p => p.status === "PENDING" && new Date(p.expires_at).getTime() > Date.now());

/* load tokens + pending approvals + recent activity, as CapitalFlow's page does; a failure lands in the
   section's own error state (or, on a background refresh, beside the list already shown) and never
   breaks the rest of Settings */
async function aiLoad(force) {
  const sess = sbLoadSession();
  if (!sess || !sess.access_token) return;
  const userId = (sess.user && sess.user.id) || "";
  if (AI_CONN.userId !== userId) {
    aiDropQueued();
    AI_CONN = {
      userId,
      status: "idle",
      tokens: [],
      pending: [],
      audit: [],
      error: "",
      busy: false,
      confirmRevoke: "",
      confirmRotate: "",
      loadedAt: 0,
      queued: false,
    };
  }
  if (AI_CONN.status === "loading") {
    if (!force) return;
    AI_CONN.queued = true;
    return new Promise(resolve => AI_LOAD_WAITERS.push(resolve));
  }
  if (AI_CONN.busy && !force) return;
  /* coming back to Settings a little later refreshes approvals that arrived meanwhile, without a
     polling timer rebuilding the screen under the user's finger */
  if (!force && AI_CONN.status === "ready" && Date.now() - AI_CONN.loadedAt < 15000) return;
  if (!force && (AI_CONN.status === "error" || AI_CONN.error)) return; // retry is the way back
  AI_CONN.status = "loading";
  try {
    const live = await sbEnsureSession();
    const token = live.access_token;
    const [tokens, pending, audit] = await Promise.all([
      sbRest(
        "integration_tokens",
        "select=id,name,token_prefix,scopes,created_at,expires_at,last_used_at,revoked_at&order=created_at.desc",
        token
      ),
      sbRest(
        "integration_pending_actions",
        "select=id,tool,summary,status,result_message,created_at,expires_at,decided_at&order=created_at.desc&limit=20",
        token
      ),
      sbRest(
        "integration_audit",
        "select=id,token_id,tool,ok,message,created_at&order=created_at.desc&limit=50",
        token
      ),
    ]);
    if ((sbLoadSession()?.user?.id || "") !== userId) throw new Error("stale"); // signed out or switched mid-load
    AI_CONN.tokens = Array.isArray(tokens) ? tokens : [];
    AI_CONN.pending = Array.isArray(pending) ? pending : [];
    AI_CONN.audit = Array.isArray(audit) ? audit : [];
    AI_CONN.error = "";
    AI_CONN.status = "ready";
    AI_CONN.loadedAt = Date.now();
  } catch (e) {
    if ((sbLoadSession()?.user?.id || "") !== userId) AI_CONN.status = AI_CONN.loadedAt ? "ready" : "idle";
    else {
      AI_CONN.error = sbErrorMessage(e, T("ai.loadError"));
      /* a failed refresh keeps the last list on screen, with the error and retry beside it */
      AI_CONN.status = AI_CONN.loadedAt ? "ready" : "error";
    }
  }
  if (V.screen === "settings") render();
  if (AI_CONN.queued) {
    AI_CONN.queued = false;
    const waiters = AI_LOAD_WAITERS;
    AI_LOAD_WAITERS = [];
    await aiLoad(true);
    waiters.forEach(resolve => resolve());
  }
}

/* one write at a time (create, revoke, approve, reject), then the list is read back from the server */
async function aiRun(action, success) {
  if (AI_CONN.busy) return false;
  AI_CONN.busy = true;
  if (V.screen === "settings") render();
  try {
    await action();
    AI_CONN.busy = false;
    if (success) snack(success);
    await aiLoad(true);
    return true;
  } catch (e) {
    AI_CONN.busy = false;
    snack(sbErrorMessage(e, T("ai.decideError")));
    if (V.screen === "settings") render();
    return false;
  }
}

function aiScopeChips(scopes) {
  return (
    '<div class="chips ai-chips">' +
    (scopes || [])
      .map(s => {
        const keys = AI_SCOPE_KEYS[s];
        const label = keys ? T(keys[0]) : s;
        return (
          '<span class="ai-chip' +
          (s === "money_direct" ? " warn" : "") +
          '" title="' +
          esc(AI_SCOPE_PROMPT_LABEL[s] || label) +
          '">' +
          esc(label) +
          "</span>"
        );
      })
      .join("") +
    "</div>"
  );
}

function aiTokenHtml(token) {
  const expired = aiExpired(token);
  const busy = AI_CONN.busy;
  let h =
    '<div class="ai-token"><div class="ai-token-head"><span class="mid"><b>' +
    esc(token.name || "") +
    '</b> <span class="ai-status' +
    (expired ? "" : " on") +
    '">' +
    TH(expired ? "ai.expired" : "ai.active") +
    '</span><div class="s">' +
    TH("ai.lastUsed", { when: aiShortDate(token.last_used_at) }) +
    /* the audit rows carry the key they came from: its last call and how it ended, when there is one */
    (() => {
      const last = AI_CONN.audit.find(a => a.token_id === token.id);
      return last ? " · " + esc(T(last.ok ? "ai.auditOk" : "ai.auditRefused", { tool: last.tool || "" })) : "";
    })() +
    "</div>" +
    '<div class="s">' +
    TH(expired ? "ai.expiredOn" : "ai.validUntil", { date: aiDay(token.expires_at) }) +
    "</div>" +
    (token.token_prefix ? '<div class="s ai-prefix">' + esc(token.token_prefix) + "</div>" : "") +
    "</span>" +
    (expired
      ? ""
      : '<span class="ai-token-btns"><button class="btn text" data-act="ai-rotate-ask" data-v="' +
        esc(token.id) +
        '" aria-label="' +
        esc(T("ai.rotate") + ": " + (token.name || "")) +
        '"' +
        /* replacing creates before it revokes, so at the cap there is no room for the new key */
        (busy || aiActiveTokens().length >= AI_MAX_ACTIVE ? " disabled" : "") +
        ">" +
        TH("ai.rotate") +
        '</button><button class="btn text dng ai-revoke" data-act="ai-revoke-ask" data-v="' +
        esc(token.id) +
        '" aria-label="' +
        esc(T("ai.revoke") + ": " + (token.name || "")) +
        '"' +
        (busy ? " disabled" : "") +
        ">" +
        ic("delete") +
        TH("ai.revoke") +
        "</button></span>") +
    "</div>" +
    aiScopeChips(token.scopes);
  if (AI_CONN.confirmRotate === token.id && !expired)
    h +=
      '<div class="ai-confirm"><p class="small" style="margin:0 0 8px">' +
      TH("ai.rotateQ") +
      '</p><div class="row"><button class="btn tonal" data-act="ai-rotate-cancel">' +
      TH("common.cancel") +
      '</button><button class="btn" data-act="ai-rotate" data-v="' +
      esc(token.id) +
      '"' +
      (busy ? " disabled" : "") +
      ">" +
      TH("ai.rotate") +
      "</button></div></div>";
  if (AI_CONN.confirmRevoke === token.id && !expired)
    h +=
      '<div class="ai-confirm"><p class="small" style="margin:0 0 8px">' +
      TH("ai.revokeQ") +
      '</p><div class="row"><button class="btn tonal" data-act="ai-revoke-cancel">' +
      TH("common.cancel") +
      '</button><button class="btn danger" data-act="ai-revoke" data-v="' +
      esc(token.id) +
      '"' +
      (busy ? " disabled" : "") +
      ">" +
      TH("ai.revoke") +
      "</button></div></div>";
  return h + "</div>";
}

function aiPendingHtml() {
  const waiting = aiWaiting();
  if (!waiting.length) return "";
  return (
    '<div class="card ai-pending"><h3>' +
    TH("ai.pendingTitle") +
    "</h3>" +
    waiting
      .map(
        item =>
          '<div class="ai-pending-item"><p class="muted small" style="margin:0">' +
          TH("ai.pendingMeta", { tool: item.tool || "", when: aiShortDate(item.expires_at) }) +
          '</p><p class="small" style="margin:4px 0 10px">' +
          esc(item.summary || "") +
          '</p><div class="row"><button class="btn" data-act="ai-decide" data-v="' +
          esc(item.id) +
          ':1"' +
          (AI_CONN.busy ? " disabled" : "") +
          ">" +
          TH("ai.approve") +
          '</button><button class="btn tonal" data-act="ai-decide" data-v="' +
          esc(item.id) +
          ':0"' +
          (AI_CONN.busy ? " disabled" : "") +
          ">" +
          TH("ai.reject") +
          "</button></div></div>"
      )
      .join("") +
    "</div>"
  );
}

function aiResetState() {
  AI_CONN.status = "idle";
  AI_CONN.userId = "";
  AI_CONN.tokens = [];
  AI_CONN.pending = [];
  AI_CONN.audit = [];
  AI_CONN.error = "";
  AI_CONN.confirmRevoke = "";
  AI_CONN.confirmRotate = "";
  AI_CONN.loadedAt = 0;
  aiDropQueued();
}

/* Settings → AI connections: without a CapitalFlow session it only explains itself (local mode keeps
   working); with one it mirrors CapitalFlow's page — approvals first, then the connections. */
function aiSettingsHtml() {
  const sess = sbLoadSession();
  if (!sess || !sess.access_token) {
    aiResetState();
    return '<div class="card"><p class="muted small" style="margin:0">' + TH("ai.needConnect") + "</p></div>";
  }
  if (AI_CONN.userId !== ((sess.user && sess.user.id) || "") || AI_CONN.status === "idle") {
    setTimeout(() => aiLoad(false), 0);
    return '<div class="card"><p class="muted small" style="margin:0">' + TH("ai.loading") + "</p></div>";
  }
  if (AI_CONN.status === "loading" && !AI_CONN.loadedAt)
    return '<div class="card"><p class="muted small" style="margin:0">' + TH("ai.loading") + "</p></div>";
  if (AI_CONN.status === "error")
    return (
      '<div class="card"><p class="small" style="margin:0 0 4px">' +
      TH("ai.loadError") +
      "</p>" +
      (AI_CONN.error ? '<p class="muted small" style="margin:0 0 12px">' + esc(AI_CONN.error) + "</p>" : "") +
      '<button class="btn tonal" data-act="ai-retry">' +
      TH("ai.retry") +
      "</button></div>"
    );
  /* a later visit refreshes in the background while the last list stays on screen */
  setTimeout(() => aiLoad(false), 0);
  const visible = AI_CONN.tokens.filter(t => !t.revoked_at);
  const active = aiActiveTokens().length;
  /* linha-resumo (28/12/2026): aprovações pendentes sempre visíveis,
     gerenciar conexões recolhido */
  let h = aiPendingHtml();
  h +=
    '<details class="ai-more"' +
    (document.querySelector(".ai-more[open]") ? " open" : "") +
    "><summary>" +
    esc(T("ai.inUse", { count: active })) +
    " · gerenciar conexões</summary>";
  h +=
    '<div class="card"><div class="ai-head"><span class="mid"><h3 style="margin:0">' +
    TH("ai.activeTitle") +
    '</h3><p class="muted small" style="margin:2px 0 0">' +
    TH("ai.inUse", { count: active }) +
    '</p></span><button class="btn" data-act="ai-new"' +
    (AI_CONN.busy || active >= AI_MAX_ACTIVE ? " disabled" : "") +
    ">" +
    ic("add") +
    TH("ai.newConnection") +
    "</button></div>" +
    /* botão apagado diz o porquê: limite de conexões ativas atingido */
    (active >= AI_MAX_ACTIVE ? '<p class="muted small" style="margin:8px 0 0">' + TH("ai.maxActive") + "</p>" : "");
  if (AI_CONN.error)
    h += '<p class="small ai-warn" style="margin:12px 0 0">' + TH("ai.loadError") + " " + esc(AI_CONN.error) + "</p>";
  h += visible.length
    ? visible.map(aiTokenHtml).join("")
    : '<div class="empty"><p class="small" style="margin:0">' +
      TH("ai.none") +
      '</p><p class="muted small" style="margin:4px 0 0">' +
      TH("ai.noneHint") +
      "</p></div>";
  h +=
    '<div class="row ai-actions"><button class="btn text" data-act="ai-retry"' +
    (AI_CONN.busy ? " disabled" : "") +
    ">" +
    TH(AI_CONN.error ? "ai.retry" : "ai.refresh") +
    "</button></div></div>";
  h += '<p class="muted small" style="margin:8px 4px 0">' + TH("ai.accessNote") + "</p>";
  h +=
    '<div class="card ai-help"><details><summary>' +
    TH("ai.helpTitle") +
    '</summary><p class="muted small">' +
    TH("ai.helpBody") +
    '</p><p class="muted small">' +
    TH("ai.helpBody2") +
    '</p><p class="ai-url">' +
    esc(aiOpenApiUrl()) +
    '</p><button class="btn tonal" data-act="ai-copy-schema">' +
    TH("ai.copySchema") +
    "</button></details>" +
    (AI_CONN.audit.length
      ? "<details><summary>" +
        TH("ai.auditTitle") +
        '</summary><ul class="ai-audit">' +
        AI_CONN.audit
          .map(
            auditEntry =>
              "<li><span>" +
              esc(
                auditEntry.ok
                  ? T("ai.auditOk", { tool: auditEntry.tool || "" })
                  : T("ai.auditRefused", { tool: auditEntry.tool || "" })
              ) +
              (auditEntry.message ? '<span class="s">' + esc(auditEntry.message) + "</span>" : "") +
              '</span><span class="muted">' +
              esc(aiShortDate(auditEntry.created_at)) +
              "</span></li>"
          )
          .join("") +
        "</ul></details>"
      : "") +
    "</div></details>";
  return h;
}

/* ---- create: name + scopes (CapitalFlow's form), then the one-time prompt sheet ---- */
function aiOpenCreate() {
  AI_FORM_SCOPES = AI_DEFAULT_SCOPES.slice();
  showSheet(
    "#sheet",
    "sheet",
    "sheet-bg",
    "close",
    T("ai.newConnection"),
    '<label class="field"><span>' +
      TH("common.name") +
      '</span><input id="ai-name" type="text" maxlength="80" autocomplete="off" value="' +
      TH("ai.defaultName") +
      '" placeholder="' +
      TH("ai.namePlaceholder") +
      '"></label>' +
      '<div class="lbl set">' +
      TH("ai.scopesLegend") +
      "</div>" +
      AI_SCOPES.map(scope => {
        const keys = AI_SCOPE_KEYS[scope];
        const on = AI_FORM_SCOPES.includes(scope);
        return (
          '<label class="ai-scope' +
          (on ? " on" : "") +
          '"><input type="checkbox" data-ai-scope="' +
          scope +
          '"' +
          (on ? " checked" : "") +
          (scope === "read" ? " disabled" : "") +
          "><span><b>" +
          TH(keys[0]) +
          '</b><span class="s">' +
          TH(keys[1]) +
          "</span></span></label>" +
          (scope === "money_direct"
            ? '<p class="small ai-warn ai-direct-warn" id="ai-direct-warn" hidden>' + TH("ai.directWarn") + "</p>"
            : "")
        );
      }).join("") +
      '<p class="muted small" style="margin:12px 0">' +
      TH("ai.createNote") +
      '</p><button class="btn" data-act="ai-create-submit">' +
      ic("check") +
      TH("ai.generatePrompt") +
      "</button>"
  );
}
/* CapitalFlow's toggle: read is always on; switching a money scope on also switches write on. The sheet
   is updated in place, so the typed name and the focus stay where they are. */
function aiToggleScope(scope) {
  if (scope === "read") return;
  const on = AI_FORM_SCOPES.includes(scope);
  AI_FORM_SCOPES = on ? AI_FORM_SCOPES.filter(s => s !== scope) : AI_FORM_SCOPES.concat(scope);
  if (!on && (scope === "money" || scope === "money_direct") && !AI_FORM_SCOPES.includes("write"))
    AI_FORM_SCOPES.push("write");
  document.querySelectorAll("[data-ai-scope]").forEach((/** @type {HTMLInputElement} */ box) => {
    const chosen = AI_FORM_SCOPES.includes(box.dataset.aiScope);
    box.checked = chosen;
    if (box.parentElement) box.parentElement.classList.toggle("on", chosen);
  });
  /* money_direct is never pre-checked; checking it by hand shows the risk before anything is created */
  const warn = $("#ai-direct-warn");
  if (warn) warn.hidden = !AI_FORM_SCOPES.includes("money_direct");
}

/* the one create call, shared by a new connection and by replacing a key (same name and scopes) */
async function aiCreateToken(name, scopes) {
  const sess = await sbEnsureSession();
  let created;
  try {
    created = await sbRpc("create_integration_token", { p_name: name, p_scopes: scopes }, sess.access_token);
  } catch (e) {
    /* CapitalFlow's wording when the database has not caught up with the newer scopes yet */
    if (
      /permissoes invalidas|scopes_check/i.test(String((e && e.message) || e)) &&
      (scopes.includes("money_direct") || scopes.includes("report_admin"))
    )
      throw new Error(T("ai.scopesPendingDb"));
    throw e;
  }
  if (!created || !created.secret) throw new Error(T("ai.decideError"));
  return created;
}

async function aiSubmitCreate() {
  const name = (($("#ai-name") && $("#ai-name").value) || "").trim();
  if (!name) {
    fieldError($("#ai-name"), T("ai.nameRequired"));
    return;
  }
  const scopes = AI_SCOPES.filter(s => AI_FORM_SCOPES.includes(s));
  const submit = /** @type {HTMLButtonElement|null} */ (document.querySelector('[data-act="ai-create-submit"]'));
  if (submit) {
    submit.disabled = true;
    submit.textContent = T("ai.creating");
  }
  let created = /** @type {any} */ (null);
  const ok = await aiRun(async () => {
    created = await aiCreateToken(name, scopes);
  }, T("ai.created"));
  if (ok && created) aiDrawCreated(created, scopes, false);
}

/* replacing a key: the new connection (same name and scopes) is created first, then the old one is
   revoked, so the previous key is invalidated and there is never a moment with no key at all. If the
   revoke fails, the new key is still shown once and the sheet says the old one is still active. */
async function aiRotate(id) {
  const token = AI_CONN.tokens.find(t => t.id === id);
  if (!token) return;
  AI_CONN.confirmRotate = "";
  const scopes = AI_SCOPES.filter(sc => (token.scopes || []).includes(sc));
  let created = /** @type {any} */ (null);
  let oldStillActive = false;
  const ok = await aiRun(async () => {
    created = await aiCreateToken(token.name || T("ai.defaultName"), scopes);
    try {
      const sess = await sbEnsureSession();
      await sbRpc("revoke_integration_token", { p_id: id }, sess.access_token);
    } catch (e) {
      oldStillActive = true;
    }
  }, T("ai.created"));
  if (ok && created) aiDrawCreated(created, scopes, oldStillActive);
}

/* the one-time sheet: the instructions (no key in them) and the key in its own field, copied
   separately. The secret lives only in this sheet's DOM, so closing it — by any route — drops it for
   good. Nothing is persisted. The validity date comes from the list just re-read (or the create reply). */
function aiDrawCreated(created, scopes, oldStillActive) {
  const prompt = aiPrompt(scopes);
  const listed = AI_CONN.tokens.find(t => t.id === created.id);
  const expires = created.expires_at || (listed && listed.expires_at) || "";
  showSheet(
    "#sheet",
    "sheet",
    "sheet-bg",
    "close",
    T("ai.promptTitle"),
    '<p class="muted small" style="margin:0 0 12px">' +
      TH("ai.promptIntro") +
      '</p><button class="btn" data-act="ai-copy-prompt">' +
      ic("check") +
      TH("ai.copyPrompt") +
      '</button><label class="field ai-manual" id="ai-manual" hidden><span>' +
      TH("ai.manualCopy") +
      '</span><textarea id="ai-prompt-text" class="ai-prompt" readonly autocomplete="off" spellcheck="false">' +
      esc(prompt) +
      '</textarea></label><div class="gap"></div><label class="field"><span>' +
      TH("ai.keyLabel") +
      '</span><input id="ai-secret" class="ai-secret" type="text" readonly autocomplete="off" spellcheck="false" value="' +
      esc(created.secret) +
      '"></label><button class="btn tonal" data-act="ai-copy-key">' +
      TH("ai.copyKey") +
      '</button><p class="small ai-warn">' +
      TH("ai.chatWarning") +
      "</p>" +
      (oldStillActive ? '<p class="small ai-warn">' + TH("ai.rotateOldActive") + "</p>" : "") +
      '<p class="muted small">' +
      TH("ai.secretWarning") +
      (expires ? " " + TH("ai.validUntil", { date: aiDay(expires) }) + "." : "") +
      '</p><details class="ai-compat"><summary>' +
      TH("ai.compatTitle") +
      '</summary><p class="muted small">' +
      TH("ai.compatBody") +
      '</p></details><div class="gap"></div><button class="btn tonal" data-act="close">' +
      TH("common.close") +
      "</button>"
  );
}

/* copy with the manual fallback: if the clipboard refuses, the text is shown selected to copy by hand */
async function aiCopyCreated(key) {
  const area = $("#ai-prompt-text");
  const secret = $("#ai-secret");
  const text = key === "prompt" ? (area && area.value) || "" : (secret && secret.value) || "";
  if (!text) return;
  if (await copyClipboard(text)) {
    const btn = document.querySelector('[data-act="ai-copy-' + key + '"]');
    if (btn) btn.innerHTML = ic("check") + esc(T(key === "prompt" ? "ai.promptCopied" : "ai.copied"));
    return;
  }
  if (key === "prompt") {
    const manual = $("#ai-manual");
    if (manual) manual.removeAttribute("hidden");
    if (area) {
      area.focus();
      area.select();
    }
  } else if (secret) {
    secret.focus();
    secret.select();
  }
  snack(T("ai.copyFailed"));
}
async function aiCopySchema() {
  if (await copyClipboard(aiOpenApiUrl())) {
    snack(T("ai.copied"));
    return;
  }
  snack(T("ai.copyFailed"));
}

/* ---- revoke and pending approvals ---- */
function aiAskRevoke(id) {
  AI_CONN.confirmRevoke = AI_CONN.confirmRevoke === id ? "" : id;
  AI_CONN.confirmRotate = "";
  render();
}
function aiAskRotate(id) {
  AI_CONN.confirmRotate = AI_CONN.confirmRotate === id ? "" : id;
  AI_CONN.confirmRevoke = "";
  render();
}
async function aiRevoke(id) {
  AI_CONN.confirmRevoke = "";
  await aiRun(async () => {
    const sess = await sbEnsureSession();
    await sbRpc("revoke_integration_token", { p_id: id }, sess.access_token);
  }, T("ai.revoked"));
}
/* data-v is "<pending id>:1" to approve, "<pending id>:0" to reject */
async function aiDecideAct(v) {
  const approve = String(v || "").endsWith(":1");
  const id = String(v || "").slice(0, -2);
  await aiRun(
    async () => {
      const sess = await sbEnsureSession();
      const result = await sbRpc("integration_decide", { p_pending: id, p_approve: approve }, sess.access_token);
      if (result && result.ok === false) throw new Error(result.erro || T("ai.decideError"));
    },
    T(approve ? "ai.approved" : "ai.rejected")
  );
}

/* the create form's scope checkboxes (change, not click: the label wraps the box) */
document.addEventListener("change", ev => {
  const target = /** @type {HTMLElement} */ (ev.target);
  const box = /** @type {HTMLElement|null} */ (target && target.closest ? target.closest("[data-ai-scope]") : null);
  if (box) aiToggleScope(box.dataset.aiScope);
});
