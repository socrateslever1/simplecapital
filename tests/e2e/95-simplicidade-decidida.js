// Fila de simplicidade decidida pelo Sócrates ("Decida", 28/12/2026):
// direção reconhecida sem alternador, categoria provável/neutra sem
// travar, uma interrupção ao abrir, home/carteira/ajustes essenciais
// primeiro e duplicidades num lugar só. Dados fictícios.
const { chromium, appUrl, launchOptions } = require("./harness");
let fails = 0;
const ok = (c, m) => {
  console.log((c ? "PASS " : "FAIL ") + m);
  if (!c) fails++;
};
(async () => {
  const browser = await chromium.launch(launchOptions);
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
  const errors = [];
  page.on("pageerror", e => errors.push(e.message));
  await page.goto(appUrl);
  await page.evaluate(() => {
    S = blank();
    S.settings.cur = "BRL";
    S.settings.lastCheck = today();
    S.settings.home = "month";
    S.accounts = [
      { id: "nu", name: "Nubank", type: "bank", currency: "BRL", opening: 4820.55, archived: false },
      { id: "c6", name: "C6 Bank", type: "card", currency: "BRL", opening: -1240.1, archived: false },
    ];
    S.txns.push({
      id: "e1",
      ts: 1,
      date: today(),
      type: "expense",
      amount: 100,
      account: "nu",
      cat: "groceries",
      note: "",
      payee: "Mercado Exemplo",
    });
    save();
    V.screen = "home";
    V.period = "month";
    V.anchor = today();
    render();
  });
  await page.waitForTimeout(300);
  ok(await page.evaluate(() => document.body.innerText.includes("1/2")), "barra de saldo com 2 painéis");
  // conferência reconhecida: sem alternador, troca discreta, categoria neutra
  const conf = await page.evaluate(() => {
    const item = {
      bank: "nubank",
      kind: "Pix recebido",
      cents: 20000,
      at: Date.now(),
      merchant: "Pessoa Exemplo",
      mode: "account",
      modeKnown: true,
    };
    BANK_NOTIF_ITEMS = [item];
    BANK_NOTIF_RETURN = "inbox";
    bankNotifLaunch(0);
    return {
      dir: !!document.querySelector(".bn-dir"),
      swap: (document.querySelector(".bn-dir-swap") || {}).textContent || "",
      cat: F.cat,
    };
  });
  ok(!conf.dir && /Não é recebimento/.test(conf.swap), "direção reconhecida sem alternador, troca discreta");
  ok(conf.cat === "otherin", "sem categoria provável, neutra pré-selecionada");
  // ambígua mantém alternador
  const amb = await page.evaluate(() => {
    closeSheet();
    const item = {
      bank: "nubank",
      kind: "",
      cents: 5000,
      at: Date.now(),
      merchant: "Loja Exemplo",
      mode: "account",
      modeKnown: false,
    };
    BANK_NOTIF_ITEMS = [item];
    bankNotifLaunch(0);
    return !!document.querySelector(".bn-dir");
  });
  ok(amb, "direção ambígua mantém o alternador");
  // uma interrupção: sugestões já interromperam, conferência não empilha
  const one = await page.evaluate(() => {
    closeSheet();
    OPENING_INTERRUPTION = "suggestions";
    S.settings.lastCheck = "";
    S.settings.remind.check = true;
    S.settings.remind.checkTime = "00:00";
    return maybeOpenBalanceCheck(true);
  });
  ok(one === false, "uma interrupção só ao abrir (conferência fica no sino)");
  // carteira essencial primeiro
  const wallet = await page.evaluate(() => {
    OPENING_INTERRUPTION = "";
    V.screen = "liabs";
    render();
    const folds = [...document.querySelectorAll(".wallet-more")];
    return { folds: folds.length, closed: folds.every(d => !d.open), text: document.body.innerText };
  });
  ok(wallet.folds >= 2 && wallet.closed, "Carteira: secundários recolhidos");
  ok(/Contas/.test(wallet.text) && /Cartões|Faturas/.test(wallet.text), "Carteira: essencial visível");
  // ajustes recolhidos + apresentações secundárias recolhidas
  const settings = await page.evaluate(() => {
    V.screen = "settings";
    render();
    const folds = [...document.querySelectorAll(".ssec-fold")];
    const pres = document.querySelector(".pres-more");
    const main = [...document.querySelectorAll(".hv-pick-main [data-act='pres-view']")].map(b => b.dataset.v);
    return { folds: folds.length, closed: folds.filter(d => !d.open).length, presClosed: pres && !pres.open, main };
  });
  ok(settings.folds >= 8 && settings.closed >= 8, "Ajustes em índice recolhido");
  ok(settings.presClosed && settings.main.join(",") === "ring,bars", "home: círculo+barras à mostra, resto recolhido");
  ok(!errors.length, "sem erros de página: " + errors.join("; "));
  await browser.close();
  process.exit(fails ? 1 : 0);
})();
