/*
 * insights.js — Gasto por janela (dia/semana/15/30 dias) e Cofrinho (metas de poupança).
 *
 * Regra do gasto (a mesma do CapitalFlow, documentada aqui e no teste
 * tests/spend-goals.unit.js): gasto é despesa efetivada na janela de dias
 * corridos que termina hoje na data civil de America/Manaus — dia = hoje,
 * semana = últimos 7 dias, 15 e 30 dias corridos, sempre inclusive e sem
 * contar lançamento futuro. Transferência entre contas próprias não é gasto
 * (type "transfer" nunca entra) e pagamento de fatura de cartão também não é
 * gasto novo: a compra já contou quando foi feita no cartão, então a operação
 * PAYMENT sincronizada do CapitalFlow entra marcada `noSpend` (supabase.js) e
 * fica fora de todo total de gasto, inclusive da rosca (eachSpend, state.js).
 * Encargo de empréstimo/dívida já pago conta como gasto, como na rosca
 * (loanParts), porque é dinheiro que saiu de verdade.
 *
 * Cofrinho: meta é reserva sobre uma conta existente, não saldo novo. Guardar
 * só marca parte do saldo da conta como reservada para a meta; retirar
 * desmarca. Nenhum lançamento é criado, o saldo da carteira não muda, guardar
 * não é gasto e retirar não é receita. Ainda não há tabela/RPC de cofrinho no
 * Supabase do CapitalFlow, então as metas vivem no caderno local (S.goals,
 * entra no backup) ligadas ao id da conta — inclusive conta sincronizada
 * (cf-acc-…), cujo id é estável entre sincronizações. Quando o CapitalFlow
 * ganhar a tabela, é daqui que a migração parte.
 */
"use strict";

const SPEND_WINDOWS = [
  { key: "day", days: 1, label: "Hoje" },
  { key: "week", days: 7, label: "7 dias" },
  { key: "d15", days: 15, label: "15 dias" },
  { key: "d30", days: 30, label: "30 dias" },
];
const spendWindowOf = key => SPEND_WINDOWS.find(w => w.key === key) || SPEND_WINDOWS[1];

/* janela [início, fim] de `days` dias corridos terminando em todayKey (inclusive) */
function spendWindowRange(days, todayKey) {
  const end = String(todayKey || "").slice(0, 10),
    n = Math.max(1, Math.floor(Number(days) || 1)),
    d = new Date(end + "T12:00:00Z");
  if (isNaN(d.getTime())) return [end, end];
  d.setUTCDate(d.getUTCDate() - (n - 1));
  return [d.toISOString().slice(0, 10), end];
}

/* o que conta como gasto: despesa efetivada, nunca transferência, receita,
   ajuste, movimento de empréstimo nem pagamento de fatura (noSpend) */
const isSpendEntry = t => !!t && t.type === "expense" && !t.noSpend;

/*
 * Total gasto na janela. txns: lançamentos {type, amount, date, account,
 * noSpend}; extra: partes de empréstimo que contam como gasto (loanParts),
 * já como {date, amount, account}. accountId vazio/null = todas as contas;
 * currencyOf(accountId) filtra a moeda quando informado (a inicial soma só a
 * moeda em vista, como a rosca; dentro da conta é a moeda dela).
 */
function spendTotal(txns, extra, opts) {
  const o = opts || {},
    [start, end] = spendWindowRange(o.days, o.today);
  let total = 0;
  const take = x => {
    if (!x || x.date < start || x.date > end) return;
    if (o.accountId && x.account !== o.accountId) return;
    if (o.currency && o.currencyOf && o.currencyOf(x.account) !== o.currency) return;
    const v = Number(x.amount);
    if (Number.isFinite(v) && v > 0) total += v;
  };
  (txns || []).forEach(t => isSpendEntry(t) && take(t));
  (extra || []).forEach(take);
  return Math.round(total * 100) / 100;
}

/*
 * Reflexão de gastos (folha Gastos, summary.js): veredito determinístico de
 * uma frase + as 3 categorias que mais subiram em R$ (não só em %), sempre
 * comparando o período atual com o anterior equivalente — Hoje x ontem,
 * últimos 7/30 dias x os 7/30 anteriores, mês até hoje x o mesmo trecho do
 * mês passado (mesmos dias decorridos). Os 15 dias ficam só no total da
 * barra (spendBarHtml), sem reflexão. Sem LLM: a frase sai só dos números.
 * Não há separação cortável/variável x fixo/recorrente: nem categoria nem
 * lançamento guardam essa classificação no app, e inventá-la pelo nome da
 * categoria seria chute — a reflexão mostra onde subiu, quem decide o corte
 * é o dono do dinheiro.
 */
const REFLECT_PERIODS = [
  { key: "day", label: "Hoje" },
  { key: "week", label: "7 dias" },
  { key: "d30", label: "30 dias" },
  { key: "month", label: "Mês" },
];
const reflectPeriodOf = key => REFLECT_PERIODS.find(p => p.key === key) || REFLECT_PERIODS[3];

const shiftDayKey = (key, days) => {
  const d = new Date(String(key).slice(0, 10) + "T12:00:00Z");
  if (isNaN(d.getTime())) return String(key).slice(0, 10);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
};
const monthEndKey = m => {
  const d = new Date(m + "-01T12:00:00Z");
  d.setUTCMonth(d.getUTCMonth() + 1, 0);
  return d.toISOString().slice(0, 10);
};

/* janelas [atual, anterior equivalente] da reflexão, ancoradas em todayKey */
function reflectRanges(key, todayKey) {
  const anchor = String(todayKey || "").slice(0, 10),
    k = reflectPeriodOf(key).key;
  if (k === "month") {
    const m = anchor.slice(0, 7),
      elapsed = Number(anchor.slice(8, 10)) || 1,
      prevStart = shiftDayKey(m + "-01", -1).slice(0, 7) + "-01",
      prevEnd = shiftDayKey(prevStart, elapsed - 1),
      prevCap = monthEndKey(prevStart.slice(0, 7));
    return { cur: [m + "-01", anchor], prev: [prevStart, prevEnd > prevCap ? prevCap : prevEnd] };
  }
  const days = k === "day" ? 1 : k === "week" ? 7 : 30,
    cur = spendWindowRange(days, anchor);
  return { cur, prev: [shiftDayKey(cur[0], -days), shiftDayKey(cur[0], -1)] };
}

const round2 = v => Math.round(v * 100) / 100;

/*
 * A reflexão sobre items {date, amount, cat} (a mesma regra de gasto da folha:
 * spendItems, state.js — despesa efetivada por categoria + encargos, sem
 * transferência nem pagamento de fatura). Devolve totais, variação, as 3
 * maiores altas e as 3 maiores quedas em R$ (pct null = categoria nova no
 * período, sem base) e hasBase (houve gasto no período anterior).
 */
function spendReflection(items, key, todayKey) {
  const k = reflectPeriodOf(key).key,
    { cur, prev } = reflectRanges(k, todayKey),
    byCat = new Map();
  let total = 0,
    prevTotal = 0;
  (items || []).forEach(x => {
    if (!x || !x.cat) return;
    const v = Number(x.amount);
    if (!Number.isFinite(v) || v <= 0) return;
    const inNow = x.date >= cur[0] && x.date <= cur[1],
      inPrev = x.date >= prev[0] && x.date <= prev[1];
    if (!inNow && !inPrev) return;
    const c = byCat.get(x.cat) || { cat: x.cat, cur: 0, prev: 0 };
    if (inNow) {
      c.cur += v;
      total += v;
    } else {
      c.prev += v;
      prevTotal += v;
    }
    byCat.set(x.cat, c);
  });
  const cats = [...byCat.values()].map(c => ({
    cat: c.cat,
    cur: round2(c.cur),
    prev: round2(c.prev),
    delta: round2(c.cur - c.prev),
    pct: c.prev > 0 ? ((c.cur - c.prev) / c.prev) * 100 : null,
  }));
  total = round2(total);
  prevTotal = round2(prevTotal);
  const byDelta = (a, b) => b.delta - a.delta || b.cur - a.cur || (a.cat < b.cat ? -1 : 1);
  return {
    key: k,
    curRange: cur,
    prevRange: prev,
    total,
    prevTotal,
    delta: round2(total - prevTotal),
    pct: prevTotal > 0 ? ((total - prevTotal) / prevTotal) * 100 : null,
    hasBase: prevTotal > 0,
    risers: cats
      .filter(c => c.delta > 0)
      .sort(byDelta)
      .slice(0, 3),
    fallers: cats
      .filter(c => c.delta < 0)
      .sort((a, b) => byDelta(b, a))
      .slice(0, 3),
  };
}

/* percentual em pt-BR sem fingir precisão: 0,4% / 12% / 340% */
const reflectPct = pct => {
  const a = Math.abs(pct);
  if (a > 0 && a < 0.05) return "<0,1%"; // nunca "+0%" ao lado de uma variação em R$
  const s = a < 10 ? String(Math.round(a * 10) / 10).replace(".", ",") : String(Math.round(a));
  return s.replace(/,0$/, "") + "%";
};

/*
 * O veredito: uma frase só, determinística. fmt(valor) formata o dinheiro na
 * moeda em vista e nameOf(cat) dá o nome da categoria — a frase nunca inventa
 * causa nem conselho, só diz quanto mudou e quem puxou a mudança.
 */
function reflectionVerdict(r, fmt, nameOf) {
  const head = {
    day: ["Hoje você gastou", "que ontem"],
    week: ["Nos últimos 7 dias você gastou", "que nos 7 dias anteriores"],
    d30: ["Nos últimos 30 dias você gastou", "que nos 30 dias anteriores"],
    month: ["Neste mês, até hoje, você gastou", "que no mesmo trecho do mês passado"],
  }[r.key] || ["Neste período você gastou", "que no período anterior"];
  if (!r.total && !r.prevTotal) return "Sem gasto neste período nem no anterior — nada para comparar ainda.";
  if (!r.hasBase) {
    const top = r.risers[0];
    return (
      "Sem base de comparação: não houve gasto no período anterior; neste, foram " +
      fmt(r.total) +
      (top ? ", com " + nameOf(top.cat) + " respondendo por " + fmt(top.cur) : "") +
      "."
    );
  }
  if (!r.delta) return "O gasto ficou igual ao período anterior: " + fmt(r.total) + " nos dois trechos comparados.";
  const up = r.delta > 0,
    mover = up ? r.risers[0] : r.fallers[0];
  return (
    head[0] +
    " " +
    fmt(Math.abs(r.delta)) +
    (up ? " a mais " : " a menos ") +
    head[1] +
    " (" +
    (up ? "+" : "−") +
    reflectPct(r.pct) +
    ")" +
    (mover
      ? ", " +
        (up ? "puxado por " : "com a maior queda em ") +
        nameOf(mover.cat) +
        " (" +
        (up ? "+" : "−") +
        fmt(Math.abs(mover.delta)) +
        ")"
      : "") +
    "."
  );
}

/* progresso da meta: 0–100, mesmo guardando além do alvo */
function goalProgress(goal) {
  const target = Number(goal && goal.target) || 0,
    saved = Number(goal && goal.saved) || 0;
  if (target <= 0) return saved > 0 ? 100 : 0;
  return Math.max(0, Math.min(100, Math.round((saved / target) * 100)));
}

/*
 * Guardar (delta > 0) ou retirar (delta < 0) da meta, sem inventar saldo:
 * retirar nunca passa do guardado; guardar nunca passa de `room` (o que a
 * conta tem livre além das outras reservas), quando informado. Devolve
 * {saved, applied} ou null quando nada pode ser aplicado.
 */
function goalApply(goal, delta, room) {
  const saved = Math.max(0, Number(goal && goal.saved) || 0),
    d = Math.round((Number(delta) || 0) * 100) / 100;
  if (!d) return null;
  let applied = d;
  if (d < 0) applied = -Math.min(saved, -d);
  else if (room != null && Number.isFinite(Number(room))) applied = Math.min(d, Math.max(0, Number(room)));
  applied = Math.round(applied * 100) / 100;
  if (!applied) return null;
  return { saved: Math.round((saved + applied) * 100) / 100, applied };
}

if (typeof module !== "undefined" && module.exports) {
  module.exports = {
    SPEND_WINDOWS,
    spendWindowOf,
    spendWindowRange,
    isSpendEntry,
    spendTotal,
    REFLECT_PERIODS,
    reflectPeriodOf,
    reflectRanges,
    spendReflection,
    reflectPct,
    reflectionVerdict,
    goalProgress,
    goalApply,
  };
}

/* ---- a parte da tela (só roda no navegador) ---- */

/* janela escolhida, lembrada entre aberturas; a mesma na inicial e na conta */
function spendWinKey() {
  return spendWindowOf(S.settings.spendWin).key;
}

/* partes de empréstimo que contam como gasto, com a conta de origem */
function spendExtraParts() {
  return loanParts()
    .filter(p => p.as === "spend")
    .map(p => ({ date: p.date, amount: p.amount, account: (entry(p.of) || {}).account || "" }));
}

/*
 * Filtro de gasto: chips Hoje|7 dias|15 dias|30 dias e o total da janela.
 * Sem accountId abrange tudo (na moeda em vista); com accountId, só aquela
 * conta ou cartão. Na inicial leva também o atalho do Cofrinho.
 */
function spendBarHtml(accountId) {
  const win = spendWindowOf(spendWinKey()),
    a = accountId ? acc(accountId) : null,
    cur = a ? a.currency : viewCur(),
    total = spendTotal(S.txns, spendExtraParts(), {
      days: win.days,
      today: cfTodayManaus(),
      accountId: accountId || "",
      currency: cur,
      currencyOf: id => (acc(id) || {}).currency,
    }),
    chips = SPEND_WINDOWS.map(
      w =>
        '<button class="spchip" data-act="spend-win" data-v="' +
        w.key +
        '" aria-pressed="' +
        (w.key === win.key) +
        '">' +
        esc(w.label) +
        "</button>"
    ).join("");
  /* Na inicial o total segue os chips (Hoje/7/15/30 dias) e a rosca de
     categorias segue o período do topo — janelas diferentes de propósito,
     mas nunca sem aviso: quando elas não coincidem, o rótulo acessível e o
     title dizem qual janela é de quem, sem acrescentar linha à home fixa. */
  let note = "Gasto por período: total de " + win.label.toLowerCase(),
    differs = false;
  if (!accountId) {
    /* sem limitar o período do topo a hoje: a rosca conta o período inteiro,
       inclusive lançamento futuro dentro dele — se as janelas não são a
       mesma, o aviso aparece */
    const chip = spendWindowRange(win.days, cfTodayManaus()),
      [hs, he] = range();
    differs = chip[0] !== hs || chip[1] !== he;
    if (differs) note += "; as categorias da rosca seguem o período do topo (" + periodLabel() + ")";
  }
  /* linha fina integrada ao resumo, sem cartão próprio: a inicial continua
     sendo a de sempre (faixa, rosca, resumo, botões) */
  return (
    '<div class="spendbar" data-spendbar="' +
    esc(accountId || "all") +
    '" role="group" aria-label="Gasto por período"><span class="spendlbl">Gasto</span>' +
    '<span class="spendtot">' +
    figHTML(money(total, cur)) +
    "</span>" +
    /* aviso visual curto, na mesma linha fina: este total não é o da rosca;
       tocar no ≠ explica as duas janelas (snack), sem altura nova na home */
    (differs
      ? '<button class="spendnote" data-act="spend-note" aria-label="' +
        esc(note) +
        '" title="' +
        esc(note) +
        '">≠</button>'
      : "") +
    '<span class="spendchips" role="group" aria-label="Período do gasto">' +
    chips +
    "</span>" +
    (accountId
      ? ""
      : '<button class="spendgoal" data-act="goals-open" aria-label="Cofrinho: metas de poupança" title="Cofrinho">' +
        emblem({ i: "savings", c: "#15a06f" }, "sm") +
        "</button>") +
    "</div>"
  );
}

const goalsOf = accountId => (S.goals || []).filter(g => !accountId || g.account === accountId);
const reservedOn = accountId =>
  Math.round(goalsOf(accountId).reduce((v, g) => v + (Number(g.saved) || 0), 0) * 100) / 100;

/* o que a conta ainda tem livre para guardar: saldo menos o já reservado nela */
function goalRoom(goal) {
  const a = acc(goal.account);
  if (!a || a.type === "card") return 0;
  const others = reservedOn(a.id) - (Number(goal.saved) || 0);
  return Math.max(0, Math.round(((balances()[a.id] || 0) - others - (Number(goal.saved) || 0)) * 100) / 100);
}

function goalRowHtml(g) {
  const a = acc(g.account),
    cur = a ? a.currency : S.settings.cur || "BRL",
    pct = goalProgress(g),
    over = a && reservedOn(a.id) > (balances()[a.id] || 0) + 0.004;
  return (
    '<div class="goalitem" data-goal="' +
    esc(g.id) +
    '"><div class="goaltop"><span class="mid"><div class="d" dir="auto">' +
    esc(g.name) +
    '</div><div class="s">' +
    esc(a ? a.name : "Conta removida") +
    " · " +
    pct +
    '%</div></span><span class="a">' +
    figHTML(money(g.saved, cur)) +
    "<small> de " +
    figHTML(money(g.target, cur)) +
    "</small></span></div>" +
    '<div class="goalbar" role="progressbar" aria-valuenow="' +
    pct +
    '" aria-valuemin="0" aria-valuemax="100" aria-label="' +
    esc(g.name) +
    '"><span style="width:' +
    pct +
    '%"></span></div>' +
    (over
      ? '<p class="hint goalwarn">A reserva passou do saldo atual da conta. Retire um pouco ou guarde de novo quando o saldo voltar.</p>'
      : "") +
    '<div class="goalacts"><button class="btn text" data-act="goal-add" data-v="' +
    esc(g.id) +
    '">Guardar</button><button class="btn text" data-act="goal-take" data-v="' +
    esc(g.id) +
    '">Retirar</button><button class="btn text" data-act="goal-edit" data-v="' +
    esc(g.id) +
    '">Editar</button></div></div>'
  );
}

/* seção do Cofrinho (Carteira): metas, progresso e nova meta */
function goalsSectionHtml() {
  const goals = goalsOf("");
  return (
    '<div class="sec">Cofrinho</div><p class="hint" style="margin:0 4px">Metas de poupança: guardar reserva parte do saldo da conta, sem virar gasto nem mudar o saldo.</p>' +
    (goals.length
      ? '<div class="list">' + goals.map(goalRowHtml).join("") + "</div>"
      : '<div class="empty">Nenhuma meta ainda. Crie a primeira e comece a guardar.</div>') +
    '<button class="btn text" data-act="goal-new" style="margin-top:4px">' +
    ic("add") +
    "Nova meta</button>"
  );
}

function openGoalsSheet() {
  F = { kind: "goals" };
  openSheet("Cofrinho", '<div id="goals-body">' + goalsSectionHtml() + "</div>");
}

/* contas que podem guardar: ativas e sem ser cartão (cartão é dívida, não poupança) */
const goalAccounts = () => activeAccounts().filter(a => a.type !== "card");

function goalForm(id) {
  const g = id ? (S.goals || []).find(x => x.id === id) : null,
    accounts = goalAccounts();
  if (!accounts.length) return snack("Adicione uma conta primeiro (cartão não guarda meta).");
  if (id && !g) return;
  if ($("#goals-body")) BACKTO = { screen: V.screen, open: openGoalsSheet };
  F = { kind: "goal", id: id || "" };
  openSheet(
    g ? "Editar meta" : "Nova meta",
    '<label class="field"><span>Nome da meta</span><input id="g-name" maxlength="40" placeholder="ex.: Viagem, Reserva, Celular novo" value="' +
      esc(g ? g.name : "") +
      '"></label>' +
      '<div class="row"><label class="field"><span>Alvo</span><input id="g-target" inputmode="decimal" placeholder="0,00" value="' +
      esc(g ? String(g.target).replace(".", ",") : "") +
      '"></label>' +
      (g
        ? ""
        : '<label class="field"><span>Já guardado</span><input id="g-saved" inputmode="decimal" placeholder="0,00"></label>') +
      "</div>" +
      '<label class="field"><span>Conta onde fica guardado</span><select id="g-account">' +
      accounts
        .map(
          a =>
            '<option value="' +
            esc(a.id) +
            '"' +
            (g && g.account === a.id ? " selected" : "") +
            ">" +
            esc(a.name) +
            " · " +
            esc(a.currency) +
            "</option>"
        )
        .join("") +
      "</select></label>" +
      '<p class="hint">Guardar só reserva parte do saldo dessa conta: não é gasto, não muda o saldo e dá para retirar quando quiser.</p>' +
      '<div class="gap"></div><button class="btn" data-act="goal-save">' +
      (g ? "Salvar meta" : "Criar meta") +
      "</button>" +
      (g
        ? '<div class="gap"></div><button class="btn danger" data-act="goal-del" data-v="' +
          esc(g.id) +
          '">Excluir meta</button>'
        : "")
  );
}

function goalSave() {
  const name = $("#g-name").value.trim(),
    target = evalAmt($("#g-target").value.trim()),
    account = $("#g-account").value,
    id = F.id;
  if (!name) return snack("Dê um nome à meta.");
  if (target == null || target <= 0) return snack("Digite o valor alvo da meta.");
  if (!acc(account)) return snack("Escolha a conta da meta.");
  const back = BACKTO;
  if (id) {
    const g = (S.goals || []).find(x => x.id === id);
    if (!g) return;
    closeSheet();
    withUndo("Meta salva", () => Object.assign(g, { name, target, account }));
    if (back && back.open === openGoalsSheet) openGoalsSheet();
    return;
  }
  const savedRaw = $("#g-saved").value.trim(),
    saved = savedRaw ? evalAmt(savedRaw) : 0;
  if (saved == null || saved < 0) return snack("O já guardado precisa ser um valor válido.");
  const goal = { id: "goal-" + newId(), name, target, saved: 0, account };
  const room = goalRoom(goal),
    applied = saved > 0 ? goalApply(goal, saved, room) : null;
  if (saved > 0 && (!applied || applied.applied < saved))
    return snack("A conta só tem " + money(room, acc(account).currency) + " livres para guardar agora.");
  goal.saved = applied ? applied.saved : 0;
  closeSheet();
  withUndo("Meta criada", () => {
    S.goals = (S.goals || []).concat(goal);
  });
  if (back && back.open === openGoalsSheet) openGoalsSheet();
}

/* guardar/retirar: folha simples com valor; a reserva muda, o saldo não */
function goalMoveForm(id, dir) {
  const g = (S.goals || []).find(x => x.id === id);
  if (!g) return;
  const a = acc(g.account),
    cur = a ? a.currency : S.settings.cur || "BRL";
  if (dir < 0 && !(Number(g.saved) > 0)) return snack("Essa meta ainda não tem nada guardado.");
  if ($("#goals-body")) BACKTO = { screen: V.screen, open: openGoalsSheet };
  F = { kind: "goal-move", id, dir };
  openSheet(
    (dir > 0 ? "Guardar em " : "Retirar de ") + g.name,
    '<p class="hint" style="margin:0 4px">Guardado agora: <b>' +
      esc(money(g.saved, cur)) +
      "</b> de " +
      esc(money(g.target, cur)) +
      (a ? " · conta " + esc(a.name) : "") +
      (dir > 0 ? " · livre na conta: " + esc(money(goalRoom(g), cur)) : "") +
      "</p>" +
      '<label class="field"><span>Valor</span><input id="g-amt" inputmode="decimal" placeholder="0,00"></label>' +
      '<p class="hint">' +
      (dir > 0
        ? "Guardar reserva parte do saldo da conta. Não é gasto e o saldo não muda."
        : "Retirar libera a reserva de volta para o saldo livre. Não é receita e o saldo não muda.") +
      '</p><div class="gap"></div><button class="btn" data-act="goal-move-save">' +
      (dir > 0 ? "Guardar" : "Retirar") +
      "</button>"
  );
}

function goalMoveSave() {
  const dir = F.dir,
    g = (S.goals || []).find(x => x.id === F.id),
    amt = evalAmt($("#g-amt").value.trim());
  if (!g) return;
  if (amt == null || amt <= 0) return snack("Digite um valor válido.");
  const a = acc(g.account),
    cur = a ? a.currency : S.settings.cur || "BRL",
    room = dir > 0 ? goalRoom(g) : null,
    res = goalApply(g, dir * amt, room);
  if (!res)
    return snack(
      dir > 0
        ? "A conta não tem saldo livre para guardar agora."
        : "Só dá para retirar o que está guardado: " + money(g.saved, cur) + "."
    );
  if (res.applied !== dir * amt)
    return snack(
      dir > 0
        ? "A conta só tem " + money(room, cur) + " livres para guardar agora."
        : "Só dá para retirar o que está guardado: " + money(g.saved, cur) + "."
    );
  const back = BACKTO;
  closeSheet();
  withUndo(
    dir > 0 ? "Guardado " + money(amt, cur) + " em " + g.name : "Retirado " + money(amt, cur) + " de " + g.name,
    () => {
      g.saved = res.saved;
    }
  );
  if (back && back.open === openGoalsSheet) openGoalsSheet();
}

function goalDelete(id) {
  const g = (S.goals || []).find(x => x.id === id);
  if (!g) return;
  askDialog(
    "Excluir a meta " + g.name + "?",
    "A reserva de " +
      money(g.saved, (acc(g.account) || {}).currency || S.settings.cur || "BRL") +
      " volta a ser saldo livre da conta. Nenhum lançamento muda.",
    "Excluir meta",
    () => {
      const back = BACKTO;
      closeSheet();
      withUndo("Meta excluída", () => {
        S.goals = (S.goals || []).filter(x => x.id !== id);
      });
      if (back && back.open === openGoalsSheet) openGoalsSheet();
    },
    { danger: true }
  );
}
