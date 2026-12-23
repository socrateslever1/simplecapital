// Pedido do Sócrates 23/12/2026 (print do CapitalFlow: recebimento do Nubank
// caindo na 99Pay — "tem q colocar aí todas as opções de recebimento para
// escolher"): no SimpleCapital, o seletor de conta do lançamento mostra TODAS
// as contas ativas, maior saldo primeiro, com saldo em cada chip (arquivada
// fora); a sugestão de recebimento pré-seleciona a conta do banco do aviso e,
// sem conta daquele banco, a ativa de maior saldo — nunca a 99Pay só por ser
// a primeira cadastrada.
const { chromium, appUrl, launchOptions, outDir } = require("./harness");
outDir("74-recebimento-contas");
let fails = 0;
const ok = (c, m) => {
  console.log((c ? "PASS " : "FAIL ") + m);
  if (!c) fails++;
};
const settle = page => page.waitForTimeout(300);

(async () => {
  const browser = await chromium.launch(launchOptions);
  const ctx = await browser.newContext({ viewport: { width: 393, height: 852 }, locale: "pt-BR", uiLang: "pt-BR" });
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", e => errors.push(e.message));
  await page.goto(appUrl);
  await page.evaluate(() => {
    localStorage.setItem(
      "simplecapital:v1",
      JSON.stringify({
        v: 8,
        settings: { cur: "BRL", remind: { daily: false, time: "21:00", dues: false, dueTime: "09:00", check: false } },
        accounts: [
          /* ordem de cadastro do print: 99Pay primeiro, saldo pequeno */
          { id: "acc99", name: "99Pay", type: "wallet", currency: "BRL", opening: 12.73 },
          { id: "accnu", name: "Nubank", type: "bank", currency: "BRL", opening: 850 },
          { id: "accbr", name: "Bradesco", type: "bank", currency: "BRL", opening: 4200.74 },
          { id: "accarch", name: "Nubank antiga", type: "bank", currency: "BRL", opening: 99999, archived: true },
        ],
        txns: [],
        loans: [],
        plans: [],
        assets: [],
      })
    );
  });
  await page.reload();
  await settle(page);
  await page.evaluate(() => {
    window.Android = {
      bankNotificationPreview: () =>
        JSON.stringify({
          allowed: true,
          connected: true,
          items: [
            {
              bank: "nubank",
              kind: "Pix recebido",
              cents: 15000,
              merchant: "FULANO",
              cardLast4: "",
              at: Date.now() - 60000,
            },
            {
              bank: "inter",
              kind: "Pix recebido",
              cents: 20000,
              merchant: "CICLANO",
              cardLast4: "",
              at: Date.now() - 120000,
            },
          ],
        }),
    };
  });
  const chipOrder = () =>
    page.evaluate(() =>
      [...document.querySelectorAll('#sheet [data-act="f-acc"]')].map(el => el.getAttribute("data-v"))
    );
  const pressed = id => page.getAttribute(`#sheet [data-act="f-acc"][data-v="${id}"]`, "aria-pressed");

  /* ---- recebimento do Nubank: todas as ativas, maior saldo primeiro, Nubank pré-selecionada ---- */
  await page.click('#app [data-act="go"][data-v="settings"]');
  await settle(page);
  await page.click('[data-act="bank-notif-inbox"]');
  await settle(page);
  ok(
    (await page.locator('#sheet [data-act="bank-notif-launch"]').count()) === 2,
    "duas sugestões de recebimento na caixa"
  );
  await page.click('#sheet [data-act="bank-notif-launch"][data-v="0"]');
  await settle(page);
  ok((await page.inputValue("#f-amt")) === "150.00", "recebimento abre com o valor do aviso");
  ok(
    JSON.stringify(await chipOrder()) === JSON.stringify(["accbr", "accnu", "acc99"]),
    "todas as contas ativas, maior saldo primeiro: " + JSON.stringify(await chipOrder())
  );
  ok(
    (await page.locator('#sheet [data-act="f-acc"][data-v="accarch"]').count()) === 0,
    "conta arquivada fora do seletor"
  );
  ok((await pressed("accnu")) === "true", "Nubank pré-selecionada pelo banco do aviso");
  ok((await pressed("acc99")) === "false", "99Pay não é a pré-selecionada");
  const chipsText = await page.evaluate(() =>
    [...document.querySelectorAll('#sheet [data-act="f-acc"]')].map(el => el.textContent.replace(/\s+/g, " ").trim())
  );
  ok(
    chipsText[0].includes("4.200,74") && chipsText[1].includes("850") && chipsText[2].includes("12,73"),
    "saldo visível em cada opção: " + JSON.stringify(chipsText)
  );
  ok((await page.evaluate(() => S.txns.length)) === 0, "abrir a sugestão não grava nada");

  /* ---- recebimento de banco sem conta (Inter): pré-seleciona a de maior saldo ---- */
  await page.evaluate(() => closeSheet());
  await settle(page);
  /* fechar o lançamento volta à caixa (BACKTO); se não voltou, reabre pelas Configurações */
  if ((await page.locator('#sheet [data-act="bank-notif-launch"]').count()) === 0) {
    await page.click('[data-act="bank-notif-inbox"]');
    await settle(page);
  }
  await page.click('#sheet [data-act="bank-notif-launch"][data-v="1"]');
  await settle(page);
  ok((await page.inputValue("#f-amt")) === "200.00", "segundo recebimento abre com o valor do aviso");
  ok((await pressed("accbr")) === "true", "sem conta do banco do aviso, maior saldo pré-selecionada");
  ok(
    JSON.stringify(await chipOrder()) === JSON.stringify(["accbr", "accnu", "acc99"]),
    "ordem maior saldo primeiro também sem casamento de banco"
  );

  ok(errors.length === 0, "sem erros de página: " + JSON.stringify(errors));
  await browser.close();
  console.log(fails ? fails + " FAILED" : "ALL PASSED");
  process.exit(fails ? 1 : 0);
})().catch(error => {
  console.error(error);
  process.exit(1);
});
