/* Chip de conta compacto (27/12/2026, print do Sócrates do chip
   "RecargaPay R$ 1.820,40" com nome e valor lado a lado):
   "Aqui, acho que dava pra ficar o nome em cima e o valor embaixo.
   Ai diminuia o tamanho do botão". Nome em cima, valor embaixo nos
   chips/cartões de conta (seletor das folhas e fileira da inicial),
   botão mais estreito, sem cortar nome nem valor em 360/393/412px
   e com texto grande (1.3x). */
const { chromium, appUrl, launchOptions, outDir } = require("./harness");
const path = require("path");
const dir = outDir("91-chip-conta-compacto");
let fails = 0;
const ok = (c, m) => {
  console.log((c ? "PASS " : "FAIL ") + m);
  if (!c) fails++;
};

(async () => {
  const browser = await chromium.launch(launchOptions);
  for (const [width, height, scale] of [
    [360, 800, 1],
    [393, 852, 1],
    [412, 915, 1],
    [360, 800, 1.3],
  ]) {
    const ctx = await browser.newContext({
      viewport: { width, height },
      locale: "pt-BR",
      uiLang: "pt-BR",
      colorScheme: "dark",
    });
    await ctx.addInitScript(s => {
      window.Android = {
        getColors: () => null,
        fontScale: () => s,
        setBars() {},
        setWidget() {},
        setReminders() {},
        takeActions: () => "[]",
        requestNotifications() {},
        ready() {},
      };
    }, scale);
    const page = await ctx.newPage();
    const errors = [];
    page.on("pageerror", e => errors.push(e.message));
    await page.goto(appUrl);
    await page.evaluate(() => {
      S = blank();
      S.settings.cur = "BRL";
      S.settings.lastCheck = today();
      S.settings.theme = "dark";
      S.settings.bankNotifAuto = false;
      S.accounts = [
        { id: "recarga", name: "RecargaPay", type: "bank", currency: "BRL", opening: 1820.4 },
        { id: "mercado", name: "Mercado Pago", type: "bank", currency: "BRL", opening: 12345.67 },
        { id: "nu-card", name: "Nubank · Nu", type: "card", currency: "BRL", opening: -6966.5 },
        { id: "brad", name: "Bradesco PM", type: "bank", currency: "BRL", opening: 2021.99 },
        { id: "nu", name: "Nubank", type: "bank", currency: "BRL", opening: 4667.06 },
      ];
      save();
      V.screen = "home";
      render();
    });
    await page.evaluate(() => document.fonts.ready);
    await page.waitForTimeout(250);
    const label = width + "px" + (scale > 1 ? " texto1.3" : "");

    const home = await page.evaluate(() => {
      const chips = [...document.querySelectorAll(".strip .acc:not(.add)")];
      return chips.map(c => {
        const name = c.querySelector(".n > span:last-child");
        const val = c.querySelector(".acc-figure");
        const r = c.getBoundingClientRect(),
          nr = name.getBoundingClientRect(),
          vr = val.getBoundingClientRect();
        return {
          text: c.textContent.replace(/\s+/g, " ").trim(),
          w: Math.round(r.width),
          h: Math.round(r.height),
          nameAbove: nr.bottom <= vr.top + 1,
          cut:
            name.scrollWidth > name.clientWidth + 1 ||
            val.scrollWidth > val.clientWidth + 1 ||
            nr.right > r.right + 1 ||
            vr.right > r.right + 1,
        };
      });
    });
    ok(home.length === 5, label + " home: 5 chips de conta " + JSON.stringify(home.map(c => c.w)));
    ok(
      home.every(c => c.nameAbove && !c.cut),
      label + " home: nome em cima, valor embaixo, sem corte " + JSON.stringify(home)
    );

    if (scale === 1) await page.screenshot({ path: path.join(dir, "home-" + width + ".png") });
    await page.evaluate(() => txSheet(null, "expense", "food"));
    await page.waitForTimeout(250);
    const sel = await page.evaluate(() => {
      const chips = [...document.querySelectorAll('#sheet [data-act="f-acc"]')];
      return chips.map(c => {
        const name = c.querySelector(".chn");
        const val = c.querySelector(".chbal");
        const r = c.getBoundingClientRect(),
          nr = name.getBoundingClientRect(),
          vr = val ? val.getBoundingClientRect() : null;
        return {
          text: c.textContent.replace(/\s+/g, " ").trim(),
          w: Math.round(r.width),
          h: Math.round(r.height),
          nameAbove: !!vr && nr.bottom <= vr.top + 1,
          cut:
            name.scrollWidth > name.clientWidth + 1 ||
            (val && val.scrollWidth > val.clientWidth + 1) ||
            nr.right > r.right + 1 ||
            (vr && vr.right > r.right + 1),
        };
      });
    });
    ok(sel.length === 5, label + " seletor: 5 chips " + JSON.stringify(sel.map(c => c.w)));
    ok(
      sel.every(c => c.nameAbove && !c.cut),
      label + " seletor: nome em cima, valor embaixo, sem corte " + JSON.stringify(sel)
    );
    const recarga = sel.find(c => /RecargaPay/.test(c.text));
    ok(recarga && recarga.w <= 190, label + " seletor: chip RecargaPay compacto (<=190px) " + JSON.stringify(recarga));
    if (scale === 1) await page.screenshot({ path: path.join(dir, "seletor-" + width + ".png") });
    ok(errors.length === 0, label + " sem erros de página " + JSON.stringify(errors));
    await ctx.close();
  }
  await browser.close();
  console.log(fails ? fails + " FAILED" : "ALL PASSED");
  process.exitCode = fails ? 1 : 0;
})().catch(e => {
  console.error(e);
  process.exit(1);
});
