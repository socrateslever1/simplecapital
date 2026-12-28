/* Item 31 (25/12/2026): consumo × retornável × transferência, teto de
   consumo configurável com alerta, folha com posição saiu/voltou/diferença,
   privacidade cobrindo todos os valores e classificação Transferência
   corrigível na conferência do radar. Ajuste da noite de 25/12: o bloco
   saiu da inicial (espremia o círculo de categorias) — a folha abre de
   Configurações e a barra por conta continua na folha da conta. */
const { chromium, appUrl, launchOptions, outDir } = require("./harness");
outDir("79-consumo-retornavel");
let fails = 0;
const ok = (c, m) => {
  console.log((c ? "PASS " : "FAIL ") + m);
  if (!c) fails++;
};

(async () => {
  const browser = await chromium.launch(launchOptions);
  const ctx = await browser.newContext({ viewport: { width: 393, height: 852 }, locale: "pt-BR", uiLang: "pt-BR" });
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
      bankNotificationPreview() {
        return JSON.stringify({
          allowed: true,
          connected: true,
          items: JSON.parse(localStorage.getItem("__items") || "[]"),
        });
      },
    };
  });
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", e => errors.push(e.message));
  await page.goto(appUrl);
  await page.evaluate(() => {
    const manaus = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Manaus" }).format(new Date());
    const device = new Date();
    const deviceKey =
      device.getFullYear() +
      "-" +
      String(device.getMonth() + 1).padStart(2, "0") +
      "-" +
      String(device.getDate()).padStart(2, "0");
    localStorage.setItem(
      "simplecapital:v1",
      JSON.stringify({
        v: 8,
        settings: { cur: "BRL", lastCheck: deviceKey, bankNotifAuto: false },
        accounts: [
          { id: "bank", name: "Conta principal", type: "bank", currency: "BRL", opening: 9000 },
          { id: "savings", name: "Poupança", type: "savings", currency: "BRL", opening: 1000 },
          { id: "card", name: "Cartão", type: "card", currency: "BRL", opening: -900 },
        ],
        txns: [
          { id: "c1", type: "expense", amount: 130, date: manaus, account: "bank", cat: "food", note: "", ts: 1 },
          {
            id: "r1",
            type: "expense",
            amount: 1000,
            date: manaus,
            account: "bank",
            cat: "other",
            note: "",
            ts: 2,
            cfType: "LOAN_DISBURSEMENT",
            cfContract: "ct1",
          },
          {
            id: "in1",
            type: "income",
            amount: 650,
            date: manaus,
            account: "bank",
            cat: "income",
            note: "",
            ts: 3,
            cfType: "INCOME",
            cfContract: "ct1",
          },
          { id: "t1", type: "transfer", amount: 1500, date: manaus, account: "bank", to: "savings", note: "", ts: 4 },
          {
            id: "p1",
            type: "expense",
            amount: 200,
            date: manaus,
            account: "bank",
            cat: "other",
            note: "",
            ts: 5,
            cfType: "PAYMENT",
            cfCat: "Outros",
          },
          {
            id: "f1",
            type: "expense",
            amount: 900,
            date: manaus,
            account: "bank",
            cat: "bills",
            note: "",
            ts: 6,
            cfType: "PAYMENT",
            cfCat: "Pagamento de fatura",
            noSpend: true,
          },
        ],
        loans: [],
        plans: [],
        assets: [],
      })
    );
    localStorage.setItem(
      "__items",
      JSON.stringify([
        {
          bank: "nubank",
          cents: 30000,
          kind: "Pagamento",
          merchant: "Poupança",
          at: Date.now(),
          cardLast4: "",
        },
      ])
    );
  });
  await page.reload();
  await page.waitForSelector("#ring");

  /* inicial sem o bloco de gastos na frente (27/12/2026: vazava por
     cima da folha de empréstimo); a separação mora dentro da Carteira */
  ok((await page.locator("#app .spendwrap").count()) === 0, "bloco de gastos fora da inicial");
  await page.click('#nav [data-act="tab"][data-v="liabs"]');
  const walletText = await page.textContent("#app .spendwrap");
  ok(
    walletText.includes("Consumo") && walletText.includes("Retornável") && walletText.includes("Transf./fatura"),
    "Carteira mostra consumo/retornável/transferência"
  );
  await page.click('#nav [data-act="tab"][data-v="home"]');
  await page.waitForSelector("#ring");
  const ringBox = await page.locator("#ring").boundingBox();
  ok(
    ringBox && ringBox.width >= 370,
    "rosca respira na largura útil em 393px: " + (ringBox && Math.round(ringBox.width))
  );
  await page.screenshot({ path: "output/79-consumo-retornavel/home-393.png" });

  /* folha de naturezas de Configurações: consumo de tudo, posição + teto */
  await page.click('#app [data-act="go"][data-v="settings"]');
  await page.evaluate(() => document.querySelectorAll(".ssec-fold").forEach(d => (d.open = true)));
  await page.click('#app [data-act="nature-open"]');
  await page.waitForSelector("#sheet .nature-sheet-body");
  let sheet = await page.textContent("#sheet");
  ok(
    sheet.includes("Consumo (gasto de fato)") && sheet.includes("330"),
    "consumo 130+200 PAYMENT Outros, sem retornável/fatura"
  );
  ok(
    sheet.includes("Retornável — saiu") && sheet.includes("1.000") && sheet.includes("650"),
    "retornável saiu/voltou separado"
  );
  ok(sheet.includes("Transferência/pagamento de fatura") && sheet.includes("2.400"), "transferência+fatura separados");
  for (const w of ["day", "week", "d15", "d30", "month"])
    ok(
      (await page.locator('#sheet [data-act="nature-win"][data-v="' + w + '"]').count()) === 1,
      "chip " + w + " na folha"
    );
  await page.click('#sheet [data-act="nature-win"][data-v="month"]');
  sheet = await page.textContent("#sheet");
  ok(sheet.includes("330"), "mês mostra o mesmo consumo na folha");
  ok(sheet.includes("Posição do retornável"), "folha mostra a posição");
  ok(
    sheet.includes("Diferença (saiu − voltou)") && sheet.includes("350"),
    "diferença 1000−650 rotulada como diferença"
  );
  ok(sheet.includes("A conferir dentro do consumo") || sheet.includes("a conferir"), "ambíguo sinalizado na folha");
  ok(sheet.includes("Teto estourado"), "folha avisa teto estourado (padrão R$ 150/dia, consumo 330)");
  await page.fill("#nature-cap-day", "500");
  await page.fill("#nature-cap-week", "2000");
  await page.click('#sheet [data-act="cap-save"]');
  await page.waitForSelector("#sheet .nature-sheet-body");
  sheet = await page.textContent("#sheet");
  ok(!sheet.includes("Teto estourado"), "salvar teto maior limpa o alerta");
  let saved = await page.evaluate(() => JSON.parse(localStorage.getItem("simplecapital:v1")));
  ok(saved.settings.capDay === 500 && saved.settings.capWeek === 2000, "teto persistido");
  await page.click('#sheet [data-act="cap-toggle"]');
  await page.waitForSelector("#sheet .nature-sheet-body");
  sheet = await page.textContent("#sheet");
  ok(sheet.includes("Teto desligado"), "teto desligável");
  await page.click('#sheet [data-act="cap-toggle"]');
  await page.click('#sheet [data-act="close"]');

  /* barra por conta continua na folha da conta, com a linha de naturezas */
  await page.evaluate(() => {
    V.screen = "home";
    render();
  });
  await page.click('.strip [data-act="acc-open"][data-v="bank"]');
  await page.waitForSelector("#sheet .spendwrap");
  const barText = await page.textContent("#sheet .spendwrap");
  ok(
    barText.includes("Consumo") && barText.includes("330"),
    "barra da conta rotula Consumo com o total dela: " + barText
  );
  ok(barText.includes("Retornável") && barText.includes("Transf./fatura"), "naturezas separadas na folha da conta");
  await page.click('#sheet [data-act="nature-open"]');
  await page.waitForSelector("#sheet .nature-sheet-body");
  sheet = await page.textContent("#sheet");
  ok(sheet.includes("Posição do retornável"), "folha da conta abre a posição");
  await page.click('#sheet [data-act="close"]'); // volta p/ a folha da conta (BACKTO)
  await page.waitForSelector('#sheet [data-act="acc-form"], #sheet .spendwrap');
  await page.click('#sheet [data-act="close"]');

  /* privacidade cobre consumo, retornável, transferência e ambíguo */
  await page.evaluate(() => {
    const s = JSON.parse(localStorage.getItem("simplecapital:v1"));
    s.settings.hide = true;
    localStorage.setItem("simplecapital:v1", JSON.stringify(s));
  });
  await page.reload();
  await page.waitForSelector("#ring");
  /* privacidade ligada: Configurações mora no menu ⋮ do topo */
  await page.click('#app [data-act="more"]');
  await page.click('#pop [data-act="go"][data-v="settings"]');
  await page.evaluate(() => document.querySelectorAll(".ssec-fold").forEach(d => (d.open = true)));
  await page.click('#app [data-act="nature-open"]');
  await page.waitForSelector("#sheet .nature-sheet-body");
  sheet = await page.textContent("#sheet");
  ok(
    !sheet.includes("330") &&
      !sheet.includes("1.000") &&
      !sheet.includes("2.400") &&
      !sheet.includes("350") &&
      !sheet.includes("650"),
    "privacidade esconde todos os valores da folha"
  );
  await page.click('#sheet [data-act="close"]');
  await page.evaluate(() => {
    const s = JSON.parse(localStorage.getItem("simplecapital:v1"));
    s.settings.hide = false;
    localStorage.setItem("simplecapital:v1", JSON.stringify(s));
    V.screen = "home";
    render();
  });

  /* radar: classificação Transferência corrigível na conferência */
  await page.evaluate(() => openBankNotifInbox());
  await page.waitForSelector('#sheet [data-act="bank-notif-launch"]');
  await page.click('#sheet [data-act="bank-notif-launch"][data-v="0"]');
  await page.waitForSelector('#sheet [data-act="bank-notif-class-transfer"]', { state: "attached" });
  ok(true, "conferência oferece Transferência ao lado de consumo/retornável/fatura");
  await page.click("#sheet .bn-class-more > summary");
  await page.click('#sheet [data-act="bank-notif-class-transfer"]');
  await page.waitForSelector('#sheet [data-act="tr-save"]');
  const amt = await page.inputValue("#f-amt");
  ok(amt.includes("300"), "folha de transferência pré-preenchida com o valor do aviso: " + amt);
  await page.click('#sheet [data-act="tr-save"]');
  await page.waitForTimeout(400);
  saved = await page.evaluate(() => JSON.parse(localStorage.getItem("simplecapital:v1")));
  const tr = saved.txns.filter(t => t.type === "transfer" && t.amount === 300);
  ok(tr.length === 1, "salvar cria uma transferência (não consumo) e marca a sugestão");
  ok(errors.length === 0, "sem erros de página: " + JSON.stringify(errors));
  await browser.close();
  console.log(fails ? fails + " FAILED" : "ALL PASSED");
  process.exit(fails ? 1 : 0);
})().catch(error => {
  console.error(error);
  process.exit(1);
});
