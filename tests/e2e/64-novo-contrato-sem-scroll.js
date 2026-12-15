// Novo Contrato sem scroll + sem "CapitalFlow" nos rótulos visíveis (15/12/2026, vídeo do
// Sócrates): a janela inteira aparece de uma vez (título só "Novo Contrato"), em tela curta ou
// com o teclado aberto o painel rola por dentro com o Emitir Contrato grudado embaixo, e a
// varredura de rótulos (i18n ×9 + textos fixos da interface) não deixa o nome antigo na tela —
// sync/RPC/integração por baixo seguem intactos (chaves internas capitalflow.* inclusive).
const fs = require("fs");
const path = require("path");
const { chromium, appUrl, launchOptions } = require("./harness");
let fails = 0;
const ok = (c, m) => {
  console.log((c ? "PASS " : "FAIL ") + m);
  if (!c) fails++;
};

// ---- varredura estática: nenhum catálogo visível cita o nome antigo
const ROOT = path.resolve(__dirname, "../..");
for (const f of fs.readdirSync(path.join(ROOT, "l10n/web")).filter(f => f.endsWith(".json"))) {
  const cat = fs.readFileSync(path.join(ROOT, "l10n/web", f), "utf8");
  ok(!cat.includes("CapitalFlow"), f + ": nenhum texto visível cita CapitalFlow");
}
for (const f of ["supabase.js", "screens.js"]) {
  const src = fs.readFileSync(path.join(ROOT, "app/src/main/assets/js", f), "utf8");
  const visible = src
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .split("\n")
    .filter(l => l.includes("CapitalFlow") && !(l.includes("//") && l.indexOf("//") < l.indexOf("CapitalFlow")));
  ok(!visible.length, f + ": nenhum rótulo visível cita CapitalFlow " + JSON.stringify(visible));
}

(async () => {
  const browser = await chromium.launch(launchOptions);
  const ctx = await browser.newContext({ viewport: { width: 393, height: 852 }, locale: "pt-BR", uiLang: "pt-BR" });
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", e => errors.push(e.message));
  await page.goto(appUrl);
  await page.evaluate(() => {
    localStorage.setItem(
      "sc_cf_clients",
      JSON.stringify([{ id: "c1", name: "Carlos Silva", phone: "92999990000", document: "" }])
    );
    sbOpenContractSheet();
  });
  await page.waitForTimeout(300); // animação de subida da folha

  const sheetState = () =>
    page.evaluate(() => {
      const p = document.querySelector("#sheet .p");
      const btn = document.querySelector("#cf-submit");
      const parts = [
        "#cf-name",
        "#cf-phone",
        "#cf-doc",
        "#cf-mods",
        "#cf-prin",
        "#cf-origin",
        "#cf-start",
        "#cf-fine",
        "#cf-prev",
        "#cf-submit",
      ];
      return {
        title: document.querySelector("#sheet .h h2").textContent.trim(),
        aria: p.getAttribute("aria-label"),
        text: p.textContent,
        scrollH: p.scrollHeight,
        clientH: p.clientHeight,
        vh: innerHeight,
        btnBottom: btn.getBoundingClientRect().bottom,
        btnTop: btn.getBoundingClientRect().top,
        allIn: parts.every(s => {
          const r = document.querySelector(s).getBoundingClientRect();
          return r.top >= 0 && r.bottom <= innerHeight + 1;
        }),
        pageScrollY: scrollY,
      };
    });

  let s = await sheetState();
  ok(s.title === "Novo Contrato", "título só Novo Contrato: " + JSON.stringify(s.title));
  ok(s.aria === "Novo Contrato", "aria-label só Novo Contrato");
  ok(!s.text.includes("CapitalFlow"), "janela sem CapitalFlow no texto");
  ok(s.scrollH <= s.clientH + 1, "393x852: janela sem scroll (" + s.scrollH + " <= " + s.clientH + ")");
  ok(s.allIn, "393x852: todos os campos e o Emitir visíveis de uma vez");

  for (const [w, h] of [
    [412, 915],
    [360, 740],
    [360, 640],
  ]) {
    await page.setViewportSize({ width: w, height: h });
    await page.waitForTimeout(200);
    s = await sheetState();
    ok(
      s.scrollH <= s.clientH + 1 && s.allIn,
      w + "x" + h + ": sem scroll, tudo visível (" + s.scrollH + " <= " + s.clientH + ")"
    );
  }

  // sugestões de cliente flutuam: não empurram o formulário nem criam scroll
  await page.setViewportSize({ width: 393, height: 852 });
  await page.fill("#cf-name", "Carlos");
  await page.waitForTimeout(150);
  s = await sheetState();
  const sug = await page.evaluate(() => {
    const e = document.querySelector("#cf-sugs .cfsug");
    return e ? e.textContent : "";
  });
  ok(sug.includes("Carlos Silva"), "sugestão de cliente aparece: " + sug.trim());
  ok(s.scrollH <= s.clientH + 1, "com sugestões abertas a janela segue sem scroll");

  // teclado aberto (janela encolhe): painel rola por dentro, Emitir grudado acima do teclado
  await page.setViewportSize({ width: 393, height: 460 });
  await page.focus("#cf-prin");
  await page.waitForTimeout(200);
  s = await sheetState();
  ok(s.scrollH > s.clientH, "teclado aberto: painel rola por dentro (" + s.scrollH + " > " + s.clientH + ")");
  ok(
    s.btnTop >= 0 && s.btnBottom <= s.vh + 1,
    "teclado aberto: Emitir Contrato visível (" +
      Math.round(s.btnTop) +
      ".." +
      Math.round(s.btnBottom) +
      " de " +
      s.vh +
      ")"
  );
  ok(s.pageScrollY === 0, "teclado aberto: página atrás não rola");

  // rótulos varridos na tela: Configurações e login sem o nome antigo
  await page.setViewportSize({ width: 393, height: 852 });
  await page.evaluate(() => {
    closeSheet();
    V.screen = "settings";
    render();
  });
  await page.waitForTimeout(200);
  const settings = await page.textContent("#app");
  ok(settings.includes("Conta e sincronização"), "Configurações: seção Conta e sincronização");
  ok(settings.includes("Conectar conta"), "Configurações: botão Conectar conta");
  ok(!settings.includes("CapitalFlow"), "Configurações sem CapitalFlow no texto visível");
  await page.evaluate(() => sbOpenSheet("login"));
  await page.waitForTimeout(300);
  const login = await page.evaluate(() => ({
    title: document.querySelector("#sheet .h h2").textContent.trim(),
    text: document.querySelector("#sheet .p").textContent,
  }));
  ok(login.title === "Entrar", "login: título só Entrar: " + JSON.stringify(login.title));
  ok(!login.text.includes("CapitalFlow"), "login sem CapitalFlow no texto visível");

  ok(!errors.length, "sem erros de página: " + errors.join("; "));
  await browser.close();
  console.log(fails ? fails + " FAIL" : "all ok");
  process.exit(fails ? 1 : 0);
})();
