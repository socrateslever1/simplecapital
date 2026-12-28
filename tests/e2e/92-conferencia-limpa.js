// Conferência limpa (pedido do Sócrates, 27/12/2026 21:36 + complemento
// 21:38 Manaus, prints da tela): "Folha" sai do nome da configuração
// (Avisos ao abrir o app), os textos vermelhos de aviso/origem/confiança
// saem da tela por completo (sugestão segue pré-selecionada e corrigível,
// erro real continua), e a grade de clientes abertos vira uma linha só
// com o sugerido/escolhido + Trocar (busca/lista recolhida, escolher
// fecha). Complemento 28/12/2026 00:31 Manaus ("Se ja reconheceu qual
// a necessidade de um botao aleatório?"): reconhecido o cliente, sem
// alternador Cliente/Entrada comum; entrada comum pelo Trocar.
// Dados fictícios, nenhuma baixa real.
const { chromium, appUrl, launchOptions, outDir } = require("./harness");
outDir("92-conferencia-limpa");
let fails = 0;
const ok = (c, m) => {
  console.log((c ? "PASS " : "FAIL ") + m);
  if (!c) fails++;
};
const settle = page => page.waitForTimeout(300);
const manaustoday = new Intl.DateTimeFormat("en-CA", {
  timeZone: "America/Manaus",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
}).format(new Date());
const addD = (iso, n) => {
  const d = new Date(iso + "T12:00:00Z");
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};
const D = { today: manaustoday, start: addD(manaustoday, -44), p20: addD(manaustoday, 20) };
const NAMES = [
  "Cliente Exemplo",
  "Maria Silva",
  "João Pereira",
  "Ana Beatriz Souza",
  "Carlos Eduardo Lima",
  "Fernanda Oliveira",
  "Rafael Costa",
  "Juliana Almeida",
  "Marcos Vinícius Rocha",
  "Patrícia Gomes",
  "Lucas Ferreira",
  "Camila Rodrigues",
];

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
  await page.evaluate(
    ({ D, NAMES }) => {
      const contract = (id, clientId) => ({
        id,
        clientId,
        debtorName: "",
        billingCycle: "MONTHLY",
        status: "ATIVO",
        isArchived: false,
        principal: 1000,
        totalToReceive: 1400,
        interestRate: 40,
        finePercent: 2,
        dailyInterestPercent: 1,
        policiesSnapshot: { interestRate: 40, finePercent: 2, dailyInterestPercent: 1 },
        capitalOnlyRecovery: false,
        interestFreeInstallment: false,
        acordoAtivoId: "",
        sourceId: "src-1",
        ownerId: "owner-1",
        profileId: "owner-1",
        startDate: D.start,
        nextDueDate: D.p20,
      });
      const inst = loanId => ({
        id: loanId + "-p3",
        loanId,
        number: 3,
        dueDate: D.p20,
        amount: 1400,
        scheduledPrincipal: 1000,
        scheduledInterest: 400,
        principalRemaining: 1000,
        interestRemaining: 400,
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
      });
      const ids = NAMES.map((_, i) => "c" + (i + 1));
      localStorage.setItem(
        "sc_cf_meta_v3",
        JSON.stringify({
          contracts: ids.map((id, i) => contract(id, "cli-" + (i + 1))),
          installments: ids.map(inst),
          agreements: [],
        })
      );
      localStorage.setItem(
        "sc_cf_clients",
        JSON.stringify(NAMES.map((name, i) => ({ id: "cli-" + (i + 1), name, phone: "" })))
      );
      localStorage.setItem(
        "sc_supabase_session",
        JSON.stringify({
          access_token: "x",
          refresh_token: "y",
          expires_at: Date.now() / 1000 + 86400,
          user: { id: "owner-1", email: "dono@exemplo.com" },
        })
      );
      localStorage.setItem(
        "simplecapital:v1",
        JSON.stringify({
          v: 8,
          settings: { cur: "BRL", lastCheck: D.today },
          accounts: [
            { id: "cf-acc-recarga", name: "RecargaPay", type: "bank", currency: "BRL", opening: 1820.4 },
            { id: "cf-acc-recarga2", name: "RecargaPay 2", type: "bank", currency: "BRL", opening: 350 },
            { id: "cf-acc-nu", name: "Nubank", type: "bank", currency: "BRL", opening: 8000 },
          ],
          txns: ids.map((id, i) => ({
            id: "d" + (i + 1),
            ts: 1,
            date: D.start,
            type: "loan",
            dir: "out",
            loan: "cf-loan-" + id,
            amount: 1000,
            onTop: 1000,
            account: "cf-acc-recarga",
            principal: true,
            due: D.p20,
          })),
          loans: ids.map((id, i) => ({
            id: "cf-loan-" + id,
            kind: "lend",
            person: NAMES[i],
            account: "cf-acc-recarga",
            date: D.start,
            note: "MONTHLY",
            status: "open",
          })),
          plans: [],
          assets: [],
        })
      );
      localStorage.setItem(
        "__items",
        JSON.stringify([
          {
            bank: "recargapay",
            kind: "Pix recebido",
            cents: 40000,
            merchant: "Cliente Exemplo",
            cardLast4: "",
            at: Date.now() - 60000,
          },
        ])
      );
    },
    { D, NAMES }
  );
  await page.reload();
  await settle(page);
  const later = page.locator('#sheet [data-act="bank-notif-auto-later"]');
  if (await later.count()) await later.click();
  await settle(page);

  /* ---- configuração sem "folha" ---- */
  await page.click('#app [data-act="go"][data-v="settings"]');
  await settle(page);
  const settingsText = await page.textContent("#app");
  ok(!settingsText.includes("Avisos ao abrir o app"), "interruptor duplicado fora dos Ajustes (fica na caixa)");
  ok(!/folha/i.test(settingsText), "nenhum 'folha' visível nas Configurações");

  /* ---- conferência: sem texto vermelho/de origem, cliente numa linha ---- */
  await page.evaluate(() => openBankNotifInbox());
  await settle(page);
  await page.click('#sheet [data-act="bank-notif-launch"][data-v="0"]');
  await settle(page);
  const sheetText = await page.textContent("#sheet");
  ok(
    !/Origem do aviso|mais de uma conta|sugeri |confira antes de confirmar|folha/i.test(sheetText),
    "sem texto de origem/confiança/folha"
  );
  ok(
    (await page.locator("#bn-origin, #rc-origin, .bn-alert-line, .bn-recog").count()) === 0,
    "linhas de aviso removidas do DOM"
  );
  ok(
    await page.evaluate(() =>
      [...document.querySelectorAll("#sheet p, #sheet span")].every(
        e => e.offsetParent === null || getComputedStyle(e).color !== "rgb(179, 38, 30)"
      )
    ),
    "nenhum texto vermelho de aviso na conferência"
  );
  const current = await page.textContent(".bn-client-current");
  ok(
    current.includes("Cliente Exemplo") && current.includes("Sugerido") && current.includes("Trocar"),
    "sugerido numa linha com selo e Trocar"
  );
  ok(
    await page.evaluate(() =>
      [...document.querySelectorAll('[data-act="bank-notif-client-choose"]')].every(e => e.offsetParent === null)
    ),
    "12 clientes recolhidos, nenhum aberto consumindo tela"
  );
  ok((await page.locator("#rc-amt").count()) === 1, "ferramentas do recebimento seguem na tela");
  /* cliente reconhecido (28/12/2026): sem alternador Cliente/Entrada comum */
  ok(
    (await page.locator('[data-act="bank-notif-mode"].chip').count()) === 0,
    "reconhecido: alternador Cliente/Entrada comum fora da tela"
  );
  ok(!sheetText.includes("Entrada comum"), "reconhecido: nenhum 'Entrada comum' à mostra");
  ok(
    (await page.locator('[data-act="cf-recv-dest"][aria-pressed="true"]').count()) === 1,
    "conta sugerida pré-selecionada e corrigível"
  );

  /* ---- Trocar abre busca/lista, filtrar e escolher fecha ---- */
  await page.click('[data-act="bank-notif-client-toggle"]');
  await settle(page);
  ok((await page.locator("#bn-client-picker:not([hidden])").count()) === 1, "Trocar abre o seletor recolhido");
  ok((await page.locator("#bn-client-q").count()) === 1, "seletor tem busca");
  await page.fill("#bn-client-q", "camila");
  await settle(page);
  ok(
    await page.evaluate(
      () =>
        [...document.querySelectorAll('[data-act="bank-notif-client-choose"]')].filter(e => e.offsetParent !== null)
          .length === 1
    ),
    "busca filtra para um cliente"
  );
  await page.fill("#bn-client-q", "zzz-ninguem");
  await settle(page);
  ok((await page.locator(".bn-client-none:not([hidden])").count()) === 1, "busca sem resultado diz que não achou");
  await page.fill("#bn-client-q", "maria");
  await settle(page);
  await page.click('[data-act="bank-notif-client-choose"][data-v="cf-loan-c2"]');
  await settle(page);
  const after = await page.textContent(".bn-client-current");
  ok(
    after.includes("Maria Silva") && !after.includes("Sugerido"),
    "escolher troca o cliente e tira o selo de sugerido"
  );
  ok(
    await page.evaluate(() =>
      [...document.querySelectorAll('[data-act="bank-notif-client-choose"]')].every(e => e.offsetParent === null)
    ),
    "escolher fecha a lista"
  );
  /* entrada comum pelo caminho discreto dentro do Trocar; ao trocar,
     o alternador volta e dá para retornar ao cliente */
  await page.click('[data-act="bank-notif-client-toggle"]');
  await settle(page);
  ok(
    (await page.locator(".bn-client-common:not([hidden])").count()) === 1,
    "Trocar traz o caminho discreto para entrada comum"
  );
  await page.click(".bn-client-common");
  await settle(page);
  ok(
    (await page.locator('[data-act="bank-notif-mode"][data-v="client"]').count()) === 1 &&
      (await page.locator('[data-act="bank-notif-mode"][data-v="common"][aria-pressed="true"]').count()) === 1,
    "entrada comum escolhida: alternador volta com Entrada comum ativa"
  );
  ok((await page.locator(".bn-client-current").count()) === 0, "entrada comum sem painel de cliente");
  await page.click('[data-act="bank-notif-mode"][data-v="client"]');
  await settle(page);
  ok(
    (await page.locator('[data-act="bank-notif-mode"].chip').count()) === 0 &&
      (await page.locator(".bn-client-current").count()) === 1,
    "voltou ao cliente reconhecido: alternador some de novo"
  );
  await page.evaluate(() => closeSheet());
  await settle(page);

  /* ---- sem corte 360/393/412 ---- */
  for (const w of [360, 393, 412]) {
    await page.setViewportSize({ width: w, height: 852 });
    await page.evaluate(() => openBankNotifInbox());
    await settle(page);
    await page.click('#sheet [data-act="bank-notif-launch"][data-v="0"]');
    await settle(page);
    ok(
      await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
      "sem overflow em " + w + "px"
    );
    ok((await page.locator('[data-act="bank-notif-mode"].chip').count()) === 0, "sem alternador em " + w + "px");
    ok(
      await page.evaluate(() => {
        const b = document.querySelector('[data-act="bank-notif-client-toggle"]');
        return b && b.getBoundingClientRect().right <= window.innerWidth;
      }),
      "Trocar inteiro na tela em " + w + "px"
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
