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
 * Item 31 (25/12/2026, paridade CapitalFlow 1.0.1126): três naturezas de
 * saída derivadas da origem, sem migration e sem tocar valor/data/saldo —
 * consumo (gasto de fato), retornável (empréstimo concedido/contract_id:
 * fora de gasto pessoal/diário/reflexão/teto/relatórios, linha própria +
 * posição saiu/voltou/diferença) e transferência/pagamento de fatura (não
 * é gasto novo). Retorno de cliente (LOAN_REPAYMENT/INCOME/RECEIPT com
 * contract_id ou categoria de retorno) conta no "já voltou", nunca como
 * receita pessoal. PAYMENT categoria Outros/vazia continua no consumo e
 * no teto, sinalizado p/ conferência — pagamento que saiu não some só
 * por falta de categoria. Categoria genérica Empréstimo(s)/Financiamento
 * é ambígua: consumo sinalizado, nunca reclassifica em silêncio.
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
  { key: "day", days: 1, label: "Hoje", short: "Hoje" },
  { key: "week", days: 7, label: "7 dias", short: "7d" },
  { key: "d15", days: 15, label: "15 dias", short: "15d" },
  { key: "d30", days: 30, label: "30 dias", short: "30d" },
  { key: "month", days: 0, label: "Mês", short: "Mês" },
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

/* janela [início, fim] da janela escolhida: Mês = mês-calendário até hoje */
function spendRangeOf(win, todayKey) {
  const end = String(todayKey || "").slice(0, 10);
  if (win && win.key === "month") return [end.slice(0, 7) + "-01", end];
  return spendWindowRange(win ? win.days : 7, end);
}

/* ---- naturezas (item 31): classificação derivada da origem ---- */
const normCatName = v =>
  String(v || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
const RETURNABLE_CAT = /^(emprestimo concedido|emprestimo a cliente|capital emprestado|aporte a cliente)$/;
const TRANSFER_CAT =
  /^(transferencia( interna| entre contas)?|pagamento de fatura|cartao de credito|cofrinho|movimentacao de capital|transferencia de capital)$/;
const AMBIGUOUS_CAT = /^(emprestimos?|financiamentos?)$/;
const RETURN_IN_CAT =
  /^(parcela recebida|recebimento de cliente|recebimento de contrato|pagamento de contrato|retorno de emprestimo)$/;

function natureFromCategory(name) {
  const key = normCatName(name);
  if (RETURNABLE_CAT.test(key)) return { nature: "returnable", ambiguous: false };
  if (TRANSFER_CAT.test(key)) return { nature: "transfer", ambiguous: false };
  if (AMBIGUOUS_CAT.test(key)) return { nature: "consumption", ambiguous: true };
  return { nature: "consumption", ambiguous: false };
}

/*
 * Natureza de um lançamento {type, cfType, cfCat, cfContract, noSpend, feeOf}
 * + nome da categoria local. Devolve {nature, direction, ambiguous,
 * unclassified} ou null (receita pessoal, ajuste, movimento de empréstimo
 * local — este último entra pela lista de empréstimos em natureEntries).
 * Vínculo com contrato/cliente vence categoria e tipo de saída, igual ao CF.
 */
function classifyNature(t, catLabel) {
  if (!t) return null;
  const cfType = String(t.cfType || "").toUpperCase(),
    contract = String(t.cfContract || ""),
    name = t.cfCat != null && String(t.cfCat).trim() !== "" ? String(t.cfCat) : String(catLabel || "");
  if (t.type === "transfer") {
    if (contract || RETURNABLE_CAT.test(normCatName(name)))
      return { nature: "returnable", direction: "out", ambiguous: false };
    return { nature: "transfer", direction: "out", ambiguous: false };
  }
  if (t.type === "income") {
    if (cfType === "LOAN_REPAYMENT" || contract || RETURN_IN_CAT.test(normCatName(name)))
      return { nature: "returnable", direction: "in", ambiguous: false };
    return null;
  }
  if (t.type !== "expense") return null;
  if (t.feeOf) return { nature: "consumption", direction: "out", ambiguous: false }; // encargo: custo de fato
  if (cfType === "LOAN_DISBURSEMENT" || contract) return { nature: "returnable", direction: "out", ambiguous: false };
  if (["TRANSFER", "CAPITAL_TRANSFER", "CAPITAL_SYNC", "SAVINGS_DEPOSIT"].includes(cfType))
    return { nature: "transfer", direction: "out", ambiguous: false };
  if (cfType === "PAYMENT") {
    if (normCatName(name) === "contas a pagar") return { nature: "consumption", direction: "out", ambiguous: false };
    const n = natureFromCategory(name);
    if (n.nature !== "consumption") return { nature: n.nature, direction: "out", ambiguous: false };
    /* PAYMENT Outros/vazio/outra categoria sem prova de fatura: consumo
       sinalizado DENTRO do gasto e do teto (lição da revisão do CF) */
    return {
      nature: "consumption",
      direction: "out",
      ambiguous: true,
      unclassified: /^(|sem categoria|outros)$/.test(normCatName(name)),
    };
  }
  const n = natureFromCategory(name);
  /* legado sem origem sincronizada: noSpend marcava pagamento de fatura */
  if (t.noSpend && n.nature === "consumption" && !cfType)
    return { nature: "transfer", direction: "out", ambiguous: false };
  return { nature: n.nature, direction: "out", ambiguous: n.ambiguous };
}

/*
 * Lançamentos classificados e deduplicados p/ os totais de natureza.
 * Deduplicação (nunca contar o mesmo dinheiro duas vezes):
 * - empréstimo financiado no cartão (despesa de cartão com contract_id) +
 *   LOAN_DISBURSEMENT legado do mesmo contrato: conta a despesa do cartão;
 * - âncora sintética do contrato sincronizado (cf-ld-/cf-lp-) + operação
 *   real do mesmo contrato: conta a operação (a âncora só ancora o saldo
 *   local e a data dela é a do contrato, não a de cada retorno).
 * A sincronização aborta inteira se qualquer leitura falha (supabase.js),
 * então falha de leitura não gera uma lista parcial que duplique em
 * silêncio: ficam os dados anteriores, sem número novo inventado.
 * opts: {catNameOf(t)->nome, loanKind(loanId)->"lend"|"borrow"|""}
 */
function natureEntries(txns, opts) {
  const o = opts || {},
    catNameOf = o.catNameOf || (() => ""),
    loanKind = o.loanKind || (() => ""),
    list = txns || [],
    /* deduplicação por VALOR, não só por contrato (revisão independente).
       Despesa de cartão com contract_id é, no modelo do CapitalFlow, o
       vínculo de financiamento do empréstimo (cardFundedLoanIds lá): o
       LOAN_DISBURSEMENT do mesmo contrato é o mesmo dinheiro, e a
       atribuição de período/conta segue a despesa do cartão, igual ao CF.
       despesa de cartão financiado abate o LOAN_DISBURSEMENT legado até o
       valor dela — desembolso maior que o financiado conta o excedente;
       âncora sintética conta só o resíduo que as operações reais do
       contrato ainda não representam */
    fundedCredit = new Map(),
    realOutSum = new Map(),
    realInSum = new Map(),
    addTo = (map, key, v) => map.set(key, Math.round(((map.get(key) || 0) + v) * 100) / 100);
  list.forEach(t => {
    if (!t || !t.cfContract || !t.cfCard) return;
    const n = classifyNature(t, catNameOf(t));
    if (n && n.nature === "returnable" && n.direction === "out" && Number(t.amount) > 0)
      addTo(fundedCredit, String(t.cfContract), Number(t.amount));
  });
  const out = [],
    counted = [];
  list.forEach(t => {
    if (!t || t.type === "loan") return;
    const amount = Number(t.amount);
    if (!Number.isFinite(amount) || amount <= 0 || !t.date) return;
    const n = classifyNature(t, catNameOf(t));
    if (!n) return;
    let value = amount;
    if (
      String(t.cfType || "").toUpperCase() === "LOAN_DISBURSEMENT" &&
      t.cfContract &&
      !t.cfCard &&
      fundedCredit.get(String(t.cfContract)) > 0
    ) {
      const credit = Math.min(value, fundedCredit.get(String(t.cfContract)));
      fundedCredit.set(String(t.cfContract), Math.round((fundedCredit.get(String(t.cfContract)) - credit) * 100) / 100);
      value = Math.round((value - credit) * 100) / 100;
      if (value <= 0) return; // financiado no cartão já contou esse valor
    }
    const countedEntry = {
      id: t.id,
      date: t.date,
      amount: value,
      account: t.account,
      nature: n.nature,
      direction: n.direction,
      ambiguous: !!n.ambiguous,
      unclassified: !!n.unclassified,
    };
    counted.push(countedEntry);
    if (n.nature === "returnable" && t.cfContract) {
      addTo(n.direction === "in" ? realInSum : realOutSum, String(t.cfContract), value);
    }
  });
  list.forEach(t => {
    if (!t || t.type !== "loan") return;
    const amount = Number(t.amount);
    if (!Number.isFinite(amount) || amount <= 0 || !t.date) return;
    /* empréstimo concedido local/sincronizado: principal que sai é
       retornável, pagamento que volta é retorno (principal+juros) */
    if (loanKind(t.loan) !== "lend") return;
    const contract = String(t.loan || "").startsWith("cf-loan-") ? String(t.loan).slice(8) : "";
    if (t.dir === "out" && t.principal) {
      const residual = contract ? Math.round((amount - (realOutSum.get(contract) || 0)) * 100) / 100 : amount;
      if (residual > 0)
        out.push({
          id: t.id,
          date: t.date,
          amount: residual,
          account: t.account,
          nature: "returnable",
          direction: "out",
        });
    } else if (t.dir === "in" && !t.principal) {
      const residual = contract ? Math.round((amount - (realInSum.get(contract) || 0)) * 100) / 100 : amount;
      /* resíduo de retorno sem operação própria: o agregado da âncora não
         tem data de pagamento conhecida — entra só na posição histórica,
         nunca num período com data inventada */
      if (residual > 0)
        out.push({
          id: t.id,
          date: t.date,
          ...(contract ? { positionOnly: true } : {}),
          amount: residual,
          account: t.account,
          nature: "returnable",
          direction: "in",
        });
    }
  });
  return counted.concat(out);
}

/*
 * Totais por natureza numa janela [start, end] (inclusive, sem futuro além
 * de end). extra: encargos de empréstimo que são consumo (loanParts).
 * ambiguous/unclassified são subconjuntos sinalizados do consumo.
 */
function natureTotals(txns, extra, opts) {
  const o = opts || {},
    totals = { consumption: 0, returnableOut: 0, returnableIn: 0, transfer: 0, ambiguous: 0, unclassified: 0 };
  const take = (x, nature, direction, ambiguous, unclassified) => {
    if (!x) return;
    /* sem data de pagamento conhecida: fora de qualquer período; na
       posição histórica entra sem depender da data da âncora */
    if (x.positionOnly) {
      if (!o.includePositionOnly) return;
    } else if (x.date < o.start || x.date > o.end) return;
    if (o.accountId && x.account !== o.accountId) return;
    if (o.currency && o.currencyOf && o.currencyOf(x.account) !== o.currency) return;
    const v = Number(x.amount);
    if (!Number.isFinite(v) || v <= 0) return;
    if (nature === "consumption") {
      totals.consumption += v;
      if (ambiguous) totals.ambiguous += v;
      if (unclassified) totals.unclassified += v;
    } else if (nature === "returnable") {
      if (direction === "in") totals.returnableIn += v;
      else totals.returnableOut += v;
    } else if (nature === "transfer") totals.transfer += v;
  };
  natureEntries(txns, o).forEach(x => take(x, x.nature, x.direction, x.ambiguous, x.unclassified));
  (extra || []).forEach(x => take(x, "consumption", "out", false, false));
  Object.keys(totals).forEach(k => (totals[k] = Math.round(totals[k] * 100) / 100));
  totals.returnableDiff = Math.round((totals.returnableOut - totals.returnableIn) * 100) / 100;
  return totals;
}

/* teto de consumo (paridade CF): padrão ligado R$ 150/dia e R$ 700/7 dias,
   configurável e desligável; valor inválido volta ao padrão, nunca a zero */
const CAP_DEFAULTS = { on: true, day: 150, week: 700 };
function capSettings(settings) {
  const s = settings || {},
    sane = (v, d) => {
      const n = Number(v);
      return Number.isFinite(n) && n > 0 ? Math.min(1000000, Math.round(n * 100) / 100) : d;
    };
  return { on: s.capOn !== false, day: sane(s.capDay, CAP_DEFAULTS.day), week: sane(s.capWeek, CAP_DEFAULTS.week) };
}
/* nível do teto: ok < 80% <= alerta < 100% <= estourado (não bloqueia nada) */
function capLevel(spent, cap) {
  const pct = cap > 0 ? (Number(spent) / cap) * 100 : 0;
  return { pct, level: pct >= 100 ? "over" : pct >= 80 ? "warn" : "ok" };
}

/* o que conta como gasto: despesa efetivada, nunca transferência, receita,
   ajuste, movimento de empréstimo nem pagamento de fatura (noSpend) */
const isSpendEntry = (t, catLabel) => {
  if (!t || t.type !== "expense") return false;
  const n = classifyNature(t, catLabel != null ? catLabel : t.catName || "");
  return !!n && n.nature === "consumption";
};

/*
 * Total de consumo na janela (gasto de fato; retornável e transferência
 * fora). txns: lançamentos; extra: encargos de empréstimo (loanParts) já
 * como {date, amount, account}. opts: {days|win|start+end, today,
 * accountId, currency, currencyOf, catNameOf, loanKind}.
 */
function spendTotal(txns, extra, opts) {
  const o = opts || {},
    winRange =
      o.start && o.end ? [o.start, o.end] : o.win ? spendRangeOf(o.win, o.today) : spendWindowRange(o.days, o.today);
  return natureTotals(txns, extra, { ...o, start: winRange[0], end: winRange[1] }).consumption;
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
    spendRangeOf,
    normCatName,
    natureFromCategory,
    classifyNature,
    natureEntries,
    natureTotals,
    CAP_DEFAULTS,
    capSettings,
    capLevel,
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

/* partes de empréstimo que contam como consumo, com a conta de origem */
function spendExtraParts() {
  return loanParts()
    .filter(p => p.as === "spend")
    .map(p => ({ date: p.date, amount: p.amount, account: (entry(p.of) || {}).account || "" }));
}

/* nome da categoria local p/ a classificação por natureza (item 31) */
const natureCatNameOf = t => {
  const c = t && t.cat ? (S.cats || []).find(x => x.id === t.cat) : null;
  return c ? catName(c) : "";
};
const natureOpts = (accountId, cur) => ({
  accountId: accountId || "",
  currency: cur,
  currencyOf: id => (acc(id) || {}).currency,
  catNameOf: natureCatNameOf,
  loanKind: id => (loan(id) || {}).kind || "",
});
/* totais de natureza da janela escolhida (ou de [start,end] explícito) */
function natureTotalsFor(accountId, winRange, includePositionOnly) {
  const a = accountId ? acc(accountId) : null,
    cur = a ? a.currency : viewCur(),
    todayKey = cfTodayManaus(),
    [start, end] = winRange || spendRangeOf(spendWindowOf(spendWinKey()), todayKey);
  return {
    cur,
    today: todayKey,
    range: [start, end],
    totals: natureTotals(S.txns, spendExtraParts(), {
      ...natureOpts(accountId, cur),
      start,
      end,
      includePositionOnly: !!includePositionOnly,
    }),
  };
}
/* consumo de hoje e dos últimos 7 dias p/ o teto (só moeda em vista) */
function capConsumption() {
  /* teto é da moeda principal: vendo outra moeda, não compara consumo
     dela com um limite pensado em outra (sem conversão inventada) */
  const cur = S.settings.cur || viewCur(),
    todayKey = cfTodayManaus(),
    opts = natureOpts("", cur);
  return {
    cur,
    day: natureTotals(S.txns, spendExtraParts(), { ...opts, start: todayKey, end: todayKey }).consumption,
    week: natureTotals(S.txns, spendExtraParts(), {
      ...opts,
      start: spendWindowRange(7, todayKey)[0],
      end: todayKey,
    }).consumption,
  };
}
/* pior nível do teto (dia × semana) p/ o alerta da linha de naturezas */
function capAlert() {
  const cap = capSettings(S.settings);
  if (!cap.on || (S.settings.cur && viewCur() !== S.settings.cur)) return null;
  const spent = capConsumption(),
    d = capLevel(spent.day, cap.day),
    w = capLevel(spent.week, cap.week),
    rank = { ok: 0, warn: 1, over: 2 },
    worst =
      rank[d.level] >= rank[w.level]
        ? { ...d, label: "dia", spent: spent.day, cap: cap.day }
        : { ...w, label: "7 dias", spent: spent.week, cap: cap.week };
  return { cap, spent, day: d, week: w, worst };
}

/*
 * Consumo por período: chips Hoje|7|15|30 dias|Mês, consumo em destaque e
 * retornável separado (saiu/voltou), transferência/fatura e o alerta do
 * teto. Com accountId, só aquela conta ou cartão (folha da conta, bloco
 * inteiro visível). Sem accountId é a inicial — e lá o detalhe NÃO fica
 * fixo espremendo o círculo (pedido do Sócrates em 26/12/2026 14:51:
 * "so deixe ele aparecer se [clicar] no hoje ou no 7 dias etc, clica ai a
 * informação desce suavemente, clicou fora some, sem expremer a tela",
 * com os ícones de baixo do círculo colados no bloco): na inicial ficam
 * só o rótulo Consumo e os chips; tocar num período faz o detalhe descer
 * suavemente num cartão sobre a tela (sem empurrar círculo nem botões),
 * tocar fora (ou Esc, ou no mesmo período) fecha suavemente e a home
 * volta a respirar. Tocar na linha de naturezas do detalhe abre a folha
 * com posição e teto configurável. Todos os valores via figHTML:
 * privacidade cobre consumo, retornável, transferência e ambíguo.
 */
let SPEND_DETAIL_OPEN = false;
function spendDetailSet(open) {
  SPEND_DETAIL_OPEN = !!open;
  const wrap = $("#app .spendwrap.spendhome");
  if (!wrap) return;
  wrap.classList.toggle("open", SPEND_DETAIL_OPEN);
  const detail = wrap.querySelector(".spenddetail");
  if (detail) {
    detail.toggleAttribute("inert", !SPEND_DETAIL_OPEN);
    detail.setAttribute("aria-hidden", String(!SPEND_DETAIL_OPEN));
  }
  wrap.querySelectorAll(".spchip").forEach(c => c.setAttribute("aria-expanded", String(SPEND_DETAIL_OPEN)));
}
function spendBarHtml(accountId) {
  const win = spendWindowOf(spendWinKey()),
    { cur, totals } = natureTotalsFor(accountId),
    chips = SPEND_WINDOWS.map(
      w =>
        '<button class="spchip" data-act="spend-win" data-v="' +
        w.key +
        '" aria-pressed="' +
        (w.key === win.key) +
        '" aria-label="' +
        esc(w.label) +
        '"' +
        (accountId ? "" : ' aria-expanded="' + SPEND_DETAIL_OPEN + '" aria-controls="spend-detail"') +
        ">" +
        esc(w.short || w.label) +
        "</button>"
    ).join("");
  /* Na inicial o total segue os chips e a rosca de categorias segue o
     período do topo — janelas diferentes de propósito, mas nunca sem
     aviso: quando elas não coincidem, o ≠ explica qual janela é de quem. */
  let note = "Consumo por período: total de " + win.label.toLowerCase(),
    differs = false;
  if (!accountId) {
    const chip = spendRangeOf(win, cfTodayManaus()),
      [hs, he] = range();
    differs = chip[0] !== hs || chip[1] !== he;
    if (differs) note += "; as categorias da rosca seguem o período do topo (" + periodLabel() + ")";
  }
  const alert = accountId ? null : capAlert(),
    capHtml =
      alert && alert.worst.level !== "ok"
        ? '<span class="naturecap ' +
          alert.worst.level +
          '">' +
          (alert.worst.level === "over"
            ? "Teto estourado"
            : hidden()
              ? "Perto do teto"
              : "Teto em " + Math.floor(alert.worst.pct) + "%") +
          "</span>"
        : "";
  const natureBtn =
    '<button class="naturemain" data-act="nature-open" data-v="' +
    esc(accountId || "") +
    '" aria-label="Retornável, transferência e teto de consumo: abrir detalhes">' +
    '<span class="natureitem"><span class="naturelbl">Retornável</span> saiu ' +
    figHTML(money(totals.returnableOut, cur)) +
    " · voltou " +
    figHTML(money(totals.returnableIn, cur)) +
    '</span><span class="natureitem"><span class="naturelbl">Transf./fatura</span> ' +
    figHTML(money(totals.transfer, cur)) +
    "</span>" +
    capHtml +
    "</button>";
  if (accountId)
    return (
      '<div class="spendwrap" data-spendbar="' +
      esc(accountId) +
      '"><div class="spendbar" role="group" aria-label="Consumo por período"><span class="spendlbl">Consumo</span>' +
      '<span class="spendtot">' +
      figHTML(money(totals.consumption, cur)) +
      "</span>" +
      '<span class="spendchips" role="group" aria-label="Período do consumo">' +
      chips +
      "</span>" +
      '</div><div class="naturebar">' +
      natureBtn +
      "</div></div>"
    );
  /* inicial: só rótulo + chips no fluxo; o detalhe desce em cartão sobre
     a tela (.spenddetail), sem ocupar altura nem espremer o círculo */
  return (
    '<div class="spendwrap spendhome' +
    (SPEND_DETAIL_OPEN ? " open" : "") +
    '" data-spendbar="all"><div class="spendbar" role="group" aria-label="Consumo por período"><span class="spendlbl">Consumo</span>' +
    '<span class="spendchev" aria-hidden="true">' +
    ic("down") +
    "</span>" +
    '<span class="spendchips" role="group" aria-label="Período do consumo">' +
    chips +
    "</span></div>" +
    '<div class="spenddetail" id="spend-detail" aria-hidden="' +
    !SPEND_DETAIL_OPEN +
    '"' +
    (SPEND_DETAIL_OPEN ? "" : " inert") +
    '><div class="spenddetail-top"><span class="spendlbl">Consumo · ' +
    esc(win.label.toLowerCase()) +
    '</span><span class="spendtot">' +
    figHTML(money(totals.consumption, cur)) +
    "</span>" +
    (differs
      ? '<button class="spendnote" data-act="spend-note" aria-label="' +
        esc(note) +
        '" title="' +
        esc(note) +
        '">≠</button>'
      : "") +
    '</div><div class="naturebar">' +
    natureBtn +
    "</div></div></div>"
  );
}

/* linha de valor da folha de naturezas (privacidade via figHTML) */
const natureRow = (label, value, cur, cls) =>
  '<div class="naturerow' +
  (cls ? " " + cls : "") +
  '"><span>' +
  esc(label) +
  "</span><b>" +
  figHTML(money(value, cur)) +
  "</b></div>";

/* configuração do teto (folha de naturezas e Configurações): ligar/desligar
   + valores do dia e dos 7 dias; salvar saneia (capSettings) */
/* teto digitado e ainda não salvo: alternar o interruptor ou redesenhar a
   tela não apaga o que ele escreveu (item 36) */
let CAP_TYPED = null;
function capConfigHtml(prefix) {
  const cap = capSettings(S.settings),
    cur = S.settings.cur || viewCur(),
    typed = CAP_TYPED && CAP_TYPED.prefix === prefix ? CAP_TYPED : null;
  return (
    '<div class="capcfg"><div class="setrow"><span class="mid"><div>Teto de consumo</div>' +
    '<div class="s">Alerta ao chegar a 80% e ao estourar. Não bloqueia lançamento.</div></span>' +
    '<button class="sw" role="switch" data-act="cap-toggle" aria-checked="' +
    cap.on +
    '" aria-label="Teto de consumo"></button></div>' +
    '<div class="row"><label class="field"><span>Por dia (' +
    esc(cur) +
    ')</span><input id="' +
    prefix +
    'cap-day" inputmode="decimal" value="' +
    esc(typed ? typed.day : String(cap.day).replace(".", ",")) +
    '"></label><label class="field"><span>Em 7 dias (' +
    esc(cur) +
    ')</span><input id="' +
    prefix +
    'cap-week" inputmode="decimal" value="' +
    esc(typed ? typed.week : String(cap.week).replace(".", ",")) +
    '"></label></div>' +
    '<button class="btn tonal" data-act="cap-save" data-v="' +
    prefix +
    '">Salvar teto</button></div>'
  );
}
function capToggle() {
  S.settings.capOn = !capSettings(S.settings).on;
  save();
  if ($("#sheet .nature-sheet-body")) openNatureSheet(F && F.natureAccount);
  else render();
}
function capSave(prefix) {
  const dayEl = /** @type {HTMLInputElement} */ (document.getElementById(prefix + "cap-day")),
    weekEl = /** @type {HTMLInputElement} */ (document.getElementById(prefix + "cap-week")),
    day = dayEl ? evalAmt(dayEl.value.trim()) : null,
    week = weekEl ? evalAmt(weekEl.value.trim()) : null;
  const missing = [];
  if (!(day > 0)) missing.push([dayEl, "Digite um teto por dia válido (maior que zero)."]);
  if (!(week > 0)) missing.push([weekEl, "Digite um teto em 7 dias válido (maior que zero)."]);
  if (missing.length) {
    missing.forEach(([el, msg], i) => fieldError(el, msg, i === 0));
    return;
  }
  CAP_TYPED = null;
  S.settings.capDay = Math.round(day * 100) / 100;
  S.settings.capWeek = Math.round(week * 100) / 100;
  save();
  snack("Teto de consumo salvo.");
  if ($("#sheet .nature-sheet-body")) openNatureSheet(F && F.natureAccount);
  else render();
}

/*
 * Folha Consumo × retornável × transferência: período escolhido, posição
 * histórica do retornável (saiu/já voltou principal+juros/diferença — a
 * diferença não é "a receber" exato porque o retorno mistura juros) e o
 * teto de consumo com alerta e configuração.
 */
function openNatureSheet(accountId) {
  const win = spendWindowOf(spendWinKey()),
    { cur, today: todayKey, totals } = natureTotalsFor(accountId),
    position = natureTotalsFor(accountId, ["0001-01-01", todayKey], true).totals,
    alert = accountId ? null : capAlert(),
    chips = SPEND_WINDOWS.map(
      w =>
        '<button class="spchip" data-act="nature-win" data-v="' +
        w.key +
        '" aria-pressed="' +
        (w.key === win.key) +
        '">' +
        esc(w.label) +
        "</button>"
    ).join(""),
    capRow = (label, spent, cap, lvl) =>
      '<div class="naturerow caprow ' +
      lvl.level +
      '"><span>' +
      esc(label) +
      (hidden() ? "" : " · " + Math.floor(lvl.pct) + "%") +
      "</span><b>" +
      figHTML(money(spent, cur)) +
      " de " +
      figHTML(money(cap, cur)) +
      "</b></div>" +
      (hidden()
        ? '<div class="goalbar capbar" aria-hidden="true"><span style="width:0%"></span></div>'
        : '<div class="goalbar capbar ' +
          lvl.level +
          '" role="progressbar" aria-valuenow="' +
          Math.min(100, Math.floor(lvl.pct)) +
          '" aria-valuemin="0" aria-valuemax="100" aria-label="' +
          esc(label) +
          '"><span style="width:' +
          Math.min(100, lvl.pct) +
          '%"></span></div>');
  F = { kind: "nature", natureAccount: accountId || "" };
  if (accountId && typeof accOpen === "function") BACKTO = { screen: V.screen, open: () => accOpen(accountId) };
  openSheet(
    "Consumo × retornável",
    '<div class="nature-sheet-body"><div class="spendchips naturechips" role="group" aria-label="Período">' +
      chips +
      '</div><div class="sec">No período (' +
      esc(win.label.toLowerCase()) +
      ")</div>" +
      natureRow("Consumo (gasto de fato)", totals.consumption, cur, "strong") +
      (totals.ambiguous > 0 ? natureRow("…a conferir dentro do consumo", totals.ambiguous, cur, "mutedrow") : "") +
      natureRow("Retornável — saiu", totals.returnableOut, cur) +
      natureRow("Retornável — já voltou", totals.returnableIn, cur) +
      natureRow("Transferência/pagamento de fatura", totals.transfer, cur) +
      '<p class="hint">Empréstimo concedido volta com juros: não entra no consumo, na reflexão nem no teto. ' +
      "Pagamento de fatura também não é gasto novo — a compra já contou no cartão.</p>" +
      '<div class="sec">Posição do retornável (histórico)</div>' +
      natureRow("Saiu", position.returnableOut, cur) +
      natureRow("Já voltou (principal + juros)", position.returnableIn, cur) +
      natureRow("Diferença (saiu − voltou)", position.returnableDiff, cur, "strong") +
      (accountId
        ? ""
        : '<div class="sec">Teto de consumo</div>' +
          (alert
            ? capRow("Hoje", alert.spent.day, alert.cap.day, alert.day) +
              capRow("Últimos 7 dias", alert.spent.week, alert.cap.week, alert.week) +
              (alert.worst.level === "over"
                ? '<p class="hint capwarn">Teto estourado no período de ' + alert.worst.label + ".</p>"
                : alert.worst.level === "warn"
                  ? '<p class="hint capwarn">Perto do teto no período de ' + alert.worst.label + ".</p>"
                  : "")
            : '<p class="hint">Teto desligado.</p>') +
          capConfigHtml("nature-")) +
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

/* contas que podem guardar: ativas e sem ser cartão (cartão é dívida, não poupança) */
const goalAccounts = () => activeAccounts().filter(a => a.type !== "card");

function goalForm(id) {
  const g = id ? (S.goals || []).find(x => x.id === id) : null,
    accounts = goalAccounts();
  if (!accounts.length) return snack("Adicione uma conta primeiro (cartão não guarda meta).");
  if (id && !g) return;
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
  const missing = [];
  if (!name) missing.push([$("#g-name"), "Dê um nome à meta."]);
  if (target == null || target <= 0) missing.push([$("#g-target"), "Digite o valor alvo da meta."]);
  if (!acc(account)) missing.push([$("#g-account"), "Escolha a conta da meta."]);
  if (missing.length) {
    missing.forEach(([el, msg], i) => fieldError(el, msg, i === 0));
    return;
  }
  if (id) {
    const g = (S.goals || []).find(x => x.id === id);
    if (!g) return;
    closeSheet();
    withUndo("Meta salva", () => Object.assign(g, { name, target, account }));
    return;
  }
  const savedRaw = $("#g-saved").value.trim(),
    saved = savedRaw ? evalAmt(savedRaw) : 0;
  if (saved == null || saved < 0) return fieldError($("#g-saved"), "O já guardado precisa ser um valor válido.");
  const goal = { id: "goal-" + newId(), name, target, saved: 0, account };
  const room = goalRoom(goal),
    applied = saved > 0 ? goalApply(goal, saved, room) : null;
  if (saved > 0 && (!applied || applied.applied < saved))
    return fieldError(
      $("#g-saved"),
      "A conta só tem " + money(room, acc(account).currency) + " livres para guardar agora."
    );
  goal.saved = applied ? applied.saved : 0;
  closeSheet();
  withUndo("Meta criada", () => {
    S.goals = (S.goals || []).concat(goal);
  });
}

/* guardar/retirar: folha simples com valor; a reserva muda, o saldo não */
function goalMoveForm(id, dir) {
  const g = (S.goals || []).find(x => x.id === id);
  if (!g) return;
  const a = acc(g.account),
    cur = a ? a.currency : S.settings.cur || "BRL";
  if (dir < 0 && !(Number(g.saved) > 0)) return snack("Essa meta ainda não tem nada guardado.");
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
  if (amt == null || amt <= 0) return fieldError($("#g-amt"), "Digite um valor válido.");
  const a = acc(g.account),
    cur = a ? a.currency : S.settings.cur || "BRL",
    room = dir > 0 ? goalRoom(g) : null,
    res = goalApply(g, dir * amt, room);
  if (!res)
    return fieldError(
      $("#g-amt"),
      dir > 0
        ? "A conta não tem saldo livre para guardar agora."
        : "Só dá para retirar o que está guardado: " + money(g.saved, cur) + "."
    );
  if (res.applied !== dir * amt)
    return fieldError(
      $("#g-amt"),
      dir > 0
        ? "A conta só tem " + money(room, cur) + " livres para guardar agora."
        : "Só dá para retirar o que está guardado: " + money(g.saved, cur) + "."
    );
  closeSheet();
  withUndo(
    dir > 0 ? "Guardado " + money(amt, cur) + " em " + g.name : "Retirado " + money(amt, cur) + " de " + g.name,
    () => {
      g.saved = res.saved;
    }
  );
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
      closeSheet();
      withUndo("Meta excluída", () => {
        S.goals = (S.goals || []).filter(x => x.id !== id);
      });
    },
    { danger: true }
  );
}
