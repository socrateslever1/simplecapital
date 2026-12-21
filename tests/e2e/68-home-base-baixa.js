// Base da inicial mais baixa, rosca em destaque (20/12/2026, pedido do Sócrates com print da home):
// Dívida/Emprestar e −/transferência/+ descem de 64/62px para 52px, topo/chips/faixa de saldo/gasto
// por janela apertam junto (~52px no total) e a rosca alarga até 4px da borda. A inicial continua
// fixa sem rolagem, com alvos de toque ≥48px e Dívida/Emprestar acima da navegação.
const { chromium, appUrl, launchOptions } = require("./harness");
let failures = 0;
const ok = (condition, message) => {
  console.log((condition ? "PASS " : "FAIL ") + message);
  if (!condition) failures++;
};

(async () => {
  const browser = await chromium.launch(launchOptions);
  try {
    for (const [width, height] of [
      [412, 915],
      [393, 852],
      [360, 800],
      [360, 640],
    ]) {
      const ctx = await browser.newContext({
        viewport: { width, height },
        locale: "pt-BR",
        uiLang: "pt-BR",
        colorScheme: "dark",
        reducedMotion: "reduce",
      });
      await ctx.addInitScript(() => {
        window.Android = { getColors: () => null, setBars() {} };
      });
      const page = await ctx.newPage();
      await page.goto(appUrl);
      await page.evaluate(() => {
        S = blank();
        S.settings.cur = "BRL";
        S.settings.lastCheck = today();
        S.settings.theme = "dark";
        S.accounts = [
          { id: "nu", name: "Nubank", type: "bank", currency: "BRL", opening: 227.23, archived: false },
          { id: "c6", name: "C6 Bank", type: "card", currency: "BRL", opening: -100, archived: false },
        ];
        const ids = (S.cats || []).map(c => c.id);
        for (let i = 0; i < 12; i++)
          S.txns.push({
            id: "e" + i,
            ts: i + 1,
            date: today(),
            type: "expense",
            amount: 10 + i,
            account: "nu",
            cat: ids[i % Math.max(1, ids.length)] || "food",
            note: "",
          });
        save();
        V.screen = "home";
        render();
      });
      await page.evaluate(() => document.fonts.ready);
      const m = await page.evaluate(() => {
        const box = s => {
          const e = document.querySelector(s);
          if (!e) return null;
          const r = e.getBoundingClientRect();
          return { h: r.height, w: r.width, top: r.top, bottom: r.bottom, left: r.left, right: r.right };
        };
        const chip = document.querySelector(".spchip");
        const chipAfter = chip ? getComputedStyle(chip, "::after") : null;
        const chipBox = chip ? chip.getBoundingClientRect() : null;
        const balBox = document.querySelector(".balbar").getBoundingClientRect();
        const fabBox = document.querySelector(".fab.plus, .fabs .fab:last-child").getBoundingClientRect();
        const at = (x, y) => {
          const e = document.elementFromPoint(x, y);
          return e ? (e.className && e.className.baseVal !== undefined ? "" : String(e.className)) : "";
        };
        return {
          homefix: document.body.classList.contains("homefix"),
          fabHs: [...document.querySelectorAll(".fab")].map(e => e.getBoundingClientRect().height),
          fbtnHs: [...document.querySelectorAll(".loanbtns .fbtn")].map(e => e.getBoundingClientRect().height),
          chipTarget: chipAfter ? chipBox.height - parseFloat(chipAfter.top) - parseFloat(chipAfter.bottom) : 0,
          /* a borda inferior da faixa de saldo e a superior do + são delas, não do chip Hoje/7/15/30 */
          balEdge: at(chipBox.left + chipBox.width / 2, balBox.bottom - 2),
          fabEdge: at(fabBox.left + fabBox.width / 2, fabBox.top + 2),
          docH: document.documentElement.scrollHeight,
          appOver: document.querySelector("#app").scrollHeight - document.querySelector("#app").clientHeight,
          vh: innerHeight,
          vw: innerWidth,
          appbar: box(".appbar"),
          strip: box(".strip"),
          acc: box(".strip .acc"),
          ring: box("#ring"),
          donut: box(".dwrap"),
          /* ícones e % das categorias: inteiros na tela e sem encostar no donut maior (21/12/2026) */
          iconL: Math.min(...[...document.querySelectorAll("#ring .rt .ci")].map(e => e.getBoundingClientRect().left)),
          iconR: Math.max(...[...document.querySelectorAll("#ring .rt .ci")].map(e => e.getBoundingClientRect().right)),
          pctB: Math.max(
            ...[...document.querySelectorAll("#ring .rt .cp")]
              .filter(e => e.textContent.trim())
              .map(e => e.getBoundingClientRect().bottom)
          ),
          balbar: box(".balbar"),
          spendbar: box(".spendbar"),
          fab: box(".fab"),
          fbtn: box(".loanbtns .fbtn"),
          loanbtns: box(".loanbtns"),
          nav: box(".nav"),
          navBtnHs: [...document.querySelectorAll(".nav button")].map(e => e.getBoundingClientRect().height),
          navLabels: [...document.querySelectorAll(".nav button")].map(e => e.textContent.trim()),
        };
      });
      const label = width + "x" + height;
      ok(m.homefix && m.docH <= m.vh + 1 && m.appOver <= 1, label + ": inicial fixa, sem rolagem");
      ok(m.appbar.h <= 48, label + ": topo ≤48px (" + Math.round(m.appbar.h) + ")");
      ok(m.acc.h >= 44 && m.acc.h <= 56, label + ": chip de conta 44–56px (" + Math.round(m.acc.h) + ")");
      /* em 360px a faixa e o seletor quebram em duas linhas com estes valores (como antes);
         o aperto vale onde cabem numa linha, como no aparelho do print */
      if (width >= 393) {
        ok(m.balbar.h <= 58, label + ": faixa lançamentos/saldo ≤58px (" + Math.round(m.balbar.h) + ")");
        ok(m.spendbar.h <= 30, label + ": gasto por janela ≤30px (" + Math.round(m.spendbar.h) + ")");
      }
      ok(m.fab.h >= 44 && m.fab.h <= 52, label + ": −/transferência/+ 44–52px (" + Math.round(m.fab.h) + ")");
      ok(m.fbtn.h >= 44 && m.fbtn.h <= 52, label + ": Dívida/Emprestar 44–52px (" + Math.round(m.fbtn.h) + ")");
      ok(m.ring.left >= 0 && m.ring.right <= m.vw, label + ": rosca inteira na tela");
      ok(
        Math.abs(m.ring.left - (m.vw - m.ring.right)) <= 1,
        label + ": rosca centrada (" + Math.round(m.ring.left) + "/" + Math.round(m.vw - m.ring.right) + "px)"
      );
      /* o círculo ocupa a caixa da rosca (21/12/2026, print do Sócrates): ~52% da largura, não os
         48% de antes, com ícones e % inteiros e sem encostar nele */
      ok(m.donut.w >= m.ring.w * 0.5, label + ": donut ocupa a rosca (" + Math.round(m.donut.w) + "px)");
      ok(m.iconL >= 0 && m.iconR <= m.vw, label + ": ícones das categorias inteiros na tela");
      ok(m.pctB <= m.balbar.top + 1, label + ": % das categorias sem invadir a faixa de saldo");
      /* ganho absoluto medido contra a 1.5.27 (194/184/149px no mesmo cenário) */
      const donutMin = { "412x915": 210, "393x852": 200, "360x800": 160 }[label];
      if (donutMin) ok(m.donut.w >= donutMin, label + ": donut ≥" + donutMin + "px (" + Math.round(m.donut.w) + ")");
      ok(
        m.fabHs.length === 3 && m.fabHs.every(h => h >= 44 && h <= 52),
        label + ": os três −/transferência/+ 44–52px (" + m.fabHs.map(Math.round).join("/") + ")"
      );
      ok(
        m.fbtnHs.length === 2 && m.fbtnHs.every(h => h >= 44 && h <= 52),
        label + ": Dívida e Emprestar 44–52px (" + m.fbtnHs.map(Math.round).join("/") + ")"
      );
      ok(m.chipTarget >= 48, label + ": alvo do chip Hoje/7/15/30 ≥48px (" + Math.round(m.chipTarget) + ")");
      ok(!/spchip|spendgoal/.test(m.balEdge), label + ": borda da faixa de saldo não é do chip (" + m.balEdge + ")");
      ok(!/spchip|spendgoal/.test(m.fabEdge), label + ": borda do + não é do chip (" + m.fabEdge + ")");
      ok(m.loanbtns.bottom <= m.nav.top + 1, label + ": Dívida/Emprestar acima da navegação");
      /* barra inferior mais baixa (21/12/2026, print do Sócrates): 76→60px, botão inteiro
         segue alvo ≥48px e os rótulos continuam inteiros */
      ok(m.nav.h <= 62, label + ": navegação ≤62px (" + Math.round(m.nav.h) + ")");
      ok(
        m.navBtnHs.length === 3 && m.navBtnHs.every(h => h >= 48),
        label + ": alvo da navegação ≥48px (" + m.navBtnHs.map(Math.round).join("/") + ")"
      );
      ok(
        m.navLabels.every(t => t.length > 2),
        label + ": rótulos da navegação inteiros (" + m.navLabels.join("/") + ")"
      );
      if (height <= 680) {
        /* tela curta + muitas categorias (homecompact): desenho 40/36px, alvo segue 48px pela
           borda transparente com margem negativa */
        const c = await page.evaluate(() => {
          document.body.classList.add("homecompact");
          const target = sel => document.querySelector(sel).getBoundingClientRect().height;
          return { fab: target(".fab"), fbtn: target(".loanbtns .fbtn") };
        });
        ok(c.fab >= 48, label + " compacta: alvo do −/transferência/+ ≥48px (" + Math.round(c.fab) + ")");
        ok(c.fbtn >= 48, label + " compacta: alvo Dívida/Emprestar ≥48px (" + Math.round(c.fbtn) + ")");
      }
      await ctx.close();
    }
  } finally {
    await browser.close();
  }
  if (failures) process.exitCode = 1;
})();
