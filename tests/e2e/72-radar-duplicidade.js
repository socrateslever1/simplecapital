// Item 11 da fila (paridade do radar + idempotência real): caixa única de
// sugestões (bancos + Samsung Pay + Uber + 99 corridas) acessível pelas
// Configurações, veredito por sugestão contra os lançamentos existentes
// (incl. sincronizado do CapitalFlow, cf-exp-), vincular sem criar lançamento,
// "lançar mesmo assim" sempre disponível e trava de duplicidade ao salvar —
// confirmar a mesma sugestão duas vezes não duplica sem passar pelo aviso.
const { chromium, appUrl, launchOptions, outDir } = require("./harness");
outDir("72-radar-duplicidade");
let fails = 0;
const ok = (c, m) => {
  console.log((c ? "PASS " : "FAIL ") + m);
  if (!c) fails++;
};
const settle = page => page.waitForTimeout(300);
const manausToday = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Manaus" }).format(new Date());

(async () => {
  const browser = await chromium.launch(launchOptions);
  const ctx = await browser.newContext({ viewport: { width: 393, height: 852 }, locale: "pt-BR", uiLang: "pt-BR" });
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", e => errors.push(e.message));
  await page.goto(appUrl);
  await page.evaluate(day => {
    const now = Date.now();
    localStorage.setItem(
      "simplecapital:v1",
      JSON.stringify({
        v: 8,
        settings: { cur: "BRL", remind: { daily: false, time: "21:00", dues: false, dueTime: "09:00", check: false } },
        accounts: [
          { id: "accnu", name: "Nubank", type: "bank", currency: "BRL", opening: 2000 },
          { id: "cardbr", name: "Bradesco final 5555", type: "card", currency: "BRL", opening: 0 },
          { id: "acc99", name: "99Pay", type: "wallet", currency: "BRL", opening: 100 },
        ],
        txns: [
          /* lançamento feito no CapitalFlow e sincronizado (cf-exp-, marca de origem):
             a mesma compra do aviso do Bradesco abaixo */
          {
            id: "cf-exp-1",
            type: "expense",
            amount: 200,
            account: "cardbr",
            cat: "shopping",
            date: day,
            payee: "AMAZON BR",
            note: "AMAZON BR (notificação bancária)",
            ts: now - 30 * 60000,
          },
          /* mesmo valor/dia da corrida do Uber, sem corroboração: provável */
          {
            id: "local-uber",
            type: "expense",
            amount: 23.45,
            account: "accnu",
            cat: "transport",
            date: day,
            payee: "Transporte",
            note: "",
            ts: now - 5 * 3600000,
          },
        ],
        loans: [],
        plans: [],
        assets: [],
      })
    );
  }, manausToday);
  await page.reload();
  await settle(page);
  await page.evaluate(() => {
    window.__banksAsked = null;
    window.Android = {
      bankNotificationPreview: banksJson => {
        window.__banksAsked = JSON.parse(banksJson);
        const now = (window.__notifBase = window.__notifBase || Date.now());
        return JSON.stringify({
          allowed: true,
          connected: true,
          items: [
            {
              bank: "bradesco",
              kind: "Compra",
              cents: 20000,
              merchant: "AMAZON BR",
              cardLast4: "5555",
              at: now - 60000,
            },
            { bank: "uber", kind: "Corrida", cents: 2345, merchant: "", cardLast4: "", at: now - 120000 },
            {
              bank: "samsungpay",
              kind: "Compra",
              cents: 8990,
              merchant: "MERCADO LIVRE",
              cardLast4: "5555",
              at: now - 180000,
            },
            { bank: "99", kind: "Corrida", cents: 1890, merchant: "", cardLast4: "", at: now - 240000 },
          ],
        });
      },
    };
  });

  /* ---- caixa única pelas Configurações, sem conferência de saldos ---- */
  await page.click('#app [data-act="go"][data-v="settings"]');
  await settle(page);
  ok((await page.locator('[data-act="bank-notif-inbox"]').count()) === 1, "Configurações tem a caixa de sugestões");
  await page.click('[data-act="bank-notif-inbox"]');
  await settle(page);
  const sheetText = await page.textContent("#sheet");
  ok(sheetText.includes("Sugestões de notificações"), "caixa única abre com título próprio");
  const asked = await page.evaluate(() => window.__banksAsked);
  ok(
    ["nubank", "bradesco", "99pay", "infinitepay", "samsungpay", "uber", "99"].every(b => asked.includes(b)),
    "consulta pede todas as fontes do radar: " + JSON.stringify(asked)
  );
  ok((await page.locator('#sheet [data-act="bank-notif-launch"]').count()) === 4, "quatro sugestões na caixa");
  ok(sheetText.includes("Samsung Pay") && sheetText.includes("Uber"), "novas fontes aparecem na caixa");
  ok(sheetText.includes("Já existe lançamento igual"), "veredito exato p/ compra já lançada no CapitalFlow");
  ok(sheetText.includes("Provável duplicidade"), "veredito provável p/ mesmo valor/dia sem corroboração");
  ok(!sheetText.includes("Novo") && !sheetText.includes("Pendente"), "sem selo NOVO/PENDENTE redundante");
  ok(sheetText.includes("AMAZON BR"), "lançamento casado é mostrado na sugestão");
  const txns0 = await page.evaluate(() => S.txns.length);
  ok(txns0 === 2, "consultar não grava nada sozinho");

  /* ---- vincular o exato: marca tratado, nenhum lançamento novo ---- */
  await page.click('#sheet [data-act="bank-notif-link"][data-v="0"]');
  await settle(page);
  ok((await page.evaluate(() => S.txns.length)) === txns0, "vincular não cria lançamento");
  let text = await page.textContent("#sheet .bank-review");
  ok(text.includes("Vinculada"), "sugestão vinculada ganha o selo");
  /* pendentes primeiro: Uber(0), Samsung Pay(1), 99(2), vinculada Bradesco(3) */
  ok(
    (await page.locator('#sheet [data-act="bank-notif-link"][data-v="3"]').count()) === 0,
    "vinculada não oferece vincular de novo"
  );
  ok(
    (await page.getAttribute('#sheet [data-act="bank-notif-launch"][data-v="3"]', "aria-label")).includes(
      "Lançar mesmo assim"
    ),
    "lançar mesmo assim continua disponível após vincular"
  );

  /* ---- Samsung Pay novo: confirma pré-preenchido, salva uma vez ---- */
  await page.click('#sheet [data-act="bank-notif-launch"][data-v="1"]');
  await settle(page);
  ok((await page.inputValue("#f-amt")) === "89.90", "Samsung Pay abre com o valor do aviso");
  ok((await page.inputValue("#f-payee")) === "MERCADO LIVRE", "Samsung Pay abre com o estabelecimento");
  ok(
    (await page.getAttribute('#sheet [data-act="f-acc"][data-v="cardbr"]', "aria-pressed")) === "true",
    "cartão casado pelo final 5555"
  );
  ok((await page.evaluate(() => S.txns.length)) === txns0, "abrir a sugestão ainda não grava");
  ok((await page.evaluate(() => F.cat)) === "shopping", "categoria provável pré-selecionada (Mercado Livre)");
  await page.click('#sheet [data-act="tx-save"]');
  await settle(page);
  ok((await page.evaluate(() => S.txns.length)) === txns0 + 1, "salvar grava a despesa revisada uma vez");
  text = await page.textContent("#sheet .bank-review");
  ok(text.includes("Confirmada"), "volta à caixa com o aviso tratado");

  /* ---- confirmar a MESMA sugestão de novo: salvar avisa e vincular não duplica ---- */
  /* pendentes Uber(0)/99(1) primeiro; tratadas Bradesco(2)/Samsung Pay(3) no histórico recolhido */
  await page.click("#sheet details.bn-history > summary");
  await settle(page);
  await page.click('#sheet [data-act="bank-notif-launch"][data-v="3"]');
  await settle(page);
  ok((await page.evaluate(() => F.cat)) === "shopping", "categoria provável pré-selecionada de novo");
  await page.click('#sheet [data-act="tx-save"]');
  await settle(page);
  const dialog = await page.textContent("#pop");
  ok(
    dialog.includes("Já existe lançamento igual"),
    "salvar de novo barra com o veredito: " + dialog.trim().slice(0, 80)
  );
  ok((await page.evaluate(() => S.txns.length)) === txns0 + 1, "nada gravado antes de decidir no aviso");
  await page.click('#pop [data-act="ask-alt"]'); // Vincular ao lançamento
  await settle(page);
  ok((await page.evaluate(() => S.txns.length)) === txns0 + 1, "vincular no aviso não duplica");
  text = await page.textContent("#sheet .bank-review");
  ok(text.includes("Vinculada"), "caixa mostra o vínculo feito no aviso de salvar");

  /* ---- Uber provável: lançar mesmo assim pelo aviso salva a compra legítima ---- */
  await page.click('#sheet [data-act="bank-notif-launch"][data-v="0"]');
  await settle(page);
  ok((await page.inputValue("#f-payee")) === "Uber", "corrida abre com beneficiário Uber");
  ok((await page.textContent("#f-catchip")).includes("Transporte"), "corrida abre na categoria Transporte");
  await page.click('#sheet [data-act="tx-save"]');
  await settle(page);
  const dialog2 = await page.textContent("#pop");
  ok(dialog2.includes("Provável duplicidade"), "salvar provável avisa antes: " + dialog2.trim().slice(0, 80));
  await page.click('#pop [data-act="ask-ok"]'); // Lançar mesmo assim
  await settle(page);
  const uberTxns = await page.evaluate(() => S.txns.filter(t => t.payee === "Uber"));
  ok(uberTxns.length === 1 && uberTxns[0].amount === 23.45, "lançar mesmo assim grava a corrida legítima");

  /* ---- 99 corridas novo: confirma e salva ---- */
  await page.click('#sheet [data-act="bank-notif-launch"][data-v="0"]');
  await settle(page);
  ok((await page.inputValue("#f-amt")) === "18.90", "99 abre com o valor da corrida");
  ok((await page.inputValue("#f-payee")) === "99", "corrida abre com beneficiário 99");
  await page.click('#sheet [data-act="tx-save"]');
  await settle(page);
  const tx99 = await page.evaluate(() => S.txns.filter(t => t.payee === "99"));
  ok(tx99.length === 1 && tx99[0].cat === "transport", "corrida da 99 salva em Transporte sem aviso (era nova)");

  ok(errors.length === 0, "sem erros de página: " + JSON.stringify(errors));
  await browser.close();
  console.log(fails ? fails + " FAILED" : "ALL PASSED");
  process.exit(fails ? 1 : 0);
})().catch(error => {
  console.error(error);
  process.exit(1);
});
