/* Item 40 (27/12/2026, print do Sócrates): a seção Consumo da home
   vazava por cima da folha "Pegar dinheiro emprestado", sobrepondo
   "+ Adicionar taxas" — camada da home acima da folha. "Remova da
   frente toda essa sessão, deixe dentro de alguma tela onde não
   atrapalhe": a seção saiu da inicial e de qualquer overlay; o bloco
   inteiro (Consumo/Retornável/Transf./fatura/Teto) vive dentro da
   Carteira, no fluxo da página. Folha/modal fica acima de qualquer
   elemento da tela de trás. Folha da conta mantém o bloco. */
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
          balbar: box(".balbar"),
          loanbtns: box(".loanbtns"),
          nav: box(".nav"),
          spendwraps: document.querySelectorAll("#app .spendwrap").length,
          pctBottom: Math.max(...tiles.map(t => t.pctBottom)),
          iconOverlap: overlap,
          iconsIn: tiles.every(t => t.icon.left >= 0 && t.icon.right <= innerWidth && t.icon.top >= 0),
          overflowX: document.documentElement.scrollWidth - innerWidth,
          appOver: document.querySelector("#app").scrollHeight - document.querySelector("#app").clientHeight,
        };
      });

    /* inicial sem a seção: círculo respirando, nada sobreposto */
    let m = await measure();
    ok(m.spendwraps === 0, label + " inicial sem seção Consumo na frente");
    ok(
      m.balbar.top - m.ring.bottom <= 44,
      label + " sem vão morto círculo→indicador (" + Math.round(m.balbar.top - m.ring.bottom) + "px)"
    );
    ok(
      m.balbar.top - m.pctBottom >= 8,
      label + " respiro sob os % de baixo (" + Math.round(m.balbar.top - m.pctBottom) + "px)"
    );
    ok(m.iconOverlap === 0 && m.iconsIn, label + " ícones do círculo sem sobreposição nem corte");
    ok(m.overflowX <= 0 && m.appOver <= 1, label + " sem rolagem nem overflow");
    ok(m.loanbtns.bottom <= m.nav.top + 1, label + " Dívida/Emprestar acima da navegação");
    await page.screenshot({ path: "output/84-home-detalhe-consumo/" + width + "-inicial.png" });

    /* folha "Pegar dinheiro emprestado": nada da tela de trás por cima */
    await page.click('#app [data-act="loan-new"][data-v="borrow"]');
    await page.waitForSelector("#sheet .p");
    await page.waitForTimeout(350);
    const leak = await page.evaluate(() => {
      const panel = document.querySelector("#sheet .p").getBoundingClientRect();
      const bad = [];
      for (let y = panel.top + 6; y < panel.bottom - 4; y += 24)
        for (let x = panel.left + 6; x < panel.right - 4; x += 24) {
          const e = document.elementFromPoint(x, y);
          if (e && !e.closest("#sheet, #sheet2, #pop, .calc, .snack, .hmenu"))
            bad.push(e.className && e.className.baseVal !== undefined ? "svg" : String(e.className));
        }
      return { bad: [...new Set(bad)], text: document.querySelector("#sheet").textContent };
    });
    ok(leak.bad.length === 0, label + " folha sem vazamento da tela de trás: " + JSON.stringify(leak.bad));
    ok(
      !leak.text.includes("7d") || leak.text.includes("Adicionar taxas"),
      label + " folha sem chips de período por cima"
    );
    await page.screenshot({ path: "output/84-home-detalhe-consumo/" + width + "-folha-emprestimo.png" });
    await page.keyboard.press("Escape");
    await page.waitForTimeout(250);

    /* Carteira: bloco inteiro dentro da tela, troca de período no lugar */
    await page.evaluate(() => {
      V.screen = "liabs";
      render();
    });
    await page.click(".wallet-more > summary"); // gastos recolhidos na Carteira (28/12/2026)
    await page.waitForSelector("#app .spendwrap");
    const walletText = await page.textContent("#app .spendwrap");
    ok(
      walletText.includes("Consumo") && walletText.includes("Retornável") && walletText.includes("Transf./fatura"),
      label + " Carteira com a separação completa"
    );
    ok((await page.locator("#app .spenddetail, #app .spendhome").count()) === 0, label + " Carteira sem overlay");
    await page.click('#app [data-act="spend-win"][data-v="week"]');
    await page.waitForTimeout(150);
    ok(
      (await page.getAttribute('#app [data-act="spend-win"][data-v="week"]', "aria-pressed")) === "true",
      label + " Carteira troca o período"
    );
    await page.screenshot({ path: "output/84-home-detalhe-consumo/" + width + "-carteira.png" });

    if (width === 393) {
      /* folha da conta: bloco inteiro visível, como antes */
      await page.evaluate(() => {
        V.screen = "home";
        render();
      });
      await page.click('.strip [data-act="acc-open"][data-v="nu"]');
      await page.waitForSelector("#sheet .spendwrap");
      const sheetText = await page.textContent("#sheet .spendwrap");
      ok(
        sheetText.includes("Consumo") && sheetText.includes("Retornável") && sheetText.includes("Transf./fatura"),
        "folha da conta mantém a separação visível"
      );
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
