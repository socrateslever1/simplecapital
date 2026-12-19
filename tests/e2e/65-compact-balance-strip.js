// The Home account strip must keep the type flag beside the figure, not on a third row.
// The strip scrolls horizontally; very long figures must remain inside their own chip.
const { chromium, appUrl, launchOptions } = require("./harness");
let failures = 0;
const ok = (condition, message) => {
  console.log((condition ? "PASS " : "FAIL ") + message);
  if (!condition) failures++;
};

(async () => {
  const browser = await chromium.launch(launchOptions);
  try {
    for (const [width, scale] of [
      [393, 1],
      [320, 1.3],
      [412, 1],
    ]) {
      const ctx = await browser.newContext({
        viewport: { width, height: 852 },
        locale: "pt-BR",
        uiLang: "pt-BR",
        colorScheme: "dark",
        reducedMotion: "reduce",
      });
      await ctx.addInitScript(s => {
        window.Android = { getColors: () => null, setBars() {}, fontScale: () => s };
      }, scale);
      const page = await ctx.newPage();
      await page.goto(appUrl);
      await page.evaluate(() => {
        S = blank();
        S.settings.cur = "BRL";
        S.settings.lastCheck = today();
        S.settings.theme = "dark";
        S.accounts = [
          { id: "c6", name: "C6 Bank", type: "card", currency: "BRL", opening: -100 },
          { id: "nu", name: "Nubank", type: "bank", currency: "BRL", opening: 2222.45 },
          { id: "mp", name: "Mercado Pago", type: "card", currency: "BRL", opening: -100 },
          { id: "big", name: "Conta com saldo muito elevado", type: "bank", currency: "BRL", opening: -1234567890.5 },
        ];
        sbSaveCardMeta({
          c6: { limit: 4587.59, current: 100, future: 0, committed: 100, available: 4487.59 },
          mp: { limit: 600, current: 100, future: 0, committed: 100, available: 500 },
        });
        save();
        V.screen = "home";
        render();
      });
      await page.evaluate(() => document.fonts.ready);
      const measure = () =>
        page.evaluate(() =>
          [...document.querySelectorAll(".strip .acc[data-v]")].map(chip => {
            const name = chip.querySelector(".n > span:last-child"),
              balance = chip.querySelector(".b"),
              tag = chip.querySelector(".kindtag"),
              box = chip.getBoundingClientRect(),
              nm = name.getBoundingClientRect(),
              flag = tag.getBoundingClientRect();
            const figure = balance.querySelector(".acc-figure") || balance;
            const r = document.createRange();
            r.selectNodeContents(figure);
            const rects = [...r.getClientRects()].filter(q => q.width > 0 && q.height > 0);
            const amount = rects[0];
            const sameRow = Math.abs((amount.top + amount.bottom - flag.top - flag.bottom) / 2) <= 4;
            return {
              id: chip.dataset.v,
              height: Math.round(box.height),
              sameRow,
              nameAbove: nm.bottom <= flag.top + 1,
              nameInside:
                nm.left >= box.left - 1 && nm.right <= box.right + 1 && name.scrollWidth <= name.clientWidth + 1,
              amountInside: rects.every(q => q.left >= box.left - 1 && q.right <= box.right + 1),
              flagInside: flag.left >= box.left - 1 && flag.right <= box.right + 1,
              label: tag.getAttribute("aria-label") + ":" + JSON.stringify(tag.textContent.trim()),
            };
          })
        );
      const rows = await measure();
      ok(
        rows.length === 4 &&
          rows.every(x => x.sameRow && x.nameAbove && x.nameInside && x.amountInside && x.flagInside),
        width + "px at " + scale + "x: name above, figure and type side by side, no clipping " + JSON.stringify(rows)
      );
      ok(
        rows.map(x => x.id + ":" + x.label).join() === 'c6:Cartão:"",nu:Conta:"",mp:Cartão:"",big:Conta:""',
        width + "px: correct source types and unchanged descending value order"
      );
      const last = page.locator('.strip .acc[data-v="big"]');
      await last.scrollIntoViewIfNeeded();
      ok(
        await last.evaluate(el => {
          const b = el.getBoundingClientRect(),
            s = el.closest(".strip").getBoundingClientRect();
          return b.left < s.right && b.right > s.left;
        }),
        width + "px: final account reachable via the horizontal strip"
      );
      if (process.env.STRIP_CAPTURE && width === 393) {
        await page.locator(".strip").evaluate(el => (el.scrollLeft = 0));
        await page.locator(".strip").screenshot({ path: process.env.STRIP_CAPTURE, animations: "disabled" });
      }
      await ctx.close();
    }
  } finally {
    await browser.close();
  }
  process.exitCode = failures ? 1 : 0;
})().catch(e => {
  console.error(e);
  process.exitCode = 1;
});
