// Anti-fechar acidental: fechar um sheet de lançamento/edição de valores com alterações não salvas pede
// "Discard changes?" (Continuar editando / Descartar) ao tocar fora, no ✕ e no voltar (Android/Esc); formulário
// limpo — inclusive com padrões e campos automáticos — fecha direto, e salvar fecha sem perguntar.
const { chromium, appUrl, launchOptions } = require("./harness");
let fails = 0;
const ok = (c, m) => {
  console.log((c ? "PASS " : "FAIL ") + m);
  if (!c) fails++;
};
(async () => {
  const browser = await chromium.launch(launchOptions);
  const errors = [];
  const open = async (o = {}) => {
    const ctx = await browser.newContext({ viewport: { width: 393, height: 852 }, locale: "en-US", ...o });
    await ctx.addInitScript(() => {
      window.Android = { getColors: () => null, setBars() {} };
    });
    const page = await ctx.newPage();
    page.on("pageerror", e => errors.push(e.message));
    await page.goto(appUrl);
    await page.evaluate(() => {
      S = blank();
      S.settings.cur = "USD";
      S.settings.lastCheck = today();
      S.accounts.push({ id: "a", name: "Bank", type: "bank", currency: "USD", opening: 1000, archived: false });
      S.accounts.push({ id: "b", name: "Cash", type: "cash", currency: "USD", opening: 500, archived: false });
      S.accounts.push({ id: "c", name: "Visa", type: "card", currency: "USD", opening: 0, archived: false });
      S.txns.push({ id: "e1", ts: 1, date: today(), type: "expense", amount: 50, account: "a", cat: "food", note: "" });
      S.loans.push({
        id: "l1",
        ts: 1,
        kind: "lend",
        person: "Ana",
        account: "a",
        date: today(),
        note: "",
        status: "open",
      });
      S.txns.push({
        id: "lt1",
        ts: 2,
        date: today(),
        type: "loan",
        dir: "out",
        loan: "l1",
        principal: true,
        amount: 200,
        account: "a",
        note: "",
      });
      save();
      render();
    });
    return { ctx, page };
  };
  const sheet = page => page.evaluate(() => !!$("#sheet").innerHTML);
  const sheet2 = page => page.evaluate(() => !!$("#sheet2").innerHTML);
  const dlg = page => page.evaluate(() => ($("#pop .dlg-t") || {}).textContent || "");
  const val = (page, sel) => page.evaluate(s => ($(s) || {}).value, sel);
  /* a tap that closes a layer makes the next tap in the same place count as a double tap for 300 ms */
  const tap = async (page, sel) => {
    await page.evaluate(() =>
      document
        .querySelectorAll(
          "details.ssec-fold,details.wallet-more,details.pres-more,details.ai-more,details.contract-more,details.sm-more"
        )
        .forEach(d => (d.open = true))
    );
    await page.click(sel);
    await page.waitForTimeout(330);
  };
  const x = page => tap(page, '#sheet [data-act="close"]');
  const backdrop = async page => {
    await page.mouse.click(8, 8);
    await page.waitForTimeout(330);
  };
  const keep = page => tap(page, '#pop [data-act="pd-close"]');
  const discard = page => tap(page, '#pop [data-act="ask-ok"]');

  const { ctx, page } = await open();

  // ---- lançamento novo: limpo fecha direto; sujo pede confirmação (fora, ✕, voltar)
  await page.evaluate(() => txSheet(null, "expense"));
  await x(page);
  ok(!(await sheet(page)) && !(await dlg(page)), "clean new expense closes straight away on ✕");
  await page.evaluate(() => txSheet(null, "expense", "food"));
  await page.fill("#f-amt", "77");
  await page.fill("#f-note", "lunch");
  await backdrop(page);
  ok((await dlg(page)) === "Discard changes?" && (await sheet(page)), "dirty expense: backdrop asks first");
  await keep(page);
  ok(
    (await sheet(page)) && (await val(page, "#f-amt")) === "77" && (await val(page, "#f-note")) === "lunch",
    "Keep editing returns with everything typed"
  );
  await x(page);
  ok((await dlg(page)) === "Discard changes?", "dirty expense: ✕ asks first");
  await discard(page);
  ok(!(await sheet(page)), "Discard closes the sheet");

  await page.evaluate(() => txSheet(null, "income", "income"));
  await page.fill("#f-amt", "10");
  await page.keyboard.press("Escape");
  await page.waitForTimeout(330);
  ok((await dlg(page)) === "Discard changes?" && (await sheet(page)), "dirty income: Escape (back) asks first");
  await page.keyboard.press("Escape");
  await page.waitForTimeout(330);
  ok(!(await dlg(page)) && (await sheet(page)), "back on the question only closes it: still editing");
  ok((await page.evaluate(() => goBack())) === true && (await dlg(page)) === "Discard changes?", "Android back asks");
  await discard(page);
  ok(!(await sheet(page)), "Discard after back closes");

  // ---- salvar não pergunta
  await page.evaluate(() => txSheet(null, "expense", "food"));
  await page.fill("#f-amt", "12");
  await tap(page, '#sheet [data-act="tx-save"]');
  ok(
    !(await sheet(page)) && !(await dlg(page)) && (await page.evaluate(() => S.txns.some(t => t.amount === 12))),
    "saving a dirty form closes without asking"
  );

  // ---- edição: sem mexer fecha direto; mexer e desfazer a mexida volta a fechar direto
  await page.evaluate(() => txSheet("e1"));
  await x(page);
  ok(!(await sheet(page)) && !(await dlg(page)), "untouched edit closes straight away");
  await page.evaluate(() => txSheet("e1"));
  const before = await val(page, "#f-amt");
  await page.fill("#f-amt", "60");
  await backdrop(page);
  ok((await dlg(page)) === "Discard changes?", "edited entry: backdrop asks first");
  await keep(page);
  await page.fill("#f-amt", before);
  await x(page);
  ok(!(await sheet(page)) && !(await dlg(page)), "typing the original value back makes it clean again");

  // ---- transferência: padrões limpos, valor sujo
  await page.evaluate(() => trSheet());
  await x(page);
  ok(!(await sheet(page)) && !(await dlg(page)), "clean transfer (default accounts) closes straight away");
  await page.evaluate(() => trSheet());
  await page.fill("#f-amt", "30");
  await backdrop(page);
  ok((await dlg(page)) === "Discard changes?", "dirty transfer asks first");
  await discard(page);
  ok(!(await sheet(page)), "dirty transfer discarded");

  // ---- conta e cartão: criar/editar; padrões (tipo, moeda, ícone) não sujam
  await page.evaluate(() => accForm());
  await x(page);
  ok(!(await sheet(page)) && !(await dlg(page)), "clean new account (defaults) closes straight away");
  await page.evaluate(() => accForm());
  await page.fill("#f-name", "Nubank");
  await x(page);
  ok((await dlg(page)) === "Discard changes?", "dirty new account asks first");
  await keep(page);
  ok((await val(page, "#f-name")) === "Nubank", "Keep editing preserves the account name");
  await x(page);
  await discard(page);
  await page.evaluate(() => accForm("c")); // o cartão
  await page.fill("#f-open", "250");
  await page.keyboard.press("Escape");
  await page.waitForTimeout(330);
  ok((await dlg(page)) === "Discard changes?", "dirty card edit asks on back");
  await discard(page);
  ok(!(await sheet(page)), "dirty card edit discarded");

  // ---- saldo real da conta (sheet da conta): limpo direto, digitado pergunta
  await page.evaluate(() => accOpen("a"));
  await x(page);
  ok(!(await sheet(page)) && !(await dlg(page)), "account sheet untouched closes straight away");
  await page.evaluate(() => accOpen("a"));
  await page.fill("#f-actual", "900");
  await backdrop(page);
  ok((await dlg(page)) === "Discard changes?", "typed actual balance asks first");
  await discard(page);

  // ---- empréstimo local: criar; receber no sheet do empréstimo; editar lançamento (sheet2)
  await page.evaluate(() => loanForm("lend"));
  await x(page);
  ok(!(await sheet(page)) && !(await dlg(page)), "clean new loan closes straight away");
  await page.evaluate(() => loanForm("lend"));
  await page.fill("#f-person", "Bruno");
  await page.fill("#f-amt", "300");
  await x(page);
  ok((await dlg(page)) === "Discard changes?", "dirty new loan asks first");
  await keep(page);
  ok((await val(page, "#f-person")) === "Bruno" && (await val(page, "#f-amt")) === "300", "loan values preserved");
  await x(page);
  await discard(page);

  await page.evaluate(() => loanOpen("l1"));
  await x(page);
  ok(!(await sheet(page)) && !(await dlg(page)), "loan sheet with prefilled payment closes straight away");
  await page.evaluate(() => loanOpen("l1"));
  await page.fill("#f-amt", "80");
  await backdrop(page);
  ok((await dlg(page)) === "Discard changes?", "typed payment on the loan sheet asks first");
  await keep(page);
  await page.evaluate(() => loanDrawEdit("lt1"));
  ok(await sheet2(page), "editing the loan entry opens the second sheet");
  await page.fill("#ed-amt", "210");
  await backdrop(page);
  ok((await dlg(page)) === "Discard changes?" && (await sheet2(page)), "dirty loan entry edit asks first");
  await keep(page);
  ok((await val(page, "#ed-amt")) === "210", "Keep editing preserves the edited amount");
  await page.keyboard.press("Escape");
  await page.waitForTimeout(330);
  ok((await dlg(page)) === "Discard changes?", "back asks on the second sheet too");
  await discard(page);
  ok(!(await sheet2(page)) && (await sheet(page)), "discarding the edit returns to the loan sheet");
  await x(page); // o pagamento de 80 continua digitado no sheet de baixo
  ok((await dlg(page)) === "Discard changes?", "the payment typed underneath is still guarded");
  await discard(page);
  ok(!(await sheet(page)), "loan sheet discarded");

  // ---- Add categoria a partir do lançamento: a base sobrevive à ida e volta
  await page.evaluate(() => txSheet(null, "expense", "food"));
  await page.fill("#f-amt", "77");
  await tap(page, "#f-catchip");
  await tap(page, '#f-catgrid [data-act="f-cat-new"]');
  await page.fill("#f-cname", "Pets");
  await x(page);
  ok((await dlg(page)) === "Discard changes?", "dirty new category asks first");
  await keep(page);
  ok((await val(page, "#f-cname")) === "Pets", "category name preserved");
  await x(page);
  await discard(page);
  ok((await sheet(page)) && (await val(page, "#f-amt")) === "77", "discarding the category returns to the entry");
  await backdrop(page);
  ok((await dlg(page)) === "Discard changes?", "the entry is still dirty after the round trip");
  await discard(page);
  ok(!(await sheet(page)), "entry discarded after the round trip");

  // ---- ativo, categoria avulsa e planejamento
  await page.evaluate(() => assetForm());
  await page.fill("#f-aname", "Bike");
  await x(page);
  ok((await dlg(page)) === "Discard changes?", "dirty new asset asks first");
  await discard(page);
  await page.evaluate(() => catForm(null, "out"));
  await x(page);
  ok(!(await sheet(page)) && !(await dlg(page)), "clean new category closes straight away");
  await page.evaluate(() => capitalPlanForm());
  await x(page);
  ok(!(await sheet(page)) && !(await dlg(page)), "clean plan form (defaults) closes straight away");
  await page.evaluate(() => capitalPlanForm());
  await page.fill("#cp-title", "Aluguel");
  await backdrop(page);
  ok((await dlg(page)) === "Discard changes?", "dirty plan form asks first");
  await discard(page);

  // ---- contrato CapitalFlow: padrões/automáticos limpos, digitado pergunta
  await page.evaluate(() => sbOpenContractSheet());
  await x(page);
  ok(
    !(await sheet(page)) && !(await dlg(page)),
    "clean contract sheet (rate/count/dates prefilled) closes straight away"
  );
  await page.evaluate(() => sbOpenContractSheet());
  await page.fill("#cf-name", "Carlos");
  await page.fill("#cf-prin", "1000");
  await backdrop(page);
  ok((await dlg(page)) === "Discard changes?", "dirty contract sheet asks first");
  await keep(page);
  ok(
    (await val(page, "#cf-name")) === "Carlos" && (await val(page, "#cf-prin")) === "1000",
    "contract values preserved"
  );
  await x(page);
  await discard(page);
  ok(!(await sheet(page)), "contract sheet discarded");

  // ---- recebimento CapitalFlow: parcela/valor/data pré-preenchidos limpos, alterado pergunta
  await page.evaluate(() => {
    localStorage.setItem(
      "sc_supabase_session",
      JSON.stringify({ access_token: "test", expires_at: 4102444800, user: { id: "u1", email: "a@b.c" } })
    );
    const contract = {
      id: "uuid1",
      status: "ATIVO",
      isArchived: false,
      principal: 100,
      totalToReceive: 120,
      interestRate: 20,
      finePercent: 2,
      dailyInterestPercent: 1,
      policiesSnapshot: { interestRate: 20, finePercent: 2, dailyInterestPercent: 1 },
      capitalOnlyRecovery: false,
      interestFreeInstallment: false,
      acordoAtivoId: "",
      startDate: today(),
      nextDueDate: today(),
    };
    const inst = {
      id: "p1",
      loanId: "uuid1",
      number: 1,
      dueDate: today(),
      amount: 120,
      scheduledPrincipal: 100,
      scheduledInterest: 20,
      principalRemaining: 100,
      interestRemaining: 20,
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
    };
    localStorage.setItem("sc_cf_contratos", JSON.stringify({ v: 2, rows: [contract] }));
    localStorage.setItem("sc_cf_parcelas", JSON.stringify({ v: 2, rows: [inst] }));
    localStorage.setItem("sc_cf_acordos", JSON.stringify({ v: 2, rows: [] }));
    cfInvalidateMetaCache();
    S.loans.push({
      id: "cf-loan-uuid1",
      ts: 3,
      kind: "lend",
      person: "Dora",
      account: "a",
      date: today(),
      note: "",
      status: "open",
    });
    S.txns.push({
      id: "lt2",
      ts: 4,
      date: today(),
      type: "loan",
      dir: "out",
      loan: "cf-loan-uuid1",
      principal: true,
      amount: 100,
      onTop: 20,
      account: "a",
      note: "",
    });
    save();
    sbOpenReceiveSheet("cf-loan-uuid1");
  });
  await x(page);
  ok(
    !(await sheet(page)) && !(await dlg(page)),
    "clean receive sheet (installment/amount/date prefilled) closes straight away"
  );
  await page.evaluate(() => sbOpenReceiveSheet("cf-loan-uuid1"));
  const originalReceiptAmount = await page.inputValue("#rc-amt");
  await page.fill("#rc-amt", "60");
  await page.fill("#rc-amt", originalReceiptAmount);
  await x(page);
  ok(!(await sheet(page)) && !(await dlg(page)), "restoring receipt amount clears the dirty state");
  await page.evaluate(() => sbOpenReceiveSheet("cf-loan-uuid1"));
  await page.fill("#rc-amt", "60");
  await x(page);
  ok((await dlg(page)) === "Discard changes?", "changed receive amount asks first");
  await keep(page);
  ok((await val(page, "#rc-amt")) === "60", "receive amount preserved");
  await page.keyboard.press("Escape");
  await page.waitForTimeout(330);
  await discard(page);
  ok(!(await sheet(page)), "receive sheet discarded");

  // ---- prazo extra: limpo fecha direto, observação/switch sujam
  await page.evaluate(() => sbOpenExtraTermSheet("cf-loan-uuid1"));
  await x(page);
  ok(!(await sheet(page)) && !(await dlg(page)), "clean extra-term sheet closes straight away");
  await page.evaluate(() => sbOpenExtraTermSheet("cf-loan-uuid1"));
  await page.fill("#px-note", "cliente pediu prazo");
  await backdrop(page);
  ok((await dlg(page)) === "Discard changes?", "dirty extra-term sheet asks first");
  await keep(page);
  ok((await val(page, "#px-note")) === "cliente pediu prazo", "extra-term note preserved");
  await x(page);
  await discard(page);
  ok(!(await sheet(page)), "extra-term sheet discarded");

  // ---- criar conexão com IA: nome/escopos padrão limpos, alterado pergunta
  await page.evaluate(() => aiOpenCreate());
  await x(page);
  ok(!(await sheet(page)) && !(await dlg(page)), "clean AI connection form (defaults) closes straight away");
  await page.evaluate(() => aiOpenCreate());
  await page.fill("#ai-name", "Meu agente");
  await x(page);
  ok((await dlg(page)) === "Discard changes?", "dirty AI connection form asks first");
  await keep(page);
  ok((await val(page, "#ai-name")) === "Meu agente", "AI connection name preserved");
  await x(page);
  await discard(page);
  ok(!(await sheet(page)), "AI connection form discarded");
  // só o escopo (checkbox sem id), sem tocar no nome: também suja; voltar ao padrão limpa
  await page.evaluate(() => aiOpenCreate());
  await tap(page, '[data-ai-scope="money_direct"]');
  await backdrop(page);
  ok((await dlg(page)) === "Discard changes?" && (await sheet(page)), "toggling only an AI scope asks first");
  await keep(page);
  ok(
    (await page.evaluate(() => document.querySelector('[data-ai-scope="money_direct"]').checked)) === true,
    "Keep editing preserves the toggled scope"
  );
  await tap(page, '[data-ai-scope="money_direct"]');
  await x(page);
  ok(!(await sheet(page)) && !(await dlg(page)), "toggling the scope back to the default is clean again");

  // ---- navegar a partir de sheet sujo pergunta igual a fechar (Continuar fica, Descartar navega)
  await page.evaluate(() => accOpen("a"));
  await page.fill("#f-actual", "900");
  await tap(page, '#sheet [data-act="hist-acc"]');
  ok((await dlg(page)) === "Discard changes?" && (await sheet(page)), "History from a typed actual balance asks first");
  await keep(page);
  ok((await val(page, "#f-actual")) === "900", "Keep editing stays on the account sheet with the balance typed");
  await tap(page, '#sheet [data-act="acc-form"]');
  ok((await dlg(page)) === "Discard changes?", "Edit account from a typed actual balance asks first");
  await discard(page);
  ok((await sheet(page)) && (await val(page, "#f-name")) === "Bank", "Discard navigates to Edit account");
  await x(page);
  ok(!(await sheet(page)) && !(await dlg(page)), "untouched Edit account closes straight away");
  await page.evaluate(() => accOpen("a"));
  await page.fill("#f-actual", "900");
  await tap(page, '#sheet [data-act="acc-arch"]');
  ok((await dlg(page)) === "Discard changes?", "Archive from a typed actual balance asks first");
  await keep(page);
  ok((await val(page, "#f-actual")) === "900", "Keep editing cancels the archive, balance typed stays");
  await tap(page, '#sheet [data-act="hist-acc"]');
  await discard(page);
  ok(!(await sheet(page)) && (await page.evaluate(() => V.screen)) === "history", "Discard navigates to History");
  await page.evaluate(() => {
    V.screen = "home";
    render();
  });

  // Contrato sincronizado não possui formulário local: o recebimento abre
  // a janela oficial, que continua protegendo os valores digitados.
  await page.evaluate(() => loanOpen("cf-loan-uuid1"));
  ok(!(await page.$("#f-amt")), "synced loan has no local receipt field");
  await tap(page, '#sheet .card.out [data-act="cf-recv-open"]');
  await page.fill("#rc-amt", "80");
  await x(page);
  ok((await dlg(page)) === "Discard changes?", "official receipt from the loan detail is guarded");
  await keep(page);
  ok((await val(page, "#rc-amt")) === "80", "Keep editing preserves the official receipt amount");
  await x(page);
  await discard(page);
  await page.evaluate(() => loanOpen("cf-loan-uuid1"));
  await tap(page, '#sheet [data-act="cf-extra-open"]');
  ok(!!(await page.$("#px-until")) && !(await dlg(page)), "clean detail navigates directly to extra term");
  await x(page);
  ok(!(await sheet(page)) && !(await dlg(page)), "untouched extra-term sheet closes straight away");

  // mudar o vencimento redesenha a ficha: com pagamento digitado pergunta; limpo aplica direto
  const dueDay = await page.evaluate(() => addDays(today(), 7));
  await page.evaluate(() => loanOpen("l1"));
  await page.fill("#f-amt", "80");
  await tap(page, "#f-due2");
  await tap(page, '#pop [data-act="dp-day"][data-v="' + dueDay + '"]');
  ok((await dlg(page)) === "Discard changes?", "changing the due day over a typed payment asks first");
  await keep(page);
  ok(
    (await val(page, "#f-amt")) === "80" && (await page.evaluate(() => $("#f-due2").dataset.v)) === "",
    "Keep editing keeps the payment and the old due day"
  );
  await tap(page, "#f-due2");
  await tap(page, '#pop [data-act="dp-day"][data-v="' + dueDay + '"]');
  await discard(page);
  ok((await page.evaluate(() => $("#f-due2").dataset.v)) === dueDay, "Discard applies the new due day");
  await x(page);
  ok(!(await sheet(page)) && !(await dlg(page)), "loan sheet after the due change closes straight away");

  // ---- escolher "hoje" explicitamente não suja (o padrão já era hoje)
  await page.evaluate(() => txSheet(null, "expense", "food"));
  await tap(page, "#f-date");
  const yesterday = await page.evaluate(() => addDays(today(), -1));
  await tap(page, '#pop [data-act="dp-day"][data-v="' + yesterday + '"]');
  await backdrop(page);
  ok((await dlg(page)) === "Discard changes?", "picking yesterday dirties the entry");
  await keep(page);
  await tap(page, "#f-date");
  await tap(page, '#pop [data-act="dp-set"]'); // o botão "Today" do seletor
  await x(page);
  ok(!(await sheet(page)) && !(await dlg(page)), "picking Today explicitly is clean again");
  await ctx.close();

  // ---- pt-BR: os textos que o Sócrates pediu
  {
    const { ctx: ctx2, page: p2 } = await open({ uiLang: "pt-BR", locale: "pt-BR" });
    await p2.evaluate(() => txSheet(null, "expense", "food"));
    await p2.fill("#f-amt", "77");
    await backdrop(p2);
    const texts = await p2.evaluate(() => ({
      title: ($("#pop .dlg-t") || {}).textContent,
      btns: [...document.querySelectorAll("#pop .dlg-act button")].map(b => b.textContent),
    }));
    ok(
      texts.title === "Descartar alterações?" &&
        texts.btns.includes("Continuar editando") &&
        texts.btns.includes("Descartar"),
      "pt-BR dialog: " + JSON.stringify(texts)
    );
    await keep(p2);
    ok((await sheet(p2)) && (await val(p2, "#f-amt")) !== "", "pt-BR Keep editing preserves the amount");
    await ctx2.close();
  }

  ok(!errors.length, "no page errors" + (errors.length ? ": " + errors.join(" | ") : ""));
  await browser.close();
  process.exit(fails ? 1 : 0);
})();
