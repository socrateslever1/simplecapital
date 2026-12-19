const assert = require("node:assert/strict");
const { chromium, appUrl, launchOptions } = require("./harness");

(async () => {
  const browser = await chromium.launch(launchOptions);
  try {
    for (const theme of ["light", "dark"]) {
      const context = await browser.newContext({
        viewport: { width: 320, height: 760 },
        locale: "pt-BR",
        uiLang: "pt-BR",
        timezoneId: "America/Manaus",
        colorScheme: theme,
      });
      // All fixtures are synthetic; no real account, network request or financial write.
      await context.route("https://**/*", route => route.abort());
      const page = await context.newPage();
      const errors = [];
      page.on("pageerror", error => errors.push(error.message));
      await page.goto(appUrl);
      await page.evaluate(() => {
        const date = delta => {
          const now = new Date(cfTodayManaus() + "T12:00:00Z");
          now.setUTCDate(now.getUTCDate() + delta);
          return now.toISOString().slice(0, 10);
        };
        const rows = [
          { number: 1, dueDate: date(-30), paidAmount: 83 },
          { number: 2, dueDate: date(-10), paidAmount: 20 },
          { number: 3, dueDate: date(5), paidAmount: 25 },
          { number: 4, dueDate: date(10), paidAmount: 83 },
          { number: 5, dueDate: date(20), paidAmount: 0 },
        ].map(r => ({
          id: "p" + r.number,
          agreementId: "agreement",
          amount: 83,
          status: r.paidAmount === 83 ? "PAGO" : r.paidAmount ? "PARCIAL" : "PENDENTE",
          ...r,
        }));
        localStorage.setItem(
          "sc_cf_contratos",
          JSON.stringify({
            v: 2,
            rows: [
              {
                id: "schedule-test",
                status: "EM_ACORDO",
                billingCycle: "INSTALLMENT_FIXED",
                acordoAtivoId: "agreement",
              },
            ],
          })
        );
        localStorage.setItem("sc_cf_parcelas", JSON.stringify({ v: 2, rows: [] }));
        localStorage.setItem(
          "sc_cf_acordos",
          JSON.stringify({
            v: 2,
            rows: [
              {
                id: "agreement",
                loanId: "schedule-test",
                status: "ATIVO",
                installments: rows.reverse(),
              },
            ],
          })
        );
        localStorage.setItem(
          "sc_supabase_session",
          JSON.stringify({
            access_token: "test",
            refresh_token: "test",
            expires_at: Math.floor(Date.now() / 1000) + 86400,
            user: { id: "fixture" },
            lastSync: Date.now(),
          })
        );
        CF_META_CACHE = { raw: "", value: null };
        // Render the real schedule within the real sheet, using canonical data and styles.
        showSheet(
          "#sheet",
          "sheet",
          "sheet-bg",
          "close",
          "Contrato de teste",
          sbScheduleHtml({ id: "cf-loan-schedule-test" })
        );
      });
      assert.equal(
        await page.locator(".cf-schedule-scroll").evaluate(el => getComputedStyle(el).overflowY),
        "visible",
        "schedule must use the sheet scroll, not a separate viewport"
      );
      assert.equal(await page.locator(".cf-schedule-scroll .cf-installment-card").count(), 5, "individual cards");
      assert.equal(await page.getByText("Quitadas (2)", { exact: true }).count(), 1, "paid group has its own label");
      const rows = page.locator(".cf-schedule-scroll .tx[data-state]");
      assert.equal(await rows.count(), 5);
      const states = await rows.evaluateAll(elements => elements.map(e => e.getAttribute("data-state")));
      assert.deepEqual(states, ["overdue", "partial", "pending", "paid", "paid"]);
      const expectedCap = await page.evaluate(() => money(sbReceiveRows("schedule-test").rows[0].cap, "BRL"));
      assert.ok(
        (await rows.first().locator(".a").textContent()).includes(expectedCap),
        "row agrees with the receipt amount including overdue charges"
      );

      const titles = await rows.locator(".d").allTextContents();
      assert.deepEqual(
        titles.map(t => Number(t.match(/Parcela (\d+)/)[1])),
        [2, 3, 5, 1, 4]
      );
      assert.deepEqual(await rows.locator(".st").allTextContents(), [
        "Em atraso",
        "Parcial",
        "Pendente",
        "Quitada",
        "Quitada",
      ]);
      const colors = await rows
        .locator(".st")
        .evaluateAll(elements => elements.map(e => getComputedStyle(e).backgroundColor));
      assert.equal(new Set(colors).size, 4, "each status has its own color");
      assert.deepEqual(
        await rows.locator("xpath=self::button").evaluateAll(elements => elements.map(e => e.getAttribute("data-v"))),
        ["cf-loan-schedule-test|p2", "cf-loan-schedule-test|p3", "cf-loan-schedule-test|p5"]
      );
      assert.equal(
        await rows
          .filter({ has: page.locator(".st.cleared") })
          .locator("xpath=self::button")
          .count(),
        0
      );
      assert.ok(
        await rows.evaluateAll(elements =>
          elements.every(e => {
            const t = e.querySelector(".d").getBoundingClientRect();
            const date = e.querySelector(".s").getBoundingClientRect();
            return t.bottom <= date.top + 1 && e.scrollWidth <= e.clientWidth + 1;
          })
        ),
        "title, date and amount do not collide at 320px"
      );
      await page.evaluate(() => {
        document.documentElement.style.fontSize = "130%";
        fitFigures(document.querySelector("#sheet"));
      });
      assert.ok(
        await rows.evaluateAll(elements =>
          elements.every(e => {
            const subtitles = Array.from(e.querySelectorAll(".s"), n => n.getBoundingClientRect());
            return (
              subtitles.length === 2 &&
              subtitles[0].bottom <= subtitles[1].top + 1 &&
              e.scrollWidth <= e.clientWidth + 1
            );
          })
        ),
        "no subtitle overlap or horizontal overflow at 130% text size"
      );
      await page.evaluate(() => {
        const rows = sbReceiveRows("schedule-test").rows;
        showSheet("#sheet", "sheet", "sheet-bg", "close", "Receber", sbReceiveInstallmentChips(rows, "p2", false));
      });
      const selected = page.locator(".cf-recv-installment[aria-pressed=true]");
      assert.equal(await selected.locator(".st").textContent(), "Em atraso");
      assert.equal(await selected.locator(".cf-installment-amount").count(), 1, "amount is a separate field");
      assert.equal(await page.locator("details.cf-recv-picker").count(), 1, "long choices are collapsed");
      assert.deepEqual(errors, []);
      console.log(
        "PASS: " + theme + " — 5 rows, dates ordered, paid last, independent colors, immutable receipt IDs, 320px"
      );
      await context.close();
    }
  } finally {
    await browser.close();
  }
})().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
