// Ordenar por maior saldo/crédito (Sócrates, 14/12/2026): contas da maior para a menor pelo saldo exibido e
// cartões do maior para o menor pelo crédito DISPONÍVEL exibido (meta `available`, nunca o limite total quando
// diferem; cartão sem meta sincronizada mostra 0 e ordena como 0). Vale no topo da Home (strip mista: contas
// primeiro, depois cartões, cada chip com tag Account/Card), nas abas Contas/Cartões da Home larga, nas listas
// completas de A pagar (contas, cartões em Faturas/Crédito/Comprometido e arquivados) e no cartão de conferência
// de saldo. Empate estável por nome; arquivado nunca lidera ativo. Só apresentação: S.accounts e saldos intactos.
// Número 58: a main vai até 56 e a PR #8 (atualização automática) já usa 57.
const { chromium, appUrl, launchOptions } = require("./harness");
let fails = 0;
const ok = (c, m) => {
  console.log((c ? "PASS " : "FAIL ") + m);
  if (!c) fails++;
};
const ACC_ORDER = ["acc-high", "acc-tie-a", "acc-tie-b", "acc-low", "acc-neg"];
const CARD_ORDER = ["card-avail", "card-tie-a", "card-tie-b", "card-biglimit", "card-nometa"];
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
        "arch-card": { limit: 100000, current: 1, future: 0, committed: 1, available: 99999 },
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
      (await ids(page, ".strip .acc[data-v]")).join() === ACC_ORDER.concat(CARD_ORDER).join(),
      "Home top strip: accounts by balance desc, then cards by available credit desc: " +
        (await ids(page, ".strip .acc[data-v]"))
    );
    const tags = await page.evaluate(() =>
      [...document.querySelectorAll(".strip .acc[data-v] .kindtag")].map(t => t.dataset.kind + ":" + t.textContent)
    );
    ok(
      tags.join() ===
        ACC_ORDER.map(() => "account:Account")
          .concat(CARD_ORDER.map(() => "card:Card"))
          .join(),
      "Home top strip: every chip tagged Account/Card: " + tags.join()
    );
    ok(
      (await page.evaluate(() => S.accounts.map(a => a.id).join())) === storedBefore &&
        (await page.evaluate(() => balances()["acc-high"])) === 900,
      "presentation only: stored account order and balances untouched"
    );

    /* balance-check card (mixed list at the top when due) follows the same order and tags */
    const check = await page.evaluate(() => {
      const box = document.createElement("div");
      box.innerHTML = checkCard(balances(), "USD");
      return {
        ids: [...box.querySelectorAll(".ckrow")].map(e => e.dataset.v),
        tags: [...box.querySelectorAll(".ckrow .kindtag")].map(t => t.textContent),
      };
    });
    ok(
      check.ids.join() === ACC_ORDER.concat(CARD_ORDER).join() &&
        check.tags.join() === "Account,Account,Account,Account,Account,Card,Card,Card,Card,Card",
      "balance-check card: same mixed order with tags: " + check.ids.join() + " / " + check.tags.join()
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
      shown.join("|").includes("900") && shown[0].includes("900") && shown[shown.length - 1].includes("0"),
      "Crédito tab shows the available figures the order follows: " + shown.join(" | ")
    );

    await page.evaluate(() => {
      V.showArchived = true;
      render();
    });
    const arch = await page.evaluate(() => ({
      ids: [...document.querySelectorAll('[data-src="arch"] .tx')].map(e => e.dataset.v),
      tags: [...document.querySelectorAll('[data-src="arch"] .kindtag')].map(t => t.dataset.kind + ":" + t.textContent),
    }));
    ok(
      arch.ids.join() === "arch-acc,arch-card" && arch.tags.join() === "account:Account,card:Card",
      "archived (mixed) stay in their own section, accounts then cards, tagged: " +
        arch.ids.join() +
        " / " +
        arch.tags.join()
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
      [...document.querySelectorAll(".strip .acc[data-v] .kindtag")].map(t => t.textContent)
    );
    ok(tags[0] === "Conta" && tags[tags.length - 1] === "Cartão", "pt-BR strip tags are Conta/Cartão: " + tags.join());
    await ctx.close();
  }

  ok(!errors.length, "no page errors: " + errors.join("; "));
  await browser.close();
  process.exit(fails ? 1 : 0);
})();
