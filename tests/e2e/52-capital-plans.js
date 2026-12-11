const { chromium, appUrl, launchOptions } = require("./harness");

let fails = 0;
const ok = (condition, message) => {
  console.log((condition ? "PASS " : "FAIL ") + message);
  if (!condition) fails++;
};

(async () => {
  const browser = await chromium.launch(launchOptions);
  const context = await browser.newContext({ viewport: { width: 900, height: 900 }, locale: "pt-BR" });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  await page.goto(appUrl);
  const date = await page.evaluate(() => {
    const d = new Date();
    return (
      d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0")
    );
  });
  await page.evaluate(
    ({ date }) =>
      localStorage.setItem(
        "simplecapital:v1",
        JSON.stringify({
          v: 8,
          settings: { cur: "BRL", lastCheck: date },
          accounts: [
            { id: "bank", name: "Conta principal", type: "bank", currency: "BRL", opening: 1000 },
            { id: "card", name: "Cartão", type: "card", currency: "BRL", opening: 0 },
          ],
          txns: [],
          loans: [],
          plans: [
            {
              id: "plan-salary",
              kind: "income",
              title: "Salário",
              amount: 3200,
              account: "bank",
              category: "income",
              start: date,
              cadence: "MONTHLY",
              count: 0,
              nextDate: date,
              active: true,
              generated: [],
            },
          ],
          assets: [],
        })
      ),
    { date }
  );
  await page.reload();
  const state = () => page.evaluate(() => JSON.parse(localStorage.getItem("simplecapital:v1")));
  let saved = await state();
  ok(saved.txns.length === 0, "previsão não modifica saldo automaticamente");
  await page.click('[data-act="side-tab"][data-v="capital"]');
  ok((await page.textContent("#app")).includes("Salário"), "planejamento aparece na aba Planejado");
  page.on("dialog", dialog => dialog.accept());
  await page.click('[data-act="capital-confirm"][data-v="plan-salary"]');
  saved = await state();
  ok(saved.txns.length === 1, "confirmação registra a ocorrência");
  await page.reload();
  saved = await state();
  ok(
    saved.txns.filter(t => t.id === "plan-salary:" + t.date).length === 1,
    "recarregar não duplica a ocorrência " + JSON.stringify(saved.txns)
  );
  ok(errors.length === 0, "sem erros de página: " + JSON.stringify(errors));
  await browser.close();
  console.log(fails ? fails + " FAILED" : "ALL PASSED");
  process.exit(fails ? 1 : 0);
})().catch(error => {
  console.error(error);
  process.exit(1);
});
