// Cobrança rápida (CapitalFlow): WhatsApp com mensagem pronta (valor do motor de paridade),
// link do portal copiável, comprovante simples e prazo extra suprimindo a cobrança de atraso.
// Supabase mockado na rede; nenhum dado real é tocado. Datas relativas ao hoje de Manaus da
// página (o harness fixa 2026-06-17 no relógio do Node; perto da meia-noite UTC, Manaus ainda
// está no dia anterior — data fixa quebraria o teste sem o app estar errado).
const { chromium, appUrl, launchOptions } = require("./harness");

let fails = 0;
const ok = (c, m) => {
  console.log((c ? "PASS " : "FAIL ") + m);
  if (!c) fails++;
};

/* mesmo exemplo da suíte 55: dívida R$ 2.475,20, vencido hoje R$ 1.695,20
   (1.019,20 há 10 dias + 676,00 há 2 dias) */
const manaustoday = new Intl.DateTimeFormat("en-CA", {
  timeZone: "America/Manaus",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
}).format(new Date());
const addD = (isoDate, n) => {
  const d = new Date(isoDate + "T12:00:00Z");
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};
const D = {
  today: manaustoday,
  start: addD(manaustoday, -44),
  m10: addD(manaustoday, -10),
  m7: addD(manaustoday, -7),
  m2: addD(manaustoday, -2),
  p3: addD(manaustoday, 3),
  p14: addD(manaustoday, 14),
  p20: addD(manaustoday, 20),
  p28: addD(manaustoday, 28),
};
const br = isoDate => isoDate.slice(8, 10) + "/" + isoDate.slice(5, 7) + "/" + isoDate.slice(0, 4);
const contract = (id, clientId, extra) =>
  Object.assign(
    {
      id,
      clientId,
      billingCycle: "MONTHLY",
      status: "ATIVO",
      isArchived: false,
      principal: 1800,
      totalToReceive: 2340,
      interestRate: 30,
      finePercent: 2,
      dailyInterestPercent: 1,
      policiesSnapshot: { interestRate: 30, finePercent: 2, dailyInterestPercent: 1 },
      capitalOnlyRecovery: false,
      interestFreeInstallment: false,
      acordoAtivoId: "",
      portalToken: "tok-abc",
      portalShortcode: "123456",
      debtorPhone: "",
      sourceId: "src-1",
      ownerId: "owner-1",
      profileId: "owner-1",
      startDate: D.start,
      nextDueDate: D.m10,
    },
    extra || {}
  );
const inst = (loanId, number, principal, interest, dueDate, extra) =>
  Object.assign(
    {
      id: loanId + "-p" + number,
      loanId,
      number,
      dueDate,
      amount: principal + interest,
      scheduledPrincipal: principal,
      scheduledInterest: interest,
      principalRemaining: principal,
      interestRemaining: interest,
      lateFeeAccrued: 0,
      paidPrincipal: 0,
      paidInterest: 0,
      paidLateFee: 0,
      paidTotal: 0,
      lastPaymentDate: "",
      status: "PENDING",
      paymentOfferStatus: "",
      paymentOfferType: "",
      paymentOfferValidUntil: "",
      paymentOfferAmount: 0,
    },
    extra || {}
  );
const schedule = loanId => [
  inst(loanId, 1, 700, 210, D.m10, { paidTotal: 300, lastPaymentDate: D.m7 }),
  inst(loanId, 2, 500, 150, D.m2),
  inst(loanId, 3, 200, 60, D.p20),
  inst(loanId, 4, 400, 120, D.p28),
];

(async () => {
  const browser = await chromium.launch(launchOptions);
  const ctx = await browser.newContext({
    viewport: { width: 360, height: 800 },
    locale: "pt-BR",
    uiLang: "pt-BR",
    timezoneId: "America/Manaus",
  });
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", e => errors.push(e.message));
  await page.goto(appUrl);
  await page.evaluate(
    ([contractFn, instFn, scheduleFn, D]) => {
      const contract = eval("(" + contractFn + ")");
      const inst = eval("(" + instFn + ")");
      const schedule = eval("(" + scheduleFn + ")");
      const contracts = [
        contract("c1", "cli-1"),
        contract("c2", "cli-2"),
        contract("c3", "cli-3", { portalToken: "", portalShortcode: "" }),
        /* c4: clientes.phone inválido, reserva válida em debtor_phone */
        contract("c4", "cli-4", { debtorPhone: "92977776666" }),
        contract("c5", "cli-5"),
        contract("c6", "cli-6"),
        contract("c7", "cli-7"),
        /* c8: acordo ativo; parcelas originais no cache são resíduo — não confundir cronograma */
        contract("c8", "cli-8", { acordoAtivoId: "agr-1" }),
      ];
      const installments = [
        ...schedule("c1"),
        ...schedule("c2"),
        inst("c3", 1, 100, 30, D.p3),
        inst("c4", 1, 100, 30, D.m2),
        inst("c4", 2, 100, 30, D.p20),
        ...schedule("c5"),
        ...schedule("c6"),
        ...schedule("c7"),
        ...schedule("c8"),
      ];
      const agreements = [
        {
          id: "agr-1",
          loanId: "c8",
          status: "ACTIVE",
          createdAt: D.start,
          installments: [
            {
              id: "agr-1-p1",
              agreementId: "agr-1",
              number: 1,
              dueDate: D.p3,
              amount: 500,
              paidAmount: 200,
              status: "PENDING",
            },
            {
              id: "agr-1-p2",
              agreementId: "agr-1",
              number: 2,
              dueDate: D.p28,
              amount: 500,
              paidAmount: 0,
              status: "PENDING",
            },
          ],
        },
      ];
      localStorage.setItem("sc_cf_meta_v3", JSON.stringify({ contracts, installments, agreements }));
      localStorage.setItem(
        "sc_cf_clients",
        JSON.stringify([
          { id: "cli-1", name: "Maria Exemplo", phone: "(92) 99999-0000" },
          { id: "cli-2", name: "João Prazo", phone: "92988887777" },
          { id: "cli-3", name: "Sem Contato", phone: "" },
          { id: "cli-4", name: "Reserva Telefone", phone: "123" },
          { id: "cli-5", name: "Congelado Restante", phone: "92966665555" },
          { id: "cli-6", name: "Congelado Concessão", phone: "92966665555" },
          { id: "cli-7", name: "Congelado Sem Valor", phone: "92966665555" },
          { id: "cli-8", name: "Acordo Ativo", phone: "92966665555" },
        ])
      );
      localStorage.removeItem("sc_supabase_session");
      const loanRow = (id, person, extraTerm) =>
        Object.assign(
          { id, kind: "lend", person, account: "k", date: D.start, note: "MONTHLY", status: "open" },
          extraTerm ? { extraTerm } : {}
        );
      const draw = (id, loanId, amount) => ({
        id,
        ts: 1,
        date: D.start,
        type: "loan",
        dir: "out",
        loan: loanId,
        amount,
        onTop: 675.2,
        account: "k",
        principal: true,
        due: D.m10,
      });
      localStorage.setItem(
        "simplecapital:v1",
        JSON.stringify({
          v: 8,
          settings: { cur: "BRL", lastCheck: D.today },
          accounts: [{ id: "k", name: "Conta", type: "bank", currency: "BRL", opening: 10000 }],
          txns: [
            draw("d1", "cf-loan-c1", 1800),
            draw("d2", "cf-loan-c2", 1800),
            draw("d3", "cf-loan-c3", 100),
            draw("d4", "cf-loan-c4", 200),
            draw("d5", "cf-loan-c5", 1800),
            draw("d6", "cf-loan-c6", 1800),
            draw("d7", "cf-loan-c7", 1800),
            draw("d8", "cf-loan-c8", 1800),
          ],
          loans: [
            /* stale local snapshot: the contract/client relation must win */
            loanRow("cf-loan-c1", "Outra Cliente"),
            loanRow("cf-loan-c2", "João Prazo", {
              until: D.p14,
              freeze: false,
              frozenAmount: null,
              note: "",
              remaining: null,
              createdAt: "",
              createdBy: "",
              updatedAt: "",
            }),
            loanRow("cf-loan-c3", "Sem Contato"),
            loanRow("cf-loan-c4", "Reserva Telefone"),
            /* c5 congelado com remaining; c6 só frozenAmount da concessão; c7 nenhum dos dois */
            loanRow("cf-loan-c5", "Congelado Restante", {
              until: D.p14,
              freeze: true,
              frozenAmount: 2000,
              note: "",
              remaining: 1500,
              createdAt: "",
              createdBy: "",
              updatedAt: "",
            }),
            loanRow("cf-loan-c6", "Congelado Concessão", {
              until: D.p14,
              freeze: true,
              frozenAmount: 2000,
              note: "",
              remaining: null,
              createdAt: "",
              createdBy: "",
              updatedAt: "",
            }),
            loanRow("cf-loan-c7", "Congelado Sem Valor", {
              until: D.p14,
              freeze: true,
              frozenAmount: null,
              note: "",
              remaining: null,
              createdAt: "",
              createdBy: "",
              updatedAt: "",
            }),
            loanRow("cf-loan-c8", "Acordo Ativo"),
          ],
          plans: [],
          assets: [],
        })
      );
      window.__opened = [];
      window.__copied = [];
      window.__shared = [];
      window.open = url => {
        window.__opened.push(String(url));
        return null;
      };
      Object.defineProperty(navigator, "clipboard", {
        configurable: true,
        value: { writeText: async t => window.__copied.push(String(t)) },
      });
      Object.defineProperty(navigator, "share", {
        configurable: true,
        value: async data => window.__shared.push(data),
      });
    },
    [contract.toString(), inst.toString(), schedule.toString(), D]
  );
  await page.reload();
  await page.waitForTimeout(300);
  /* stubs sobrevivem ao reload? não: reinstala */
  await page.evaluate(() => {
    window.__opened = [];
    window.__copied = [];
    window.__shared = [];
    window.open = url => {
      window.__opened.push(String(url));
      return null;
    };
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { writeText: async t => window.__copied.push(String(t)) },
    });
    Object.defineProperty(navigator, "share", {
      configurable: true,
      value: async data => window.__shared.push(data),
    });
  });

  /* sync aditivo: sbNormContract guarda token/shortcode/telefone do select=* */
  const norm = await page.evaluate(() =>
    sbNormContract({ id: "x", portal_token: "tok", portal_shortcode: "654321", debtor_phone: "92911112222" })
  );
  ok(
    norm.portalToken === "tok" && norm.portalShortcode === "654321" && norm.debtorPhone === "92911112222",
    "sbNormContract cacheia portal_token/shortcode/debtor_phone: " + JSON.stringify(norm)
  );
  const phones = await page.evaluate(() => [
    cfWaPhone("(92) 99999-0000"),
    cfWaPhone("5592999990000"),
    cfWaPhone("123"),
    cfWaPhone(""),
    cfWaPhone("+1 415 555 0100"),
  ]);
  ok(
    JSON.stringify(phones) === JSON.stringify(["5592999990000", "5592999990000", "", "", ""]),
    "cfWaPhone normaliza nacional e rejeita inválido/estrangeiro: " + JSON.stringify(phones)
  );
  /* hourCycle h24 devolve "24" à meia-noite: saudação é "Bom dia", não "Boa noite" */
  const greetings = await page.evaluate(() => {
    const orig = Intl.DateTimeFormat;
    const at = h => {
      Intl.DateTimeFormat = function () {
        return { format: () => h };
      };
      try {
        return cfGreeting();
      } finally {
        Intl.DateTimeFormat = orig;
      }
    };
    return [at("24"), at("13"), at("20")];
  });
  ok(
    JSON.stringify(greetings) === JSON.stringify(["Bom dia", "Boa tarde", "Boa noite"]),
    "cfGreeting trata 24h como 0h: " + JSON.stringify(greetings)
  );

  /* ---- ficha c1 (atrasado): WhatsApp + portal + comprovante ---- */
  await page.evaluate(() => loanOpen("cf-loan-c1"));
  await page.waitForTimeout(200);
  const card = await page.textContent("#sheet");
  ok(card.includes("Cobrança rápida") && card.includes("Cobrar no WhatsApp"), "card de cobrança na ficha");
  await page.evaluate(() =>
    document
      .querySelectorAll(
        "details.ssec-fold,details.wallet-more,details.pres-more,details.ai-more,details.contract-more,details.sm-more"
      )
      .forEach(d => (d.open = true))
  );
  await page.click('[data-act="cf-collect-wa"][data-v="cf-loan-c1"]');
  const opened = await page.evaluate(() => window.__opened);
  ok(opened.length === 1 && opened[0].startsWith("https://wa.me/5592999990000?text="), "wa.me com DDI: " + opened[0]);
  const msg = decodeURIComponent(opened[0].split("?text=")[1]);
  ok(msg.includes("Maria"), "mensagem saúda pelo primeiro nome");
  ok(msg.includes("R$ 1.695,20"), "mensagem com o vencido do motor (1.695,20): " + msg);
  /* dueAmt soma 2 parcelas vencidas: plural desde a mais antiga, não "a parcela vencida" */
  ok(
    msg.includes("As parcelas vencidas desde *" + br(D.m10) + " (há 10 dias)*") &&
      msg.includes("permanecem em aberto") &&
      !msg.includes("A parcela vencida"),
    "mensagem no plural com dueAmt somado: " + msg
  );
  ok(msg.includes("Saldo total do contrato hoje: *R$ 2.475,20*"), "mensagem com saldo total do motor");
  ok(
    msg.includes("https://capflow.pages.dev/?portal=tok-abc&portal_code=123456"),
    "mensagem com link do portal no formato do CapitalFlow"
  );

  await page.click('[data-act="cf-collect-portal"][data-v="cf-loan-c1"]');
  await page.waitForTimeout(100);
  const copied = await page.evaluate(() => window.__copied);
  ok(
    copied[copied.length - 1] === "https://capflow.pages.dev/?portal=tok-abc&portal_code=123456",
    "link do portal copiado: " + JSON.stringify(copied)
  );

  await page.click('[data-act="cf-collect-receipt"][data-v="cf-loan-c1"]');
  await page.waitForTimeout(200);
  const receipt = await page.inputValue("#cf-receipt-text");
  const receiptSheet = await page.textContent("#sheet");
  ok(
    receiptSheet.includes("Valor acumulado pago nesta parcela"),
    "folha avisa que o comprovante da ficha é acumulado da parcela"
  );
  ok(receipt.includes("Cliente: Maria Exemplo"), "comprovante com cliente: " + receipt);
  ok(
    receipt.includes("Valor recebido acumulado nesta parcela: R$ 300,00"),
    "comprovante rotula o acumulado da parcela: " + receipt
  );
  ok(receipt.includes("Data: " + br(D.m7)), "comprovante com data do recebimento");
  ok(receipt.includes("Saldo restante: R$ 2.475,20"), "comprovante com saldo restante do motor");
  await page.click('[data-act="cf-receipt-copy"]');
  await page.click('[data-act="cf-receipt-share"]');
  await page.click('[data-act="cf-receipt-wa"]');
  await page.waitForTimeout(100);
  const afterReceipt = await page.evaluate(() => ({
    copied: window.__copied,
    shared: window.__shared,
    opened: window.__opened,
  }));
  ok(afterReceipt.copied[afterReceipt.copied.length - 1] === receipt, "comprovante copiado");
  ok(afterReceipt.shared.length === 1 && afterReceipt.shared[0].text === receipt, "comprovante compartilhado");
  ok(
    decodeURIComponent(afterReceipt.opened[afterReceipt.opened.length - 1].split("?text=")[1]) === receipt,
    "comprovante enviado no WhatsApp"
  );

  /* ---- ficha c2 (prazo extra vigente): mensagem neutra, sem cobrança de atraso ---- */
  await page.evaluate(() => loanOpen("cf-loan-c2"));
  await page.waitForTimeout(200);
  const card2 = await page.textContent("#sheet");
  ok(card2.includes("Prazo extra até " + br(D.p14)), "ficha avisa o prazo extra na cobrança: " + card2.slice(0, 300));
  await page.evaluate(() =>
    document
      .querySelectorAll(
        "details.ssec-fold,details.wallet-more,details.pres-more,details.ai-more,details.contract-more,details.sm-more"
      )
      .forEach(d => (d.open = true))
  );
  await page.click('[data-act="cf-collect-wa"][data-v="cf-loan-c2"]');
  const opened2 = await page.evaluate(() => window.__opened);
  const msg2 = decodeURIComponent(opened2[opened2.length - 1].split("?text=")[1]);
  ok(msg2.includes("prazo extra até *" + br(D.p14) + "*"), "mensagem neutra cita o prazo combinado: " + msg2);
  ok(!/vencida|atraso|há \d+ dias/i.test(msg2), "mensagem sem cobrança de atraso durante o prazo extra");
  ok(msg2.includes("R$ 2.475,20"), "mensagem neutra com o saldo em aberto");

  /* ---- ficha c3 (sem telefone/portal/recebimento): desabilitado com motivo ---- */
  await page.evaluate(() => loanOpen("cf-loan-c3"));
  await page.waitForTimeout(200);
  for (const act of ["cf-collect-wa", "cf-collect-portal", "cf-collect-receipt"]) {
    const disabled = await page.getAttribute('[data-act="' + act + '"][data-v="cf-loan-c3"]', "disabled");
    ok(disabled !== null, act + " desabilitado sem dado");
  }
  const card3 = await page.textContent("#sheet");
  ok(card3.includes("Sem WhatsApp válido"), "motivo do WhatsApp desabilitado na tela");
  ok(card3.includes("Ainda sem link do portal"), "motivo do portal desabilitado na tela");
  ok(card3.includes("Nenhum recebimento registrado"), "motivo do comprovante desabilitado na tela");

  /* ---- c4: phone inválido não bloqueia debtor_phone válido; 1 vencida = singular ---- */
  await page.evaluate(() => loanOpen("cf-loan-c4"));
  await page.waitForTimeout(200);
  const waDisabled4 = await page.getAttribute('[data-act="cf-collect-wa"][data-v="cf-loan-c4"]', "disabled");
  ok(waDisabled4 === null, "WhatsApp habilitado pela reserva debtor_phone com clientes.phone inválido");
  await page.evaluate(() =>
    document
      .querySelectorAll(
        "details.ssec-fold,details.wallet-more,details.pres-more,details.ai-more,details.contract-more,details.sm-more"
      )
      .forEach(d => (d.open = true))
  );
  await page.click('[data-act="cf-collect-wa"][data-v="cf-loan-c4"]');
  const opened4 = await page.evaluate(() => window.__opened);
  ok(
    opened4[opened4.length - 1].startsWith("https://wa.me/5592977776666?text="),
    "wa.me usa o debtor_phone válido: " + opened4[opened4.length - 1]
  );
  const msg4 = decodeURIComponent(opened4[opened4.length - 1].split("?text=")[1]);
  ok(
    msg4.includes("A parcela vencida em *" + br(D.m2) + " (há 2 dias)*") && msg4.includes("permanece em aberto"),
    "uma só parcela vencida mantém o singular: " + msg4
  );

  /* ---- prazo extra congelado: remaining manda; sem ele, concessão rotulada ou sem valor ---- */
  const frozenMsgs = await page.evaluate(() =>
    ["cf-loan-c5", "cf-loan-c6", "cf-loan-c7"].map(id => cfCollectMessage(cfCollectData(id)))
  );
  ok(
    frozenMsgs[0].includes("saldo congelado restante de *R$ 1.500,00*") &&
      !frozenMsgs[0].includes("2.000,00") &&
      !frozenMsgs[0].includes("2.475,20"),
    "congelado com remaining cita o restante, não concessão nem encargos: " + frozenMsgs[0]
  );
  ok(
    frozenMsgs[1].includes("congelado em *R$ 2.000,00* na concessão") &&
      !frozenMsgs[1].includes("saldo congelado restante") &&
      !frozenMsgs[1].includes("2.475,20"),
    "congelado sem remaining rotula o valor da concessão, sem afirmar saldo: " + frozenMsgs[1]
  );
  ok(
    frozenMsgs[2].includes("saldo congelado do seu contrato") && !frozenMsgs[2].includes("R$"),
    "congelado sem remaining nem concessão não cita valor nem encargos: " + frozenMsgs[2]
  );
  ok(
    frozenMsgs.every(m => !/vencida|atraso|há \d+ dias/i.test(m)),
    "mensagens congeladas seguem neutras, sem cobrança de atraso"
  );

  /* ---- c8 acordo ativo: comprovante da ficha não usa o cronograma original ---- */
  await page.evaluate(() => loanOpen("cf-loan-c8"));
  await page.waitForTimeout(200);
  const receiptDisabled8 = await page.getAttribute('[data-act="cf-collect-receipt"][data-v="cf-loan-c8"]', "disabled");
  ok(receiptDisabled8 !== null, "comprovante desabilitado com acordo ativo (sem data no cronograma do acordo)");
  const card8 = await page.textContent("#sheet");
  ok(
    card8.includes("Acordo ativo: o comprovante"),
    "ficha explica onde fica o comprovante do acordo: " + card8.slice(0, 300)
  );
  /* cronograma vigente na ficha: o do acordo (2 x 500), nunca as parcelas originais ao lado */
  ok(card8.includes("Cronograma do acordo · 2"), "ficha mostra o cronograma do acordo: " + card8.slice(0, 400));
  ok(
    card8.includes("Acordo · Parcela 1") && card8.includes("Acordo · Parcela 2"),
    "parcelas do acordo listadas uma a uma"
  );
  ok(
    /Total previsto\s*R\$\s*1\.000,00/.test(card8) &&
      /Recebido\s*R\$\s*200,00/.test(card8) &&
      /Restante nominal\s*R\$\s*800,00/.test(card8),
    "resumo do cronograma: total/recebido/restante do acordo"
  );

  /* ---- pós-recebimento: RPC + pull mockados abrem o comprovante com saldo novo ---- */
  let paid = false;
  let pullMode = "partial"; // partial | fail (pull quebra) | quit (quitação some no pull)
  const rawContract = {
    id: "c1",
    client_id: "cli-1",
    billing_cycle: "MONTHLY",
    status: "ATIVO",
    is_archived: false,
    principal: 1800,
    total_to_receive: 2340,
    interest_rate: 30,
    fine_percent: 2,
    daily_interest_percent: 1,
    portal_token: "tok-abc",
    portal_shortcode: "123456",
    debtor_phone: "92999990000",
    debtor_name: "Maria Exemplo",
    source_id: "src-1",
    owner_id: "owner-1",
    profile_id: "owner-1",
    start_date: D.start,
    created_at: D.start + "T00:00:00Z",
    next_due_date: D.m10,
  };
  const rawInst = (number, principal, interest, dueDate, extra) =>
    Object.assign(
      {
        id: "c1-p" + number,
        loan_id: "c1",
        numero_parcela: number,
        due_date: dueDate,
        amount: principal + interest,
        scheduled_principal: principal,
        scheduled_interest: interest,
        principal_remaining: principal,
        interest_remaining: interest,
        late_fee_accrued: 0,
        paid_total: 0,
        status: "PENDING",
      },
      extra || {}
    );
  await page.route("**hzchchbxkhryextaymkn.supabase.co/**", async route => {
    const url = route.request().url();
    const json = body => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(body) });
    if (url.includes("/rest/v1/rpc/preview_financial_operation_v4")) {
      const req = JSON.parse(route.request().postData());
      return json({
        success: true,
        amount_received: req.p_amount_received,
        principal_paid: req.p_amount_received,
        interest_paid: 0,
        late_fee_paid: 0,
        principal_forgiven: 0,
        interest_forgiven: 0,
        late_fee_forgiven: 0,
        amount_capitalized: 0,
        before: { total: req.p_amount_received },
        after: { total: 0 },
      });
    }
    if (url.includes("/rest/v1/rpc/process_financial_operation_v4")) {
      const req = JSON.parse(route.request().postData());
      if (!req.p_expected_preview || !req.p_expected_preview.success) throw new Error("missing backend preview");
      paid = true;
      return json({ success: true });
    }
    if (url.includes("/rest/v1/rpc/")) return json("owner-1");
    if (url.includes("id=gt.")) return json([]);
    if (url.includes("/rest/v1/personal_wallet_accounts"))
      return json([{ id: "a1", nickname: "Conta", balance: 1000, created_at: D.start + "T00:00:00Z" }]);
    if (url.includes("/rest/v1/clientes")) {
      if (pullMode === "fail")
        return route.fulfill({
          status: 500,
          contentType: "application/json",
          body: JSON.stringify({ message: "falha simulada de sync" }),
        });
      return json([{ id: "cli-1", name: "Maria Exemplo", phone: "(92) 99999-0000" }]);
    }
    if (url.includes("/rest/v1/contratos"))
      return json([pullMode === "quit" ? Object.assign({}, rawContract, { status: "QUITADO" }) : rawContract]);
    if (url.includes("/rest/v1/parcelas")) {
      if (pullMode === "quit")
        return json(
          [
            [1, 700, 210, D.m10],
            [2, 500, 150, D.m2],
            [3, 200, 60, D.p20],
            [4, 400, 120, D.p28],
          ].map(([n, p, i, due]) =>
            rawInst(n, p, i, due, {
              status: "PAID",
              principal_remaining: 0,
              interest_remaining: 0,
              paid_total: p + i,
              last_payment_date: D.today,
            })
          )
        );
      return json([
        rawInst(
          1,
          700,
          210,
          D.m10,
          paid
            ? {
                status: "PAID",
                principal_remaining: 0,
                interest_remaining: 0,
                paid_total: 1019.2,
                last_payment_date: D.today,
              }
            : { paid_total: 300, last_payment_date: D.m7 }
        ),
        rawInst(2, 500, 150, D.m2),
        rawInst(3, 200, 60, D.p20),
        rawInst(4, 400, 120, D.p28),
      ]);
    }
    return json([]);
  });
  await page.evaluate(() => {
    localStorage.setItem(
      "sc_supabase_session",
      JSON.stringify({
        access_token: "test-token",
        refresh_token: "test-refresh",
        expires_at: Math.floor(Date.now() / 1000) + 3600,
        user: { id: "owner-1", email: "teste@exemplo.com" },
        lastSync: Date.now(),
      })
    );
    loanOpen("cf-loan-c1");
  });
  await page.waitForTimeout(200);
  await page.evaluate(() => sbOpenReceiveSheet("cf-loan-c1"));
  await page.waitForTimeout(200);
  ok((await page.inputValue("#rc-amt")) === "1019.2", "Receber sugere a parcela do motor antes da baixa");
  await page.click("#rc-go");
  await page.waitForSelector("#rc-preview");
  await page.click("#rc-go");
  await page.waitForSelector("#cf-receipt-text", { timeout: 5000 });
  const receipt2 = await page.inputValue("#cf-receipt-text");
  ok(receipt2.includes("Valor recebido: R$ 1.019,20"), "comprovante pós-recebimento com o valor pago: " + receipt2);
  ok(receipt2.includes("Data: " + br(D.today)), "comprovante pós-recebimento com a data");
  ok(receipt2.includes("Saldo restante: R$ 1.456,00"), "saldo restante após o pull (676+260+520)");
  const metaAfter = await page.evaluate(() => JSON.parse(localStorage.getItem("sc_cf_meta_v3")));
  ok(
    metaAfter.contracts[0].portalToken === "tok-abc" && metaAfter.contracts[0].debtorPhone === "92999990000",
    "pull guarda token/telefone no cache p/ a próxima cobrança"
  );

  /* ---- pull falhando pós-recebimento: comprovante com saldo estimado, WhatsApp do snapshot ---- */
  pullMode = "fail";
  await page.evaluate(() => sbOpenReceiveSheet("cf-loan-c1"));
  await page.waitForTimeout(200);
  ok((await page.inputValue("#rc-amt")) === "676", "Receber sugere a 2ª parcela (676) após a 1ª baixa");
  await page.click("#rc-go");
  await page.waitForSelector("#rc-preview");
  await page.click("#rc-go");
  await page.waitForFunction(
    () => document.querySelector("#cf-receipt-text")?.value.includes("Valor recebido: R$ 676,00"),
    null,
    { timeout: 5000 }
  );
  const receiptFail = await page.inputValue("#cf-receipt-text");
  const sheetFail = await page.textContent("#sheet");
  ok(
    sheetFail.includes("sincronização falhou") && sheetFail.includes("Saldo restante estimado"),
    "folha avisa o pull falho: " + sheetFail.slice(0, 300)
  );
  ok(receiptFail.includes("Saldo restante: R$ 780,00"), "saldo estimado sem pull (1.456-676): " + receiptFail);
  await page.click('[data-act="cf-receipt-wa"]');
  await page.waitForTimeout(100);
  const openedFail = await page.evaluate(() => window.__opened);
  ok(
    openedFail[openedFail.length - 1].startsWith("https://wa.me/5592999990000?text=") &&
      decodeURIComponent(openedFail[openedFail.length - 1].split("?text=")[1]) === receiptFail,
    "comprovante vai no WhatsApp mesmo com o pull falho"
  );

  /* ---- quitação some no pull: botão de WhatsApp usa o telefone do snapshot (P2-1) ---- */
  // Confirmed receipt with failed pull must not offer a fresh receipt against stale data.
  await page.evaluate(() => sbOpenReceiveSheet("cf-loan-c1"));
  ok((await page.locator("#rc-go").count()) === 0, "confirmed receipt remains blocked until sync");
  pullMode = "normal";
  await page.evaluate(() => sbPullWallet({ silent: true, afterWrite: true }));
  pullMode = "quit";
  await page.evaluate(() => sbOpenReceiveSheet("cf-loan-c1"));
  await page.waitForTimeout(200);
  await page.click("#rc-go");
  await page.waitForSelector("#rc-preview");
  await page.click("#rc-go");
  await page.waitForFunction(
    () => document.querySelector("#cf-receipt-text")?.value.includes("(contrato quitado)"),
    null,
    { timeout: 5000 }
  );
  const receiptQuit = await page.inputValue("#cf-receipt-text");
  ok(receiptQuit.includes("Saldo restante: R$ 0,00 (contrato quitado)"), "comprovante de quitação: " + receiptQuit);
  const gone = await page.evaluate(() => ({
    collect: cfCollectData("cf-loan-c1"),
    loan: typeof loan === "function" ? loan("cf-loan-c1") || null : null,
    snapshotPhone: CF_RECEIPT && CF_RECEIPT.phone,
  }));
  ok(gone.collect === null && gone.loan === null, "empréstimo quitado some no pull (re-derivar daria null)");
  ok(gone.snapshotPhone === "5592999990000", "telefone guardado no snapshot do comprovante");
  await page.click('[data-act="cf-receipt-wa"]');
  await page.waitForTimeout(100);
  const openedQuit = await page.evaluate(() => window.__opened);
  ok(
    openedQuit[openedQuit.length - 1].startsWith("https://wa.me/5592999990000?text=") &&
      decodeURIComponent(openedQuit[openedQuit.length - 1].split("?text=")[1]) === receiptQuit,
    "WhatsApp do comprovante pós-quitação funciona (não nasce morto)"
  );

  /* ---- logout limpa o comprovante em memória (texto com portal + telefone) ---- */
  const openedBeforeLogout = openedQuit.length;
  const afterLogout = await page.evaluate(() => {
    sbClearLocalData();
    const cleared = CF_RECEIPT === null && localStorage.getItem("sc_cf_meta_v3") === null;
    cfReceiptWhats(); // sem snapshot: não abre nada
    return cleared;
  });
  await page.waitForTimeout(100);
  const openedAfterLogout = await page.evaluate(() => window.__opened);
  ok(afterLogout && openedAfterLogout.length === openedBeforeLogout, "logout descarta CF_RECEIPT e o cache do sync");

  ok(errors.length === 0, "sem erros de página: " + JSON.stringify(errors));
  await browser.close();
  console.log(fails ? fails + " FAILED" : "ALL PASSED");
  process.exit(fails ? 1 : 0);
})().catch(error => {
  console.error(error);
  process.exit(1);
});
