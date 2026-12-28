// Automatic updates: the card in Settings and the bell panel, with the Android shell (UpdateJob) mocked at
// the bridge. Covers: already current (installed version, channel, last check, NO manual check button —
// detection is automatic), detection lighting the bell BEFORE any download, downloading with real
// percent/bytes (and an honest indeterminate bar without a total), verifying, a visible error naming the
// version with a 48px Try again that reaches the shell and persists across screens, ready with release
// notes and the install button, the Android install-permission guidance, a differently-signed update
// blocked with retry but no install button, nothing published yet, no visible mention of the download
// host, the states at 360/393/412px without horizontal overflow, and the texts in Portuguese.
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
        downloadedBytes: 0,
        totalBytes: 0,
        notes: "",
        lastCheck: Date.now(),
        canInstall: true,
        message: "",
      };
      window.__calls = { check: 0, install: 0, retry: 0 };
      window.Android = {
        getColors: () => null,
        setBars() {},
        getVersion: () => "1.5.6-dev.42",
        updateStatus: () => JSON.stringify(window.__upd),
        checkUpdate: () => window.__calls.check++,
        installUpdate: () => window.__calls.install++,
        retryUpdate: () => window.__calls.retry++,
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
  const card = async page => {
    await page.evaluate(() => {
      if (!document.querySelector("#update-content")) openUpdatePanel();
    });
    await page.waitForTimeout(50);
    return page.evaluate(() => {
      const el = document.querySelector("#update-content");
      if (!el) return null;
      const bar = el.querySelector(".bar");
      return {
        text: el.textContent.replace(/\s+/g, " ").trim(),
        barNow: bar ? bar.getAttribute("aria-valuenow") : null,
        barWidth: bar ? bar.querySelector("span").style.width : null,
        install: !!el.querySelector('[data-act="update-install"]'),
        retry: !!el.querySelector('[data-act="update-retry"]'),
        retryH: el.querySelector('[data-act="update-retry"]')?.getBoundingClientRect().height || 0,
        barIndet: !!el.querySelector(".bar.indet"),
        check: !!el.querySelector('[data-act="update-check"]:not([disabled])'),
        checkDisabled: !!el.querySelector('[data-act="update-check"][disabled]'),
      };
    });
  };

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

    /* detection first: the bell and the entry name the version before a single byte downloads */
    await setStage(page, { stage: "available", version: "1.5.6-dev.43", progress: 0, totalBytes: 1177368 });
    c = await card(page);
    ok(c && c.text.includes("Update available — version 1.5.6-dev.43"), "available: named before the download");
    ok(c && c.retry && c.retryH >= 48, "available: download-now button, 48px");
    const dotAvailable = await page.evaluate(() => {
      V.screen = "home";
      render();
      updateRefresh();
      const d = document.querySelector(".update-bell .update-dot");
      return d ? !d.hasAttribute("hidden") : null;
    });
    ok(dotAvailable === true, "available: the bell dot shows before the download");
    await page.evaluate(() => {
      V.screen = "settings";
      render();
    });

    await setStage(page, { stage: "downloading", version: "1.5.6-dev.43", progress: 42, totalBytes: 0 });
    c = await card(page);
    ok(c && c.text.includes("Downloading update… 42%"), "downloading: percent in words");
    ok(c && c.barNow === "42" && c.barWidth === "42%", "downloading: progress bar at 42%");
    await setStage(page, { progress: 42, downloadedBytes: 524288, totalBytes: 1177368 });
    c = await card(page);
    ok(c && c.text.includes("42% · 0.5 MB of 1.1 MB"), "downloading: real bytes beside the percent");
    await setStage(page, { progress: -1, downloadedBytes: 524288, totalBytes: 0 });
    c = await card(page);
    ok(c && c.text.includes("0.5 MB downloaded"), "downloading: bytes shown when the total is unknown");
    ok(c && c.barIndet && c.barNow === null, "downloading: honest indeterminate bar, no invented percent");
    await setStage(page, { stage: "verifying", progress: 100, downloadedBytes: 1177368, totalBytes: 1177368 });
    c = await card(page);
    ok(c && c.text.includes("Verifying the file"), "verifying: its own stage after the download");
    ok(c && c.barIndet, "verifying: indeterminate bar");

    /* a failure is visible, names the version, offers retry, and persists across screens */
    await setStage(page, { stage: "error", message: "download", progress: 42 });
    c = await card(page);
    ok(c && c.text.includes("download didn't finish"), "error: plain-language download error");
    ok(c && c.text.includes("Version 1.5.6-dev.43 hasn't been installed yet"), "error: names the version");
    ok(c && c.retry && c.retryH >= 48 && !c.install, "error: Try again (48px), no install button");
    const dotError = await page.evaluate(() => {
      V.screen = "home";
      render();
      updateRefresh();
      const d = document.querySelector(".update-bell .update-dot");
      const lit = d ? !d.hasAttribute("hidden") : null;
      V.screen = "settings";
      render();
      updateRefresh();
      return lit;
    });
    ok(dotError === true, "error: the bell stays lit");
    c = await card(page);
    ok(c && c.text.includes("download didn't finish") && c.retry, "error: persists after leaving and returning");
    await page.click('#update-content [data-act="update-retry"]');
    ok((await page.evaluate(() => window.__calls.retry)) === 1, "error: Try again reaches the shell");
    for (const [message, words] of [
      ["network", "Couldn't reach the update server"],
      ["integrity", "failed its integrity check"],
      ["storage", "enough free space"],
      ["install", "Couldn't open Android's installer"],
      ["interrupted", "interrupted before it finished"],
    ]) {
      await setStage(page, { stage: "error", message });
      c = await card(page);
      ok(c && c.text.includes(words) && c.retry, "error: " + message + " named in plain language, with retry");
    }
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
    ok(c && c.text.includes("Update ready to install — version 1.5.6-dev.43"), "ready: says so, naming the version");
    ok(c && c.text.includes("What's new in this version") && c.text.includes("Prazo extra"), "ready: notes shown");
    ok(c && !c.text.includes("no app installs itself"), "ready: no long explanation either, just ready + Install");
    ok(c && c.install, "ready: install button offered");
    await page.click('#update-content [data-act="update-install"]');
    ok((await page.evaluate(() => window.__calls.install)) === 1, "install reaches the shell");

    await setStage(page, { stage: "permission", canInstall: false });
    c = await card(page);
    ok(c && c.text.includes("Android needs your permission"), "permission: guidance shown");
    ok(c && c.install, "permission: install button still leads to Android's settings");

    await setStage(page, { stage: "signature", message: "signature" });
    c = await card(page);
    ok(c && c.text.includes("signed with a different key"), "signature: the block is explained");
    ok(c && !c.install && c.retry, "signature: no install button, but retry stays");

    await setStage(page, { stage: "unavailable", message: "unavailable", notes: "" });
    c = await card(page);
    ok(c && c.text.includes("No update has been published on this channel yet."), "unavailable: says so plainly");
    ok(c && !c.check && c.retry, "unavailable: no manual check button, retry offered");

    /* one place only: Settings carries a shortcut, the bell panel carries the card;
       opening the panel is the check (no button) */
    ok(
      (await page.evaluate(
        () =>
          document.querySelectorAll('#update-settings [data-act="update-panel"]').length === 1 &&
          !document.querySelector(
            '#update-settings [data-act="update-retry"], #update-settings [data-act="update-install"]'
          )
      )) === true,
      "settings carries only the shortcut, no duplicated card"
    );
    const checksBefore = await page.evaluate(() => window.__calls.check);
    await setStage(page, { stage: "ready", progress: 100 });
    await page.evaluate(() => openUpdatePanel());
    const panel = await page.evaluate(() => document.querySelector("#update-content")?.textContent || "");
    ok(panel.includes("ready to install"), "the bell panel shows the same update card");
    ok((await page.evaluate(() => window.__calls.check)) === checksBefore + 1, "opening the panel checks right away");
    await ctx.close();
  }

  for (const width of [360, 393, 412]) {
    const { ctx, page } = await open({ viewport: { width, height: 800 } });
    for (const patch of [
      { stage: "available", version: "1.5.6-dev.43", progress: 0, totalBytes: 1177368 },
      { stage: "downloading", version: "1.5.6-dev.43", progress: 42, downloadedBytes: 524288, totalBytes: 1177368 },
      { stage: "error", version: "1.5.6-dev.43", message: "download", progress: 42 },
      { stage: "ready", version: "1.5.6-dev.43", progress: 100 },
    ]) {
      await setStage(page, patch);
      await page.evaluate(() => document.querySelectorAll(".ssec-fold").forEach(d => (d.open = true)));
      const m = await page.evaluate(() => ({
        overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
        btnH: Math.min(
          ...[...document.querySelectorAll("#update-settings .btn")].map(b => b.getBoundingClientRect().height),
          999
        ),
      }));
      ok(m.overflow <= 0 && m.btnH >= 48, width + "px " + patch.stage + ": no overflow, buttons 48px");
    }
    await ctx.close();
  }

  {
    const { ctx, page } = await open({ uiLang: "pt-BR", locale: "pt-BR" });
    const c = await card(page);
    ok(c && c.text.includes("Você já está na versão mais recente."), "pt-BR: current text");
    ok(c && !c.text.includes("Procurar atualização"), "pt-BR: no manual check label");
    ok(c && c.text.includes("Canal de teste"), "pt-BR: channel label");
    await setStage(page, { stage: "available", version: "1.5.6-dev.43", progress: 0 });
    let c2 = await card(page);
    ok(c2 && c2.text.includes("Atualização disponível — versão 1.5.6-dev.43"), "pt-BR: available before download");
    await setStage(page, { stage: "error", message: "interrupted" });
    c2 = await card(page);
    ok(
      c2 && c2.text.includes("interrompido") && c2.text.includes("Tentar de novo"),
      "pt-BR: interrupted error with Tentar de novo"
    );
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
