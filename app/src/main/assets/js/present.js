/*
 * present.js — As apresentações da inicial (22/12/2026, pedido do Sócrates: "dinamizar as
 * apresentações da home — modalidades mudarem automaticamente a cada X minutos").
 * Cinco jeitos de ver o MESMO período, com a mesma regra e os mesmos totais da rosca
 * (spendItems no período atual, montado em screens.js): círculo (ring.js), barras
 * horizontais, mapa de calor, linha do tempo dia a dia e resumo em texto. A escolha e a
 * rotação automática moram em Configurações (settings.homeView / settings.homeRotate,
 * minutos; 0 = rotação desligada) e a troca só acontece com a inicial visível, nenhuma
 * folha/teclado aberto e sem interação recente — sempre com fade, na mesma caixa da rosca,
 * para a inicial fixa (100dvh) não pular.
 */
"use strict";

const PRES_VIEWS = ["ring", "bars", "heat", "timeline", "text"];
const PRES_ROTATE = [0, 1, 5, 15, 30]; // minutos; 0 desliga a rotação
const presView = () => (PRES_VIEWS.includes(S.settings.homeView) ? S.settings.homeView : "ring");
const presRotateMin = () => (PRES_ROTATE.includes(S.settings.homeRotate) ? S.settings.homeRotate : 0);

/* o período em partes (categoria ou Taxas), maior primeiro — a mesma conta da rosca */
function presParts(cats, o) {
  const parts = Object.entries(o.by)
    .filter(([, v]) => v > 0)
    .map(([id, v]) => ({
      id,
      v: rnd(v),
      c: id === CHARGES ? null : cat(id),
      name: id === CHARGES ? T("summary.charges") : catName(cat(id)),
      col: id === CHARGES ? CHARGES_C : cat(id).c,
    }))
    .sort((a, b) => b.v - a.v);
  if (parts.length) return parts;
  return cats.slice(0, 6).map(c => ({ id: c.id, v: 0, c, name: catName(c), col: c.c }));
}
/* gasto por dia do período (a mesma regra), do primeiro ao último dia da janela */
function presDays(o) {
  const n = Math.max(1, daysBetween(o.ps, o.pe) + 1),
    byDay = {};
  (o.items || []).forEach(x => (byDay[x.date] = (byDay[x.date] || 0) + x.amount));
  const days = [];
  for (let i = 0; i < n; i++) {
    const d = addDays(o.ps, i);
    days.push({ d, v: rnd(byDay[d] || 0) });
  }
  return days;
}
const presShare = (v, spent) => (spent > 0 && v > 0 ? percent(Math.max(1, Math.round((v / spent) * 100))) : "");
/* concentração: quanto as n maiores partes somam do total (barras e texto) */
const presTopShare = (parts, spent) =>
  presShare(
    parts.slice(0, 3).reduce((q, x) => q + x.v, 0),
    spent
  );
/* lançamentos por parte (o item já traz a categoria; Taxas também) */
function presCounts(o) {
  const by = {};
  (o.items || []).forEach(x => x.cat && (by[x.cat] = (by[x.cat] || 0) + 1));
  return by;
}
/* a faixa de números no pé da apresentação: rótulo pequeno + valor, sempre 3 células */
const presStats = cells =>
  '<div class="hv-stats">' +
  cells.map(([k, v]) => "<span><small>" + k + "</small><b>" + v + "</b></span>").join("") +
  "</div>";
/* o dia da semana que mais gastou no período (padrão semanal do mapa de calor) */
function presWeekdayPeak(days) {
  const by = [0, 0, 0, 0, 0, 0, 0];
  days.forEach(x => (by[parseISO(x.d).getDay()] += x.v));
  const d = by.indexOf(Math.max(...by));
  return by[d] > 0 ? capFirst(weekdayName(d, "short")).replace(/\.$/, "") : "—";
}
const presDayLabel = d =>
  parseISO(d).toLocaleDateString(DATE_LOC, { day: "numeric", month: "short" }).replace(/\.$/, "");

/* cabeçalho comum das apresentações que não são o círculo: nome da modalidade, o total do
   período (o mesmo do centro da rosca) e os pontinhos da rotação; tocar abre a folha Gastos,
   como tocar o centro da rosca */
function presHead(view, o, right) {
  const dots = PRES_VIEWS.map(k => '<i class="' + (k === view ? "on" : "") + '"></i>').join("");
  return (
    '<button class="hv-head" data-act="summary" aria-label="' +
    TH("ring.summary", { spent: money(o.spent, o.cur) }) +
    '"><span class="hv-ht"><span class="hv-k">' +
    TH("pres." + view) +
    '</span><span class="hv-total">' +
    esc(money(o.spent, o.cur, true)) +
    (o.got ? '<span class="hv-got">+' + esc(money(o.got, o.cur, true)) + "</span>" : "") +
    '</span></span><span class="hv-hr">' +
    (right ? '<span class="hv-right">' + right + "</span>" : "") +
    '<span class="hv-dots" aria-hidden="true">' +
    dots +
    "</span></span></button>"
  );
}
/* uma linha de categoria tocável (abre o lançamento na categoria, como o tile da rosca);
   Taxas não é categoria: abre a folha Gastos */
function presRow(p, o, inner) {
  const share = presShare(p.v, o.spent);
  return (
    '<button class="hv-row" data-act="' +
    (p.id === CHARGES ? "summary" : "add-cat") +
    '" data-v="' +
    esc(p.id) +
    '" aria-label="' +
    (share
      ? TH("ring.addShare", { cat: p.name, share })
      : p.id === CHARGES
        ? TH("summary.charges")
        : TH("ring.add", { cat: p.name })) +
    '">' +
    inner +
    "</button>"
  );
}
function presBars(cats, o, W) {
  const parts = presParts(cats, o),
    /* quantas linhas cabem na caixa sem apertar o alvo de 48px; o resto vira "Outros" */
    counts = presCounts(o),
    /* a faixa de números no pé (top 3/categorias/lançamentos) toma o lugar de ~1 linha */
    room = Math.max(3, Math.min(6, Math.floor((W - 124) / 48))),
    top = parts.length > room ? parts.slice(0, room - 1) : parts,
    rest = parts.length > room ? parts.slice(room - 1) : [],
    max = Math.max(1, ...parts.map(p => p.v));
  let h = presHead("bars", o, o.spent > 0 ? TH("pres.topShare", { share: presShare(parts[0].v, o.spent) }) : "");
  h += '<div class="hv-rows">';
  top.forEach(p => {
    h += presRow(
      p,
      o,
      (p.c ? emblem(p.c, "sm") : '<span class="hv-dot" style="background:' + p.col + '"></span>') +
        '<span class="hv-mid"><span class="hv-name" dir="auto">' +
        esc(p.name) +
        (counts[p.id] > 1 ? '<small class="hv-count">×' + counts[p.id] + "</small>" : "") +
        '</span><span class="hv-track"><span class="hv-fill" style="width:' +
        Math.max(p.v > 0 ? 3 : 0, (p.v / max) * 100).toFixed(1) +
        "%;background:" +
        p.col +
        '"></span></span></span><span class="hv-val"><b>' +
        esc(money(p.v, o.cur, true)) +
        "</b><small>" +
        esc(presShare(p.v, o.spent)) +
        "</small></span>"
    );
  });
  if (rest.length) {
    const v = rnd(rest.reduce((q, p) => q + p.v, 0));
    h +=
      '<button class="hv-row" data-act="summary" aria-label="' +
      TH("pres.others") +
      '"><span class="hv-dot" style="background:var(--outline)"></span><span class="hv-mid"><span class="hv-name">' +
      TH("pres.others") +
      '</span><span class="hv-track"><span class="hv-fill" style="width:' +
      Math.max(3, (v / max) * 100).toFixed(1) +
      '%;background:var(--outline)"></span></span></span><span class="hv-val"><b>' +
      esc(money(v, o.cur, true)) +
      "</b><small>" +
      esc(presShare(v, o.spent)) +
      "</small></span></button>";
  }
  h += "</div>";
  if (o.spent > 0)
    h += presStats([
      [TH("pres.top3"), esc(presTopShare(parts, o.spent))],
      [TH("pres.cats"), String(parts.filter(p => p.v > 0).length)],
      /* o.items are the period's expenses only (the card below counts every entry, loans included): say so */
      [TH("history.kind.out"), String((o.items || []).length)],
    ]);
  return h;
}
/* mapa de calor: intensidade por dia do período (ano vira mês a mês; janela longa, semana a
   semana). A cor é uma escala quente única — quem manda é a intensidade, não a categoria. */
function presHeat(cats, o, W) {
  const days = presDays(o);
  let cells, cols, peak;
  if (days.length > 92) {
    /* ano (ou janela maior): 12 meses */
    const byMonth = {};
    days.forEach(x => (byMonth[x.d.slice(0, 7)] = (byMonth[x.d.slice(0, 7)] || 0) + x.v));
    cells = Object.keys(byMonth)
      .sort()
      .map(m => ({
        label: parseISO(m + "-01")
          .toLocaleDateString(DATE_LOC, { month: "short" })
          .replace(/\.$/, ""),
        v: rnd(byMonth[m]),
        d: m + "-01",
      }));
    cols = 4;
  } else if (days.length > 31) {
    cells = [];
    for (let i = 0; i < days.length; i += 7) {
      const chunk = days.slice(i, i + 7);
      cells.push({ label: String(+chunk[0].d.slice(8)), v: rnd(chunk.reduce((q, x) => q + x.v, 0)), d: chunk[0].d });
    }
    cols = 7;
  } else if (o.ps.slice(0, 7) === o.pe.slice(0, 7)) {
    /* mês (ou menos no mesmo mês): calendário de verdade, semanas começando no dia das Configurações;
       fora da janela fica apagado — o total continua sendo só o do período */
    const first = o.ps.slice(0, 7) + "-01",
      lead = (parseISO(first).getDay() - S.settings.week + 7) % 7,
      inWin = {};
    days.forEach(x => (inWin[x.d] = x.v));
    cells = [];
    for (let i = 0; i < lead; i++) cells.push(null);
    const monthLen = monthDays(o.ps.slice(0, 7));
    for (let d = 1; d <= monthLen; d++) {
      const isoDay = o.ps.slice(0, 8) + pad(d);
      cells.push({ label: String(d), v: inWin[isoDay] || 0, d: isoDay, out: !(isoDay in inWin) });
    }
    while (cells.length % 7) cells.push(null);
    cols = 7;
  } else {
    /* intervalo curto (<= 31 dias) cruzando a virada do mês: grade semanal cobrindo toda a janela */
    const lead = (parseISO(days[0].d).getDay() - S.settings.week + 7) % 7;
    cells = [];
    for (let i = 0; i < lead; i++) cells.push(null);
    days.forEach(x => cells.push({ label: String(+x.d.slice(8)), v: x.v, d: x.d, out: false }));
    while (cells.length % 7) cells.push(null);
    cols = 7;
  }
  peak = cells.filter(Boolean).reduce((a, c) => (c.v > (a ? a.v : 0) ? c : a), null);
  const max = Math.max(1, ...cells.filter(Boolean).map(c => c.v)),
    avg = days.length ? o.spent / days.length : 0;
  let h = presHead("heat", o, TH("summary.avg", { amount: money(avg, o.cur, true) }));
  if (cols === 7 && days.length <= 31) {
    h += '<div class="hv-week" aria-hidden="true">';
    for (let i = 0; i < 7; i++) h += "<span>" + esc(weekdayName((S.settings.week + i) % 7, "narrow")) + "</span>";
    h += "</div>";
  }
  h +=
    '<div class="hv-heat" style="--cols:' +
    cols +
    '" role="img" aria-label="' +
    TH("pres.heatSay", {
      spent: money(o.spent, o.cur),
      peak: peak && peak.v > 0 ? money(peak.v, o.cur) : money(0, o.cur),
      day: peak ? presDayLabel(peak.d) : "",
    }) +
    '">';
  cells.forEach(c => {
    if (!c) {
      h += '<span class="hv-cell blank"></span>';
      return;
    }
    const t = c.v > 0 ? 0.16 + 0.84 * Math.pow(c.v / max, 0.6) : 0;
    h +=
      '<span class="hv-cell' +
      (c.out ? " out" : "") +
      (peak && c === peak && c.v > 0 ? " peak" : "") +
      '"' +
      (t
        ? ' style="background:rgba(240,84,40,' + t.toFixed(2) + ");color:" + (t > 0.55 ? "#fff" : "inherit") + '"'
        : "") +
      ">" +
      esc(c.label) +
      "</span>";
  });
  h += "</div>";
  h +=
    '<div class="hv-foot"><span>' +
    TH("pres.less") +
    '</span><span class="hv-scale" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i></span><span>' +
    TH("pres.more") +
    "</span>" +
    (peak && peak.v > 0
      ? '<b class="hv-peak">' +
        TH("pres.peakDay", { day: presDayLabel(peak.d), amount: money(peak.v, o.cur, true) }) +
        "</b>"
      : "") +
    "</div>";
  /* caixa baixa (inicial encolhida): as células mandam, a faixa espera — sem apertar */
  if (o.spent > 0 && (W || 330) >= 300)
    h += presStats([
      [TH("pres.peakDayLabel"), esc(peak && peak.v > 0 ? presDayLabel(peak.d) : "—")],
      [TH("pres.daysWithSpend"), days.filter(x => x.v > 0).length + "/" + days.length],
      [TH("pres.weekdayPeak"), esc(presWeekdayPeak(days))],
    ]);
  return h;
}
/* linha do tempo: gasto dia a dia do período, com o pico marcado e a média diária */
function presTimeline(cats, o) {
  const days = presDays(o),
    max = Math.max(1, ...days.map(x => x.v)),
    peak = days.reduce((a, x) => (x.v > a.v ? x : a), days[0]),
    avg = days.length ? o.spent / days.length : 0,
    W = 100,
    H = 46,
    px = i => (days.length < 2 ? W / 2 : 2 + (i / (days.length - 1)) * (W - 4)),
    py = v => H - 3 - (v / max) * (H - 10),
    pts = days.map((x, i) => px(i).toFixed(1) + "," + py(x.v).toFixed(1)).join(" "),
    pi = days.indexOf(peak),
    /* tendência: média diária da 2ª metade do período contra a 1ª */
    half = Math.max(1, Math.floor(days.length / 2)),
    avgA = days.slice(0, half).reduce((q, x) => q + x.v, 0) / half,
    avgB = days.slice(half).reduce((q, x) => q + x.v, 0) / Math.max(1, days.length - half),
    trend =
      avgA > 0 && days.length > 3
        ? (avgB >= avgA ? "▲ +" : "▼ −") + percent(Math.round(Math.abs(avgB / avgA - 1) * 100))
        : "—";
  let h = presHead("timeline", o, TH("summary.avg", { amount: money(avg, o.cur, true) }));
  h +=
    '<button class="hv-chart" data-act="summary" aria-label="' +
    TH("pres.timelineSay", {
      spent: money(o.spent, o.cur),
      peak: money(peak.v, o.cur),
      day: presDayLabel(peak.d),
    }) +
    '"><svg viewBox="0 0 ' +
    W +
    " " +
    H +
    '" preserveAspectRatio="none" aria-hidden="true">' +
    '<defs><linearGradient id="hv-grad" x1="0" y1="0" x2="0" y2="1">' +
    '<stop offset="0" stop-color="#e0578c" stop-opacity=".45"/>' +
    '<stop offset="1" stop-color="#e0578c" stop-opacity=".02"/></linearGradient></defs>' +
    (days.length > 1
      ? '<polygon points="' +
        px(0).toFixed(1) +
        "," +
        H +
        " " +
        pts +
        " " +
        px(days.length - 1).toFixed(1) +
        "," +
        H +
        '" fill="url(#hv-grad)"/>' +
        '<polyline points="' +
        pts +
        '" fill="none" stroke="#e0578c" stroke-width="1.6" stroke-linejoin="round" stroke-linecap="round" vector-effect="non-scaling-stroke"/>'
      : "") +
    (avg > 0 && days.length > 1
      ? '<line x1="2" x2="' +
        (W - 2) +
        '" y1="' +
        py(avg).toFixed(1) +
        '" y2="' +
        py(avg).toFixed(1) +
        '" stroke="var(--outline)" stroke-width="1" stroke-dasharray="3 3" vector-effect="non-scaling-stroke"/>'
      : "") +
    (peak.v > 0
      ? '<circle cx="' +
        px(pi).toFixed(1) +
        '" cy="' +
        py(peak.v).toFixed(1) +
        '" r="2.4" fill="#e0578c" stroke="var(--surface)" stroke-width="1.2"/>'
      : "") +
    "</svg>" +
    (peak.v > 0
      ? '<span class="hv-tip" style="left:' +
        Math.min(88, Math.max(12, px(pi))) +
        '%"><small>' +
        TH("pres.peak") +
        "</small><b>" +
        esc(money(peak.v, o.cur, true)) +
        "</b><small>" +
        esc(presDayLabel(peak.d)) +
        "</small></span>"
      : "") +
    '<span class="hv-axis"><span>' +
    esc(presDayLabel(days[0].d)) +
    "</span><span>" +
    esc(presDayLabel(days[Math.floor(days.length / 2)].d)) +
    "</span><span>" +
    esc(presDayLabel(days[days.length - 1].d)) +
    "</span></span></button>";
  h += presStats([
    [TH("pres.trend"), esc(trend)],
    [TH("pres.peakDayLabel"), esc(peak.v > 0 ? presDayLabel(peak.d) : "—")],
    [TH("pres.daysWithSpend"), days.filter(x => x.v > 0).length + "/" + days.length],
  ]);
  return h;
}
/* resumo em texto: a leitura do período em frases, com as maiores categorias tocáveis */
function presText(cats, o, W) {
  const parts = presParts(cats, o).filter(p => p.v > 0),
    days = presDays(o),
    peak = days.reduce((a, x) => (x.v > a.v ? x : a), days[0]),
    avg = days.length ? o.spent / days.length : 0,
    room = Math.max(2, Math.min(4, Math.floor((W - 282) / 52)));
  let h = presHead("text", o, "");
  h += '<div class="hv-say">';
  if (!o.spent) {
    h += "<p>" + TH("pres.noSpend") + "</p>";
  } else {
    h +=
      "<p>" +
      TH("pres.saySpent", { amount: { html: "<b>" + esc(money(o.spent, o.cur, true)) + "</b>" } }) +
      (parts.length
        ? " " +
          TH("pres.sayTop", {
            cat: { html: "<b>" + bdi(parts[0].name) + "</b>" },
            share: presShare(parts[0].v, o.spent),
          })
        : "") +
      (parts.length > 1 ? " " + TH("pres.sayTop3", { share: presTopShare(parts, o.spent) }) : "") +
      "</p><p>" +
      TH("pres.sayPeak", {
        day: presDayLabel(peak.d),
        amount: { html: "<b>" + esc(money(peak.v, o.cur, true)) + "</b>" },
        avg: money(avg, o.cur, true),
      }) +
      " " +
      TH("pres.sayBalance", {
        amount: { html: "<b>" + esc(money(rnd((o.got || 0) - o.spent), o.cur, true)) + "</b>" },
      }) +
      "</p>";
  }
  h += "</div>";
  if (parts.length) {
    h += '<div class="hv-rows hv-mini">';
    parts.slice(0, room).forEach(p => {
      h += presRow(
        p,
        o,
        (p.c ? emblem(p.c, "sm") : '<span class="hv-dot" style="background:' + p.col + '"></span>') +
          '<span class="hv-mid"><span class="hv-name" dir="auto">' +
          esc(p.name) +
          '</span></span><span class="hv-val"><b>' +
          esc(money(p.v, o.cur, true)) +
          "</b><small>" +
          esc(presShare(p.v, o.spent)) +
          "</small></span>"
      );
    });
    h += "</div>";
  }
  return h;
}
/* a caixa da apresentação: exatamente a da rosca (largura, altura e margens), para trocar
   de modalidade sem a inicial pular nem rolar */
function presHTML(cats, o) {
  HOME_RING = [cats, o]; // fitHomeRing encolhe/redesenha a apresentação como fazia com a rosca
  const view = presView();
  if (view === "ring") return ringHTML(cats, o);
  const homefix = document.body.classList.contains("homefix"),
    floor = homefix ? 160 : 240,
    W = Math.max(
      floor,
      Math.min(RINGW || $("#app").clientWidth - 24, homefix ? Math.max(floor, HOME_FULL_H - 333) : Infinity)
    ),
    inner =
      view === "bars"
        ? presBars(cats, o, W)
        : view === "heat"
          ? presHeat(cats, o, W)
          : view === "timeline"
            ? presTimeline(cats, o)
            : presText(cats, o, W);
  return (
    '<div class="hv" id="ring" data-view="' +
    view +
    '" role="group" aria-label="' +
    TH("pres." + view) +
    '" style="' +
    (RINGW
      ? "width:" +
        W.toFixed(1) +
        "px;margin:" +
        (document.body.classList.contains("land") ? "0 auto" : homefix ? "auto 0 0" : "4px auto 0") +
        ";"
      : "") +
    "height:" +
    W.toFixed(1) +
    'px">' +
    inner +
    "</div>"
  );
}

/* --- rotação automática ---------------------------------------------------------------
   Só com a inicial na tela, o app visível, nenhuma folha/diálogo aberto (o teclado vive
   dentro da folha) e sem toque recente: interagir pausa e o relógio recomeça. A troca é
   um fade da caixa inteira; quem pede menos movimento troca sem animação. */
let PRES_TIMER = null,
  PRES_TOUCH_AT = Date.now(),
  PRES_FADE = false;
const presBlocked = () =>
  PRES_FADE ||
  V.screen !== "home" ||
  document.hidden ||
  !!$("#sheet").innerHTML ||
  !!$("#sheet2").innerHTML ||
  !!$("#pop").innerHTML ||
  !$("#ring");
function presSchedule() {
  clearTimeout(PRES_TIMER);
  PRES_TIMER = null;
  const min = presRotateMin();
  if (!min || V.screen !== "home") return;
  const wait = Math.max(1000, min * 60000 - (Date.now() - PRES_TOUCH_AT));
  PRES_TIMER = setTimeout(presRotate, wait);
}
function presRotate() {
  PRES_TIMER = null;
  if (presBlocked() || Date.now() - PRES_TOUCH_AT < presRotateMin() * 60000 - 500) {
    presSchedule(); // folha aberta / toque recente: tenta de novo depois do intervalo
    return;
  }
  const next = PRES_VIEWS[(PRES_VIEWS.indexOf(presView()) + 1) % PRES_VIEWS.length];
  const box = $("#ring"),
    still = matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (!box || still) {
    S.settings.homeView = next;
    save();
    PRES_TOUCH_AT = Date.now();
    render();
    presSchedule();
    return;
  }
  PRES_FADE = true;
  box.classList.add("hv-out");
  setTimeout(() => {
    PRES_FADE = false;
    if (!presBlocked()) {
      S.settings.homeView = next;
      save();
      PRES_TOUCH_AT = Date.now();
      render();
    } else {
      const cur = $("#ring");
      if (cur) cur.classList.remove("hv-out");
    }
    presSchedule();
  }, 260);
}
/* qualquer toque/tecla na inicial adia a troca: nunca trocar debaixo do dedo */
["pointerdown", "keydown"].forEach(t =>
  document.addEventListener(
    t,
    () => {
      if (V.screen !== "home") return;
      PRES_TOUCH_AT = Date.now();
      if (presRotateMin()) presSchedule();
    },
    true
  )
);
document.addEventListener("visibilitychange", () => {
  if (!document.hidden) {
    PRES_TOUCH_AT = Date.now();
    presSchedule();
  } else clearTimeout(PRES_TIMER);
});
/* pré-visualização viva nas Configurações (23/12/2026, print do Sócrates: "a
   pré-visualização nao acontece"): a modalidade selecionada renderizada de verdade, em
   tamanho legível, com as categorias reais da pessoa e valores de exemplo determinísticos
   — tocar numa modalidade troca a prévia na hora. É só leitura: inert, sem roubar toque
   nem foco, e nenhum valor de exemplo entra em conta alguma. */
function presPreviewHtml(view) {
  const cats = outCats().slice(0, 6),
    vals = [1280, 842.3, 412.8, 386.5, 312, 298.07],
    by = {},
    items = [],
    ps = today().slice(0, 8) + "01",
    pe = monthEnd(today().slice(0, 7));
  cats.forEach((c, i) => {
    by[c.id] = vals[i];
    [3, 7, 12, 18].forEach((d, j) =>
      items.push({
        date: ps.slice(0, 8) + pad(Math.min(d + i, monthDays(ps.slice(0, 7)))),
        amount: vals[i] / (j + 2),
        cat: c.id,
      })
    );
  });
  const o = {
    by,
    items,
    ps,
    pe,
    spent: rnd(vals.slice(0, cats.length).reduce((a, v) => a + v, 0)),
    got: 6500,
    cur: S.settings.cur || "BRL",
  };
  const inner =
    view === "bars"
      ? presBars(cats, o, 330)
      : view === "heat"
        ? presHeat(cats, o, 330)
        : view === "timeline"
          ? presTimeline(cats, o)
          : presText(cats, o, 330);
  return (
    '<div class="hv hv-prev" data-view="' +
    view +
    '" role="img" aria-label="' +
    TH("pres.preview", { view: T("pres." + view) }) +
    '"><span class="hv-prev-tag">' +
    TH("pres.previewTag") +
    '</span><div class="hv-prev-in" inert>' +
    inner +
    "</div></div>"
  );
}
/* Configurações: UMA seção só (23/12/2026, Sócrates: "Unifica, mas deixa a mesma dinâmica
   do círculo") — apresentação da inicial + organizar categorias na mesma seção. No círculo,
   o próprio círculo organizador interativo (tocar edita, segurar/arrastar move, centro troca
   gastos/receitas) serve de prévia: nenhum segundo círculo desenhado. Nas outras modalidades,
   a prévia viva vem primeiro e o organizador logo abaixo, com subtítulo próprio. Categorias
   de receita entram como subparte da mesma seção. organizer/income chegam prontos de
   screens.js (ringHTML edit + botão adicionar; grade de receita + removidas). */
function presSettingsHtml(seg, organizer, income) {
  const cur = presView(),
    mini = {
      ring: '<span class="hv-mini-ring"></span>',
      bars: '<span class="hv-mini-bars"><i></i><i></i><i></i></span>',
      heat: '<span class="hv-mini-heat">' + "<i></i>".repeat(9) + "</span>",
      timeline:
        '<svg class="hv-mini-line" viewBox="0 0 40 20" aria-hidden="true"><polyline points="1,16 10,11 18,13 27,5 39,8" fill="none" stroke="#e0578c" stroke-width="2.4" stroke-linecap="round"/></svg>',
      text: '<span class="hv-mini-text"><i></i><i></i><i></i></span>',
    },
    organize =
      '<div class="lbl set">' +
      TH("pres.organize") +
      '</div><p class="hint" style="margin:0 4px 8px">' +
      TH(cur === "ring" ? "pres.ringLive" : "settings.outCatsHint") +
      "</p>" +
      organizer;
  /* essencial à mostra (círculo, a principal, + barras); as outras
     apresentações e a rotação recolhidas (28/12/2026). Rotação nasce
     desligada; quem já ligou mantém a escolha. */
  const pickBtn = k =>
    '<button data-act="pres-view" data-v="' +
    k +
    '" aria-pressed="' +
    (cur === k) +
    '">' +
    mini[k] +
    "<span>" +
    TH("pres." + k) +
    "</span></button>";
  const secondary = ["heat", "timeline", "text"];
  return (
    '<p class="hint" style="margin:0 4px 8px">' +
    TH("pres.hint") +
    '</p><div class="hv-pick hv-pick-main" role="group" aria-label="' +
    TH("pres.section") +
    '">' +
    ["ring", "bars"].map(pickBtn).join("") +
    '</div><details class="pres-more"' +
    (secondary.includes(cur) || presRotateMin() || document.querySelector(".pres-more[open]") ? " open" : "") +
    "><summary>" +
    TH("pres.morePresentations") +
    '</summary><div class="hv-pick" role="group" aria-label="' +
    TH("pres.moreGroup") +
    '">' +
    secondary.map(pickBtn).join("") +
    '</div><div class="lbl set">' +
    TH("pres.rotate") +
    "</div>" +
    seg(
      "pres-rotate",
      String(presRotateMin()),
      PRES_ROTATE.map(m => [String(m), m ? T("pres.minutes", { count: m }) : T("pres.off")]),
      T("pres.rotate")
    ) +
    '<p class="hint" style="margin:8px 4px 0">' +
    TH("pres.rotateHint") +
    "</p></details>" +
    (cur === "ring" ? organize : presPreviewHtml(cur) + organize) +
    '<div class="lbl set">' +
    TH("settings.inCats") +
    "</div>" +
    income
  );
}
