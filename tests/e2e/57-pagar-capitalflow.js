// Pagar fatura de cartão e dívida (payable) do CapitalFlow: escrita só pelas RPCs
// personal_wallet_pay_invoice_partial / personal_wallet_pay_payable (assinaturas
// confirmadas no repo do CapitalFlow), com Supabase mockado na rede e estado
// mutável (o pull pós-pagamento reflete o pagamento). Cobre: sync guardando o
// ciclo pagável (mês+valor), pagar fatura parcial e total, erro da RPC visível
// sem sucesso fingido e retry com a mesma chave, duplo toque sem pagar duas
// vezes, anti-fechar no formulário, payable pela linha de A pagar e pela ficha
// (sem formulário local duplicando), data retroativa e futura recusada.
const { chromium, appUrl, launchOptions, outDir } = require("./harness");
outDir("57-pagar-capitalflow");
let fails = 0;
const ok = (c, m) => {
  console.log((c ? "PASS " : "FAIL ") + m);
  if (!c) fails++;
};
const settle = page => page.waitForTimeout(250);

const ACC = "11111111-1111-4111-8111-111111111111";
const CARD = "22222222-2222-4222-8222-222222222222";
const PAY = "33333333-3333-4333-8333-333333333333";
const manausToday = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Manaus" }).format(new Date());
const dueMonth = manausToday.slice(0, 7) + "-01";
const nextMonth = (() => {
  const [y, m] = dueMonth.split("-").map(Number);
  return new Date(Date.UTC(y, m, 1)).toISOString().slice(0, 10);
})();
const pastDate = (() => {
  const d = new Date(manausToday + "T00:00:00Z");
  d.setUTCDate(d.getUTCDate() - 3);
  return d.toISOString().slice(0, 10);
})();

const state = {
  rpc: [],
  seenRequests: new Set(),
  failInvoice: false,
  rpcGate: null,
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
    nickname: "Cartão Nubank",
    issuer: "Nubank",
    credit_limit: 5000,
    current_bill: 300,
    closing_day: 20,
    due_day: 28,
    account_id: ACC,
    status: "ACTIVE",
    created_at: "2026-01-01T00:00:00Z",
  },
  expenses: [
    {
      id: "exp-1",
      card_id: CARD,
      description: "Compra",
      amount: 500,
      category: "Outros",
      expense_date: manausToday,
      status: "PENDING",
      entry_type: "PURCHASE",
      created_at: "2026-01-02T00:00:00Z",
    },
  ],
  installments: [
    { id: "inst-1", expense_id: "exp-1", amount: 300, paid_amount: 0, due_month: dueMonth, status: "PENDING" },
    { id: "inst-2", expense_id: "exp-1", amount: 200, paid_amount: 0, due_month: nextMonth, status: "PENDING" },
  ],
  payable: {
    id: PAY,
    creditor_name: "Loja X",
    description: "Geladeira",
    total_amount: 500,
    outstanding_balance: 500,
    status: "PENDING",
    due_date: manausToday,
    origin_account_id: ACC,
    created_at: "2026-01-03T00:00:00Z",
  },
};

async function mockSupabase(page) {
  await page.route("https://hzchchbxkhryextaymkn.supabase.co/**", async route => {
    const url = new URL(route.request().url());
    const json = (body, status = 200) =>
      route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });
    if (url.pathname.startsWith("/rest/v1/rpc/")) {
      const name = url.pathname.split("/").pop();
      const body = JSON.parse(route.request().postData() || "{}");
      state.rpc.push({ name, body });
      if (state.rpcGate) {
        const gate = state.rpcGate;
        state.rpcGate = null;
        await gate;
      }
      if (name === "personal_wallet_pay_invoice_partial") {
        if (state.failInvoice) return json({ message: "Saldo insuficiente na conta de origem." }, 400);
        if (state.seenRequests.has(body.p_request_id)) return json(body.p_amount);
        state.seenRequests.add(body.p_request_id);
        const inst = state.installments.find(i => i.due_month === body.p_due_month && i.status === "PENDING");
        if (!inst) return json({ message: "Nao existe fatura pendente para este periodo." }, 400);
        inst.paid_amount += body.p_amount;
        if (inst.paid_amount >= inst.amount) inst.status = "PAID";
        state.account.balance -= body.p_amount;
        return json(body.p_amount);
      }
      if (name === "personal_wallet_pay_payable") {
        if (state.seenRequests.has(body.p_request_id))
          return json({ outstanding_balance: state.payable.outstanding_balance, idempotent: true });
        state.seenRequests.add(body.p_request_id);
        state.payable.outstanding_balance -= body.p_amount;
        if (state.payable.outstanding_balance <= 0) state.payable.status = "PAID";
        state.account.balance -= body.p_amount;
        return json({ outstanding_balance: state.payable.outstanding_balance, idempotent: false });
      }
      return json(null);
    }
    const table = url.pathname.replace("/rest/v1/", "");
    if ((url.searchParams.get("id") || "").startsWith("gt.")) return json([]); // keyset: 2ª página vazia
    const tables = {
      personal_wallet_accounts: [state.account],
      personal_wallet_cards: [state.card],
      personal_wallet_expenses: state.expenses,
      personal_wallet_expense_installments: state.installments.filter(i => i.status === "PENDING"),
      personal_wallet_payables: [state.payable],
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
      JSON.stringify({ v: 6, settings: { cur: "BRL" }, accounts: [], txns: [], loans: [], assets: [] })
    );
    localStorage.setItem(
      "sc_supabase_session",
      JSON.stringify({
        access_token: "tok",
        refresh_token: "ref",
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

  // ---- sync guarda o ciclo pagável (mês atual, R$ 300; futuras fora)
  const meta = await page.evaluate(id => sbLoadCardMeta()[id], "cf-card-" + CARD);
  ok(
    meta && meta.invoice && meta.invoice.amount === 300 && meta.invoice.dueMonth === dueMonth,
    "sync: ciclo pagável guardado " + JSON.stringify(meta && meta.invoice)
  );
  ok(meta && meta.current === 300 && meta.future === 200, "sync: atual/futuras intactos");

  const goLiabs = async () => {
    await page.click('[data-act="tab"][data-v="liabs"]');
    await settle(page);
  };
  await goLiabs();
  ok(
    (await page.locator('[data-act="cf-pay-payable-open"]').count()) === 1,
    "A pagar: botão Pagar na linha do payable CF"
  );

  // ---- ficha do cartão: bloco Pagar fatura -> parcial com erro da RPC, retry mesma chave
  await page.click('[data-act="acc-open"][data-v="cf-card-' + CARD + '"]');
  await settle(page);
  ok((await page.locator('#sheet [data-act="cf-pay-invoice-open"]').count()) === 1, "ficha do cartão tem Pagar fatura");
  await page.click('#sheet [data-act="cf-pay-invoice-open"]');
  await settle(page);
  ok((await page.inputValue("#pg-amt")) === "300", "valor sugerido = fatura atual");
  await page.fill("#pg-amt", "100");
  // anti-fechar: alterou o valor, fechar pergunta; Continuar editando preserva
  await page.click('#sheet [data-act="close"]');
  await settle(page);
  ok((await page.textContent("#pop")).includes("Descartar alterações?"), "anti-fechar pergunta com valor alterado");
  await page.click('#pop [data-act="pd-close"]');
  await settle(page);
  ok((await page.inputValue("#pg-amt")) === "100", "continuar editando preserva o valor");

  state.failInvoice = true;
  await page.click('[data-act="cf-pay-submit"]');
  await settle(page);
  const confirmText = await page.textContent("#pop");
  ok(
    confirmText.includes("Confirmar pagamento?") &&
      confirmText.includes("Cartão Nubank") &&
      confirmText.includes("Conta Corrente"),
    "confirmação mostra valor/conta/cartão: " + confirmText.replace(/\s+/g, " ").slice(0, 160)
  );
  await page.click('#pop [data-act="ask-ok"]');
  await settle(page);
  ok(
    (await page.textContent("#pg-error")).includes("Saldo insuficiente"),
    "erro da RPC aparece no formulário, sem fechar"
  );
  ok(state.installments[0].paid_amount === 0, "erro não pagou nada");
  const failedReq = state.rpc.filter(r => r.name === "personal_wallet_pay_invoice_partial").pop();
  ok(
    failedReq.body.p_card_id === CARD &&
      failedReq.body.p_due_month === dueMonth &&
      failedReq.body.p_account_id === ACC &&
      failedReq.body.p_amount === 100 &&
      !!failedReq.body.p_request_id,
    "payload da RPC de fatura exato: " + JSON.stringify(failedReq.body)
  );

  // retry igual (mesma chave) agora passa: parcial de 100
  state.failInvoice = false;
  await page.click('[data-act="cf-pay-submit"]');
  await settle(page);
  await page.click('#pop [data-act="ask-ok"]');
  await settle(page);
  await settle(page);
  const invoiceCalls = state.rpc.filter(r => r.name === "personal_wallet_pay_invoice_partial");
  ok(
    invoiceCalls.length === 2 && invoiceCalls[0].body.p_request_id === invoiceCalls[1].body.p_request_id,
    "retry com os mesmos dados reusa o p_request_id"
  );
  ok(state.installments[0].paid_amount === 100, "parcial aplicado no servidor mock");
  const meta2 = await page.evaluate(id => sbLoadCardMeta()[id], "cf-card-" + CARD);
  ok(meta2.invoice && meta2.invoice.amount === 200, "pull pós-pagamento: fatura restante 200");

  // ---- pagar o restante (total do ciclo) com duplo toque durante o envio
  await goLiabs();
  await page.click('[data-act="acc-open"][data-v="cf-card-' + CARD + '"]');
  await settle(page);
  await page.click('#sheet [data-act="cf-pay-invoice-open"]');
  await settle(page);
  ok((await page.inputValue("#pg-amt")) === "200", "sugerido agora é o restante do ciclo");
  let release;
  state.rpcGate = new Promise(r => (release = r));
  await page.click('[data-act="cf-pay-submit"]');
  await settle(page);
  await page.click('#pop [data-act="ask-ok"]');
  await settle(page);
  ok(await page.evaluate(() => document.querySelector("#pg-go").disabled), "botão desabilitado durante o envio");
  await page.evaluate(() => {
    sbSubmitPay();
    document.querySelector("#pg-go").click();
  });
  release();
  await settle(page);
  await settle(page);
  const invoiceCalls2 = state.rpc.filter(r => r.name === "personal_wallet_pay_invoice_partial");
  ok(invoiceCalls2.length === 3, "duplo toque não chamou a RPC de novo (" + invoiceCalls2.length + " chamadas)");
  ok(state.installments[0].status === "PAID", "fatura do mês quitada");
  const meta3 = await page.evaluate(id => sbLoadCardMeta()[id], "cf-card-" + CARD);
  ok(
    meta3.invoice && meta3.invoice.dueMonth === nextMonth && meta3.invoice.amount === 200,
    "próximo ciclo vira a fatura pagável: " + JSON.stringify(meta3.invoice)
  );

  // ---- payable: ficha sem formulário local; pagar parcial retroativo pela linha
  await goLiabs();
  await page.click('[data-act="loan-open"][data-v="cf-pay-' + PAY + '"]');
  await settle(page);
  ok((await page.locator('[data-act="loan-pay"]').count()) === 0, "ficha do payable sem pagamento local");
  ok(
    (await page.locator('#sheet [data-act="cf-pay-payable-open"]').count()) === 1,
    "ficha do payable com Pagar oficial"
  );
  await page.click('#sheet [data-act="cf-pay-payable-open"]');
  await settle(page);
  ok((await page.inputValue("#pg-amt")) === "500", "sugerido = saldo do payable");
  await page.fill("#pg-amt", "200");
  await page.fill("#pg-date", pastDate);
  await page.click('[data-act="cf-pay-submit"]');
  await settle(page);
  await page.click('#pop [data-act="ask-ok"]');
  await settle(page);
  await settle(page);
  const payCall = state.rpc.filter(r => r.name === "personal_wallet_pay_payable").pop();
  ok(
    payCall.body.p_payable_id === PAY &&
      payCall.body.p_amount === 200 &&
      payCall.body.p_account_id === ACC &&
      payCall.body.p_proof_path === null &&
      payCall.body.p_payment_date === pastDate &&
      !!payCall.body.p_request_id,
    "payload da RPC de payable exato (retroativo): " + JSON.stringify(payCall.body)
  );
  ok(state.payable.outstanding_balance === 300, "payable parcial aplicado");

  // data futura é recusada antes de chamar a RPC
  await goLiabs();
  await page.click('[data-act="cf-pay-payable-open"]');
  await settle(page);
  const future = await page.evaluate(() => addDays(todayManaus(), 1));
  await page.fill("#pg-date", future);
  const before = state.rpc.length;
  await page.click('[data-act="cf-pay-submit"]');
  await settle(page);
  ok(
    (await page.textContent("#pg-error")).includes("Data futura") && state.rpc.length === before,
    "data futura recusada sem chamar a RPC"
  );
  // quitar hoje: p_payment_date omitido, igual ao CapitalFlow
  await page.fill("#pg-date", manausToday);
  await page.click('[data-act="cf-pay-submit"]');
  await settle(page);
  await page.click('#pop [data-act="ask-ok"]');
  await settle(page);
  await settle(page);
  const payCall2 = state.rpc.filter(r => r.name === "personal_wallet_pay_payable").pop();
  ok(
    payCall2.body.p_amount === 300 && !("p_payment_date" in payCall2.body),
    "quitação hoje omite p_payment_date: " + JSON.stringify(payCall2.body)
  );
  ok(state.payable.status === "PAID", "payable quitado");
  await goLiabs();
  ok(
    (await page.locator('[data-act="cf-pay-payable-open"]').count()) === 0,
    "payable quitado some de A pagar (pull pós-pagamento)"
  );
  // ---- valor acima do teto não chama a RPC; sem fatura conhecida, botão desabilitado com motivo
  await page.click('[data-act="acc-open"][data-v="cf-card-' + CARD + '"]');
  await settle(page);
  await page.click('#sheet [data-act="cf-pay-invoice-open"]');
  await settle(page);
  await page.fill("#pg-amt", "9999");
  const rpcBefore = state.rpc.length;
  await page.click('[data-act="cf-pay-submit"]');
  await settle(page);
  ok(
    (await page.textContent("#pg-error")).includes("acima do saldo") && state.rpc.length === rpcBefore,
    "valor acima da fatura recusado sem chamar a RPC"
  );
  await page.click('#sheet [data-act="close"]');
  await settle(page);
  await page.click('#pop [data-act="ask-ok"]'); // Descartar
  await settle(page);
  const disabled = await page.evaluate(id => {
    const meta = sbLoadCardMeta();
    meta[id].invoice = null;
    sbSaveCardMeta(meta);
    accOpen(id);
    const btn = document.querySelector('#sheet [data-act="cf-pay-invoice-open"]');
    return { disabled: !!btn.disabled, text: document.querySelector("#sheet").textContent };
  }, "cf-card-" + CARD);
  ok(
    disabled.disabled && disabled.text.includes("Sem fatura em aberto conhecida"),
    "sem fatura conhecida: botão desabilitado com motivo"
  );
  // ciclos com override/crédito/abertura (porte do getEffectiveInvoiceCycles do CF)
  const cycles = await page.evaluate(() => {
    const ex = (id, extra) => Object.assign({ id, card_id: "c1", status: "PENDING", entry_type: "PURCHASE" }, extra);
    const inst = (id, expense_id, amount, extra) =>
      Object.assign({ id, expense_id, amount, paid_amount: 0, due_month: "2026-06-01", status: "PENDING" }, extra);
    return sbCardInvoiceCycles(
      [
        ex("e1"),
        ex("e2", { is_invoice_credit: true }),
        ex("e3", { entry_type: "INVOICE_OVERRIDE", invoice_due_month: "2026-07-01" }),
        ex("e4", { entry_type: "INVOICE_OVERRIDE", is_opening_summary: true, invoice_due_month: "2026-08-01" }),
        ex("e5"),
        ex("e6"),
      ],
      [
        inst("i1", "e1", 300),
        inst("i2", "e2", 50),
        inst("i3", "e3", 700, { due_month: "2026-07-01" }),
        inst("i4", "e6", 999, { due_month: "2026-07-01" }), // compra absorvida pelo override fechado
        inst("i5", "e4", 400, { due_month: "2026-08-01" }),
        inst("i6", "e5", 100, { due_month: "2026-08-01", opening_invoice_id: "e4" }), // absorvida pela abertura
        inst("i7", "e5", 30, { due_month: "2026-08-01" }), // compra nova soma à abertura
      ]
    ).get("c1");
  });
  ok(
    JSON.stringify(cycles) ===
      JSON.stringify([
        { dueMonth: "2026-06-01", amount: 250 },
        { dueMonth: "2026-07-01", amount: 700 },
        { dueMonth: "2026-08-01", amount: 430 },
      ]),
    "ciclos: crédito abate, override fechado manda, abertura soma compra nova: " + JSON.stringify(cycles)
  );
  ok(!errors.length, "sem erros de página: " + errors.join("; "));

  await browser.close();
  console.log(fails ? fails + " FAIL" : "all ok");
  process.exit(fails ? 1 : 0);
})();
