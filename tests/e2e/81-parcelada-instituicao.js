// Item 32 (paridade CapitalFlow 1.0.1128): reconhecer compra parcelada
// (parcela atual/total/sentido do valor) no radar, na janela de
// conferência e no lançamento manual; confirmar grava UMA despesa pelo
// total restante com futuras vinculadas, consumo uma vez; ambiguidade
// sinalizada e corrigível, nunca chutada; duplicidade casa pelo valor da
// parcela; instituição exibida em notificação/lançamento/seletor.
const { chromium, appUrl, launchOptions, outDir } = require("./harness");
outDir("81-parcelada-instituicao");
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
          {
            id: "acc-pm",
            name: "PM",
            inst: "Bradesco",
            type: "bank",
            currency: "BRL",
            opening: 8000,
            i: "bank:bradesco",
          },
          {
            id: "card-br",
            name: "Principal",
            inst: "Bradesco",
            type: "card",
            currency: "BRL",
            opening: 0,
            i: "bank:bradesco",
          },
          { id: "acc-nu", name: "Nubank", type: "bank", currency: "BRL", opening: 1000, i: "bank:nubank" },
        ],
        txns: [],
        loans: [],
        plans: [],
        assets: [],
      })
    );
    localStorage.setItem("sc_cf_cards_meta", JSON.stringify({ "card-br": { status: "ACTIVE", last4: "5555" } }));
    localStorage.setItem(
      "__items",
      JSON.stringify([
        {
          bank: "bradesco",
          kind: "Compra",
          cents: 10000,
          merchant: "Loja TV",
          cardLast4: "5555",
          at: now - 60000,
          instN: 2,
          instTotal: 10,
          instKind: "per",
          instAmb: false,
        },
        {
          bank: "bradesco",
          kind: "Compra",
          cents: 10000,
          merchant: "Loja Som",
          cardLast4: "5555",
          at: now - 120000,
          instN: 1,
          instTotal: 10,
          instKind: "amb",
          instAmb: true,
        },
      ])
    );
  });
  await page.reload();
  await settle(page);
  await page.click('#sheet [data-act="bank-notif-auto-later"]');
  await settle(page);

  /* ---- parser compartilhado (manual × extrato, data não é parcela) ---- */
  const parsed = await page.evaluate(() => ({
    explicit: parseInstallmentText("TV parcela 2 de 10", "manual"),
    total: parseInstallmentText("TV em 10x", "manual"),
    per: parseInstallmentText("TV 10x de R$ 100", "manual"),
    bareManual: parseInstallmentText("TV 2/10", "manual"),
    bareStmt: parseInstallmentText("LOJA 2/10", "statement"),
    date: parseInstallmentText("TV 02/10/2026", "manual"),
    conflict: parseInstallmentText("TV parcela 2 de 10 em 12x", "manual"),
    amounts: parcAmounts(100000, 2, 10, "total"),
  }));
  ok(
    parsed.explicit.n === 2 && parsed.explicit.kind === "per" && !parsed.explicit.ambiguous,
    "parcela 2 de 10 explícita"
  );
  ok(parsed.total.kind === "total" && parsed.per.kind === "per", "sentido do valor: em 10x=total, 10x de R$=parcela");
  ok(parsed.bareManual.ambiguous && !parsed.bareStmt.ambiguous, "2/10 nu ambíguo fora de extrato, parcela no extrato");
  ok(parsed.date === null, "data 02/10/2026 não vira parcela");
  ok(parsed.conflict.ambiguous, "padrões conflitantes são ambíguos");
  ok(
    parsed.amounts.perCents === 10000 && parsed.amounts.remainingCents === 90000 && parsed.amounts.remaining === 9,
    "total 1000 na parcela 2/10: restante 900 em 9 parcelas"
  );

  /* ---- instituição: apelido curto ganha o banco, cartão ganha o final ---- */
  ok(
    (await page.evaluate(() => accInstLabel(acc("acc-pm")))) === "Bradesco · PM",
    "instituição no apelido curto (Bradesco · PM)"
  );
  ok(
    (await page.evaluate(() => accInstLabel(acc("card-br")))) === "Bradesco · Principal •••• 5555",
    "instituição + final no cartão"
  );

  /* ---- radar: instituição, parcela e total na linha ---- */
  await page.evaluate(() => openBankNotifInbox());
  await settle(page);
  const row0 = await page.textContent("#sheet .bn-row:nth-child(1)");
  ok(row0.includes("Bradesco") && row0.includes("Parcela 2/10"), "radar mostra instituição e Parcela 2/10: " + row0);
  ok(/total R\$\s?1\.000/.test(row0), "radar mostra total da compra");
  const row1 = await page.textContent("#sheet .bn-row:nth-child(2)");
  ok(row1.includes("Parcela 1/10? confira"), "ambíguo sinalizado no radar, sem total chutado");

  /* ---- conferência pré-preenchida: salvar grava o restante uma vez ---- */
  await page.click('#sheet [data-act="bank-notif-launch"][data-v="0"]');
  await settle(page);
  ok(
    (await page.inputValue("#f-parc-n")) === "2" && (await page.inputValue("#f-parc-total")) === "10",
    "folha pré-preenche 2/10"
  );
  ok(
    (await page.getAttribute('#sheet [data-act="f-parc-kind"][data-v="per"]', "aria-pressed")) === "true",
    "sentido pré-selecionado: valor da parcela"
  );
  const summary = await page.textContent("#parc-summary");
  ok(summary.includes("total da compra") && summary.includes("900"), "resumo com total e restante: " + summary);
  ok(summary.includes("conta uma vez"), "resumo diz que o gasto conta uma vez");
  const chipText = await page.textContent('#sheet [data-act="f-acc"][data-v="acc-pm"]');
  ok(chipText.includes("Bradesco · PM"), "seletor mostra instituição");
  await page.evaluate(() => document.querySelector("#f-catgrid .cat").click());
  await settle(page);
  await page.click('#sheet [data-act="tx-save"]');
  await settle(page);
  const saved = await page.evaluate(() => S.txns.map(t => ({ amount: t.amount, parc: t.parc, account: t.account })));
  ok(
    saved.length === 1 && saved[0].amount === 900,
    "uma despesa só, pelo total restante (900): " + JSON.stringify(saved)
  );
  ok(
    saved[0].parc && saved[0].parc.n === 2 && saved[0].parc.total === 10 && saved[0].parc.totalCents === 100000,
    "metadado da parcela vinculado"
  );
  ok((await page.evaluate(() => capConsumption().day)) === 900, "consumo conta o restante uma vez, sem repetir total");

  /* duplicidade pelo valor da parcela: mesma sugestão e parcela seguinte */
  const verdicts = await page.evaluate(() => {
    const base = { bank: "bradesco", kind: "Compra", cents: 10000, merchant: "Loja TV", cardLast4: "5555" };
    const again = bankNotifVerdict({ ...base, at: Date.now(), instN: 2, instTotal: 10, instKind: "per" });
    const next = bankNotifVerdict({
      ...base,
      at: Date.now() + 30 * 86400000,
      instN: 3,
      instTotal: 10,
      instKind: "per",
    });
    return { again: again.level, next: next.level, reasons: next.reasons };
  });
  ok(verdicts.again === "exact", "mesma parcela casa pelo valor da parcela");
  ok(verdicts.next === "exact", "parcela seguinte casa com a mesma compra: " + JSON.stringify(verdicts));

  /* histórico: parcela, total e instituição na linha */
  await page.evaluate(() => {
    closeSheet();
    openHistory({}, { period: "month", anchor: today() });
  });
  await settle(page);
  const hist = await page.textContent("#app");
  ok(hist.includes("Parcela 2/10") && hist.includes("Bradesco"), "histórico mostra parcela e instituição");

  /* ---- ambíguo: exige sentido e confirmação da parcela atual ---- */
  await page.evaluate(() => openBankNotifInbox());
  await settle(page);
  /* pendente vem primeiro: o ambíguo é o índice 0 agora */
  await page.click('#sheet [data-act="bank-notif-launch"][data-v="0"]');
  await settle(page);
  await page.evaluate(() => document.querySelector("#f-catgrid .cat").click());
  await settle(page);
  await page.click('#sheet [data-act="tx-save"]');
  await settle(page);
  ok((await page.locator("#f-parc.field-error").count()) === 1, "ambíguo sem sentido não salva, campo destacado");
  ok((await page.evaluate(() => S.txns.length)) === 1, "nada lançado no chute");
  await page.click('#sheet [data-act="f-parc-kind"][data-v="per"]');
  await settle(page);
  await page.click('#sheet [data-act="tx-save"]');
  await settle(page);
  ok((await page.locator("#f-parc.field-error").count()) === 1, "ambíguo sem confirmar parcela atual não salva");
  await page.click('#sheet [data-act="f-parc-confirm"]');
  await settle(page);
  await page.click('#sheet [data-act="tx-save"]');
  await settle(page);
  /* compra parecida (mesma parcela/final) pede confirmação: lançar mesmo assim */
  if (await page.locator('#pop [data-act="ask-ok"]').count()) {
    await page.click('#pop [data-act="ask-ok"]');
    await settle(page);
  }
  const saved2 = await page.evaluate(() => S.txns.map(t => t.amount).sort((a, b) => a - b));
  ok(
    JSON.stringify(saved2) === JSON.stringify([900, 1000]),
    "confirmado, grava restante 1000: " + JSON.stringify(saved2)
  );

  /* ---- manual: reconhece na descrição, apagar padrão desfaz ---- */
  await page.evaluate(() => {
    closeSheet();
    txSheet(null, "expense", null, { account: "card-br", amt: "", note: "", payee: "", date: today(), now: true });
  });
  await settle(page);
  await page.fill("#f-note", "Geladeira em 10x");
  await settle(page);
  ok(
    (await page.getAttribute('#sheet [data-act="f-parc-mode"][data-v="parc"]', "aria-pressed")) === "true",
    "manual reconhece 'em 10x' na descrição"
  );
  ok(
    (await page.getAttribute('#sheet [data-act="f-parc-kind"][data-v="total"]', "aria-pressed")) === "true",
    "manual: valor é o total"
  );
  await page.fill("#f-note", "Geladeira");
  await settle(page);
  ok(
    (await page.getAttribute('#sheet [data-act="f-parc-mode"][data-v="cash"]', "aria-pressed")) === "true",
    "apagar o padrão desfaz o reconhecimento"
  );
  await page.fill("#f-note", "Geladeira em 10x");
  await page.fill("#f-amt", "2000");
  await page.evaluate(() => document.querySelector("#f-catgrid .cat").click());
  await settle(page);
  await page.click('#sheet [data-act="tx-save"]');
  await settle(page);
  const manual = await page.evaluate(() => S.txns.filter(t => (t.note || "").includes("Geladeira")));
  ok(
    manual.length === 1 && manual[0].amount === 2000 && manual[0].parc.total === 10,
    "manual grava total restante uma vez"
  );

  /* ---- correções da revisão: ambíguo manual exige decisão explícita ---- */
  await page.evaluate(() => {
    closeSheet();
    txSheet(null, "expense", null, {
      account: "card-br",
      amt: "100",
      note: "Loja 2/10",
      payee: "",
      date: today(),
      now: true,
    });
  });
  await settle(page);
  await page.evaluate(() => document.querySelector("#f-catgrid .cat").click());
  await settle(page);
  const beforeAmb = await page.evaluate(() => S.txns.length);
  await page.click('#sheet [data-act="tx-save"]');
  await settle(page);
  ok((await page.locator("#f-parc.field-error").count()) === 1, "ambíguo manual sem decisão não salva à vista");
  ok((await page.evaluate(() => S.txns.length)) === beforeAmb, "nada lançado sem decisão");
  await page.click('#sheet [data-act="f-parc-mode"][data-v="cash"]');
  await settle(page);
  await page.click('#sheet [data-act="tx-save"]');
  await settle(page);
  ok((await page.evaluate(() => S.txns.length)) === beforeAmb + 1, "À vista tocado é a decisão: salva");

  /* empréstimo de aviso ambíguo bloqueado até resolver */
  await page.evaluate(() => {
    closeSheet();
    openBankNotifInbox();
  });
  await settle(page);
  const ambBlocked = await page.evaluate(() => {
    const item = BANK_NOTIF_ITEMS.find(i => i.instAmb);
    if (!item) return "sem item";
    bankNotifLaunch(BANK_NOTIF_ITEMS.indexOf(item));
    bankNotifLoanItem(item);
    return document.querySelector("#f-parc.field-error") ? "bloqueado" : "abriu";
  });
  ok(ambBlocked === "bloqueado", "empréstimo de compra ambígua bloqueado: " + ambBlocked);
  await page.evaluate(() => closeSheet());
  await settle(page);

  /* resolvida a ambiguidade na folha, o empréstimo abre pelo restante */
  const loanResolved = await page.evaluate(() => {
    const item = BANK_NOTIF_ITEMS.find(i => i.instAmb);
    bankNotifLaunch(BANK_NOTIF_ITEMS.indexOf(item));
    F.parc.kind = "per";
    F.parc.kindChosen = true;
    F.parc.startConfirmed = true;
    bankNotifLoanItem(item);
    const amt = document.querySelector("#f-amt");
    return amt ? amt.value : "";
  });
  ok(/1000/.test(loanResolved), "empréstimo resolvido abre pelo restante 1000: " + loanResolved);
  await page.evaluate(() => closeSheet());
  await settle(page);

  /* À vista decidido não volta a parecer parcelada pela descrição */
  const offCheck = await page.evaluate(() => {
    const t = S.txns.find(x => x.parc && x.parc.total === 10 && x.amount === 2000);
    txSheet(t.id);
    F.parc.on = false;
    parcSync();
    saveTx();
    const after = entry(t.id);
    return { parc: after.parc, of: parcOf(after) };
  });
  await settle(page);
  ok(offCheck.parc && offCheck.parc.off === true && offCheck.of === null, "À vista explícito não recria parcela");

  /* editar sem mexer no valor não muda centavos (restante 100 em 3x) */
  const drift = await page.evaluate(() => {
    S.txns.push({
      id: "drift1",
      ts: Date.now(),
      type: "expense",
      amount: 100,
      account: "card-br",
      cat: "shopping",
      date: today(),
      note: "Drift",
      parc: { n: 1, total: 3, kind: "per", perCents: 3333, totalCents: 10000 },
    });
    save();
    txSheet("drift1");
    saveTx();
    return entry("drift1").amount + "/" + entry("drift1").parc.totalCents;
  });
  await settle(page);
  ok(drift === "100/10000", "edição sem mudança mantém restante 100,00: " + drift);

  /* futuras vinculadas derivadas na ficha do cartão local */
  await page.evaluate(() => accOpen("card-br"));
  await settle(page);
  const cardSheet = await page.textContent("#sheet");
  ok(cardSheet.includes("Parcelas futuras vinculadas"), "ficha do cartão lista futuras vinculadas");
  ok(cardSheet.includes("Parcela 3/10"), "futura 3/10 derivada da compra 2/10");
  await page.evaluate(() => closeSheet());
  await settle(page);

  /* duplicidade futura sem corroboração forte é provável, não certa */
  const weak = await page.evaluate(
    () =>
      bankNotifVerdict({
        bank: "bradesco",
        kind: "Compra",
        cents: 10000,
        merchant: "Padaria Central",
        cardLast4: "5555",
        at: Date.now() + 30 * 86400000,
        instN: 3,
        instTotal: 10,
        instKind: "per",
      }).level
  );
  ok(weak !== "exact", "outra compra mesmo cartão/parcela não é duplicidade certa: " + weak);

  /* ---- sem overflow 360/393/412 na folha parcelada ---- */
  for (const w of [360, 393, 412]) {
    await page.setViewportSize({ width: w, height: 800 });
    await page.evaluate(() => {
      closeSheet();
      txSheet(null, "expense", null, {
        account: "card-br",
        amt: "100",
        note: "Loja parcela 2 de 10",
        payee: "Loja TV",
        date: today(),
        now: true,
      });
    });
    await settle(page);
    ok(
      await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
      "sem overflow horizontal em " + w + "px"
    );
    if (w === 393) await page.screenshot({ path: "output/81-parcelada-instituicao/folha-393.png" });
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
