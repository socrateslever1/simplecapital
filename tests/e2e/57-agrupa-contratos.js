const { chromium, appUrl, launchOptions, outDir } = require("./harness");
const OUT = outDir("57-agrupa-contratos");
let fails = 0;
const ok = (c, m) => {
  console.log((c ? "PASS " : "FAIL ") + m);
  if (!c) fails++;
};
/* One card per client on the Capital (Assets) list: a client with several contracts
   groups into a single header (total debt, overdue badge, "+N") with an expandable
   contract detail, each contract keeping its Receber; a single-contract client and
   a homonym with another client id stay plain rows. */
(async () => {
  const browser = await chromium.launch(launchOptions);
  const ctx = await browser.newContext({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
    locale: "en-CA",
  });
  await ctx.addInitScript(() => {
    window.Android = {
      setReminders() {},
      requestNotifications() {},
      takeActions() {
        return "[]";
      },
      getColors() {
        return null;
      },
      setBars() {},
      saveFile() {},
    };
  });
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", e => errors.push(e.message));
  await page.goto(appUrl);
  await page.evaluate(() => {
    const f = n => {
      const y = new Date();
      y.setDate(y.getDate() + n);
      return (
        y.getFullYear() + "-" + String(y.getMonth() + 1).padStart(2, "0") + "-" + String(y.getDate()).padStart(2, "0")
      );
    };
    const loan = (id, person, clientId) => ({
      id,
      ts: 1,
      kind: "lend",
      person,
      clientId,
      account: "w",
      date: f(-40),
      note: "MONTHLY · 10%",
      status: "open",
    });
    const draw = (id, loanId, amount, onTop, due) => ({
      id,
      ts: 1,
      type: "loan",
      dir: "out",
      loan: loanId,
      principal: true,
      amount,
      ...(onTop ? { onTop } : {}),
      due,
      account: "w",
      date: f(-40),
      note: "",
    });
    localStorage.setItem(
      "simplecapital:v1",
      JSON.stringify({
        v: 8,
        settings: { cur: "BRL", lastCheck: f(0) },
        accounts: [{ id: "w", name: "Carteira", type: "cash", currency: "BRL", opening: 10000 }],
        loans: [
          loan("cf-loan-11111111-a", "Maria Silva", "cli-1"),
          loan("cf-loan-22222222-b", "Maria Silva", "cli-1"),
          loan("cf-loan-33333333-c", "Maria Silva", "cli-1"),
          loan("cf-loan-44444444-d", "Maria Silva", "cli-1"),
          loan("cf-loan-55555555-e", "João Souza", "cli-9"),
          loan("cf-loan-66666666-f", "Maria Silva", "cli-2"),
        ],
        txns: [
          draw("d1", "cf-loan-11111111-a", 800, 110, f(-13)),
          draw("d2", "cf-loan-22222222-b", 600, 50, f(-4)),
          draw("d3", "cf-loan-33333333-c", 500, 0, f(18)),
          draw("d4", "cf-loan-44444444-d", 380, 0, f(6)),
          {
            id: "p4",
            ts: 2,
            type: "loan",
            dir: "in",
            loan: "cf-loan-44444444-d",
            amount: 100,
            account: "w",
            date: f(-2),
            note: "",
          },
          draw("d5", "cf-loan-55555555-e", 300, 0, f(10)),
          draw("d6", "cf-loan-66666666-f", 200, 0, f(10)),
        ],
      })
    );
  });
  await page.reload();
  await page.click('#nav [data-v="assets"]');
  await page.waitForTimeout(200);
  const listText = async () => (await page.textContent("#loans-list")).replace(/\s+/g, " ").trim();
  const count = sel => page.evaluate(s => document.querySelectorAll(s).length, sel);

  ok((await count('[data-act="loan-group-toggle"]')) === 1, "one grouped client card");
  let t = await listText();
  ok(t.includes("Maria Silva") && t.includes("4 contratos") && t.includes("+3"), "header: name, 4 contratos, +3: " + t);
  ok(t.includes("DÍVIDA TOTAL") && t.includes("2,340.00"), "header: total debt 2,340.00");
  ok(t.includes("EM ATRASO") && t.includes("1,560.00"), "header: overdue badge with the overdue sum");
  ok(t.includes("João Souza"), "single-contract client stays a plain row");
  ok((await count("#loans-list .recvbtn")) === 2, "Receber only on the two single rows before expanding");
  const chips = await page.evaluate(() =>
    [...document.querySelectorAll('[data-act="loan-flt"]')].map(b => b.textContent.replace(/\s+/g, " ").trim())
  );
  /* labels are the i18n ones (en here); the counts are client cards, not contracts */
  ok(chips.join("|") === "All3|Overdue1|7 days1|Partial1", "chip counts count client cards: " + chips.join("|"));

  await page.click('[data-act="loan-group-toggle"]');
  await page.waitForTimeout(150);
  t = await listText();
  ok(t.includes("DETALHAMENTO DOS CONTRATOS"), "detail expands under the header");
  ok((await count(".grp-detail .recvbtn")) === 4, "each contract keeps its Receber");
  ok(t.includes("ATRASADO HÁ 13 DIAS") && t.includes("FALTAM 6 DIAS"), "due text per contract: " + t);
  ok(
    t.includes("Mensal · 10%") && !t.includes("#11111111"),
    "modality badge shown without leaking internal UUID fragment"
  );
  ok(t.includes("CAP") && t.includes("JUROS"), "capital/interest split shown");

  await page.click('[data-act="loan-flt"][data-v="late"]');
  await page.waitForTimeout(150);
  t = await listText();
  ok(t.includes("Maria Silva") && !t.includes("João Souza"), "late filter keeps the client with an overdue contract");
  await page.click('[data-act="loan-flt"][data-v="all"]');
  await page.fill("#loan-q", "joao");
  await page.waitForTimeout(200);
  t = await listText();
  ok(t.includes("João Souza") && !t.includes("4 contratos"), "accentless search finds the single client only");
  await page.fill("#loan-q", "maria");
  await page.waitForTimeout(200);
  ok((await count('[data-act="loan-group-toggle"]')) === 1, "search by name finds the grouped card");

  /* clientId survives a reload (migrate keeps it), so the grouping is stable */
  await page.reload();
  await page.click('#nav [data-v="assets"]');
  await page.waitForTimeout(200);
  ok((await count('[data-act="loan-group-toggle"]')) === 1, "grouping survives reload");
  ok(!errors.length, "no page errors: " + errors.join("; "));
  await page.screenshot({ path: OUT + "/agrupa.png" });
  await browser.close();
  console.log(fails ? fails + " FAILURES" : "all checks passed");
  process.exit(fails ? 1 : 0);
})();
