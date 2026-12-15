// Automatic updates: the card in Settings and the bell panel, with the Android shell (UpdateJob) mocked at
// the bridge. Covers: already current (installed version, channel, last check, NO manual check button —
// detection is automatic), downloading
// with visible progress, ready with release notes and the install button, the Android install-permission
// guidance, a differently-signed update blocked with no install button, nothing published yet, the bell
// dot, no visible mention of the download host, and the texts in Portuguese.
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
      window.__upd = {
        stage: "current",
        version: "",
        installedVersion: "1.5.6-dev.42",
        installedCode: 42,
        channel: "test",
        progress: -1,
        notes: "",
        lastCheck: Date.now(),
        canInstall: true,
        message: "",
      };
      window.__calls = { check: 0, install: 0 };
      window.Android = {
        getColors: () => null,
        setBars() {},
        getVersion: () => "1.5.6-dev.42",
        updateStatus: () => JSON.stringify(window.__upd),
        checkUpdate: () => window.__calls.check++,
        installUpdate: () => window.__calls.install++,
      };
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
  const setStage = (page, patch) =>
    page.evaluate(p => {
      Object.assign(window.__upd, p);
      updateRefresh();
    }, patch);
  const card = page =>
    page.evaluate(() => {
      const el = document.querySelector("#update-settings");
      if (!el) return null;
      const bar = el.querySelector(".bar");
      return {
        text: el.textContent.replace(/\s+/g, " ").trim(),
        barNow: bar ? bar.getAttribute("aria-valuenow") : null,
        barWidth: bar ? bar.querySelector("span").style.width : null,
        install: !!el.querySelector('[data-act="update-install"]'),
        check: !!el.querySelector('[data-act="update-check"]:not([disabled])'),
        checkDisabled: !!el.querySelector('[data-act="update-check"][disabled]'),
      };
    });

  {
    const { ctx, page } = await open();
    let c = await card(page);
    ok(!!c, "the updates card shows in Settings");
    ok(c && c.text.includes("You already have the latest version."), "current: says so");
    ok(c && c.text.includes("Installed version 1.5.6-dev.42"), "current: installed version shown");
    ok(c && c.text.includes("Test channel"), "current: the test channel is named, no host");
    ok(c && c.text.includes("Last check:"), "current: last check shown");
    ok(c && !c.check && !c.checkDisabled && !c.install, "current: no manual check button, no install button");
    ok(c && !/github/i.test(c.text), "current: no GitHub mention");
    ok(
      c && !c.text.includes("every 12 hours") && !c.text.includes("Check for updates"),
      "current: no long explanation, no manual button — just the state"
    );

    await setStage(page, { stage: "downloading", version: "1.5.6-dev.43", progress: 42 });
    c = await card(page);
    ok(c && c.text.includes("Downloading update… 42%"), "downloading: percent in words");
    ok(c && c.barNow === "42" && c.barWidth === "42%", "downloading: progress bar at 42%");
    ok(c && !c.check && !c.checkDisabled, "downloading: still no manual check button");
    const dot = await page.evaluate(() => {
      V.screen = "home";
      render();
      updateRefresh();
      const d = document.querySelector(".update-bell .update-dot");
      return d ? !d.hasAttribute("hidden") : null;
    });
    ok(dot === true, "downloading: the bell dot shows");

    await page.evaluate(() => {
      V.screen = "settings";
      render();
    });
    await setStage(page, {
      stage: "ready",
      progress: 100,
      notes: "Novidades\n• Prazo extra nos empréstimos",
    });
    c = await card(page);
    ok(c && c.text.includes("Update downloaded and ready to install."), "ready: says so");
    ok(c && c.text.includes("What's new in this version") && c.text.includes("Prazo extra"), "ready: notes shown");
    ok(c && !c.text.includes("no app installs itself"), "ready: no long explanation either, just ready + Install");
    ok(c && c.install, "ready: install button offered");
    await page.click('#update-settings [data-act="update-install"]');
    ok((await page.evaluate(() => window.__calls.install)) === 1, "install reaches the shell");

    await setStage(page, { stage: "permission", canInstall: false });
    c = await card(page);
    ok(c && c.text.includes("Android needs your permission"), "permission: guidance shown");
    ok(c && c.install, "permission: install button still leads to Android's settings");

    await setStage(page, { stage: "signature", message: "signature" });
    c = await card(page);
    ok(c && c.text.includes("signed with a different key"), "signature: the block is explained");
    ok(c && !c.install, "signature: no install button for a differently-signed update");

    await setStage(page, { stage: "unavailable", message: "unavailable", notes: "" });
    c = await card(page);
    ok(c && c.text.includes("No update has been published on this channel yet."), "unavailable: says so plainly");
    ok(c && !c.check, "unavailable: no manual check button either");

    /* the bell panel carries the same card, and opening it is the check (no button) */
    ok((await page.evaluate(() => window.__calls.check)) === 0, "settings card alone never checks");
    await setStage(page, { stage: "ready", progress: 100 });
    await page.evaluate(() => openUpdatePanel());
    const panel = await page.evaluate(() => document.querySelector("#update-content")?.textContent || "");
    ok(panel.includes("Update downloaded"), "the bell panel shows the same update card");
    ok((await page.evaluate(() => window.__calls.check)) === 1, "opening the panel checks right away");
    await ctx.close();
  }

  {
    const { ctx, page } = await open({ uiLang: "pt-BR", locale: "pt-BR" });
    const c = await card(page);
    ok(c && c.text.includes("Você já está na versão mais recente."), "pt-BR: current text");
    ok(c && !c.text.includes("Procurar atualização"), "pt-BR: no manual check label");
    ok(c && c.text.includes("Canal de teste"), "pt-BR: channel label");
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
