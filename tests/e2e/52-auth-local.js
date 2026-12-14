// SimpleCapital authentication entry points: cloud sync is optional and the local notebook remains usable.
const { chromium, appUrl, launchOptions } = require("./harness");
let fails = 0;
const ok = (c, m) => {
  console.log((c ? "PASS " : "FAIL ") + m);
  if (!c) fails++;
};

(async () => {
  const browser = await chromium.launch(launchOptions);
  const page = await browser.newPage({ viewport: { width: 393, height: 852 }, locale: "pt-BR" });
  const errors = [];
  page.on("pageerror", e => errors.push(e.message));
  await page.goto(appUrl);
  await page.waitForTimeout(150);

  const entryPoints = await page.evaluate(() =>
    ["sb-login", "sb-signup", "local-mode"].map(act => !!document.querySelector(`[data-act="${act}"]`))
  );
  ok(entryPoints.every(Boolean), "welcome offers login, account creation and local use");

  await page.click('[data-act="local-mode"]');
  await page.waitForTimeout(100);
  ok(
    await page.evaluate(() => localStorage.getItem("sc_use_local") === "1"),
    "local mode is remembered on this device"
  );
  /* no currency chosen yet: local mode opens the currency picker before the first account form */
  ok(
    (await page.locator('#sheet2 #curlist [data-act="cur-pick"][data-v="BRL"]').count()) === 1,
    "local mode first asks for the currency"
  );
  await page.click('#sheet2 #curlist [data-act="cur-pick"][data-v="BRL"]');
  await page.waitForTimeout(100);
  ok(
    await page.evaluate(() => JSON.parse(localStorage.getItem("simplecapital:v1")).settings.cur === "BRL"),
    "the picked currency becomes the main one"
  );
  ok((await page.locator("#sheet #f-name").count()) === 1, "then local mode opens the first account form");
  ok(!errors.length, "no page errors");
  await browser.close();
  process.exit(fails ? 1 : 0);
})();
