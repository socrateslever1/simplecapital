const { chromium, appUrl, launchOptions } = require("./harness");

let fails = 0;
const ok = (condition, message) => {
  console.log((condition ? "PASS " : "FAIL ") + message);
  if (!condition) fails++;
};

/* Consumo por janela (Hoje|7 dias|15 dias|30 dias/Mês) dentro de cada
   conta/cartão — na inicial o bloco saiu (25/12/2026: espremia o círculo de
   categorias) e o Cofrinho foi para a Carteira. Guardar/retirar é reserva,
   sem lançamento novo e sem mudar saldo. Pagamento de fatura (noSpend) e
   transferência entre contas próprias não contam como gasto. */
(async () => {
  const browser = await chromium.launch(launchOptions);
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: "pt-BR" });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  await page.goto(appUrl);
  await page.evaluate(() => {
    const manaus = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Manaus" }).format(new Date());
    const shift = (key, days) => {
      const d = new Date(key + "T12:00:00Z");
      d.setUTCDate(d.getUTCDate() + days);
      return d.toISOString().slice(0, 10);
    };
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
        settings: { cur: "BRL", lastCheck: deviceKey },
        accounts: [
          { id: "bank", name: "Conta principal", type: "bank", currency: "BRL", opening: 2000 },
          { id: "card", name: "Cartão", type: "card", currency: "BRL", opening: -300 },
        ],
        txns: [
          { id: "t1", type: "expense", amount: 50, date: manaus, account: "bank", cat: "food", note: "", ts: 1 },
          {
            id: "t2",
            type: "expense",
            amount: 20,
            date: shift(manaus, -6),
            account: "card",
            cat: "food",
            note: "",
            ts: 2,
          },
          {
            id: "t3",
            type: "expense",
            amount: 10,
            date: shift(manaus, -20),
            account: "bank",
            cat: "food",
            note: "",
            ts: 3,
          },
          { id: "t4", type: "transfer", amount: 500, date: manaus, account: "bank", to: "card", note: "", ts: 4 },
          {
            id: "t5",
            type: "expense",
            amount: 800,
            date: manaus,
            account: "bank",
            cat: "bills",
            note: "Pagamento de fatura",
            ts: 5,
            noSpend: true,
          },
        ],
        loans: [],
        plans: [],
        assets: [],
      })
    );
  });
  await page.reload();
  const state = () => page.evaluate(() => JSON.parse(localStorage.getItem("simplecapital:v1")));
  const spendTotal = scope => page.textContent((scope === "sheet" ? "#sheet " : "#app ") + ".spendbar .spendtot");

  ok((await page.locator("#app .spendwrap").count()) === 0, "inicial sem bloco de gastos na frente (27/12/2026)");

  /* Cofrinho na Carteira: criar meta já guardando, guardar mais, retirar */
  await page.click('#nav [data-act="tab"][data-v="liabs"]');
  ok((await page.textContent("#app")).includes("Cofrinho"), "Cofrinho mora na Carteira");
  ok((await page.locator("#app .spendwrap").count()) === 1, "bloco de gastos dentro da Carteira (27/12/2026)");
  await page.evaluate(() =>
    document
      .querySelectorAll(
        "details.ssec-fold,details.wallet-more,details.pres-more,details.ai-more,details.contract-more,details.sm-more"
      )
      .forEach(d => (d.open = true))
  );
  await page.click('#app [data-act="goal-new"]');
  await page.fill("#g-name", "Viagem");
  await page.fill("#g-target", "1000");
  await page.fill("#g-saved", "200");
  await page.click('#sheet [data-act="goal-save"]');
  await page.waitForSelector('#app [data-act="goal-add"]');
  let saved = await state();
  ok(saved.goals.length === 1 && saved.goals[0].saved === 200, "meta criada com guardado inicial");
  ok((await page.textContent("#app")).includes("20%"), "progresso de 20% na meta");
  ok(saved.txns.length === 5, "guardar não cria lançamento (não é gasto)");
  await page.click('#app [data-act="goal-add"]');
  await page.fill("#g-amt", "100");
  await page.click('#sheet [data-act="goal-move-save"]');
  await page.waitForSelector('#app [data-act="goal-take"]');
  saved = await state();
  ok(saved.goals[0].saved === 300, "guardar soma na reserva");
  await page.click('#app [data-act="goal-take"]');
  await page.fill("#g-amt", "50");
  await page.click('#sheet [data-act="goal-move-save"]');
  await page.waitForSelector('#app [data-act="goal-add"]');
  saved = await state();
  ok(saved.goals[0].saved === 250 && saved.txns.length === 5, "retirar libera reserva sem virar receita");
  ok(saved.accounts[0].opening === 2000, "saldo da conta intacto pelo cofrinho");
  await page.click('#nav [data-act="tab"][data-v="home"]');

  /* dentro da conta e do cartão: mesmo filtro, só aquela conta/cartão */
  await page.click('.strip [data-act="acc-open"][data-v="bank"]');
  ok(
    (await spendTotal("sheet")).includes("50"),
    "na conta, semana é só a conta (fatura fora): " + (await spendTotal("sheet"))
  );
  ok((await page.textContent("#sheet")).includes("Cofrinho"), "conta mostra a reserva do cofrinho");
  await page.click('#sheet [data-act="spend-win"][data-v="d30"]');
  ok(
    (await spendTotal("sheet")).includes("60"),
    "30 dias na conta inclui a de 20 dias atrás: " + (await spendTotal("sheet"))
  );
  await page.click('#sheet [data-act="spend-win"][data-v="week"]');
  await page.click('#sheet [data-act="close"]');
  await page.click('.strip [data-act="acc-open"][data-v="card"]');
  ok((await spendTotal("sheet")).includes("20"), "no cartão, semana é só o cartão: " + (await spendTotal("sheet")));
  await page.click('#sheet [data-act="spend-win"][data-v="day"]');
  ok((await spendTotal("sheet")).includes("0"), "no cartão, hoje não houve gasto: " + (await spendTotal("sheet")));
  await page.click('#sheet [data-act="close"]');

  await page.reload();
  saved = await state();
  ok(saved.goals[0].saved === 250, "meta persiste ao reabrir");
  ok(saved.settings.spendWin === "day", "janela escolhida persiste");
  ok(errors.length === 0, "sem erros de página: " + JSON.stringify(errors));
  await browser.close();
  console.log(fails ? fails + " FAILED" : "ALL PASSED");
  process.exit(fails ? 1 : 0);
})().catch(error => {
  console.error(error);
  process.exit(1);
});
