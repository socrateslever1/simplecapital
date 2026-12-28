/* Defeitos leves do teste no navegador (28/12/2026): aviso cobrindo
   botões/campos, busca vazia em branco, "Patrimônio líquido" duplicado
   no cartão 5/6, parênteses vazios no teto sem moeda, "0 lançamento"
   e contagem Barras × cartão divergente, Transferir com uma conta
   caindo direto no cadastro. */
const { chromium, appUrl, launchOptions, outDir } = require("./harness");
const path = require("path");
const dir = outDir("94-defeitos-leves");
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
    const ctx = await browser.newContext({ viewport: { width, height }, locale: "pt-BR", uiLang: "pt-BR" });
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
      S.settings.bankNotifAuto = false;
      S.accounts = [{ id: "a", name: "Conta Teste", type: "bank", currency: "BRL", opening: 1000 }];
      S.loans = [
        {
          id: "L1",
          kind: "lend",
          person: "Cliente Teste",
          amount: 100,
          account: "a",
          date: today(),
          due: "",
          note: "",
          status: "open",
        },
      ];
      S.txns = [
        { id: "e1", ts: 1, date: today(), type: "expense", amount: 60, account: "a", cat: "groceries", note: "" },
        {
          id: "p1",
          ts: 2,
          date: today(),
          type: "loan",
          amount: 100,
          account: "a",
          dir: "out",
          loan: "L1",
          principal: true,
          note: "",
        },
      ];
      save();
      V.screen = "home";
      render();
    });
    await page.waitForTimeout(200);
    const label = width + "px" + (scale > 1 ? " texto1.3" : "");

    const home = await page.evaluate(() => {
      snack("Conta Teste adicionada", () => {});
      const s = document.querySelector(".snack"),
        sr = s.getBoundingClientRect(),
        overlap = sel =>
          [...document.querySelectorAll(sel)].some(el => {
            const r = el.getBoundingClientRect();
            return sr.left < r.right && sr.right > r.left && sr.top < r.bottom && sr.bottom > r.top;
          });
      return {
        top: Math.round(sr.top),
        pointer: getComputedStyle(s).pointerEvents,
        undoPointer: getComputedStyle(s.querySelector("button")).pointerEvents,
        coversLoan: overlap(".loanbtns .fbtn"),
        coversFabs: overlap(".fabs .fab"),
        bar: document.querySelector(".balbar").textContent.replace(/\s+/g, " ").trim(),
        zero: T("home.entries", { count: 0 }),
        one: T("home.entries", { count: 1 }),
        bars: presBars(
          outCats(),
          {
            by: { groceries: 60 },
            spent: 60,
            got: 0,
            cur: "BRL",
            items: [{ cat: "groceries", amount: 60, date: today() }],
            ps: today(),
            pe: today(),
          },
          330
        ).replace(/<[^>]+>/g, " "),
      };
    });
    ok(
      home.top < 120 && !home.coversLoan && !home.coversFabs,
      label + " aviso no topo, sem cobrir Dívida/Emprestar nem −/⇄/+ " + JSON.stringify(home.top)
    );
    ok(home.pointer === "none" && home.undoPointer === "auto", label + " aviso não rouba toque, Desfazer sim");
    ok(home.bar.includes("2 lançamentos"), label + " cartão conta gasto + empréstimo: " + home.bar);
    ok(
      home.zero === "0 lançamentos" && home.one === "1 lançamento",
      label + " plural do zero: " + home.zero + " / " + home.one
    );
    ok(
      /Gastos\s+1/.test(home.bars) && !/Lançamentos\s+1/.test(home.bars),
      label + " Barras diz Gastos 1 (só despesas), não Lançamentos 1"
    );
    await page.screenshot({ path: path.join(dir, "home-" + width + (scale > 1 ? "-texto13" : "") + ".png") });

    /* barra de saldo com 2 painéis essenciais (28/12/2026): nenhum
       repete legenda, e o de patrimônio saiu da barra */
    const panels = await page.evaluate(() => {
      hideSnack();
      const out = [];
      for (let i = 0; i < 2; i++) {
        out.push(document.querySelector(".balbar").textContent.replace(/\s+/g, " ").trim());
        stepHomeBalance(1);
      }
      return out;
    });
    ok(
      panels[0].includes("Saldo em contas") &&
        panels[1].includes("Crédito disponível") &&
        panels.every(t => (t.match(/Patrimônio líquido/g) || []).length === 0),
      label + " barra 1/2 e 2/2 sem Patrimônio líquido: " + panels.join(" | ")
    );

    if (width === 393) {
      const search = await page.evaluate(() => {
        openFind();
        return document.querySelector("#hbody").textContent.replace(/\s+/g, " ").trim();
      });
      ok(search.includes("Digite um nome, categoria, conta ou valor"), "busca vazia explica o que digitar: " + search);
      await page.evaluate(() => findBack());

      const cap = await page.evaluate(() => {
        const keep = { cur: S.settings.cur, accounts: S.accounts };
        S.settings.cur = "";
        S.accounts = [];
        const semMoeda = capConfigHtml("x-");
        S.settings.cur = keep.cur;
        S.accounts = keep.accounts;
        return { semMoeda, comMoeda: capConfigHtml("x-") };
      });
      ok(!cap.semMoeda.includes("()") && cap.semMoeda.includes("Por dia<"), "teto sem moeda: sem parênteses vazios");
      ok(
        cap.comMoeda.includes("Por dia (BRL)") && cap.comMoeda.includes("Em 7 dias (BRL)"),
        "teto com moeda: moeda no rótulo"
      );

      const dlg = await page.evaluate(() => {
        trSheet(); // uma conta só
        const pop = document.querySelector("#pop .dialog");
        return {
          text: pop ? pop.textContent.replace(/\s+/g, " ").trim() : "",
          sheet: document.querySelector("#sheet h2") ? document.querySelector("#sheet h2").textContent : "",
        };
      });
      ok(
        dlg.text.includes("Adicione uma segunda conta para transferir") &&
          dlg.text.includes("entre as suas próprias contas"),
        "Transferir com uma conta explica antes: " + dlg.text
      );
      ok(!dlg.sheet, "e não joga direto no cadastro de conta: " + JSON.stringify(dlg.sheet));
      await page.click('#pop [data-act="pd-close"]');
      ok(!(await page.$("#pop .dialog")) && !(await page.$("#sheet h2")), "Cancelar sai sem beco");
      await page.evaluate(() => trSheet());
      await page.click('#pop [data-act="ask-ok"]');
      await page.waitForTimeout(150);
      const sheet = await page.evaluate(() => (document.querySelector("#sheet h2") || {}).textContent || "");
      ok(sheet === "Nova conta", "Adicionar conta abre o cadastro, e ao salvar volta para Transferir: " + sheet);
    }
    ok(errors.length === 0, label + " sem erros de página " + JSON.stringify(errors));
    await ctx.close();
  }
  await browser.close();
  console.log(fails ? fails + " FAILED" : "ALL PASSED");
  process.exitCode = fails ? 1 : 0;
})().catch(e => {
  console.error(e);
  process.exitCode = 1;
});
