// Folha de conferência de notificação (paridade CapitalFlow 1.0.1127):
// um Confirmar fixo, descrição no topo antes das categorias, origem do
// aviso identificada com pré-seleção sinalizada (chute não parece certeza),
// erro visível destacando o campo ao salvar sem categoria/valor/conta e
// sem o chip morto Despesa/Receita.
const { chromium, appUrl, launchOptions, outDir } = require("./harness");
outDir("80-conferir-notificacao");
let fails = 0;
const ok = (c, m) => {
  console.log((c ? "PASS " : "FAIL ") + m);
  if (!c) fails++;
};
const settle = page => page.waitForTimeout(300);

(async () => {
  const browser = await chromium.launch(launchOptions);
  const ctx = await browser.newContext({ viewport: { width: 393, height: 852 }, locale: "pt-BR", uiLang: "pt-BR" });
  await ctx.addInitScript(() => {
    window.Android = {
      setWidget() {},
      setReminders() {},
      takeActions() {
        return "[]";
      },
      getColors() {
        return null;
      },
      setBars() {},
      requestNotifications() {},
      ready() {},
      bankNotificationPreview(banks) {
        const selected = new Set(JSON.parse(banks));
        return JSON.stringify({
          allowed: true,
          connected: true,
          items: JSON.parse(localStorage.getItem("__items") || "[]").filter(i => selected.has(i.bank)),
        });
      },
    };
  });
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", e => errors.push(e.message));
  await page.goto(appUrl);
  await page.evaluate(() => {
    const now = Date.now();
    localStorage.setItem(
      "simplecapital:v1",
      JSON.stringify({
        v: 8,
        settings: { cur: "BRL", remind: { daily: false, time: "21:00", dues: false, dueTime: "09:00", check: false } },
        accounts: [
          { id: "cf-acc-nu", name: "Nubank", type: "bank", currency: "BRL", opening: 1000 },
          { id: "cf-acc-br", name: "Bradesco", type: "bank", currency: "BRL", opening: 8000 },
          { id: "cf-card-br", name: "Bradesco final 5555", type: "card", currency: "BRL", opening: 0 },
        ],
        txns: [],
        loans: [],
        plans: [],
        assets: [],
      })
    );
    localStorage.setItem("sc_supabase_session", JSON.stringify({ access_token: "teste", user: { id: "u1" } }));
    localStorage.setItem(
      "sc_cf_cards_meta",
      JSON.stringify({
        "cf-card-br": {
          status: "ACTIVE",
          last4: "5555",
          invoice: {
            amount: 1234.56,
            dueMonth: "2027-01",
            dueDate: "2027-01-03",
            cycles: [{ dueMonth: "2027-01", amount: 1234.56, dueDate: "2027-01-03", closed: true }],
          },
        },
      })
    );
    localStorage.setItem(
      "__items",
      JSON.stringify([
        { bank: "nubank", kind: "Pix recebido", cents: 5000, merchant: "Loja", cardLast4: "", at: now - 60000 },
        { bank: "uber", kind: "Compra", cents: 2500, merchant: "Loja Central", cardLast4: "", at: now - 120000 },
        { bank: "bradesco", kind: "Pagamento", cents: 10000, merchant: "Boleto", cardLast4: "", at: now - 180000 },
        { bank: "bradesco", kind: "Compra", cents: 7000, merchant: "Mercado", cardLast4: "5555", at: now - 240000 },
        { bank: "samsungpay", kind: "Compra", cents: 9000, merchant: "Farmácia", cardLast4: "9999", at: now - 300000 },
        { bank: "bradesco", kind: "Compra", cents: 11000, merchant: "Padaria", cardLast4: "9999", at: now - 360000 },
      ])
    );
  });
  await page.reload();
  await settle(page);
  await page.click('#sheet [data-act="bank-notif-auto-later"]');
  await settle(page);

  const launch = async i => {
    await page.evaluate(() => openBankNotifInbox());
    await settle(page);
    await page.click('#sheet [data-act="bank-notif-launch"][data-v="' + i + '"]');
    await settle(page);
  };
  const origin = () => page.textContent("#bn-origin");

  /* ---- certeza: banco com uma conta só ---- */
  await launch(0);
  ok((await origin()).includes("Origem do aviso: Nubank"), "origem identificada (Nubank)");
  ok((await origin()).includes("conta pré-selecionada: Nubank"), "conta do banco pré-selecionada como certeza");
  ok((await page.locator("#sheet .bn-guess").count()) === 0, "certeza não ganha marca de chute");
  ok(
    (await page.locator('#sheet [data-act="bank-notif-class-entry"]').count()) === 0,
    "chip morto Despesa/Receita fora"
  );
  ok((await page.locator('#sheet [data-act="tx-save"]').count()) === 1, "um botão de confirmar só");
  ok(
    (await page.evaluate(() => getComputedStyle(document.querySelector('[data-act="tx-save"]')).position)) === "sticky",
    "confirmar fixo (sticky), não rola com a página"
  );
  ok(
    await page.evaluate(() => {
      const note = document.querySelector("#f-note"),
        grid = document.querySelector("#f-catgrid");
      return !!(note.compareDocumentPosition(grid) & Node.DOCUMENT_POSITION_FOLLOWING);
    }),
    "descrição em cima, antes das categorias"
  );
  /* ícones de categoria temáticos e distintos na direção aberta */
  ok(
    await page.evaluate(() => {
      const icons = [...document.querySelectorAll("#f-catgrid .cat .ci svg")].map(s => s.innerHTML);
      return icons.length > 3 && new Set(icons).size === icons.length;
    }),
    "ícones de categoria distintos, sem duplicado"
  );
  await page.evaluate(() => closeSheet());
  await settle(page);

  /* ---- chute: Uber não diz a conta, sugere maior saldo sinalizado ---- */
  await launch(1);
  ok((await origin()).includes("Origem do aviso: Uber"), "origem Uber identificada");
  ok((await origin()).includes("não identifiquei a conta"), "chute escrito por extenso, não certeza");
  ok((await origin()).includes("Bradesco"), "sugestão é a conta de maior saldo");
  ok((await page.locator("#sheet .chip.bn-guess").count()) === 1, "chip sugerido marcado (tracejado)");
  /* salvar sem categoria: campo destacado com motivo, não só aviso */
  await page.click('#sheet [data-act="tx-save"]');
  await settle(page);
  ok((await page.locator("#f-catgrid.field-error").count()) === 1, "categoria faltante destacada");
  ok(
    (await page.getAttribute("#f-catgrid", "aria-invalid")) === "true" &&
      (await page.locator("#sheet .field-error-msg").count()) >= 1,
    "erro com aria-invalid e motivo visível embaixo do campo"
  );
  ok((await page.evaluate(() => S.txns.length)) === 0, "salvar sem categoria não lança");
  await page.click('#sheet [data-act="f-cat"][data-v="transport"]');
  await settle(page);
  ok((await page.locator("#sheet .field-error").count()) === 0, "escolher a categoria apaga o destaque");
  /* salvar sem valor */
  await page.evaluate(() => {
    document.querySelector("#f-amt").value = "";
  });
  await page.click('#sheet [data-act="tx-save"]');
  await settle(page);
  ok((await page.locator("#f-amt.field-error").count()) === 1, "valor faltante destacado");
  /* trocar a conta apaga a marca de chute e a linha vira escolha dele */
  await page.click('#sheet [data-act="f-acc"][data-v="cf-acc-nu"]');
  await settle(page);
  ok((await page.locator("#sheet .bn-guess").count()) === 0, "escolher conta apaga a marca de chute");
  ok((await origin()).includes("conta pré-selecionada: Nubank"), "linha da origem passa a dizer a conta escolhida");
  await page.evaluate(() => closeSheet());
  await settle(page);

  /* ---- várias contas do banco: Pagamento é conta, Compra final é cartão ---- */
  await launch(2);
  ok(
    (await origin()).includes("mais de uma conta desse banco"),
    "várias contas do banco: sugestão sinalizada, não certeza"
  );
  ok(
    (await page.getAttribute('#sheet [data-act="f-acc"][data-v="cf-acc-br"]', "aria-pressed")) === "true",
    "conta Bradesco marcada no pagamento"
  );
  await page.evaluate(() => closeSheet());
  await settle(page);
  await launch(3);
  ok((await origin()).includes("final 5555"), "origem com final do cartão");
  ok(
    (await page.getAttribute('#sheet [data-act="f-acc"][data-v="cf-card-br"]', "aria-pressed")) === "true",
    "cartão do final pré-selecionado na compra"
  );
  await page.evaluate(() => closeSheet());
  await settle(page);

  /* ---- Samsung Pay com final desconhecido: chute sinalizado ---- */
  await launch(4);
  ok(
    (await origin()).includes("não achei o cartão final 9999"),
    "final não encontrado é avisado, não chutado em silêncio"
  );
  ok((await page.locator("#sheet .chip.bn-guess").count()) === 1, "sugestão do Samsung Pay marcada como chute");
  await page.evaluate(() => closeSheet());
  await settle(page);

  /* ---- final informado sem cartão dele no banco: chute, não certeza ---- */
  await launch(5);
  ok((await origin()).includes("não achei o cartão final 9999"), "final sem correspondência no banco é avisado");
  ok((await page.locator("#sheet .chip.bn-guess").count()) === 1, "sugestão com final errado marcada como chute");
  await page.evaluate(() => closeSheet());
  await settle(page);

  /* ---- pagar fatura sem conta correspondente: não chuta a primeira ---- */
  await page.evaluate(() => sbOpenPayInvoiceSheet("cf-card-br", { amount: 100, dueMonth: "2027-01" }));
  await settle(page);
  ok(
    (await page.locator('#sheet [data-act="cf-pay-acc"][aria-pressed="true"]').count()) === 0,
    "fatura sem conta vinculada abre sem conta chutada"
  );
  ok((await page.textContent("#pg-error")).length > 0, "folha pede a conta em vez de chutar");
  ok(
    (await page.evaluate(() => getComputedStyle(document.querySelector("#pg-go")).position)) === "sticky",
    "confirmar da fatura fixo (sticky)"
  );
  await page.click("#pg-go");
  await settle(page);
  ok((await page.locator("#pg-acc-box.field-error").count()) === 1, "salvar fatura sem conta destaca as contas");
  await page.evaluate(() => closeSheet());
  await settle(page);

  /* ---- sem corte horizontal 360/393/412 na folha do chute ---- */
  for (const w of [360, 393, 412]) {
    await page.setViewportSize({ width: w, height: 800 });
    await launch(1);
    ok(
      await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
      "sem overflow horizontal em " + w + "px"
    );
    await page.evaluate(() => closeSheet());
    await settle(page);
  }

  ok(errors.length === 0, "sem erros de página: " + JSON.stringify(errors));
  await browser.close();
  console.log(fails ? fails + " FAILED" : "ALL PASSED");
  process.exit(fails ? 1 : 0);
})().catch(error => {
  console.error(error);
  process.exit(1);
});
