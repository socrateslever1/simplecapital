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
    room = Math.max(3, Math.min(7, Math.floor((W - 58) / 48))),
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
  return h + "</div>";
}
/* mapa de calor: intensidade por dia do período (ano vira mês a mês; janela longa, semana a
   semana). A cor é uma escala quente única — quem manda é a intensidade, não a categoria. */
function presHeat(cats, o) {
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
  } else {
    /* mês (ou menos): calendário de verdade, semanas começando no dia das Configurações;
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
    pi = days.indexOf(peak);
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
  h +=
    '<div class="hv-stats"><span><small>' +
    TH("pres.peakDayLabel") +
    "</small><b>" +
    (peak.v > 0 ? esc(presDayLabel(peak.d)) : "—") +
    "</b></span><span><small>" +
    TH("pres.avgDay") +
    "</small><b>" +
    esc(money(avg, o.cur, true)) +
    "</b></span><span><small>" +
    TH("pres.daysWithSpend") +
    "</small><b>" +
    days.filter(x => x.v > 0).length +
    "/" +
    days.length +
    "</b></span></div>";
  return h;
}
/* resumo em texto: a leitura do período em frases, com as maiores categorias tocáveis */
function presText(cats, o, W) {
  const parts = presParts(cats, o).filter(p => p.v > 0),
    days = presDays(o),
    peak = days.reduce((a, x) => (x.v > a.v ? x : a), days[0]),
    avg = days.length ? o.spent / days.length : 0,
    room = Math.max(2, Math.min(4, Math.floor((W - 230) / 52)));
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
      "</p><p>" +
      TH("pres.sayPeak", {
        day: presDayLabel(peak.d),
        amount: { html: "<b>" + esc(money(peak.v, o.cur, true)) + "</b>" },
        avg: money(avg, o.cur, true),
      }) +
      (o.got ? " " + TH("pres.sayGot", { amount: money(o.got, o.cur, true) }) : "") +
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
          ? presHeat(cats, o)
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
  S.settings.homeView = next;
  save();
  PRES_TOUCH_AT = Date.now();
  const box = $("#ring"),
    still = matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (!box || still) {
    render();
    presSchedule();
    return;
  }
  PRES_FADE = true;
  box.classList.add("hv-out");
  setTimeout(() => {
    PRES_FADE = false;
    if (!presBlocked()) render();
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
      items.push({ date: ps.slice(0, 8) + pad(Math.min(d + i, monthDays(ps.slice(0, 7)))), amount: vals[i] / (j + 2) })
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
  let inner;
  if (view === "ring") {
    /* rosca de exemplo com as cores reais: segmentos proporcionais + legenda com % */
    const C = 2 * Math.PI * 34;
    let off = 0;
    const segs = cats
      .map((c, i) => {
        const len = (vals[i] / o.spent) * C,
          s =
            '<circle r="34" cx="50" cy="50" fill="none" stroke="' +
            c.c +
            '" stroke-width="12" stroke-dasharray="' +
            Math.max(0, len - 1.5).toFixed(2) +
            " " +
            (C - len + 1.5).toFixed(2) +
            '" stroke-dashoffset="' +
            (-off).toFixed(2) +
            '"/>';
        off += len;
        return s;
      })
      .join("");
    inner =
      presHead("ring", o, "") +
      '<div class="hv-prev-ring"><svg viewBox="0 0 100 100" aria-hidden="true"><g transform="rotate(-90 50 50)">' +
      segs +
      '</g></svg><span class="hv-prev-mid"><b>' +
      esc(money(o.spent, o.cur, true)) +
      "</b><small>" +
      TH("donut.out") +
      '</small></span></div><div class="hv-prev-legend">' +
      cats
        .map(
          (c, i) =>
            '<span><i style="background:' +
            c.c +
            '"></i>' +
            esc(catName(c)) +
            " <b>" +
            esc(presShare(vals[i], o.spent)) +
            "</b></span>"
        )
        .join("") +
      "</div>";
  } else if (view === "bars") inner = presBars(cats, o, 330);
  else if (view === "heat") inner = presHeat(cats, o);
  else if (view === "timeline") inner = presTimeline(cats, o);
  else inner = presText(cats, o, 330);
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
/* Configurações: escolher a apresentação fixa e o intervalo da rotação (0 desliga) */
function presSettingsHtml(seg) {
  const cur = presView(),
    mini = {
      ring: '<span class="hv-mini-ring"></span>',
      bars: '<span class="hv-mini-bars"><i></i><i></i><i></i></span>',
      heat: '<span class="hv-mini-heat">' + "<i></i>".repeat(9) + "</span>",
      timeline:
        '<svg class="hv-mini-line" viewBox="0 0 40 20" aria-hidden="true"><polyline points="1,16 10,11 18,13 27,5 39,8" fill="none" stroke="#e0578c" stroke-width="2.4" stroke-linecap="round"/></svg>',
      text: '<span class="hv-mini-text"><i></i><i></i><i></i></span>',
    };
  return (
    '<p class="hint" style="margin:0 4px 8px">' +
    TH("pres.hint") +
    "</p>" +
    presPreviewHtml(cur) +
    '<div class="hv-pick" role="group" aria-label="' +
    TH("pres.section") +
    '">' +
    PRES_VIEWS.map(
      k =>
        '<button data-act="pres-view" data-v="' +
        k +
        '" aria-pressed="' +
        (cur === k) +
        '">' +
        mini[k] +
        "<span>" +
        TH("pres." + k) +
        "</span></button>"
    ).join("") +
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
    "</p>"
  );
}
