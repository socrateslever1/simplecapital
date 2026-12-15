// Unificação financeira de contratos do mesmo cliente (distinta do agrupamento visual):
// botão no cartão agrupado, folha com principal/modo/prévia do motor de paridade e escrita
// só pela RPC oficial unify_contracts_keep_interest (idempotente por p_request_id), com
// Supabase mockado na rede. Contrato com acordo ativo não é candidato.
const { chromium, appUrl, launchOptions } = require("./harness");
let fails = 0;
const ok = (c, m) => {
  console.log((c ? "PASS " : "FAIL ") + m);
  if (!c) fails++;
};

(async () => {
  const browser = await chromium.launch(launchOptions);
  const ctx = await browser.newContext({ viewport: { width: 360, height: 800 }, locale: "pt-BR", uiLang: "pt-BR" });
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", e => errors.push(e.message));
  const rpc = [];
  await page.route("https://hzchchbxkhryextaymkn.supabase.co/**", async route => {
    const url = new URL(route.request().url());
    const json = (body, status = 200) =>
      route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });
    if (url.pathname.startsWith("/rest/v1/rpc/")) {
      rpc.push({ name: url.pathname.split("/").pop(), body: JSON.parse(route.request().postData() || "{}") });
      return json({ main_loan_id: "c1", replayed: false });
    }
    return json([]);
  });
  await page.goto(appUrl);
  await page.evaluate(() => {
    const contract = (id, clientId) => ({
      id,
      clientId,
      billingCycle: "MONTHLY",
      status: "ATIVO",
      isArchived: false,
      principal: 1000,
      totalToReceive: 1300,
      interestRate: 30,
      finePercent: 2,
      dailyInterestPercent: 1,
      policiesSnapshot: { interestRate: 30, finePercent: 2, dailyInterestPercent: 1 },
      acordoAtivoId: "",
      ownerId: "owner-1",
      profileId: "owner-1",
      startDate: "2026-05-01",
      nextDueDate: "2026-07-01",
    });
    const inst = (loanId, principal, interest) => ({
      id: loanId + "-p1",
      loanId,
      number: 1,
      dueDate: "2026-07-01",
      amount: principal + interest,
      scheduledPrincipal: principal,
      scheduledInterest: interest,
      principalRemaining: principal,
      interestRemaining: interest,
      lateFeeAccrued: 0,
      paidTotal: 0,
      status: "PENDING",
    });
    localStorage.setItem(
      "sc_cf_meta_v3",
      JSON.stringify({
        contracts: [contract("c1", "cli-1"), contract("c2", "cli-1"), contract("c3", "cli-1")],
        installments: [inst("c1", 1000, 300), inst("c2", 500, 150), inst("c3", 200, 60)],
        agreements: [
          {
            id: "agr-3",
            loanId: "c3",
            status: "ACTIVE",
            installments: [
              {
                id: "agr-3-p1",
                agreementId: "agr-3",
                number: 1,
                dueDate: "2026-07-01",
                amount: 260,
                paidAmount: 0,
                status: "PENDING",
              },
            ],
          },
        ],
      })
    );
    localStorage.setItem(
      "sc_supabase_session",
      JSON.stringify({
        access_token: "tok",
        refresh_token: "ref",
        expires_at: Date.now() / 1000 + 3600,
        user: { id: "owner-1", email: "a@b.c" },
      })
    );
    S = blank();
    S.accounts.push({ id: "a", name: "Conta", type: "bank", currency: "BRL", opening: 0, archived: false });
    for (const id of ["c1", "c2", "c3"]) {
      S.loans.push({
        id: "cf-loan-" + id,
        kind: "lend",
        person: "Maria Exemplo",
        clientId: "cli-1",
        account: "a",
        date: "2026-05-01",
        status: "open",
      });
      S.txns.push({
        id: "cf-ld-" + id,
        type: "loan",
        loan: "cf-loan-" + id,
        dir: "out",
        principal: true,
        amount: 1000,
        account: "a",
        date: "2026-05-01",
      });
    }
    save();
    cfInvalidateMetaCache();
    render();
  });

  const candidates = await page.evaluate(() => sbUnifyCandidates("cli-1").map(c => c.contract.id));
  ok(candidates.join() === "c1,c2", "candidatos: só contratos sem acordo ativo (" + candidates.join() + ")");
  const button = await page.evaluate(() => sbUnifyButtonHtml("cli-1"));
  ok(
    button.includes("Unificar contratos") && button.includes("agrupamento visual"),
    "botão distingue unificação financeira do agrupamento visual"
  );

  await page.evaluate(() => sbOpenUnifySheet("cli-1"));
  await page.waitForTimeout(200);
  const sheet = await page.textContent("#sheet");
  ok(sheet.includes("Unificar contratos · Maria Exemplo"), "folha de unificação abre");
  ok(sheet.includes("histórico de cada um preservado"), "folha explica preservação do histórico");
  ok(
    /Principal R\$\s*1\.500,00/.test(sheet) && /Total R\$\s*1\.950,00/.test(sheet),
    "prévia soma principal/total pelo motor: " + sheet.slice(0, 400)
  );
  ok(
    sheet.includes("Somar e manter os juros") && sheet.includes("Congelar o saldo consolidado"),
    "dois modos oficiais oferecidos"
  );

  await page.click('[data-act="cf-unify-submit"]');
  await page.waitForTimeout(600);
  ok(
    rpc.length === 1 && rpc[0].name === "unify_contracts_keep_interest",
    "escrita só pela RPC oficial: " + JSON.stringify(rpc.map(r => r.name))
  );
  const body = (rpc[0] || {}).body || {};
  ok(body.p_main_loan_id === "c1" && (body.p_loan_ids || []).join() === "c1,c2", "principal e contratos da unificação");
  ok(body.p_principal === 1500 && body.p_charges === 450, "principal/encargos consolidados: " + JSON.stringify(body));
  ok(
    !!body.p_request_id && !!body.p_first_due_date && body.p_profile_id === "owner-1",
    "request_id idempotente, vencimento e perfil enviados"
  );
  ok(errors.length === 0, "sem erros de página: " + JSON.stringify(errors));
  await browser.close();
  console.log(fails ? fails + " FAILED" : "ALL PASSED");
  process.exitCode = fails ? 1 : 0;
})().catch(e => {
  console.error(e);
  process.exit(1);
});
