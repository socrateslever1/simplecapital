// Ordenar por maior saldo/crédito (Sócrates, 14/12/2026 + complemento no vídeo da tela inicial): onde contas e
// cartões se misturam (strip do topo da Home, conferência de saldo, arquivados) a ordem é pelo MAIOR VALOR
// primeiro, misturada — saldo da conta × crédito DISPONÍVEL do cartão (meta `available`, nunca o limite total
// quando diferem; cartão sem meta sincronizada mostra "—" (desconhecido ≠ R$ 0,00) e ordena depois dos valores conhecidos) — e o chip/linha do cartão exibe esse
// disponível (não o saldo/fatura), com tag Account/Card diferenciando, para a ordem bater com o número visível.
// Nas listas só de contas vale o saldo; só de cartões (abas Contas/Cartões da Home larga, Faturas/Crédito/
// Comprometido em A pagar), o disponível. Empate estável por nome; arquivado é a primeira chave global (por
// último mesmo misturado, por maior que seja o valor). Só apresentação: S.accounts e saldos intactos.
// Número 58: a main vai até 56 e a PR #8 (atualização automática) já usa 57.
const { chromium, appUrl, launchOptions } = require("./harness");
let fails = 0;
const ok = (c, m) => {
  console.log((c ? "PASS " : "FAIL ") + m);
  if (!c) fails++;
};
const ACC_ORDER = ["acc-high", "acc-tie-a", "acc-tie-b", "acc-low", "acc-neg"];
const CARD_ORDER = ["card-avail", "card-tie-a", "card-tie-b", "card-biglimit", "card-nometa"];
/* mixed by the displayed figure: 900 card (Credito Livre, name tie-break) = 900 account, 500s, 300 cards, 200
   card, 100 account, -50 account, then the card with no synced meta (unknown available: "—", never 0.00) */
const MIXED_ORDER = [
  "card-avail",
  "acc-high",
  "acc-tie-a",
  "acc-tie-b",
  "card-tie-a",
  "card-tie-b",
  "card-biglimit",
  "acc-low",
  "acc-neg",
  "card-nometa",
];
const MIXED_FIGURES = ["900.00", "900.00", "500.00", "500.00", "300.00", "300.00", "200.00", "100.00", "50.00", "—"];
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
      const add = (id, name, type, opening, archived) =>
        S.accounts.push({ id, name, type, currency: "USD", opening, archived: !!archived });
      /* insertion order scrambled on purpose: display order must come from the figures, not from storage */
      add("card-biglimit", "Limite Alto", "card", -800);
      add("acc-low", "Beta", "bank", 100);
      add("acc-tie-b", "Bravo", "cash", 500);
      add("card-tie-b", "Cartao Bravo", "card", -50);
      add("acc-high", "Zulu", "bank", 900);
      add("arch-acc", "Arquivada Rica", "bank", 99999, true);
      add("card-avail", "Credito Livre", "card", -100);
      add("acc-tie-a", "Alpha", "wallet", 500);
      add("card-nometa", "Sem Meta", "card", -10);
      add("acc-neg", "Negativa", "bank", -50);
      add("card-tie-a", "Cartao Alpha", "card", -50);
      add("arch-card", "Cartao Arquivado", "card", -1, true);
      /* available is the displayed credit: Limite Alto has 10x the limit of Credito Livre but less available */
      sbSaveCardMeta({
        "card-biglimit": { limit: 10000, current: 800, future: 9000, committed: 9800, available: 200 },
        "card-avail": { limit: 1000, current: 100, future: 0, committed: 100, available: 900 },
        "card-tie-a": { limit: 400, current: 50, future: 50, committed: 100, available: 300 },
        "card-tie-b": { limit: 400, current: 50, future: 50, committed: 100, available: 300 },
        "arch-card": { limit: 100001, current: 1, future: 0, committed: 1, available: 100000 },
      });
      save();
      V.screen = "home";
      render();
    });
    return { ctx, page };
  };
  const ids = (page, sel) => page.evaluate(s => [...document.querySelectorAll(s)].map(e => e.dataset.v), sel);

  {
    const { ctx, page } = await open();
    const storedBefore = await page.evaluate(() => S.accounts.map(a => a.id).join());
    ok(
      (await ids(page, ".strip .acc[data-v]")).join() === MIXED_ORDER.join(),
      "Home top strip: accounts and cards mixed by largest displayed value first: " +
        (await ids(page, ".strip .acc[data-v]"))
    );
    const chips = await page.evaluate(() =>
      [...document.querySelectorAll(".strip .acc[data-v]")].map(c => ({
        id: c.dataset.v,
        tag: c.querySelector(".kindtag").dataset.kind + ":" + c.querySelector(".kindtag").getAttribute("aria-label"),
        fig: (c.querySelector(".acc-figure").textContent.match(/[\d,]+\.\d{2}|—/) || [""])[0],
      }))
    );
    ok(
      chips.map(c => c.tag).join() ===
        "card:Card,account:Account,account:Account,account:Account,card:Card,card:Card,card:Card,account:Account,account:Account,card:Card",
      "Home top strip: every chip tagged Account/Card, interleaved with the mixed order: " +
        chips.map(c => c.tag).join()
    );
    ok(
      chips.map(c => c.fig).join() === MIXED_FIGURES.join(),
      "Home top strip: visible figures descend with the order (card = available credit, not its bill): " +
        chips.map(c => c.id + "=" + c.fig).join()
    );
    ok(
      (await page.evaluate(() => S.accounts.map(a => a.id).join())) === storedBefore &&
        (await page.evaluate(() => balances()["acc-high"])) === 900,
      "presentation only: stored account order and balances untouched"
    );

    /* balance-check card (mixed list at the top when due) follows the same mixed order, tags and figures */
    const check = await page.evaluate(() => {
      const box = document.createElement("div");
      box.innerHTML = checkCard(balances(), "USD");
      return {
        ids: [...box.querySelectorAll(".ckrow")].map(e => e.dataset.v),
        tags: [...box.querySelectorAll(".ckrow")].map(r => {
          const t = r.querySelector(".kindtag");
          return t ? t.getAttribute("aria-label") + ":" + JSON.stringify(t.textContent.trim()) : "";
        }),
        figs: [...box.querySelectorAll(".ckrow .ckv b")].map(e => (e.textContent.match(/[\d,]+\.\d{2}|—/) || [""])[0]),
      };
    });
    ok(
      check.ids.join() === MIXED_ORDER.join() &&
        check.tags.join() ===
          'Card:"",Account:"",Account:"",Account:"",Card:"",Card:"",Card:"",Account:"",Account:"",Card:""' &&
        check.figs.join() === MIXED_FIGURES.join(),
      "balance-check card: same mixed order, Conta/Cartão tag on every row, available-credit figures: " +
        check.ids.join() +
        " / " +
        check.tags.join() +
        " / " +
        check.figs.join()
    );
    /* archived is the first key globally: even in one mixed list with actives, the rich archived pair comes last
       (and between themselves, by value: the card's 100000 available beats the account's 99999 balance) */
    const all = await page.evaluate(() => sortMixedAccounts(S.accounts.slice(), balances()).map(a => a.id));
    ok(
      all.join() === MIXED_ORDER.concat(["arch-card", "arch-acc"]).join(),
      "mixed comparator: archived last however large, archived pair mixed by value: " + all.join()
    );

    await page.evaluate(() => {
      V.screen = "liabs";
      render();
    });
    ok(
      (await ids(page, '[data-src="acc"] .tx')).join() === ACC_ORDER.join(),
      "Liabs accounts list by balance desc (tie by name, negative last, archived absent): " +
        (await ids(page, '[data-src="acc"] .tx'))
    );
    for (const sub of ["faturas", "credito", "futuro"]) {
      await page.evaluate(s => {
        V.cardSub = s;
        render();
      }, sub);
      ok(
        (await ids(page, '[data-src="cards"] .tx')).join() === CARD_ORDER.join(),
        "Liabs cards (" +
          sub +
          ") by available credit desc, not by limit/bill: " +
          (await ids(page, '[data-src="cards"] .tx'))
      );
    }
    const shown = await page.evaluate(() => {
      V.cardSub = "credito";
      render();
      return [...document.querySelectorAll('[data-src="cards"] .tx .a')].map(e => e.textContent.trim());
    });
    ok(
      shown.join("|").includes("900") && shown[0].includes("900") && shown[shown.length - 1].trim() === "—",
      "Crédito tab shows the available figures the order follows: " + shown.join(" | ")
    );

    await page.evaluate(() => {
      V.showArchived = true;
      render();
    });
    const arch = await page.evaluate(() => ({
      ids: [...document.querySelectorAll('[data-src="arch"] .tx')].map(e => e.dataset.v),
      tags: [...document.querySelectorAll('[data-src="arch"] .kindtag')].map(
        t => t.dataset.kind + ":" + t.getAttribute("aria-label")
      ),
      figs: [...document.querySelectorAll('[data-src="arch"] .tx .a')].map(
        e => (e.textContent.match(/[\d,]+\.\d{2}/) || [""])[0]
      ),
    }));
    ok(
      arch.ids.join() === "arch-card,arch-acc" &&
        arch.tags.join() === "card:Card,account:Account" &&
        arch.figs.join() === "100,000.00,99,999.00",
      "archived (mixed) stay in their own section, mixed by value with the card showing available credit, tagged: " +
        arch.ids.join() +
        " / " +
        arch.tags.join() +
        " / " +
        arch.figs.join()
    );
    await ctx.close();
  }

  /* wide Home: Contas tab by balance, Cartões tab by available credit */
  {
    const { ctx, page } = await open({ viewport: { width: 1100, height: 800 } });
    await page.evaluate(() => {
      V.screen = "home";
      V.sideTab = "accounts";
      render();
    });
    ok(
      (await ids(page, '[data-src="home"] .tx')).join() === ACC_ORDER.join(),
      "wide Home accounts tab by balance desc: " + (await ids(page, '[data-src="home"] .tx'))
    );
    await page.evaluate(() => {
      V.sideTab = "cards";
      render();
    });
    ok(
      (await ids(page, '[data-src="cards"] .tx')).join() === CARD_ORDER.join(),
      "wide Home cards tab by available credit desc: " + (await ids(page, '[data-src="cards"] .tx'))
    );
    await ctx.close();
  }

  /* pt-BR tags read Conta/Cartão */
  {
    const { ctx, page } = await open({ locale: "pt-BR", uiLang: "pt-BR" });
    const tags = await page.evaluate(() =>
      [...document.querySelectorAll(".strip .acc[data-v] .kindtag")].map(
        t => t.dataset.kind + ":" + t.getAttribute("aria-label") + ":" + JSON.stringify(t.textContent.trim())
      )
    );
    ok(
      tags.join() ===
        'card:Cartão:"",account:Conta:"",account:Conta:"",account:Conta:"",card:Cartão:"",card:Cartão:"",card:Cartão:"",account:Conta:"",account:Conta:"",card:Cartão:""',
      "pt-BR strip tags are icon-only (no Conta/Cartão text squeezing the chip), aria-label names the kind: " +
        tags.join()
    );
    /* the label carries its icon (wallet × card) and stays one line inside the top chips */
    const iconTags = await page.evaluate(() =>
      [...document.querySelectorAll(".strip .acc[data-v] .kindtag")].map(t => ({
        kind: t.dataset.kind,
        icon: !!t.querySelector("svg.ic"),
        label: t.getAttribute("aria-label"),
        oneLine: t.scrollHeight <= t.clientHeight + 1 && t.getBoundingClientRect().height <= 32,
      }))
    );
    ok(
      iconTags.length === 10 && iconTags.every(t => t.icon && t.oneLine),
      "every strip tag has its icon on one line: " + JSON.stringify(iconTags)
    );
    ok(
      iconTags.filter(t => t.kind === "card").every(t => t.label === "Cartão") &&
        iconTags.filter(t => t.kind === "account").every(t => t.label === "Conta"),
      "aria-label names the kind for screen readers, not just the drawing"
    );
    await ctx.close();
  }

  /* Bradesco (19/12): fatura R$ 3.740,20, disponível R$ 2.650,70 no CapitalFlow; na folha aparecia
     R$ 0,00. Com meta, folha e topo mostram o disponível; sem meta, "— Sincronizando…", nunca zero;
     meta chegando com a folha aberta re-renderiza; zerada sem movimento fora; sem "("; sem nada
     pra conferir a folha nem abre. */
  {
    const { ctx, page } = await open({ locale: "pt-BR", uiLang: "pt-BR" });
    const setup = withMeta =>
      page.evaluate(wm => {
        S = blank();
        S.settings.cur = "BRL";
        S.settings.remind.check = true;
        S.settings.remind.checkTime = "00:00";
        S.accounts.push(
          { id: "cf-card-bradesco", name: "Bradesco", type: "card", currency: "BRL", opening: -3740.2 },
          { id: "acc-bmg", name: "BMG", type: "bank", currency: "BRL", opening: 7.71 },
          { id: "acc-dormant-zero", name: "Zerada Parada", type: "bank", currency: "BRL", opening: 0 },
          { id: "acc-recent-zero", name: "Zerada Recente", type: "bank", currency: "BRL", opening: 0 }
        );
        S.txns.push({
          id: "t1",
          type: "expense",
          amount: 10,
          account: "acc-recent-zero",
          date: today(),
          ts: Date.now(),
        });
        sbSaveCardMeta(
          wm
            ? {
                "cf-card-bradesco": {
                  limit: 10000,
                  current: 3740.2,
                  future: 3608.5,
                  committed: 7348.7,
                  available: 2650.7,
                },
              }
            : {}
        );
        save();
        V.screen = "home";
        render();
      }, withMeta);
    const sheetRows = () =>
      page.evaluate(() =>
        [...document.querySelectorAll("#sheet .ckrow")].map(r => ({
          id: r.dataset.v,
          text: r.textContent.replace(/\s+/g, " ").trim(),
        }))
      );
    await setup(false);
    ok(await page.evaluate(() => maybeOpenBalanceCheck()), "Bradesco sem meta: folha abre (há o que conferir)");
    let rows = await sheetRows();
    const brad = rows.find(r => r.id === "cf-card-bradesco");
    ok(
      !!brad && brad.text.includes("—") && brad.text.includes("Sincronizando") && !/0,00/.test(brad.text),
      "Bradesco sem meta: mostra — Sincronizando…, nunca R$ 0,00: " + (brad && brad.text)
    );
    ok(
      !rows.some(r => r.id === "acc-dormant-zero") && rows.some(r => r.id === "acc-recent-zero"),
      "zerada sem movimento fora da folha; zerada com movimento recente dentro: " + rows.map(r => r.id).join()
    );
    ok(!rows.some(r => r.text.includes("(")), "nenhuma linha com ( sobrando: " + rows.map(r => r.text).join(" | "));
    /* meta chega com a folha aberta: re-renderiza igual ao topo */
    await page.evaluate(() => {
      sbSaveCardMeta({
        "cf-card-bradesco": { limit: 10000, current: 3740.2, future: 3608.5, committed: 7348.7, available: 2650.7 },
      });
      render();
    });
    rows = await sheetRows();
    const topFig = await page.evaluate(() => {
      const chip = document.querySelector('.strip .acc[data-v="cf-card-bradesco"] .acc-figure');
      return chip ? chip.textContent.trim() : "";
    });
    ok(
      rows[0].id === "cf-card-bradesco" && /2\.650,70/.test(rows[0].text) && /2\.650,70/.test(topFig),
      "Bradesco com meta: folha e topo mostram o disponível do CapitalFlow (R$ 2.650,70), maior primeiro: " +
        rows[0].text +
        " / topo " +
        topFig
    );
    await page.evaluate(() => closeBalanceCheck(true));
    /* nada pra conferir: só zerada parada -> folha não abre */
    await page.evaluate(() => {
      S = blank();
      S.settings.cur = "BRL";
      S.settings.remind.check = true;
      S.settings.remind.checkTime = "00:00";
      S.accounts.push({ id: "acc-z", name: "Zerada", type: "bank", currency: "BRL", opening: 0 });
      sbSaveCardMeta({});
      save();
      V.screen = "home";
      render();
    });
    ok(
      !(await page.evaluate(() => maybeOpenBalanceCheck())) &&
        !(await page.evaluate(() => !!document.querySelector("#sheet .ckrow"))),
      "sem nada pra conferir, a folha nem abre"
    );
    await ctx.close();
  }

  /* Bradesco causa raiz (19/12, aparelho atualizado e ainda R$ 0,00): o available era soma
     ingênua de parcelas — fatura fechada por override (jan/2027 R$ 3.740,20) + compras absorvidas
     do mesmo mês + futuro R$ 3.609,10 passava do limite de R$ 10.000 e zerava o disponível.
     A posição tem que ser a do CapitalFlow (getCardCreditPosition): ciclos efetivos +
     initial_future − compras fora do limite. Usado R$ 7.349,30, disponível R$ 2.650,70. */
  {
    const { ctx, page } = await open({ locale: "pt-BR", uiLang: "pt-BR" });
    const pos = await page.evaluate(() => {
      const ex = (id, extra) =>
        Object.assign({ id, card_id: "bradesco", status: "PENDING", entry_type: "PURCHASE" }, extra);
      const inst = (id, expense_id, amount, due_month, extra) =>
        Object.assign({ id, expense_id, amount, paid_amount: 0, due_month, status: "PENDING" }, extra);
      const expenses = [
        ex("ov-jan", { entry_type: "INVOICE_OVERRIDE", invoice_due_month: "2027-01-01" }),
        ex("abs1"),
        ex("abs2"), // compras absorvidas pela fatura fechada de jan
        ex("fut1"),
        ex("fut2"),
        ex("fora", { affects_limit: false }), // não consome limite (regra do CF)
      ];
      const installments = [
        inst("i-ov", "ov-jan", 3740.2, "2027-01-01"),
        inst("i-a1", "abs1", 2000, "2027-01-01"),
        inst("i-a2", "abs2", 1740.2, "2027-01-01"),
        inst("i-f1", "fut1", 2500, "2027-02-01"),
        inst("i-f2", "fut2", 1109.1, "2027-03-01"),
        inst("i-fora", "fora", 500, "2027-02-01"),
      ];
      return sbCardCreditPosition(
        { id: "bradesco", credit_limit: 10000, closing_day: 20, due_day: 28, initial_future_installments_balance: 0 },
        expenses,
        installments
      );
    });
    ok(
      pos.current === 3740.2 && pos.committed === 7349.3 && pos.available === 2650.7 && pos.future === 3609.1,
      "Bradesco posição de crédito = CapitalFlow (fatura 3.740,20, usado 7.349,30, disponível 2.650,70), sem double-count do override: " +
        JSON.stringify(pos)
    );
    await ctx.close();
  }

  ok(!errors.length, "no page errors: " + errors.join("; "));
  await browser.close();
  process.exit(fails ? 1 : 0);
})();
