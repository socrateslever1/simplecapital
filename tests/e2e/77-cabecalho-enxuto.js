// Cabeçalho enxuto das folhas + ações proporcionais (25/12/2026, paridade
// CapitalFlow 1.0.1123): fechar circular de 48px integrado à linha do título,
// subtítulo curto e conteúdo primeiro na caixa/folha automática, ações do
// cartão preenchendo a linha sem cobrir conteúdo, conferir saldos sem
// cabeçalho empilhado nem nome partido no meio da palavra, voltar circular
// nas Configurações e barra inferior de 60px com alvo preservado.
// Nenhuma baixa/recebimento real: só abrir folhas e medir.
const { chromium, appUrl, launchOptions, outDir } = require("./harness");
outDir("77-cabecalho-enxuto");
let fails = 0;
const ok = (c, m) => {
  console.log((c ? "PASS " : "FAIL ") + m);
  if (!c) fails++;
};
const settle = page => page.waitForTimeout(300);

(async () => {
  const browser = await chromium.launch(launchOptions);
  const ctx = await browser.newContext({ viewport: { width: 393, height: 852 }, locale: "pt-BR", uiLang: "pt-BR" });
  await ctx.addInitScript(() => {
    window.Android = {
      setWidget() {},
      setReminders() {},
      takeActions() {
        return "[]";
      },
      getColors() {
        return null;
      },
      setBars() {},
      requestNotifications() {},
      ready() {},
      bankNotificationPreview(banks) {
        const selected = new Set(JSON.parse(banks));
        return JSON.stringify({
          allowed: true,
          connected: true,
          items: JSON.parse(localStorage.getItem("__items") || "[]").filter(i => selected.has(i.bank)),
        });
      },
    };
  });
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", e => errors.push(e.message));
  await page.goto(appUrl);
  await page.evaluate(() => {
    const now = Date.now();
    const day = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Manaus" }).format(new Date(now));
    localStorage.setItem(
      "simplecapital:v1",
      JSON.stringify({
        v: 8,
        settings: {
          cur: "BRL",
          bankNotifAuto: false,
          remind: { daily: false, time: "21:00", dues: false, dueTime: "09:00", check: false },
        },
        accounts: [
          { id: "cf-acc-nu", name: "Nubank", type: "bank", currency: "BRL", opening: 3000 },
          { id: "cf-acc-br", name: "Bradesco", type: "bank", currency: "BRL", opening: 8000 },
        ],
        txns: [
          {
            id: "tx1",
            ts: now - 3600000,
            type: "expense",
            amount: 42.9,
            account: "cf-acc-nu",
            cat: "food",
            date: day,
            payee: "Mercado Exemplo",
            note: "",
          },
        ],
        loans: [],
        plans: [],
        assets: [],
      })
    );
    localStorage.setItem(
      "__items",
      JSON.stringify([
        { bank: "uber", kind: "Corrida", cents: 1875, merchant: "", cardLast4: "", at: now - 120000 },
        {
          bank: "nubank",
          kind: "Pix recebido",
          cents: 20000,
          merchant: "Marina Alves Prado",
          cardLast4: "",
          at: now - 3600000,
        },
      ])
    );
  });
  await page.reload();
  await settle(page);

  /* barra inferior: 60px, alvo inteiro do botão */
  const nav = await page.evaluate(() => {
    const bar = document.querySelector(".nav .in");
    const btn = document.querySelector(".nav button");
    return bar && btn ? { bar: bar.getBoundingClientRect().height, btn: btn.getBoundingClientRect().height } : null;
  });
  ok(nav && nav.bar === 60 && nav.btn >= 48, "barra inferior 60px com alvo preservado: " + JSON.stringify(nav));

  /* caixa de sugestões: cabeçalho enxuto, fechar circular 48px na linha do título */
  await page.evaluate(() => openBankNotifInbox());
  await settle(page);
  const head = await page.evaluate(() => {
    const h = document.querySelector("#sheet .h");
    const title = h.querySelector("h2").getBoundingClientRect();
    const close = h.querySelector(".icon").getBoundingClientRect();
    const bg = getComputedStyle(h.querySelector(".icon")).backgroundColor;
    const hint = document.querySelector("#sheet .bn-hint");
    const card = document.querySelector("#sheet .bn-card").getBoundingClientRect();
    return {
      closeW: close.width,
      closeH: close.height,
      sameLine: Math.abs(close.top + close.height / 2 - (title.top + title.height / 2)) <= 4,
      bg,
      hint: !!hint,
      contentGap: hint ? card.top - hint.getBoundingClientRect().bottom : 999,
      text: document.querySelector("#sheet").textContent,
    };
  });
  ok(head.closeW >= 48 && head.closeH >= 48, "fechar com alvo de 48px");
  ok(head.sameLine, "fechar integrado à linha do título");
  ok(head.bg !== "rgba(0, 0, 0, 0)" && head.bg !== "transparent", "fechar circular com fundo: " + head.bg);
  ok(head.hint && head.contentGap <= 48, "subtítulo enxuto e conteúdo logo abaixo (gap " + head.contentGap + "px)");
  ok(/Para conferir \(2\)/.test(head.text), "pendentes com contagem no cabeçalho da lista");

  /* ações proporcionais: linha fecha cheia, alvo de 48px, sem corte */
  for (const w of [360, 393, 412]) {
    await page.setViewportSize({ width: w, height: 852 });
    await settle(page);
    const acts = await page.evaluate(() => {
      const card = document.querySelector("#sheet .bn-card");
      const row = card.querySelector(".bn-acts");
      const btns = [...row.querySelectorAll(".bn-act")];
      const firstRowTop = btns[0].getBoundingClientRect().top;
      const firstRow = btns.filter(b => Math.abs(b.getBoundingClientRect().top - firstRowTop) <= 2);
      const rowRect = row.getBoundingClientRect();
      const filled =
        firstRow[firstRow.length - 1].getBoundingClientRect().right - firstRow[0].getBoundingClientRect().left;
      return {
        overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
        minH: Math.min(...btns.map(b => b.getBoundingClientRect().height)),
        fillRatio: filled / rowRect.width,
      };
    });
    ok(acts.overflow <= 0, "sem corte horizontal em " + w + "px");
    ok(acts.minH >= 48, "ações com alvo de 48px em " + w + "px");
    ok(acts.fillRatio > 0.92, "ações preenchendo a linha em " + w + "px (" + acts.fillRatio.toFixed(2) + ")");
  }
  await page.setViewportSize({ width: 393, height: 852 });
  await page.evaluate(() => {
    BACKTO = null;
    BANK_NOTIF_RETURN = null;
    closeSheet();
  });
  await settle(page);

  /* conferir saldos: sem cabeçalho empilhado, nome sem partir no meio */
  await page.evaluate(() => {
    checkAsked = today();
    openBalanceCheck();
  });
  await settle(page);
  const check = await page.evaluate(() => {
    const sheet = document.querySelector("#sheet");
    const q = sheet.querySelector(".check .ck-q");
    const names = [...sheet.querySelectorAll(".ckrow .nm")].map(e => ({
      text: e.textContent.trim(),
      lines: Math.round(e.getBoundingClientRect().height / parseFloat(getComputedStyle(e).lineHeight || 20)),
      wrap: getComputedStyle(e).overflowWrap,
    }));
    return { q: q ? q.textContent : "", h2s: sheet.querySelectorAll(".check h2").length, names };
  });
  ok(check.h2s === 0 && check.q.length > 0, "saudação e pergunta juntas, sem segundo cabeçalho");
  ok(
    check.names.every(n => n.wrap !== "anywhere"),
    "nome da conta não parte no meio da palavra: " + JSON.stringify(check.names)
  );
  await page.evaluate(() => {
    BACKTO = null;
    closeSheet();
  });
  await settle(page);

  /* Configurações: voltar circular de 48px integrado ao título */
  await page.evaluate(() => {
    V.screen = "settings";
    render();
  });
  await settle(page);
  const back = await page.evaluate(() => {
    const btn = document.querySelector(".appbar > .icon:first-child");
    const r = btn.getBoundingClientRect();
    return { w: r.width, h: r.height, bg: getComputedStyle(btn).backgroundColor };
  });
  ok(back.w >= 48 && back.h >= 48 && back.bg !== "rgba(0, 0, 0, 0)", "voltar circular de 48px nas Configurações");
  ok(errors.length === 0, "sem erros de página: " + JSON.stringify(errors));
  await browser.close();
  console.log(fails ? fails + " FAILED" : "ALL PASSED");
  process.exit(fails ? 1 : 0);
})().catch(error => {
  console.error(error);
  process.exit(1);
});
