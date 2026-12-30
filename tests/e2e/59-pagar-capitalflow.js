// Pagar fatura de cartão e dívida (payable) do CapitalFlow: escrita só pelas RPCs
// personal_wallet_pay_invoice_partial / personal_wallet_pay_payable (assinaturas
// confirmadas no repo do CapitalFlow), com Supabase mockado na rede e estado
// mutável (o pull pós-pagamento reflete o pagamento). Cobre: sync guardando o
// ciclo pagável (mês+valor), pagar fatura parcial e total, erro da RPC visível
// sem sucesso fingido e retry com a mesma chave, duplo toque sem pagar duas
// vezes, anti-fechar no formulário, payable pela linha de A pagar e pela ficha
// (sem formulário local duplicando), data retroativa e futura recusada.
// Revisão PR #10: override fechado quitado não vira fatura fantasma, escolha do
// ciclo igual ao CF (closing ausente, dia útil, cycle_settings.due_day),
// vencida anterior pagável primeiro (com seletor), tentativa persistida
// (fechar durante envio bloqueado; reabrir após erro reusa a chave), cartão
// BLOCKED, valor/data apagados e pull pós-pagamento falhando sem reoferecer.
const { chromium, appUrl, launchOptions, outDir } = require("./harness");
outDir("59-pagar-capitalflow");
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
const prevMonth = (() => {
  const [y, m] = dueMonth.split("-").map(Number);
  return new Date(Date.UTC(y, m - 2, 1)).toISOString().slice(0, 10);
})();
const pastDate = (() => {
  const d = new Date(manausToday + "T00:00:00Z");
  d.setUTCDate(d.getUTCDate() - 3);
  return d.toISOString().slice(0, 10);
})();

const state = {
  rpc: [],
  extraPayables: [],
  payablePayments: [],
  seenRequests: new Set(),
  failInvoice: false,
  failPull: false,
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
    if (state.failPull && table === "personal_wallet_accounts") return json({ message: "pull falhou" }, 500);
    if ((url.searchParams.get("id") || "").startsWith("gt.")) return json([]); // keyset: 2ª página vazia
    const tables = {
      personal_wallet_accounts: [state.account],
      personal_wallet_cards: [state.card],
      personal_wallet_expenses: state.expenses,
      personal_wallet_expense_installments: state.installments.filter(i => i.status === "PENDING"),
      personal_wallet_payables: [state.payable, ...state.extraPayables],
      personal_wallet_payable_payments: state.payablePayments,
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
    (await page.locator("#sheet #pg-go").count()) === 1,
    "ficha do payable com pagamento oficial e origens na mesma janela"
  );
  ok((await page.locator('#sheet [data-act="cf-pay-acc"]').count()) >= 2, "contas e cartões disponíveis");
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

  // ---- P2-3: fatura vencida anterior é oferecida primeiro e pagável (seletor de ciclo)
  await page.evaluate(() => closeSheet());
  await settle(page);
  state.installments.push({
    id: "inst-3",
    expense_id: "exp-1",
    amount: 150,
    paid_amount: 0,
    due_month: prevMonth,
    status: "PENDING",
  });
  await page.evaluate(() => sbPullWallet({ silent: true }));
  await settle(page);
  const metaOver = await page.evaluate(id => sbLoadCardMeta()[id], "cf-card-" + CARD);
  ok(
    metaOver.invoice &&
      metaOver.invoice.dueMonth === prevMonth &&
      metaOver.invoice.amount === 150 &&
      metaOver.invoice.overdue === 150 &&
      metaOver.invoice.cycles.length === 2,
    "vencida mais antiga oferecida primeiro: " + JSON.stringify(metaOver.invoice)
  );
  await goLiabs();
  await page.click('[data-act="acc-open"][data-v="cf-card-' + CARD + '"]');
  await settle(page);
  ok(
    (await page.textContent("#sheet")).includes("a mais antiga é oferecida primeiro"),
    "ficha avisa que a vencida antiga vem primeiro"
  );
  await page.click('#sheet [data-act="cf-pay-invoice-open"]');
  await settle(page);
  ok((await page.inputValue("#pg-amt")) === "150", "sugerido = fatura vencida anterior");
  ok((await page.locator('[data-act="cf-pay-cycle"]').count()) === 2, "seletor de ciclo com os dois meses");
  await page.click('[data-act="cf-pay-cycle"][data-v="' + nextMonth + '"]');
  await settle(page);
  ok((await page.inputValue("#pg-amt")) === "200", "trocar o ciclo troca valor/mês");
  await page.click('[data-act="cf-pay-cycle"][data-v="' + prevMonth + '"]');
  await settle(page);
  ok((await page.inputValue("#pg-amt")) === "150", "voltar ao ciclo vencido");
  await page.click('[data-act="cf-pay-submit"]');
  await settle(page);
  await page.click('#pop [data-act="ask-ok"]');
  await settle(page);
  await settle(page);
  const overCall = state.rpc.filter(r => r.name === "personal_wallet_pay_invoice_partial").pop();
  ok(
    overCall.body.p_due_month === prevMonth && overCall.body.p_amount === 150,
    "vencida anterior paga pelo mês dela: " + JSON.stringify(overCall.body)
  );
  const metaOver2 = await page.evaluate(id => sbLoadCardMeta()[id], "cf-card-" + CARD);
  ok(
    metaOver2.invoice && metaOver2.invoice.dueMonth === nextMonth && metaOver2.invoice.amount === 200,
    "depois da vencida, o próximo ciclo é oferecido"
  );

  // ---- P2-4: fechar durante o envio é bloqueado; erro + fechar/reabrir reusa a chave
  await goLiabs();
  await page.click('[data-act="acc-open"][data-v="cf-card-' + CARD + '"]');
  await settle(page);
  await page.click('#sheet [data-act="cf-pay-invoice-open"]');
  await settle(page);
  await page.fill("#pg-amt", "50");
  state.failInvoice = true;
  let release2;
  state.rpcGate = new Promise(r => (release2 = r));
  await page.click('[data-act="cf-pay-submit"]');
  await settle(page);
  await page.click('#pop [data-act="ask-ok"]');
  await settle(page);
  await page.click('#sheet [data-act="close"]');
  await settle(page);
  ok((await page.locator("#pg-amt").count()) === 1, "fechar durante o envio não fecha o sheet");
  const attemptDuring = await page.evaluate(() => JSON.parse(localStorage.getItem("sc_cf_pay_attempts") || "{}"));
  ok(
    Object.values(attemptDuring).some(a => a.state === "sending" && a.amount === 50),
    "tentativa persistida antes/durante o envio: " + JSON.stringify(attemptDuring)
  );
  release2();
  await settle(page);
  ok((await page.textContent("#pg-error")).includes("Saldo insuficiente"), "erro ambíguo aparece no formulário");
  const gatedCall = state.rpc.filter(r => r.name === "personal_wallet_pay_invoice_partial").pop();
  await page.click('#sheet [data-act="close"]');
  await settle(page);
  await page.click('#pop [data-act="ask-ok"]'); // Descartar
  await settle(page);
  await goLiabs();
  await page.click('[data-act="acc-open"][data-v="cf-card-' + CARD + '"]');
  await settle(page);
  await page.click('#sheet [data-act="cf-pay-invoice-open"]');
  await settle(page);
  ok((await page.inputValue("#pg-amt")) === "50", "reabrir após erro volta com o valor da tentativa");
  ok((await page.locator("#pg-attempt").count()) === 1, "reabrir avisa da tentativa sem confirmação");
  state.failInvoice = false;
  await page.click('[data-act="cf-pay-submit"]');
  await settle(page);
  await page.click('#pop [data-act="ask-ok"]');
  await settle(page);
  await settle(page);
  const retryCall = state.rpc.filter(r => r.name === "personal_wallet_pay_invoice_partial").pop();
  ok(
    retryCall.body.p_request_id === gatedCall.body.p_request_id && retryCall.body.p_amount === 50,
    "reabrir após erro reusa o mesmo p_request_id"
  );
  ok(state.installments[1].paid_amount === 50, "parcial aplicado uma vez só");

  // ---- P3: pull pós-pagamento falhando não reoferece a mesma fatura
  await goLiabs();
  await page.click('[data-act="acc-open"][data-v="cf-card-' + CARD + '"]');
  await settle(page);
  await page.click('#sheet [data-act="cf-pay-invoice-open"]');
  await settle(page);
  await page.fill("#pg-amt", "10");
  state.failPull = true;
  await page.click('[data-act="cf-pay-submit"]');
  await settle(page);
  await page.click('#pop [data-act="ask-ok"]');
  await settle(page);
  await settle(page);
  await goLiabs();
  await page.click('[data-act="acc-open"][data-v="cf-card-' + CARD + '"]');
  await settle(page);
  const blockedBySync = await page.evaluate(() => {
    const btn = document.querySelector('#sheet [data-act="cf-pay-invoice-open"]');
    return { disabled: !!btn.disabled, text: document.querySelector("#sheet").textContent };
  });
  ok(
    blockedBySync.disabled && blockedBySync.text.includes("sincronização falhou"),
    "pull falhando: mesma fatura não é reoferecida, com aviso persistente"
  );
  state.failPull = false;
  await page.evaluate(() => sbPullWallet({ silent: true }));
  await settle(page);
  await page.evaluate(id => accOpen(id), "cf-card-" + CARD);
  await settle(page);
  ok(
    !(await page.evaluate(() => document.querySelector('#sheet [data-act="cf-pay-invoice-open"]').disabled)),
    "pull OK libera pagar de novo"
  );
  await page.click('#sheet [data-act="close"]');
  await settle(page);

  // ---- P3: cartão BLOCKED desabilita com motivo
  state.card.status = "BLOCKED";
  await page.evaluate(() => sbPullWallet({ silent: true }));
  await settle(page);
  await page.evaluate(id => accOpen(id), "cf-card-" + CARD);
  await settle(page);
  const blockedCard = await page.evaluate(() => {
    const btn = document.querySelector('#sheet [data-act="cf-pay-invoice-open"]');
    return { disabled: !!btn.disabled, text: document.querySelector("#sheet").textContent };
  });
  ok(
    blockedCard.disabled && blockedCard.text.includes("Cartão bloqueado: desbloqueie para pagar a fatura"),
    "cartão BLOCKED: desabilitado com motivo"
  );
  state.card.status = "ACTIVE";
  await page.evaluate(() => sbPullWallet({ silent: true }));
  await settle(page);
  await page.click('#sheet [data-act="close"]');
  await settle(page);

  // ---- P3: valor/data apagados invalidam (não caem para o anterior)
  state.payable.outstanding_balance = 80;
  state.payable.status = "PENDING";
  await page.evaluate(() => sbPullWallet({ silent: true }));
  await settle(page);
  await goLiabs();
  await page.click('[data-act="cf-pay-payable-open"]');
  await settle(page);
  const rpcBeforeErase = state.rpc.length;
  await page.fill("#pg-amt", "");
  await page.click('[data-act="cf-pay-submit"]');
  await settle(page);
  ok(
    (await page.textContent("#pg-error")).includes("Informe um valor") && state.rpc.length === rpcBeforeErase,
    "valor apagado invalida sem chamar a RPC"
  );
  await page.fill("#pg-amt", "80");
  await page.fill("#pg-date", "");
  await page.click('[data-act="cf-pay-submit"]');
  await settle(page);
  ok(
    (await page.textContent("#pg-error")).includes("data de pagamento válida") && state.rpc.length === rpcBeforeErase,
    "data apagada invalida sem chamar a RPC"
  );
  await page.click('#sheet [data-act="close"]');
  await settle(page);
  if (await page.locator('#pop [data-act="ask-ok"]').count()) await page.click('#pop [data-act="ask-ok"]');
  await settle(page);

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
    JSON.stringify(cycles.map(c => ({ dueMonth: c.dueMonth, amount: c.amount }))) ===
      JSON.stringify([
        { dueMonth: "2026-06-01", amount: 250 },
        { dueMonth: "2026-07-01", amount: 700 },
        { dueMonth: "2026-08-01", amount: 430 },
      ]) &&
      /* extrato do seletor Fechada × Atual: itens de cada ciclo somam o total
         (absorvida pelo override aparece + linha de ajuste; abertura consolidada) */
      cycles.every(c => Math.round(c.items.reduce((s, i) => s + i.amount, 0) * 100) === Math.round(c.amount * 100)) &&
      cycles[1].items.some(i => i.amount === 999) &&
      cycles[1].items.some(i => i.adjustment && i.amount === -299) &&
      cycles[2].items.some(i => i.consolidated && i.amount === 400),
    "ciclos: crédito abate, override fechado manda, abertura soma compra nova: " + JSON.stringify(cycles)
  );
  // P2-1: override fechado QUITADO (parcela PAID fora do pull) suprime as absorvidas
  const ghost = await page.evaluate(() => {
    const ex = (id, extra) => Object.assign({ id, card_id: "c1", status: "PENDING", entry_type: "PURCHASE" }, extra);
    const inst = (id, expense_id, amount, extra) =>
      Object.assign({ id, expense_id, amount, paid_amount: 0, due_month: "2026-09-01", status: "PENDING" }, extra);
    const list = sbCardInvoiceCycles(
      [
        ex("o1", { entry_type: "INVOICE_OVERRIDE", invoice_due_month: "2026-09-01", status: "PAID" }),
        ex("p1"),
        ex("p2"),
        ex("o2", { entry_type: "INVOICE_OVERRIDE", invoice_due_month: "2026-11-01", status: "CANCELED" }),
        ex("p3"),
      ],
      [
        inst("g1", "p1", 999), // absorvida pelo override quitado: não vira fatura fantasma
        inst("g2", "p2", 100, { due_month: "2026-10-01" }),
        inst("g3", "p3", 70, { due_month: "2026-11-01" }), // override cancelado não suprime
      ]
    ).get("c1");
    return { list, pick: sbPickPayableInvoice({ closing_day: 20, due_day: 28 }, list) };
  });
  ok(
    ghost.list.every(c => c.dueMonth !== "2026-09-01" || c.amount === 0) &&
      ghost.pick.cycles.map(c => c.dueMonth).join(",") === "2026-10-01,2026-11-01",
    "override quitado suprime absorvidas, sem fatura fantasma: " + JSON.stringify(ghost)
  );
  // P2-2: escolha do ciclo igual ao CF (closing ausente / dia útil / cycle_settings)
  const cycleRules = await page.evaluate(() => {
    const noClosing = sbPickPayableInvoice({ closing_day: null, due_day: 10 }, [
      { dueMonth: "2026-05-01", amount: 111 },
      { dueMonth: "2026-06-01", amount: 222 },
    ]);
    const business = { closing_day: 20, due_day: 13, due_business_days: true };
    const settingCard = {
      closing_day: 1,
      due_day: 10,
      cycle_settings: [
        {
          effective_month: "2026-06-01",
          closing_mode: "FIXED_DAY",
          closing_day: 1,
          closing_days_before_due: null,
          due_day: 25,
          due_business_days: false,
        },
      ],
    };
    // Edição de vence_dia depois do fechamento: a regra nova vale da fatura
    // fechada não paga (janeiro), sem reescrever dezembro.
    const editedCard = {
      closing_day: 28,
      due_day: 6,
      cycle_settings: [
        {
          effective_month: "2000-01-01",
          closing_mode: "FIXED_DAY",
          closing_day: 28,
          closing_days_before_due: null,
          due_day: 5,
          due_business_days: false,
        },
        {
          effective_month: "2027-01-01",
          closing_mode: "FIXED_DAY",
          closing_day: 28,
          closing_days_before_due: null,
          due_day: 6,
          due_business_days: false,
        },
      ],
    };
    return {
      editedClosedDue: sbInvoiceDueDate(editedCard, "2027-01-01"),
      editedHistoryDue: sbInvoiceDueDate(editedCard, "2026-12-01"),
      noClosingMonth: noClosing.dueMonth,
      noClosingOverdue: noClosing.overdue,
      businessDue: sbInvoiceDueDate(business, "2026-06-01"), // 13/06/2026 sábado -> 15/06 segunda
      businessNotYetDue: sbCycleNotYetDue(business, "2026-06-01", "2026-06-14"),
      nominalNotYetDue: sbCycleNotYetDue({ closing_day: 20, due_day: 13 }, "2026-06-01", "2026-06-14"),
      settingDue: sbInvoiceDueDate(settingCard, "2026-06-01"),
      settingNotYetDue: sbCycleNotYetDue(settingCard, "2026-06-01", "2026-06-17"),
      plainNotYetDue: sbCycleNotYetDue({ closing_day: 1, due_day: 10 }, "2026-06-01", "2026-06-17"),
    };
  });
  ok(
    cycleRules.noClosingMonth === "2026-05-01" && cycleRules.noClosingOverdue === 0,
    "closing ausente: igual ao CF, fatura antiga não é vencida: " + JSON.stringify(cycleRules)
  );
  ok(
    cycleRules.businessDue === "2026-06-15" && cycleRules.businessNotYetDue && !cycleRules.nominalNotYetDue,
    "dia útil: vencimento sábado passa para segunda e não vence antes"
  );
  ok(
    cycleRules.settingDue === "2026-06-25" && cycleRules.settingNotYetDue && !cycleRules.plainNotYetDue,
    "cycle_settings.due_day vigente muda o vencimento do mês"
  );
  ok(
    cycleRules.editedClosedDue === "2027-01-06" && cycleRules.editedHistoryDue === "2026-12-05",
    "fatura fechada não paga acompanha vence_dia novo, histórico fica: " + JSON.stringify(cycleRules)
  );
  // Regression: same creditor and amount, different actual monthly IDs, origin card and retained paid history.
  const dec = "d0000000-1111-4111-8111-111111111111";
  const jan = "a0000000-1111-4111-8111-111111111111";
  const feb = "b0000000-1111-4111-8111-111111111111";
  const ms = (id, due_date, status, outstanding_balance) => ({
    id,
    due_date,
    status,
    outstanding_balance,
    creditor_name: "Microsoft",
    description: "Office",
    total_amount: 60,
    origin_type: "CARD",
    origin_card_id: CARD,
    created_at: "2026-01-01T00:00:00Z",
    updated_at: "2026-01-01T00:00:00Z",
  });
  state.extraPayables = [
    ms(feb, "2026-08-11", "PENDING", 60),
    ms(dec, "2026-06-11", "PAID", 0),
    ms(jan, "2026-07-11", "PENDING", 60),
  ];
  state.payablePayments = [
    {
      id: "ms-payment",
      payable_id: dec,
      amount: 60,
      paid_at: "2026-06-12T00:00:00Z",
      card_id: CARD,
      expense_id: "exp-1",
    },
  ];
  await page.evaluate(async () => {
    closeSheet();
    await sbPullWallet({ silent: true, afterWrite: true });
  });
  await goLiabs();
  const monthIds = await page
    .locator(".wallet-payables .payable-row [data-act=loan-open]")
    .evaluateAll(els =>
      els
        .map(e => e.getAttribute("data-v"))
        .filter(
          v =>
            v === "cf-pay-" + "a0000000-1111-4111-8111-111111111111" ||
            v === "cf-pay-" + "b0000000-1111-4111-8111-111111111111"
        )
    );
  ok(
    JSON.stringify(monthIds) === JSON.stringify(["cf-pay-" + jan, "cf-pay-" + feb]),
    "recorrências iguais ordenadas pelo vencimento e não pela criação"
  );
  ok(
    await page.evaluate(() => !S.txns.some(t => t.id.startsWith("cf-pd-") || t.id.startsWith("cf-pp-"))),
    "dívida não gera movimentação fictícia"
  );
  await page.click('[data-act="loan-open"][data-v="cf-pay-' + jan + '"]');
  ok((await page.locator("#sheet").innerText()).includes("11/07/2026"), "vencimento exato na janela de pagamento");
  ok(
    (await page.locator('[data-act="cf-pay-acc"][data-v="cf-card-' + CARD + '"]').getAttribute("aria-pressed")) ===
      "true",
    "cartão real pré-selecionado"
  );
  await page.click("#pg-go");
  ok(
    (await page.locator("#pop").innerText()).includes("11/07/2026"),
    "confirmação distingue vencimentos do mesmo credor"
  );
  await page.click('#pop [data-act="pd-close"]');
  await page.evaluate(() => closeSheet());
  await page.click('[data-act="toggle-payable-history"]');
  await page.click('[data-act="loan-open"][data-v="cf-pay-' + dec + '"]');
  ok(
    (await page.locator("#sheet").innerText()).includes("Pagamento registrado"),
    "pagamento da dívida quitada acessível no histórico"
  );
  ok((await page.locator("#sheet").innerText()).includes("Cartão Nubank"), "histórico exibe origem real");
  ok((await page.locator("#sheet #pg-go").count()) === 0, "dívida quitada não pode pagar novamente");
  ok(!errors.length, "sem erros de página: " + errors.join("; "));

  await browser.close();
  console.log(fails ? fails + " FAIL" : "all ok");
  process.exit(fails ? 1 : 0);
})();
