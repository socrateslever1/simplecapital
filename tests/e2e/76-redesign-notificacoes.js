// Redesign compacto da caixa de notificações + data nas folhas + janela única
// de conferência (24/12/2026, paridade CF 1.0.1121/1.0.1122): cartão baixo
// com ícone temático da fonte, valor com sinal, veredito curto só no alerta,
// sem NOVO/PENDENTE, histórico recolhido só com tratados, data do pagamento
// de fatura e do recebimento pré-preenchida com o dia do aviso e editável,
// direção/classificação dentro da janela (empréstimo concedido = saída).
// Nenhuma baixa/recebimento real: só abrir folhas e conferir campos.
const { chromium, appUrl, launchOptions, outDir } = require("./harness");
outDir("76-redesign-notificacoes");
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
    const day = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Manaus" }).format(new Date(now));
    window.__day = day;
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
        ],
        txns: [
          {
            id: "tx1",
            ts: now - 3600000,
            type: "expense",
            amount: 42.9,
            account: "cf-acc-nu",
            cat: "food",
            date: day,
            payee: "Mercado Exemplo",
            note: "",
          },
        ],
        loans: [
          {
            id: "cf-loan-marina",
            kind: "lend",
            person: "Marina Alves Prado",
            account: "cf-acc-nu",
            date: "2026-12-01",
            status: "open",
          },
        ],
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
    const items = [
      {
        bank: "samsungpay",
        kind: "Compra",
        cents: 4290,
        merchant: "Mercado Exemplo",
        cardLast4: "5555",
        at: now - 60000,
      },
      { bank: "uber", kind: "Corrida", cents: 1875, merchant: "", cardLast4: "", at: now - 120000 },
      { bank: "99", kind: "Corrida", cents: 1540, merchant: "", cardLast4: "", at: now - 180000 },
      { bank: "bradesco", kind: "Pagamento", cents: 123456, merchant: "", cardLast4: "", at: now - 86400000 },
      {
        bank: "nubank",
        kind: "Pix recebido",
        cents: 20000,
        merchant: "Marina Alves Prado",
        cardLast4: "",
        at: now - 2 * 86400000,
      },
      { bank: "99pay", kind: "Pix enviado", cents: 3093, merchant: "Padaria Exemplo", cardLast4: "", at: now - 300000 },
    ];
    localStorage.setItem("__items", JSON.stringify(items));
    const key = i => [i.bank, i.kind, i.cents, i.merchant || "", i.cardLast4 || "", i.at || ""].join("|");
    localStorage.setItem("sc_bank_notif_handled", JSON.stringify({ [key(items[5])]: { at: now, how: "ignored" } }));
  });
  await page.reload();
  await settle(page);
  await page.evaluate(() => openBankNotifInbox());
  await settle(page);
  let text = await page.textContent("#sheet");
  ok(!text.includes("Pendente") && !/\bNovo\b/.test(text), "sem selo NOVO/PENDENTE");
  ok(text.includes("Já existe lançamento igual"), "veredito curto só no alerta de duplicidade");
  ok(text.includes("−R$") || text.includes("-R$"), "valor de pagamento com sinal");
  ok(text.includes("+R$"), "valor de recebimento com sinal +");
  ok((await page.locator("#sheet .bn-spay").count()) >= 1, "Samsung Pay carteira com aproximação");
  ok((await page.locator("#sheet .bn-uber").count()) >= 1, "Uber faixa preta");
  ok((await page.locator("#sheet .bn-99").count()) >= 1, "99 corridas amarelo com carrinho");
  const hist = await page.evaluate(() => {
    const d = document.querySelector("#sheet details.bn-history");
    return d ? { open: d.open, text: d.textContent } : null;
  });
  ok(!!hist && !hist.open, "histórico recolhido");
  ok(hist && hist.text.includes("Ignorada") && hist.text.includes("Padaria Exemplo"), "histórico só com tratados");
  ok(hist && !hist.text.includes("Mercado Exemplo"), "pendente não repete no histórico");
  for (const w of [360, 393, 412]) {
    await page.setViewportSize({ width: w, height: 852 });
    await settle(page);
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth
    );
    ok(overflow <= 0, "sem corte horizontal em " + w + "px");
  }
  await page.setViewportSize({ width: 393, height: 852 });

  /* ---- data na folha de fatura: dia do aviso (ontem), editável ---- */
  await page.click('#sheet [data-act="bank-notif-launch"][data-v="3"]'); // Bradesco, casa com a fatura
  await settle(page);
  await page.click('#sheet [data-act="bank-notif-class-invoice"]');
  await settle(page);
  const invDate = await page.inputValue("#pg-date");
  const yesterday = await page.evaluate(() =>
    new Intl.DateTimeFormat("en-CA", { timeZone: "America/Manaus" }).format(new Date(Date.now() - 86400000))
  );
  ok(invDate === yesterday, "data do pagamento pré-preenchida com o dia do aviso: " + invDate);
  ok((await page.textContent("#sheet")).includes("Data do pagamento"), "campo de data visível na fatura");
  await page.evaluate(() => closeSheet());
  await settle(page);

  /* ---- data no recebimento de cliente: dia do aviso (2 dias atrás) ---- */
  await page.evaluate(() => openBankNotifInbox());
  await settle(page);
  await page.click('#sheet [data-act="bank-notif-launch"][data-v="4"]'); // Pix da cliente
  await settle(page);
  await settle(page);
  const rcDate = await page.inputValue("#rc-date");
  const twoDays = await page.evaluate(() =>
    new Intl.DateTimeFormat("en-CA", { timeZone: "America/Manaus" }).format(new Date(Date.now() - 2 * 86400000))
  );
  ok(rcDate === twoDays, "data do recebimento pré-preenchida com o dia do aviso: " + rcDate);
  await page.evaluate(() => closeSheet());
  await settle(page);

  /* ---- janela única: direção + classificação + categorias da direção ---- */
  await page.evaluate(() => openBankNotifInbox());
  await settle(page);
  await page.click('#sheet [data-act="bank-notif-launch"][data-v="1"]'); // Uber, despesa
  await settle(page);
  text = await page.textContent("#sheet");
  ok(
    (await page.locator("#sheet .bn-dir-swap").count()) === 1 &&
      text.includes("Não é pagamento? Registrar como recebimento"),
    "direção reconhecida sem alternador, troca discreta na janela"
  );
  ok(text.includes("Empréstimo concedido"), "classificação empréstimo concedido como saída");
  ok((await page.inputValue("#f-amt")) === "18.75", "valor pré-preenchido na janela");
  const outCats = await page.evaluate(() =>
    [...document.querySelectorAll("#f-catgrid .cat .cn")].map(e => e.textContent.trim())
  );
  ok(new Set(outCats).size === outCats.length, "categorias de despesa sem repetição");
  ok(outCats.includes("Outros") && !outCats.includes("Ganhos"), "despesa só com categoria de despesa");
  await page.click('#sheet [data-act="bank-notif-dir"][data-v="in"]');
  await settle(page);
  ok((await page.evaluate(() => F && F.type)) === "income", "trocar direção na janela vira receita");
  ok((await page.inputValue("#f-amt")) === "18.75", "valor preservado ao trocar direção");
  const inCats = await page.evaluate(() =>
    [...document.querySelectorAll("#f-catgrid .cat .cn")].map(e => e.textContent.trim())
  );
  ok(inCats.includes("Ganhos") && !inCats.includes("Mercado"), "receita só com categoria de receita");
  await page.click('#sheet [data-act="bank-notif-dir"][data-v="out"]');
  await settle(page);
  await page.click("#sheet .bn-class-more > summary");
  await page.click('#sheet [data-act="bank-notif-class-loan"]');
  await settle(page);
  text = await page.textContent("#sheet");
  ok(text.includes("Empréstimo") || text.includes("empréstimo"), "classificação abre folha de empréstimo concedido");
  ok((await page.inputValue("#f-amt")) === "18.75", "empréstimo com valor do aviso");
  ok((await page.evaluate(() => S.txns.length)) === 1, "nada lançado/baixado de verdade");
  ok(errors.length === 0, "sem erros de página: " + JSON.stringify(errors));
  await browser.close();
  console.log(fails ? fails + " FAILED" : "ALL PASSED");
  process.exit(fails ? 1 : 0);
})().catch(error => {
  console.error(error);
  process.exit(1);
});
