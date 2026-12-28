// Radar denso (25/12/2026, paridade CF 1.0.1125; print do Sócrates com 7
// itens: "ainda estou achando bem fraca essa tela"): linha compacta de 56px
// por item, fonte uma vez só, agrupado por dia civil de Manaus
// (Hoje/Ontem/data) com contagem e total líquido, tocar na linha abre a
// janela única de conferência, vincular/ignorar secundárias de 48px,
// histórico e folha automática no mesmo padrão (folha sem agrupar, com
// data + hora). Nenhuma baixa/lançamento real: só abrir e conferir.
const { chromium, appUrl, launchOptions, outDir } = require("./harness");
outDir("78-radar-denso");
let fails = 0;
const ok = (c, m) => {
  console.log((c ? "PASS " : "FAIL ") + m);
  if (!c) fails++;
};
const settle = page => page.waitForTimeout(300);

(async () => {
  const browser = await chromium.launch(launchOptions);
  const ctx = await browser.newContext({ viewport: { width: 393, height: 800 }, locale: "pt-BR", uiLang: "pt-BR" });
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
    const h = 3600000;
    localStorage.setItem(
      "simplecapital:v1",
      JSON.stringify({
        v: 8,
        settings: {
          cur: "BRL",
          bankNotifAuto: false,
          remind: { daily: false, time: "21:00", dues: false, dueTime: "09:00", check: false },
        },
        accounts: [{ id: "cf-acc-nu", name: "Nubank", type: "bank", currency: "BRL", opening: 3000 }],
        txns: [],
        loans: [],
        plans: [],
        assets: [],
      })
    );
    const items = [
      { bank: "recargapay", kind: "Pagamento", cents: 4590, merchant: "RecargaPay", cardLast4: "", at: now - 0.5 * h },
      {
        bank: "nubank",
        kind: "Pix recebido",
        cents: 20000,
        merchant: "Marina Alves Prado",
        cardLast4: "",
        at: now - 1 * h,
      },
      { bank: "uber", kind: "Corrida", cents: 1875, merchant: "", cardLast4: "", at: now - 20 * h },
      {
        bank: "bradesco",
        kind: "Compra",
        cents: 8420,
        merchant: "Farmácia Exemplo",
        cardLast4: "1234",
        at: now - 22 * h,
      },
      { bank: "99pay", kind: "Pagamento", cents: 3000, merchant: "Padaria Exemplo", cardLast4: "", at: now - 44 * h },
      {
        bank: "inter",
        kind: "Pix recebido",
        cents: 15000,
        merchant: "Cliente Exemplo",
        cardLast4: "",
        at: now - 46 * h,
      },
      {
        bank: "samsungpay",
        kind: "Compra",
        cents: 12999,
        merchant: "Mercado Exemplo",
        cardLast4: "5555",
        at: now - 68 * h,
      },
    ];
    localStorage.setItem("__items", JSON.stringify(items));
  });
  await page.reload();
  await settle(page);
  await page.evaluate(() => openBankNotifInbox());
  await settle(page);

  const view = await page.evaluate(() => {
    const rows = [...document.querySelectorAll("#sheet .bn-row")];
    return {
      groups: [...document.querySelectorAll("#sheet .bn-day")].map(g => g.textContent.replace(/\s+/g, " ").trim()),
      heights: rows.map(r => Math.round(r.getBoundingClientRect().height)),
      visible: rows.filter(r => {
        const b = r.getBoundingClientRect();
        return b.top >= 0 && b.bottom <= innerHeight;
      }).length,
      firstTitle: rows[0].querySelector(".bn-name").textContent,
      firstDetail: rows[0].querySelector(".bn-detail").textContent,
      launchBtns: document.querySelectorAll('#sheet [data-act="bank-notif-launch"]').length,
      giantBtns: document.querySelectorAll(
        '#sheet [data-act="bank-notif-invoice"], #sheet [data-act="bank-notif-client"], #sheet [data-act="bank-notif-flip"]'
      ).length,
      ignoreBtns: document.querySelectorAll('#sheet [data-act="bank-notif-ignore"]').length,
    };
  });
  ok(view.groups.length === 4, "agrupado por dia de Manaus (4 grupos): " + JSON.stringify(view.groups));
  ok(/^Hoje/.test(view.groups[0]) && view.groups[0].includes("2"), "grupo Hoje com contagem: " + view.groups[0]);
  ok(view.groups[0].includes("+R$") && view.groups[0].includes("154,10"), "total líquido de hoje: " + view.groups[0]);
  ok(/^Ontem/.test(view.groups[1]), "grupo Ontem: " + view.groups[1]);
  ok(/\d{2}\/\d{2}/.test(view.groups[2]), "grupo antigo com data: " + view.groups[2]);
  ok(
    view.heights.every(h => h >= 56 && h <= 57),
    "linhas de 56px: " + JSON.stringify(view.heights)
  );
  ok(view.visible === 7, "7 itens inteiros visíveis em 393x800 (antes eram 4): " + view.visible);
  ok(view.firstTitle === "RecargaPay" && !view.firstDetail.includes("RecargaPay"), "fonte uma vez só na linha");
  ok(view.launchBtns === 7 && view.giantBtns === 0, "tocar na linha confere; sem botão gigante repetido");
  ok(view.ignoreBtns === 7, "ignorar secundário por item");

  for (const w of [360, 393, 412]) {
    await page.setViewportSize({ width: w, height: 800 });
    await settle(page);
    const m = await page.evaluate(() => ({
      overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      visible: [...document.querySelectorAll("#sheet .bn-row")].filter(r => {
        const b = r.getBoundingClientRect();
        return b.top >= 0 && b.bottom <= innerHeight;
      }).length,
      secMin: Math.min(
        ...[...document.querySelectorAll("#sheet .bn-sec-act")].map(b => b.getBoundingClientRect().width)
      ),
    }));
    ok(m.overflow <= 0, "sem corte horizontal em " + w + "px");
    ok(m.visible === 7, "7 visíveis em " + w + "px: " + m.visible);
    ok(m.secMin >= 48, "secundária com alvo de 48px em " + w + "px");
  }
  await page.setViewportSize({ width: 393, height: 800 });

  /* tocar na linha abre a janela única (direção + classificação dentro) */
  await page.click('#sheet [data-act="bank-notif-launch"][data-v="0"]');
  await settle(page);
  let text = await page.textContent("#sheet");
  ok(
    (await page.locator("#sheet .bn-dir-swap").count()) === 1 && (await page.locator("#sheet .bn-dir").count()) === 0,
    "janela única: direção reconhecida sem alternador, troca discreta"
  );
  ok((await page.inputValue("#f-amt")) === "45.90", "valor pré-preenchido ao tocar na linha");
  await page.evaluate(() => closeSheet());
  await settle(page);

  /* ignorar pela secundária: sai dos pendentes, fica no histórico agrupado */
  await page.evaluate(() => openBankNotifInbox());
  await settle(page);
  await page.click('#sheet [data-act="bank-notif-ignore"][data-v="0"]');
  await settle(page);
  text = await page.textContent("#sheet");
  ok(text.includes("Para conferir (6)"), "ignorar tira dos pendentes");
  ok(text.includes("Histórico de notificações (1)") && text.includes("Ignorada"), "ignorado fica no histórico");
  ok((await page.evaluate(() => S.txns.length)) === 0, "nada lançado de verdade");
  ok(errors.length === 0, "sem erros de página: " + JSON.stringify(errors));
  await browser.close();
  console.log(fails ? fails + " FAILED" : "ALL PASSED");
  process.exit(fails ? 1 : 0);
})().catch(error => {
  console.error(error);
  process.exit(1);
});
