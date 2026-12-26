// The bell lists every event waiting on the user, not only updates (Sócrates, 26/12/2026; parity with the
// CapitalFlow bell): installments to receive or pay two days ahead, due today or overdue (local lendings and
// loans, CapitalFlow contracts and debts, never one under an active extra term), card bills due within three days
// or overdue, notification suggestions still to review, today's balance check, planned entries to confirm and an
// automatic backup that can't reach its folder. Covers: the badge counts them (update included while it waits on
// the user) and the bell's spoken name says how many; the panel lists them most urgent first, with the urgent ones
// marked; amounts follow Hide balances; each row opens its own sheet or screen; nothing pending shows a plain line
// and the update card; the update card leads while an update waits; Portuguese texts; no overflow at
// 360/393/412px.
const { chromium, appUrl, launchOptions, outDir } = require("./harness");
const OUT = outDir("89-sino-eventos");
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
        installedVersion: "1.5.50",
        installedCode: 10550,
        channel: "official",
        progress: -1,
        downloadedBytes: 0,
        totalBytes: 0,
        notes: "",
        lastCheck: Date.now(),
        canInstall: true,
        message: "",
      };
      window.__backup = { on: true, folder: "", usable: true, last: Date.now(), error: "" };
      window.Android = {
        getColors: () => null,
        setBars() {},
        getVersion: () => "1.5.50",
        updateStatus: () => JSON.stringify(window.__upd),
        checkUpdate() {},
        installUpdate() {},
        retryUpdate() {},
        setReminders() {},
        requestNotifications() {},
        takeActions: () => "[]",
        setBackupData() {},
        setBackup() {},
        pickBackupFolder() {},
        backupStatus: () => JSON.stringify(window.__backup),
      };
    });
    const page = await ctx.newPage();
    page.on("pageerror", e => errors.push(e.message));
    await page.goto(appUrl);
    return { ctx, page };
  };
  /* a notebook with one of each event, plus a lending due in five days and one under an extra term (neither shows) */
  const seed = (page, opts = {}) =>
    page.evaluate(opts => {
      const d = n => addDays(today(), n);
      S = blank();
      S.settings.cur = "BRL";
      S.settings.lastCheck = "";
      S.settings.backupAsk = today(); // no backup nudge over the page
      S.settings.remind.checkTime = "06:00";
      S.settings.backup.on = true;
      if (opts.hide) S.settings.hide = true;
      S.accounts.push(
        { id: "a", name: "Banco", type: "bank", currency: "BRL", opening: 500, archived: false },
        { id: "cf-card-c1", name: "Cartão Azul", type: "card", currency: "BRL", opening: 0, archived: false }
      );
      const loanOf = (id, kind, person, due) => {
        S.loans.push({ id, kind, person, account: "a", date: d(-20), note: "", status: "open" });
        S.txns.push({
          id: "t" + id,
          ts: 1000,
          date: d(-20),
          type: "loan",
          dir: kind === "lend" ? "out" : "in",
          loan: id,
          amount: 100,
          account: "a",
          principal: true,
          due,
        });
      };
      loanOf("L1", "lend", "Ana Souza", d(-3));
      loanOf("L2", "borrow", "Bruno Lima", d(0));
      loanOf("L3", "lend", "Carla Dias", d(2));
      loanOf("L4", "lend", "Davi Reis", d(5));
      S.plans = [
        {
          id: "plan-rent",
          kind: "expense",
          title: "Aluguel",
          amount: 900,
          account: "a",
          category: "other",
          start: d(-1),
          cadence: "MONTHLY",
          count: 0,
          nextDate: d(-1),
          active: true,
          generated: [],
        },
      ];
      save();
      sbSaveCardMeta({
        "cf-card-c1": { invoice: { dueMonth: "2026-06-01", amount: 250, dueDate: d(1), overdue: 0, cycles: [] } },
      });
      const item = { bank: "nubank", kind: "expense", cents: 4590, merchant: "Padaria", cardLast4: "", at: Date.now() };
      localStorage.setItem(
        "sc_bank_notif_history",
        JSON.stringify({ [bankNotifKey(item)]: { item, firstSeen: Date.now(), lastSeen: Date.now() } })
      );
      window.__backup = { on: true, folder: "x", usable: false, last: 0, error: "" };
      V.screen = "home";
      render();
    }, opts);
  const badge = page =>
    page.evaluate(() => {
      const b = document.querySelector(".update-bell"),
        d = b && b.querySelector(".update-dot");
      return b ? { text: d.textContent, hidden: d.hasAttribute("hidden"), label: b.getAttribute("aria-label") } : null;
    });
  const rows = page =>
    page.evaluate(() =>
      [...document.querySelectorAll("#sheet .bell-row")].map(r => ({
        v: r.getAttribute("data-v"),
        t: r.querySelector(".bell-t").textContent,
        s: r.querySelector(".bell-s").textContent,
        warn: r.classList.contains("warn"),
        h: r.getBoundingClientRect().height,
      }))
    );
  const openBell = async page => {
    await page.click(".update-bell");
    await page.waitForTimeout(150);
  };

  {
    const { ctx, page } = await open();
    /* nothing pending: no badge, the panel says so and still carries the update card */
    await page.evaluate(() => {
      S = blank();
      S.settings.cur = "BRL";
      save();
      V.screen = "home";
      render();
    });
    let b = await badge(page);
    ok(b && b.hidden && b.label === "Notifications", "nothing pending: bell without a badge");
    await openBell(page);
    let panel = await page.evaluate(() => ({
      title: document.querySelector("#sheet h2")?.textContent,
      text: document.querySelector("#sheet")?.textContent || "",
      upd: !!document.querySelector("#sheet #update-content"),
    }));
    ok(panel.title === "Notifications", "the panel is called Notifications");
    ok(panel.text.includes("Nothing needs you right now.") && panel.upd, "empty: a plain line and the update card");
    await page.click('#sheet [data-act="close"]');

    await seed(page);
    b = await badge(page);
    ok(b && !b.hidden && b.text === "8", "badge counts the 8 events: " + JSON.stringify(b));
    ok(b && b.label === "Notifications: 8", "the bell's spoken name says how many");
    await openBell(page);
    const r = await rows(page);
    const keys = r.map(x => x.v);
    ok(
      JSON.stringify(keys) ===
        JSON.stringify(["loan:L1", "loan:L2", "card:cf-card-c1", "loan:L3", "radar", "check", "planned", "backup"]),
      "most urgent first: " + JSON.stringify(keys)
    );
    ok(!keys.includes("loan:L4"), "a lending due in five days stays out");
    const by = k => r.find(x => x.v === k) || {};
    ok(
      by("loan:L1").t === "Installment to receive is overdue" &&
        by("loan:L1").s.includes("Ana Souza") &&
        by("loan:L1").s.includes("3 days late") &&
        by("loan:L1").warn,
      "overdue lending: who, how late, marked: " + JSON.stringify(by("loan:L1"))
    );
    ok(by("loan:L2").t === "Payment is due today" && by("loan:L2").warn, "loan due today: payment, marked");
    ok(by("loan:L3").t === "Installment to receive is due in 2 days" && !by("loan:L3").warn, "two days ahead");
    ok(
      by("card:cf-card-c1").t === "Card bill is due in 1 day" && by("card:cf-card-c1").s.includes("Cartão Azul"),
      "card bill due tomorrow, with the card: " + JSON.stringify(by("card:cf-card-c1"))
    );
    ok(by("radar").t === "1 notification to review", "radar suggestion to review");
    ok(by("check").t === "Balance check", "today's balance check");
    ok(by("planned").t === "1 planned entry to confirm", "planned entry to confirm");
    ok(by("backup").t === "Auto backup can't reach its folder" && by("backup").warn, "backup without its folder");
    ok(
      r.every(x => x.h >= 48),
      "rows are at least 48px: " + r.map(x => Math.round(x.h))
    );
    ok(
      await page.evaluate(() => !!document.querySelector("#sheet .bell-list + .sec, #sheet #bell-events + .sec")),
      "with no update waiting, the update card comes after the events"
    );
    await page.screenshot({ path: OUT + "/eventos-360.png" });

    /* each row opens what it is about */
    const go = async (key, check, label) => {
      await page.evaluate(() => {
        if (!document.querySelector("#sheet .bell-row")) openUpdatePanel();
      });
      await page.click(`#sheet [data-act="bell-go"][data-v="${key}"]`);
      await page.waitForTimeout(200);
      ok(await page.evaluate(check), label);
      await page.evaluate(() => {
        closeSheet();
        V.screen = "home";
        render();
      });
    };
    await go("loan:L1", () => /Ana/.test(document.querySelector("#sheet")?.textContent || ""), "loan row opens it");
    await go(
      "card:cf-card-c1",
      () => /Cartão Azul/.test(document.querySelector("#sheet h2")?.textContent || ""),
      "card row opens the card"
    );
    await go(
      "radar",
      () => document.querySelector("#sheet h2")?.textContent === "Notification suggestions",
      "radar row opens the suggestions"
    );
    await go("check", () => !!document.querySelector("#sheet .check"), "check row opens the balance check");
    await go("planned", () => !!document.querySelector("#capital-sheet-body"), "planned row opens Planning");
    await go(
      "backup",
      () => V.screen === "settings" && !!document.querySelector("#bk"),
      "backup row goes to the backup setting"
    );

    /* an update waiting on the user counts too, and its card leads the panel */
    await page.evaluate(() => {
      Object.assign(window.__upd, { stage: "available", version: "1.5.51" });
      V.screen = "home";
      render();
    });
    b = await badge(page);
    const events = await page.evaluate(() => BELL_EVENTS.length);
    ok(b && b.text === String(events + 1), "update waiting adds to the badge: " + JSON.stringify(b) + " / " + events);
    await openBell(page);
    const first = await page.evaluate(() => {
      const p = document.querySelector("#sheet .p");
      const upd = p.querySelector("#update-content"),
        ev = p.querySelector("#bell-events");
      return !!(upd && ev && upd.compareDocumentPosition(ev) & Node.DOCUMENT_POSITION_FOLLOWING);
    });
    ok(first, "an update waiting comes before the other events");
    await ctx.close();
  }

  {
    /* the count follows a sheet that resolved an event without a full render, and the radar's new notices reach
       the bell even with the automatic suggestions sheet off */
    const { ctx, page } = await open();
    await seed(page);
    const before = (await badge(page)).text;
    await page.evaluate(() => {
      openUpdatePanel();
      const key = Object.keys(JSON.parse(localStorage.getItem("sc_bank_notif_history")))[0];
      markBankNotifHandled(key, { how: "ignored" });
      closeSheet();
    });
    const after = (await badge(page)).text;
    ok(
      Number(after) === Number(before) - 1,
      "ignoring the suggestion lowers the count once the sheet closes: " + before + " → " + after
    );
    await page.evaluate(() => {
      S.settings.bankNotifAuto = false;
      save();
      const at = Date.now();
      window.Android.bankNotificationPreview = () =>
        JSON.stringify({
          allowed: true,
          connected: true,
          items: [{ bank: "nubank", kind: "expense", cents: 1990, merchant: "Farmácia", cardLast4: "", at }],
        });
      openUpdatePanel();
    });
    const r = await rows(page);
    ok(
      (r.find(x => x.v === "radar") || {}).t === "1 notification to review",
      "automatic sheet off: the bell still reads new notices"
    );
    await ctx.close();
  }

  {
    /* Hide balances: amounts become dots in the bell too */
    const { ctx, page } = await open();
    await seed(page, { hide: true });
    await openBell(page);
    const r = await rows(page);
    const l1 = r.find(x => x.v === "loan:L1") || {},
      card = r.find(x => x.v === "card:cf-card-c1") || {};
    ok(
      l1.s.includes("••••") && !/\d{2,},\d{2}|\d+\.\d{2}/.test(l1.s.replace(/\d+ days late/, "")),
      "loan amount hidden"
    );
    ok(card.s.includes("••••"), "card bill amount hidden");
    await ctx.close();
  }

  {
    const { ctx, page } = await open({ uiLang: "pt-BR", locale: "pt-BR" });
    await seed(page);
    const b = await badge(page);
    ok(b && b.label === "Notificações: 8", "pt-BR: nome falado do sino");
    await openBell(page);
    const r = await rows(page);
    const t = Object.fromEntries(r.map(x => [x.v, x.t]));
    ok(t["loan:L1"] === "Parcela a receber vencida", "pt-BR: parcela vencida");
    ok(t["loan:L2"] === "Pagamento vence hoje", "pt-BR: pagamento hoje");
    ok(t["loan:L3"] === "Parcela a receber vence em 2 dias", "pt-BR: vence em 2 dias");
    ok(t["card:cf-card-c1"] === "Fatura vence em 1 dia", "pt-BR: fatura");
    ok(t["radar"] === "1 notificação para conferir", "pt-BR: radar");
    ok(t["planned"] === "1 lançamento planejado para confirmar", "pt-BR: planejados");
    ok(
      (await page.evaluate(() => document.querySelector("#sheet h2")?.textContent)) === "Notificações",
      "pt-BR: título do painel"
    );
    await page.screenshot({ path: OUT + "/eventos-pt-BR.png" });
    await ctx.close();
  }

  for (const width of [360, 393, 412]) {
    const { ctx, page } = await open({ viewport: { width, height: 800 } });
    await seed(page);
    await openBell(page);
    const m = await page.evaluate(() => ({
      overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      rowOverflow: [...document.querySelectorAll("#sheet .bell-row")].some(r => r.scrollWidth > r.clientWidth + 1),
    }));
    ok(m.overflow <= 0 && !m.rowOverflow, width + "px: no overflow");
    await ctx.close();
  }

  ok(!errors.length, "no page errors: " + errors.join(" | "));
  await browser.close();
  process.exit(fails ? 1 : 0);
})();
