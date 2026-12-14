// Prazo extra (CapitalFlow): selo e status sem atraso enquanto vigente, sem alerta de vencimento,
// volta ao normal ao expirar, valor congelado no selo, fallback pré-migration do sync e escrita só
// pelas RPCs set/cancel_contract_extra_term_v1 (fonte única: Supabase; aqui só cache do sync).
const { chromium, appUrl, launchOptions, outDir } = require("./harness");
outDir("53-prazo-extra");
let fails = 0;
const ok = (c, m) => {
  console.log((c ? "PASS " : "FAIL ") + m);
  if (!c) fails++;
};
(async () => {
  const browser = await chromium.launch(launchOptions);
  const ctx = await browser.newContext({ viewport: { width: 360, height: 800 }, locale: "pt-BR" });
  await ctx.addInitScript(() => {
    window.Android = {
      setReminders(j) {
        window.__rem = JSON.parse(j);
      },
      requestNotifications() {},
      takeActions() {
        return "[]";
      },
      getColors() {
        return null;
      },
      setBars() {},
      saveFile() {},
    };
  });
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", e => errors.push(e.message));
  await page.goto(appUrl);
  const d = await page.evaluate(() => {
    const f = n => {
      const y = new Date();
      y.setDate(y.getDate() + n);
      return (
        y.getFullYear() + "-" + String(y.getMonth() + 1).padStart(2, "0") + "-" + String(y.getDate()).padStart(2, "0")
      );
    };
    return { t: f(0), m1: f(-1), m3: f(-3), p30: f(30) };
  });
  const settle = () => page.waitForTimeout(200);
  const cfLoan = (id, person, extraTerm) =>
    Object.assign(
      { id, kind: "lend", person, account: "k", date: d.m3, note: "", status: "open" },
      extraTerm ? { extraTerm } : {}
    );
  const draw = (id, loanId) => ({
    id,
    ts: 1000,
    date: d.m3,
    type: "loan",
    dir: "out",
    loan: loanId,
    amount: 1000,
    onTop: 200,
    account: "k",
    principal: true,
    due: d.m1,
  });
  const seed = (loans, txns) =>
    page.evaluate(
      ([d, loans, txns]) => {
        localStorage.removeItem("sc_supabase_session");
        localStorage.setItem(
          "simplecapital:v1",
          JSON.stringify({
            v: 6,
            settings: { cur: "BRL", lastCheck: d.t },
            accounts: [{ id: "k", name: "Conta", type: "bank", currency: "BRL", opening: 10000 }],
            txns,
            loans,
          })
        );
      },
      [d, loans, txns]
    );
  const info = id =>
    page.evaluate(id => {
      const i = loanInfo(loan(id));
      return {
        st: i.st,
        left: i.left,
        extraActive: i.extraActive,
        bucket: loanBucket(i, today(), addDays(today(), 7)),
      };
    }, id);
  const ddmm = s => s.slice(8, 10) + "/" + s.slice(5, 7);

  // ---- 1. vigente sem congelar: não é overdue, selo na linha, sem lembrete, saldo intacto
  await seed(
    [
      cfLoan("cf-loan-aaa", "Cliente Prazo", {
        until: d.p30,
        freeze: false,
        frozenAmount: null,
        note: "pediu até janeiro",
        createdAt: "",
        createdBy: "",
        updatedAt: "",
      }),
      cfLoan("cf-loan-bbb", "Cliente Atrasado", null),
      // empréstimo só local com extraTerm no backup: migrate descarta (não é o dado do Supabase)
      Object.assign(cfLoan("local1", "Local", { until: d.p30, freeze: false, frozenAmount: null }), {}),
    ],
    [draw("a1", "cf-loan-aaa"), draw("b1", "cf-loan-bbb"), draw("c1", "local1")]
  );
  await page.reload();
  await settle();
  let i = await info("cf-loan-aaa");
  ok(
    i.extraActive && i.st !== "overdue" && i.left === 1200,
    "vigente: sem overdue e saldo intacto " + JSON.stringify(i)
  );
  ok(i.bucket === "ok", "vigente: fora do bucket de atraso/7 dias");
  i = await info("cf-loan-bbb");
  ok(!i.extraActive && i.st === "overdue" && i.bucket === "late", "sem prazo: overdue normal " + JSON.stringify(i));
  const rem = await page.evaluate(() => (window.__rem && window.__rem.dues) || []);
  ok(
    !rem.some(r => r.id === "cf-loan-aaa") && rem.some(r => r.id === "cf-loan-bbb"),
    "lembrete de vencimento só de quem não tem prazo vigente: " + JSON.stringify(rem.map(r => r.id))
  );
  await page.click('[data-act="tab"][data-v="assets"]');
  await settle();
  const chip = await page.textContent('[data-act="loan-open"][data-v="cf-loan-aaa"] .st');
  ok(chip.trim() === "Prazo extra até " + ddmm(d.p30), "selo na linha: " + chip.trim());
  const kept = await page.evaluate(() => {
    save(); // grava o estado já migrado
    const st = JSON.parse(localStorage.getItem("simplecapital:v1"));
    const cf = st.loans.find(l => l.id === "cf-loan-aaa");
    const local = st.loans.find(l => l.id === "local1");
    return { cf: !!(cf && cf.extraTerm && cf.extraTerm.until), local: !!(local && local.extraTerm) };
  });
  ok(kept.cf && !kept.local, "cache do sync sobrevive ao reload; local não ganha prazo: " + JSON.stringify(kept));

  // ---- 2. congelado: selo com valor; expirado: volta a overdue + lembrete
  await seed(
    [
      cfLoan("cf-loan-aaa", "Cliente Congelado", {
        until: d.p30,
        freeze: true,
        frozenAmount: 1234.56,
        note: "",
        createdAt: "",
        createdBy: "",
        updatedAt: "",
      }),
      cfLoan("cf-loan-bbb", "Cliente Expirado", {
        until: d.m1,
        freeze: false,
        frozenAmount: null,
        note: "",
        createdAt: "",
        createdBy: "",
        updatedAt: "",
      }),
    ],
    [draw("a1", "cf-loan-aaa"), draw("b1", "cf-loan-bbb")]
  );
  await page.reload();
  await settle();
  await page.click('[data-act="tab"][data-v="assets"]');
  await settle();
  const chipFrozen = await page.textContent('[data-act="loan-open"][data-v="cf-loan-aaa"] .st');
  ok(
    chipFrozen.includes("Prazo extra até " + ddmm(d.p30)) &&
      chipFrozen.includes("congelado") &&
      chipFrozen.includes("1.234,56"),
    "selo congelado com valor: " + chipFrozen.trim()
  );
  i = await info("cf-loan-bbb");
  ok(!i.extraActive && i.st === "overdue", "expirado: volta ao status derivado normal " + JSON.stringify(i));
  const rem2 = await page.evaluate(() => (window.__rem && window.__rem.dues) || []);
  ok(
    rem2.some(r => r.id === "cf-loan-bbb"),
    "expirado: lembrete de vencimento volta"
  );

  // ---- 3. helpers: fallback pré-migration, RPC ausente, merge e mapeamento
  const helpers = await page.evaluate(() => ({
    col42703: sbIsMissingExtraTermColumn({ code: "42703", message: "column contratos.prazo_extra_ate does not exist" }),
    colMsg: sbIsMissingExtraTermColumn({ message: "Could not find the 'prazo_extra_ate' column in the schema cache" }),
    colOther: sbIsMissingExtraTermColumn({ code: "42501", message: "permission denied" }),
    rpc202: sbIsMissingExtraTermRpc({ code: "PGRST202", message: "Could not find the function" }),
    rpcOther: sbIsMissingExtraTermRpc({ code: "P0001", message: "prazo inválido" }),
    merged: sbMergeExtraTerm([{ id: "x", principal: 10 }], [{ id: "x", prazo_extra_ate: "2027-01-15" }])[0],
    mapped: sbExtraTermFromContract({
      prazo_extra_ate: "2027-01-15",
      prazo_extra_congelar: true,
      prazo_extra_valor_congelado: "1500.5",
      prazo_extra_nota: "oi",
    }),
    none: sbExtraTermFromContract({ prazo_extra_ate: null }),
  }));
  ok(helpers.col42703 && helpers.colMsg && !helpers.colOther, "detecta coluna ausente, não outros erros");
  ok(helpers.rpc202 && !helpers.rpcOther, "detecta RPC ausente, não erro de regra");
  ok(
    helpers.merged.principal === 10 && helpers.merged.prazo_extra_ate === "2027-01-15",
    "merge do probe preserva o contrato"
  );
  ok(
    helpers.mapped.until === "2027-01-15" && helpers.mapped.freeze && helpers.mapped.frozenAmount === 1500.5,
    "mapeia campos prazo_extra_*: " + JSON.stringify(helpers.mapped)
  );
  ok(helpers.none === null, "sem prazo_extra_ate: sem prazo extra");

  // ---- 4. sbFetchContratos pré-migration: probe 42703 não quebra o sync
  const fallback = await page.evaluate(async () => {
    const realFetch = window.fetch;
    window.fetch = async url => {
      const u = String(url);
      if (u.includes("prazo_extra_"))
        return {
          ok: false,
          status: 400,
          json: async () => ({ code: "42703", message: "column contratos.prazo_extra_ate does not exist" }),
        };
      if (u.includes("id=gt.")) return { ok: true, status: 200, json: async () => [] };
      return { ok: true, status: 200, json: async () => [{ id: "x", principal: 10 }] };
    };
    try {
      return await sbFetchContratos("token");
    } finally {
      window.fetch = realFetch;
    }
  });
  ok(fallback.length === 1 && fallback[0].principal === 10, "fallback pré-migration devolve contratos do select atual");

  // ---- 5. sheet + RPC: toggle desligado por padrão, erro claro sem RPC, sucesso com params certos
  await seed([cfLoan("cf-loan-aaa", "Cliente Prazo", null)], [draw("a1", "cf-loan-aaa")]);
  await page.reload();
  await settle();
  const rpcCalls = [];
  let rpcMissing = true;
  await page.route("**hzchchbxkhryextaymkn.supabase.co/**", async route => {
    const req = route.request();
    const url = req.url();
    if (url.includes("/rest/v1/rpc/")) {
      rpcCalls.push({ url, body: JSON.parse(req.postData() || "{}") });
      if (rpcMissing)
        return route.fulfill({
          status: 404,
          contentType: "application/json",
          body: JSON.stringify({
            code: "PGRST202",
            message: "Could not find the function public.set_contract_extra_term_v1 in the schema cache",
          }),
        });
      return route.fulfill({ status: 200, contentType: "application/json", body: "{}" });
    }
    return route.fulfill({ status: 200, contentType: "application/json", body: "[]" });
  });
  await page.evaluate(() =>
    localStorage.setItem(
      "sc_supabase_session",
      JSON.stringify({
        access_token: "tok",
        refresh_token: "ref",
        expires_at: Math.floor(Date.now() / 1000) + 3600,
        user: { id: "u1", email: "a@b.c" },
        lastSync: null,
      })
    )
  );
  await page.evaluate(() => sbOpenExtraTermSheet("cf-loan-aaa"));
  await settle();
  ok((await page.getAttribute("#px-freeze", "aria-checked")) === "false", "Congelar tudo desligado por padrão");
  const hint = await page.textContent("#px-hint");
  ok(hint.includes("continuam correndo"), "texto sem congelar: " + hint.trim());
  await page.click("#px-freeze");
  await settle();
  ok((await page.getAttribute("#px-freeze", "aria-checked")) === "true", "toggle liga");
  const hint2 = await page.textContent("#px-hint");
  ok(
    hint2.includes("honra esse valor congelado") && hint2.includes("voltam a contar"),
    "texto congelado: " + hint2.trim()
  );
  await page.click("#px-freeze"); // volta ao padrão sem congelar
  await page.fill("#px-note", "cliente pediu prazo até janeiro");
  await page.click("#px-go");
  await settle();
  const snack1 = await page.textContent("#snack");
  ok(
    snack1.includes("ainda não está disponível") && snack1.includes("Nada foi salvo"),
    "RPC ausente: erro claro " + snack1.trim()
  );
  rpcMissing = false;
  await page.click("#px-go");
  await page.waitForTimeout(600);
  const setCall = rpcCalls.filter(c => c.url.includes("set_contract_extra_term_v1")).pop();
  ok(
    setCall &&
      setCall.body.p_loan_id === "aaa" &&
      setCall.body.p_freeze === false &&
      setCall.body.p_note === "cliente pediu prazo até janeiro" &&
      /^\d{4}-\d{2}-\d{2}$/.test(setCall.body.p_until) &&
      !!setCall.body.p_request_id,
    "RPC set com params da interface: " + JSON.stringify(setCall && setCall.body)
  );
  const firstId = rpcCalls[0] && rpcCalls[0].body.p_request_id;
  ok(firstId && setCall.body.p_request_id === firstId, "retry sem mudar nada reusa o p_request_id idempotente");

  // ---- 6. cancelar prazo vigente pela RPC
  await seed(
    [
      cfLoan("cf-loan-aaa", "Cliente Prazo", {
        until: d.p30,
        freeze: false,
        frozenAmount: null,
        note: "",
        createdAt: "",
        createdBy: "",
        updatedAt: "",
      }),
    ],
    [draw("a1", "cf-loan-aaa")]
  );
  await page.reload();
  await settle();
  await page.evaluate(() =>
    localStorage.setItem(
      "sc_supabase_session",
      JSON.stringify({
        access_token: "tok",
        refresh_token: "ref",
        expires_at: Math.floor(Date.now() / 1000) + 3600,
        user: { id: "u1", email: "a@b.c" },
        lastSync: null,
      })
    )
  );
  await page.evaluate(() => sbOpenExtraTermSheet("cf-loan-aaa"));
  await settle();
  ok(await page.$("#px-cancel"), "vigente: botão de cancelar aparece");
  await page.click("#px-cancel");
  await page.waitForTimeout(600);
  const cancelCall = rpcCalls.filter(c => c.url.includes("cancel_contract_extra_term_v1")).pop();
  ok(
    cancelCall && cancelCall.body.p_loan_id === "aaa" && !!cancelCall.body.p_request_id,
    "RPC cancel com params da interface: " + JSON.stringify(cancelCall && cancelCall.body)
  );

  ok(errors.length === 0, "no page errors " + JSON.stringify(errors));
  await browser.close();
  console.log(fails ? fails + " FAILED" : "ALL PASSED");
  process.exitCode = fails ? 1 : 0;
})().catch(e => {
  console.error(e);
  process.exit(1);
});
