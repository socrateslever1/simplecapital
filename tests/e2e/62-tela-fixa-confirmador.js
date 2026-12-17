// Tela inicial fixa + confirmador suspenso (14/12/2026, pedido do Sócrates com vídeo da inicial):
// no celular em pé a inicial não rola — topo, chips de conta (só a fileira rola na horizontal),
// rosca, barra de total, botões −/transferência/+, Dívida/Emprestar e a navegação ficam sempre
// visíveis, mesmo em tela curta ou com o card de conferir saldo no lugar dos chips; quem cede
// altura é a rosca. O confirmador de valores (folha de lançamento/transferência/empréstimo e, pelo
// mesmo padrão .sheet, o recebimento CapitalFlow) fica suspenso sobre a inicial, com scroll interno
// próprio que não arrasta a página atrás, o botão de confirmar grudado embaixo do painel (visível
// com o teclado aberto, simulado encolhendo a janela) e o anti-fechar acidental intacto: fechar
// volta para a inicial exatamente como estava.
const { chromium, appUrl, launchOptions } = require("./harness");
let fails = 0;
const ok = (c, m) => {
  console.log((c ? "PASS " : "FAIL ") + m);
  if (!c) fails++;
};
(async () => {
  const browser = await chromium.launch(launchOptions);
  const errors = [];
  const ctx = await browser.newContext({ viewport: { width: 393, height: 852 }, locale: "en-US" });
  await ctx.addInitScript(() => {
    window.Android = { getColors: () => null, setBars() {} };
  });
  const page = await ctx.newPage();
  page.on("pageerror", e => errors.push(e.message));
  await page.goto(appUrl);
  await page.evaluate(() => {
    S = blank();
    S.settings.cur = "USD";
    S.settings.lastCheck = today();
    // contas de sobra: a fileira de chips passa da largura e rola na horizontal
    for (let i = 0; i < 8; i++)
      S.accounts.push({
        id: "a" + i,
        name: "Bank " + i,
        type: "bank",
        currency: "USD",
        opening: 1000 - i * 10,
        archived: false,
      });
    for (let i = 0; i < 4; i++)
      S.txns.push({
        id: "e" + i,
        ts: i + 1,
        date: today(),
        type: "expense",
        amount: 10 + i,
        account: "a0",
        cat: "food",
        note: "",
      });
    save();
    render();
  });
  const homeState = () =>
    page.evaluate(() => {
      const box = s => {
        const e = $(s);
        if (!e) return null;
        const r = e.getBoundingClientRect();
        return { top: r.top, bottom: r.bottom, left: r.left, right: r.right, height: r.height };
      };
      return {
        homefix: document.body.classList.contains("homefix"),
        scrollY,
        docH: document.documentElement.scrollHeight,
        vh: innerHeight,
        vw: innerWidth,
        appbar: box(".appbar"),
        strip: box(".strip"),
        check: box(".check"),
        ring: box("#ring"),
        balbar: box(".balbar"),
        fabs: box(".fabs"),
        loanbtns: box(".loanbtns"),
        nav: box(".nav"),
        stripScroll: $(".strip") ? $(".strip").scrollLeft : null,
        stripWide: $(".strip") ? $(".strip").scrollWidth > $(".strip").clientWidth : null,
        period: $(".plabel span") ? $(".plabel span").textContent : "",
        total: $(".balbar") ? $(".balbar").textContent.replace(/\s+/g, " ").trim() : "",
      };
    });
  const allVisible = (s, label) => {
    const parts = ["appbar", "ring", "balbar", "fabs", "loanbtns", "nav"];
    if (s.strip) parts.push("strip");
    if (s.check) parts.push("check");
    ok(s.homefix, label + ": body.homefix");
    ok(
      s.docH <= s.vh + 1 && s.scrollY === 0,
      label + ": page does not scroll (docH " + s.docH + " <= vh " + s.vh + ")"
    );
    for (const p of parts)
      ok(
        s[p] && s[p].top >= -1 && s[p].bottom <= s.vh + 1,
        label +
          ": " +
          p +
          " wholly on screen (" +
          (s[p] && Math.round(s[p].top)) +
          ".." +
          (s[p] && Math.round(s[p].bottom)) +
          " of " +
          s.vh +
          ")"
      );
    ok(Math.abs(s.nav.bottom - s.vh) <= 1, label + ": nav pinned to the bottom");
    ok(s.loanbtns.bottom <= s.nav.top + 1, label + ": Dívida/Emprestar above the nav");
  };

  // ---- inicial fixa em tamanhos comuns de celular
  let s = await homeState();
  allVisible(s, "393x852");
  ok(s.stripWide, "393x852: account chips overflow the row (they scroll sideways)");
  await page.evaluate(() => ($(".strip").scrollLeft = 140));
  await page.mouse.wheel(0, 600);
  await page.waitForTimeout(150);
  s = await homeState();
  ok(s.scrollY === 0 && s.stripScroll > 0, "wheel over Home: page stays, chip row kept its sideways scroll");
  for (const [w, h] of [
    [360, 640],
    [320, 568],
    [412, 915],
  ]) {
    await page.setViewportSize({ width: w, height: h });
    await page.waitForTimeout(250);
    allVisible(await homeState(), w + "x" + h);
  }
  await page.setViewportSize({ width: 393, height: 852 });
  await page.waitForTimeout(250);

  // ---- conferência suspensa: Home não recebe card nem muda de altura
  await page.evaluate(() => {
    S.settings.lastCheck = "";
    S.settings.remind.check = true;
    S.settings.remind.checkTime = "00:00";
    save();
    render();
  });
  s = await homeState();
  ok(
    !s.check && !!s.strip && !(await page.evaluate(() => $("#app .check-trigger"))),
    "Home has no embedded balance card"
  );
  allVisible(s, "Home without embedded balance card");
  const homeBeforeCheck = await homeState();
  await page.evaluate(() => maybeOpenBalanceCheck());
  await page.waitForTimeout(250);
  const checkSheetState = () =>
    page.evaluate(() => {
      const p = $("#sheet .p");
      return {
        open: !!p,
        fixed: p ? getComputedStyle(p.parentElement).position : "",
        pScrollH: p ? p.scrollHeight : 0,
        pClientH: p ? p.clientHeight : 0,
        pageScrollY: scrollY,
        embedded: !!$("#app .check-trigger"),
      };
    });
  let cs = await checkSheetState();
  ok(cs.open && cs.fixed === "fixed" && !cs.embedded, "balance check opens as a suspended sheet");
  ok(cs.pScrollH > cs.pClientH, "many accounts scroll inside the balance-check sheet");
  await page.evaluate(() => ($("#sheet .p").scrollTop = 99999));
  await page.mouse.wheel(0, 600);
  await page.waitForTimeout(100);
  cs = await checkSheetState();
  ok(cs.pageScrollY === 0 && cs.pScrollH > cs.pClientH, "sheet scroll does not move Home");
  await page.click('#sheet [data-act="check-close"]');
  await page.waitForTimeout(150);
  ok(!(await page.$("#sheet .p")), "closing the check sheet works");
  ok(
    await page.evaluate(() => {
      const before = S.settings.checkReview;
      maybeOpenBalanceCheck();
      return !!before && before.day === today() && !$("#sheet .p");
    }),
    "closing does not reopen on the same day without a new entry"
  );
  await page.evaluate(() => {
    S.txns.push({
      id: "after-close",
      ts: Date.now(),
      date: today(),
      type: "expense",
      amount: 4,
      account: "a0",
      cat: "food",
      note: "",
    });
    save();
    maybeOpenBalanceCheck();
  });
  await page.waitForTimeout(150);
  ok(!!(await page.$('#sheet [data-act="check-ok"]')), "a new entry reopens the balance check");
  await page.click('#sheet [data-act="check-ok"]');
  await page.waitForTimeout(150);
  ok(!(await page.$("#sheet .p")), "Tudo confere closes the balance check");
  ok(
    await page.evaluate(() => {
      maybeOpenBalanceCheck();
      return S.settings.lastCheck === today() && !$("#sheet .p");
    }),
    "accepted check does not reopen today"
  );
  await page.evaluate(() => {
    S.settings.lastCheck = "";
    S.settings.checkReview = { day: "", marker: "" };
    checkAsked = today();
    render();
    maybeOpenBalanceCheck();
  });
  await page.waitForTimeout(150);
  ok(!!(await page.$('#sheet [data-act="check-ok"]')), "notification opens the suspended balance check");
  await page.click('#sheet [data-act="check-close"]');
  await page.waitForTimeout(100);
  await page.setViewportSize({ width: 360, height: 640 });
  await page.waitForTimeout(250);
  allVisible(await homeState(), "Home 360x640 after suspended check");
  // tela mais curta para a folha: o conteúdo dela passa da altura e rola por dentro
  await page.setViewportSize({ width: 393, height: 640 });
  await page.waitForTimeout(250);
  await page.evaluate(() => ($(".strip").scrollLeft = 140));
  const before = await homeState();
  allVisible(before, "393x640 before sheet");

  // ---- confirmador suspenso: folha de lançamento sobre a inicial, scroll interno próprio
  await page.click(".fab.minus");
  await page.waitForTimeout(350);
  const sheetState = () =>
    page.evaluate(() => {
      const p = $("#sheet .p"),
        saveBtn = $('#sheet [data-act="tx-save"]'),
        r = saveBtn && saveBtn.getBoundingClientRect();
      return {
        open: !!p,
        fixed: p ? getComputedStyle(p.parentElement).position : "",
        pScrollH: p ? p.scrollHeight : 0,
        pClientH: p ? p.clientHeight : 0,
        pTop: p ? p.scrollTop : -1,
        saveVisible: !!r && r.top >= 0 && r.bottom <= innerHeight + 1,
        saveBottom: r ? r.bottom : -1,
        vh: innerHeight,
        scrollY,
      };
    });
  let sh = await sheetState();
  ok(sh.open && sh.fixed === "fixed", "entry sheet floats over Home (fixed overlay)");
  ok(sh.pScrollH > sh.pClientH, "entry sheet content is taller than the panel: it scrolls inside");
  ok(sh.saveVisible, "confirm (Save) button visible without scrolling the sheet");
  await page.evaluate(() => ($("#sheet .p").scrollTop = 99999));
  await page.waitForTimeout(100);
  sh = await sheetState();
  s = await homeState();
  ok(sh.pTop > 0 && sh.saveVisible, "sheet scrolled inside, Save still pinned at the panel bottom");
  ok(s.scrollY === 0 && s.stripScroll === before.stripScroll, "Home behind did not move while the sheet scrolled");
  ok(Math.abs(s.ring.height - before.ring.height) <= 1, "ring behind kept its size");
  // arrastar/rolar sobre o fundo escurecido não rola a página atrás
  await page.mouse.move(8, 8);
  await page.mouse.wheel(0, 600);
  await page.waitForTimeout(150);
  s = await homeState();
  ok(s.scrollY === 0, "wheel over the scrim: page behind stays put");

  // ---- teclado aberto (janela encolhe): confirmar continua acima dele
  await page.evaluate(() => $("#sheet .p").scrollTo(0, 0));
  await page.fill("#f-amt", "77");
  await page.setViewportSize({ width: 393, height: 460 });
  await page.waitForTimeout(300);
  sh = await sheetState();
  ok(sh.open && sh.saveVisible && sh.saveBottom <= sh.vh + 1, "keyboard open (window 460px): Save above the keyboard");
  await page.setViewportSize({ width: 393, height: 640 });
  await page.waitForTimeout(300);

  // ---- anti-fechar intacto + fechar volta para a inicial como estava
  const dlg = () => page.evaluate(() => ($("#pop .dlg-t") || {}).textContent || "");
  await page.mouse.click(8, 8);
  await page.waitForTimeout(350);
  ok((await dlg()) !== "", "dirty sheet, tap outside: asks Discard changes?");
  await page.click('#pop [data-act="pd-close"]'); // Continuar editando
  await page.waitForTimeout(350);
  ok(
    (await sheetState()).open && (await page.evaluate(() => $("#f-amt").value)) === "77",
    "Keep editing: sheet and typed amount intact"
  );
  await page.click('#sheet [data-act="close"]');
  await page.waitForTimeout(350);
  ok((await dlg()) !== "", "dirty sheet, ✕: asks Discard changes?");
  await page.click('#pop [data-act="ask-ok"]'); // Descartar
  await page.waitForTimeout(350);
  ok(!(await sheetState()).open, "Discard closes the sheet");
  s = await homeState();
  ok(
    s.period === before.period && s.total === before.total && s.stripScroll === before.stripScroll && s.scrollY === 0,
    "Home exactly as it was after closing (period, total, chip scroll)"
  );
  allVisible(s, "back on Home");

  // ---- transferência e empréstimo: mesmo suspenso, confirmar grudado
  for (const [sel, act, label] of [
    [".fab.xfer", "tr-save", "transfer"],
    [".loanbtns .lend", "loan-save", "lend"],
  ]) {
    await page.click(sel);
    await page.waitForTimeout(350);
    const st = await page.evaluate(a => {
      const p = $("#sheet .p"),
        b = $('#sheet [data-act="' + a + '"]'),
        r = b && b.getBoundingClientRect();
      return { open: !!p, visible: !!r && r.top >= 0 && r.bottom <= innerHeight + 1, scrollY };
    }, act);
    ok(st.open && st.visible && st.scrollY === 0, label + " sheet suspended, confirm visible, Home unmoved");
    await page.click('#sheet [data-act="close"]');
    await page.waitForTimeout(350);
    ok(!(await page.evaluate(() => !!$("#sheet").innerHTML)), label + " clean sheet closes straight away");
  }

  // ---- fora da inicial nada fica fixo: Capital rola como antes
  await page.click('#nav [data-v="assets"]');
  await page.waitForTimeout(300);
  ok(!(await page.evaluate(() => document.body.classList.contains("homefix"))), "assets tab: not fixed");
  await page.click('#nav [data-v="home"]');
  await page.waitForTimeout(300);
  allVisible(await homeState(), "home again");

  ok(!errors.length, "no page errors" + (errors.length ? ": " + errors.join("; ") : ""));
  await browser.close();
  console.log(fails ? fails + " FAILURES" : "all ok");
  process.exit(fails ? 1 : 0);
})();
