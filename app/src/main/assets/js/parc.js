/*
 * parc.js — Compra parcelada + instituição (item 32 da fila, paridade
 * CapitalFlow 1.0.1128): reconhecer parcela atual/total e o sentido do
 * valor (parcela × total da compra) no aviso do radar, na descrição
 * manual e no extrato, e mostrar a instituição (banco/cartão de origem)
 * em toda notificação/lançamento.
 *
 * Sem migration: a compra é UMA despesa pelo total restante, com as
 * parcelas futuras vinculadas à mesma compra (no cartão do CapitalFlow,
 * pela RPC oficial com p_installment_count = restantes e a marca
 * [PARC_INICIAL:N/M] nas observações, igual ao CF; no cartão local, o
 * metadado `parc` do lançamento guarda número/total/sentido). O consumo
 * conta a despesa uma vez, na data da compra — parcela futura é
 * compromisso de fatura, nunca gasto novo, e o total não se repete a
 * cada mês (item 31 preservado).
 *
 * Regra de ouro (a mesma do CF): padrão explícito reconhece; padrão
 * ambíguo SINALIZA e deixa corrigível na conferência — nunca chuta.
 */
"use strict";

const parcValidPair = (n, total) =>
  Number.isInteger(n) && Number.isInteger(total) && n >= 1 && total >= 2 && total <= 48 && n <= total;

/* Extrai a parcela de um texto (descrição manual ou linha de extrato).
   `context` muda só o padrão nu "N/M": em extrato de fatura ele é a
   parcela da linha (valor = parcela); em descrição solta pode ser data
   ou fração, então sinaliza ambíguo. Devolve {n, total, kind, ambiguous,
   reason} — kind: "per" (valor é o da parcela), "total" (valor é o total
   da compra) ou "amb" (não dá para saber); reason é chave i18n. */
function parseInstallmentText(text, context) {
  const raw = String(text || "")
    .replace(/\s+/g, " ")
    .replace(/(\d)\s*\/\s*(\d)/g, "$1/$2")
    .replace(/(\d)\s*\/\s*(\d)/g, "$1/$2");
  if (!raw.trim()) return null;
  const found = [];
  const ranges = [];
  const push = (hint, match) => {
    if (!hint) return;
    found.push(hint);
    if (match && match.index !== undefined) ranges.push([match.index, match.index + match[0].length]);
  };
  const overlaps = match =>
    match.index !== undefined && ranges.some(([s, e]) => match.index < e && match.index + match[0].length > s);
  const hint = (n, total, kind, ambiguous, reason) => ({
    n,
    total,
    kind,
    ambiguous: !!ambiguous,
    reason: reason || "",
  });

  /* "parcela 2 de 10" / "parc. 2/10": valor = parcela */
  for (const m of raw.matchAll(/\bparc(?:ela)?\.?\s*(\d{1,2})\s*(?:de|\/)\s*(\d{1,2})\b/gi)) {
    if (parcValidPair(+m[1], +m[2])) push(hint(+m[1], +m[2], "per"), m);
  }
  for (const m of raw.matchAll(/\b(\d{1,2})\s*[ªa]\s*(?:parcela\s*)?(?:de|\/)\s*(\d{1,2})\b/gi)) {
    if (parcValidPair(+m[1], +m[2]) && (/parcela/i.test(m[0]) || context === "statement"))
      push(hint(+m[1], +m[2], "per"), m);
  }
  /* "10x de R$ 100" / "10 parcelas de R$ 100": valor = parcela, compra
     nova. Em extrato não informa a parcela atual: ambíguo. */
  for (const m of raw.matchAll(/\b(\d{1,2})\s*(?:x|parcelas?)\s+de\s+R\$\s*([\d.]{1,15}(?:,\d{2})?)?/gi)) {
    if (!parcValidPair(1, +m[1])) continue;
    const h = context === "statement" ? hint(1, +m[1], "amb", true, "parc.reasonNoCurrent") : hint(1, +m[1], "per");
    if (m[2]) h.perCents = Math.round(parseFloat(m[2].replace(/\./g, "").replace(",", ".")) * 100);
    push(h, m);
  }
  /* "em 10x" / "parcelado em 10 vezes": valor = total (fora de extrato) */
  for (const m of raw.matchAll(/\b(?:parcelad[oa]\s+)?em\s+(\d{1,2})\s*(?:x|vezes|parcelas?)\b(?!\s+de\s+R\$)/gi)) {
    if (!parcValidPair(1, +m[1])) continue;
    push(context === "statement" ? hint(1, +m[1], "amb", true, "parc.reasonNoCurrent") : hint(1, +m[1], "total"), m);
  }
  /* em extrato, "2 de 12" solto também é a parcela da linha */
  if (context === "statement") {
    for (const m of raw.matchAll(/\b(\d{1,2})\s+de\s+(\d{1,2})\b/gi)) {
      if (!overlaps(m) && parcValidPair(+m[1], +m[2])) push(hint(+m[1], +m[2], "per"), m);
    }
  }
  /* padrão nu "2/10" (sem data completa colada: "02/10/2026" é data) */
  for (const m of raw.matchAll(
    /(?<![\d/])(?<![Ee][Mm] )(?<![Ee][Mm]  )(?<![Dd][Ii][Aa] )(?<![Dd][Ii][Aa]  )(?<![Dd][Aa][Tt][Aa] )(\d{1,2})\s*\/\s*(\d{1,2})(?![\d/])/g
  )) {
    if (overlaps(m) || !parcValidPair(+m[1], +m[2])) continue;
    push(context === "statement" ? hint(+m[1], +m[2], "per") : hint(+m[1], +m[2], "amb", true, "parc.reasonBare"), m);
  }
  /* "10x" solto: parcelada, mas o valor pode ser total ou parcela */
  for (const m of raw.matchAll(/\b(\d{1,2})\s*x\b/gi)) {
    if (!overlaps(m) && parcValidPair(1, +m[1])) push(hint(1, +m[1], "amb", true, "parc.reasonLoose"), m);
  }
  if (!found.length) return null;
  const explicit = found.filter(h => !h.ambiguous);
  const pool =
    explicit.length && explicit.every(h => found.every(o => o.n === h.n && o.total === h.total)) ? explicit : found;
  const distinct = new Map(pool.map(h => [h.n + "/" + h.total + "/" + h.kind, h]));
  if (distinct.size > 1) return { ...pool[0], kind: "amb", ambiguous: true, reason: "parc.reasonConflict" };
  return pool[0];
}

/* Deriva parcela/total/restante em centavos a partir do valor informado
   e do sentido dele. Mesma distribuição da RPC do CF: parcela base
   truncada e resto de centavos na última — restante exato. */
function parcAmounts(cents, n, total, kind) {
  const safe = Math.max(0, Math.round(cents) || 0);
  const tot = Math.min(48, Math.max(1, Math.trunc(total) || 1));
  const num = Math.min(tot, Math.max(1, Math.trunc(n) || 1));
  const remaining = tot - num + 1;
  if (kind === "per") return { perCents: safe, totalCents: safe * tot, remaining, remainingCents: safe * remaining };
  const base = tot > 0 ? Math.trunc(safe / tot) : safe;
  return { perCents: base, totalCents: safe, remaining, remainingCents: safe - base * (num - 1) };
}

/* O metadado guardado no lançamento: {n, total, kind, perCents,
   totalCents}. Só existe em despesa parcelada (total >= 2). */
function parcMeta(n, total, kind, cents) {
  const a = parcAmounts(cents, n, total, kind);
  return {
    n: Math.min(total, Math.max(1, Math.trunc(n) || 1)),
    total: Math.trunc(total),
    kind: kind === "total" ? "total" : "per",
    perCents: a.perCents,
    totalCents: a.totalCents,
  };
}

/* A parcela de um lançamento já gravado: o metadado `parc` quando há;
   senão, padrão explícito na descrição (lançamento antigo/manual sem
   metadado) só rotula — sem inventar total da compra. */
function parcOf(t) {
  if (!t || t.type !== "expense") return null;
  const p = t.parc;
  if (p && p.off) return null; // À vista decidido: descrição não recria parcela
  if (p && parcValidPair(Math.trunc(p.n), Math.trunc(p.total))) {
    const n = Math.trunc(p.n),
      total = Math.trunc(p.total),
      remaining = total - n + 1;
    const perCents =
      Number.isInteger(Number(p.perCents)) && Number(p.perCents) >= 0 && p.perCents !== "" && p.perCents != null
        ? Math.round(p.perCents)
        : Math.round((Number(t.amount) * 100) / remaining);
    return {
      n,
      total,
      remaining,
      kind: p.kind === "total" ? "total" : "per",
      perCents,
      totalCents: Number(p.totalCents) > 0 ? Math.round(p.totalCents) : perCents * total,
      approx: !(Number(p.totalCents) > 0),
    };
  }
  const h = parseInstallmentText([t.payee, t.note].filter(Boolean).join(" "), "manual");
  if (h && !h.ambiguous)
    return { n: h.n, total: h.total, remaining: h.total - h.n + 1, kind: h.kind, perCents: 0, totalCents: 0 };
  return null;
}

/* Rótulo curto e honesto: "Parcela 2/10" (ambíguo ganha "? confira") */
const parcLabel = (n, total, ambiguous) =>
  total >= 2 ? T(ambiguous ? "parc.labelCheck" : "parc.label", { n, total }) : "";

/* Instituição da conta/cartão para exibição em lançamento, extrato,
   histórico e seletores: "Bradesco · PM", "Nubank", "Bradesco •••• 5555".
   Apelido que já nomeia o banco ("Bradesco PM") fica como está; chave
   interna ("bradesco_cartoes") nunca é nome de exibição. */
function accInstLabel(a) {
  if (!a) return "";
  const name = String(a.name || "")
    .replace(/\s+/g, " ")
    .trim();
  if (a.type === "cash") return name || T("parc.cash");
  const brand = bankLogo(accEmb(a).i) || findBankBrand(a.inst, name);
  const rawInst = String(a.inst || "")
    .replace(/\s+/g, " ")
    .trim();
  const inst = (brand && brand.name) || (rawInst && !/^[a-z0-9]+(?:[_-][a-z0-9]+)+$/.test(rawInst) ? rawInst : "");
  let label = name;
  if (inst && name) {
    if (inst.toLowerCase() === name.toLowerCase()) label = inst;
    else if (!name.toLowerCase().includes(inst.toLowerCase())) label = inst + " · " + name;
  } else label = inst || name;
  if (a.type === "card" && label && !/final\s*:?\s*\d{4}\b/i.test(label)) {
    const meta = typeof sbLoadCardMeta === "function" ? sbLoadCardMeta()[a.id] : null;
    if (meta && /^\d{4}$/.test(meta.last4 || "")) label += " •••• " + meta.last4;
  }
  return label;
}

/* Parcelas futuras vinculadas de um cartão local, derivadas do metadado
   da compra (sem lançamento novo, sem repetir o total no consumo): cada
   parcela restante depois da atual, com mês e valor — a última absorve
   os centavos do resto, igual à distribuição da RPC. No cartão do
   CapitalFlow quem manda é o extrato da fatura (supabase.js). */
function parcFutureHtml(a) {
  if (!a || a.type !== "card" || String(a.id).startsWith("cf-card-")) return "";
  const rows = [];
  for (const t of S.txns) {
    if (t.account !== a.id || t.type !== "expense" || !t.parc) continue;
    const parc = parcOf(t);
    if (!parc || parc.remaining < 2) continue;
    const remainingCents = Math.max(0, Math.round(Number(t.amount) * 100));
    if (!remainingCents) continue;
    const perCents =
      parc.perCents > 0 && parc.perCents * (parc.remaining - 1) <= remainingCents
        ? parc.perCents
        : Math.floor(remainingCents / parc.remaining);
    const [y, m] = String(t.date).split("-").map(Number);
    for (let k = parc.n + 1; k <= parc.total; k++) {
      const idx = k - parc.n; // meses depois da parcela atual
      const due = new Date(y, m - 1 + idx, 1);
      const cents = Math.max(0, k === parc.total ? remainingCents - perCents * (parc.remaining - 1) : perCents);
      rows.push({
        due: due.getFullYear() + "-" + String(due.getMonth() + 1).padStart(2, "0"),
        desc: (t.payee || t.note || "").trim(),
        n: k,
        total: parc.total,
        cents,
      });
    }
  }
  const currentMonth = today().slice(0, 7);
  const future = rows.filter(r => r.due >= currentMonth);
  if (!future.length) return "";
  future.sort((x, z) => x.due.localeCompare(z.due) || x.desc.localeCompare(z.desc));
  const visible = future.slice(0, 24);
  return (
    '<div class="card"><h3>' +
    TH("parc.futureTitle") +
    '</h3><div class="list">' +
    visible
      .map(
        r =>
          '<div class="tx stk"><span class="mid"><span class="d" dir="auto">' +
          esc(r.desc || parcLabel(r.n, r.total)) +
          '</span><span class="s">' +
          esc(parcLabel(r.n, r.total) + " · " + r.due.slice(5) + "/" + r.due.slice(0, 4) + " · " + accInstLabel(a)) +
          '</span></span><span class="a">' +
          esc(hideFig(money(r.cents / 100, a.currency))) +
          "</span></div>"
      )
      .join("") +
    "</div>" +
    (future.length > visible.length
      ? '<p class="muted small" style="margin:8px 0 0">' +
        esc(T("parc.futureMore", { count: future.length - visible.length })) +
        "</p>"
      : "") +
    '</div><div class="gap"></div>'
  );
}
