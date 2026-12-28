// Buy me a coffee: Settings → About has a support button (donate-open) opening a sheet with preset amounts
// (5/10/20/custom) paid through InfinitePay checkout. The receiving handle is embedded in the app
// (socrateslever) and never editable on screen: no handle input, no Ko-fi, no GitHub. The button is labelled
// in SimpleCapital's language, a full touch target, and its primary colours pass WCAG AA in light and dark.
// The checkout POST is intercepted here, so nothing leaves the test; window.open is stubbed.
const { chromium, appUrl, launchOptions } = require("./harness");
let fails = 0;
const ok = (c, m) => {
  console.log((c ? "PASS " : "FAIL ") + m);
  if (!c) fails++;
};
(async () => {
  const browser = await chromium.launch(launchOptions);
  const errors = [];
  const open = async (o = {}) => {
    const ctx = await browser.newContext({ viewport: { width: 360, height: 800 }, locale: "en-US", ...o });
    await ctx.addInitScript(() => {
      window.Android = { getColors: () => null, setBars() {} };
    });
    const page = await ctx.newPage();
    page.on("pageerror", e => errors.push(e.message));
    await page.goto(appUrl);
    await page.evaluate(() => {
      S = blank();
      S.settings.cur = "USD";
      S.settings.lastCheck = today();
      S.accounts.push({ id: "a", name: "Bank", type: "bank", currency: "USD", opening: 100, archived: false });
      save();
      V.screen = "settings";
      render();
    });
    return { ctx, page };
  };
  /* the support button in the About card, with its label, height and primary-colour contrast */
  const info = page =>
    page.evaluate(() => {
      document.querySelectorAll("details.ssec-fold").forEach(d => (d.open = true));
      const b = document.querySelector('#app [data-act="donate-open"]');
      if (!b) return null;
      const sec = [...document.querySelectorAll("#app .sec")].find(s => s.textContent.trim() === "About"),
        rgb = c => c.match(/\d+/g).slice(0, 3).map(Number),
        lum = c =>
          rgb(c)
            .map(v => ((v /= 255) <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
            .reduce((s, v, i) => s + v * [0.2126, 0.7152, 0.0722][i], 0),
        st = getComputedStyle(b),
        [l1, l2] = [lum(st.color), lum(st.backgroundColor)].sort((x, y) => y - x);
      return {
        contrast: (l1 + 0.05) / (l2 + 0.05),
        text: b.textContent.trim(),
        h: b.getBoundingClientRect().height,
        inAbout: !!sec && !!sec.closest(".ssec") && sec.closest(".ssec").contains(b),
      };
    });
  {
    const { ctx, page } = await open();
    const a = await info(page);
    ok(!!a, "the support button shows in Settings");
    ok(a && a.text === "Buy me a coffee", "it is labelled: " + (a && a.text));
    ok(a && a.inAbout, "it sits in the About card");
    ok(a && a.h >= 48, "it is at least 48px tall (" + (a && a.h) + ")");
    ok(!(await page.textContent("#app")).includes("GitHub"), "About has no GitHub mention");
    ok(!(await page.textContent("#app")).toLowerCase().includes("ko-fi"), "About has no Ko-fi mention");

    /* intercept the InfinitePay checkout POST and stub window.open: assert the embedded handle */
    let posted = null;
    await page.route("https://api.checkout.infinitepay.io/links", async route => {
      posted = route.request().postDataJSON();
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ url: "https://checkout.infinitepay.io/socrateslever?test=1" }),
      });
    });
    await page.evaluate(() => {
      window.__opened = [];
      window.open = url => window.__opened.push(url);
    });
    await page.evaluate(() =>
      document
        .querySelectorAll(
          "details.ssec-fold,details.wallet-more,details.pres-more,details.ai-more,details.contract-more,details.sm-more"
        )
        .forEach(d => (d.open = true))
    );
    await page.click('#app [data-act="donate-open"]');
    await page.waitForTimeout(200);
    const sheet = await page.evaluate(() => ({
      presets: [...document.querySelectorAll('#sheet [data-act="dn-pick"]')].map(b => b.dataset.v),
      go: !!document.querySelector("#sheet #dn-go"),
      /* the handle is embedded, never editable: the only input is the custom amount, nothing carries the handle */
      inputs: [...document.querySelectorAll("#sheet input")].map(i => i.id),
      handleShown: document.querySelector("#sheet").textContent.includes("socrateslever"),
    }));
    ok(
      JSON.stringify(sheet.presets) === JSON.stringify(["5", "10", "20", "custom"]) && sheet.go,
      "the sheet offers 5/10/20/custom and the pay button: " + JSON.stringify(sheet)
    );
    ok(
      JSON.stringify(sheet.inputs) === JSON.stringify(["dn-val"]) && !sheet.handleShown,
      "no editable handle in the sheet (only the custom amount input): " + JSON.stringify(sheet)
    );
    await page.click('#sheet [data-act="dn-pick"][data-v="20"]');
    await page.click("#sheet #dn-go");
    await page.waitForTimeout(300);
    ok(
      posted && posted.handle === "socrateslever",
      "the checkout POST carries the embedded handle socrateslever: " + JSON.stringify(posted)
    );
    ok(
      posted && posted.items && posted.items[0] && posted.items[0].price === 2000,
      "the picked preset is the amount posted (R$ 20 = 2000 cents): " + JSON.stringify(posted && posted.items)
    );
    const opened = await page.evaluate(() => window.__opened);
    ok(
      opened.length === 1 && opened[0].startsWith("https://checkout.infinitepay.io/"),
      "the InfinitePay checkout opens: " + JSON.stringify(opened)
    );
    await ctx.close();
  }
  for (const colorScheme of ["light", "dark"]) {
    const { ctx, page } = await open({ colorScheme });
    const a = await info(page);
    ok(
      a && a.contrast >= 4.5,
      colorScheme + ": the primary button's text passes AA (" + (a && a.contrast.toFixed(2)) + ":1)"
    );
    await ctx.close();
  }
  {
    /* the label follows SimpleCapital's language; the sheet's own texts are not asserted here */
    const { ctx, page } = await open({ uiLang: "de", locale: "de-DE" });
    const a = await page.evaluate(() => {
      document.querySelectorAll("details.ssec-fold").forEach(d => (d.open = true));
      const b = document.querySelector('#app [data-act="donate-open"]');
      return b ? { text: b.textContent.trim(), h: b.getBoundingClientRect().height } : null;
    });
    ok(a && a.text === "Spendier mir einen Kaffee", "in SimpleCapital's language: " + (a && a.text));
    ok(a && a.h >= 48, "still at least 48px tall in German (" + (a && a.h) + ")");
    await ctx.close();
  }

  ok(errors.length === 0, "no page errors " + JSON.stringify(errors));
  await browser.close();
  console.log(fails ? fails + " FAILED" : "ALL PASSED");
  process.exitCode = fails ? 1 : 0;
})().catch(e => {
  console.error(e);
  process.exit(1);
});
