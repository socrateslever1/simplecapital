// Leitor de notificação modernizado (item 37, paridade CapitalFlow
// 1.0.1130): catálogo amplo com detecção de instalados (instalados
// primeiro com selo, ligar todos, fonte nova sinalizada nunca
// silenciosa), reconhecimento por tipo (aviso de fatura × pagamento de
// fatura × gasto × recebimento, estorno/salário), conta × cartão
// explícito ou "a conferir", quem mandou/recebeu e categoria provável
// com motivo trocável. Sugestão p/ confirmar: nada lança sozinho.
const { chromium, appUrl, launchOptions, outDir } = require("./harness");
outDir("83-leitor-notificacao");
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
          installed: JSON.parse(localStorage.getItem("__installed") || "[]"),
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
        settings: {
          cur: "BRL",
          bankNotifAuto: false,
          remind: { daily: false, time: "21:00", dues: false, dueTime: "09:00", check: false },
        },
        accounts: [
          { id: "cf-acc-nu", name: "Nubank", type: "bank", currency: "BRL", opening: 3000 },
          { id: "cf-acc-br", name: "Bradesco", type: "bank", currency: "BRL", opening: 8000 },
          { id: "cf-card-br", name: "Bradesco final 5555", type: "card", currency: "BRL", opening: 0 },
          { id: "cf-acc-cx", name: "Caixa", type: "bank", currency: "BRL", opening: 1000 },
        ],
        txns: [
          {
            id: "tx-netflix",
            type: "expense",
            amount: 59.99,
            cat: "bills",
            account: "cf-acc-nu",
            date: "2026-11-10",
            payee: "Netflix",
            note: "",
          },
        ],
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
    localStorage.setItem("__installed", JSON.stringify(["nubank", "itau", "caixa"]));
    localStorage.setItem(
      "__items",
      JSON.stringify([
        {
          bank: "bradesco",
          kind: "Aviso de fatura",
          cents: 123456,
          merchant: "",
          cardLast4: "",
          mode: "card",
          modeKnown: true,
          at: now - 60000,
        },
        {
          bank: "caixa",
          kind: "Salário/benefício",
          cents: 600000,
          merchant: "",
          cardLast4: "",
          mode: "account",
          modeKnown: true,
          at: now - 120000,
        },
        {
          bank: "nubank",
          kind: "Estorno/reembolso",
          cents: 3500,
          merchant: "LOJA",
          cardLast4: "",
          mode: "account",
          modeKnown: false,
          at: now - 180000,
        },
        {
          bank: "99pay",
          kind: "Pix enviado",
          cents: 8000,
          merchant: "Maria Exemplo",
          cardLast4: "",
          mode: "account",
          modeKnown: true,
          at: now - 240000,
        },
        {
          bank: "samsungpay",
          kind: "Compra",
          cents: 5000,
          merchant: "PADARIA",
          cardLast4: "4321",
          mode: "card",
          modeKnown: false,
          at: now - 300000,
        },
        {
          bank: "bradesco",
          kind: "Compra",
          cents: 8420,
          merchant: "Farmácia Exemplo",
          cardLast4: "5555",
          mode: "card",
          modeKnown: true,
          at: now - 360000,
        },
        {
          bank: "itau",
          kind: "Compra",
          cents: 7000,
          merchant: "LOJA ITAU",
          cardLast4: "",
          mode: "card",
          modeKnown: false,
          at: now - 420000,
        },
      ])
    );
  });
  await page.reload();
  await settle(page);
  await page.evaluate(() => openBankNotifInbox());
  await settle(page);
  let text = await page.textContent("#sheet");

  /* ---- fonte nova detectada: sinalizada, nunca lida em silêncio ---- */
  ok(text.includes("Novo app financeiro detectado"), "fonte nova sinalizada no topo da caixa");
  ok(text.includes("Itaú") && text.includes("Caixa"), "instaladas não marcadas nomeadas no aviso");
  ok(!text.includes("LOJA ITAU"), "fonte não marcada não é lida antes de ligar");
  ok(
    (await page.locator('#sheet [data-act-change="bank-notif-source"]').count()) === 31,
    "catálogo amplo: 31 fontes na configuração"
  );
  const firstSources = await page.evaluate(() =>
    [...document.querySelectorAll('#sheet [data-act-change="bank-notif-source"]')].slice(0, 3).map(x => x.dataset.v)
  );
  ok(
    JSON.stringify(firstSources) === JSON.stringify(["nubank", "itau", "caixa"]),
    "instalados primeiro na configuração: " + JSON.stringify(firstSources)
  );
  ok(text.includes("instalado") && text.includes("não instalado"), "selo instalado/não instalado");
  ok(
    (await page.locator('#sheet [data-act="bank-notif-enable-all"]').count()) === 1,
    "botão ligar leitura de todos os instalados"
  );

  /* dispensar: some o aviso, continua não lida */
  await page.click('#sheet [data-act="bank-notif-new-dismiss"]');
  await settle(page);
  text = await page.textContent("#sheet");
  ok(!text.includes("Novo app financeiro detectado"), "dispensar fonte nova some com o aviso");
  ok(!text.includes("LOJA ITAU"), "dispensada continua não lida");

  /* ligar todos os instalados: marca e passa a ler */
  await page.click('#sheet [data-act="bank-notif-enable-all"]');
  await settle(page);
  text = await page.textContent("#sheet");
  ok(text.includes("LOJA ITAU"), "ligar todos os instalados passa a ler a fonte nova");
  ok(
    await page.evaluate(() => {
      const sel = bankNotifSourcesSelected();
      return sel.includes("itau") && sel.includes("caixa") && sel.includes("nubank");
    }),
    "instalados marcados após ligar todos"
  );
  ok(
    (await page.locator('#sheet [data-act="bank-notif-enable-all"]').count()) === 0,
    "sem instalado desmarcado, botão some"
  );

  /* ---- reconhecimento na linha do radar ---- */
  ok(text.includes("Aviso de fatura"), "aviso de fatura reconhecido na linha");
  ok(text.includes("Salário/benefício") && text.includes("provável: Ganhos"), "salário com categoria provável");
  ok(text.includes("Estorno/reembolso") && text.includes("conta ou cartão a conferir"), "estorno a conferir na linha");
  ok(text.includes("Pix enviado"), "pix enviado reconhecido");
  ok(text.includes("cartão da carteira — banco a conferir"), "carteira sinaliza banco a conferir");
  ok(text.includes("Compra no cartão") && text.includes("provável: Saúde"), "compra cartão + provável farmácia");
  ok(
    await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
    "sem overflow horizontal em 393px"
  );

  const launch = async (kind, merchant) => {
    await page.evaluate(() => openBankNotifInbox());
    await settle(page);
    await page.evaluate(
      ([k, m]) => {
        const idx = BANK_NOTIF_ITEMS.findIndex(i => (k ? i.kind === k : true) && (m ? i.merchant === m : true));
        document.querySelector('#sheet [data-act="bank-notif-launch"][data-v="' + idx + '"]').click();
      },
      [kind || "", merchant || ""]
    );
    await settle(page);
  };

  /* ---- aviso de fatura: não é pagamento, baixar é classificação ---- */
  await launch("Aviso de fatura");
  text = await page.textContent("#sheet");
  ok(text.includes("Aviso de fatura"), "folha reconhece aviso de fatura na linha única");
  ok(text.includes("ainda não é pagamento"), "folha diz que aviso ainda não é pagamento");
  ok(
    (await page.locator('#sheet [data-act="bank-notif-class-invoice"]').count()) === 1,
    "baixar fatura oferecido a partir do aviso"
  );
  ok((await page.evaluate(() => S.txns.length)) === 1, "abrir o aviso não lança nada");
  await page.evaluate(() => closeSheet());
  await settle(page);

  /* ---- salário: recebimento com categoria provável pré-selecionada ---- */
  await launch("Salário/benefício");
  text = await page.textContent("#bn-recog");
  ok(text.includes("categoria provável Ganhos"), "salário: categoria provável com motivo");
  ok(text.includes("o aviso é de salário/benefício"), "motivo da categoria escrito");
  ok((await page.evaluate(() => F.type)) === "income", "salário abre como recebimento");
  ok((await page.evaluate(() => F.cat)) === "income", "categoria provável pré-selecionada e trocável");
  await page.evaluate(() => closeSheet());
  await settle(page);

  /* ---- estorno: recebimento, modo a conferir ---- */
  await launch("Estorno/reembolso");
  text = await page.textContent("#bn-recog");
  ok(text.includes("conta ou cartão não veio explícito"), "estorno sem pista diz a conferir na folha");
  ok((await page.evaluate(() => F.type)) === "income", "estorno abre como recebimento");
  await page.evaluate(() => closeSheet());
  await settle(page);

  /* ---- quem recebeu / quem mandou ---- */
  await launch("Pix enviado");
  text = await page.textContent("#sheet");
  ok(text.includes("Maria Exemplo"), "pix enviado diz para quem no topo");
  await page.evaluate(() => closeSheet());
  await settle(page);

  /* ---- carteira: banco desconhecido ---- */
  await launch("Compra", "PADARIA");
  text = await page.textContent("#bn-recog");
  ok(text.includes("o banco não veio no aviso"), "carteira avisa banco desconhecido na folha");
  await page.evaluate(() => closeSheet());
  await settle(page);

  /* ---- categoria provável pelo estabelecimento, trocável ---- */
  await launch("", "Farmácia Exemplo");
  text = await page.textContent("#bn-recog");
  ok(text.includes("categoria provável Saúde"), "farmácia: provável Saúde");
  ok(text.includes('pelo estabelecimento "Farmácia Exemplo"'), "motivo pelo estabelecimento");
  ok((await page.evaluate(() => F.cat)) === "health", "provável pré-selecionada");
  ok(
    (await page.getAttribute('#sheet [data-act="f-acc"][data-v="cf-card-br"]', "aria-pressed")) === "true",
    "cartão final da instituição pré-selecionado"
  );
  await page.evaluate(() => closeSheet());
  await settle(page);

  /* ---- histórico do dono vence palavra-chave (Netflix já é Boletos) ---- */
  const hist = await page.evaluate(() =>
    bankNotifProbableCat({ bank: "mercadopago", kind: "Pagamento", cents: 5999, merchant: "Netflix" })
  );
  ok(hist && hist.id === "bills" && hist.reasonKey === "bankNotif.reasonHistory", "categoria do histórico vence");
  const none = await page.evaluate(() =>
    bankNotifProbableCat({ bank: "nubank", kind: "Compra", cents: 1000, merchant: "Loja Qualquer" })
  );
  ok(none === null, "sem pista, sem categoria provável fingida");

  ok(errors.length === 0, "sem erros de página: " + JSON.stringify(errors));
  await browser.close();
  console.log(fails ? fails + " FAILED" : "ALL PASSED");
  process.exit(fails ? 1 : 0);
})().catch(error => {
  console.error(error);
  process.exit(1);
});
