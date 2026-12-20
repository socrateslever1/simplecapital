// Bug da categoria da rosca (19/12/2026, print do Sócrates): abrir uma categoria da inicial abre a
// folha de gasto e o teclado encolhe a janela; um redesenho nesse meio (uma sincronização chegando)
// encolhia a rosca atrás da folha para a altura do teclado e ligava o homecompact. O teclado fechava
// com a folha ainda aberta (o resize não redesenha com folha aberta) e fechar a folha não redesenhava:
// a inicial ficava com a rosca pequena, compactada e um vazio enorme no meio. A inicial atrás da folha
// agora fica desenhada para a altura cheia (HOME_FULL_H), e fechar a folha com a altura mudada de
// verdade redesenha.
const { chromium, appUrl, launchOptions } = require("./harness");
let fails = 0;
const ok = (c, m) => {
  console.log((c ? "PASS " : "FAIL ") + m);
  if (!c) fails++;
};
(async () => {
  const browser = await chromium.launch(launchOptions);
  const errors = [];
  const ctx = await browser.newContext({ viewport: { width: 412, height: 915 }, locale: "pt-BR", uiLang: "pt-BR" });
  await ctx.addInitScript(() => {
    window.Android = { getColors: () => null, setBars() {} };
  });
  const page = await ctx.newPage();
  page.on("pageerror", e => errors.push(e.message));
  await page.goto(appUrl);
  await page.evaluate(() => {
    S = blank();
    S.settings.cur = "BRL";
    S.settings.lastCheck = today();
    S.settings.donut = "both";
    for (let i = 0; i < 6; i++)
      S.accounts.push({
        id: "a" + i,
        name: "Bank " + i,
        type: i < 2 ? "card" : "bank",
        currency: "BRL",
        opening: 5000 - i * 100,
        archived: false,
        limit: 10000,
      });
    S.cats
      .filter(c => c.kind === "out")
      .slice(0, 10)
      .forEach((c, i) => {
        for (let j = 0; j < 8; j++)
          S.txns.push({
            id: "e" + i + "-" + j,
            ts: i * 10 + j + 1,
            date: today(),
            type: "expense",
            amount: 50 + i * 37 + j,
            account: "a2",
            cat: c.id,
            note: "",
          });
      });
    save();
    render();
  });
  await page.waitForTimeout(300);
  const home = () =>
    page.evaluate(() => {
      const r = document.querySelector("#ring").getBoundingClientRect(),
        b = document.querySelector(".balbar").getBoundingClientRect(),
        f = document.querySelector(".fabs").getBoundingClientRect();
      return {
        ringH: Math.round(r.height),
        gap: Math.round(f.top - b.bottom),
        compact: document.body.classList.contains("homecompact"),
        sheet: !!document.querySelector("#sheet").innerHTML,
      };
    });
  const before = await home();
  ok(before.ringH > 300 && !before.compact, "inicial cheia: rosca grande, sem compactar " + JSON.stringify(before));

  // abre uma categoria da rosca: folha de gasto com a categoria escolhida
  await page.locator("#ring .rt").first().click();
  await page.waitForTimeout(400);
  ok((await home()).sheet, "categoria abre a folha de gasto");

  // teclado abre (janela encolhe) e uma sincronização redesenha a inicial atrás da folha
  await page.setViewportSize({ width: 412, height: 520 });
  await page.waitForTimeout(300);
  await page.evaluate(() => render());
  await page.waitForTimeout(300);
  const during = await home();
  ok(
    during.ringH === before.ringH && !during.compact,
    "redesenho com teclado aberto não encolhe a rosca " + JSON.stringify(during)
  );

  // teclado fecha com a folha ainda aberta, depois a folha fecha: a inicial volta como estava
  await page.setViewportSize({ width: 412, height: 915 });
  await page.waitForTimeout(400);
  await page.locator("#sheet [data-act='close']").first().click();
  await page.waitForTimeout(500);
  const after = await home();
  ok(!after.sheet, "folha fechou");
  ok(
    after.ringH === before.ringH && !after.compact && after.gap === before.gap,
    "inicial como estava, sem vazio enorme " + JSON.stringify(after)
  );
  ok(!errors.length, "sem erros de página " + errors.join("; "));
  await browser.close();
  process.exitCode = fails ? 1 : 0;
})().catch(e => {
  console.error(e);
  process.exitCode = 1;
});
