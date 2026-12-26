/* Item 38 (26/12/2026, print do Sócrates): home espremida — o detalhe da
   separação (Consumo/Retornável/Transf./fatura/Teto) não fica fixo
   colado nos ícones de baixo do círculo. Padrão: só Consumo + chips
   Hoje/7/15/30/Mês, círculo respirando. Tocar num período faz a
   informação descer suavemente em cartão sobre a tela (sem espremer
   círculo nem empurrar botões); tocar fora (ou Esc, ou no mesmo
   período) some suavemente. Folha da conta mantém o bloco inteiro. */
const { chromium, appUrl, launchOptions, outDir } = require("./harness");
outDir("84-home-detalhe-consumo");
let fails = 0;
const ok = (c, m) => {
  console.log((c ? "PASS " : "FAIL ") + m);
  if (!c) fails++;
};

(async () => {
  const browser = await chromium.launch(launchOptions);
  for (const [width, height] of [
    [360, 800],
    [393, 852],
    [412, 915],
  ]) {
    const ctx = await browser.newContext({
      viewport: { width, height },
      locale: "pt-BR",
      uiLang: "pt-BR",
      colorScheme: "dark",
    });
    await ctx.addInitScript(() => {
      window.Android = {
        getColors: () => null,
        setBars() {},
        setWidget() {},
        setReminders() {},
        takeActions: () => "[]",
        requestNotifications() {},
        ready() {},
      };
    });
    const page = await ctx.newPage();
    const errors = [];
    page.on("pageerror", e => errors.push(e.message));
    await page.goto(appUrl);
    await page.evaluate(() => {
      S = blank();
      S.settings.cur = "BRL";
      S.settings.lastCheck = today();
      S.settings.theme = "dark";
      S.settings.bankNotifAuto = false;
      S.accounts = [
        { id: "nu", name: "Nubank", type: "bank", currency: "BRL", opening: 227.23 },
        { id: "c6", name: "C6 Bank", type: "card", currency: "BRL", opening: -1450.9 },
        { id: "brad", name: "Bradesco", type: "bank", currency: "BRL", opening: 6441.78 },
        { id: "pay99", name: "99Pay", type: "bank", currency: "BRL", opening: 12.73 },
      ];
      const ids = (S.cats || []).filter(c => c.kind !== "in").map(c => c.id);
      [420, 310, 260, 190, 150, 120, 95, 80, 65, 48, 32, 18, 12, 9].forEach((a, i) =>
        S.txns.push({
          id: "e" + i,
          ts: i + 1,
          date: today(),
          type: "expense",
          amount: a,
          account: "nu",
          cat: ids[i % ids.length] || "food",
          note: "",
        })
      );
      S.txns.push({
        id: "r1",
        ts: 90,
        date: today(),
        type: "expense",
        amount: 1000,
        account: "nu",
        cat: "other",
        note: "",
        cfType: "LOAN_DISBURSEMENT",
        cfContract: "ct1",
      });
      S.txns.push({
        id: "t1",
        ts: 91,
        date: today(),
        type: "transfer",
        amount: 500,
        account: "nu",
        to: "brad",
        note: "",
      });
      save();
      V.screen = "home";
      render();
    });
    await page.evaluate(() => document.fonts.ready);
    await page.waitForTimeout(300);
    const label = width + "px";
    const measure = () =>
      page.evaluate(() => {
        const box = s => {
          const e = document.querySelector(s);
          if (!e) return null;
          const r = e.getBoundingClientRect();
          return { top: r.top, bottom: r.bottom, left: r.left, right: r.right, w: r.width, h: r.height };
        };
        const detail = document.querySelector(".spenddetail");
        const cs = detail ? getComputedStyle(detail) : null;
        const tiles = [...document.querySelectorAll("#ring .rt")].map(e => {
          const ci = e.querySelector(".ci").getBoundingClientRect();
          const cp = e.querySelector(".cp");
          return {
            icon: { top: ci.top, bottom: ci.bottom, left: ci.left, right: ci.right },
            pctBottom: cp && cp.textContent.trim() ? cp.getBoundingClientRect().bottom : 0,
          };
        });
        let overlap = 0;
        for (let i = 0; i < tiles.length; i++)
          for (let j = i + 1; j < tiles.length; j++) {
            const a = tiles[i].icon,
              b = tiles[j].icon;
            if (
              Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 &&
              Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 1
            )
              overlap++;
          }
        return {
          ring: box("#ring"),
          donut: box(".dwrap"),
          spendwrap: box(".spendwrap"),
          balbar: box(".balbar"),
          fabs: box(".fabs"),
          loanbtns: box(".loanbtns"),
          nav: box(".nav"),
          detail: box(".spenddetail"),
          detailOpacity: cs ? cs.opacity : null,
          detailVisibility: cs ? cs.visibility : null,
          detailTransition: cs ? cs.transitionDuration : null,
          open: document.querySelector(".spendwrap.spendhome")?.classList.contains("open"),
          pctBottom: Math.max(...tiles.map(t => t.pctBottom)),
          iconOverlap: overlap,
          iconsIn: tiles.every(t => t.icon.left >= 0 && t.icon.right <= innerWidth && t.icon.top >= 0),
          overflowX: document.documentElement.scrollWidth - innerWidth,
          appOver: document.querySelector("#app").scrollHeight - document.querySelector("#app").clientHeight,
        };
      });

    /* fechado: home respirando, sem bloco fixo */
    let m = await measure();
    ok(
      m.open === false && m.detailVisibility === "hidden" && m.detailOpacity === "0",
      label + " fechado: detalhe escondido"
    );
    ok(m.spendwrap.h <= 32, label + " fechado: só a linha Consumo+chips (" + Math.round(m.spendwrap.h) + "px)");
    ok(
      m.balbar.top - m.ring.bottom <= 44,
      label + " fechado: sem vão morto círculo→indicador (" + Math.round(m.balbar.top - m.ring.bottom) + "px)"
    );
    ok(
      m.spendwrap.top - m.pctBottom >= 12,
      label + " fechado: respiro sob os % de baixo (" + Math.round(m.spendwrap.top - m.pctBottom) + "px)"
    );
    ok(m.iconOverlap === 0 && m.iconsIn, label + " fechado: ícones do círculo sem sobreposição nem corte");
    ok(m.overflowX <= 0 && m.appOver <= 1, label + " fechado: sem rolagem nem overflow");
    ok(m.loanbtns.bottom <= m.nav.top + 1, label + " fechado: Dívida/Emprestar acima da navegação");
    const closed = m;
    await page.screenshot({ path: "output/84-home-detalhe-consumo/" + width + "-fechado.png" });

    /* tocar Hoje: desce suavemente, sem espremer nada */
    await page.click('#app [data-act="spend-win"][data-v="day"]');
    await page.waitForTimeout(450);
    m = await measure();
    const detailText = await page.textContent(".spenddetail");
    ok(
      m.open === true && m.detailVisibility === "visible" && m.detailOpacity === "1",
      label + " aberto: detalhe visível"
    );
    ok(
      detailText.includes("Consumo") && detailText.includes("Retornável") && detailText.includes("Transf./fatura"),
      label + " aberto: separação completa no cartão"
    );
    ok(
      Math.abs(m.ring.top - closed.ring.top) <= 1 &&
        Math.abs(m.ring.bottom - closed.ring.bottom) <= 1 &&
        Math.abs(m.donut.w - closed.donut.w) <= 1,
      label + " aberto: círculo não espreme nem pula"
    );
    ok(
      Math.abs(m.fabs.top - closed.fabs.top) <= 1 && Math.abs(m.loanbtns.top - closed.loanbtns.top) <= 1,
      label + " aberto: botões inferiores não são empurrados"
    );
    ok(m.detail.bottom <= m.fabs.top + 2, label + " aberto: cartão não cobre −/transferência/+");
    ok(m.detail.left >= 0 && m.detail.right <= width, label + " aberto: cartão inteiro na largura");
    ok(
      m.detailTransition && m.detailTransition.split(",").some(d => parseFloat(d) >= 0.2),
      label + " aberto: transição suave (" + m.detailTransition + ")"
    );
    ok(
      (await page.getAttribute('#app [data-act="spend-win"][data-v="day"]', "aria-expanded")) === "true",
      label + " aberto: chip anuncia expandido"
    );
    await page.screenshot({ path: "output/84-home-detalhe-consumo/" + width + "-aberto.png" });

    /* trocar de período mantém aberto e troca os valores */
    await page.click('#app [data-act="spend-win"][data-v="week"]');
    await page.waitForTimeout(200);
    m = await measure();
    ok(m.open === true, label + " trocar p/ 7d mantém aberto");
    ok((await page.textContent(".spenddetail")).includes("7 dias"), label + " detalhe segue o período tocado");

    /* tocar no mesmo período fecha */
    await page.click('#app [data-act="spend-win"][data-v="week"]');
    await page.waitForTimeout(450);
    m = await measure();
    ok(m.open === false && m.detailVisibility === "hidden", label + " mesmo período fecha");

    /* reabrir e tocar fora some */
    await page.click('#app [data-act="spend-win"][data-v="month"]');
    await page.waitForTimeout(450);
    ok((await measure()).open === true, label + " reabre no Mês");
    await page.mouse.click(8, Math.round(closed.ring.top + 8));
    await page.waitForTimeout(450);
    m = await measure();
    ok(m.open === false && m.detailVisibility === "hidden", label + " tocar fora fecha");
    ok(Math.abs(m.ring.bottom - closed.ring.bottom) <= 1, label + " fechou: home volta ao estado respirando");

    /* Esc fecha também */
    await page.click('#app [data-act="spend-win"][data-v="d15"]');
    await page.waitForTimeout(450);
    await page.keyboard.press("Escape");
    await page.waitForTimeout(450);
    ok((await measure()).open === false, label + " Esc fecha");

    if (width === 393) {
      /* folha da conta: bloco inteiro visível, como antes */
      await page.click('.strip [data-act="acc-open"][data-v="nu"]');
      await page.waitForSelector("#sheet .spendwrap");
      const sheetText = await page.textContent("#sheet .spendwrap");
      ok(
        sheetText.includes("Consumo") && sheetText.includes("Retornável") && sheetText.includes("Transf./fatura"),
        "folha da conta mantém a separação visível"
      );
      ok((await page.locator("#sheet .spenddetail").count()) === 0, "folha da conta sem cartão flutuante");
      await page.click('#sheet [data-act="spend-win"][data-v="d30"]');
      await page.waitForTimeout(150);
      ok(
        (await page.getAttribute('#sheet [data-act="spend-win"][data-v="d30"]', "aria-pressed")) === "true",
        "folha da conta troca o período"
      );
      await page.click('#sheet [data-act="close"]');
    }
    ok(errors.length === 0, label + " sem erros de página: " + JSON.stringify(errors));
    await ctx.close();
  }
  await browser.close();
  console.log(fails ? fails + " FAILED" : "ALL PASSED");
  process.exit(fails ? 1 : 0);
})().catch(error => {
  console.error(error);
  process.exit(1);
});
