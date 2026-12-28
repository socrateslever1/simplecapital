// Apresentações da inicial (22/12/2026, pedido do Sócrates): círculo, barras, mapa de calor,
// linha do tempo e resumo em texto veem o mesmo período com os mesmos totais, na mesma caixa
// da rosca; a escolha e a rotação automática (1/5/15/30 min, ou desligada) moram em
// Configurações e persistem; a rotação só troca com a inicial visível, nenhuma folha aberta
// e sem toque recente. 23/12/2026: Configurações unifica apresentação + categorias numa
// seção só — no círculo o organizador interativo é a prévia (sem segundo círculo), nas
// outras a prévia viva vem antes do organizador; conteúdo enriquecido nas quatro
// modalidades novas (top 3/contagem, dia da semana, tendência, saldo do período).
const { chromium, appUrl, launchOptions } = require("./harness");
let fails = 0;
const ok = (c, m) => {
  console.log((c ? "PASS " : "FAIL ") + m);
  if (!c) fails++;
};
const VIEWS = ["ring", "bars", "heat", "timeline", "text"];

async function seed(page) {
  await page.evaluate(() => {
    S = blank();
    S.settings.cur = "BRL";
    S.settings.lastCheck = today();
    S.settings.theme = "dark";
    S.settings.home = "month";
    S.accounts = [
      { id: "nu", name: "Nubank", type: "bank", currency: "BRL", opening: 4820.55, archived: false },
      { id: "c6", name: "C6 Bank", type: "card", currency: "BRL", opening: -1240.1, archived: false },
    ];
    const plan = [
      ["housing", 1280, 5],
      ["groceries", 842.3, 3],
      ["groceries", 386.5, 12],
      ["food", 412.8, 7],
      ["food", 298.07, 18],
      ["transport", 386.5, 9],
      ["bills", 312, 10],
      ["shopping", 298.07, 15],
      ["health", 186.4, 11],
      ["fun", 240, 20],
    ];
    plan.forEach(([cat, amount, day], i) => {
      const d = today().slice(0, 8) + String(Math.min(day, +today().slice(8))).padStart(2, "0");
      S.txns.push({ id: "e" + i, ts: i + 1, date: d, type: "expense", amount, account: "nu", cat, note: "" });
    });
    S.txns.push({
      id: "inc",
      ts: 99,
      date: today().slice(0, 8) + "01",
      type: "income",
      amount: 6500,
      account: "nu",
      cat: "income",
      note: "",
    });
    save();
    V.screen = "home";
    V.period = "month";
    V.anchor = today();
    render();
  });
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(250);
}
const viewOf = page =>
  page.evaluate(() => {
    const r = document.querySelector("#ring");
    return r ? r.dataset.view || "ring" : "";
  });

(async () => {
  const browser = await chromium.launch(launchOptions);
  const errors = [];
  try {
    /* alturas: cada modalidade ocupa a caixa da rosca, sem rolagem, em 412/393/360 */
    for (const [width, height] of [
      [412, 915],
      [393, 852],
      [360, 800],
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
      page.on("pageerror", e => errors.push(e.message));
      await page.goto(appUrl);
      await seed(page);
      let ringH = 0;
      for (const view of VIEWS) {
        const m = await page.evaluate(v => {
          S.settings.homeView = v;
          save();
          render();
          const r = document.querySelector("#ring").getBoundingClientRect(),
            rows = [...document.querySelectorAll("#ring .hv-row")].map(e => e.getBoundingClientRect().height);
          return {
            view: document.querySelector("#ring").dataset.view || "ring",
            h: Math.round(r.height),
            over: document.querySelector("#app").scrollHeight - document.querySelector("#app").clientHeight,
            docOver: document.documentElement.scrollHeight - innerHeight,
            txt: document.querySelector("#ring").innerText,
            rows,
            loanBottom: document.querySelector(".loanbtns").getBoundingClientRect().bottom,
            navTop: document.querySelector(".nav").getBoundingClientRect().top,
          };
        }, view);
        if (view === "ring") ringH = m.h;
        ok(m.view === view, width + "px: modalidade " + view + " na tela");
        ok(m.h === ringH, width + "px: " + view + " na caixa da rosca (" + m.h + "px)");
        ok(m.over <= 1 && m.docOver <= 1, width + "px: " + view + " sem rolagem");
        ok(m.loanBottom <= m.navTop + 1, width + "px: " + view + " Dívida/Emprestar acima da navegação");
        ok(/4.643/.test(m.txt), width + "px: " + view + " com o mesmo total do período");
        if (view === "bars")
          ok(
            /top 3/i.test(m.txt) && /69%/.test(m.txt) && /×2/.test(m.txt) && /gastos/i.test(m.txt),
            width + "px: barras com top 3, contagem por categoria e gastos"
          );
        if (view === "heat")
          ok(
            /dia da semana/i.test(m.txt) && /dias c\/ gasto/i.test(m.txt),
            width + "px: mapa com dias com gasto e padrão de dia da semana"
          );
        if (view === "timeline")
          ok(/tendência/i.test(m.txt) && /[▲▼]/.test(m.txt), width + "px: linha do tempo com tendência");
        if (view === "text")
          ok(
            /Saldo do período/.test(m.txt) && /1\.857/.test(m.txt) && /três maiores/.test(m.txt),
            width + "px: texto com saldo do período e concentração top 3 " + JSON.stringify(m.txt)
          );
        if (m.rows.length)
          ok(
            m.rows.every(h => h >= 48),
            width + "px: " + view + " linhas tocáveis ≥48px (" + m.rows.map(Math.round).join("/") + ")"
          );
      }
      await ctx.close();
    }

    /* troca manual nas Configurações, toque em categoria, rotação e pausa */
    const ctx = await browser.newContext({
      viewport: { width: 412, height: 915 },
      locale: "pt-BR",
      uiLang: "pt-BR",
      colorScheme: "dark",
      reducedMotion: "reduce",
    });
    await ctx.addInitScript(() => {
      window.Android = { getColors: () => null, setBars() {} };
    });
    const page = await ctx.newPage();
    page.on("pageerror", e => errors.push(e.message));
    await page.goto(appUrl);
    await seed(page);

    await page.evaluate(() => {
      V.screen = "settings";
      render();
    });
    await page.waitForTimeout(300);
    const pick = page.locator('[data-act="pres-view"][data-v="bars"]');
    await pick.scrollIntoViewIfNeeded();
    await pick.click();
    await page.click(".pres-more > summary"); // rotação recolhida (28/12/2026)
    const rot = page.locator('[data-act="pres-rotate"][data-v="5"]');
    await rot.scrollIntoViewIfNeeded();
    await rot.click();
    await page.waitForTimeout(200);
    const saved = await page.evaluate(() => {
      const s = JSON.parse(localStorage.getItem("simplecapital:v1"));
      return { view: s.settings.homeView, rotate: s.settings.homeRotate };
    });
    ok(
      saved.view === "bars" && saved.rotate === 5,
      "configurações: barras + rotação de 5 min salvas " + JSON.stringify(saved)
    );
    ok(
      (await page.locator('[data-act="pres-view"][data-v="bars"]').getAttribute("aria-pressed")) === "true",
      "configurações: barras marcadas como escolhidas"
    );

    /* seção unificada (23/12/2026): uma seção só; no círculo o organizador interativo
       é a prévia (nenhum segundo círculo), nas outras a prévia viva (330px, inert,
       etiqueta Exemplo) vem antes do organizador, em 412/393/360px */
    for (const width of [412, 393, 360]) {
      await page.setViewportSize({ width, height: 915 });
      for (const view of VIEWS) {
        /* clique via DOM: cada escolha re-renderiza a tela e o locator antigo descola */
        await page.evaluate(v => {
          const b = document.querySelector('[data-act="pres-view"][data-v="' + v + '"]');
          b.scrollIntoView({ block: "center" });
          b.click();
        }, view);
        await page.waitForTimeout(150);
        const m = await page.evaluate(() => {
          const p = document.querySelector(".hv-prev"),
            ring = document.querySelector(".ring.edit"),
            secs = [...document.querySelectorAll("#app .sec")].map(e => e.textContent.trim());
          return {
            secs,
            prev: p ? p.dataset.view : "",
            prevH: p ? Math.round(p.getBoundingClientRect().height) : 0,
            overX: p ? p.scrollWidth - p.clientWidth : 0,
            overY: p ? p.scrollHeight - p.clientHeight : 0,
            inert: !!(p && p.querySelector("[inert]")),
            tag: !!(p && p.innerText.toLowerCase().includes("exemplo")),
            prevTxt: p ? p.innerText : "",
            rings: document.querySelectorAll(".ring.edit").length,
            prevBeforeRing: !!(p && ring && p.compareDocumentPosition(ring) & Node.DOCUMENT_POSITION_FOLLOWING),
            organize: document.body.innerText.includes("Organizar categorias de gasto"),
            income: document.body.innerText.includes("Categorias de receita"),
            add: !!document.querySelector('[data-act="cat-new"][data-v="out"]'),
            pickH: Math.min(
              ...[...document.querySelectorAll('[data-act="pres-view"]')].map(e => e.getBoundingClientRect().height)
            ),
          };
        });
        ok(
          m.secs.filter(x => x === "Apresentação e categorias").length === 1 &&
            !m.secs.includes("Categorias de gasto") &&
            !m.secs.includes("Categorias de receita") &&
            m.rings === 1 &&
            m.organize &&
            m.income &&
            m.add &&
            m.pickH >= 48,
          width + "px: seção única apresentação+categorias em " + view + " " + JSON.stringify(m.secs)
        );
        if (view === "ring") ok(m.prev === "", width + "px: círculo sem prévia duplicada — o organizador é a prévia");
        else
          ok(
            m.prev === view && m.prevH >= 300 && m.overX <= 1 && m.overY <= 1 && m.inert && m.tag && m.prevBeforeRing,
            width + "px: prévia viva de " + view + " sem corte, organizador logo abaixo " + JSON.stringify(m)
          );
        if (view === "bars")
          ok(/top 3/i.test(m.prevTxt) && /72%/.test(m.prevTxt), width + "px: prévia das barras com top 3 de exemplo");
        if (view === "text") ok(/Saldo do período/.test(m.prevTxt), width + "px: prévia do texto com saldo do período");
      }
    }
    /* dinâmica do círculo intacta na seção unificada: tocar edita, centro troca
       gastos/receitas, segurar/arrastar move, botão adiciona categoria */
    await page.setViewportSize({ width: 412, height: 915 });
    await page.evaluate(() => {
      S.settings.homeView = "ring";
      save();
      render();
      document.querySelector(".ring.edit").scrollIntoView({ block: "center" });
    });
    await page.waitForTimeout(250);
    const donutBefore = await page.evaluate(() => S.settings.donut);
    await page.locator('.ring.edit [data-act="donut-mode"]').click();
    await page.waitForTimeout(250);
    ok(
      (await page.evaluate(() => S.settings.donut)) !== donutBefore,
      "círculo unificado: centro troca gastos/receitas"
    );
    await page.evaluate(() => document.querySelector(".ring.edit").scrollIntoView({ block: "center" }));
    await page.locator('.ring.edit .tile[data-v="groceries"]').click();
    await page.waitForTimeout(450);
    ok(await page.evaluate(() => !!document.querySelector("#sheet").innerHTML), "círculo unificado: tocar edita");
    await page.locator("#sheet [data-act='close']").first().click();
    await page.waitForTimeout(450);
    const orderBefore = await page.evaluate(() => outCats().map(c => c.id));
    await page.evaluate(() => document.querySelector(".ring.edit").scrollIntoView({ block: "center" }));
    await page.waitForTimeout(200);
    const t1 = await (await page.$(`.ring.edit [data-v="${orderBefore[0]}"]`)).boundingBox();
    const t4 = await (await page.$(`.ring.edit [data-v="${orderBefore[3]}"]`)).boundingBox();
    await page.mouse.move(t1.x + t1.width / 2, t1.y + t1.height / 2);
    await page.mouse.down();
    await page.waitForTimeout(500);
    await page.mouse.move(t1.x + 30, t1.y + 30, { steps: 3 });
    await page.mouse.move(t4.x + t4.width / 2, t4.y + t4.height / 2, { steps: 8 });
    await page.waitForTimeout(250);
    await page.mouse.up();
    await page.waitForTimeout(400);
    const orderAfter = await page.evaluate(() => outCats().map(c => c.id));
    ok(
      orderAfter[3] === orderBefore[0] && orderAfter[0] === orderBefore[1],
      "círculo unificado: segurar/arrastar move " + orderAfter.slice(0, 4)
    );
    ok(!(await page.evaluate(() => !!document.querySelector("#sheet").innerHTML)), "arrastar não abriu a edição");
    await page.setViewportSize({ width: 412, height: 915 });
    await page.evaluate(() => {
      S.settings.homeView = "bars";
      save();
      render();
    });

    await page.evaluate(() => {
      V.screen = "home";
      render();
    });
    await page.waitForTimeout(300);
    ok((await viewOf(page)) === "bars", "inicial abre em barras depois da escolha");

    /* toque numa categoria das barras abre o lançamento nela, como o tile da rosca */
    await page.locator("#ring .hv-row").first().click();
    await page.waitForTimeout(450);
    ok(await page.evaluate(() => !!document.querySelector("#sheet").innerHTML), "barras: categoria abre a folha");
    await page.locator("#sheet [data-act='close']").first().click();
    await page.waitForTimeout(450);

    /* rotação com o relógio acelerado: intervalo de 1 min, último toque há 59s */
    await page.evaluate(() => {
      S.settings.homeRotate = 1;
      save();
      PRES_TOUCH_AT = Date.now() - 59000;
      presSchedule();
    });
    await page.waitForTimeout(2200);
    ok((await viewOf(page)) === "heat", "rotação: barras → mapa de calor sozinha");

    /* pausa com folha aberta: nem o relógio vencido troca atrás da folha */
    await page.locator("#ring .hv-head").click();
    await page.waitForTimeout(450);
    ok(await page.evaluate(() => !!document.querySelector("#sheet").innerHTML), "folha Gastos aberta pelo cabeçalho");
    await page.evaluate(() => {
      PRES_TOUCH_AT = Date.now() - 61000;
      presRotate();
    });
    await page.waitForTimeout(400);
    ok((await viewOf(page)) === "heat", "rotação pausada com a folha aberta");
    await page.locator("#sheet [data-act='close']").first().click();
    await page.waitForTimeout(450);

    /* toque recente adia: o relógio quase vencido recomeça ao tocar */
    await page.evaluate(() => {
      PRES_TOUCH_AT = Date.now() - 59000;
      presSchedule();
      document.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true }));
    });
    await page.waitForTimeout(1800);
    ok((await viewOf(page)) === "heat", "rotação adiada pelo toque recente");

    /* preferência persiste ao reabrir */
    await page.evaluate(() => {
      S.settings.homeView = "timeline";
      S.settings.homeRotate = 15;
      save();
    });
    await page.reload();
    await page.waitForTimeout(600);
    ok((await viewOf(page)) === "timeline", "preferência persiste ao reabrir (linha do tempo)");
    const persisted = await page.evaluate(() => ({
      view: S.settings.homeView,
      rotate: S.settings.homeRotate,
      bad: migrate({ settings: { homeView: "banana", homeRotate: 7 } }).settings,
    }));
    ok(persisted.rotate === 15, "intervalo de 15 min persiste");
    ok(
      persisted.bad.homeView === "ring" && persisted.bad.homeRotate === 0,
      "backup com valores inválidos volta ao círculo sem rotação"
    );

    /* desligar a rotação nas Configurações */
    await page.evaluate(() => {
      V.screen = "settings";
      render();
    });
    await page.waitForTimeout(300);
    const off = page.locator('[data-act="pres-rotate"][data-v="0"]');
    await off.scrollIntoViewIfNeeded();
    await off.click();
    await page.waitForTimeout(200);
    ok(
      (await page.evaluate(() => JSON.parse(localStorage.getItem("simplecapital:v1")).settings.homeRotate)) === 0,
      "rotação desligada nas Configurações"
    );
    await ctx.close();
  } finally {
    await browser.close();
  }
  ok(!errors.length, "sem erros de página " + errors.join("; "));
  if (fails) process.exitCode = 1;
})().catch(e => {
  console.error(e);
  process.exitCode = 1;
});
