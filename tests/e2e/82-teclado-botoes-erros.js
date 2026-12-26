// Item 36 (paridade CapitalFlow 1.0.1129): janela de confirmação e varredura
// da classe no SimpleCapital — botão de confirmar fixo acima do teclado
// (janela de 430px simulando o teclado) em toda folha de formulário e no
// rodapé dos diálogos, salvar/confirmar apagado dizendo o porquê, campo
// obrigatório com erro visível no campo (nunca só aviso passageiro), nada
// cortado em 360/393/412px e o digitado não some ao redesenhar.
const { chromium, appUrl, launchOptions, outDir } = require("./harness");
const out = outDir("82-teclado-botoes-erros");
let fails = 0;
const ok = (c, m) => {
  console.log((c ? "PASS " : "FAIL ") + m);
  if (!c) fails++;
};
const settle = page => page.waitForTimeout(160);

const OPENERS = [
  ["despesa", "tx-save", () => txSheet(null, "expense")],
  ["transferencia", "tr-save", () => trSheet()],
  ["emprestimo-novo", "loan-save", () => loanForm("lend")],
  ["conta-nova", "acc-save", () => accForm()],
  ["categoria-nova", "cat-save", () => catForm(null, "out")],
  ["bem-novo", "asset-save", () => assetForm()],
  ["conta-saldo-real", "fix-save", () => accOpen("a0")],
  ["emprestimo-pagar", "loan-pay", () => loanOpen("l1")],
  ["meta-nova", "goal-save", () => goalForm()],
  ["meta-guardar", "goal-move-save", () => goalMoveForm("g1", 1)],
  ["planejamento", "capital-save", () => capitalPlanForm()],
  ["naturezas-teto", "cap-save", () => openNatureSheet()],
  ["contrato-novo", "cf-contract-submit", () => sbOpenContractSheet()],
  [
    "doacao",
    "dn-submit",
    () => {
      sbOpenDonateSheet();
      sbPickDonate("custom");
    },
  ],
  ["login", "sb-login-submit", () => sbOpenSheet("login")],
  ["ia-nova", "ai-create-submit", () => aiOpenCreate()],
  [
    "prazo-extra",
    "cf-extra-submit",
    () => {
      CF_EXTRA = {
        requestId: "x",
        cancelRequestId: "y",
        loanId: "cf-loan-1",
        cfLoanId: "1",
        person: "Cliente Teste",
        active: true,
        until: "2027-01-30",
        freeze: false,
        note: "",
        note0: "",
      };
      sbDrawExtraTermSheet();
    },
  ],
  [
    "unificar",
    "cf-unify-submit",
    () => {
      CF_UNIFY = {
        clientId: "c1",
        candidates: [
          { contract: { id: "12345678-aaaa" }, summary: { principal: 1000, interest: 200, lateFee: 10, total: 1210 } },
          { contract: { id: "87654321-bbbb" }, summary: { principal: 500, interest: 100, lateFee: 5, total: 605 } },
        ],
        mainId: "12345678-aaaa",
        mode: "keep",
        monthly: true,
        firstDue: "2027-01-25",
        requestId: "r",
        sending: false,
        person: "Cliente Teste",
      };
      sbRenderUnifySheet();
    },
  ],
];

(async () => {
  const browser = await chromium.launch(launchOptions);
  for (const w of [360, 393, 412]) {
    const ctx = await browser.newContext({ viewport: { width: w, height: 430 }, locale: "pt-BR", uiLang: "pt-BR" });
    await ctx.addInitScript(() => {
      window.Android = {
        setWidget() {},
        setReminders() {},
        takeActions: () => "[]",
        getColors: () => null,
        setBars() {},
        requestNotifications() {},
        ready() {},
      };
    });
    const page = await ctx.newPage();
    const errors = [];
    page.on("pageerror", e => errors.push(e.message));
    await page.goto(appUrl);
    await page.evaluate(() => {
      S = blank();
      S.settings.cur = "BRL";
      S.settings.lastCheck = today();
      S.accounts.push(
        { id: "a0", name: "Bradesco conta principal", type: "bank", currency: "BRL", opening: 5000, archived: false },
        { id: "a1", name: "Nubank", type: "bank", currency: "BRL", opening: 2000, archived: false },
        { id: "a2", name: "Bradesco final 5555", type: "card", currency: "BRL", opening: -1200, archived: false }
      );
      S.loans.push({
        id: "l1",
        kind: "lend",
        person: "Cliente Teste",
        account: "a0",
        date: today(),
        note: "",
        status: "open",
      });
      S.txns.push({
        id: "d1",
        ts: 1,
        date: today(),
        type: "loan",
        dir: "out",
        loan: "l1",
        principal: true,
        amount: 1000,
        account: "a0",
        due: addDays(today(), 30),
      });
      S.txns.push({
        id: "e1",
        ts: 2,
        date: today(),
        type: "expense",
        amount: 100,
        account: "a0",
        cat: "food",
        note: "",
      });
      S.goals = [{ id: "g1", name: "Viagem", target: 3000, saved: 500, account: "a0" }];
      save();
      render();
    });
    // ---- confirmar visível acima do teclado simulado, sem corte horizontal
    for (const [name, act, open] of OPENERS) {
      await page.evaluate(open);
      await settle(page);
      const r = await page.evaluate(a => {
        const b = document.querySelector('[data-act="' + a + '"]');
        const panel = document.querySelector("#sheet .p, #sheet2 .p");
        const br = b && b.getBoundingClientRect();
        return {
          visible: !!br && br.top >= 0 && br.bottom <= innerHeight + 1 && br.left >= 0 && br.right <= innerWidth + 1,
          overflowX: document.documentElement.scrollWidth - innerWidth,
          panelOverflowX: panel ? panel.scrollWidth - panel.clientWidth : 0,
        };
      }, act);
      ok(r.visible, w + "px " + name + ": confirmar visível com teclado simulado");
      ok(r.overflowX <= 0 && r.panelOverflowX <= 0, w + "px " + name + ": sem corte horizontal");
      await page.evaluate(() => {
        closePop();
        closeSheet();
      });
      await page.waitForTimeout(40);
    }
    // ---- diálogos: rodapé fixo visível
    const dialogs = [
      [
        "data",
        () => {
          txSheet(null, "expense");
          datePicker($("#f-date"));
        },
      ],
      [
        "confirmacao",
        () =>
          askDialog(
            "Arquivar a conta Bradesco conta principal?",
            "Ela ainda tem R$ 5.000,00. Contas arquivadas ficam fora dos totais; os lançamentos continuam no Histórico e nada é apagado.",
            "Arquivar",
            () => {}
          ),
      ],
      [
        "escolha",
        () =>
          choiceDialog("Excluir este lançamento?", "Isso muda o saldo da conta. Arquivar só tira do Histórico.", [
            { role: "destroy", label: "Excluir", run: () => {} },
            { role: "alt", label: "Arquivar em vez disso", run: () => {} },
            { role: "out", label: "Cancelar" },
          ]),
      ],
      [
        "tipo-novo",
        () => {
          accForm();
          typeDialog();
        },
      ],
    ];
    for (const [name, open] of dialogs) {
      await page.evaluate(open);
      await settle(page);
      const r = await page.evaluate(() => {
        const a = document.querySelector(".dialog > .dlg-act, .dialog > .cd-btns");
        const d = document.querySelector(".dialog");
        if (!a || !d) return { visible: false };
        const ar = a.getBoundingClientRect(),
          dr = d.getBoundingClientRect();
        return { visible: ar.top >= dr.top - 1 && ar.bottom <= dr.bottom + 1 && ar.bottom <= innerHeight + 1 };
      });
      ok(r.visible, w + "px diálogo " + name + ": botões fixos visíveis");
      await page.evaluate(() => {
        closePop();
        closeSheet();
      });
      await page.waitForTimeout(40);
    }
    if (w === 393) {
      // ---- erro visível no campo, todos os faltantes de uma vez
      const fieldErr = async (label, open, act, ids) => {
        await page.evaluate(open);
        await settle(page);
        await page.evaluate(a => document.querySelector('[data-act="' + a + '"]').click(), act);
        await settle(page);
        const r = await page.evaluate(
          list =>
            list.map(id => {
              const el = document.getElementById(id);
              const msg = document.querySelector('.field-error-msg[data-for="' + id + '"]');
              return !!el && el.classList.contains("field-error") && !!msg && msg.textContent.trim().length > 3;
            }),
          ids
        );
        ok(r.every(Boolean), label + ": erro visível em " + ids.join(", "));
        await page.evaluate(() => {
          closePop();
          closeSheet();
        });
        await page.waitForTimeout(40);
      };
      await fieldErr("bem vazio", () => assetForm(), "asset-save", ["f-aname"]);
      await fieldErr("conta vazia", () => accForm(), "acc-save", ["f-name"]);
      await fieldErr("categoria vazia", () => catForm(null, "out"), "cat-save", ["f-cname"]);
      await fieldErr("meta vazia", () => goalForm(), "goal-save", ["g-name", "g-target"]);
      await fieldErr("contrato vazio", () => sbOpenContractSheet(), "cf-contract-submit", ["cf-name", "cf-prin"]);
      await fieldErr("login vazio", () => sbOpenSheet("login"), "sb-login-submit", ["sb-email", "sb-pass"]);
      await fieldErr(
        "ia sem nome",
        () => {
          aiOpenCreate();
          $("#ai-name").value = "";
        },
        "ai-create-submit",
        ["ai-name"]
      );
      await fieldErr("planejamento vazio", () => capitalPlanForm(), "capital-save", ["cp-title", "cp-amount"]);
      await fieldErr("saldo real vazio", () => accOpen("a0"), "fix-save", ["f-actual"]);
      await fieldErr(
        "pagar empréstimo sem valor",
        () => {
          loanOpen("l1");
          $("#f-amt").value = "";
        },
        "loan-pay",
        ["f-amt"]
      );
      // prazo extra com data passada
      await page.evaluate(() => {
        CF_EXTRA = {
          requestId: "x",
          cancelRequestId: "y",
          loanId: "cf-loan-1",
          cfLoanId: "1",
          person: "Cliente Teste",
          active: false,
          until: "2020-01-01",
          freeze: false,
          note: "",
          note0: "",
        };
        sbDrawExtraTermSheet();
        $("#px-until").value = "2020-01-01";
      });
      await settle(page);
      await page.evaluate(() => document.querySelector('[data-act="cf-extra-submit"]').click());
      await settle(page);
      ok(
        await page.evaluate(() => !!document.querySelector('.field-error-msg[data-for="px-until"]')),
        "prazo extra passado: erro no campo da data"
      );
      await page.screenshot({ path: out + "/prazo-extra-teclado-393.png" });
      await page.evaluate(() => closeSheet());
      // ---- digitado não some: unificar (data), condição (observação), teto (toggle)
      await page.evaluate(() => {
        CF_UNIFY = {
          clientId: "c1",
          candidates: [
            {
              contract: { id: "12345678-aaaa" },
              summary: { principal: 1000, interest: 200, lateFee: 10, total: 1210 },
            },
            { contract: { id: "87654321-bbbb" }, summary: { principal: 500, interest: 100, lateFee: 5, total: 605 } },
          ],
          mainId: "12345678-aaaa",
          mode: "keep",
          monthly: true,
          firstDue: "2027-01-25",
          requestId: "r",
          sending: false,
          person: "Cliente Teste",
        };
        sbRenderUnifySheet();
        $("#unify-due").value = "2027-03-15";
        sbPickUnifyMain("87654321-bbbb");
      });
      await settle(page);
      ok(
        (await page.evaluate(() => $("#unify-due") && $("#unify-due").value)) === "2027-03-15",
        "unificar: data digitada sobrevive à troca do principal"
      );
      await page.evaluate(() => closeSheet());
      await page.evaluate(() => {
        openNatureSheet();
        const day = $("#nature-cap-day");
        day.value = "123";
        day.dispatchEvent(new Event("input", { bubbles: true }));
        capToggle();
      });
      await settle(page);
      ok(
        (await page.evaluate(() => $("#nature-cap-day") && $("#nature-cap-day").value)) === "123",
        "teto: valor digitado sobrevive ao alternar o interruptor"
      );
      await page.evaluate(() => {
        const day = $("#nature-cap-day");
        day.value = "";
        day.dispatchEvent(new Event("input", { bubbles: true }));
        document.querySelector('[data-act="cap-save"]').click();
      });
      await settle(page);
      ok(
        await page.evaluate(() => !!document.querySelector('.field-error-msg[data-for="nature-cap-day"]')),
        "teto inválido: erro no campo do dia"
      );
      await page.evaluate(() => closeSheet());
      // ---- Confirmar apagado com motivo: recebimento sem parcela aberta
      await page.evaluate(() => {
        localStorage.setItem(
          "sc_supabase_session",
          JSON.stringify({ access_token: "x", user: { id: "u1", email: "a@b.c" } })
        );
        S.loans.push({
          id: "cf-loan-9",
          kind: "lend",
          person: "Sem Parcela",
          account: "a0",
          date: today(),
          note: "",
          status: "open",
        });
        sbOpenReceiveSheet("cf-loan-9");
      });
      await settle(page);
      const recv = await page.evaluate(() => {
        const b = $("#rc-go"),
          reason = $("#rc-none");
        return { disabled: !!b && b.disabled, reason: !!reason && reason.textContent.includes("Nenhuma parcela") };
      });
      ok(recv.disabled && recv.reason, "recebimento sem parcela: Confirmar apagado com o motivo acima dele");
      await page.screenshot({ path: out + "/recebimento-sem-parcela-393.png" });
      await page.evaluate(() => closeSheet());
      // ---- IA no limite: Nova conexão apagada com motivo
      await page.evaluate(() => {
        AI_CONN.status = "ready";
        AI_CONN.userId = "u1";
        AI_CONN.loadedAt = Date.now();
        AI_CONN.error = "";
        AI_CONN.pending = [];
        AI_CONN.audit = [];
        AI_CONN.tokens = Array.from({ length: 10 }, (_, i) => ({
          id: "t" + i,
          name: "IA " + i,
          scopes: ["read"],
          revoked_at: null,
          expires_at: "2099-01-01T00:00:00Z",
          last_used_at: null,
          token_prefix: "",
        }));
        openSheet("Conexões com IA", aiSettingsHtml());
      });
      await settle(page);
      const ai = await page.evaluate(() => {
        const b = document.querySelector('[data-act="ai-new"]');
        return { disabled: !!b && b.disabled, reason: document.body.textContent.includes("Limite atingido") };
      });
      ok(ai.disabled && ai.reason, "IA no limite: Nova conexão apagada com o motivo");
      await page.evaluate(() => closeSheet());
    }
    ok(!errors.length, w + "px sem erro de página" + (errors.length ? ": " + errors.join("; ") : ""));
    await ctx.close();
  }
  await browser.close();
  console.log(fails ? fails + " FAIL" : "ALL PASS");
  process.exit(fails ? 1 : 0);
})();
