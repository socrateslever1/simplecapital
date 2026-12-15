// Cobrança rápida (CapitalFlow): WhatsApp com mensagem pronta (valor do motor de paridade),
// link do portal copiável, comprovante simples e prazo extra suprimindo a cobrança de atraso.
// Supabase mockado na rede; nenhum dado real é tocado. Data do harness: 2026-06-17 (Manaus).
const { chromium, appUrl, launchOptions } = require("./harness");

let fails = 0;
const ok = (c, m) => {
  console.log((c ? "PASS " : "FAIL ") + m);
  if (!c) fails++;
};

/* mesmo exemplo da suíte 55: dívida R$ 2.475,20, vencido hoje R$ 1.695,20
   (1.019,20 há 10 dias + 676,00 há 2 dias), próximo vencimento 07/06/2026 */
const contract = (id, clientId, extra) =>
  Object.assign(
    {
      id,
      clientId,
      billingCycle: "MONTHLY",
      status: "ATIVO",
      isArchived: false,
      principal: 1800,
      totalToReceive: 2340,
      interestRate: 30,
      finePercent: 2,
      dailyInterestPercent: 1,
      policiesSnapshot: { interestRate: 30, finePercent: 2, dailyInterestPercent: 1 },
      capitalOnlyRecovery: false,
      interestFreeInstallment: false,
      acordoAtivoId: "",
      portalToken: "tok-abc",
      portalShortcode: "123456",
      debtorPhone: "",
      sourceId: "src-1",
      ownerId: "owner-1",
      profileId: "owner-1",
      startDate: "2026-05-04",
      nextDueDate: "2026-06-07",
    },
    extra || {}
  );
const inst = (loanId, number, principal, interest, dueDate, extra) =>
  Object.assign(
    {
      id: loanId + "-p" + number,
      loanId,
      number,
      dueDate,
      amount: principal + interest,
      scheduledPrincipal: principal,
      scheduledInterest: interest,
      principalRemaining: principal,
      interestRemaining: interest,
      lateFeeAccrued: 0,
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
    extra || {}
  );
const schedule = loanId => [
  inst(loanId, 1, 700, 210, "2026-06-07", { paidTotal: 300, lastPaymentDate: "2026-06-10" }),
  inst(loanId, 2, 500, 150, "2026-06-15"),
  inst(loanId, 3, 200, 60, "2026-07-07"),
  inst(loanId, 4, 400, 120, "2026-07-15"),
];

(async () => {
  const browser = await chromium.launch(launchOptions);
  const ctx = await browser.newContext({
    viewport: { width: 360, height: 800 },
    locale: "pt-BR",
    uiLang: "pt-BR",
    timezoneId: "America/Manaus",
  });
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", e => errors.push(e.message));
  await page.goto(appUrl);
  await page.evaluate(
    ([contractFn, instFn, scheduleFn]) => {
      const contract = eval("(" + contractFn + ")");
      const inst = eval("(" + instFn + ")");
      const schedule = eval("(" + scheduleFn + ")");
      const contracts = [
        contract("c1", "cli-1"),
        contract("c2", "cli-2"),
        contract("c3", "cli-3", { portalToken: "", portalShortcode: "" }),
      ];
      const installments = [...schedule("c1"), ...schedule("c2"), inst("c3", 1, 100, 30, "2026-06-20")];
      localStorage.setItem("sc_cf_meta_v3", JSON.stringify({ contracts, installments, agreements: [] }));
      localStorage.setItem(
        "sc_cf_clients",
        JSON.stringify([
          { id: "cli-1", name: "Maria Exemplo", phone: "(92) 99999-0000" },
          { id: "cli-2", name: "João Prazo", phone: "92988887777" },
          { id: "cli-3", name: "Sem Contato", phone: "" },
        ])
      );
      localStorage.removeItem("sc_supabase_session");
      const loanRow = (id, person, extraTerm) =>
        Object.assign(
          { id, kind: "lend", person, account: "k", date: "2026-05-04", note: "MONTHLY", status: "open" },
          extraTerm ? { extraTerm } : {}
        );
      const draw = (id, loanId, amount) => ({
        id,
        ts: 1,
        date: "2026-05-04",
        type: "loan",
        dir: "out",
        loan: loanId,
        amount,
        onTop: 675.2,
        account: "k",
        principal: true,
        due: "2026-06-07",
      });
      localStorage.setItem(
        "simplecapital:v1",
        JSON.stringify({
          v: 8,
          settings: { cur: "BRL", lastCheck: "2026-06-17" },
          accounts: [{ id: "k", name: "Conta", type: "bank", currency: "BRL", opening: 10000 }],
          txns: [draw("d1", "cf-loan-c1", 1800), draw("d2", "cf-loan-c2", 1800), draw("d3", "cf-loan-c3", 100)],
          loans: [
            loanRow("cf-loan-c1", "Maria Exemplo"),
            loanRow("cf-loan-c2", "João Prazo", {
              until: "2026-07-01",
              freeze: false,
              frozenAmount: null,
              note: "",
              remaining: null,
              createdAt: "",
              createdBy: "",
              updatedAt: "",
            }),
            loanRow("cf-loan-c3", "Sem Contato"),
          ],
          plans: [],
          assets: [],
        })
      );
      window.__opened = [];
      window.__copied = [];
      window.__shared = [];
      window.open = url => {
        window.__opened.push(String(url));
        return null;
      };
      Object.defineProperty(navigator, "clipboard", {
        configurable: true,
        value: { writeText: async t => window.__copied.push(String(t)) },
      });
      Object.defineProperty(navigator, "share", {
        configurable: true,
        value: async data => window.__shared.push(data),
      });
    },
    [contract.toString(), inst.toString(), schedule.toString()]
  );
  await page.reload();
  await page.waitForTimeout(300);
  /* stubs sobrevivem ao reload? não: reinstala */
  await page.evaluate(() => {
    window.__opened = [];
    window.__copied = [];
    window.__shared = [];
    window.open = url => {
      window.__opened.push(String(url));
      return null;
    };
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { writeText: async t => window.__copied.push(String(t)) },
    });
    Object.defineProperty(navigator, "share", {
      configurable: true,
      value: async data => window.__shared.push(data),
    });
  });

  /* sync aditivo: sbNormContract guarda token/shortcode/telefone do select=* */
  const norm = await page.evaluate(() =>
    sbNormContract({ id: "x", portal_token: "tok", portal_shortcode: "654321", debtor_phone: "92911112222" })
  );
  ok(
    norm.portalToken === "tok" && norm.portalShortcode === "654321" && norm.debtorPhone === "92911112222",
    "sbNormContract cacheia portal_token/shortcode/debtor_phone: " + JSON.stringify(norm)
  );
  const phones = await page.evaluate(() => [
    cfWaPhone("(92) 99999-0000"),
    cfWaPhone("5592999990000"),
    cfWaPhone("123"),
    cfWaPhone(""),
    cfWaPhone("+1 415 555 0100"),
  ]);
  ok(
    JSON.stringify(phones) === JSON.stringify(["5592999990000", "5592999990000", "", "", ""]),
    "cfWaPhone normaliza nacional e rejeita inválido/estrangeiro: " + JSON.stringify(phones)
  );

  /* ---- ficha c1 (atrasado): WhatsApp + portal + comprovante ---- */
  await page.evaluate(() => loanOpen("cf-loan-c1"));
  await page.waitForTimeout(200);
  const card = await page.textContent("#sheet");
  ok(card.includes("Cobrança rápida") && card.includes("Cobrar no WhatsApp"), "card de cobrança na ficha");
  await page.click('[data-act="cf-collect-wa"][data-v="cf-loan-c1"]');
  const opened = await page.evaluate(() => window.__opened);
  ok(opened.length === 1 && opened[0].startsWith("https://wa.me/5592999990000?text="), "wa.me com DDI: " + opened[0]);
  const msg = decodeURIComponent(opened[0].split("?text=")[1]);
  ok(msg.includes("Maria"), "mensagem saúda pelo primeiro nome");
  ok(msg.includes("R$ 1.695,20"), "mensagem com o vencido do motor (1.695,20): " + msg);
  ok(msg.includes("07/06/2026 (há 10 dias)"), "mensagem com vencimento e dias de atraso");
  ok(msg.includes("Saldo total do contrato hoje: *R$ 2.475,20*"), "mensagem com saldo total do motor");
  ok(
    msg.includes("https://capflow.pages.dev/?portal=tok-abc&portal_code=123456"),
    "mensagem com link do portal no formato do CapitalFlow"
  );

  await page.click('[data-act="cf-collect-portal"][data-v="cf-loan-c1"]');
  await page.waitForTimeout(100);
  const copied = await page.evaluate(() => window.__copied);
  ok(
    copied[copied.length - 1] === "https://capflow.pages.dev/?portal=tok-abc&portal_code=123456",
    "link do portal copiado: " + JSON.stringify(copied)
  );

  await page.click('[data-act="cf-collect-receipt"][data-v="cf-loan-c1"]');
  await page.waitForTimeout(200);
  const receipt = await page.inputValue("#cf-receipt-text");
  ok(receipt.includes("Cliente: Maria Exemplo"), "comprovante com cliente: " + receipt);
  ok(receipt.includes("Valor recebido: R$ 300,00"), "comprovante com último valor recebido");
  ok(receipt.includes("Data: 10/06/2026"), "comprovante com data do recebimento");
  ok(receipt.includes("Saldo restante: R$ 2.475,20"), "comprovante com saldo restante do motor");
  await page.click('[data-act="cf-receipt-copy"]');
  await page.click('[data-act="cf-receipt-share"]');
  await page.click('[data-act="cf-receipt-wa"]');
  await page.waitForTimeout(100);
  const afterReceipt = await page.evaluate(() => ({
    copied: window.__copied,
    shared: window.__shared,
    opened: window.__opened,
  }));
  ok(afterReceipt.copied[afterReceipt.copied.length - 1] === receipt, "comprovante copiado");
  ok(afterReceipt.shared.length === 1 && afterReceipt.shared[0].text === receipt, "comprovante compartilhado");
  ok(
    decodeURIComponent(afterReceipt.opened[afterReceipt.opened.length - 1].split("?text=")[1]) === receipt,
    "comprovante enviado no WhatsApp"
  );

  /* ---- ficha c2 (prazo extra vigente): mensagem neutra, sem cobrança de atraso ---- */
  await page.evaluate(() => loanOpen("cf-loan-c2"));
  await page.waitForTimeout(200);
  const card2 = await page.textContent("#sheet");
  ok(card2.includes("Prazo extra até 01/07/2026"), "ficha avisa o prazo extra na cobrança: " + card2.slice(0, 300));
  await page.click('[data-act="cf-collect-wa"][data-v="cf-loan-c2"]');
  const opened2 = await page.evaluate(() => window.__opened);
  const msg2 = decodeURIComponent(opened2[opened2.length - 1].split("?text=")[1]);
  ok(msg2.includes("prazo extra até *01/07/2026*"), "mensagem neutra cita o prazo combinado: " + msg2);
  ok(!/vencida|atraso|há \d+ dias/i.test(msg2), "mensagem sem cobrança de atraso durante o prazo extra");
  ok(msg2.includes("R$ 2.475,20"), "mensagem neutra com o saldo em aberto");

  /* ---- ficha c3 (sem telefone/portal/recebimento): desabilitado com motivo ---- */
  await page.evaluate(() => loanOpen("cf-loan-c3"));
  await page.waitForTimeout(200);
  for (const act of ["cf-collect-wa", "cf-collect-portal", "cf-collect-receipt"]) {
    const disabled = await page.getAttribute('[data-act="' + act + '"][data-v="cf-loan-c3"]', "disabled");
    ok(disabled !== null, act + " desabilitado sem dado");
  }
  const card3 = await page.textContent("#sheet");
  ok(card3.includes("Sem WhatsApp válido"), "motivo do WhatsApp desabilitado na tela");
  ok(card3.includes("Ainda sem link do portal"), "motivo do portal desabilitado na tela");
  ok(card3.includes("Nenhum recebimento registrado"), "motivo do comprovante desabilitado na tela");

  /* ---- pós-recebimento: RPC + pull mockados abrem o comprovante com saldo novo ---- */
  let paid = false;
  const rawContract = {
    id: "c1",
    client_id: "cli-1",
    billing_cycle: "MONTHLY",
    status: "ATIVO",
    is_archived: false,
    principal: 1800,
    total_to_receive: 2340,
    interest_rate: 30,
    fine_percent: 2,
    daily_interest_percent: 1,
    portal_token: "tok-abc",
    portal_shortcode: "123456",
    debtor_phone: "92999990000",
    debtor_name: "Maria Exemplo",
    source_id: "src-1",
    owner_id: "owner-1",
    profile_id: "owner-1",
    start_date: "2026-05-04",
    created_at: "2026-05-04T00:00:00Z",
    next_due_date: "2026-06-07",
  };
  const rawInst = (number, principal, interest, dueDate, extra) =>
    Object.assign(
      {
        id: "c1-p" + number,
        loan_id: "c1",
        numero_parcela: number,
        due_date: dueDate,
        amount: principal + interest,
        scheduled_principal: principal,
        scheduled_interest: interest,
        principal_remaining: principal,
        interest_remaining: interest,
        late_fee_accrued: 0,
        paid_total: 0,
        status: "PENDING",
      },
      extra || {}
    );
  await page.route("**hzchchbxkhryextaymkn.supabase.co/**", async route => {
    const url = route.request().url();
    const json = body => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(body) });
    if (url.includes("/rest/v1/rpc/process_payment_atomic_v2")) {
      paid = true;
      return json({});
    }
    if (url.includes("/rest/v1/rpc/")) return json("owner-1");
    if (url.includes("id=gt.")) return json([]);
    if (url.includes("/rest/v1/personal_wallet_accounts"))
      return json([{ id: "a1", nickname: "Conta", balance: 1000, created_at: "2026-05-01T00:00:00Z" }]);
    if (url.includes("/rest/v1/clientes"))
      return json([{ id: "cli-1", name: "Maria Exemplo", phone: "(92) 99999-0000" }]);
    if (url.includes("/rest/v1/contratos")) return json([rawContract]);
    if (url.includes("/rest/v1/parcelas"))
      return json([
        rawInst(
          1,
          700,
          210,
          "2026-06-07",
          paid
            ? {
                status: "PAID",
                principal_remaining: 0,
                interest_remaining: 0,
                paid_total: 1019.2,
                last_payment_date: "2026-06-17",
              }
            : { paid_total: 300, last_payment_date: "2026-06-10" }
        ),
        rawInst(2, 500, 150, "2026-06-15"),
        rawInst(3, 200, 60, "2026-07-07"),
        rawInst(4, 400, 120, "2026-07-15"),
      ]);
    return json([]);
  });
  await page.evaluate(() => {
    localStorage.setItem(
      "sc_supabase_session",
      JSON.stringify({
        access_token: "test-token",
        refresh_token: "test-refresh",
        expires_at: Math.floor(Date.now() / 1000) + 3600,
        user: { id: "owner-1", email: "teste@exemplo.com" },
        lastSync: Date.now(),
      })
    );
    loanOpen("cf-loan-c1");
  });
  await page.waitForTimeout(200);
  await page.evaluate(() => sbOpenReceiveSheet("cf-loan-c1"));
  await page.waitForTimeout(200);
  ok((await page.inputValue("#rc-amt")) === "1019.2", "Receber sugere a parcela do motor antes da baixa");
  await page.click("#rc-go");
  await page.waitForSelector("#cf-receipt-text", { timeout: 5000 });
  const receipt2 = await page.inputValue("#cf-receipt-text");
  ok(receipt2.includes("Valor recebido: R$ 1.019,20"), "comprovante pós-recebimento com o valor pago: " + receipt2);
  ok(receipt2.includes("Data: 17/06/2026"), "comprovante pós-recebimento com a data");
  ok(receipt2.includes("Saldo restante: R$ 1.456,00"), "saldo restante após o pull (676+260+520)");
  const metaAfter = await page.evaluate(() => JSON.parse(localStorage.getItem("sc_cf_meta_v3")));
  ok(
    metaAfter.contracts[0].portalToken === "tok-abc" && metaAfter.contracts[0].debtorPhone === "92999990000",
    "pull guarda token/telefone no cache p/ a próxima cobrança"
  );

  ok(errors.length === 0, "sem erros de página: " + JSON.stringify(errors));
  await browser.close();
  console.log(fails ? fails + " FAILED" : "ALL PASSED");
  process.exit(fails ? 1 : 0);
})().catch(error => {
  console.error(error);
  process.exit(1);
});
