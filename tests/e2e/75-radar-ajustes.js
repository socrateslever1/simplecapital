// Ajustes do radar (23/12/2026, paridade CapitalFlow × SimpleCapital):
// folha automática ligável, checkboxes de bancos/apps na configuração da
// seção (notificações primeiro), persistência + histórico com estado após
// ignorar/sair, direção trocável, classificação de pagamento de fatura
// (folha oficial pré-preenchida, sem baixar de verdade) e recebimento de
// cliente pré-sugerido pelo nome do pagador (sem receber de verdade).
const { chromium, appUrl, launchOptions, outDir } = require("./harness");
outDir("75-radar-ajustes");
let fails = 0;
const ok = (c, m) => {
  console.log((c ? "PASS " : "FAIL ") + m);
  if (!c) fails++;
};
const settle = page => page.waitForTimeout(300);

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
      bankNotificationPreview(banks) {
        window.__banksAsked = JSON.parse(banks);
        const selected = new Set(window.__banksAsked);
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
  await page.evaluate(() => {
    const now = Date.now();
    localStorage.setItem(
      "simplecapital:v1",
      JSON.stringify({
        v: 8,
        settings: {
          cur: "BRL",
          remind: { daily: false, time: "21:00", dues: false, dueTime: "09:00", check: false },
        },
        accounts: [
          { id: "cf-acc-nu", name: "Nubank", type: "bank", currency: "BRL", opening: 3000 },
          { id: "cf-acc-br", name: "Bradesco", type: "bank", currency: "BRL", opening: 8000 },
          { id: "cf-card-br", name: "Bradesco final 5555", type: "card", currency: "BRL", opening: 0 },
        ],
        txns: [],
        loans: [
          {
            id: "cf-loan-elke",
            kind: "lend",
            person: "Elke Dias Costa",
            account: "cf-acc-nu",
            date: "2026-12-01",
            status: "open",
          },
        ],
        plans: [],
        assets: [],
      })
    );
    localStorage.setItem("sc_supabase_session", JSON.stringify({ access_token: "teste", user: { id: "u1" } }));
    localStorage.setItem(
      "sc_cf_cards_meta",
      JSON.stringify({
        "cf-card-br": {
          status: "ACTIVE",
          last4: "5555",
          invoice: {
            amount: 1234.56,
            dueMonth: "2027-01",
            dueDate: "2027-01-03",
            cycles: [{ dueMonth: "2027-01", amount: 1234.56, dueDate: "2027-01-03", closed: true }],
          },
        },
      })
    );
    localStorage.setItem(
      "__items",
      JSON.stringify([
        { bank: "bradesco", kind: "Pagamento", cents: 123456, merchant: "", cardLast4: "", at: now - 60000 },
        {
          bank: "nubank",
          kind: "Pix recebido",
          cents: 20000,
          merchant: "Elke Dias Costa",
          cardLast4: "",
          at: now - 120000,
        },
        { bank: "nubank", kind: "Pix recebido", cents: 3093, merchant: "Loja", cardLast4: "", at: now - 180000 },
      ])
    );
  });
  await page.reload();
  await settle(page);
  let text = await page.textContent("#sheet");
  ok(text.includes("Possíveis gastos e ganhos"), "folha automática ligada por padrão");
  await page.click('#sheet [data-act="bank-notif-auto-later"]');
  await settle(page);

  /* ---- caixa única: notificações primeiro, configuração depois ---- */
  await page.evaluate(() => openBankNotifInbox());
  await settle(page);
  text = await page.textContent("#sheet");
  ok(text.indexOf("Para conferir") < text.indexOf("Configuração das notificações"), "notificações primeiro");
  ok(text.includes("Pendente"), "estado pendente no histórico");
  ok((await page.locator('#sheet [data-act-change="bank-notif-source"]').count()) === 12, "checkboxes das 12 fontes");
  ok(
    (await page.locator('#sheet [data-act="bank-notif-auto-toggle"][aria-checked="true"]').count()) === 1,
    "toggle da folha automática ligado"
  );

  /* ---- classificação de fatura: valor casa com a fatura do mesmo banco ---- */
  ok(text.includes("Pagamento de fatura"), "classificação de pagamento de fatura");
  ok((await page.locator('#sheet [data-act="bank-notif-invoice"]').count()) === 1, "baixar fatura oferecido");
  await page.click('#sheet [data-act="bank-notif-invoice"][data-v="0"]');
  await settle(page);
  ok((await page.inputValue("#pg-amt")) === "1234.56", "folha de fatura com valor do aviso");
  ok(
    (await page.getAttribute('#sheet [data-act="cf-pay-acc"][data-v="cf-acc-br"]', "aria-pressed")) === "true",
    "conta do banco do aviso pré-selecionada p/ baixar"
  );
  ok((await page.evaluate(() => S.txns.length)) === 0, "abrir a baixa não cria despesa nem baixa sozinho");
  await page.evaluate(() => closeSheet());
  await settle(page);

  /* ---- recebimento de cliente pré-sugerido pelo pagador ---- */
  await page.evaluate(() => openBankNotifInbox());
  await settle(page);
  text = await page.textContent("#sheet");
  ok(text.includes("Cliente: Elke Dias Costa"), "cliente pré-sugerido pelo nome do pagador");
  await page.click('#sheet [data-act="bank-notif-client"][data-v="1"]');
  await settle(page);
  text = await page.textContent("#sheet");
  ok(text.includes("Elke Costa"), "folha de recebimento do cliente abre");
  ok((await page.inputValue("#rc-amt")) === "200", "valor do Pix pré-preenchido no recebimento");
  await page.evaluate(() => closeSheet());
  await settle(page);

  /* ---- direção trocável: Pix que era pagamento ---- */
  await page.evaluate(() => openBankNotifInbox());
  await settle(page);
  await page.click('#sheet [data-act="bank-notif-flip"][data-v="2"]');
  await settle(page);
  await page.click('#sheet [data-act="bank-notif-launch"][data-v="2"]');
  await settle(page);
  ok((await page.inputValue("#f-amt")) === "30.93", "lançamento invertido abre com o valor");
  ok((await page.evaluate(() => F && F.type)) === "expense", "direção invertida vira pagamento (despesa), não receita");
  await page.evaluate(() => closeSheet());
  await settle(page);

  /* ---- ignorar não apaga: histórico com estado, lançar depois ---- */
  await page.evaluate(() => openBankNotifInbox());
  await settle(page);
  await page.click('#sheet [data-act="bank-notif-ignore"][data-v="2"]');
  await settle(page);
  text = await page.textContent("#sheet");
  ok(text.includes("Histórico de notificações"), "histórico consultável na caixa");
  ok(text.includes("Ignorada"), "estado ignorada registrado");
  /* bandeja esvazia (saiu do app): o histórico continua lá */
  await page.evaluate(() => localStorage.setItem("__items", "[]"));
  await page.reload();
  await settle(page);
  ok(
    (await page.evaluate(() => document.querySelector("#sheet").innerHTML)) === "",
    "sem pendente novo, folha automática não abre"
  );
  await page.evaluate(() => openBankNotifInbox());
  await settle(page);
  text = await page.textContent("#sheet");
  ok(text.includes("Elke Dias Costa") && text.includes("Ignorada"), "notificações persistem após sair da bandeja");
  ok((await page.locator('#sheet [data-act="bank-notif-launch"]').count()) >= 3, "histórico permite lançar depois");

  /* ---- folha automática desligável + fonte desmarcada ---- */
  await page.click('#sheet [data-act="bank-notif-auto-toggle"]');
  await settle(page);
  ok((await page.evaluate(() => S.settings.bankNotifAuto)) === false, "folha automática desligada nas configurações");
  await page.evaluate(() => {
    const items = JSON.parse(localStorage.getItem("__items") || "[]");
    items.push({ bank: "uber", kind: "Corrida", cents: 1500, merchant: "", cardLast4: "", at: Date.now() });
    localStorage.setItem("__items", JSON.stringify(items));
  });
  await page.reload();
  await settle(page);
  ok(
    (await page.evaluate(() => document.querySelector("#sheet").innerHTML)) === "",
    "desligada, sugestão nova não sobe sozinha"
  );
  await page.evaluate(() => openBankNotifInbox());
  await settle(page);
  await page.uncheck('#sheet [data-act-change="bank-notif-source"][data-v="uber"]');
  await settle(page);
  const asked = await page.evaluate(() => window.__banksAsked);
  ok(!asked.includes("uber") && asked.includes("nubank"), "fonte desmarcada sai da consulta");
  ok(errors.length === 0, "sem erros de página: " + JSON.stringify(errors));
  await browser.close();
  console.log(fails ? fails + " FAILED" : "ALL PASSED");
  process.exit(fails ? 1 : 0);
})().catch(error => {
  console.error(error);
  process.exit(1);
});
