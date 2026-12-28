// Folha automática de sugestões (pedido do Sócrates, 23/12/2026, print da
// folha Conferir saldos): ao abrir na inicial, sem folha/pop aberta e só com a
// ponte Android, sugestões novas de gasto/ganho sobem sozinhas no estilo da
// conferência — veredito, confirmar/vincular/ignorar por item e "Ignorar
// tudo" — com prioridade sobre a Conferir saldos (ela vem ao fechar, sem
// empilhar). Dispensar sem tratar não importuna de novo no mesmo dia
// (America/Manaus) para os mesmos itens; item novo depois pode subir.
// Tratado/ignorado não reaparece. Nada lança sozinho.
const { chromium, appUrl, launchOptions, outDir } = require("./harness");
outDir("73-folha-automatica-sugestoes");
let fails = 0;
const ok = (c, m) => {
  console.log((c ? "PASS " : "FAIL ") + m);
  if (!c) fails++;
};
const settle = page => page.waitForTimeout(300);
const manausToday = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Manaus" }).format(new Date());

(async () => {
  const browser = await chromium.launch(launchOptions);
  const ctx = await browser.newContext({ viewport: { width: 393, height: 852 }, locale: "pt-BR", uiLang: "pt-BR" });
  /* ponte Android desde antes da abertura, como no aparelho: os avisos vêm de
     __items (o teste troca a bandeja entre aberturas) */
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
          allowed: localStorage.getItem("__allowed") !== "0",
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
  await page.evaluate(day => {
    const now = Date.now();
    localStorage.setItem(
      "simplecapital:v1",
      JSON.stringify({
        v: 8,
        settings: {
          cur: "BRL",
          /* conferência devida a qualquer hora: a folha automática tem que
             subir antes dela, e ela só aparece ao fechar a automática */
          remind: { daily: false, time: "21:00", dues: false, dueTime: "09:00", check: true, checkTime: "00:00" },
        },
        accounts: [
          { id: "accnu", name: "Nubank", type: "bank", currency: "BRL", opening: 2000 },
          { id: "cardbr", name: "Bradesco final 5555", type: "card", currency: "BRL", opening: 0 },
        ],
        txns: [
          {
            id: "cf-exp-1",
            type: "expense",
            amount: 200,
            account: "cardbr",
            cat: "shopping",
            date: day,
            payee: "AMAZON BR",
            note: "AMAZON BR (notificação bancária)",
            ts: now - 30 * 60000,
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
        { bank: "bradesco", kind: "Compra", cents: 20000, merchant: "AMAZON BR", cardLast4: "5555", at: now - 60000 },
        { bank: "uber", kind: "Corrida", cents: 2345, merchant: "", cardLast4: "", at: now - 120000 },
        { bank: "nubank", kind: "Pix recebido", cents: 50000, merchant: "Cliente", cardLast4: "", at: now - 180000 },
      ])
    );
  }, manausToday);

  /* ---- abertura: a folha automática sobe sozinha, antes da conferência ---- */
  await page.reload();
  await settle(page);
  let text = await page.textContent("#sheet");
  ok(text.includes("Possíveis gastos e ganhos"), "folha automática abre sozinha na inicial");
  ok((await page.locator('#sheet [data-act="check-ok"]').count()) === 0, "conferência não empilha por cima");
  ok((await page.locator('#sheet [data-act="bank-notif-launch"]').count()) === 3, "três sugestões listadas");
  ok(text.includes("Já existe lançamento igual"), "veredito exato na folha automática");
  ok(!text.includes("Novo") && !text.includes("Pendente"), "folha automática sem selo NOVO/PENDENTE");
  ok((await page.locator('#sheet [data-act="bank-notif-link"]').count()) === 1, "vincular oferecido no casado");
  ok((await page.locator('#sheet [data-act="bank-notif-ignore"]').count()) === 3, "ignorar por item");
  ok((await page.locator('#sheet [data-act="bank-notif-ignore-all"]').count()) === 1, "Ignorar tudo presente");
  ok((await page.evaluate(() => S.txns.length)) === 1, "abrir sozinha não lança nada");

  /* ---- dispensar sem tratar: uma interrupção só (28/12/2026) ---- */
  await page.click('#sheet [data-act="bank-notif-auto-later"]');
  await settle(page);
  text = await page.textContent("#sheet");
  ok(!text.includes("Possíveis gastos e ganhos"), "Agora não fecha a folha automática");
  ok(
    (await page.locator('#sheet [data-act="check-ok"]').count()) === 0,
    "conferência não é a segunda interrupção (fica no sino)"
  );
  await settle(page);
  ok(
    (await page.evaluate(() => document.querySelector("#sheet").innerHTML)) === "",
    "sem folha após fechar a conferência"
  );

  /* ---- dispensada hoje: não volta para os mesmos itens, nem reabrindo ---- */
  ok((await page.evaluate(() => maybeOpenHomeSheets())) === false, "mesmos itens não importunam de novo no dia");
  await page.reload();
  await settle(page);
  ok(
    !(await page.textContent("#sheet")).includes("Possíveis gastos e ganhos"),
    "reabrir no mesmo dia não mostra as sugestões de novo"
  );
  if (await page.locator('#sheet [data-act="check-close"]').count())
    await page.click('#sheet [data-act="check-close"]'); // conferência: a interrupção desta abertura
  await settle(page);

  /* ---- item novo depois pode subir, sozinho na lista ---- */
  await page.evaluate(() => {
    const items = JSON.parse(localStorage.getItem("__items"));
    items.push({ bank: "99", kind: "Corrida", cents: 1890, merchant: "", cardLast4: "", at: Date.now() });
    localStorage.setItem("__items", JSON.stringify(items));
  });
  await page.reload();
  await settle(page);
  text = await page.textContent("#sheet");
  ok(text.includes("Possíveis gastos e ganhos"), "item novo sobe sozinho depois da dispensa");
  ok((await page.locator('#sheet [data-act="bank-notif-launch"]').count()) === 1, "só o item novo é listado");
  ok(!text.includes("AMAZON BR"), "dispensado de hoje não volta junto");

  /* ---- Ignorar tudo: marca tratado e não reaparece ---- */
  await page.click('#sheet [data-act="bank-notif-ignore-all"]');
  await settle(page);
  ok((await page.evaluate(() => document.querySelector("#sheet").innerHTML)) === "", "Ignorar tudo fecha a folha");
  ok((await page.evaluate(() => S.txns.length)) === 1, "Ignorar tudo não lança nada");
  await page.reload();
  await settle(page);
  ok(!(await page.textContent("#sheet")).includes("Possíveis gastos e ganhos"), "ignorado não reaparece ao reabrir");
  if (await page.locator('#sheet [data-act="check-close"]').count())
    await page.click('#sheet [data-act="check-close"]');
  await settle(page);

  /* ---- confirmar pré-preenchido; ao tratar o último, a conferência assume ---- */
  await page.evaluate(() => {
    const items = JSON.parse(localStorage.getItem("__items"));
    items.push({
      bank: "samsungpay",
      kind: "Compra",
      cents: 8990,
      merchant: "MERCADO LIVRE",
      cardLast4: "5555",
      at: Date.now(),
    });
    localStorage.setItem("__items", JSON.stringify(items));
  });
  await page.reload();
  await settle(page);
  ok((await page.locator('#sheet [data-act="bank-notif-launch"]').count()) === 1, "sugestão nova do Samsung Pay sobe");
  await page.click('#sheet [data-act="bank-notif-launch"]');
  await settle(page);
  ok((await page.inputValue("#f-amt")) === "89.90", "confirmar abre pré-preenchido");
  ok((await page.evaluate(() => S.txns.length)) === 1, "confirmar ainda não grava");
  ok((await page.evaluate(() => F.cat)) === "shopping", "categoria provável pré-selecionada (Mercado Livre)");
  await page.click('#sheet [data-act="tx-save"]');
  await settle(page);
  ok((await page.evaluate(() => S.txns.length)) === 2, "salvar grava uma vez");
  ok(
    (await page.locator('#sheet [data-act="check-ok"]').count()) === 0,
    "tratado o último, conferência não é a segunda interrupção"
  );

  /* ---- não abre sobre outra folha nem sobre pop ---- */
  await page.evaluate(() => {
    const items = JSON.parse(localStorage.getItem("__items"));
    items.push({ bank: "uber", kind: "Corrida", cents: 1000, merchant: "", cardLast4: "", at: Date.now() });
    localStorage.setItem("__items", JSON.stringify(items));
    openBankNotifInbox();
  });
  await settle(page);
  ok((await page.evaluate(() => maybeOpenHomeSheets())) === false, "não abre sobre a caixa única aberta");
  ok((await page.textContent("#sheet")).includes("Sugestões de notificações"), "folha aberta continua a mesma");
  await page.evaluate(() => closeSheet());
  await settle(page);
  await page.reload(); // nova abertura
  await settle(page);
  ok(
    (await page.textContent("#sheet")).includes("Possíveis gastos e ganhos"),
    "nova abertura, a automática pode subir"
  );
  ok((await page.locator('#sheet [data-act="bank-notif-launch"]').count()) === 1, "só a corrida nova na lista");
  await page.click('#sheet [data-act="bank-notif-ignore"]');
  await settle(page);
  ok((await page.evaluate(() => document.querySelector("#sheet").innerHTML)) === "", "ignorar o último fecha a folha");

  await page.evaluate(() => {
    const items = JSON.parse(localStorage.getItem("__items"));
    items.push({
      bank: "nubank",
      kind: "Pix enviado",
      cents: 4250,
      merchant: "Padaria",
      cardLast4: "",
      at: Date.now(),
    });
    localStorage.setItem("__items", JSON.stringify(items));
    askDialog("Teste", "pop aberto", "OK", () => {});
  });
  await settle(page);
  ok((await page.evaluate(() => maybeOpenHomeSheets())) === false, "não abre sobre pop aberto");
  await page.evaluate(() => closePop());
  await settle(page);

  /* ---- sem autorização do Android, folha automática não pede nada ---- */
  await page.evaluate(() => localStorage.setItem("__allowed", "0"));
  ok((await page.evaluate(() => maybeOpenHomeSheets())) === false, "sem autorização não abre folha automática");
  await page.evaluate(() => localStorage.removeItem("__allowed"));
  await page.reload(); // nova abertura, com autorização
  await settle(page);
  ok((await page.textContent("#sheet")).includes("Possíveis gastos e ganhos"), "com autorização volta a subir");
  await page.click('#sheet [data-act="close"]');
  await settle(page);
  ok((await page.evaluate(() => maybeOpenHomeSheets())) === false, "dispensar pelo ✕ também vale para o dia");
  ok(errors.length === 0, "sem erros de página: " + JSON.stringify(errors));
  await ctx.close();

  /* ---- sem a ponte Android (navegador/web): nunca abre ---- */
  const ctx2 = await browser.newContext({ viewport: { width: 393, height: 852 }, locale: "pt-BR", uiLang: "pt-BR" });
  const page2 = await ctx2.newPage();
  const errors2 = [];
  page2.on("pageerror", e => errors2.push(e.message));
  await page2.goto(appUrl);
  await page2.evaluate(() => {
    localStorage.setItem(
      "simplecapital:v1",
      JSON.stringify({
        v: 8,
        settings: { cur: "BRL", remind: { daily: false, time: "21:00", dues: false, dueTime: "09:00", check: false } },
        accounts: [{ id: "accnu", name: "Nubank", type: "bank", currency: "BRL", opening: 2000 }],
        txns: [],
        loans: [],
        plans: [],
        assets: [],
      })
    );
    localStorage.setItem(
      "__items",
      JSON.stringify([{ bank: "uber", kind: "Corrida", cents: 2345, merchant: "", cardLast4: "", at: Date.now() }])
    );
  });
  await page2.reload();
  await settle(page2);
  ok(
    (await page2.evaluate(() => document.querySelector("#sheet").innerHTML)) === "",
    "sem bridge nenhuma folha automática abre"
  );
  ok((await page2.evaluate(() => maybeOpenBankNotifAuto())) === false, "sem bridge a abertura automática é recusada");
  ok(errors2.length === 0, "sem erros de página sem bridge: " + JSON.stringify(errors2));
  await browser.close();
  console.log(fails ? fails + " FAILED" : "ALL PASSED");
  process.exit(fails ? 1 : 0);
})().catch(error => {
  console.error(error);
  process.exit(1);
});
