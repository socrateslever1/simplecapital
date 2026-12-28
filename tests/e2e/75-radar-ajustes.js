// Ajustes do radar (23/12/2026, paridade CapitalFlow × SimpleCapital):
// folha automática ligável, checkboxes de bancos/apps na configuração da
// seção (notificações primeiro), persistência + histórico com estado após
// ignorar/sair, direção trocável, classificação de pagamento de fatura
// (folha oficial pré-preenchida, sem baixar de verdade) e recebimento de
// cliente pré-sugerido pelo nome do pagador (sem receber de verdade).
const { chromium, appUrl, launchOptions, outDir } = require("./harness");
outDir("75-radar-ajustes");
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
        window.__banksAsked = JSON.parse(banks);
        const selected = new Set(window.__banksAsked);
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
        settings: {
          cur: "BRL",
          remind: { daily: false, time: "21:00", dues: false, dueTime: "09:00", check: false },
        },
        accounts: [
          { id: "cf-acc-nu", name: "Nubank", type: "bank", currency: "BRL", opening: 3000 },
          { id: "cf-acc-br", name: "Bradesco", type: "bank", currency: "BRL", opening: 8000 },
          { id: "cf-card-br", name: "Bradesco final 5555", type: "card", currency: "BRL", opening: 0 },
        ],
        txns: [],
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
    localStorage.setItem(
      "__items",
      JSON.stringify([
        { bank: "bradesco", kind: "Pagamento", cents: 123456, merchant: "", cardLast4: "", at: now - 60000 },
        {
          bank: "nubank",
          kind: "Pix recebido",
          cents: 20000,
          merchant: "Marina Alves Prado",
          cardLast4: "",
          at: now - 120000,
        },
        { bank: "nubank", kind: "Pix recebido", cents: 3093, merchant: "Loja", cardLast4: "", at: now - 180000 },
      ])
    );
  });
  await page.reload();
  await settle(page);
  let text = await page.textContent("#sheet");
  ok(text.includes("Possíveis gastos e ganhos"), "folha automática ligada por padrão");
  await page.click('#sheet [data-act="bank-notif-auto-later"]');
  await settle(page);

  /* ---- caixa única: notificações primeiro, configuração depois ---- */
  await page.evaluate(() => openBankNotifInbox());
  await settle(page);
  text = await page.textContent("#sheet");
  ok(text.indexOf("Para conferir") < text.indexOf("Configuração das notificações"), "notificações primeiro");
  ok(!text.includes("Pendente") && !text.includes("Novo"), "sem selo NOVO/PENDENTE redundante");
  ok(
    (await page.locator('#sheet [data-act-change="bank-notif-source"]').count()) === 31,
    "checkboxes do catálogo amplo (31 fontes, item 37)"
  );
  ok(
    (await page.locator('#sheet [data-act="bank-notif-auto-toggle"][aria-checked="true"]').count()) === 1,
    "toggle da folha automática ligado"
  );

  /* ---- classificação de fatura: valor casa com a fatura do mesmo banco ---- */
  ok(text.includes("Fatura Bradesco"), "dica de pagamento de fatura na linha densa");
  await page.click('#sheet [data-act="bank-notif-launch"][data-v="0"]');
  await settle(page);
  ok(
    (await page.locator('#sheet [data-act="bank-notif-class-invoice"]').count()) === 1,
    "baixar fatura oferecido na janela única"
  );
  await page.click('#sheet [data-act="bank-notif-class-invoice"]');
  await settle(page);
  ok((await page.inputValue("#pg-amt")) === "1234.56", "folha de fatura com valor do aviso");
  ok(
    (await page.getAttribute('#sheet [data-act="cf-pay-acc"][data-v="cf-acc-br"]', "aria-pressed")) === "true",
    "conta do banco do aviso pré-selecionada p/ baixar"
  );
  ok((await page.evaluate(() => S.txns.length)) === 0, "abrir a baixa não cria despesa nem baixa sozinho");
  await page.evaluate(() => closeSheet());
  await settle(page);
  /* aviso maior que a fatura: valor limitado, mas com aviso visível */
  await page.evaluate(() => sbOpenPayInvoiceSheet("cf-card-br", { amount: 2000, dueMonth: "2027-01" }));
  await settle(page);
  ok((await page.inputValue("#pg-amt")) === "1234.56", "aviso maior que a fatura limita ao valor da fatura");
  ok(
    (await page.textContent("#pg-error")).includes("maior que a fatura"),
    "limite do aviso maior que a fatura é avisado, não silencioso"
  );
  await page.evaluate(() => closeSheet());
  await settle(page);

  /* ---- recebimento de cliente pré-sugerido pelo pagador ---- */
  await page.evaluate(() => openBankNotifInbox());
  await settle(page);
  text = await page.textContent("#sheet");
  ok(text.includes("Cliente: Marina Alves Prado"), "cliente pré-sugerido pelo nome do pagador");
  await page.click('#sheet [data-act="bank-notif-launch"][data-v="1"]');
  await settle(page);
  await settle(page);
  text = await page.textContent("#sheet");
  ok(text.includes("Marina Alves Prado") && text.includes("Modalidade"), "ferramentas do cliente na mesma folha");
  ok((await page.inputValue("#rc-amt")) === "200", "valor do Pix pré-preenchido no recebimento");
  ok(
    (await page.getAttribute('#sheet [data-act="cf-recv-dest"][data-v="nu"]', "aria-pressed")) === "true",
    "chip da conta destino (banco do aviso) marcado no recebimento"
  );
  ok((await page.evaluate(() => CF_RECV.destAcc)) === "nu", "destino pré-selecionado sem prefixo cf-acc-");
  await page.evaluate(() => closeSheet());
  await settle(page);

  /* ---- direção trocável: Pix que era pagamento ---- */
  await page.evaluate(() => openBankNotifInbox());
  await settle(page);
  await page.click('#sheet [data-act="bank-notif-launch"][data-v="2"]');
  await settle(page);
  await page.click('#sheet [data-act="bank-notif-dir"][data-v="out"]');
  await settle(page);
  ok((await page.inputValue("#f-amt")) === "30.93", "lançamento invertido abre com o valor");
  ok((await page.evaluate(() => F && F.type)) === "expense", "direção invertida vira pagamento (despesa), não receita");
  await page.evaluate(() => closeSheet());
  await settle(page);

  /* ---- ignorar não apaga: histórico com estado, lançar depois ---- */
  await page.evaluate(() => openBankNotifInbox());
  await settle(page);
  await page.click('#sheet [data-act="bank-notif-ignore"][data-v="2"]');
  await settle(page);
  text = await page.textContent("#sheet");
  ok(text.includes("Histórico de notificações"), "histórico consultável na caixa");
  ok(text.includes("Ignorada"), "estado ignorada registrado");
  /* bandeja esvazia (saiu do app): o histórico continua lá */
  await page.evaluate(() => localStorage.setItem("__items", "[]"));
  await page.reload();
  await settle(page);
  ok(
    (await page.evaluate(() => document.querySelector("#sheet").innerHTML)) === "",
    "sem pendente novo, folha automática não abre"
  );
  await page.evaluate(() => openBankNotifInbox());
  await settle(page);
  text = await page.textContent("#sheet");
  ok(text.includes("Marina Alves Prado") && text.includes("Ignorada"), "notificações persistem após sair da bandeja");
  ok((await page.locator('#sheet [data-act="bank-notif-launch"]').count()) >= 3, "histórico permite lançar depois");

  /* ---- pendentes primeiro, mesmo com a bandeja em outra ordem ---- */
  await page.evaluate(() => {
    const hist = Object.values(JSON.parse(localStorage.getItem("sc_bank_notif_history") || "{}"));
    /* bandeja devolve a tratada (Loja) primeiro e as pendentes depois */
    const items = hist.map(e => e.item).sort((a, b) => (a.merchant === "Loja" ? -1 : b.merchant === "Loja" ? 1 : 0));
    localStorage.setItem("__items", JSON.stringify(items));
  });
  await page.evaluate(() => openBankNotifInbox());
  await settle(page);
  ok(
    JSON.stringify(await page.evaluate(() => BANK_NOTIF_ITEMS.map(i => bankNotifState(bankNotifKey(i))))) ===
      JSON.stringify(["pending", "pending", "ignored"]),
    "pendentes primeiro na caixa, independente da ordem da bandeja"
  );

  /* ---- idempotência: confirmada não baixa/recebe de novo; descartar preserva ---- */
  await page.evaluate(() => {
    const map = JSON.parse(localStorage.getItem("sc_bank_notif_handled") || "{}");
    for (const item of BANK_NOTIF_ITEMS) {
      const key = bankNotifKey(item);
      if (item.bank === "bradesco") map[key] = { at: Date.now(), how: "invoice" };
      else if (item.merchant === "Marina Alves Prado") map[key] = { at: Date.now(), how: "client" };
      else map[key] = { at: Date.now(), how: "linked", txId: "tx-vinculada" };
    }
    localStorage.setItem("sc_bank_notif_handled", JSON.stringify(map));
  });
  await page.evaluate(() => openBankNotifInbox());
  await settle(page);
  text = await page.textContent("#sheet");
  ok(text.includes("Confirmada"), "estado confirmada no histórico");
  /* tratadas moram no histórico recolhido: abrir e tocar na linha da fatura */
  await page.evaluate(() => {
    document.querySelector("#sheet details.bn-history").open = true;
    const inv = BANK_NOTIF_ITEMS.findIndex(i => i.bank === "bradesco");
    document.querySelector('#sheet [data-act="bank-notif-launch"][data-v="' + inv + '"]').click();
  });
  await settle(page);
  ok(
    (await page.locator('#sheet [data-act="bank-notif-class-invoice"]').count()) === 0,
    "fatura já baixada não oferece baixar de novo"
  );
  await page.evaluate(() => closeSheet());
  await settle(page);
  await page.evaluate(() => openBankNotifInbox());
  await settle(page);
  await page.evaluate(() => {
    document.querySelector("#sheet details.bn-history").open = true;
    const cli = BANK_NOTIF_ITEMS.findIndex(i => i.merchant === "Marina Alves Prado");
    document.querySelector('#sheet [data-act="bank-notif-launch"][data-v="' + cli + '"]').click();
  });
  await settle(page);
  ok(
    (await page.locator('#sheet [data-act="bank-notif-mode"][data-v="client"]').count()) === 0,
    "cliente já recebido não oferece receber de novo"
  );
  await page.evaluate(() => closeSheet());
  await settle(page);
  await page.evaluate(() => openBankNotifInbox());
  await settle(page);
  ok(
    (await page.locator('#sheet [data-act="bank-notif-ignore"]').count()) === 0,
    "tratada não oferece descartar por cima do estado"
  );
  const preserved = await page.evaluate(() => {
    const idx = BANK_NOTIF_ITEMS.findIndex(i => i.merchant === "Loja");
    const inv = BANK_NOTIF_ITEMS.findIndex(i => i.bank === "bradesco");
    const cli = BANK_NOTIF_ITEMS.findIndex(i => i.merchant === "Marina Alves Prado");
    bankNotifIgnore(idx); // descartar vinculada não falsifica o estado
    bankNotifIgnore(inv);
    bankNotifPayInvoiceItem(BANK_NOTIF_ITEMS[inv]); // guardas das próprias ações, não só dos botões
    bankNotifReceiveClientItem(BANK_NOTIF_ITEMS[cli]);
    return {
      linked: bankNotifHandledInfo(bankNotifKey(BANK_NOTIF_ITEMS[idx])),
      invoice: bankNotifHandledInfo(bankNotifKey(BANK_NOTIF_ITEMS[inv])),
      sheet: document.querySelector("#sheet").textContent.includes("Histórico de notificações"),
      paySheet: !!document.querySelector("#pg-amt"),
      recvSheet: !!document.querySelector("#rc-amt"),
    };
  });
  ok(
    preserved.linked.how === "linked" && preserved.linked.txId === "tx-vinculada",
    "descartar vinculada preserva how/txId"
  );
  ok(preserved.invoice.how === "invoice", "descartar confirmada preserva o estado real");
  ok(preserved.sheet && !preserved.paySheet && !preserved.recvSheet, "ações confirmadas não reabrem baixa/recebimento");

  /* ---- fonte desmarcada some também do histórico (bandeja vazia) ---- */
  await page.evaluate(() => localStorage.setItem("__items", "[]"));
  await page.evaluate(() => openBankNotifInbox());
  await settle(page);
  ok((await page.textContent("#sheet")).includes("Marina Alves Prado"), "histórico visível com a fonte marcada");
  await page.click("#sheet .bn-config > summary");
  await page.uncheck('#sheet [data-act-change="bank-notif-source"][data-v="nubank"]');
  await settle(page);
  text = await page.textContent("#sheet");
  ok(!text.includes("Marina Alves Prado"), "fonte desmarcada some do histórico, não só da bandeja");
  ok(text.includes("Bradesco"), "outras fontes do histórico continuam listadas");
  await page.click("#sheet .bn-config > summary");
  await page.check('#sheet [data-act-change="bank-notif-source"][data-v="nubank"]');
  await settle(page);
  ok((await page.textContent("#sheet")).includes("Marina Alves Prado"), "remarcar a fonte traz o histórico de volta");

  /* ---- pendente antigo não sobe sozinho; fica na caixa ---- */
  await page.evaluate(() => {
    localStorage.setItem(
      "__items",
      JSON.stringify([
        {
          bank: "c6",
          kind: "Pix recebido",
          cents: 1111,
          merchant: "Pagador Antigo",
          cardLast4: "",
          at: Date.now() - 8 * 86400000,
        },
      ])
    );
  });
  await page.reload();
  await settle(page);
  ok(
    (await page.evaluate(() => document.querySelector("#sheet").innerHTML)) === "",
    "pendente com mais de 7 dias não sobe sozinho na folha automática"
  );
  await page.evaluate(() => openBankNotifInbox());
  await settle(page);
  ok((await page.textContent("#sheet")).includes("Pagador Antigo"), "pendente antigo continua na caixa/histórico");

  /* ---- folha automática desligável + fonte desmarcada ---- */
  await page.click("#sheet .bn-config > summary");
  await page.click('#sheet [data-act="bank-notif-auto-toggle"]');
  await settle(page);
  ok((await page.evaluate(() => S.settings.bankNotifAuto)) === false, "folha automática desligada nas configurações");
  await page.evaluate(() => {
    const items = JSON.parse(localStorage.getItem("__items") || "[]");
    items.push({ bank: "uber", kind: "Corrida", cents: 1500, merchant: "", cardLast4: "", at: Date.now() });
    localStorage.setItem("__items", JSON.stringify(items));
  });
  await page.reload();
  await settle(page);
  ok(
    (await page.evaluate(() => document.querySelector("#sheet").innerHTML)) === "",
    "desligada, sugestão nova não sobe sozinha"
  );
  await page.evaluate(() => openBankNotifInbox());
  await settle(page);
  await page.click("#sheet .bn-config > summary");
  await page.uncheck('#sheet [data-act-change="bank-notif-source"][data-v="uber"]');
  await settle(page);
  const asked = await page.evaluate(() => window.__banksAsked);
  ok(!asked.includes("uber") && asked.includes("nubank"), "fonte desmarcada sai da consulta");
  ok(!(await page.textContent("#sheet")).includes("Corrida"), "linha da fonte desmarcada desaparece da caixa");
  ok(errors.length === 0, "sem erros de página: " + JSON.stringify(errors));
  await browser.close();
  console.log(fails ? fails + " FAILED" : "ALL PASSED");
  process.exit(fails ? 1 : 0);
})().catch(error => {
  console.error(error);
  process.exit(1);
});
