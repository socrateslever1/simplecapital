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
  /* datas pelo hoje de Manaus: é ele que decide a vigência do prazo extra; perto da
     meia-noite UTC o relógio do harness já virou o dia e Manaus ainda não */
  const d = await page.evaluate(() => {
    const t = todayManaus();
    return { t, m1: addDays(t, -1), m3: addDays(t, -3), p30: addDays(t, 30) };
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
        // Each seed starts an unrelated synthetic server scenario.
        localStorage.removeItem("sc_cf_pay_attempts");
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
        bucket: cfBucket(i, today(), addDays(today(), 7)),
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
  /* profile id ≠ auth uid ("u1" na sessão): p_operator_id da condição tem de ser o profile id */
  const PROFILE_ID = "profile-00000000-0000-4000-8000-000000000001";
  await page.route("**hzchchbxkhryextaymkn.supabase.co/**", async route => {
    const req = route.request();
    const url = req.url();
    if (url.includes("/rest/v1/rpc/")) {
      rpcCalls.push({ url, body: JSON.parse(req.postData() || "{}") });
      if (url.includes("current_profile_id_safe"))
        return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(PROFILE_ID) });
      if (rpcMissing)
        return route.fulfill({
          status: 404,
          contentType: "application/json",
          body: JSON.stringify({
            code: "PGRST202",
            message: "Could not find the function public.set_contract_extra_term_v1 in the schema cache",
          }),
        });
      if (url.includes("set_installment_payment_offer_checked"))
        return route.fulfill({
          status: 200,
          contentType: "application/json",
          body: '{"success":true,"offered_amount":1000}',
        });
      if (url.includes("preview_financial_operation_v4")) {
        return route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({
            success: true,
            amount_received: 500,
            principal_paid: 0,
            interest_paid: 200,
            late_fee_paid: 300,
            principal_forgiven: 0,
            interest_forgiven: 0,
            late_fee_forgiven: 0,
            amount_capitalized: 0,
            before: { total: 1200 },
            after: { total: 700 },
          }),
        });
      }
      if (url.includes("preview_recurring_receipt_v4"))
        return route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({
            success: true,
            amount_received: 100,
            principal_paid: 0,
            interest_paid: 100,
            late_fee_paid: 0,
            principal_forgiven: 0,
            interest_forgiven: 100,
            late_fee_forgiven: 300,
            amount_capitalized: 0,
            before: { total: 1200 },
            after: { total: 700, due_date: d.p30 },
          }),
        });
      if (url.includes("process_recurring_receipt_v4"))
        return route.fulfill({ status: 200, contentType: "application/json", body: '{"success":true}' });
      if (
        url.includes("process_financial_operation_v4") ||
        url.includes("process_installment_payment_offer") ||
        url.includes("process_interest_renewal_payment_offer")
      )
        return route.fulfill({ status: 200, contentType: "application/json", body: '{"success":true}' });
      if (url.includes("personal_wallet_set_receipt_destination"))
        return route.fulfill({ status: 200, contentType: "application/json", body: "true" });
      return route.fulfill({ status: 200, contentType: "application/json", body: "{}" });
    }
    if (url.includes("/rest/v1/contratos") && url.includes("profile_id"))
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify([{ profile_id: "owner-1", owner_id: "owner-1", source_id: "src-1" }]),
      });
    if (url.includes("/rest/v1/fontes"))
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify([{ id: "cx-1", name: "Caixa Livre", type: "CAIXA", archived_at: null }]),
      });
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

  // ---- 7. data de vigência em America/Manaus + restante da condição no selo
  const manaus = await page.evaluate(() => {
    const parts = new Intl.DateTimeFormat("en-CA", {
      timeZone: "America/Manaus",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).formatToParts(new Date());
    const get = t => (parts.find(x => x.type === t) || {}).value;
    return { app: todayManaus(), expected: get("year") + "-" + get("month") + "-" + get("day") };
  });
  ok(manaus.app === manaus.expected, "todayManaus em America/Manaus: " + JSON.stringify(manaus));
  await seed(
    [
      cfLoan("cf-loan-aaa", "Vence Hoje Manaus", {
        until: manaus.app,
        freeze: true,
        frozenAmount: 1234.56,
        remaining: 900,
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
  i = await info("cf-loan-aaa");
  ok(i.extraActive, "prazo até hoje (Manaus) ainda vigente");
  await page.click('[data-act="tab"][data-v="assets"]');
  await settle();
  const chipRem = await page.textContent('[data-act="loan-open"][data-v="cf-loan-aaa"] .st');
  ok(
    chipRem.includes("congelado") && chipRem.includes("900,00 restantes"),
    "selo mostra restante da condição: " + chipRem.trim()
  );

  // ---- 8. recebimento congelado: limita, integral e parcial pela RPC da condição
  /* cache de metadados da paridade (sc_cf_meta_v3): contrato + parcela normalizados,
     como o pull grava; normalUnificationFrozen faz a dívida do motor ser os saldos
     gravados (700+200+300=1200), que é o cenário destas asserções */
  const armRecv = parcelas =>
    page.evaluate(parcelas => {
      localStorage.setItem(
        "sc_cf_meta_v3",
        JSON.stringify({
          v: 3,
          contracts: [
            {
              id: "aaa",
              clientId: "cli-1",
              billingCycle: "MONTHLY",
              status: "ATIVO",
              isArchived: false,
              principal: 700,
              totalToReceive: 900,
              interestRate: 0,
              finePercent: 0,
              dailyInterestPercent: 0,
              policiesSnapshot: { normalUnificationFrozen: true },
              capitalOnlyRecovery: false,
              interestFreeInstallment: false,
              acordoAtivoId: "",
              sourceId: "src-1",
              ownerId: "owner-1",
              profileId: "owner-1",
              startDate: "",
              nextDueDate: "",
            },
          ],
          installments: parcelas,
          agreements: [],
        })
      );
      cfInvalidateMetaCache(); // como o pull faz ao gravar o cache
      localStorage.setItem(
        "sc_supabase_session",
        JSON.stringify({
          access_token: "tok",
          refresh_token: "ref",
          expires_at: Math.floor(Date.now() / 1000) + 3600,
          user: { id: "u1", email: "a@b.c" },
          lastSync: null,
        })
      );
    }, parcelas);
  const parcela = offer =>
    Object.assign(
      {
        id: "inst-1",
        loanId: "aaa",
        number: 1,
        dueDate: d.m1,
        amount: 900,
        scheduledPrincipal: 700,
        scheduledInterest: 200,
        principalRemaining: 700,
        interestRemaining: 200,
        lateFeeAccrued: 300,
        paidPrincipal: 0,
        paidInterest: 0,
        paidLateFee: 0,
        paidTotal: 0,
        lastPaymentDate: "",
        status: "PENDING",
        paymentOfferStatus: "",
        paymentOfferType: "",
        paymentOfferValidUntil: "",
        paymentOfferAmount: 0,
      },
      offer || {}
    );
  const frozenLoan = () =>
    cfLoan("cf-loan-aaa", "Cliente Congelado", {
      until: d.p30,
      freeze: true,
      frozenAmount: 800,
      remaining: 800,
      note: "",
      createdAt: "",
      createdBy: "",
      updatedAt: "",
    });
  const offerActive = {
    paymentOfferStatus: "ACTIVE",
    paymentOfferType: "SETTLEMENT",
    paymentOfferValidUntil: d.p30,
    paymentOfferAmount: 800,
  };

  await seed([frozenLoan()], [draw("a1", "cf-loan-aaa")]);
  await page.reload();
  await settle();
  await armRecv([parcela(offerActive)]);
  await page.evaluate(() => sbOpenReceiveSheet("cf-loan-aaa"));
  await settle();
  ok((await page.inputValue("#rc-amt")) === "800", "valor padrão é o restante congelado, não a dívida do motor (1200)");
  const chipRecv = await page.textContent(".cf-recv-installment");
  ok(chipRecv.includes("congelado") && chipRecv.includes("800"), "chip da parcela marca congelado: " + chipRecv.trim());
  ok(!!(await page.$("#rc-offer-hint")), "aviso do limite congelado na tela de receber");
  i = await info("cf-loan-aaa");
  ok(
    i.extraActive && i.st !== "overdue" && i.bucket === "ok" && i.left === 1200,
    "contrato sincronizado com prazo vigente: sem overdue/bucket de atraso, saldo do motor " + JSON.stringify(i)
  );
  let before = rpcCalls.length;
  await page.fill("#rc-amt", "900");
  await page.click("#rc-go");
  await settle();
  const snackAbove = await page.textContent('.field-error-msg[data-for="rc-amt"]');
  ok(
    snackAbove.includes("acima do congelado") && rpcCalls.length === before,
    "acima do congelado: recusa sem RPC, motivo no campo " + snackAbove.trim()
  );
  await page.fill("#rc-amt", "800");
  await page.click("#rc-go");
  await page.waitForTimeout(600);
  const fullCall = rpcCalls
    .filter(c => c.url.includes("process_installment_payment_offer") && !c.url.includes("partial"))
    .pop();
  ok(
    fullCall &&
      fullCall.body.p_amount_paid === 800 &&
      fullCall.body.p_installment_id === "inst-1" &&
      fullCall.body.p_profile_id === "owner-1" &&
      fullCall.body.p_operator_id === PROFILE_ID &&
      fullCall.body.p_source_id === "src-1" &&
      fullCall.body.p_caixa_livre_id === "cx-1" &&
      !!fullCall.body.p_idempotency_key,
    "integral exato quita pela RPC da condição: " + JSON.stringify(fullCall && fullCall.body)
  );

  await seed([frozenLoan()], [draw("a1", "cf-loan-aaa")]);
  await page.reload();
  await settle();
  await armRecv([parcela(offerActive)]);
  await page.evaluate(() => sbOpenReceiveSheet("cf-loan-aaa"));
  await settle();
  await page.fill("#rc-amt", "300");
  await page.click("#rc-go");
  await page.waitForTimeout(600);
  const partialCall = rpcCalls.filter(c => c.url.includes("process_installment_payment_offer_partial")).pop();
  ok(
    partialCall &&
      partialCall.body.p_amount_paid === 300 &&
      partialCall.body.p_profile_id === "owner-1" &&
      partialCall.body.p_operator_id === PROFILE_ID,
    "parcial roteia para a RPC parcial da condição (operador = profile id, não auth uid): " +
      JSON.stringify(partialCall && partialCall.body)
  );

  // limiar de parcial do CapitalFlow (0,05): 5 centavos abaixo do restante é integral (a RPC
  // parcial rejeitaria >= restante − 0,05); 6 centavos abaixo é parcial
  const recvFrozen = async amount => {
    await seed([frozenLoan()], [draw("a1", "cf-loan-aaa")]);
    await page.reload();
    await settle();
    await armRecv([parcela(offerActive)]);
    await page.evaluate(() => sbOpenReceiveSheet("cf-loan-aaa"));
    await settle();
    await page.fill("#rc-amt", amount);
    await page.click("#rc-go");
    await page.waitForTimeout(600);
  };
  const partialsBefore = rpcCalls.filter(c => c.url.includes("process_installment_payment_offer_partial")).length;
  await recvFrozen("799.95");
  const edgeFull = rpcCalls
    .filter(c => c.url.includes("process_installment_payment_offer") && !c.url.includes("partial"))
    .pop();
  ok(
    edgeFull &&
      edgeFull.body.p_amount_paid === 799.95 &&
      edgeFull.body.p_operator_id === PROFILE_ID &&
      rpcCalls.filter(c => c.url.includes("process_installment_payment_offer_partial")).length === partialsBefore,
    "restante − 0,05 roteia integral, sem RPC parcial: " + JSON.stringify(edgeFull && edgeFull.body)
  );
  await recvFrozen("799.94");
  const edgePartial = rpcCalls.filter(c => c.url.includes("process_installment_payment_offer_partial")).pop();
  ok(
    edgePartial && edgePartial.body.p_amount_paid === 799.94 && edgePartial.body.p_operator_id === PROFILE_ID,
    "restante − 0,06 roteia parcial: " + JSON.stringify(edgePartial && edgePartial.body)
  );

  // congelado vigente sem condição ativa no cache: bloqueia, não fura pelo fluxo normal
  await seed([frozenLoan()], [draw("a1", "cf-loan-aaa")]);
  await page.reload();
  await settle();
  await armRecv([parcela(null)]);
  await page.evaluate(() => sbOpenReceiveSheet("cf-loan-aaa"));
  await settle();
  before = rpcCalls.length;
  await page.fill("#rc-amt", "800");
  await page.click("#rc-go");
  await settle();
  const snackBlocked = await page.textContent("#snack");
  ok(
    snackBlocked.includes("sem condição ativa") && rpcCalls.length === before,
    "congelado sem condição no cache: bloqueia sem RPC " + snackBlocked.trim()
  );

  // ---- 9. condição expirada: volta ao fluxo normal
  await seed(
    [
      cfLoan("cf-loan-aaa", "Cliente Expirado", {
        until: d.m1,
        freeze: true,
        frozenAmount: 800,
        remaining: null,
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
  await armRecv([
    parcela({
      paymentOfferStatus: "ACTIVE",
      paymentOfferType: "SETTLEMENT",
      paymentOfferValidUntil: d.m1,
      paymentOfferAmount: 800,
    }),
  ]);
  await page.evaluate(() => sbOpenReceiveSheet("cf-loan-aaa"));
  await settle();
  ok((await page.inputValue("#rc-amt")) === "1200", "expirado: valor padrão volta à dívida do motor (1200)");
  await page.fill("#rc-amt", "500");
  await page.click("#rc-go");
  await page.waitForSelector("#rc-preview");
  ok(!rpcCalls.some(c => c.url.includes("process_financial_operation_v4")), "preview does not write");
  await page.click("#rc-go");
  await page.waitForTimeout(600);
  const normalCall = rpcCalls.filter(c => c.url.includes("process_financial_operation_v4")).pop();
  ok(
    normalCall &&
      normalCall.body.p_amount_received === 500 &&
      normalCall.body.p_expected_preview.interest_paid === 200 &&
      normalCall.body.p_expected_preview.late_fee_paid === 300,
    "expirado: recebimento pelo fluxo normal: " + JSON.stringify(normalCall && normalCall.body)
  );

  // An insufficient recurring receipt is not automatically capitalized:
  // require a business decision and pass the server preview to the matching RPC.
  await seed([cfLoan("cf-loan-aaa", "Cliente Exemplo", null)], [draw("a1", "cf-loan-aaa")]);
  await page.reload();
  await settle();
  await armRecv([parcela(null)]);
  await page.evaluate(() => sbOpenReceiveSheet("cf-loan-aaa"));
  await page.fill("#rc-amt", "100");
  ok(await page.locator("#rc-action").isVisible(), "insufficient interest exposes the business choice");
  const callsBeforeChoice = rpcCalls.filter(c => c.url.includes("preview_recurring_receipt_v4")).length;
  await page.click("#rc-go");
  ok(
    rpcCalls.filter(c => c.url.includes("preview_recurring_receipt_v4")).length === callsBeforeChoice,
    "no preview without the decision"
  );
  await page.selectOption("#rc-action", "RENEW_WITH_DISCOUNT");
  await page.click("#rc-go");
  await page.waitForSelector("#rc-preview");
  const recurringPreview = rpcCalls.filter(c => c.url.includes("preview_recurring_receipt_v4")).pop();
  ok(
    recurringPreview && recurringPreview.body.p_business_action === "RENEW_WITH_DISCOUNT",
    "recurring business choice is sent to preview"
  );
  await page.click("#rc-go");
  await page.waitForTimeout(600);
  const recurringWrite = rpcCalls.filter(c => c.url.includes("process_recurring_receipt_v4")).pop();
  ok(
    recurringWrite &&
      recurringWrite.body.p_business_action === "RENEW_WITH_DISCOUNT" &&
      recurringWrite.body.p_expected_preview.interest_forgiven === 100,
    "recurring write uses reviewed server quote"
  );
  // Checked negotiated amount must be the exact value sent to Supabase.
  await seed([cfLoan("cf-loan-aaa", "Cliente Exemplo", null)], [draw("a1", "cf-loan-aaa")]);
  await page.reload();
  await settle();
  await armRecv([parcela(null)]);
  await page.evaluate(() => sbOpenOfferSheet("cf-loan-aaa"));
  await page.selectOption("#of-mode", "TARGET");
  await page.fill("#of-value", "1000");
  await page.click("#of-go");
  await page.waitForTimeout(600);
  const offerCall = rpcCalls.filter(c => c.url.includes("set_installment_payment_offer_checked")).pop();
  ok(
    offerCall &&
      offerCall.body.p_expected_subtotal === 1200 &&
      offerCall.body.p_expected_amount === 1000 &&
      offerCall.body.p_discount_value === 200,
    "condition sends checked subtotal, target and discount: " + JSON.stringify(offerCall && offerCall.body)
  );
  ok(errors.length === 0, "no page errors " + JSON.stringify(errors));
  await browser.close();
  console.log(fails ? fails + " FAILED" : "ALL PASSED");
  process.exitCode = fails ? 1 : 0;
})().catch(e => {
  console.error(e);
  process.exit(1);
});
