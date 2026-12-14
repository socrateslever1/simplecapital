const { chromium, appUrl, launchOptions } = require("./harness");

let fails = 0;
const ok = (condition, message) => {
  console.log((condition ? "PASS " : "FAIL ") + message);
  if (!condition) fails++;
};

/* CapitalFlow parity on screen: the real 14/12/2026 example shifted to the
   harness date (2026-06-17, America/Manaus). CAP 700+210 due 10 days ago,
   500+150 due 2 days ago, 260 and 520 on time: debt R$ 2.475,20, first
   installment R$ 1.019,20 — charges included, not the old stored sum. */
(async () => {
  const browser = await chromium.launch(launchOptions);
  const context = await browser.newContext({
    viewport: { width: 1000, height: 900 },
    locale: "pt-BR",
    uiLang: "pt-BR",
    timezoneId: "America/Manaus",
  });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  await page.goto(appUrl);
  await page.evaluate(() => {
    const contract = {
      id: "c1",
      clientId: "cli-1",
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
      sourceId: "src-1",
      ownerId: "owner-1",
      profileId: "owner-1",
      startDate: "2026-05-04",
      nextDueDate: "2026-06-07",
    };
    const inst = (number, principal, interest, dueDate) => ({
      id: "p" + number,
      loanId: "c1",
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
    });
    localStorage.setItem("sc_cf_contratos", JSON.stringify({ v: 2, rows: [contract] }));
    localStorage.setItem(
      "sc_cf_parcelas",
      JSON.stringify({
        v: 2,
        rows: [
          inst(1, 700, 210, "2026-06-07"),
          inst(2, 500, 150, "2026-06-15"),
          inst(3, 200, 60, "2026-07-07"),
          inst(4, 400, 120, "2026-07-15"),
        ],
      })
    );
    localStorage.setItem("sc_cf_acordos", JSON.stringify({ v: 2, rows: [] }));
    localStorage.setItem(
      "sc_supabase_session",
      JSON.stringify({
        access_token: "test-token",
        refresh_token: "test-refresh",
        expires_at: Math.floor(Date.now() / 1000) + 86400,
        user: { id: "owner-1", email: "teste@exemplo.com" },
        lastSync: Date.now(),
      })
    );
    localStorage.setItem(
      "simplecapital:v1",
      JSON.stringify({
        v: 8,
        settings: { cur: "BRL", lastCheck: "2026-06-17" },
        accounts: [{ id: "cf-acc-a1", name: "Conta", type: "bank", currency: "BRL", opening: 0 }],
        txns: [
          {
            id: "cf-ld-c1",
            type: "loan",
            loan: "cf-loan-c1",
            dir: "out",
            principal: true,
            amount: 1800,
            onTop: 675.2,
            due: "2026-06-07",
            account: "cf-acc-a1",
            date: "2026-05-04",
            note: "MONTHLY",
            ts: 1,
          },
        ],
        loans: [
          {
            id: "cf-loan-c1",
            ts: 1,
            kind: "lend",
            person: "Cliente Exemplo",
            account: "cf-acc-a1",
            date: "2026-05-04",
            note: "MONTHLY",
            status: "open",
          },
        ],
        plans: [],
        assets: [],
      })
    );
  });
  await page.reload();
  await page.click('[data-act="tab"][data-v="assets"]');
  const text = await page.textContent("#app");
  ok(text.includes("Cliente Exemplo"), "cliente sincronizado aparece");
  ok(text.includes("2.475,20"), "saldo com encargos do motor: " + text.slice(0, 400));
  ok(text.includes("Em atraso (1)"), "cartão Em atraso conta o contrato ATRASADO");
  ok(text.includes("10 dias de atraso"), "dias de atraso na linha");
  ok(!text.includes("2.340,00"), "não mostra a soma gravada sem encargos");

  await page.click('[data-act="loan-flt"][data-v="late"]');
  ok((await page.textContent("#loans-list")).includes("Cliente Exemplo"), "filtro Em atraso mantém o contrato");
  await page.click('[data-act="loan-flt"][data-v="soon"]');
  ok(!(await page.textContent("#loans-list")).includes("Cliente Exemplo"), "filtro 7 dias exclui o atrasado");
  await page.click('[data-act="loan-flt"][data-v="all"]');

  await page.fill("#loan-q", "exemplo");
  await page.waitForTimeout(300);
  ok((await page.textContent("#loans-list")).includes("Cliente Exemplo"), "busca encontra o cliente");
  await page.fill("#loan-q", "");
  await page.waitForTimeout(300);

  await page.click('[data-act="cf-recv-open"][data-v="cf-loan-c1"]');
  const amount = await page.inputValue("#rc-amt");
  ok(amount === "1019.2", "Receber sugere a parcela do motor (1019.2), veio " + amount);
  const sheet = await page.textContent("#sheet");
  ok(sheet.includes("Capital") && sheet.includes("Juros") && sheet.includes("Encargos"), "decomposição no Receber");
  ok(sheet.includes("109,20"), "encargos decompostos no Receber: " + sheet.slice(0, 300));

  /* P2.3: an active offer valid until 20/06 blocks a receipt dated 21/06
     before any destination/RPC (CapitalFlow: validUntil >= paymentDate) */
  await page.evaluate(() => {
    const parcelas = JSON.parse(localStorage.getItem("sc_cf_parcelas"));
    Object.assign(parcelas.rows[0], {
      paymentOfferStatus: "ACTIVE",
      paymentOfferType: "SETTLEMENT",
      paymentOfferValidUntil: "2026-06-20",
      paymentOfferAmount: 950,
    });
    localStorage.setItem("sc_cf_parcelas", JSON.stringify(parcelas));
  });
  await page.reload();
  await page.click('[data-act="tab"][data-v="assets"]');
  await page.click('[data-act="cf-recv-open"][data-v="cf-loan-c1"]');
  ok((await page.inputValue("#rc-amt")) === "950", "Receber sugere o valor da condição especial");
  await page.fill("#rc-date", "2026-06-21");
  /* record every snack: an auto-sync snack can overwrite the block message */
  await page.evaluate(() => {
    window.__snacks = [];
    new MutationObserver(() => window.__snacks.push(document.querySelector("#snack").textContent)).observe(
      document.querySelector("#snack"),
      { childList: true, subtree: true, characterData: true }
    );
  });
  await page.click("#rc-go");
  await page
    .waitForFunction(() => (window.__snacks || []).some(t => t.includes("válida até")), null, { timeout: 5000 })
    .catch(() => {});
  const snackText = await page.evaluate(() => (window.__snacks || []).join(" | "));
  ok(snackText.includes("válida até"), "data depois da validade é bloqueada: " + snackText);
  ok((await page.textContent("#sheet")).includes("Confirmar recebimento"), "folha continua aberta após o bloqueio");
  ok(errors.length === 0, "sem erros de página: " + JSON.stringify(errors));
  await browser.close();
  console.log(fails ? fails + " FAILED" : "ALL PASSED");
  process.exit(fails ? 1 : 0);
})().catch(error => {
  console.error(error);
  process.exit(1);
});
