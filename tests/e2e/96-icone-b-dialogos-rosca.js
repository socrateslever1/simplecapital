/* Fila de 28/12/2026 (Sócrates): ícone B · Barras no seletor de apresentação,
   diálogos em português com o app em pt-BR (erro do servidor nunca em inglês
   na tela) e a rosca da inicial perfeitamente circular em 360/393/412px e
   fonte 1.3x/2x, sem overflow horizontal. Dados fictícios. */
const { chromium, appUrl, launchOptions, outDir } = require("./harness");
const path = require("path");
const dir = outDir("96-icone-b-dialogos-rosca");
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
      const box = sel => {
        const e = document.querySelector(sel);
        if (!e) return null;
        const b = e.getBoundingClientRect();
        return { w: b.width, h: b.height };
      };
      return {
        ring: box("#ring"),
        dwrap: box(".dwrap"),
        donut: box(".donut"),
        overflowX: document.documentElement.scrollWidth - innerWidth,
        gastos: document.body.innerText.includes("Gastos + receitas"),
      };
    });
    ok(
      geo.ring && Math.abs(geo.ring.w - geo.ring.h) <= 1,
      label + ": caixa da rosca quadrada " + JSON.stringify(geo.ring)
    );
    ok(geo.dwrap && Math.abs(geo.dwrap.w - geo.dwrap.h) <= 1, label + ": centro quadrado " + JSON.stringify(geo.dwrap));
    ok(geo.donut && Math.abs(geo.donut.w - geo.donut.h) <= 1, label + ": donut circular " + JSON.stringify(geo.donut));
    ok(geo.overflowX <= 0, label + ": overflow horizontal zero (" + geo.overflowX + ")");
    ok(geo.gastos, label + ": conteúdo do centro mantido");
    if (scale === 1) await page.screenshot({ path: path.join(dir, "home-" + width + ".png") });
    ok(errors.length === 0, label + " sem erros de página " + JSON.stringify(errors));
    await ctx.close();
  }

  // ícone B + textos do seletor + tradutor de erros + moeda sem nome na web view
  const ctx = await browser.newContext({
    viewport: { width: 393, height: 852 },
    locale: "pt-BR",
    uiLang: "pt-BR",
    timezoneId: "America/Manaus",
  });
  await ctx.addInitScript(() => {
    window.Android = {
      getColors: () => null,
      setBars() {},
      setWidget() {},
      setReminders() {},
      takeActions: () => "[]",
      bankNotificationPreview: () => JSON.stringify({ allowed: true, connected: true, items: [] }),
    };
  });
  const page = await ctx.newPage();
  await page.goto(appUrl);
  await page.evaluate(seed);
  await page.evaluate(() => {
    V.screen = "settings";
    render();
  });
  await page.waitForTimeout(250);
  const pick = await page.evaluate(() => {
    const bars = document.querySelector('[data-act="pres-view"][data-v="bars"] .hv-mini-bars');
    const seg = bars ? [...bars.querySelectorAll("i")] : [];
    const cs = seg.map(i => {
      const b = i.getBoundingClientRect();
      return { w: Math.round(b.width), h: Math.round(b.height), bg: getComputedStyle(i).backgroundColor };
    });
    const summary = (document.querySelector(".pres-more > summary") || {}).textContent || "";
    return { cs, summary };
  });
  ok(pick.cs.length === 3, "ícone B: 3 barras " + JSON.stringify(pick.cs));
  ok(
    pick.cs[0].w > pick.cs[1].w && pick.cs[1].w > pick.cs[2].w,
    "ícone B: tamanhos decrescentes (ranking) " + JSON.stringify(pick.cs.map(c => c.w))
  );
  ok(
    pick.cs[0].bg === "rgb(21, 160, 111)" &&
      pick.cs[1].bg === "rgb(42, 120, 214)" &&
      pick.cs[2].bg === "rgb(201, 133, 0)",
    "ícone B: verde/azul/âmbar no claro " + JSON.stringify(pick.cs.map(c => c.bg))
  );
  ok(pick.summary === "Outras apresentações e rotação", "seletor em português: " + pick.summary);
  await page.screenshot({ path: path.join(dir, "ajustes-apresentacao.png") });

  const errs = await page.evaluate(() => ({
    login: sbErrorMessage(new Error("Invalid login credentials"), "reserva"),
    rede: sbErrorMessage(new Error("Failed to fetch"), "reserva"),
    permissao: sbErrorMessage(new Error("permission denied for table contratos"), "reserva"),
    jwt: sbErrorMessage(new Error("JWT expired"), "reserva"),
    rpcPt: sbErrorMessage(new Error("Saldo insuficiente para esta operação."), "reserva"),
    rpcPtSemAcento: sbErrorMessage(new Error("Contrato nao encontrado ou ja encerrado"), "reserva"),
    desconhecido: sbErrorMessage(new Error("Something unexpected happened on the server"), "reserva"),
    vazio: sbErrorMessage(null, "reserva"),
  }));
  ok(/incorretos/.test(errs.login), "erro de login em português: " + errs.login);
  ok(/Sem conexão/.test(errs.rede), "erro de rede em português: " + errs.rede);
  ok(/permissão/.test(errs.permissao), "permissão em português: " + errs.permissao);
  ok(/sessão expirou/.test(errs.jwt), "sessão em português: " + errs.jwt);
  ok(errs.rpcPt === "Saldo insuficiente para esta operação.", "mensagem PT da RPC passa como veio");
  ok(errs.rpcPtSemAcento === "Contrato nao encontrado ou ja encerrado", "mensagem PT sem acento passa como veio");
  ok(errs.desconhecido === "reserva", "inglês desconhecido vira a reserva, nunca a tela: " + errs.desconhecido);
  ok(errs.vazio === "reserva", "erro vazio vira a reserva");

  const moeda = await page.evaluate(() => {
    const real = Intl.DisplayNames;
    Intl.DisplayNames = class {
      constructor() {
        throw new Error("sem nomes");
      }
    };
    curDN = null;
    const nome = curName("USD");
    Intl.DisplayNames = real;
    curDN = null;
    return nome;
  });
  ok(moeda === "Dólar americano", "moeda sem nome na web view cai no português: " + moeda);
  await ctx.close();

  // outro idioma intacto: seletor em inglês, erro do servidor como sempre foi
  const ctxEn = await browser.newContext({
    viewport: { width: 393, height: 852 },
    locale: "en-US",
    uiLang: "en",
    timezoneId: "America/Manaus",
  });
  await ctxEn.addInitScript(() => {
    window.Android = {
      getColors: () => null,
      setBars() {},
      setWidget() {},
      setReminders() {},
      takeActions: () => "[]",
      bankNotificationPreview: () => JSON.stringify({ allowed: true, connected: true, items: [] }),
    };
  });
  const pageEn = await ctxEn.newPage();
  await pageEn.goto(appUrl);
  await pageEn.evaluate(seed);
  await pageEn.evaluate(() => {
    V.screen = "settings";
    render();
  });
  await pageEn.waitForTimeout(250);
  const en = await pageEn.evaluate(() => ({
    summary: (document.querySelector(".pres-more > summary") || {}).textContent || "",
    erro: sbErrorMessage(new Error("Invalid login credentials"), "fallback"),
  }));
  ok(en.summary === "Other presentations and rotation", "seletor em inglês no app em inglês: " + en.summary);
  ok(en.erro === "Invalid login credentials", "erro em inglês mantido no app em inglês: " + en.erro);
  await ctxEn.close();

  await browser.close();
  console.log(fails ? fails + " FAILED" : "ALL PASSED");
  process.exitCode = fails ? 1 : 0;
})().catch(e => {
  console.error(e);
  process.exitCode = 1;
});
