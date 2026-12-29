/* 28/12/2026 (Sócrates, sobre o print da 1.5.64): "Não esta redondo" e "As linhas nao ligam".
   O anel pintado já media circular; quem não era redondo era o conjunto: os ícones ficavam no topo
   dos tiles, a 133px do centro embaixo e 163px em cima (393px), e as linhas paravam 3px antes do
   ícone — as de cima, embaixo do % (34px de vão). Esta suíte mede o desenho de verdade: centros dos
   ícones equidistantes do centro da rosca, anel pintado largura×altura, e cada linha tocando a fatia
   e a borda do ícone certo, sem cruzar outra nem passar por cima do rótulo. Dados fictícios. */
const { chromium, appUrl, launchOptions, outDir } = require("./harness");
const path = require("path");
const dir = outDir("97-rosca-redonda-linhas");
let fails = 0;
const ok = (c, m) => {
  console.log((c ? "PASS " : "FAIL ") + m);
  if (!c) fails++;
};
const seed = () => {
  S = blank();
  S.settings.cur = "BRL";
  S.settings.lastCheck = today();
  S.settings.home = "month";
  S.settings.donut = "both";
  S.settings.bankNotifAuto = false;
  S.accounts = [
    { id: "nu", name: "Nubank", type: "bank", currency: "BRL", opening: 6966.5, archived: false },
    { id: "nu2", name: "Nubank 2", type: "bank", currency: "BRL", opening: 4667.06, archived: false },
  ];
  const vals = [4400, 600, 1800, 800, 100, 100, 1100, 1100, 900, 377];
  S.cats
    .filter(c => c.kind !== "in")
    .slice(0, 10)
    .forEach((c, i) =>
      S.txns.push({
        id: "e" + i,
        ts: i,
        date: today(),
        type: "expense",
        amount: vals[i],
        account: "nu",
        cat: c.id,
        note: "",
        payee: "Exemplo " + i,
      })
    );
  S.txns.push({
    id: "in1",
    ts: 99,
    date: today(),
    type: "income",
    amount: 15158,
    account: "nu",
    cat: "salary",
    note: "",
    payee: "Exemplo",
  });
  save();
  V.screen = "home";
  V.period = "month";
  V.anchor = today();
  render();
};

(async () => {
  const browser = await chromium.launch(launchOptions);
  for (const [width, height, scale] of [
    [360, 740, 1],
    [393, 852, 1],
    [412, 915, 1],
    [393, 852, 1.3],
    [393, 852, 2],
    [360, 740, 2],
  ]) {
    const label = width + "px fonte " + scale + "x";
    const ctx = await browser.newContext({
      viewport: { width, height },
      locale: "pt-BR",
      uiLang: "pt-BR",
      timezoneId: "America/Manaus",
    });
    await ctx.addInitScript(s => {
      window.Android = {
        getColors: () => null,
        fontScale: () => s,
        setBars() {},
        setWidget() {},
        setReminders() {},
        takeActions: () => "[]",
        bankNotificationPreview: () => JSON.stringify({ allowed: true, connected: true, items: [] }),
      };
    }, scale);
    const page = await ctx.newPage();
    const errors = [];
    page.on("pageerror", e => errors.push(e.message));
    await page.goto(appUrl);
    await page.evaluate(seed);
    await page.waitForTimeout(250);
    const geo = await page.evaluate(() => {
      const ring = document.querySelector("#ring"),
        rr = ring.getBoundingClientRect(),
        dw = ring.querySelector(".dwrap").getBoundingClientRect(),
        cx = dw.left + dw.width / 2,
        cy = dw.top + dw.height / 2,
        rout = dw.width * 0.46; // borda externa pintada do anel (r40 + traço 12, viewBox 100)
      const tiles = [...ring.querySelectorAll(".rt")].map(t => {
        const ic = t.querySelector(".ci").getBoundingClientRect(),
          cp = t.querySelector(".cp"),
          cn = t.querySelector(".cn");
        const lab = [cn, cp]
          .filter(e => e && e.textContent.trim())
          .map(e => {
            const b = e.getBoundingClientRect();
            return { l: b.left, r: b.right, t: b.top, b: b.bottom };
          });
        return {
          v: t.dataset.v,
          left: t.style.left,
          top: t.style.top,
          ix: ic.left + ic.width / 2,
          iy: ic.top + ic.height / 2,
          d: ic.width,
          pct: cp ? cp.textContent.trim() : "",
          lab,
        };
      });
      /* linha reta ou com uma dobra ao redor do rótulo: pontos do começo (fatia) ao fim (ícone) */
      const lines = [...ring.querySelectorAll(".leaders line, .leaders polyline")].map(l => {
        const pts =
          l.tagName === "polyline"
            ? l
                .getAttribute("points")
                .trim()
                .split(/\s+/)
                .map(pt => pt.split(",").map(Number))
            : [
                [+l.getAttribute("x1"), +l.getAttribute("y1")],
                [+l.getAttribute("x2"), +l.getAttribute("y2")],
              ];
        return {
          pts: pts.map(([x, y]) => [rr.left + x, rr.top + y]),
          x1: rr.left + pts[0][0],
          y1: rr.top + pts[0][1],
          x2: rr.left + pts[pts.length - 1][0],
          y2: rr.top + pts[pts.length - 1][1],
        };
      });
      return {
        ringW: rr.width,
        ringH: rr.height,
        painted: dw.width * 0.92,
        cx,
        cy,
        rout,
        tiles,
        lines,
        center: ring.querySelector(".dcenter").innerText.replace(/\s+/g, " "),
        overflowX: document.documentElement.scrollWidth - innerWidth,
      };
    });
    const dists = geo.tiles.map(t => Math.hypot(t.ix - geo.cx, t.iy - geo.cy));
    ok(
      Math.max(...dists) - Math.min(...dists) <= 1,
      label +
        ": centros dos ícones num círculo concêntrico (" +
        Math.min(...dists).toFixed(1) +
        "–" +
        Math.max(...dists).toFixed(1) +
        "px do centro)"
    );
    ok(
      Math.abs(geo.ringW - geo.ringH) <= 1 && geo.painted > 100,
      label + ": caixa quadrada e anel pintado de " + geo.painted.toFixed(1) + "px de diâmetro"
    );
    /* cada linha: começa na borda da fatia, termina na borda do ícone mais próximo (o seu), sem vão */
    const ends = geo.lines.map(l => {
      const t = geo.tiles.reduce((a, b) =>
        Math.hypot(b.ix - l.x2, b.iy - l.y2) < Math.hypot(a.ix - l.x2, a.iy - l.y2) ? b : a
      );
      return {
        v: t.v,
        startGap: Math.abs(Math.hypot(l.x1 - geo.cx, l.y1 - geo.cy) - geo.rout),
        endGap: Math.hypot(t.ix - l.x2, t.iy - l.y2) - t.d / 2,
      };
    });
    ok(
      geo.lines.length === 10 && ends.every(e => e.startGap <= 1),
      label +
        ": 10 linhas saindo da borda da fatia (vão máx " +
        Math.max(...ends.map(e => e.startGap)).toFixed(1) +
        "px)"
    );
    ok(
      ends.every(e => Math.abs(e.endGap) <= 1) && new Set(ends.map(e => e.v)).size === 10,
      label +
        ": cada linha toca a borda do seu ícone (vão máx " +
        Math.max(...ends.map(e => Math.abs(e.endGap))).toFixed(1) +
        "px, ícones distintos " +
        new Set(ends.map(e => e.v)).size +
        "/10)"
    );
    const cross = (p, q) => {
      const o = (x1, y1, x2, y2, x3, y3) => Math.sign((x2 - x1) * (y3 - y1) - (y2 - y1) * (x3 - x1));
      return (
        o(p.x1, p.y1, p.x2, p.y2, q.x1, q.y1) * o(p.x1, p.y1, p.x2, p.y2, q.x2, q.y2) < 0 &&
        o(q.x1, q.y1, q.x2, q.y2, p.x1, p.y1) * o(q.x1, q.y1, q.x2, q.y2, p.x2, p.y2) < 0
      );
    };
    let crossings = 0;
    const segsOf = l => l.pts.slice(1).map((pt, i) => ({ x1: l.pts[i][0], y1: l.pts[i][1], x2: pt[0], y2: pt[1] }));
    geo.lines.forEach((p, i) =>
      geo.lines.forEach((q, j) => i < j && segsOf(p).forEach(a => segsOf(q).forEach(b => cross(a, b) && crossings++)))
    );
    ok(crossings === 0, label + ": nenhuma linha cruza outra (" + crossings + ")");
    /* nenhuma linha passa por cima de um rótulo (nome/%) */
    const segRect = (l, rc) => {
      let t0 = 0,
        t1 = 1;
      const dx = l.x2 - l.x1,
        dy = l.y2 - l.y1;
      for (const [pp, qq] of [
        [-dx, l.x1 - rc.l],
        [dx, rc.r - l.x1],
        [-dy, l.y1 - rc.t],
        [dy, rc.b - l.y1],
      ]) {
        if (!pp) {
          if (qq < 0) return false;
        } else {
          const t = qq / pp;
          if (pp < 0) t0 = Math.max(t0, t);
          else t1 = Math.min(t1, t);
          if (t0 > t1) return false;
        }
      }
      return true;
    };
    const onLabel = geo.lines.filter(l =>
      segsOf(l).some(seg => geo.tiles.some(t => t.lab.some(rc => segRect(seg, rc))))
    ).length;
    ok(onLabel === 0, label + ": nenhuma linha passa por cima de nome/% (" + onLabel + ")");
    ok(
      geo.tiles.length === 11 && geo.tiles.filter(t => t.pct).length === 10 && geo.center.includes("Gastos + receitas"),
      label + ": conteúdo mantido (11 categorias, 10 percentuais, centro: " + geo.center + ")"
    );
    ok(geo.overflowX <= 0, label + ": overflow horizontal zero (" + geo.overflowX + ")");
    if (scale === 1) await page.screenshot({ path: path.join(dir, "home-" + width + ".png") });
    /* a prévia em Configurações coloca os tiles exatamente onde a inicial coloca */
    if (width === 393 && scale === 1) {
      const homePos = geo.tiles.map(t => [t.v, t.left, t.top]);
      await page.evaluate(() => {
        V.screen = "settings";
        render();
      });
      await page.waitForTimeout(250);
      const setPos = await page.evaluate(() =>
        [...document.querySelectorAll(".ring.edit .tile")].map(b => [b.dataset.v, b.style.left, b.style.top])
      );
      ok(
        JSON.stringify(homePos) === JSON.stringify(setPos),
        "prévia de Configurações nas mesmas posições da inicial " + JSON.stringify(setPos.slice(0, 2))
      );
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
