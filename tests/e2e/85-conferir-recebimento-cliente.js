// Conferir recebimento de cliente (item 39, paridade CapitalFlow
// 1.0.1132): folha simples, ferramentas embutidas na mesma folha
// (modalidade derivada do valor — só juros renova —, forma, conta que
// recebeu, data, encargos recolhidos), cliente sugerido pelo nome
// (fraco sinalizado, ambíguo mostra candidatos sem pré-vincular),
// descrição sugerida editável seguindo a modalidade até edição manual,
// um primário curto inteiro 360/393/412px. Nenhuma baixa real.
const { chromium, appUrl, launchOptions, outDir } = require("./harness");
outDir("85-conferir-recebimento-cliente");
let fails = 0;
const ok = (c, m) => {
  console.log((c ? "PASS " : "FAIL ") + m);
  if (!c) fails++;
};
const settle = page => page.waitForTimeout(300);
const manaustoday = new Intl.DateTimeFormat("en-CA", {
  timeZone: "America/Manaus",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
}).format(new Date());
const addD = (iso, n) => {
  const d = new Date(iso + "T12:00:00Z");
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};
const D = { today: manaustoday, start: addD(manaustoday, -44), p20: addD(manaustoday, 20) };

(async () => {
  const browser = await chromium.launch(launchOptions);
  const ctx = await browser.newContext({
    viewport: { width: 393, height: 852 },
    locale: "pt-BR",
    uiLang: "pt-BR",
    timezoneId: "America/Manaus",
  });
  await ctx.addInitScript(() => {
    window.Android = {
      setWidget() {},
      setReminders() {},
      takeActions() {
        return "[]";
      },
      getColors() {
        return null;
      },
      setBars() {},
      requestNotifications() {},
      ready() {},
      bankNotificationPreview(banks) {
        const selected = new Set(JSON.parse(banks));
        return JSON.stringify({
          allowed: true,
          connected: true,
          items: JSON.parse(localStorage.getItem("__items") || "[]").filter(i => selected.has(i.bank)),
        });
      },
    };
  });
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", e => errors.push(e.message));
  await page.goto(appUrl);
  await page.evaluate(D => {
    const now = Date.now();
    const contract = (id, clientId, debtorName) => ({
      id,
      clientId,
      debtorName: debtorName || "",
      billingCycle: "MONTHLY",
      status: "ATIVO",
      isArchived: false,
      principal: 1000,
      totalToReceive: 1400,
      interestRate: 40,
      finePercent: 2,
      dailyInterestPercent: 1,
      policiesSnapshot: { interestRate: 40, finePercent: 2, dailyInterestPercent: 1 },
      capitalOnlyRecovery: false,
      interestFreeInstallment: false,
      acordoAtivoId: "",
      sourceId: "src-1",
      ownerId: "owner-1",
      profileId: "owner-1",
      startDate: D.start,
      nextDueDate: D.p20,
    });
    const inst = loanId => ({
      id: loanId + "-p3",
      loanId,
      number: 3,
      dueDate: D.p20,
      amount: 1400,
      scheduledPrincipal: 1000,
      scheduledInterest: 400,
      principalRemaining: 1000,
      interestRemaining: 400,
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
    localStorage.setItem(
      "sc_cf_meta_v3",
      JSON.stringify({
        contracts: [contract("c1", "cli-1"), contract("c2", "cli-2"), contract("c3", "cli-3")],
        installments: [inst("c1"), inst("c2"), inst("c3")],
        agreements: [],
      })
    );
    localStorage.setItem(
      "sc_cf_clients",
      JSON.stringify([
        { id: "cli-1", name: "Cliente Exemplo", phone: "" },
        { id: "cli-2", name: "Maria Silva", phone: "" },
        { id: "cli-3", name: "Maria Silva", phone: "" },
      ])
    );
    localStorage.setItem("sc_supabase_session", JSON.stringify({ access_token: "teste", user: { id: "u1" } }));
    const loanRow = (id, person) => ({
      id,
      kind: "lend",
      person,
      account: "cf-acc-recarga",
      date: D.start,
      note: "MONTHLY",
      status: "open",
    });
    const draw = (id, loanId) => ({
      id,
      ts: 1,
      date: D.start,
      type: "loan",
      dir: "out",
      loan: loanId,
      amount: 1000,
      onTop: 1000,
      account: "cf-acc-recarga",
      principal: true,
      due: D.p20,
    });
    localStorage.setItem(
      "simplecapital:v1",
      JSON.stringify({
        v: 8,
        settings: { cur: "BRL", lastCheck: D.today },
        accounts: [
          { id: "cf-acc-recarga", name: "RecargaPay", type: "bank", currency: "BRL", opening: 500 },
          { id: "cf-acc-nu", name: "Nubank", type: "bank", currency: "BRL", opening: 8000 },
        ],
        txns: [draw("d1", "cf-loan-c1"), draw("d2", "cf-loan-c2"), draw("d3", "cf-loan-c3")],
        loans: [
          loanRow("cf-loan-c1", "Cliente Exemplo"),
          loanRow("cf-loan-c2", "Maria Silva"),
          loanRow("cf-loan-c3", "Maria Silva"),
        ],
        plans: [],
        assets: [],
      })
    );
    localStorage.setItem(
      "__items",
      JSON.stringify([
        {
          bank: "recargapay",
          kind: "Pix recebido",
          cents: 40000,
          merchant: "Cliente Exemplo",
          cardLast4: "",
          at: now - 60000,
        },
        {
          bank: "recargapay",
          kind: "Pix recebido",
          cents: 40000,
          merchant: "Maria Silva",
          cardLast4: "",
          at: now - 120000,
        },
        {
          bank: "recargapay",
          kind: "Pix recebido",
          cents: 40000,
          merchant: "Cliente E",
          cardLast4: "",
          at: now - 180000,
        },
      ])
    );
  }, D);
  await page.reload();
  await settle(page);
  const later = page.locator('#sheet [data-act="bank-notif-auto-later"]');
  if (await later.count()) await later.click();
  await settle(page);

  const launch = async i => {
    await page.evaluate(() => openBankNotifInbox());
    await settle(page);
    await page.click('#sheet [data-act="bank-notif-launch"][data-v="' + i + '"]');
    await settle(page);
  };

  /* ---- caso real: pagou só os juros, renovando ---- */
  await launch(0);
  ok((await page.textContent(".bn-head")).includes("Cliente Exemplo"), "topo: quem mandou");
  ok((await page.locator("#bn-origin, #rc-origin").count()) === 0, "sem texto de origem/confiança");
  ok(
    (await page.textContent(".bn-client-current")).includes("Cliente Exemplo") &&
      (await page.textContent(".bn-client-current")).includes("Sugerido"),
    "cliente sugerido numa linha só, com selo"
  );
  ok(
    await page.evaluate(() =>
      [...document.querySelectorAll('[data-act="bank-notif-client-choose"]')].every(e => e.offsetParent === null)
    ),
    "grade de clientes recolhida: nenhum cliente aberto na tela"
  );
  ok(
    (await page.getAttribute('[data-act="cf-recv-modality"][data-v="INTEREST"]', "aria-pressed")) === "true",
    "valor = juros abre em Só juros · renovar"
  );
  ok((await page.textContent("#rc-modality-impact")).includes("renova o contrato"), "impacto da renovação escrito");
  ok((await page.inputValue("#rc-amt")) === "400", "valor do aviso preservado");
  ok((await page.inputValue("#rc-method")) === "PIX", "Pix do aviso abre em Pix");
  ok(
    (await page.getAttribute('[data-act="cf-recv-dest"][data-v="recarga"]', "aria-pressed")) === "true",
    "conta que recebeu pré-selecionada pela instituição"
  );
  ok(
    (await page.inputValue("#rc-desc")) ===
      "Pix recebido de Cliente Exemplo — juros, renovação do contrato (parcela 3)",
    "descrição sugerida: quem mandou + modalidade"
  );
  ok((await page.locator("#sheet .btn#rc-go").count()) === 1, "um primário só");
  ok((await page.locator('#sheet [data-act="tx-save"]').count()) === 0, "sem segundo confirmar da entrada comum");
  ok((await page.textContent("#rc-go")).trim() === "Revisar recebimento", "primário curto Revisar recebimento");
  ok(
    await page.evaluate(() => getComputedStyle(document.querySelector("#rc-go")).position === "sticky"),
    "primário fixo no rodapé"
  );
  ok((await page.locator("#rc-more:not([open])").count()) === 1, "encargos/perdão recolhidos");

  /* modalidade Integral muda valor e descrição; edição manual vence */
  await page.click('[data-act="cf-recv-modality"][data-v="FULL"]');
  await settle(page);
  ok((await page.inputValue("#rc-amt")) === "1400", "Integral preenche o total");
  ok((await page.inputValue("#rc-desc")).includes("quitação"), "descrição segue a modalidade");
  await page.fill("#rc-desc", "Descrição manual");
  await page.click('[data-act="cf-recv-modality"][data-v="PARTIAL"]');
  await settle(page);
  ok((await page.inputValue("#rc-amt")) === "", "Parcial limpa o valor");
  ok(
    await page.evaluate(() => document.activeElement && document.activeElement.id === "rc-amt"),
    "Parcial foca o valor"
  );
  ok((await page.inputValue("#rc-desc")) === "Descrição manual", "descrição editada não é sobrescrita");

  /* entrada comum na mesma folha, descrição sugerida no topo;
     cliente reconhecido não mostra alternador (28/12/2026): o caminho
     é o discreto dentro do Trocar */
  ok(
    (await page.locator('[data-act="bank-notif-mode"].chip').count()) === 0,
    "reconhecido: sem alternador Cliente/Entrada comum"
  );
  await page.click('[data-act="bank-notif-client-toggle"]');
  await settle(page);
  await page.click(".bn-client-common");
  await settle(page);
  ok((await page.locator("#f-note").count()) === 1, "entrada comum com descrição no topo");
  ok((await page.inputValue("#f-note")) === "Descrição manual", "descrição preservada ao trocar de modo");
  ok((await page.locator('#sheet [data-act="tx-save"]').count()) === 1, "entrada comum com um confirmar");
  await page.evaluate(() => closeSheet());
  await settle(page);

  /* ---- ambíguo: candidatos sem pré-vincular ---- */
  await launch(1);
  ok(
    (await page.textContent(".bn-client-current")).includes("Nenhum cliente escolhido"),
    "ambíguo: nenhum cliente pré-vinculado, campo recolhido"
  );
  ok((await page.locator("#rc-amt").count()) === 0, "ambíguo não pré-vincula ferramentas");
  ok(
    await page.evaluate(() =>
      [...document.querySelectorAll('[data-act="bank-notif-client-choose"]')].every(e => e.offsetParent === null)
    ),
    "ambíguo: candidatos recolhidos atrás de Escolher"
  );
  await page.click('[data-act="bank-notif-client-toggle"]');
  await settle(page);
  ok(
    await page.evaluate(
      () =>
        [...document.querySelectorAll('[data-act="bank-notif-client-choose"]')].filter(e => e.offsetParent !== null)
          .length >= 2
    ),
    "Escolher abre a lista com os candidatos"
  );
  await page.click('[data-act="bank-notif-client-choose"][data-v="cf-loan-c2"]');
  await settle(page);
  ok((await page.locator("#rc-amt").count()) === 1, "escolher candidato abre as ferramentas na folha");
  await page.evaluate(() => closeSheet());
  await settle(page);

  /* ---- abreviado único: chute fraco sinalizado ---- */
  await launch(2);
  ok(
    (await page.textContent(".bn-client-current")).includes("Sugerido"),
    "abreviado único: selo de sugerido, sem texto de confiança"
  );
  ok((await page.locator("#rc-amt").count()) === 1, "chute único pré-seleciona com sinalização");
  await page.evaluate(() => closeSheet());
  await settle(page);

  /* ---- sem corte 360/393/412 ---- */
  for (const w of [360, 393, 412]) {
    await page.setViewportSize({ width: w, height: 800 });
    await launch(0);
    ok(
      await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
      "sem overflow horizontal em " + w + "px"
    );
    ok(
      await page.evaluate(() => {
        const b = document.querySelector("#rc-go");
        return b.scrollWidth <= b.clientWidth + 1 && b.textContent.trim() === "Revisar recebimento";
      }),
      "rótulo do primário inteiro em " + w + "px"
    );
    await page.evaluate(() => closeSheet());
    await settle(page);
  }

  ok(errors.length === 0, "sem erros de página: " + JSON.stringify(errors));
  await browser.close();
  console.log(fails ? fails + " FAILED" : "ALL PASSED");
  process.exit(fails ? 1 : 0);
})().catch(error => {
  console.error(error);
  process.exit(1);
});
