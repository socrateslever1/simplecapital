// Settings → AI connections ("Conexões com IA"): the CapitalFlow integration_tokens /
// integration_pending_actions / integration_audit tables and the create_integration_token /
// revoke_integration_token / integration_decide RPCs, with Supabase mocked at the network edge.
// Covers: no session (local mode untouched), listing with scopes/prefix/expiry, approving a pending
// action, creating with CapitalFlow's default scopes and copying the one-time prompt (the secret is
// never persisted), revoking with confirmation, a load error with retry that leaves Settings whole,
// a forced reload queued behind a load already running (the list still ends up fresh after a write),
// and a rejection the server refuses (ok:false is an error, never a false success).
const { chromium, appUrl, launchOptions, outDir } = require("./harness");
const OUT = outDir("54-ai-connections");
let fails = 0;
const ok = (c, m) => {
  console.log((c ? "PASS " : "FAIL ") + m);
  if (!c) fails++;
};
const settle = page => page.waitForTimeout(250);

const SECRET = "cfk_" + "a1b2c3d4".repeat(8); // cfk_ + 64 hex, the shape CapitalFlow mints
const state = {
  failTokens: false,
  tokenGets: 0, // integration_tokens reads, to prove the queued reload really re-reads
  tokenGate: null, // when set, the next tokens read answers with its pre-write snapshot, held until released
  decideError: "", // when set, integration_decide answers ok:false with this message
  rpc: [], // {name, body} of every RPC the page called
  tokens: [
    {
      id: "tok-1",
      name: "Claude no celular",
      token_prefix: "cfk_ab12",
      scopes: ["read", "write", "money_direct", "report_admin"],
      created_at: "2026-06-01T10:00:00Z",
      expires_at: "2027-06-01T10:00:00Z",
      last_used_at: "2026-06-16T12:00:00Z",
      revoked_at: null,
    },
    {
      id: "tok-old",
      name: "Antiga",
      token_prefix: "cfk_zz99",
      scopes: ["read"],
      created_at: "2025-06-01T10:00:00Z",
      expires_at: "2026-06-01T10:00:00Z",
      last_used_at: null,
      revoked_at: null,
    },
  ],
  pending: [
    {
      id: "pend-1",
      tool: "pagar_conta",
      summary: "Pagar R$ 100,00 da conta de luz",
      status: "PENDING",
      result_message: null,
      created_at: "2026-06-17T09:00:00Z",
      expires_at: "2026-06-18T09:00:00Z",
      decided_at: null,
    },
  ],
  audit: [{ id: 1, tool: "resumo_carteira", ok: true, message: null, created_at: "2026-06-17T08:00:00Z" }],
};

/* every Supabase call is answered here: the wallet sync gets empty collections, the AI tables and
   RPCs get the fixtures above (stateful, so create/revoke/decide show up in the next list) */
async function mockSupabase(page) {
  await page.route("https://hzchchbxkhryextaymkn.supabase.co/**", async route => {
    const url = new URL(route.request().url());
    const json = (body, status = 200) =>
      route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });
    if (url.pathname.startsWith("/rest/v1/rpc/")) {
      const name = url.pathname.split("/").pop();
      const body = JSON.parse(route.request().postData() || "{}");
      state.rpc.push({ name, body });
      if (name === "create_integration_token") {
        state.tokens.unshift({
          id: "tok-new",
          name: body.p_name,
          token_prefix: "cfk_a1b2",
          scopes: body.p_scopes,
          created_at: "2026-06-17T10:00:00Z",
          expires_at: "2027-06-17T10:00:00Z",
          last_used_at: null,
          revoked_at: null,
        });
        return json({ id: "tok-new", secret: SECRET, prefix: "cfk_a1b2" });
      }
      if (name === "revoke_integration_token") {
        const t = state.tokens.find(x => x.id === body.p_id);
        if (t) t.revoked_at = "2026-06-17T11:00:00Z";
        return json(null);
      }
      if (name === "integration_decide") {
        if (state.decideError) return json({ ok: false, erro: state.decideError });
        state.pending = state.pending.filter(p => p.id !== body.p_pending);
        return json({ ok: true, status: body.p_approve ? "APPROVED" : "REJECTED" });
      }
      return json(null);
    }
    if (url.pathname === "/rest/v1/integration_tokens") {
      state.tokenGets++;
      if (state.failTokens) return json({ message: "boom" }, 500);
      const snapshot = JSON.stringify(state.tokens); // captured now, so a held answer is a stale one
      if (state.tokenGate) {
        const gate = state.tokenGate;
        state.tokenGate = null;
        await gate;
      }
      return route.fulfill({ status: 200, contentType: "application/json", body: snapshot });
    }
    if (url.pathname === "/rest/v1/integration_pending_actions") return json(state.pending);
    if (url.pathname === "/rest/v1/integration_audit") return json(state.audit);
    return json([]); // wallet sync collections and anything else
  });
}

const seedLocal = page =>
  page.evaluate(() =>
    localStorage.setItem(
      "simplecapital:v1",
      JSON.stringify({
        v: 6,
        settings: { cur: "BRL" },
        accounts: [{ id: "w", name: "Carteira", type: "cash", currency: "BRL", opening: 1000 }],
        txns: [],
        loans: [],
        assets: [],
      })
    )
  );
const seedSession = page =>
  page.evaluate(() =>
    localStorage.setItem(
      "sc_supabase_session",
      JSON.stringify({
        access_token: "test-token",
        refresh_token: "test-refresh",
        expires_at: 4102444800,
        user: { id: "user-1", email: "teste@exemplo.com" },
        lastSync: null,
      })
    )
  );
const goSettings = async page => {
  await page.click('[data-act="go"][data-v="settings"]');
  await settle(page);
};

(async () => {
  const browser = await chromium.launch(launchOptions);

  // ---- 1. no CapitalFlow session: the section explains itself, local mode is untouched
  {
    const ctx = await browser.newContext({ viewport: { width: 393, height: 852 }, locale: "pt-BR", uiLang: "pt-BR" });
    const page = await ctx.newPage();
    const errors = [];
    page.on("pageerror", e => errors.push(e.message));
    await mockSupabase(page);
    await page.goto(appUrl);
    await seedLocal(page);
    await page.reload();
    await settle(page);
    await goSettings(page);
    const text = await page.textContent("#app");
    ok(text.includes("Conexões com IA"), "settings shows the AI connections section");
    ok(text.includes("Entre na sua conta para criar conexões com IA"), "without a session it explains itself");
    ok((await page.locator('[data-act="ai-new"]').count()) === 0, "no create button without a session");
    ok((await page.locator('[data-act="theme"]').count()) > 0, "the rest of Settings is intact");
    ok(!errors.length, "no page errors without a session: " + errors.join("; "));
    await ctx.close();
  }

  // ---- 2. with a session: list, pending approval, create + copy prompt, revoke, error + retry
  {
    const ctx = await browser.newContext({ viewport: { width: 393, height: 852 }, locale: "pt-BR", uiLang: "pt-BR" });
    await ctx.addInitScript(() => {
      window.__copied = "";
      Object.defineProperty(navigator, "clipboard", {
        value: {
          writeText: async t => {
            window.__copied = t;
          },
        },
        configurable: true,
      });
    });
    const page = await ctx.newPage();
    const errors = [];
    page.on("pageerror", e => errors.push(e.message));
    await mockSupabase(page);
    await page.goto(appUrl);
    await seedLocal(page);
    await seedSession(page);
    await page.reload();
    await settle(page);
    await goSettings(page);
    await page.evaluate(() => document.querySelectorAll(".ai-more").forEach(d => (d.open = true)));
    await page.waitForFunction(
      () => {
        document.querySelectorAll(".ai-more").forEach(d => (d.open = true));
        const el = document.querySelector(".ai-token");
        return el && el.offsetParent !== null;
      },
      null,
      { timeout: 5000 }
    );
    await settle(page);
    let text = await page.textContent("#app");
    ok((await page.locator(".ai-token").count()) === 2, "both connections are listed");
    ok(text.includes("1 de 10 em uso"), "active count follows CapitalFlow's cap");
    ok(text.includes("cfk_ab12"), "the token prefix is shown");
    ok(text.includes("Dinheiro direto") && text.includes("Reportar erros"), "scope chips are shown");
    ok(text.includes("Expirada"), "the expired connection is marked");
    ok(text.includes("Aguardando a sua aprovação"), "the pending approval is shown first");
    ok(text.includes("Pagar R$ 100,00 da conta de luz"), "the pending summary is shown");
    await page.screenshot({ path: OUT + "/settings-ai.png", fullPage: false });

    // approve the pending action
    await page.click('[data-act="ai-decide"][data-v="pend-1:1"]');
    await settle(page);
    const decide = state.rpc.find(r => r.name === "integration_decide");
    ok(
      decide && decide.body.p_pending === "pend-1" && decide.body.p_approve === true,
      "approve calls integration_decide"
    );
    text = await page.textContent("#app");
    ok(!text.includes("Aguardando a sua aprovação"), "the approved request leaves the section");

    // create: CapitalFlow's defaults, read locked on, money scope pulls write back on
    await page.click('[data-act="ai-new"]');
    await settle(page);
    const boxes = await page.evaluate(() =>
      [...document.querySelectorAll("[data-ai-scope]")].map(b => [b.dataset.aiScope, b.checked, b.disabled])
    );
    ok(
      JSON.stringify(boxes) ===
        JSON.stringify([
          ["read", true, true],
          ["write", true, false],
          ["money_direct", false, false],
          ["money", true, false],
          ["report_admin", true, false],
        ]),
      "create form starts with CapitalFlow's default scopes: " + JSON.stringify(boxes)
    );
    await page.click('[data-ai-scope="write"]');
    await page.click('[data-ai-scope="money"]'); // off
    await page.click('[data-ai-scope="money"]'); // switching money on must switch write back on
    await page.click('[data-ai-scope="report_admin"]');
    const after = await page.evaluate(() =>
      [...document.querySelectorAll("[data-ai-scope]")].filter(b => b.checked).map(b => b.dataset.aiScope)
    );
    ok(JSON.stringify(after) === JSON.stringify(["read", "write", "money"]), "money scope re-enables write: " + after);
    await page.fill("#ai-name", "Claude teste");
    await page.screenshot({ path: OUT + "/create-ai.png" });
    await page.click('[data-act="ai-create-submit"]');
    await page.waitForSelector('[data-act="ai-copy-prompt"]', { timeout: 5000 });
    await settle(page);
    const create = state.rpc.find(r => r.name === "create_integration_token");
    ok(
      create &&
        create.body.p_name === "Claude teste" &&
        JSON.stringify(create.body.p_scopes) === '["read","write","money"]',
      "create calls create_integration_token with name and scopes"
    );
    // the secret is nowhere persisted
    const stored = await page.evaluate(() => Object.values(localStorage).join(" "));
    ok(!stored.includes(SECRET), "the secret is not in localStorage");

    // copy the one-time prompt: CapitalFlow's text, connector address and permissions
    await page.click('[data-act="ai-copy-prompt"]');
    await settle(page);
    const copied = await page.evaluate(() => window.__copied);
    ok(
      copied.includes("https://hzchchbxkhryextaymkn.supabase.co/functions/v1/capitalflow-mcp/" + SECRET),
      "the prompt carries the connector address with the secret"
    );
    ok(copied.includes("Authorization: Bearer " + SECRET), "the prompt carries the Bearer fallback");
    ok(
      copied.includes("resumo_carteira") && copied.includes("PERMISSÕES DESTA CHAVE"),
      "the prompt is CapitalFlow's text"
    );
    ok(
      copied.includes("Consultar conta pessoal") && copied.includes("Pagar e receber (com aprovação no app)"),
      "the prompt names the chosen permissions"
    );
    await page.screenshot({ path: OUT + "/prompt-ai.png" });
    await page.click('#sheet [data-act="close"]');
    await settle(page);
    text = await page.textContent("body");
    ok(!text.includes(SECRET), "closing the sheet drops the secret from the page");
    ok((await page.locator(".ai-token").count()) === 3, "the new connection joins the list");

    // revoke with confirmation
    await page.click('[data-act="ai-revoke-ask"][data-v="tok-new"]');
    await settle(page);
    ok((await page.locator('[data-act="ai-revoke"][data-v="tok-new"]').count()) === 1, "revoke asks first");
    await page.click('[data-act="ai-revoke"][data-v="tok-new"]');
    await settle(page);
    const revoke = state.rpc.find(r => r.name === "revoke_integration_token");
    ok(revoke && revoke.body.p_id === "tok-new", "revoke calls revoke_integration_token");
    ok((await page.locator(".ai-token").count()) === 2, "the revoked connection leaves the list");

    // a failed refresh keeps the list, shows the error and offers retry; retry recovers
    state.failTokens = true;
    await page.click('[data-act="ai-retry"]');
    await settle(page);
    text = await page.textContent("#app");
    ok(text.includes("Não foi possível carregar as conexões com IA"), "a load failure is reported in the section");
    ok((await page.locator(".ai-token").count()) === 2, "the last list stays on screen after a failed refresh");
    ok((await page.locator('[data-act="theme"]').count()) > 0, "Settings stays whole after the failure");
    state.failTokens = false;
    await page.click('[data-act="ai-retry"]');
    await settle(page);
    text = await page.textContent("#app");
    ok(!text.includes("Não foi possível carregar as conexões com IA"), "retry recovers the section");
    ok(!errors.length, "no page errors with a session: " + errors.join("; "));
    await ctx.close();
  }

  // ---- 3. the very first load fails: error card with retry, then the list
  {
    state.failTokens = true;
    const ctx = await browser.newContext({ viewport: { width: 393, height: 852 }, locale: "en-US", uiLang: "en" });
    const page = await ctx.newPage();
    await mockSupabase(page);
    await page.goto(appUrl);
    await seedLocal(page);
    await seedSession(page);
    await page.reload();
    await settle(page);
    await goSettings(page);
    await settle(page);
    let text = await page.textContent("#app");
    ok(text.includes("AI connections"), "the section is translated (en)");
    ok(text.includes("Could not load the AI connections"), "a first-load failure shows the error state");
    state.failTokens = false;
    await page.click('[data-act="ai-retry"]');
    await page.evaluate(() => document.querySelectorAll(".ai-more").forEach(d => (d.open = true)));
    await page.waitForFunction(
      () => {
        document.querySelectorAll(".ai-more").forEach(d => (d.open = true));
        const el = document.querySelector(".ai-token");
        return el && el.offsetParent !== null;
      },
      null,
      { timeout: 5000 }
    );
    text = await page.textContent("#app");
    ok(text.includes("Active connections"), "retry loads the connections");
    await ctx.close();
  }

  // ---- 4. a write during a load already running: the forced reload is queued, not dropped, and a
  // rejection the server refuses shows its error instead of a false success
  {
    state.tokens = [
      {
        id: "tok-race",
        name: "Corrida",
        token_prefix: "cfk_race",
        scopes: ["read"],
        created_at: "2026-06-01T10:00:00Z",
        expires_at: "2027-06-01T10:00:00Z",
        last_used_at: null,
        revoked_at: null,
      },
    ];
    state.pending = [
      {
        id: "pend-2",
        tool: "pagar_conta",
        summary: "Pagar R$ 50,00 do cartão",
        status: "PENDING",
        result_message: null,
        created_at: "2026-06-17T09:00:00Z",
        expires_at: "2026-06-18T09:00:00Z",
        decided_at: null,
      },
    ];
    state.rpc = [];
    state.tokenGets = 0;
    const ctx = await browser.newContext({ viewport: { width: 393, height: 852 }, locale: "pt-BR", uiLang: "pt-BR" });
    const page = await ctx.newPage();
    const errors = [];
    page.on("pageerror", e => errors.push(e.message));
    await mockSupabase(page);
    await page.goto(appUrl);
    await seedLocal(page);
    await seedSession(page);
    await page.reload();
    await settle(page);
    await goSettings(page);
    await page.waitForFunction(
      () => {
        document.querySelectorAll(".ai-more").forEach(d => (d.open = true));
        const el = document.querySelector(".ai-token");
        return el && el.offsetParent !== null;
      },
      null,
      { timeout: 5000 }
    );
    await settle(page);

    // hold the next tokens read (a refresh) with its pre-write snapshot, then revoke during it: the
    // reload after the write must queue behind the held load and still read the fresh list
    let release;
    state.tokenGate = new Promise(r => (release = r));
    const getsBefore = state.tokenGets;
    await page.click('[data-act="ai-retry"]');
    for (let i = 0; i < 50 && state.tokenGets === getsBefore; i++) await page.waitForTimeout(100);
    ok(state.tokenGets === getsBefore + 1, "the refresh is in flight, holding a stale snapshot");
    await page.click('[data-act="ai-revoke-ask"][data-v="tok-race"]');
    await settle(page);
    await page.click('[data-act="ai-revoke"][data-v="tok-race"]');
    await settle(page);
    ok(
      state.rpc.some(r => r.name === "revoke_integration_token" && r.body.p_id === "tok-race"),
      "the revoke went through during the held load"
    );
    release();
    await page.waitForFunction(() => document.querySelectorAll(".ai-token").length === 0, null, { timeout: 5000 });
    ok(true, "the queued reload lands: the revoked connection does not reappear");
    ok(state.tokenGets >= getsBefore + 2, "the list was re-read after the write (" + state.tokenGets + " reads)");

    // rejecting when the server answers ok:false: its message, no false "recusado", item stays
    state.decideError = "Pedido já decidido.";
    await page.click('[data-act="ai-decide"][data-v="pend-2:0"]');
    await settle(page);
    let snackText = await page.textContent("#snack");
    ok(snackText.includes("Pedido já decidido."), "a refused rejection shows the server error: " + snackText.trim());
    ok(!snackText.includes("Pedido recusado."), "no false success on a refused rejection");
    let text = await page.textContent("#app");
    ok(text.includes("Pagar R$ 50,00 do cartão"), "the undecided request stays listed");
    state.decideError = "";
    await page.click('[data-act="ai-decide"][data-v="pend-2:0"]');
    await settle(page);
    snackText = await page.textContent("#snack");
    ok(snackText.includes("Pedido recusado."), "a real rejection still reports success");
    text = await page.textContent("#app");
    ok(!text.includes("Pagar R$ 50,00 do cartão"), "the rejected request leaves the section");
    ok(!errors.length, "no page errors in the race/rejection scenario: " + errors.join("; "));
    await ctx.close();
  }

  await browser.close();
  process.exit(fails ? 1 : 0);
})();
