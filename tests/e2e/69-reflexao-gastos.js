const { chromium, appUrl, launchOptions } = require("./harness");

let fails = 0;
const ok = (condition, message) => {
  console.log((condition ? "PASS " : "FAIL ") + message);
  if (!condition) fails++;
};

/* Reflexão de gastos na folha Gastos: veredito determinístico de uma frase +
   top 3 categorias que mais subiram em R$ contra o período anterior
   equivalente (Hoje/7/30 dias e mês; 15 dias fica só no total da inicial).
   Nada novo na home; a janela comparada vai escrita com datas, e a barra da
   inicial avisa quando o total dos chips e as categorias da rosca estão em
   janelas diferentes. */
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
    const exp = (id, amount, daysAgo, cat, extra) => ({
      id,
      type: "expense",
      amount,
      date: shift(manaus, -daysAgo),
      account: "bank",
      cat,
      note: "",
      ts: Number(id.slice(1)),
      ...extra,
    });
    localStorage.setItem(
      "simplecapital:v1",
      JSON.stringify({
        v: 8,
        settings: { cur: "BRL", lastCheck: deviceKey, spendWin: "week" },
        accounts: [{ id: "bank", name: "Conta principal", type: "bank", currency: "BRL", opening: 5000 }],
        txns: [
          exp("t1", 420, 0, "food"),
          exp("t2", 300, 8, "food"),
          exp("t3", 80, 0, "fun"),
          exp("t4", 20, 9, "fun"),
          exp("t5", 150, 0, "transport"),
          exp("t6", 200, 10, "transport"),
          exp("t7", 800, 0, "bills", { noSpend: true, note: "Pagamento de fatura" }),
          { id: "t8", type: "transfer", amount: 500, date: manaus, account: "bank", to: "bank", note: "", ts: 8 },
        ],
        loans: [],
        plans: [],
        assets: [],
      })
    );
  });
  await page.reload();

  /* home: nada novo, mas a barra avisa que total (7 dias) e rosca (período do
     topo) estão em janelas diferentes */
  const barLabel = await page.getAttribute("#app .spendbar .spendnote", "aria-label");
  ok(
    barLabel && barLabel.includes("7 dias") && barLabel.includes("categorias da rosca"),
    "barra da inicial avisa as duas janelas: " + barLabel
  );
  ok(
    (await page.textContent("#app .spendbar .spendnote")).includes("≠"),
    "aviso visual na linha do total, sem bloco novo"
  );
  await page.click("#app .spendbar .spendnote");
  ok((await page.textContent(".snack")).includes("categorias da rosca"), "tocar no ≠ explica as duas janelas");
  ok((await page.locator("#app .smref").count()) === 0, "reflexão não aparece na home");

  await page.evaluate(() => summarySheet());
  await page.waitForSelector("#sheet .smref");
  const verdict = await page.textContent("#sheet .smref-verdict");
  ok(
    verdict.includes("a mais que nos 7 dias anteriores") && verdict.includes("+25%"),
    "veredito da semana com variação: " + verdict.trim()
  );
  ok(verdict.includes("130") && verdict.includes("120"), "veredito traz R$ da alta e de quem puxou: " + verdict.trim());
  const range = await page.textContent("#sheet .smref-range");
  ok(
    range.includes("Comparando") && range.includes("650") && range.includes("520"),
    "janela comparada escrita: " + range.trim()
  );
  const rows = await page.locator("#sheet .smref-row").allTextContents();
  ok(rows.length === 2, "só quem subiu entra (2 categorias): " + rows.length);
  ok(rows[0].includes("+") && rows[0].includes("120"), "maior alta em R$ primeiro: " + rows[0].replace(/\s+/g, " "));
  ok(
    (await page.locator('#sheet .smref [data-act="sm-reflect"]').count()) === 4,
    "chips Hoje/7/30/Mês, sem 15 dias na reflexão"
  );

  /* trocar para Hoje: sem gasto ontem neste cenário, veredito sem base */
  await page.click('#sheet .smref [data-act="sm-reflect"][data-v="day"]');
  const dayVerdict = await page.textContent("#sheet .smref-verdict");
  ok(dayVerdict.includes("Sem base de comparação"), "hoje sem ontem: " + dayVerdict.trim());
  ok(
    (await page.getAttribute('#sheet .smref [data-act="sm-reflect"][data-v="day"]', "aria-pressed")) === "true",
    "chip Hoje marcado"
  );

  /* 30 dias: neste cenário tudo caiu dentro dos 30, então não há base anterior
     — o veredito tem que mudar de verdade, não ficar o de Hoje */
  await page.click('#sheet .smref [data-act="sm-reflect"][data-v="d30"]');
  const d30Verdict = await page.textContent("#sheet .smref-verdict");
  const d30Range = await page.textContent("#sheet .smref-range");
  ok(
    d30Verdict.includes("Sem base de comparação") && d30Range.includes("1.170"),
    "30 dias soma as duas semanas e não tem base: " + d30Range.trim()
  );
  ok(
    (await page.getAttribute('#sheet .smref [data-act="sm-reflect"][data-v="d30"]', "aria-pressed")) === "true",
    "chip 30 dias marcado"
  );
  await page.click('#sheet .smref [data-act="sm-reflect"][data-v="month"]');
  const monthRange = await page.textContent("#sheet .smref-range");
  ok(
    monthRange.includes("Comparando") && monthRange !== d30Range,
    "mês troca a janela comparada: " + monthRange.trim()
  );

  /* aba Ano também carrega a reflexão (janela própria, rotulada) */
  await page.click('#sheet [data-act="sm-mode"][data-v="y"]');
  ok((await page.locator("#sheet .smref").count()) === 1, "reflexão presente na aba Ano");

  ok(errors.length === 0, "sem erros de página: " + JSON.stringify(errors));
  await browser.close();
  console.log(fails ? fails + " FAILED" : "ALL PASSED");
  process.exit(fails ? 1 : 0);
})().catch(error => {
  console.error(error);
  process.exit(1);
});
