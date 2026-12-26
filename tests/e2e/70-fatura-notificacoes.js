// Item 8 da fila: seletor de fatura "Fechada" × "Atual (aberta)" na ficha do
// cartão CapitalFlow (total de cada uma, categorias e lançamentos trocam ao
// tocar, Pagar fatura continua) + notificações bancárias (incl. 99Pay e
// InfinitePay) gerando SUGESTÃO de lançamento para revisar — nada gravado
// sozinho, aviso tratado não volta como novo.
const { chromium, appUrl, launchOptions, outDir } = require("./harness");
outDir("70-fatura-notificacoes");
let fails = 0;
const ok = (c, m) => {
  console.log((c ? "PASS " : "FAIL ") + m);
  if (!c) fails++;
};
const settle = page => page.waitForTimeout(250);

const ACC = "11111111-1111-4111-8111-111111111111";
const CARD = "22222222-2222-4222-8222-222222222222";
const manausToday = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Manaus" }).format(new Date());
const day = Number(manausToday.slice(8));
/* fechamento/vencimento relativos a hoje: o ciclo que vence neste mês já
   fechou; o do mês que vem ainda está acumulando */
const closingDay = day <= 20 ? day : 20;
const dueDay = day <= 20 ? day + 7 : 27;
const monthShift = n => {
  const [y, m] = manausToday.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1 + n, 1)).toISOString().slice(0, 10);
};
const closedMonth = monthShift(0);
const currentMonth = monthShift(1);
const futureMonth = monthShift(2);

const state = {
  account: {
    id: ACC,
    nickname: "Conta Corrente",
    bank_name: "Nubank",
    account_type: "CHECKING",
    balance: 2000,
    archived_at: null,
    created_at: "2026-01-01T00:00:00Z",
  },
  card: {
    id: CARD,
    nickname: "Cartão Teste",
    issuer: "Bradesco",
    credit_limit: 5000,
    current_bill: 50,
    closing_day: closingDay,
    due_day: dueDay,
    account_id: ACC,
    status: "ACTIVE",
    created_at: "2026-01-01T00:00:00Z",
  },
  expenses: [
    {
      id: "exp-fechada",
      card_id: CARD,
      description: "Mercado da Fechada",
      amount: 300,
      category: "Mercado",
      expense_date: manausToday,
      status: "PENDING",
      entry_type: "PURCHASE",
      created_at: "2026-01-02T00:00:00Z",
    },
    {
      id: "exp-atual",
      card_id: CARD,
      description: "Streaming da Atual",
      amount: 50,
      category: "Lazer",
      expense_date: manausToday,
      status: "PENDING",
      entry_type: "PURCHASE",
      created_at: "2026-01-03T00:00:00Z",
    },
    {
      id: "exp-futura",
      card_id: CARD,
      description: "Parcela Futura",
      amount: 999,
      category: "Compras",
      expense_date: manausToday,
      status: "PENDING",
      entry_type: "PURCHASE",
      created_at: "2026-01-04T00:00:00Z",
    },
  ],
  installments: [
    { id: "i1", expense_id: "exp-fechada", amount: 300, paid_amount: 0, due_month: closedMonth, status: "PENDING" },
    { id: "i2", expense_id: "exp-atual", amount: 50, paid_amount: 0, due_month: currentMonth, status: "PENDING" },
    { id: "i3", expense_id: "exp-futura", amount: 999, paid_amount: 0, due_month: futureMonth, status: "PENDING" },
  ],
};

async function mockSupabase(page) {
  await page.route("https://hzchchbxkhryextaymkn.supabase.co/**", async route => {
    const url = new URL(route.request().url());
    const json = (body, status = 200) =>
      route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });
    if (url.pathname.startsWith("/rest/v1/rpc/")) return json(null);
    const table = url.pathname.replace("/rest/v1/", "");
    if ((url.searchParams.get("id") || "").startsWith("gt.")) return json([]);
    const shiftDay = (key, days) => {
      const d = new Date(key + "T12:00:00Z");
      d.setUTCDate(d.getUTCDate() + days);
      return d.toISOString().slice(0, 10);
    };
    const tables = {
      personal_wallet_accounts: [state.account],
      personal_wallet_cards: [state.card],
      personal_wallet_expenses: state.expenses,
      personal_wallet_expense_installments: state.installments,
      /* datas reais do ciclo: a fatura deste mês fechou ontem; a do mês que
         vem só fecha daqui a 10 dias (ainda acumulando) */
      personal_wallet_card_invoice_facts: [
        {
          id: "fact-1",
          card_id: CARD,
          due_month: closedMonth,
          due_date: closedMonth.slice(0, 8) + String(dueDay).padStart(2, "0"),
          closing_date: shiftDay(manausToday, -1),
        },
        {
          id: "fact-2",
          card_id: CARD,
          due_month: currentMonth,
          due_date: currentMonth.slice(0, 8) + String(dueDay).padStart(2, "0"),
          closing_date: shiftDay(manausToday, 10),
        },
      ],
      personal_wallet_card_cycle_settings: [],
    };
    return json(tables[table] || []);
  });
}

(async () => {
  const browser = await chromium.launch(launchOptions);
  const ctx = await browser.newContext({ viewport: { width: 393, height: 852 }, locale: "pt-BR", uiLang: "pt-BR" });
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", e => errors.push(e.message));
  await mockSupabase(page);
  await page.goto(appUrl);
  await page.evaluate(() => {
    localStorage.setItem(
      "simplecapital:v1",
      JSON.stringify({
        v: 8,
        settings: {
          cur: "BRL",
          remind: { daily: false, time: "21:00", dues: false, dueTime: "09:00", check: true, checkTime: "00:00" },
        },
        accounts: [
          { id: "acc99", name: "99Pay", type: "wallet", currency: "BRL", opening: 100 },
          { id: "accip", name: "InfinitePay", type: "bank", currency: "BRL", opening: 200 },
          { id: "accbr", name: "Bradesco", type: "bank", currency: "BRL", opening: 300 },
          { id: "cardlocal", name: "Cartão Local", type: "card", currency: "BRL", opening: 0 },
        ],
        txns: [],
        loans: [],
        plans: [],
        assets: [],
      })
    );
    localStorage.setItem(
      "sc_supabase_session",
      JSON.stringify({
        access_token: "test-token",
        refresh_token: "test-refresh",
        expires_at: 4102444800,
        user: { id: "user-1", email: "teste@exemplo.com" },
        lastSync: null,
      })
    );
  });
  await page.reload();
  await settle(page);
  await page.evaluate(() => sbPullWallet({ silent: true }));
  await settle(page);

  /* ---- seletor Fechada × Atual na ficha do cartão CF ---- */
  await page.evaluate(id => accOpen(id), "cf-card-" + CARD);
  await settle(page);
  const tabs = page.locator('#sheet [data-act="cf-stmt-tab"]');
  ok((await tabs.count()) === 2, "seletor com duas faturas lado a lado");
  const closedTab = await page.textContent('#sheet [data-act="cf-stmt-tab"][data-v="closed"]');
  const currentTab = await page.textContent('#sheet [data-act="cf-stmt-tab"][data-v="current"]');
  ok(closedTab.includes("Fechada") && closedTab.includes("300"), "aba Fechada com total: " + closedTab.trim());
  ok(
    currentTab.includes("Atual (aberta)") && currentTab.includes("50"),
    "aba Atual (aberta) com total: " + currentTab.trim()
  );
  let body = await page.textContent("#cf-stmt-body");
  ok(body.includes("Mercado da Fechada"), "fechada (padrão) lista o lançamento dela");
  ok(!body.includes("Streaming da Atual"), "fechada não mistura o lançamento da atual");
  ok(!body.includes("Parcela Futura"), "parcela futura fora das duas visões");
  ok(
    (await page.getAttribute('#sheet [data-act="cf-stmt-tab"][data-v="closed"]', "aria-pressed")) === "true",
    "aba Fechada marcada por padrão"
  );
  await page.click('#sheet [data-act="cf-stmt-tab"][data-v="current"]');
  await settle(page);
  body = await page.textContent("#cf-stmt-body");
  ok(body.includes("Streaming da Atual"), "atual lista o lançamento dela ao tocar");
  ok(!body.includes("Mercado da Fechada"), "atual não mistura o lançamento da fechada");
  ok(body.includes("Categorias"), "categorias do ciclo exibidas");
  ok(
    (await page.getAttribute('#sheet [data-act="cf-stmt-tab"][data-v="current"]', "aria-pressed")) === "true",
    "aba Atual marcada após o toque"
  );
  ok((await page.locator('#sheet [data-act="cf-pay-invoice-open"]').count()) === 1, "Pagar fatura continua na ficha");

  /* cartão local sem fatura: sem seletor vazio, sem quebrar */
  await page.evaluate(() => accOpen("cardlocal"));
  await settle(page);
  ok((await page.locator('#sheet [data-act="cf-stmt-tab"]').count()) === 0, "cartão local sem seletor vazio");
  await page.evaluate(() => closeSheet());
  await settle(page);

  /* ---- sugestões de notificação: 99Pay, InfinitePay e Bradesco ---- */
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
              bank: "99pay",
              kind: "Pix enviado",
              cents: 4250,
              merchant: "Padaria Central",
              cardLast4: "",
              at: now - 60000,
            },
            {
              bank: "infinitepay",
              kind: "Venda recebida",
              cents: 35000,
              merchant: "",
              cardLast4: "",
              at: now - 120000,
            },
            {
              bank: "bradesco",
              kind: "Compra",
              cents: 20000,
              merchant: "AMAZON BR",
              cardLast4: "5555",
              at: now - 180000,
            },
          ],
        });
      },
    };
  });
  const txnsBefore = await page.evaluate(() => S.txns.length);
  await page.evaluate(() => {
    S.settings.checkReview = null;
    S.settings.lastCheck = null;
    openBalanceCheck();
  });
  await settle(page);
  await page.click('#sheet [data-act="bank-notif-review"]');
  await settle(page);
  const banksAsked = await page.evaluate(() => window.__banksAsked);
  ok(
    ["99pay", "infinitepay", "bradesco", "samsungpay", "uber", "99"].every(b => banksAsked.includes(b)),
    "consulta pede todas as fontes do radar: " + JSON.stringify(banksAsked)
  );
  ok((await page.locator('#sheet [data-act="bank-notif-launch"]').count()) === 3, "cada aviso tem Lançar");
  ok((await page.evaluate(() => S.txns.length)) === txnsBefore, "consultar não grava nada sozinho");

  /* Lançar o Pix do 99Pay: despesa pré-preenchida, revisar e salvar */
  await page.click('#sheet [data-act="bank-notif-launch"][data-v="0"]');
  await settle(page);
  ok((await page.inputValue("#f-amt")) === "42.50", "sugestão abre com o valor do aviso");
  ok((await page.inputValue("#f-payee")) === "Padaria Central", "sugestão abre com o estabelecimento");
  ok(
    (await page.getAttribute('#sheet [data-act="f-acc"][data-v="acc99"]', "aria-pressed")) === "true",
    "conta 99Pay pré-selecionada"
  );
  ok((await page.evaluate(() => S.txns.length)) === txnsBefore, "abrir a sugestão ainda não grava");
  /* categoria provável (item 37): Padaria já abre em Restaurante */
  ok((await page.evaluate(() => F.cat)) === "food", "categoria provável pré-selecionada (Padaria)");
  await page.click('#sheet [data-act="tx-save"]');
  await settle(page);
  const saved = await page.evaluate(() => S.txns.filter(t => t.account === "acc99"));
  ok(
    saved.length === 1 && saved[0].type === "expense" && saved[0].amount === 42.5 && saved[0].cat === "food",
    "salvar grava a despesa revisada: " + JSON.stringify(saved)
  );
  /* volta à conferência com o aviso marcado como tratado */
  await settle(page);
  const reviewText = await page.textContent("#sheet .bank-review");
  ok(reviewText.includes("Confirmada"), "aviso lançado volta marcado como tratado");
  ok(reviewText.includes("Já existe lançamento igual"), "lançado volta com veredito de lançamento igual");
  /* pendentes primeiro: InfinitePay(0), Bradesco(1), tratado 99Pay(2) */
  ok(
    (await page.getAttribute('#sheet [data-act="bank-notif-launch"][data-v="2"]', "aria-label")).includes(
      "Lançar mesmo assim"
    ),
    "tratado não volta como sugestão nova (só Lançar mesmo assim)"
  );

  /* Ignorar o aviso do Bradesco marca tratado sem gravar */
  const txnsMid = await page.evaluate(() => S.txns.length);
  await page.click('#sheet [data-act="bank-notif-ignore"][data-v="1"]');
  await settle(page);
  ok((await page.evaluate(() => S.txns.length)) === txnsMid, "ignorar não grava nada");
  ok(
    (await page.locator('#sheet [data-act="bank-notif-ignore"]').count()) === 1,
    "ignorado/confirmado perdem o Ignorar (sem descartar por cima); resta só InfinitePay"
  );

  /* Venda InfinitePay: receita pré-preenchida na conta certa */
  await page.click('#sheet [data-act="bank-notif-launch"][data-v="0"]');
  await settle(page);
  ok((await page.inputValue("#f-amt")) === "350.00", "venda abre com o valor");
  ok(
    (await page.getAttribute('#sheet [data-act="f-acc"][data-v="accip"]', "aria-pressed")) === "true",
    "conta InfinitePay pré-selecionada"
  );
  const sheetTitle = await page.textContent("#sheet");
  ok(sheetTitle.includes("Receita"), "venda abre como receita");

  ok(errors.length === 0, "sem erros de página: " + JSON.stringify(errors));
  await browser.close();
  console.log(fails ? fails + " FAILED" : "ALL PASSED");
  process.exit(fails ? 1 : 0);
})().catch(error => {
  console.error(error);
  process.exit(1);
});
