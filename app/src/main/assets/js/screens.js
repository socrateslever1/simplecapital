/*
 * screens.js — The screens: render() and Home, Assets, Liabilities and Settings (History is in history.js), plus the
 * entry rows they share (txLine, txOpenView, dayList, dayGroups) and the helpers that fit text (fitFigures, fitWrapped).
 */
"use strict";

let FLIP = null;
/* Window size classes (Material 3), the same widths as the @media rules in css/app.css: below 600px (phones) the
   bottom bar and one column; from 600px a side rail; from 840px Home, Assets and Liabilities in two panes. A phone
   held sideways gets the rail and two panes too, with the ring alone on the left (body.land) */
const RAIL_AT = 600,
  PANES_AT = 840;
/* a phone held sideways: a short, wide window on a landscape screen. The screen's shape decides, not the window's,
   so the keyboard of an upright phone (which shortens the window) never switches the layout */
const phoneLand = () =>
  innerWidth > innerHeight &&
  innerHeight < 500 &&
  screen.width > screen.height &&
  Math.min(screen.width, screen.height) < 600; // a tablet's keyboard can shorten the window as much: not a phone
const twoPane = () => document.body.classList.contains("hasnav") && (innerWidth >= PANES_AT || phoneLand());
/* two panes side by side on a wide screen (one centred column if the right one is empty), else one after the other */
const panes = (left, right, cls) =>
  !twoPane()
    ? left + right
    : '<div class="panes' +
      (right ? "" : " one") +
      (cls ? " " + cls : "") +
      '"><div class="pane">' +
      left +
      "</div>" +
      (right ? '<div class="pane">' + right + "</div>" : "") +
      "</div>";
/* the ring's width: its pane on a wide screen (measured on an empty pane pair), else the column */
let RINGW = 0;
/* a altura cheia da janela, sem teclado: abrir uma categoria da rosca abre a folha e o teclado encolhe a
   janela; um redesenho nesse meio (uma sincronização chegando) não pode encolher a rosca atrás da folha,
   senão ela fica pequena com um vazio enorme quando a folha fecha (19/12/2026). Atualizada no resize só
   com nenhuma folha aberta (events.js) e ao fechar a folha se a altura mudou de verdade (layers.js) */
let HOME_FULL_H = innerHeight;
/* the screen, drawn anew; the control that had the focus gets it back (keepFocus), and the same screen keeps the row
   that was in view where it was (rowAnchor) */
let drawnScreen = "";
function render() {
  if (V.screen !== "home" || drawnScreen !== "home") homeBalanceIndex = 0;
  const a = V.screen === drawnScreen && !FIND_BACK ? rowAnchor($("#app")) : null, // not around search's list (findBack)
    f = V.find ? findKeep() : null, // search mode: the caret in the field comes back too
    on = document.activeElement,
    fr = /** @type {HTMLElement} */ (a && on && $("#app").contains(on) && on.closest("[data-v]"));
  DRAWAT = a ? { ids: [a.v, fr && fr.dataset.v], pane: dayDrawn("#app") } : null; // the pane: before drawScreen clears it
  try {
    keepFocus($("#app"), drawScreen);
  } finally {
    DRAWAT = null;
  }
  drawnScreen = V.screen;
  if (typeof capitalRefreshSheet === "function") capitalRefreshSheet();
  refreshBalanceCheck(); // a sync landing while the check sheet is open must reach it too
  if (f) findRestore(f);
  if (a) toAnchor(a, $("#app"));
}
/* quem rola de verdade em volta de um elemento: no desktop (>= 840px) main ou o .pane, num sheet o painel dele;
   null quando é a janela (celular). Sem isto, segurar a posição mexia na janela e a lista interna ficava onde
   o redesenho a deixou (deletar fundo no Year pane andava centenas de px) */
function scrollHost(el) {
  for (let e = el; e && e !== document.body; e = e.parentElement) {
    const oy = getComputedStyle(e).overflowY;
    if ((oy === "auto" || oy === "scroll") && e.scrollHeight > e.clientHeight) return e;
  }
  return null;
}
/* The row in the middle of the view (an entry, an account) and where it is in it, {v, top}, so toAnchor() can put it back
   there once the list is drawn anew: a day's list off screen has only an estimated height (content-visibility, .dl),
   so the same scroll position would show other rows. scroller: the sheet's panel, else the list's own scroll host
   (main/.pane on desktop), else the page. top is measured from that scroller's top. */
function rowAnchor(box, scroller) {
  if (!scroller) scroller = scrollHost(box.querySelector(".dl") || box);
  const r = scroller ? scroller.getBoundingClientRect() : { top: 0, height: innerHeight },
    y = Math.max(r.top, 0) + Math.min(r.height, innerHeight) / 2,
    lists = box.querySelectorAll(".dl"),
    below = e => e.getBoundingClientRect().bottom >= y;
  /* the day's list at that height first (found by halves, never laying out the lists off screen), then its row; by
     position, as the screen behind a sheet just closed can't be hit-tested (inert) */
  let lo = 0,
    hi = lists.length - 1;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (below(lists[mid])) hi = mid;
    else lo = mid + 1;
  }
  const rows = [...(lists.length ? lists[lo] : box).querySelectorAll(".tx[data-v]")],
    row = rows.find(below) || rows[rows.length - 1];
  return row ? { v: row.dataset.v, top: row.getBoundingClientRect().top - r.top } : null;
}
/* the rows toAnchor() holds in place, each by the function that lets it go: when the focus is scrolled to elsewhere
   (landFocus), that place no longer counts */
const HOLDS = new Set();
function toAnchor(a, box, scroller) {
  /* once the box is drawn anew (another screen, or the next render, which keeps its own row), the row is let go */
  const drawn = box.firstElementChild;
  const fix = () => {
    if (box.firstElementChild !== drawn) return stop();
    const row = box.querySelector('.tx[data-v="' + CSS.escape(a.v) + '"]'),
      /* o scroller de agora, não o de antes do redesenho: o .pane é recriado, main fica */
      host = scroller || (row && scrollHost(row)),
      d = row ? row.getBoundingClientRect().top - (host ? host.getBoundingClientRect().top : 0) - a.top : 0;
    if (Math.abs(d) < 1) return;
    if (host) host.scrollTop += d;
    else scrollBy(0, d);
  };
  fix();
  /* lists coming into view get their real height over the next frames: the row stays put then too (a ResizeObserver
     runs before the frame is painted), for the few frames that takes, or until the person touches or scrolls */
  const ro = new ResizeObserver(fix),
    stop = () => {
      HOLDS.delete(stop);
      ro.disconnect();
      ["pointerdown", "wheel", "keydown"].forEach(t => removeEventListener(t, stop, true));
    };
  box.querySelectorAll(".dl").forEach(l => ro.observe(l));
  HOLDS.add(stop);
  ["pointerdown", "wheel", "keydown"].forEach(t => addEventListener(t, stop, true));
  setTimeout(stop, 250);
}
/* A long list drawn anew on the same screen (History's, the Archived screen's, Home's pane; the entries sheet when it
   comes back) is drawn only through the chunk (HIST_CHUNK entries) holding the row in view and the row with the focus,
   plus one chunk, and never further than it was (`was`, entries drawn so far) unless those rows moved down: the place
   and the focus stay, and the rest follows as the end comes near, as on opening (histWatch, dayWatch). DRAWAT: those
   rows' ids while render() draws, and how far Home's pane was drawn (else null); drawTo(): how many of list's
   entries to draw, or 0 when neither row is in it. */
let DRAWAT = null;
function drawTo(list, ids, was) {
  const i = Math.max(-1, ...(ids || []).map(id => (id ? list.findIndex(t => t.id === id) : -1)));
  if (i < 0) return 0;
  const n = (Math.floor(i / HIST_CHUNK) + 2) * HIST_CHUNK;
  return was ? Math.min(n, Math.max(was, i + 1)) : n;
}
/* Draws a long list on until entry id's row is in it, as scrolling there would (histMore, dayMore; History's rows above
   its window too, histLess), so the focus can
   land on a row not drawn yet (landFocus): History's or the Archived screen's, or a period's day list in root (the
   entries sheet, Home's pane). The row, or null when the list doesn't list it. */
function drawThrough(root, id) {
  const sel = '.tx.en[data-v="' + CSS.escape(id) + '"]',
    app = root === $("#app"),
    hist = app && histLike(),
    key = app ? "#app" : "#sheet",
    more = hist ? ".hmore" : ".dmore",
    row = root.querySelector(sel);
  if (row || !(hist || (root === $(key) && DAYL[key]))) return row;
  const rows = hist ? (V.screen === "archive" ? archRows : listRows)(HLIST) : histRows(DAYL[key]);
  if (!rows.some(t => t.id === id)) return null;
  /* a row above History's window (histFrom): drawn back up to it */
  if (hist && root.querySelector(".hless") && HLIST.findIndex(t => t.id === id) < HSHOW.from)
    while (!root.querySelector(sel) && root.querySelector(".hless")) histLess();
  while (!root.querySelector(sel) && root.querySelector(more)) {
    if (hist) histMore();
    else dayMore(key);
  }
  return root.querySelector(sel);
}
/* Home fixa: se o conteúdo passar da altura entre o topo e a navegação, a rosca encolhe exatamente o
   excesso (nunca abaixo de 160px) e é redesenhada — a página em si nunca rola. Duas passadas no máximo:
   redesenhar pode recolocar o rótulo de encargos numa linha própria (fitChargeLabel, dentro de
   fitFigures), que também come altura. Se mesmo assim passar (card de conferir saldo com muitas
   contas numa tela curta), é o card que cede: as linhas dele rolam por dentro (.ckrows) e o botão
   de confirmar continua visível. */
/* largura da rosca depois do ajuste da Home fixa: redesenho atrás de folha aberta (teclado/sync)
   reusa esse tamanho, senão a fórmula devolve a rosca maior que a tela comporta com a barra de gasto */
let HOME_FIT_W = 0;
function fitHomeRing(app) {
  if (!document.body.classList.contains("homefix") || !HOME_RING) return;
  /* com uma folha aberta a janela pode estar encolhida pelo teclado: a inicial atrás dela fica como
     estava em altura cheia, sem encolher a rosca nem compactar (ver HOME_FULL_H) */
  if ($("#sheet").innerHTML || $("#sheet2").innerHTML) return;
  /* piso da rosca sem os tiles se encostarem: tile mínimo de 34px ao redor do círculo (ringLayout);
     com muitas categorias o piso sobe e quem compacta é o resto da tela (body.homecompact) */
  const n = HOME_RING[0].length,
    floorN = Math.max(160, Math.min(240, Math.ceil(34 + (n * 34 * 0.96) / Math.PI))),
    shrink = floor => {
      for (let i = 0; i < 2; i++) {
        const ring = app.querySelector("#ring"),
          over = app.scrollHeight - app.clientHeight;
        if (!ring || over <= 0 || RINGW <= floor) break;
        RINGW = Math.max(floor, RINGW - over);
        ring.outerHTML = presHTML(HOME_RING[0], HOME_RING[1]);
        fitFigures(app);
      }
    };
  shrink(floorN);
  if (app.scrollHeight - app.clientHeight > 0 && !document.body.classList.contains("homecompact")) {
    document.body.classList.add("homecompact");
    fitFigures(app);
  }
  shrink(160); // último recurso: melhor a rosca menor que botão escondido atrás da navegação
  HOME_FIT_W = RINGW;
}
function drawScreen() {
  const app = $("#app");
  RBC = LPC = null;
  if (V.screen !== drawnScreen || V.sel || (V.open && !entry(V.open))) V.open = ""; // an opened row: that screen, that entry
  if (!histLike()) {
    V.sel = null;
    /* leaving History forgets its filters, and ends search mode (its words and payee / amount with them); its Archived
       screen keeps them, for Back */
    if (V.find) findEnd();
    HF = histBlank();
    histUnwatch();
  }
  const tabs = ["home", "assets", "liabs"].includes(V.screen) && S.accounts.length > 0; // archived ones too
  const land = phoneLand();
  /* Home fixa (14/12/2026, pedido do Sócrates): no celular em pé a inicial não rola — topo, chips de conta
     (a fileira rola na horizontal), rosca, total, botões −/transferência/+ e Dívida/Emprestar ficam sempre
     visíveis acima da navegação; quem cede altura é a rosca (fitHomeRing). Sem contas (boas-vindas) ou com
     todas arquivadas a tela segue rolando como antes, e deitada/tablet mantém os dois painéis. */
  const homeFix = V.screen === "home" && innerWidth < 600 && !land && homeAccounts().length > 0;
  document.body.classList.toggle("homefix", homeFix);
  document.body.classList.remove("homecompact"); // fitHomeRing recoloca se esta tela precisar
  document.body.classList.toggle("hasnav", tabs);
  document.body.classList.toggle("land", land);
  document.body.classList.toggle("rail", innerWidth >= RAIL_AT || land);
  document.body.classList.toggle("wide", twoPane());
  RINGW = 0;
  if (twoPane() && V.screen === "home") {
    app.innerHTML =
      '<div class="panes' + (land ? " home" : "") + '"><div class="pane"></div><div class="pane"></div></div>';
    const pw = app.querySelector(".pane").clientWidth;
    /* sideways phone: the ring alone fills the height under the app bar. Tablet: short enough that the buttons below
       it stay on screen (screen height, not the window's: the keyboard of a sheet just saved must not shrink it) */
    RINGW = land
      ? Math.max(240, Math.min(pw, innerHeight - 12))
      : Math.max(300, Math.min(pw, ((screen && screen.availHeight) || innerHeight) - 400));
  } else if (V.screen === "home") {
    /* any window that is not two panes (upright phone, narrow tablet or desktop window): the ring shrinks with a short window so Home fits above the bottom nav
       (in JS, not a CSS max-width the absolutely-placed tiles would overflow); on the fixed Home it may
       go below 240px, and fitHomeRing then takes off exactly what the rest of the screen grew by
       (the balance-check card instead of the chips, the back-to-today row, a taller total bar) */
    /* inicial fixa: base ~52px mais baixa (app.css) e rosca até 4px da borda — o círculo de
       categorias é o destaque; a reserva de altura cai de 385 para 333 na mesma medida */
    RINGW = Math.max(
      homeFix ? 160 : 240,
      Math.min(app.clientWidth - (homeFix ? 8 : 24), HOME_FULL_H - (homeFix ? 333 : 385))
    );
    if (homeFix && HOME_FIT_W && $("#sheet").innerHTML) RINGW = Math.min(RINGW, HOME_FIT_W);
  } else if (V.screen === "settings" && HOME_FIT_W && innerWidth < 600) {
    /* a prévia das categorias em Configurações é a rosca da inicial, no tamanho ajustado dela
       (até 4px da borda, como na inicial) */
    RINGW = Math.min(app.clientWidth - 8, HOME_FIT_W);
  }
  if (V.screen === "history") {
    app.innerHTML = historyView();
    histWatch();
  } else if (V.screen === "archive") {
    app.innerHTML = archiveView();
    histWatch();
  } else if (V.screen === "assets") app.innerHTML = assetsView();
  else if (V.screen === "liabs") app.innerHTML = liabsView();
  else if (V.screen === "settings") {
    app.innerHTML = settingsView();
    fitWeekSeg();
  } else app.innerHTML = homeView();
  updateBell();
  dayWatch("#app"); // Home's pane: its period's rows past the first chunk
  fitFigures(app);
  fitHomeRing(app);
  histCenter(app);
  histPin();
  if (document.fonts.status === "loading")
    document.fonts.ready.then(() => {
      fitFigures(app);
      fitHomeRing(app);
      histCenter(app);
      histPinSet(); // the month headings' height in the web font
    });
  $("#nav").innerHTML = tabs
    ? '<div class="in">' +
      [
        ["home", "home", "#818cf8"],
        ["assets", "coin_stack", "#2fbf71"],
        ["liabs", "wallet", "#a78bfa"],
      ]
        .map(
          ([k, i, col]) =>
            '<button data-act="tab" data-v="' +
            k +
            '" style="--nc:' +
            col +
            '"' +
            (V.screen === k ? ' aria-current="page"' : "") +
            '><span class="ind">' +
            duoSvg(i, FLIP === k ? "ic nav-duo flip" : "ic nav-duo") +
            "</span>" +
            TH("nav." + k) +
            "</button>"
        )
        .join("") +
      "</div>"
    : "";
  FLIP = null;
  presSchedule(); // rotação das apresentações: só conta com a inicial visível (present.js)
}
function subBar(title) {
  return (
    '<header class="appbar"><button class="icon" data-act="home" aria-label="' +
    TH("common.back") +
    '">' +
    ic("back") +
    "</button><h1>" +
    esc(title) +
    "</h1></header>"
  );
}
function homeView() {
  const act = homeAccounts();
  /* every account archived: not a new notebook, so a way back to them */
  if (!act.length && S.accounts.length)
    return (
      tabBar("SimpleCapital") +
      '<div class="welcome"><div class="big">🗄️</div><h2>' +
      TH("home.allArchived") +
      "</h2><p>" +
      TH("home.allArchivedHint") +
      '</p><button class="btn tonal" data-act="show-arch">' +
      TH("home.showArchived") +
      "</button>" +
      '<div class="gap"></div><button class="btn" data-act="acc-form">' +
      ic("add") +
      TH("home.addAccount") +
      "</button></div>"
    );
  if (!act.length) {
    return (
      '<header class="appbar"><img class="brandmark" src="favicon.svg" alt="" width="28" height="28"><h1>SimpleCapital</h1>' +
      settingsBtn() +
      "</header>" + // a new workspace: Settings and CapitalFlow connect
      '<div class="welcome"><img class="brandlogo" src="favicon.svg" alt="SimpleCapital" width="76" height="76"><h2>' +
      TH("welcome.title") +
      "</h2><p>" +
      TH("welcome.body") +
      "</p>" +
      '<button class="fieldbtn" data-act="pick-maincur" aria-label="' +
      TH("common.labelValue", {
        label: T("common.currency"),
        value: S.settings.cur ? curLabel(S.settings.cur) : T("welcome.notChosen"),
      }) +
      '"><span>' +
      esc(S.settings.cur ? curLabel(S.settings.cur) : T("welcome.chooseCur")) +
      "</span>" +
      ic("down") +
      "</button>" +
      '<button class="btn" data-act="acc-form">' +
      ic("add") +
      TH("welcome.addFirst") +
      "</button>" +
      '<div class="gap"></div><button class="btn tonal" data-act="sb-login">' +
      TH("welcome.login") +
      '</button><button class="btn text" data-act="sb-signup">' +
      TH("welcome.signup") +
      '</button><button class="btn text" data-act="local-mode">' +
      TH("welcome.local") +
      "</button></div>"
    );
  }
  const b = balances(),
    cur = viewCur();
  let h =
    '<header class="appbar"><div class="pnav"><button class="icon" data-act="prev" aria-label="' +
    TH("common.previous") +
    '">' +
    ic("left") +
    "</button>" +
    '<button class="plabel' +
    (periodLabel().length > 11 ? " long" : "") +
    '" data-act="period-open" aria-haspopup="dialog"><span>' +
    esc(periodLabel()) +
    "</span>" +
    ic("down") +
    "</button>" +
    '<button class="icon" data-act="next" aria-label="' +
    TH("common.next") +
    '"' +
    (canNext() ? "" : " disabled") +
    ">" +
    ic("right") +
    "</button>" +
    (!atHomePeriod()
      ? '<button class="todaytop" data-act="go-today" aria-label="' +
        esc(S.settings.home === "day" ? T("home.backToday") : T("settings.opens." + S.settings.home)) +
        '">' +
        ic("reset") +
        "<span>" +
        esc(S.settings.home === "day" ? T("day.today") : T("settings.opens." + S.settings.home)) +
        "</span></button>"
      : "") +
    "</div>" +
    topIcons(true) +
    "</header>";

  const wide = twoPane();
  let side = "";
  if (wide) {
    const stab = V.sideTab || "accounts";
    const bankAccs = sortAccountsByBalance(
        act.filter(a => a.type !== "card"),
        b
      ),
      cardAccs = act.filter(a => a.type === "card"),
      list = periodTxns().sort(byNewest),
      tabs = [
        ["accounts", T("home.accounts"), bankAccs.length, "wallet", "#60a5fa"],
        ["cards", T("home.cardsTab"), cardAccs.length, "credit_card", "#a78bfa"],
        ["capital", T("home.plannedTab"), capitalPendingCount(), "calendar_check", "#fbbf24"],
        [
          "lend",
          T("assets.owedToYou"),
          S.loans.filter(l => l.kind === "lend" && loanInfo(l).open).length,
          "coin_stack",
          "#2fbf71",
        ],
        [
          "borrow",
          T("history.kind.borrow"),
          S.loans.filter(l => l.kind === "borrow" && loanInfo(l).open).length,
          "credit_card",
          "#a78bfa",
        ],
        ["txns", T("search.entries"), histRows(list).length, "swap_arrows", "#38bdf8"],
      ];
    side =
      '<div class="sidetabs" role="tablist">' +
      tabs
        .map(
          ([k, lbl, cnt, ico, col]) =>
            '<button class="stab" role="tab" data-act="side-tab" data-v="' +
            k +
            '" aria-selected="' +
            (stab === k) +
            '" style="--tc:' +
            col +
            '">' +
            duoSvg(ico, "stic") +
            esc(lbl) +
            (cnt ? '<span class="stcnt">' + cnt + "</span>" : "") +
            "</button>"
        )
        .join("") +
      "</div>";
    if (stab === "accounts") {
      side +=
        (bankAccs.length
          ? zoneList("home", bankAccs.map(a => accRow(a, b)).join(""))
          : '<div class="empty">' + TH("assets.noAccounts") + "</div>") +
        '<button class="btn text" data-act="acc-form" style="margin-top:4px">' +
        ic("add") +
        TH("account.add") +
        "</button>";
    } else if (stab === "cards") {
      side += cardsBlock(cardAccs, b);
    } else if (stab === "capital") {
      side += capitalView();
    } else if (stab === "lend") {
      side += loanSection("lend", T("assets.owedToYou"), T("assets.owedHint"), T("assets.lendBtn"));
    } else if (stab === "borrow") {
      side += payableSection() + loanSection("borrow", T("liabs.borrowed"), T("liabs.loansHint"), T("liabs.borrowBtn"));
    } else {
      side += dayList(list, "#app", DRAWAT ? drawTo(list, DRAWAT.ids, DRAWAT.pane) : 0);
    }
  } else {
    side =
      '<div class="strip">' +
      sortMixedAccounts(act, b)
        .map(
          a =>
            '<button class="acc" data-act="acc-open" data-v="' +
            a.id +
            '"><span class="n">' +
            emblem(accEmb(a), "sm") +
            '<span dir="auto">' +
            esc(accInstLabel(a)) +
            '</span></span><span class="b"><span class="acc-figure">' +
            figHTML(mixedFigureOf(a, b)) +
            "</span>" +
            kindTag(a) +
            "</span></button>"
        )
        .join("") +
      '<button class="acc add" data-act="acc-form" aria-label="' +
      TH("account.add") +
      '">' +
      ic("add") +
      "</button></div>";
    h += side;
  }
  const top = h;
  h = "";

  /* the period's spending by part (a category, or CHARGES) and what was received, by the counting rule */
  const [ps, pe] = range();
  let spent = 0;
  const by = {},
    items = [];
  spendItems(cur).forEach(x => {
    if (x.date < ps || x.date > pe) return;
    spent += x.amount;
    by[x.cat] = (by[x.cat] || 0) + x.amount;
    items.push(x); // as apresentações (present.js) leem o mesmo período, item a item
  });
  spent = rnd(spent);
  const got = gotIn(cur, ps, pe);
  const ring = presHTML(outCats(), { mode: "home", by, spent, got, cur, items, ps, pe });

  const n = histRows(periodTxns()).length; // a fee is part of its entry
  /* Sem seção Consumo na inicial (27/12/2026 08:15, print do Sócrates:
     a barra vazava por cima da folha "Pegar dinheiro emprestado";
     "remova da frente toda essa sessão, deixe dentro de alguma tela
     onde não atrapalhe"): o bloco consumo/retornável/transf./fatura/
     teto vive dentro da Carteira (liabsView), no fluxo da página.
     Aqui o círculo — principalmente os ícones de baixo — respira. */
  h += balBar(b, n);
  h +=
    '<div class="fabs"><button class="fab minus" data-act="add-out" aria-label="' +
    TH("home.addOut") +
    '">' +
    ic("remove") +
    "</button>" +
    '<button class="fab xfer" data-act="tr-new" aria-label="' +
    TH("home.transferLabel") +
    '" title="' +
    TH("home.transfer") +
    '">' +
    ic("swap") +
    "</button>" +
    '<button class="fab plus" data-act="add-in" aria-label="' +
    TH("home.addIn") +
    '">' +
    ic("add") +
    "</button></div>";
  h +=
    '<div class="loanbtns"><button class="fbtn loan" data-act="loan-new" data-v="borrow">' +
    emblem(LOAN_EMB.borrow) +
    TH("home.loan") +
    '</button><button class="fbtn lend" data-act="loan-new" data-v="lend">' +
    emblem(LOAN_EMB.lend) +
    TH("home.lend") +
    "</button></div>";
  /* one column: ring, then the buttons; tablet: ring and buttons | the rest; sideways phone: the ring, the full height
     of the screen | the app bar, buttons and the rest, the ring staying in view while the right side scrolls */
  if (!wide) return top + ring + h;
  return document.body.classList.contains("land") ? panes(ring, top + h + side, "home") : top + panes(ring + h, side);
}
/* Balance confirmation is a suspended sheet. Home itself keeps the same geometry whether it is due or not. */
let checkAsked = "";
let CHECK_SHEET = false;
function checkMarker() {
  let maxTs = 0,
    last = "";
  S.txns.forEach(t => {
    const ts = Number(t.ts) || 0,
      id = String(t.id || "");
    if (ts > maxTs || (ts === maxTs && id > last)) {
      maxTs = ts;
      last = id;
    }
  });
  return S.txns.length + "|" + maxTs + "|" + last;
}
function checkReviewState() {
  const r = S.settings.checkReview;
  return r && typeof r === "object" ? r : { day: "", marker: "" };
}
function checkDue() {
  const r = S.settings.remind;
  const review = checkReviewState();
  if (review.day === today() && review.marker === checkMarker()) return false;
  if (S.settings.lastCheck === today()) return false;
  if (checkAsked === today()) return true;
  if (!r.check) return false;
  const d = new Date(),
    [h, m] = r.checkTime.split(":").map(Number);
  return d.getHours() * 60 + d.getMinutes() >= h * 60 + m;
}
/* What is worth checking: a known non-zero figure, a zero that moved in the last 30 days, or a card
   whose meta has not synced yet (unknown available — shown as "— Sincronizando…", never R$ 0,00, and
   never filtered away before the sync can prove it is really zero). A dormant zero is noise. */
function checkRows(b) {
  const since = addDays(today(), -30),
    moved = new Set();
  S.txns.forEach(t => {
    if (String(t.date || "") >= since) {
      if (t.account) moved.add(t.account);
      if (t.to) moved.add(t.to);
    }
  });
  return sortMixedAccounts(activeAccounts(), b).filter(a => {
    const v = mixedValueOf(a, b);
    return v === null || v !== 0 || moved.has(a.id);
  });
}
let CHECK_SIG = "";
const checkSig = b =>
  checkRows(b)
    .map(a => a.id + "=" + mixedValueOf(a, b))
    .join("|");
/* The sheet is not a one-time snapshot: when a sync/meta lands while it is open (the Bradesco case:
   opened before the card meta arrived, stuck at a fabricated zero while Home showed thousands), the
   rows are redrawn with the same values the Home strip shows, keeping the sheet's own scroll. */
function refreshBalanceCheck() {
  if (!CHECK_SHEET) return;
  const host = $("#sheet .check");
  if (!host) return;
  const b = balances(),
    sig = checkSig(b);
  if (sig === CHECK_SIG) return;
  CHECK_SIG = sig;
  const panel = $("#sheet .p"),
    top = panel ? panel.scrollTop : 0;
  host.outerHTML = checkCard(b, viewCur());
  if (panel) panel.scrollTop = top;
  fitFigures($("#sheet"));
}
function openBalanceCheck() {
  if (!checkDue()) return false;
  const b = balances();
  if (!checkRows(b).length) return false; // nothing to check: the sheet does not open
  CHECK_SHEET = true;
  CHECK_SIG = checkSig(b);
  showSheet("#sheet", "sheet check-sheet", "sheet-bg", "close", T("remind.check"), checkCard(b, viewCur()));
  return true;
}
/* uma interrupção só ao abrir (28/12/2026, decisão do Sócrates):
   prioridade única — sugestões novas primeiro; conferência de saldos só
   se nada interrompeu nesta abertura, senão fica no sino/caixa. Tocar no
   sino continua abrindo a conferência (openBalanceCheck direto). */
let OPENING_INTERRUPTION = "";
function maybeOpenBalanceCheck(fromOpening) {
  /* só a sequência de abertura respeita a reivindicação: conferência
     depois de um lançamento (commit) não é interrupção de abertura —
     mas nunca empilha sobre as sugestões que já interromperam */
  if (OPENING_INTERRUPTION === "suggestions") return false;
  if (fromOpening && OPENING_INTERRUPTION) return false;
  if (V.screen !== "home" || $("#sheet").innerHTML || $("#pop").innerHTML || !checkDue()) return false;
  const opened = openBalanceCheck();
  if (opened && fromOpening) OPENING_INTERRUPTION = "check";
  return opened;
}
function closeBalanceCheck(accepted) {
  CHECK_SHEET = false;
  S.settings.checkReview = { day: today(), marker: checkMarker() };
  if (accepted) S.settings.lastCheck = today();
  BACKTO = null;
  closeSheet();
  commit();
  if (accepted) snack(T("home.checked"));
}
/* Caixa única de sugestões de notificação (radar): bancos + Samsung Pay + Uber +
   99 corridas, lidos sob demanda da bandeja (últimas 24h). Nada é gravado
   sozinho — "Lançar" abre a despesa/receita pré-preenchida para revisar e
   salvar. Antes de oferecer o lançamento, cada sugestão ganha um veredito
   conferindo os lançamentos existentes — inclusive os sincronizados do
   CapitalFlow (mesma fonte Supabase, que chegam em S.txns como cf-op-/cf-exp-):
   "já existe lançamento igual" / "provável duplicidade" / "novo", pelo critério
   do CapitalFlow (commit 46732777): valor exato em centavos + mesmo dia
   America/Manaus, corroborado por final do cartão, estabelecimento e banco
   quando o aviso os traz; final/banco divergentes não casam. Casamento oferece
   "Vincular" (marca tratado sem criar lançamento) e "Lançar mesmo assim" fica
   sempre disponível para compra idêntica legítima. A idempotência é real: o
   veredito é reconferido na hora de salvar (sheets.js), então confirmar a mesma
   sugestão duas vezes — ou confirmar aqui algo já lançado no CapitalFlow — não
   duplica sem o dono dizer "lançar mesmo assim" diante do lançamento casado. */
const BANK_NOTIF_HANDLED_LS = "sc_bank_notif_handled";
/* catálogo amplo de fontes financeiras (item 37, paridade CapitalFlow
   1.0.1130): 31 fontes / 33 pacotes conferidos na Play Store em
   26/12/2026 — o nativo (BankNotificationParser.PACKAGES) detecta quais
   estão instalados neste aparelho e a configuração mostra instalados
   primeiro com selo. Estar no catálogo NÃO liga leitura: só fonte
   marcada + permissão do Android vira sugestão; instalada e não
   marcada é sinalizada como fonte nova, nunca lida em silêncio. */
const BANK_NOTIF_SOURCES = [
  "nubank",
  "c6",
  "inter",
  "picpay",
  "mercadopago",
  "recargapay",
  "bradesco",
  "99pay",
  "infinitepay",
  "samsungpay",
  "uber",
  "99",
  "itau",
  "bb",
  "caixa",
  "caixatem",
  "santander",
  "pagbank",
  "sicoob",
  "sicredi",
  "banrisul",
  "neon",
  "next",
  "digio",
  "safra",
  "pan",
  "bmg",
  "btg",
  "xp",
  "stone",
  "googlewallet",
];
/* fontes lidas antes do catálogo amplo: sem escolha gravada, são as
   marcadas — banco novo do catálogo nunca entra na leitura em silêncio,
   entra sinalizado p/ ele ligar (item 37) */
const BANK_NOTIF_LEGACY_SOURCES = BANK_NOTIF_SOURCES.slice(0, 12);
/* fontes sem logo de conta no app: nome e cor próprios, sem virar marca
   de conta (findBankBrand não as conhece de propósito). wallet = cartão
   de banco desconhecido; bank = instituição (conta dela casa pelo nome
   da conta ou pela marca em match, ex.: CAIXA Tem → contas Caixa) */
const BANK_NOTIF_EXTRA_BRANDS = {
  samsungpay: { id: "samsungpay", name: "Samsung Pay", col: "#1428a0", letter: "S", wallet: true },
  googlewallet: { id: "googlewallet", name: "Google Carteira", col: "#4285f4", letter: "G", wallet: true },
  uber: { id: "uber", name: "Uber", col: "#000000", letter: "U" },
  99: { id: "99", name: "99", col: "#e6a800", letter: "99" },
  caixatem: { id: "caixatem", name: "CAIXA Tem", col: "#0066b3", letter: "CT", bank: true, match: ["caixa"] },
  banrisul: { id: "banrisul", name: "Banrisul", col: "#004b8d", letter: "B", bank: true },
  next: { id: "next", name: "next", col: "#00c853", letter: "n", bank: true, match: ["bradesco"] },
  digio: { id: "digio", name: "Digio", col: "#7b1fa2", letter: "D", bank: true },
  safra: { id: "safra", name: "Safra", col: "#003366", letter: "S", bank: true },
  xp: { id: "xp", name: "XP", col: "#111111", letter: "XP", bank: true },
};
const bankNotifIsWallet = bank => !!(BANK_NOTIF_EXTRA_BRANDS[bank] && BANK_NOTIF_EXTRA_BRANDS[bank].wallet);
const bankNotifBrand = item => bankLogo("bank:" + item.bank) || BANK_NOTIF_EXTRA_BRANDS[item.bank] || null;
/* Ajustes do radar (23/12/2026, paridade CapitalFlow × SimpleCapital):
   - fontes monitoradas são escolhíveis (checkboxes na configuração da seção);
     sem escolha gravada, todas valem (comportamento anterior);
   - a folha automática é opção ligável (padrão ligado); desligada, as
     sugestões ficam só na caixa única;
   - toda sugestão vista é persistida num histórico local (90 dias): sair do
     app ou ignorar/descartar não apaga — o histórico mostra o estado
     (pendente/confirmada/ignorada/vinculada) e permite lançar, vincular ou
     descartar depois;
   - a direção é trocável na conferência (recebimento ↔ pagamento): a troca
     fica gravada no histórico e recalcula veredito/conta/classificação. */
function bankNotifSourcesSelected() {
  const sel = S.settings && S.settings.bankNotifSources;
  if (!Array.isArray(sel)) return BANK_NOTIF_LEGACY_SOURCES.slice();
  return BANK_NOTIF_SOURCES.filter(x => sel.includes(x));
}
/* fontes já apresentadas a ele (marcadas ou dispensadas no aviso de
   fonte nova); as legadas já eram lidas antes do catálogo amplo */
function bankNotifSourcesSeen() {
  const seen = S.settings && S.settings.bankNotifSeenSources;
  const base = Array.isArray(seen) ? seen : BANK_NOTIF_LEGACY_SOURCES;
  return BANK_NOTIF_SOURCES.filter(x => base.includes(x) || bankNotifSourcesSelected().includes(x));
}
function bankNotifMarkSeen(sources) {
  const seen = new Set(bankNotifSourcesSeen());
  for (const src of sources) if (BANK_NOTIF_SOURCES.includes(src)) seen.add(src);
  S.settings.bankNotifSeenSources = BANK_NOTIF_SOURCES.filter(x => seen.has(x));
}
/* instalados detectados pelo nativo na última consulta (item 37);
   sem ponte/sem resposta, nenhum selo — nunca chuta instalado */
let BANK_NOTIF_INSTALLED = [];
const bankNotifInstalled = () => BANK_NOTIF_SOURCES.filter(x => BANK_NOTIF_INSTALLED.includes(x));
/* fonte nova: instalada, não marcada e ainda não apresentada */
function bankNotifNewSources() {
  const selected = bankNotifSourcesSelected();
  const seen = bankNotifSourcesSeen();
  return bankNotifInstalled().filter(x => !selected.includes(x) && !seen.includes(x));
}
const bankNotifSourceName = src =>
  (BANK_NOTIF_EXTRA_BRANDS[src] && BANK_NOTIF_EXTRA_BRANDS[src].name) ||
  (bankLogo("bank:" + src) && bankLogo("bank:" + src).name) ||
  src;
const bankNotifAutoOn = () => !S.settings || S.settings.bankNotifAuto !== false;
const BANK_NOTIF_HISTORY_LS = "sc_bank_notif_history";
const BANK_NOTIF_HISTORY_MAX_AGE = 90 * 24 * 60 * 60 * 1000;
function bankNotifHistory() {
  try {
    const raw = localStorage.getItem(BANK_NOTIF_HISTORY_LS);
    const map = raw ? JSON.parse(raw) : {};
    return map && typeof map === "object" && !Array.isArray(map) ? map : {};
  } catch (e) {
    return {};
  }
}
function bankNotifHistorySave(map) {
  try {
    const now = Date.now();
    const entries = Object.entries(map)
      .filter(([, e]) => e && e.item && now - (e.lastSeen || e.firstSeen || 0) < BANK_NOTIF_HISTORY_MAX_AGE)
      .sort((a, b) => (b[1].lastSeen || 0) - (a[1].lastSeen || 0))
      .slice(0, 300);
    localStorage.setItem(BANK_NOTIF_HISTORY_LS, JSON.stringify(Object.fromEntries(entries)));
  } catch (e) {
    /* ignore storage errors */
  }
}
/* grava/atualiza as sugestões vistas (só os campos do aviso, nunca texto cru) */
function bankNotifRecord(items) {
  if (!items.length) return;
  const map = bankNotifHistory();
  const now = Date.now();
  for (const item of items) {
    const key = bankNotifKey(item);
    const prev = map[key] || {};
    map[key] = {
      item: {
        bank: item.bank,
        kind: item.kind,
        cents: item.cents,
        merchant: item.merchant || "",
        cardLast4: item.cardLast4 || "",
        at: item.at || now,
        /* conta × cartão reconhecido (item 37): modo + explícito/chute */
        ...(item.mode === "card" || item.mode === "account" ? { mode: item.mode, modeKnown: !!item.modeKnown } : {}),
        /* parcela reconhecida (item 32): só número/total/sentido */
        ...(bankNotifInst(item)
          ? {
              instN: bankNotifInst(item).n,
              instTotal: bankNotifInst(item).total,
              instKind: bankNotifInst(item).kind,
              instAmb: bankNotifInst(item).ambiguous,
            }
          : {}),
      },
      firstSeen: prev.firstSeen || now,
      lastSeen: now,
      dir: prev.dir || "",
      card: prev.card || "",
    };
  }
  bankNotifHistorySave(map);
}
function bankNotifHistoryPatch(key, patch) {
  const map = bankNotifHistory();
  if (!map[key]) return;
  Object.assign(map[key], patch);
  bankNotifHistorySave(map);
}
/* estado da sugestão p/ o histórico: pendente até ser confirmada (lançada,
   fatura baixada ou recebimento de cliente), vinculada ou ignorada */
function bankNotifState(key) {
  const done = bankNotifHandledInfo(key);
  if (!done) return "pending";
  if (done.how === "linked") return "linked";
  if (done.how === "ignored") return "ignored";
  return "confirmed";
}
/* todas as sugestões conhecidas das fontes marcadas: as da bandeja + as do
   histórico que já saíram da bandeja — sair do app não some com a
   notificação, e fonte desmarcada some também do histórico. Pendentes
   primeiro sempre (a ordem da bandeja não manda no agrupamento); dentro de
   cada grupo, a ordem de chegada se mantém. */
function bankNotifAllItems(fetched) {
  const seen = new Set();
  const rows = [];
  const hist = bankNotifHistory();
  const selected = bankNotifSourcesSelected();
  const withDir = item => {
    const e = hist[bankNotifKey(item)];
    return e && e.dir ? { ...item, _dir: e.dir } : item;
  };
  for (const item of fetched || []) {
    if (!selected.includes(item.bank)) continue;
    const key = bankNotifKey(item);
    if (seen.has(key)) continue;
    seen.add(key);
    rows.push(withDir(item));
  }
  const rest = Object.entries(hist)
    .filter(([key, e]) => e && e.item && !seen.has(key) && selected.includes(e.item.bank) && bankNotifBrand(e.item))
    .sort((a, b) => {
      const pa = bankNotifState(a[0]) === "pending" ? 0 : 1;
      const pb = bankNotifState(b[0]) === "pending" ? 0 : 1;
      return pa - pb || (b[1].item.at || 0) - (a[1].item.at || 0);
    });
  for (const [, e] of rest) rows.push(withDir(e.item));
  const rank = item => (bankNotifState(bankNotifKey(item)) === "pending" ? 0 : 1);
  return rows.sort((a, b) => rank(a) - rank(b)); // sort estável: grupo mantém a ordem de chegada
}
/* ícone temático da fonte (redesign 24/12/2026, paridade CF 1.0.1122): banco
   pelo logo do registro local (Bradesco Cartões, RecargaPay, 99Pay…);
   Samsung Pay é carteira azul com aproximação, Uber faixa preta com o nome e
   99 corridas amarelo com carrinho — distinto do 99Pay, que é logo de banco */
function bankNotifEmblem(item) {
  const brand = bankNotifBrand(item);
  if (bankLogo("bank:" + item.bank)) return emblem({ i: "bank:" + item.bank, c: brand.col }, "sm bn-emb");
  if (item.bank === "samsungpay")
    return (
      '<span class="emb sm bn-emb bn-spay" aria-hidden="true"><svg viewBox="0 0 24 24">' +
      '<rect x="2.6" y="6.4" width="15.4" height="11.2" rx="2.6" fill="none" stroke="#fff" stroke-width="1.9"/>' +
      '<path d="M2.6 9.6h15.4" stroke="#fff" stroke-width="1.9"/>' +
      '<path d="M18.9 9.2a4.4 4.4 0 0 1 0 5.6M20.9 7.4a7.4 7.4 0 0 1 0 9.2" fill="none" stroke="#fff" stroke-width="1.8" stroke-linecap="round"/>' +
      '<circle cx="6.2" cy="14.2" r="1.15" fill="#fff"/></svg></span>'
    );
  if (item.bank === "uber") return '<span class="emb sm bn-emb bn-uber" aria-hidden="true">Uber</span>';
  if (item.bank === "99") {
    const car = ICONS.directions_car;
    return (
      '<span class="emb sm bn-emb bn-99" aria-hidden="true">' +
      (car ? '<svg viewBox="0 -960 960 960"><path fill="currentColor" d="' + car[0] + '"/></svg>' : "") +
      '<span class="bn-99n">99</span></span>'
    );
  }
  return (
    '<span class="emb sm bn-emb" style="background:' +
    brand.col +
    ";--ec:" +
    brand.col +
    ';color:#fff"><span class="emo">' +
    esc(brand.letter) +
    "</span></span>"
  );
}
let BANK_NOTIF_ITEMS = [];
let BANK_NOTIF_RETURN = "check"; // de onde a sugestão foi aberta: conferência, caixa única ou folha automática
/* folha automática ao abrir (pedido do Sócrates, 23/12/2026, a partir do print
   da folha Conferir saldos): sugestões novas sobem sozinhas na inicial, só com
   a ponte Android, sem empilhar sobre outra folha/pop e com prioridade sobre a
   conferência de saldos — ela vem depois, ao fechar esta. Dispensar sem tratar
   (✕, tocar fora, voltar, "Agora não") grava as chaves mostradas com o dia em
   America/Manaus e elas não importunam de novo no mesmo dia; item novo depois
   pode subir sozinho. Tratado/ignorado nunca reaparece (handled). Nada lança
   sozinho: confirmar abre pré-preenchido, como na caixa única. */
const BANK_NOTIF_AUTO_LS = "sc_bank_notif_auto_dismissed";
let BANK_NOTIF_AUTO = false; // a folha automática está aberta agora
let BANK_NOTIF_AUTO_KEYS = []; // chaves mostradas nela (p/ registrar a dispensa)
function bankNotifAutoDismissed() {
  try {
    const raw = localStorage.getItem(BANK_NOTIF_AUTO_LS);
    const map = raw ? JSON.parse(raw) : {};
    return map && typeof map === "object" ? map : {};
  } catch (e) {
    return {};
  }
}
function bankNotifDismissAuto(keys) {
  try {
    const day = manausDay(Date.now());
    const map = {};
    for (const [k, d] of Object.entries(bankNotifAutoDismissed())) if (d === day) map[k] = d; // só hoje importa
    keys.forEach(k => (map[k] = day));
    localStorage.setItem(BANK_NOTIF_AUTO_LS, JSON.stringify(map));
  } catch (e) {
    /* ignore storage errors */
  }
}
/* a folha automática fechou sem tratar o que restava (closeSheet avisa): grava
   a dispensa do dia e só então oferece a conferência de saldos, sem empilhar */
function bankNotifAutoClosed() {
  const keys = BANK_NOTIF_AUTO_KEYS.filter(k => !bankNotifHandledInfo(k));
  BANK_NOTIF_AUTO = false;
  BANK_NOTIF_AUTO_KEYS = [];
  if (keys.length) bankNotifDismissAuto(keys);
  if (!BACKTO) setTimeout(() => maybeOpenBalanceCheck(true), 0);
}
const bankNotifKey = item =>
  [item.bank, item.kind, item.cents, item.merchant || "", item.cardLast4 || "", item.at || ""].join("|");
function bankNotifHandled() {
  try {
    const raw = localStorage.getItem(BANK_NOTIF_HANDLED_LS);
    const map = raw ? JSON.parse(raw) : {};
    return map && typeof map === "object" ? map : {};
  } catch (e) {
    return {};
  }
}
/* tratado: {at, how: launched|linked|ignored, txId?}; formato antigo era só o
   carimbo (número) e continua valendo como "tratado" */
function bankNotifHandledInfo(key) {
  const v = bankNotifHandled()[key];
  if (!v) return null;
  return typeof v === "object" ? v : { at: v, how: "launched" };
}
function markBankNotifHandled(key, info) {
  if (!key) return;
  try {
    const map = bankNotifHandled();
    map[key] = Object.assign({ at: Date.now(), how: "launched" }, info || {});
    const stamp = v => (v && typeof v === "object" ? v.at || 0 : v || 0);
    const keys = Object.keys(map).sort((x, y) => stamp(map[y]) - stamp(map[x]));
    keys.slice(200).forEach(k => delete map[k]); // só os 200 mais recentes
    localStorage.setItem(BANK_NOTIF_HANDLED_LS, JSON.stringify(map));
  } catch (e) {
    /* ignore storage errors */
  }
}
/* direção da sugestão: a do aviso, salvo troca manual na conferência
   (item._dir, gravado no histórico) — ex.: Pix que abriu como recebimento
   mas era pagamento */
const BANK_NOTIF_INCOME_KINDS = [
  "Pix recebido",
  "Transferência recebida",
  "Pagamento recebido",
  "Venda recebida",
  "Estorno/reembolso",
  "Salário/benefício",
];
const bankNotifIncome = item =>
  item._dir
    ? item._dir === "in"
    : BANK_NOTIF_INCOME_KINDS.includes(String(item.kind || "")) || /recebid/i.test(String(item.kind || ""));
/* direção reconhecida (28/12/2026, decisão do Sócrates): o aviso nomeou o
   tipo (Pix recebido, Compra, Pagamento…) ou ele já trocou na mão — a
   conferência não despeja o alternador Pagamento/Recebimento, só o
   caminho discreto p/ trocar. Sem tipo reconhecido, o alternador fica. */
const BANK_NOTIF_KNOWN_KINDS = new Set([
  ...BANK_NOTIF_INCOME_KINDS,
  "Pix enviado",
  "Transferência enviada",
  "Compra",
  "Pagamento de fatura",
  "Aviso de fatura",
  "Boleto pago",
  "Saque",
  "Tarifa/encargo",
  "Pagamento",
  "Recarga",
  "Corrida",
]);
const bankNotifDirRecognized = item => !!(item && (item._dir || BANK_NOTIF_KNOWN_KINDS.has(String(item.kind || ""))));
/* categoria neutra quando nenhuma provável: gravar nunca trava por
   categoria (28/12/2026); a provável vem antes, corrigível no chip */
const bankNotifNeutralCat = income => {
  const pool = (income ? inCats() : outCats()).filter(c => !c.hidden);
  const found = pool.find(c => c.id === (income ? "otherin" : "other")) || pool[pool.length - 1];
  return found ? found.id : null;
};
const bankNotifCatOrNeutral = item =>
  (bankNotifProbableCat(item) || {}).id || bankNotifNeutralCat(bankNotifIncome(item));
const manausDay = ts =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "America/Manaus" }).format(new Date(Number(ts) || Date.now()));
const bankNotifDay = item => manausDay(item.at);
/* estabelecimento da sugestão: o do aviso; corrida não traz um, o beneficiário
   é a própria marca (Uber/99) */
function bankNotifMerchant(item) {
  const m = typeof item.merchant === "string" ? item.merchant.trim().slice(0, 64) : "";
  if (m) return m;
  const brand = BANK_NOTIF_EXTRA_BRANDS[item.bank];
  return brand && item.bank !== "samsungpay" ? brand.name : "";
}
/* parcela reconhecida no aviso (item 32), validada: {n,total,kind,ambiguous}
   ou null. kind "per" = valor do aviso é o da parcela; "total" = é o total
   da compra; "amb" = ambíguo, a conferência decide (nunca chute). */
function bankNotifInst(item) {
  const n = Math.trunc(Number(item && item.instN)),
    total = Math.trunc(Number(item && item.instTotal));
  if (!parcValidPair(n, total)) return null;
  const kind = ["per", "total", "amb"].includes(item.instKind) ? item.instKind : "amb";
  return { n, total, kind, ambiguous: !!item.instAmb || kind === "amb" };
}
/* Reconhecimento determinístico (item 37, paridade CapitalFlow
   1.0.1130): tipo do aviso, quem mandou/recebeu, conta × cartão
   explícito ou chute sinalizado e categoria provável com motivo —
   regras locais, sugestão p/ confirmar/corrigir, nada lança sozinho.
   IA não participa (plano já está no CapitalFlow p/ aprovação dele). */
function bankNotifKindLabel(item) {
  const kind = String(item.kind || "");
  if (kind === "Compra")
    return T(
      item.mode === "account"
        ? "bankNotif.kindPurchaseAcc"
        : item.modeKnown
          ? "bankNotif.kindPurchaseCard"
          : "bankNotif.kindPurchase"
    );
  return kind || T(bankNotifIncome(item) ? "bankNotif.kindIncome" : "bankNotif.kindPayment");
}
/* categoria provável: primeiro o tipo do aviso, depois o que ele já
   lançou p/ esse estabelecimento, depois palavras do estabelecimento
   com categoria própria (supermercado/farmácia/combustível não viram
   genérico). Categoria do CapitalFlow sincronizada com o nome canônico
   vence a embutida; sem pista ou sem categoria da direção, null — a
   folha abre sem fingir certeza. Motivo sempre escrito e trocável. */
let BANK_NOTIF_PROBABLE_CACHE = { key: "", map: new Map() };
function bankNotifProbableCat(item) {
  const cacheKey = saveSeq + "|" + S.txns.length + "|" + S.cats.length + "|" + (S.txns[S.txns.length - 1] || {}).id;
  if (BANK_NOTIF_PROBABLE_CACHE.key !== cacheKey) BANK_NOTIF_PROBABLE_CACHE = { key: cacheKey, map: new Map() };
  const itemKey = [item.kind, item.bank, bankNotifMerchant(item), bankNotifIncome(item)].join("|");
  if (BANK_NOTIF_PROBABLE_CACHE.map.has(itemKey)) return BANK_NOTIF_PROBABLE_CACHE.map.get(itemKey);
  const found = bankNotifProbableCatCompute(item);
  BANK_NOTIF_PROBABLE_CACHE.map.set(itemKey, found);
  return found;
}
function bankNotifProbableCatCompute(item) {
  const income = bankNotifIncome(item);
  const kind = String(item.kind || "");
  const pick = (canonical, builtin, reasonKey, reasonParams) => {
    const pool = (income ? inCats() : outCats()).filter(c => !c.hidden);
    const byName = pool.find(c => bankNotifNorm(catName(c)) === bankNotifNorm(canonical));
    const byId = pool.find(c => c.id === builtin);
    const found = byName || byId;
    return found ? { id: found.id, name: catName(found), reasonKey, reasonParams: reasonParams || {} } : null;
  };
  const byKind = {
    "Salário/benefício": ["Salário", "income", "bankNotif.reasonSalary"],
    "Estorno/reembolso": ["Reembolso", "otherin", "bankNotif.reasonRefund"],
    "Venda recebida": ["Venda", "income", "bankNotif.reasonSale"],
    "Tarifa/encargo": ["Juros e encargos", "bills", "bankNotif.reasonFee"],
    Corrida: ["Transporte", "transport", "bankNotif.reasonRide"],
    Recarga: ["Contas da casa", "bills", "bankNotif.reasonTopUp"],
    "Boleto pago": ["Contas da casa", "bills", "bankNotif.reasonBoleto"],
  }[kind];
  if (byKind) {
    const fromKind = pick(byKind[0], byKind[1], byKind[2]);
    if (fromKind) return fromKind;
  }
  if (kind === "Aviso de fatura" || kind === "Pagamento de fatura" || kind === "Saque") return null;
  const merchant = bankNotifMerchant(item);
  const wanted = bankNotifTokens(merchant);
  if (wanted.length) {
    /* o que ele já lançou p/ esse estabelecimento manda na categoria */
    const counts = new Map();
    for (const t of S.txns) {
      if ((income ? t.type !== "income" : t.type !== "expense") || !t.cat) continue;
      const have = new Set(bankNotifTokens(t.payee || ""));
      if (wanted.every(w => have.has(w))) counts.set(t.cat, (counts.get(t.cat) || 0) + 1);
    }
    const best = [...counts.entries()].sort((a, b) => b[1] - a[1])[0];
    if (best) {
      const pool = (income ? inCats() : outCats()).filter(c => !c.hidden);
      const found = pool.find(c => c.id === best[0]);
      if (found)
        return {
          id: found.id,
          name: catName(found),
          reasonKey: "bankNotif.reasonHistory",
          reasonParams: { name: merchant },
        };
    }
  }
  const text = bankNotifNorm(merchant);
  if (!text) return null;
  /** @type {[RegExp, string, string][]} */
  const rules = [
    [/supermerc|atacad|hipermerc|mercearia|hortifruti|acougue/, "Supermercado", "groceries"],
    [/farmac|drogaria/, "Farmácia", "health"],
    [/\bposto\b|combust|gasolina|diesel|etanol|shell|ipiranga|petrobras/, "Combustível", "transport"],
    [
      /ifood|rappi|99 food|uber eats|restaurante|pizzaria|lanchonete|hamburguer|churrasc|padaria|cafeteria|sorveteria|acai/,
      "Alimentação",
      "food",
    ],
    [/netflix|spotify|disney|prime video|globoplay|deezer|youtube|hbo|paramount|assinatura/, "Assinaturas", "fun"],
    [/uber|\b99\b|taxi|onibus|metro|estacionamento|pedagio/, "Transporte", "transport"],
    [/hospital|clinica|laborat|odont|unimed|hapvida|amil|plano de saude/, "Saúde", "health"],
    [/escola|faculdade|universidade|curso|udemy|livraria/, "Educação", "education"],
    [/cinema|teatro|steam|playstation|xbox|ingresso|hotel|viagem/, "Lazer", "fun"],
    [
      /amazon|mercado livre|shopee|shein|aliexpress|magalu|americanas|casas bahia|kabum|shopping/,
      "Compras",
      "shopping",
    ],
    [/energia|internet|saneamento|telefone|\bvivo\b|\bclaro\b|\btim\b|aluguel|condomin/, "Contas da casa", "bills"],
  ];
  for (const [pattern, canonical, builtin] of rules) {
    if (pattern.test(text)) {
      const found = pick(canonical, builtin, "bankNotif.reasonMerchant", { name: merchant });
      if (found) return found;
    }
  }
  return null;
}
/* resumo curto do reconhecimento p/ a linha do radar: tipo, de/para
   quem, conta×cartão a conferir e categoria provável — só o que foi
   reconhecido, sem inventar nem repetir título/fonte */
function bankNotifRecognitionParts(item, title) {
  const parts = [bankNotifKindLabel(item)];
  const who = bankNotifMerchant(item);
  const brand = bankNotifBrand(item);
  if (who && who !== title && who !== (brand && brand.name))
    parts.push(T(bankNotifIncome(item) ? "bankNotif.fromWho" : "bankNotif.toWho", { name: who }));
  if (item.mode && item.modeKnown === false && String(item.kind || "") !== "Aviso de fatura")
    parts.push(T(bankNotifIsWallet(item.bank) ? "bankNotif.modeCheckWallet" : "bankNotif.modeCheckGeneric"));
  const probable = bankNotifProbableCat(item);
  if (probable) parts.push(T("bankNotif.probableCat", { category: probable.name }));
  return parts;
}
const bankNotifNorm = v =>
  String(v || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
const BANK_NOTIF_STOP = new Set([
  "de",
  "da",
  "do",
  "das",
  "dos",
  "e",
  "em",
  "no",
  "na",
  "pix",
  "compra",
  "pagamento",
  "cartao",
  "conta",
  "despesa",
  "notificacao",
  "bancaria",
  "corrida",
  "viagem",
  "enviado",
  "recebido",
]);
const bankNotifTokens = v =>
  bankNotifNorm(v)
    .split(" ")
    .filter(t => t.length >= 2 && !BANK_NOTIF_STOP.has(t));
function bankNotifEntryLast4(t) {
  const meta = typeof sbLoadCardMeta === "function" ? sbLoadCardMeta() : {};
  if (meta[t.account] && /^\d{4}$/.test(meta[t.account].last4 || "")) return meta[t.account].last4;
  const a = acc(t.account);
  const m = String((a && a.name) || "").match(/final\s*:?\s*(\d{4})\b/i);
  return m ? m[1] : "";
}
/* Veredito da sugestão contra os lançamentos existentes (locais + sincronizados
   do CapitalFlow). Pontuação espelhada do CapitalFlow: valor 40 + mesmo dia 25
   + modo cartão/conta 10 + final do cartão 25 + banco 15 + estabelecimento 20
   + marca de origem 20 + horário próximo 10; >= 75 é lançamento igual (o limiar
   de duplicidade do CF), 50–74 é provável duplicidade, abaixo é novo. Valor ou
   dia diferentes nunca casam; final do cartão ou banco divergentes excluem.
   Compra parcelada (item 32): casa também pelo valor da parcela — o aviso
   pode trazer a parcela enquanto o lançamento guarda o total restante, e a
   parcela seguinte chega meses depois da compra; sem isso, cada mês
   lançaria a mesma compra de novo. */
function bankNotifVerdict(item) {
  /* aviso de fatura ainda não é pagamento: não casa com despesa igual
     do dia nem oferece vincular — quem resolve é baixar/ignorar */
  if (String(item.kind || "") === "Aviso de fatura" && !item._dir)
    return { level: "new", entry: null, score: 0, reasons: [] };
  const cents = Number(item.cents);
  const day = bankNotifDay(item);
  const income = bankNotifIncome(item);
  const wantCard = item.mode === "card" || (item.mode !== "account" && String(item.kind || "") === "Compra");
  const last4 = /^\d{4}$/.test(String(item.cardLast4 || "")) ? String(item.cardLast4) : "";
  const wanted = bankNotifTokens(bankNotifMerchant(item));
  const handled = bankNotifHandledInfo(bankNotifKey(item));
  const inst = income ? null : bankNotifInst(item);
  let best = null;
  for (const t of S.txns) {
    /* transferência já lançada também casa com a sugestão de saída
       (classificação corrigível do item 31 não duplica) */
    if ((income ? t.type !== "income" : t.type !== "expense" && t.type !== "transfer") || t.feeOf || t.noSpend)
      continue;
    const amountCents = Math.round(Number(t.amount) * 100);
    const parc = inst && t.type === "expense" ? parcOf(t) : null;
    /* valor da parcela casa com o aviso (sentido não-total), mesmo o
       lançamento guardando o total restante */
    const perMatch = !!(
      parc &&
      parc.perCents > 0 &&
      Math.abs(parc.perCents - cents) <= 1 &&
      inst.kind !== "total" &&
      /* mesma compra: total igual e parcela atual igual ou seguinte na
         janela de meses — 2/10 não casa com 5/12 pelo valor */
      parc.total === inst.total &&
      inst.n >= parc.n &&
      (amountCents !== cents || (parc.total > 1 && inst.n > 1))
    );
    const sameDay = t.date === day;
    /* parcela seguinte da mesma compra: número/total e valor da parcela
       casam, na janela de meses esperada desde a data da compra */
    const elapsed = parc ? inst.n - parc.n : 0;
    const dayDiff = daysBetween(t.date, day);
    const futureParc = !!(
      perMatch &&
      inst.n > 1 &&
      parc.total === inst.total &&
      elapsed >= 0 &&
      dayDiff >= Math.max(0, (elapsed - 1) * 28) &&
      dayDiff <= (elapsed === 0 ? 7 : (elapsed + 1) * 31)
    );
    if (amountCents !== cents && !perMatch) continue;
    if (!sameDay && !futureParc) continue;
    const a = acc(t.account);
    if (a && a.currency && a.currency !== "BRL") continue;
    /* vinculado pelo dono a este lançamento: é ele, sem depender de pontuação */
    const linked = handled && handled.how === "linked" && handled.txId === t.id;
    const reasons = [
      perMatch && amountCents !== cents ? "mesmo valor da parcela" : "mesmo valor",
      futureParc && !sameDay ? parcLabel(inst.n, inst.total) + " da mesma compra" : "mesmo dia",
    ];
    let score = 65;
    let strongCorroborated = false;
    if ((a && a.type === "card") === wantCard) {
      score += 10;
      reasons.push(wantCard ? "cartão" : "conta");
    } else score -= 15;
    if (last4) {
      const entryLast4 = bankNotifEntryLast4(t);
      if (entryLast4 && entryLast4 !== last4) continue;
      if (entryLast4) {
        score += 25;
        reasons.push("cartão final " + last4);
      }
    }
    const entryBrand = a ? bankLogo(accEmb(a).i) : null;
    if (entryBrand && !BANK_NOTIF_EXTRA_BRANDS[item.bank]) {
      if (entryBrand.id === item.bank || (item.bank === "99" && entryBrand.id === "99pay")) {
        score += 15;
        reasons.push(bankNotifBrand(item).name);
      } else continue; // banco divergente não casa
    } else if (entryBrand && item.bank === "99" && entryBrand.id === "99pay") {
      score += 15;
      reasons.push("99Pay");
    }
    if (wanted.length) {
      const found = new Set(bankNotifTokens((t.payee || "") + " " + (t.note || "")));
      const hits = wanted.filter(x => found.has(x)).length;
      const sim = hits / wanted.length;
      if (sim >= 0.5) {
        score += 20;
        strongCorroborated = true;
        reasons.push("estabelecimento semelhante");
      } else if (sim > 0) score += 8;
      else score -= 10;
    }
    const noteNorm = bankNotifNorm(t.note);
    if (String(t.note || "").includes("[origem:notificacao-bancaria]") || noteNorm.includes("notificacao bancaria")) {
      score += 20;
      reasons.push("origem: notificação bancária");
    }
    if (sameDay && Number(t.ts) > 0 && Number(item.at) > 0) {
      const deltaH = (Number(t.ts) - Number(item.at)) / 3600000;
      if (deltaH >= -2 && deltaH <= 12) {
        score += 10;
        reasons.push("horário próximo");
      } else if (deltaH < -12) score -= 20;
    }
    /* parcela futura sem corroboração forte (estabelecimento/origem) é
       provável, nunca certeza: banco/final iguais outra compra no mesmo
       cartão também tem */
    if (futureParc && !sameDay && !strongCorroborated) score = Math.min(score, 74);
    /* salto de mais de uma parcela, ou parcela seguinte no mesmo dia:
       provável, nunca certa — pode ser outra compra igual */
    if (perMatch && (elapsed > 1 || (elapsed >= 1 && dayDiff < 28))) score = Math.min(score, 74);
    /* aviso ambíguo nunca é duplicidade certa antes da conferência */
    if (inst && inst.ambiguous) score = Math.min(score, 74);
    /* casa só pelo valor da parcela sem estabelecimento semelhante:
       provável, nunca certa */
    if (perMatch && amountCents !== cents && !strongCorroborated) score = Math.min(score, 74);
    if (linked) score = Math.max(score, 100);
    if (!best || score > best.score) best = { entry: t, score, reasons, linked: !!linked };
  }
  if (!best || best.score < 50) return { level: "new", entry: null, score: best ? best.score : 0, reasons: [] };
  return {
    level: best.score >= 75 ? "exact" : "probable",
    entry: best.entry,
    score: best.score,
    reasons: best.reasons,
  };
}
/* descrição curta do lançamento casado, p/ mostrar na sugestão e no aviso de salvar */
function bankNotifEntryLabel(t) {
  const a = acc(t.account);
  const name = (t.payee || t.note || "").trim();
  const parc = parcOf(t);
  return [name, money(t.amount, "BRL"), parc ? parcLabel(parc.n, parc.total) : "", t.date, a ? accInstLabel(a) : ""]
    .filter(Boolean)
    .join(" · ");
}
/* Origem identificada + pré-seleção sinalizada (paridade CF 1.0.1127): diz de
   qual banco/cartão veio o aviso e se a conta pré-selecionada é certeza
   (banco/final casados) ou chute (maior saldo / várias contas do mesmo
   banco) — chute nunca parece certeza na folha. */
function bankNotifAccountInfo(item) {
  const brand = bankNotifBrand(item);
  const last4 = /^\d{4}$/.test(String(item.cardLast4 || "")) ? String(item.cardLast4) : "";
  const origin = (brand ? brand.name : String(item.bank || "")) + (last4 ? " · final " + last4 : "");
  const income = bankNotifIncome(item);
  const byBalance = sortMixedAccounts(activeAccounts(), balances());
  const fallback = () => {
    const pool = income ? byBalance.filter(a => a.type !== "card") : byBalance;
    return (pool[0] || byBalance[0] || {}).id || "";
  };
  const byFinal = list => {
    if (!last4) return [];
    const meta = typeof sbLoadCardMeta === "function" ? sbLoadCardMeta() : {};
    return list.filter(
      a =>
        (meta[a.id] && meta[a.id].last4 === last4) ||
        new RegExp("final\\s*:?\\s*" + last4 + "\\b", "i").test(a.name || "")
    );
  };
  const guess = kind => ({ id: fallback(), certain: false, guess: kind, origin, last4 });
  if (bankNotifIsWallet(item.bank)) {
    /* carteira paga com cartão de outro banco: só o final identifica */
    const hits = byFinal(activeAccounts().filter(a => a.type === "card"));
    if (hits.length === 1) return { id: hits[0].id, certain: true, guess: "", origin, last4 };
    if (hits.length > 1) return { id: hits[0].id, certain: false, guess: "ambiguous", origin, last4 };
    return guess(last4 ? "final" : "balance");
  }
  const extra = BANK_NOTIF_EXTRA_BRANDS[item.bank];
  if (extra && !extra.bank) return guess("balance"); // Uber/99: corrida não diz a conta
  const candidates = byBalance.filter(a => {
    const b = bankLogo(accEmb(a).i);
    if (b && (b.id === item.bank || (extra && (extra.match || []).includes(b.id)))) return true;
    /* instituição sem logo de conta (Banrisul/next/Digio/Safra/XP):
       casa pelo nome da conta (token inteiro), nunca por chute */
    if (!extra || !extra.bank) return false;
    const accTokens = bankNotifNorm(a.name).split(" ");
    return bankNotifNorm(extra.name)
      .split(" ")
      .every(t => accTokens.includes(t));
  });
  if (!candidates.length) return guess(last4 ? "final" : "balance");
  const hits = byFinal(candidates);
  if (hits.length === 1) return { id: hits[0].id, certain: true, guess: "", origin, last4 };
  if (hits.length > 1) return { id: hits[0].id, certain: false, guess: "ambiguous", origin, last4 };
  /* final informado mas nenhuma conta/cartão dele: sugestão sinalizada,
     nunca certeza — mesmo havendo um candidato só do banco */
  if (last4) {
    const wantCardF = item.mode === "card" || (item.mode !== "account" && /compra|cart/i.test(String(item.kind || "")));
    const poolF = candidates.filter(a => (a.type === "card") === wantCardF);
    return { id: (poolF[0] || candidates[0]).id, certain: false, guess: "final", origin, last4 };
  }
  if (candidates.length === 1) {
    /* conta/cartão único da instituição pré-selecionado; se o modo
       explícito do aviso (conta × cartão) não bate com o tipo dela,
       é sugestão sinalizada, não certeza */
    const modeMismatch =
      item.modeKnown &&
      ((item.mode === "card" && candidates[0].type !== "card") ||
        (item.mode === "account" && candidates[0].type === "card"));
    const incomeCard = income && candidates[0].type === "card";
    /* CAIXA Tem/next casando só pela marca-mãe (Caixa/Bradesco) é
       sugestão sinalizada: a conta pode ser outra da mesma instituição */
    const viaParent =
      extra &&
      extra.match &&
      extra.match.length &&
      !bankNotifNorm(candidates[0].name).includes(bankNotifNorm(extra.name));
    return {
      id: candidates[0].id,
      certain: !incomeCard && !modeMismatch && !viaParent,
      guess: incomeCard || modeMismatch || viaParent ? "ambiguous" : "",
      origin,
      last4,
    };
  }
  /* várias contas do mesmo banco: compra sugere cartão; Pix/débito/
     pagamento/recebimento sugere conta — mas é sugestão sinalizada,
     nunca certeza (certeza só com final casado ou conta única do banco) */
  const wantCard = item.mode === "card" || (item.mode !== "account" && /compra|cart/i.test(String(item.kind || "")));
  const pool = candidates.filter(a => (a.type === "card") === wantCard);
  const pick = (pool[0] || candidates[0]).id;
  return { id: pick, certain: false, guess: "ambiguous", origin, last4 };
}
function bankNotifAccount(item) {
  return bankNotifAccountInfo(item).id;
}
/* Pagamento de fatura (paridade CF): saída cujo valor casa com uma fatura
   aberta/fechada de cartão do mesmo banco, ou cujo aviso diz "fatura", ganha
   a classificação — baixar usa a folha/RPC oficial de pagar fatura já
   existente (libera limite, sem despesa nova); valor divergente baixa
   parcial. Nunca baixa sozinho. */
function bankNotifInvoiceCandidates(item) {
  if (bankNotifIncome(item) || typeof sbLoadCardMeta !== "function") return [];
  const meta = sbLoadCardMeta();
  const cents = Number(item.cents);
  const saysInvoice = /fatura/i.test(String(item.kind || "") + " " + String(item.merchant || ""));
  const out = [];
  for (const a of activeAccounts()) {
    if (a.type !== "card" || !String(a.id).startsWith("cf-card-")) continue;
    const inv = meta[a.id] && meta[a.id].invoice;
    if (!inv || !(inv.amount > 0)) continue;
    const cycles =
      inv.cycles && inv.cycles.length
        ? inv.cycles
        : [{ dueMonth: inv.dueMonth, amount: inv.amount, dueDate: inv.dueDate || "" }];
    const brand = bankLogo(accEmb(a).i);
    const sameBank = !!brand && brand.id === item.bank;
    const last4 = /\d{4}/.test(String(item.cardLast4 || "")) ? String(item.cardLast4) : "";
    const sameFinal =
      !!last4 &&
      ((meta[a.id] && meta[a.id].last4 === last4) ||
        new RegExp("final\\s*:?\\s*" + last4 + "\\b", "i").test(a.name || ""));
    for (const c of cycles) {
      if (!(c.amount > 0)) continue;
      const exact = Math.round(c.amount * 100) === cents;
      if (!saysInvoice && !(exact && sameBank)) continue;
      out.push({
        accId: a.id,
        name: accInstLabel(a),
        dueMonth: c.dueMonth,
        amount: c.amount,
        dueDate: c.dueDate || "",
        exact,
        score: (exact ? 100 : 0) + (sameBank ? 50 : 0) + (sameFinal ? 30 : 0) + (saysInvoice ? 40 : 0),
      });
    }
  }
  return out.sort((x, y) => y.score - x.score);
}
/* Recebimento de cliente (paridade CF): contratos CF abertos de empréstimo;
   o nome do pagador no aviso pré-sugere o cliente quando casa (tokens do
   nome), sem nunca baixar sozinho. */
function bankNotifClientLoans() {
  return (S.loans || []).filter(
    l => String(l.id).startsWith("cf-loan-") && l.kind === "lend" && l.status !== "closed" && !l.payable
  );
}
/* Quem mandou já sugere o cliente (item 39, paridade CapitalFlow
   1.0.1132): nome completo (exact), primeiro+último (strong) ou chute
   fraco único — primeiro+segundo ou nome abreviado com inicial (weak,
   sinalizado "confira"). Empate no topo é ambíguo: nenhum pré-vinculado
   e a folha mostra os candidatos. Apelido do devedor (debtor_name do
   contrato) casa igual ao nome do cadastro. Um nome só nunca sugere. */
function bankNotifClientSuggestion(item) {
  const empty = { loan: null, candidates: [], strength: null, ambiguous: false };
  if (!bankNotifIncome(item)) return empty;
  const payerRaw = bankNotifNorm(bankNotifMerchant(item)).split(" ").filter(Boolean);
  const payer = payerRaw.filter(t => t.length >= 2 && !BANK_NOTIF_STOP.has(t));
  const initials = payerRaw.filter(t => t.length === 1);
  if (payer.length < 2 && !(payer.length === 1 && initials.length)) return empty;
  const payerSet = new Set(payer);
  const scoreName = name => {
    const tokens = bankNotifNorm(name)
      .split(" ")
      .filter(t => t.length >= 2 && !BANK_NOTIF_STOP.has(t));
    if (tokens.length < 2)
      return bankNotifNorm(name) && bankNotifNorm(name) === bankNotifNorm(bankNotifMerchant(item)) ? 3 : 0;
    if (tokens.every(t => payerSet.has(t))) return 3;
    if (payer.length >= 2 && payer.every(t => tokens.includes(t))) return 2;
    if (payerSet.has(tokens[0]) && payerSet.has(tokens[tokens.length - 1])) return 2;
    if (payerSet.has(tokens[0]) && payerSet.has(tokens[1])) return 1;
    if (payerSet.has(tokens[0]) && (initials.includes(tokens[tokens.length - 1][0]) || initials.includes(tokens[1][0])))
      return 1;
    if (payerSet.has(tokens[tokens.length - 1]) && initials.includes(tokens[0][0])) return 1;
    return 0;
  };
  const meta = typeof cfLoadMeta === "function" ? cfLoadMeta() : null;
  const scored = bankNotifClientLoans()
    .map(l => {
      const contract = meta ? meta.contracts.get(String(l.id).slice("cf-loan-".length)) : null;
      const names = [l.person || loanWho(l), contract && contract.debtorName].filter(Boolean);
      return { loan: l, score: Math.max(0, ...names.map(scoreName)) };
    })
    .filter(x => x.score > 0);
  const best = scored.reduce((max, x) => Math.max(max, x.score), 0);
  if (!best) return empty;
  const candidates = scored.filter(x => x.score === best).map(x => x.loan);
  /* vários contratos do MESMO cliente não é ambiguidade de cliente: o
     contrato que casa com o valor (total ou só juros) desempata abaixo */
  const sameClient =
    candidates.length > 1 &&
    candidates.every(
      l => bankNotifNorm(l.person || loanWho(l)) === bankNotifNorm(candidates[0].person || loanWho(candidates[0]))
    );
  const byAmount = candidates.length > 1 ? bankNotifContractByAmount(candidates, item) : null;
  return {
    loan: candidates.length === 1 ? candidates[0] : byAmount ? byAmount.loan : null,
    candidates,
    strength: best >= 3 ? "exact" : best === 2 ? "strong" : "weak",
    ambiguous: candidates.length > 1 && !byAmount,
    sameClient,
    instId: byAmount ? byAmount.instId : "",
    byAmount: !!byAmount,
  };
}
/* contrato sugerido pelo valor do aviso (total da parcela ou só os
   juros) quando único entre os candidatos — sinalizado na folha */
function bankNotifContractByAmount(loans, item) {
  if (typeof sbReceiveRows !== "function") return null;
  const cents = Number(item.cents);
  const hits = [];
  for (const l of loans) {
    const { rows } = sbReceiveRows(String(l.id).slice("cf-loan-".length));
    for (const row of rows) {
      const total = Math.round(Number(row.cap) * 100);
      const interest = Math.round(Number(row.debt && row.debt.interest) * 100);
      if (total === cents || (interest > 0 && interest === cents)) hits.push({ loan: l, instId: row.inst.id });
    }
  }
  return hits.length === 1 ? hits[0] : null;
}
function bankNotifClientMatch(item) {
  return bankNotifClientSuggestion(item).loan;
}
/* modalidade derivada do valor sobre a dívida da parcela (mesma leitura
   do CapitalFlow): integral = total; só juros em ciclo recorrente
   renova (RENEW_KEEP_PENDING do motor); juros+atraso; outro = parcial */
function bankNotifReceiptModality(amount, debt, billingCycle, agreement) {
  const near = (a, b) => Math.abs(a - b) <= 0.05;
  const total = Number(debt && debt.total) || 0;
  const interest = Number(debt && debt.interest) || 0;
  const late = Number(debt && debt.lateFee) || 0;
  if (!(amount > 0)) return "PARTIAL";
  if (near(amount, total)) return "FULL";
  if (agreement) return "PARTIAL";
  if (interest > 0 && near(amount, interest)) return "INTEREST";
  if (late > 0.05 && near(amount, interest + late)) return "INTEREST_LATE";
  return "PARTIAL";
}
const bankNotifRecurring = billingCycle =>
  ["MONTHLY", "BIWEEKLY", "WEEKLY", "GIRO", "REVOLVING"].includes(String(billingCycle || "").toUpperCase());
/* descrição sugerida editável (complemento 18:53): quem mandou +
   modalidade, ex. "Pix recebido de Cliente Exemplo — juros, renovação
   do contrato (parcela 3)"; segue modalidade/cliente até edição manual */
function bankNotifSuggestedDescription(input) {
  const who = String(input.payer || input.clientName || "").trim();
  const head = input.isPix ? "Pix recebido" : "Recebimento";
  const from = who ? head + " de " + who : head;
  const parcela = input.installmentNumber
    ? " (parcela " + input.installmentNumber + (input.agreement ? " do acordo" : "") + ")"
    : "";
  switch (input.modality) {
    case "FULL":
      return from + " — quitação" + (parcela || " do contrato");
    case "INTEREST":
      return input.recurring ? from + " — juros, renovação do contrato" + parcela : from + " — juros" + parcela;
    case "INTEREST_LATE":
      return input.recurring
        ? from + " — juros e atraso, renovação do contrato" + parcela
        : from + " — juros e atraso" + parcela;
    case "PARTIAL":
      return from + " — pagamento parcial" + parcela;
    default:
      return from;
  }
}
function bankNotifLaunch(index) {
  const item = BANK_NOTIF_ITEMS[index];
  if (!item) return;
  const brand = bankNotifBrand(item);
  const amount = Number(item.cents) / 100;
  if (!brand || !(amount > 0)) return;
  const income = bankNotifIncome(item);
  let date = bankNotifDay(item);
  if (date > today()) date = today();
  const account = bankNotifAccount(item);
  CHECK_SHEET = false; // a folha vira o lançamento; voltar reabre de onde veio
  BANK_NOTIF_AUTO = false; // lançar não é dispensar: os restantes voltam ao fechar
  BANK_NOTIF_AUTO_KEYS = [];
  const back = BANK_NOTIF_RETURN;
  BACKTO = {
    screen: V.screen,
    open: () => {
      if (back === "inbox") openBankNotifInbox();
      else if (back === "auto")
        maybeOpenBankNotifAuto(true); // mesma interrupção: o resto fica no sino
      else if (openBalanceCheck()) reviewBankNotifications();
    },
  };
  txSheet(null, income ? "income" : "expense", null, {
    amt: amtPre(amount, "BRL"),
    /* descrição sugerida editável no topo (item 39): recebimento abre
       com quem mandou; saída mantém a marca de origem na nota
       (visível/editável), que deixa o outro app reconhecer o aviso */
    note: income
      ? bankNotifSuggestedDescription({
          isPix: /pix/i.test(String(item.kind || "")),
          payer: bankNotifMerchant(item),
        })
      : brand.name + " · " + String(item.kind || "") + " (notificação bancária)",
    payee: bankNotifMerchant(item).slice(0, 40),
    account: account || undefined,
    /* categoria provável pré-selecionada com motivo na folha (item 37);
       trocável abaixo, sem pista abre sem categoria */
    cat: bankNotifCatOrNeutral(item),
    date,
    now: date === today(),
    notifKey: bankNotifKey(item),
    notifItem: item,
    /* mesmo tocando "Lançar mesmo assim", salvar avisa de novo diante do
       lançamento casado: só o diálogo de salvar libera a duplicidade */
    notifAckTxId: "",
  });
}
function bankNotifIgnore(index) {
  const item = BANK_NOTIF_ITEMS[index];
  if (!item) return;
  /* ignorar/descartar só vale p/ pendente: confirmada/vinculada/ignorada
     preservam o estado real (how/txId), nunca viram "ignored" por cima */
  if (bankNotifHandledInfo(bankNotifKey(item))) return;
  markBankNotifHandled(bankNotifKey(item), { how: "ignored" });
  reviewBankNotifications();
}
/* vincular: associa a sugestão ao lançamento que já existe e marca tratado,
   sem criar lançamento novo */
function bankNotifLink(index) {
  const item = BANK_NOTIF_ITEMS[index];
  if (!item) return;
  const verdict = bankNotifVerdict(item);
  if (!verdict.entry) return;
  markBankNotifHandled(bankNotifKey(item), { how: "linked", txId: verdict.entry.id });
  snack(T("bankNotif.linked"));
  reviewBankNotifications();
}
/* baixar fatura a partir da sugestão: abre a folha oficial de pagar fatura
   (RPC personal_wallet_pay_invoice_partial) com cartão/fatura/valor/conta
   pré-selecionados e trocáveis; confirmar lá marca a sugestão tratada */
function bankNotifPayInvoiceItem(item, pick) {
  if (!item || typeof sbOpenPayInvoiceSheet !== "function") return;
  const doneInv = bankNotifHandledInfo(bankNotifKey(item));
  if (doneInv && doneInv.how === "invoice") return; // já baixada: confirmar de novo baixaria outra vez
  const candidates = bankNotifInvoiceCandidates(item);
  if (!candidates.length) return;
  const hist = bankNotifHistory()[bankNotifKey(item)];
  const chosen =
    candidates.find(c => pick && pick === c.accId + "|" + c.dueMonth) ||
    candidates.find(c => hist && hist.card === c.accId + "|" + c.dueMonth) ||
    candidates[0];
  if (pick) {
    bankNotifRecord([item]);
    bankNotifHistoryPatch(bankNotifKey(item), { card: chosen.accId + "|" + chosen.dueMonth });
  }
  BANK_NOTIF_AUTO = false;
  BANK_NOTIF_AUTO_KEYS = [];
  sbOpenPayInvoiceSheet(chosen.accId, {
    amount: Number(item.cents) / 100,
    dueMonth: chosen.dueMonth,
    account: bankNotifAccount({ ...item, _dir: "out", kind: "Pagamento" }),
    /* data do pagamento pré-preenchida com o dia do aviso (editável na folha) */
    date: bankNotifDay(item) > today() ? today() : bankNotifDay(item),
    notifKey: bankNotifKey(item),
  });
}
/* ferramentas de recebimento NA MESMA folha de conferir (item 39):
   trocar p/ cliente/entrada comum ou escolher o cliente só redesenha a
   folha preservando o rascunho — nenhuma outra janela, nenhum segundo
   confirmar. O motor continua o oficial (sbOpenReceiveSheet embutido
   via sbSetupReceive/sbReceiveBodyHtml em supabase.js). */
function bankNotifSwitchMode(mode, loanId) {
  if (!F || F.kind !== "tx" || !F.notifItem) return;
  const dr = txDraft();
  sheetSwap = true;
  txSheet(null, "income", null, {
    ...dr,
    notifMode: mode,
    notifLoanId: loanId !== undefined ? loanId : dr.notifLoanId || "",
    notifDescDirty: dr.notifDescDirty,
  });
  BACKTO = dr.back;
}
function bankNotifReceiveClientItem(item, loanId) {
  if (!item) return;
  const doneCli = bankNotifHandledInfo(bankNotifKey(item));
  if (doneCli && doneCli.how === "client") return; // já recebido: confirmar de novo receberia outra vez
  if (F && F.kind === "tx" && F.notifItem === item) {
    bankNotifSwitchMode("client", loanId || (bankNotifClientMatch(item) || {}).id || "");
    return;
  }
  /* fora da folha (lista): abre a conferência já no modo cliente */
  const date = bankNotifDay(item) > today() ? today() : bankNotifDay(item);
  BANK_NOTIF_AUTO = false;
  BANK_NOTIF_AUTO_KEYS = [];
  txSheet(null, "income", null, {
    amt: amtPre(Number(item.cents) / 100, "BRL"),
    note: bankNotifSuggestedDescription({
      isPix: /pix/i.test(String(item.kind || "")),
      payer: bankNotifMerchant(item),
    }),
    payee: bankNotifMerchant(item).slice(0, 40),
    account: bankNotifAccount(item) || undefined,
    cat: bankNotifCatOrNeutral(item),
    date,
    now: date === today(),
    notifKey: bankNotifKey(item),
    notifItem: item,
    notifAckTxId: "",
    notifMode: "client",
    notifLoanId: loanId || (bankNotifClientMatch(item) || {}).id || "",
  });
}
/* empréstimo concedido a partir da sugestão (classificação de saída na janela
   única): abre a folha de empréstimo já com valor/pessoa/conta/data do aviso;
   salvar marca a sugestão tratada, sem criar despesa */
function bankNotifLoanItem(item) {
  if (!item || typeof loanForm !== "function") return;
  /* ambíguo não vira empréstimo pelo valor da parcela: resolve antes na
     janela (sentido + parcela atual), nunca chute — resolvido, o
     empréstimo usa as escolhas da folha (F.parc), não o aviso cru */
  const instAmb = bankNotifInst(item);
  const resolved =
    F &&
    F.kind === "tx" &&
    F.notifItem === item &&
    F.parc &&
    F.parc.on &&
    F.parc.kindChosen &&
    F.parc.startConfirmed &&
    parcValidPair(F.parc.n, F.parc.total)
      ? F.parc
      : null;
  /* À vista tocado também é decisão: empréstimo pelo valor da folha */
  const resolvedCash =
    !resolved && F && F.kind === "tx" && F.notifItem === item && F.parc && !F.parc.on && F.parc.touched;
  if (instAmb && instAmb.ambiguous && !resolved && !resolvedCash) {
    fieldError($("#f-parc"), T("parc.errKind"));
    return;
  }
  const done = bankNotifHandledInfo(bankNotifKey(item));
  if (done && done.how === "loan") return; // já concedido: confirmar de novo emprestaria outra vez
  BANK_NOTIF_AUTO = false;
  BANK_NOTIF_AUTO_KEYS = [];
  /* compra parcelada financiada p/ cliente: o principal é o total
     restante da compra, não o valor de uma parcela (item 32) */
  const inst = resolved || bankNotifInst(item);
  const loanBaseCents =
    resolved || resolvedCash
      ? Math.round((evalAmt(($("#f-amt") || {}).value) || Number(item.cents) / 100) * 100)
      : Number(item.cents);
  const loanCents = resolvedCash
    ? loanBaseCents
    : inst && (resolved || !inst.ambiguous)
      ? parcAmounts(loanBaseCents, inst.n, inst.total, inst.kind).remainingCents
      : item.cents;
  loanForm("lend", {
    amt: amtPre(Number(loanCents) / 100, "BRL"),
    person: bankNotifMerchant(item).slice(0, 40),
    account: bankNotifAccount({ ...item, _dir: "out" }),
    date: bankNotifDay(item) > today() ? today() : bankNotifDay(item),
    note: bankNotifBrand(item).name + " · " + String(item.kind || "") + " (notificação bancária)",
    notifKey: bankNotifKey(item),
  });
}
/* transferência entre contas próprias a partir da sugestão (classificação
   corrigível, item 31): abre a folha de transferência com valor/conta/
   data do aviso; salvar marca a sugestão tratada, sem virar consumo */
function bankNotifTransferItem(item) {
  if (!item || typeof trSheet !== "function") return;
  const done = bankNotifHandledInfo(bankNotifKey(item));
  if (done && done.how === "transfer") return; // já transferido: de novo duplicaria
  BANK_NOTIF_AUTO = false;
  BANK_NOTIF_AUTO_KEYS = [];
  trSheet(null, {
    amt: amtPre(Number(item.cents) / 100, "BRL"),
    from: bankNotifAccount({ ...item, _dir: "out" }),
    date: bankNotifDay(item) > today() ? today() : bankNotifDay(item),
    note: bankNotifBrand(item).name + " · " + String(item.kind || "") + " (notificação bancária)",
    notifKey: bankNotifKey(item),
  });
}
/* trocar a direção DENTRO da janela única de conferência: preserva valor,
   descrição, beneficiário e data digitados; categoria volta p/ a lista da
   nova direção (receita só categoria de receita, despesa só de despesa) e a
   conta é recalculada p/ a direção nova */
function bankNotifFlipDraft() {
  if (!F || F.kind !== "tx" || !F.notifItem) return;
  const item = F.notifItem;
  const dr = txDraft();
  const income = !bankNotifIncome(item);
  bankNotifRecord([item]);
  bankNotifHistoryPatch(bankNotifKey(item), { dir: income ? "in" : "out" });
  const flipped = { ...item, _dir: income ? "in" : "out" };
  sheetSwap = true;
  txSheet(null, income ? "income" : "expense", null, {
    amt: dr.amt,
    note: dr.note,
    payee: dr.payee,
    account: bankNotifAccount(flipped) || dr.account,
    cat: bankNotifCatOrNeutral(flipped),
    date: dr.date || bankNotifDay(item),
    now: dr.now,
    notifKey: bankNotifKey(item),
    notifItem: flipped,
    notifAckTxId: "",
    base: dr.base,
  });
  BACKTO = dr.back;
}
function bankNotifToggleAuto() {
  S.settings.bankNotifAuto = !bankNotifAutoOn();
  save();
  if ($("#sheet .bank-review")) reviewBankNotifications();
  else render();
}
function bankNotifToggleSource(src, on) {
  const selected = new Set(bankNotifSourcesSelected());
  if (on) selected.add(src);
  else selected.delete(src);
  S.settings.bankNotifSources = BANK_NOTIF_SOURCES.filter(x => selected.has(x));
  bankNotifMarkSeen([src]); // apresentada na configuração: não é fonte nova
  save();
  reviewBankNotifications();
}
/* ligar a leitura de todos os instalados de uma vez (item 37): marca
   os instalados detectados; sem permissão do Android, abre a tela de
   autorização — orientar, nunca contornar */
function bankNotifEnableInstalled(onlyNew) {
  const targets = onlyNew ? bankNotifNewSources() : bankNotifInstalled();
  if (!targets.length) return;
  const selected = new Set(bankNotifSourcesSelected());
  for (const src of targets) selected.add(src);
  S.settings.bankNotifSources = BANK_NOTIF_SOURCES.filter(x => selected.has(x));
  bankNotifMarkSeen(targets);
  save();
  reviewBankNotifications();
  const host = $("#sheet .bank-review");
  if (
    onlyNew &&
    host &&
    host.querySelector('[data-act="bank-notif-permission"]') &&
    window.Android &&
    Android.openSetting
  )
    Android.openSetting("bank-notif");
}
/* "Agora não" no aviso de fonte nova: ele viu, não repetir */
function bankNotifDismissNew() {
  bankNotifMarkSeen(bankNotifNewSources());
  save();
  reviewBankNotifications();
}
/* consulta única ao radar (fontes monitoradas): devolve {allowed, connected,
   items} já filtrados, ou null sem a ponte Android */
function bankNotifFetch() {
  if (!window.Android || !Android.bankNotificationPreview) return null;
  const result = JSON.parse(Android.bankNotificationPreview(JSON.stringify(bankNotifSourcesSelected())));
  BANK_NOTIF_INSTALLED = Array.isArray(result.installed) ? result.installed : [];
  result.items = (Array.isArray(result.items) ? result.items : []).filter(item => {
    const amount = Number(item.cents) / 100;
    return bankNotifBrand(item) && Number.isFinite(amount) && amount > 0;
  });
  bankNotifRecord(result.items); // persiste: sair do app não some com o aviso
  return result;
}
/* ignorar tudo o que a folha automática mostra: marca tratado (não reaparece),
   fecha e segue p/ a conferência de saldos se ela estiver devida */
function bankNotifIgnoreAll() {
  const keys = BANK_NOTIF_ITEMS.filter(item => !bankNotifHandledInfo(bankNotifKey(item))).map(bankNotifKey);
  if (!keys.length) return;
  keys.forEach(k => markBankNotifHandled(k, { how: "ignored" }));
  BANK_NOTIF_AUTO = false;
  BANK_NOTIF_AUTO_KEYS = [];
  closeSheet();
  snack(T("bankNotif.ignoredAll"));
  setTimeout(() => maybeOpenBalanceCheck(true), 0);
}
/* ao abrir/voltar ao app, na inicial e sem folha/pop aberta: havendo sugestão
   nova (não tratada, não dispensada hoje), a folha automática sobe primeiro;
   sem sugestão nova, quem decide é a conferência de saldos (maybeOpenHomeSheets).
   Sem ponte Android (navegador/web) ou sem autorização do Android, não abre —
   autorização se pede na caixa única, não com folha automática. */
function maybeOpenBankNotifAuto(continuation) {
  if (!bankNotifAutoOn()) {
    /* opção desligada: só a caixa única — mas o histórico (e o sino) ainda recebem os avisos novos */
    try {
      bankNotifFetch();
    } catch (e) {
      /* sem ponte ou sem autorização: nada novo */
    }
    return false;
  }
  if (OPENING_INTERRUPTION && !continuation) {
    try {
      bankNotifFetch();
    } catch (e) {
      /* fica na caixa/sino */
    }
    return false;
  }
  if (V.screen !== "home" || $("#sheet").innerHTML || $("#sheet2").innerHTML || $("#pop").innerHTML) return false;
  let result;
  try {
    result = bankNotifFetch();
  } catch (e) {
    return false;
  }
  if (!result || !result.allowed || !result.connected) return false;
  const day = manausDay(Date.now());
  const dismissed = bankNotifAutoDismissed();
  const selected = bankNotifSourcesSelected();
  const pending = bankNotifAllItems(result.items).filter(item => {
    const key = bankNotifKey(item);
    /* pendente antigo não sobe sozinho todo dia (histórico guarda 90 dias):
       só os últimos 7 dias insistem na folha; o resto fica na caixa */
    const recent = Date.now() - (Number(item.at) || 0) <= 7 * 24 * 60 * 60 * 1000;
    return selected.includes(item.bank) && recent && !bankNotifHandledInfo(key) && dismissed[key] !== day;
  });
  if (!pending.length) return false;
  BANK_NOTIF_RETURN = "auto";
  CHECK_SHEET = false;
  BACKTO = null;
  BANK_NOTIF_AUTO = true;
  OPENING_INTERRUPTION = "suggestions";
  BANK_NOTIF_AUTO_KEYS = pending.map(bankNotifKey);
  openSheet(
    T("bankNotif.autoTitle"),
    '<p class="bn-hint">' + TH("bankNotif.autoHint") + '</p><div class="bank-review"></div>'
  );
  reviewBankNotifications(result);
  return true;
}
/* as folhas suspensas da abertura, em ordem e sem empilhar: sugestões novas
   primeiro; a conferência de saldos depois que ela fechar (ou já, se não
   houver sugestão nova) */
function maybeOpenHomeSheets() {
  return maybeOpenBankNotifAuto() || maybeOpenBalanceCheck(true);
}
/* caixa única: todas as fontes numa folha própria, sem passar pela
   conferência de saldos (a entrada de lá continua funcionando) */
function openBankNotifInbox() {
  BANK_NOTIF_RETURN = "inbox";
  BANK_NOTIF_AUTO = false;
  BANK_NOTIF_AUTO_KEYS = [];
  CHECK_SHEET = false;
  BACKTO = null;
  openSheet(
    T("bankNotif.inboxTitle"),
    '<p class="bn-hint">' + TH("bankNotif.inboxHint") + '</p><div class="bank-review"></div>'
  );
  if (!window.Android || !Android.bankNotificationPreview) {
    const host = $("#sheet .bank-review");
    if (host) host.innerHTML = '<p class="muted small">A consulta de notificações só existe no aplicativo Android.</p>';
    return;
  }
  reviewBankNotifications();
}
/* configuração da seção (checkboxes de bancos/apps + folha automática),
   sempre DEPOIS das notificações na caixa única */
function bankNotifConfigHtml() {
  const selected = bankNotifSourcesSelected();
  const installed = bankNotifInstalled();
  /* instalados neste aparelho primeiro, com selo (item 37); o resto do
     catálogo continua marcável p/ quando instalar */
  const ordered = [
    ...BANK_NOTIF_SOURCES.filter(x => installed.includes(x)),
    ...BANK_NOTIF_SOURCES.filter(x => !installed.includes(x)),
  ];
  const unmarkedInstalled = installed.filter(x => !selected.includes(x));
  return (
    '<details class="bn-config"><summary>' +
    TH("bankNotif.configTitle") +
    '</summary><div class="list"><div class="setrow"><span class="mid"><div>' +
    TH("bankNotif.autoToggle") +
    '</div><div class="s">' +
    TH("bankNotif.autoToggleHint") +
    '</div></span><button class="sw" role="switch" data-act="bank-notif-auto-toggle" aria-checked="' +
    bankNotifAutoOn() +
    '" aria-label="' +
    TH("bankNotif.autoToggle") +
    '"></button></div></div><div class="lbl" style="margin-top:10px">' +
    TH("bankNotif.sourcesTitle") +
    '</div><p class="muted small" style="margin:0 4px 8px">' +
    TH("bankNotif.sourcesHint") +
    "</p>" +
    (unmarkedInstalled.length
      ? '<button class="btn tonal bn-enable-all" data-act="bank-notif-enable-all">' +
        TH("bankNotif.enableAllInstalled", { count: installed.length }) +
        "</button>"
      : "") +
    '<div class="list">' +
    ordered
      .map(src => {
        const isInstalled = installed.includes(src);
        return (
          '<label class="setrow bank-notif-src' +
          (isInstalled ? "" : " not-installed") +
          '">' +
          bankNotifEmblem({ bank: src }) +
          '<span class="mid"><div>' +
          esc(bankNotifSourceName(src)) +
          '</div></span><span class="bn-installed' +
          (isInstalled ? " on" : "") +
          '">' +
          TH(isInstalled ? "bankNotif.installed" : "bankNotif.notInstalled") +
          '</span><input type="checkbox" data-act-change="bank-notif-source" data-v="' +
          src +
          '"' +
          (selected.includes(src) ? " checked" : "") +
          ' aria-label="' +
          esc(bankNotifSourceName(src)) +
          '"></label>'
        );
      })
      .join("") +
    "</div></details>"
  );
}
/* fonte nova detectada (item 37): instalada, não marcada e nunca
   apresentada — sinalizada no topo da caixa, nunca lida em silêncio;
   ligar marca e (sem permissão) abre a autorização do Android */
function bankNotifNewSourceHtml(allowed) {
  const fresh = bankNotifNewSources();
  if (!fresh.length) return "";
  return (
    '<div class="bn-newsrc" role="alert"><div class="bn-newsrc-title">' +
    TH("bankNotif.newSourceTitle") +
    '</div><p class="bn-newsrc-body">' +
    esc(
      T("bankNotif.newSourceBody", {
        apps: fresh.map(bankNotifSourceName).join(", "),
      })
    ) +
    "</p>" +
    (allowed ? "" : '<p class="bn-newsrc-body">' + TH("bankNotif.newSourcePerm") + "</p>") +
    '<div class="row bn-newsrc-acts"><button class="btn" data-act="bank-notif-new-enable">' +
    TH("bankNotif.newSourceEnable") +
    '</button><button class="btn text" data-act="bank-notif-new-dismiss">' +
    TH("common.notNow") +
    "</button></div></div>"
  );
}
/* linha densa da sugestão (redesenho 25/12/2026, paridade CF 1.0.1125,
   print do Sócrates com 7 itens: "ainda estou achando bem fraca essa
   tela"): uma linha de 56px por item — ícone temático da fonte,
   descrição/fonte UMA vez só, valor com sinal em destaque e hora curta
   de Manaus. Tocar na linha abre a janela única de conferência (direção
   trocável e classificação despesa/receita, baixar fatura, receber de
   cliente e empréstimo concedido moram lá dentro — sem botão gigante
   repetido por item); vincular/ignorar são ações secundárias compactas
   de 48px com ícone e rótulo, sem esconder função. Veredito e dica de
   fatura/cliente só aparecem quando há o que dizer. Estado só no
   histórico tratado. A mesma linha serve caixa, histórico e folha
   automática — nenhuma regra duplicada. */
const bankNotifTime = ts =>
  new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Manaus", hour: "2-digit", minute: "2-digit" }).format(
    new Date(Number(ts) || Date.now())
  );
const bankNotifDateTime = ts =>
  new Intl.DateTimeFormat("pt-BR", {
    timeZone: "America/Manaus",
    day: "2-digit",
    month: "2-digit",
  }).format(new Date(Number(ts) || Date.now())) +
  " " +
  bankNotifTime(ts);
function bankNotifRowHtml(item, index, grouped) {
  const brand = bankNotifBrand(item);
  const amount = Number(item.cents) / 100;
  const merchant = bankNotifMerchant(item);
  const income = bankNotifIncome(item);
  const card = /^\d{4}$/.test(String(item.cardLast4 || ""))
    ? T("bankNotif.cardFinal", { last4: item.cardLast4 }).replace(/ /g, "\u00a0")
    : "";
  const key = bankNotifKey(item);
  const done = bankNotifHandledInfo(key);
  const state = bankNotifState(key);
  const verdict = bankNotifVerdict(item);
  const invoices = bankNotifInvoiceCandidates(item);
  const client = bankNotifClientMatch(item);
  const title = merchant && merchant !== brand.name ? merchant : brand.name;
  /* compra parcelada (item 32): parcela N/M e total da compra na linha;
     ambíguo sinalizado "? confira", total só quando o sentido é sabido */
  const inst = bankNotifInst(item);
  const instTotalCents = inst
    ? inst.kind === "per"
      ? Number(item.cents) * inst.total
      : inst.kind === "total"
        ? Number(item.cents)
        : 0
    : 0;
  /* fonte uma vez só: se o título já é a fonte, a meta não repete;
     reconhecimento (item 37): tipo, de/para quem, conta×cartão a
     conferir e categoria provável — com parcela, o rótulo dela manda */
  const detail = [
    brand.name !== title ? brand.name : "",
    inst ? parcLabel(inst.n, inst.total, inst.ambiguous) : "",
    ...(inst ? [] : bankNotifRecognitionParts(item, title)),
    instTotalCents ? T("parc.totalOf", { amount: hideFig(money(instTotalCents / 100, "BRL")) }) : "",
    card,
  ]
    .filter(Boolean)
    .join(" · ");
  const alert =
    verdict.level === "exact"
      ? T("bankNotif.verdictExact")
      : verdict.level === "probable"
        ? T("bankNotif.verdictProbable")
        : "";
  const matched = verdict.entry ? bankNotifEntryLabel(verdict.entry) : "";
  const hist = bankNotifHistory()[key];
  const chosenInvoice = invoices.find(c => hist && hist.card === c.accId + "|" + c.dueMonth) || invoices[0] || null;
  const hint =
    chosenInvoice && !(done && done.how === "invoice")
      ? T("bankNotif.invoiceHint", {
          card: chosenInvoice.name,
          month: typeof sbMonthLabel === "function" ? sbMonthLabel(chosenInvoice.dueMonth) : chosenInvoice.dueMonth,
          amount: money(chosenInvoice.amount, "BRL"),
        })
      : client && !(done && done.how === "client")
        ? T("bankNotif.clientTag", { name: client.person || loanWho(client) })
        : "";
  const stateTag =
    state === "pending"
      ? ""
      : '<span class="bn-state">' +
        esc(
          T(
            state === "confirmed"
              ? "bankNotif.stateConfirmed"
              : state === "ignored"
                ? "bankNotif.stateIgnored"
                : "bankNotif.stateLinked"
          )
        ) +
        "</span>";
  const launchLabel = verdict.level === "new" && !done ? "bankNotif.launch" : "bankNotif.launchAnyway";
  const secondary =
    (verdict.entry && !(done && done.how === "linked")
      ? '<button class="bn-sec-act link" data-act="bank-notif-link" data-v="' +
        index +
        '" aria-label="' +
        TH("bankNotif.link") +
        '">' +
        ic("link") +
        "<span>" +
        TH("bankNotif.linkShort") +
        "</span></button>"
      : "") +
    (done
      ? "" // já tratada: sem descartar por cima do estado real
      : '<button class="bn-sec-act" data-act="bank-notif-ignore" data-v="' +
        index +
        '" aria-label="' +
        TH("bankNotif.ignore") +
        ": " +
        esc(title) +
        '">' +
        ic("close") +
        "<span>" +
        TH("bankNotif.ignore") +
        "</span></button>");
  return (
    '<div class="bn-row' +
    (done ? " done" : "") +
    '"><button class="bn-main" data-act="bank-notif-launch" data-v="' +
    index +
    '" aria-label="' +
    TH(launchLabel) +
    ": " +
    esc(title) +
    " " +
    esc(money(amount, "BRL")) +
    '">' +
    bankNotifEmblem(item) +
    '<span class="bn-mid"><span class="bn-title"><span class="bn-name">' +
    esc(title) +
    "</span>" +
    stateTag +
    '</span><span class="bn-detail' +
    (inst ? " wrap" : "") +
    '">' +
    esc(detail) +
    "</span>" +
    (alert ? '<span class="bn-alert">' + esc(alert + (matched ? " · " + matched : "")) + "</span>" : "") +
    (hint ? '<span class="bn-class">' + esc(hint) + "</span>" : "") +
    '</span><span class="bn-right"><span class="bn-amt ' +
    (income ? "in" : "out") +
    '">' +
    esc(hideFig((income ? "+" : "−") + money(amount, "BRL"))) +
    '</span><span class="bn-when">' +
    esc(grouped ? bankNotifTime(item.at) : bankNotifDateTime(item.at)) +
    '</span></span><span class="bn-chev" aria-hidden="true">' +
    ic("right") +
    "</span></button>" +
    secondary +
    "</div>"
  );
}
/* lista densa agrupada por dia civil de Manaus (Hoje/Ontem/data) com
   contagem e total líquido do grupo no cabeçalho enxuto; sem agrupar
   (folha automática), uma lista só com data + hora em cada linha.
   Só apresentação: ordem dos índices/ações não muda. */
function bankNotifListHtml(list, grouped) {
  if (!grouped)
    return '<div class="bn-list">' + list.map(x => bankNotifRowHtml(x.item, x.index, false)).join("") + "</div>";
  const todayKey = manausDay(Date.now());
  const yesterdayKey = manausDay(Date.now() - 86400000);
  const groups = new Map();
  for (const x of [...list].sort((a, b) => (b.item.at || 0) - (a.item.at || 0))) {
    const day = manausDay(x.item.at);
    if (!groups.has(day)) groups.set(day, []);
    groups.get(day).push(x);
  }
  return [...groups.entries()]
    .sort((a, b) => b[0].localeCompare(a[0]))
    .map(([day, items]) => {
      const [yy, mm, dd] = day.split("-");
      const label =
        day === todayKey
          ? T("day.today")
          : day === yesterdayKey
            ? T("day.yesterday")
            : capFirst(
                new Intl.DateTimeFormat(DATE_LOC, { timeZone: "America/Manaus", weekday: "short" })
                  .format(new Date(items[0].item.at))
                  .replace(".", "")
              ) +
              " " +
              dd +
              "/" +
              mm +
              (yy === todayKey.slice(0, 4) ? "" : "/" + yy);
      const net = items.reduce(
        (sum, x) => sum + (bankNotifIncome(x.item) ? Number(x.item.cents) : -Number(x.item.cents)),
        0
      );
      return (
        '<div class="bn-day"><span class="bn-day-label">' +
        esc(label) +
        '</span><span class="bn-day-total">' +
        items.length +
        " · " +
        '<span class="' +
        (net > 0 ? "bn-net-in" : "bn-net") +
        '">' +
        esc(hideFig((net > 0 ? "+" : net < 0 ? "−" : "") + money(Math.abs(net) / 100, "BRL"))) +
        "</span></span></div>" +
        '<div class="bn-list">' +
        items.map(x => bankNotifRowHtml(x.item, x.index, true)).join("") +
        "</div>"
      );
    })
    .join("");
}
function reviewBankNotifications(prefetched) {
  const host = $("#sheet .bank-review");
  if (!host || !window.Android || !Android.bankNotificationPreview) return;
  try {
    /* todas as fontes monitoradas do radar, não só as dos bancos com conta
       cadastrada: corrida do Uber/99 e pagamento do Samsung Pay não têm
       conta própria. Notificações primeiro (pendentes + histórico com
       estado); a configuração da seção vem depois. */
    const result = prefetched || bankNotifFetch();
    const auto = BANK_NOTIF_RETURN === "auto" && BANK_NOTIF_AUTO;
    const all = bankNotifAllItems(result.allowed && result.connected ? result.items : []);
    const rows = auto
      ? all.filter(
          item => BANK_NOTIF_AUTO_KEYS.includes(bankNotifKey(item)) && !bankNotifHandledInfo(bankNotifKey(item))
        )
      : all;
    BANK_NOTIF_ITEMS = rows;
    if (auto && !rows.length) {
      BANK_NOTIF_AUTO = false;
      BANK_NOTIF_AUTO_KEYS = [];
      closeSheet();
      setTimeout(() => maybeOpenBalanceCheck(true), 0);
      return;
    }
    let banner = "";
    if (!result.allowed) {
      banner =
        '<p class="muted small">O Android exige autorização específica para consultar notificações. Nada será lançado automaticamente.</p>' +
        '<button class="btn tonal" data-act="bank-notif-permission">Autorizar no Android</button>';
    } else if (!result.connected) {
      banner =
        '<p class="muted small">Serviço indisponível. Confira a autorização no Android e consulte novamente.</p>';
    }
    /* pendentes na lista principal; histórico recolhido só com tratados
       (confirmada/ignorada/vinculada) — pendente não repete embaixo */
    const pending = rows
      .map((item, index) => ({ item, index }))
      .filter(x => !bankNotifHandledInfo(bankNotifKey(x.item)));
    const handled = auto
      ? []
      : rows.map((item, index) => ({ item, index })).filter(x => bankNotifHandledInfo(bankNotifKey(x.item)));
    const cards = list => bankNotifListHtml(list, !auto);
    const list = rows.length
      ? (pending.length
          ? (auto
              ? ""
              : '<div class="sec bn-sec">' + TH("bankNotif.pendingTitle") + " (" + pending.length + ")</div>") +
            cards(pending)
          : auto
            ? ""
            : '<p class="muted small">' + TH("bankNotif.nonePending") + "</p>") +
        (handled.length
          ? '<details class="bn-history"><summary>' +
            TH("bankNotif.historyTitle") +
            " (" +
            handled.length +
            ")</summary>" +
            cards(handled) +
            "</details>"
          : "") +
        (auto
          ? '<div class="row bank-notif-auto-acts"><button class="btn tonal" data-act="bank-notif-ignore-all">' +
            TH("bankNotif.ignoreAll") +
            '</button><button class="btn text" data-act="bank-notif-auto-later">' +
            TH("common.notNow") +
            "</button></div>"
          : "")
      : '<p class="muted small">Nenhum aviso compatível entre as notificações ativas.</p>';
    host.innerHTML =
      (auto ? "" : bankNotifNewSourceHtml(result.allowed)) + banner + list + (auto ? "" : bankNotifConfigHtml());
    fitFigures(host);
  } catch (e) {
    host.textContent = "Não foi possível consultar as notificações.";
  }
}
function checkCard(b, cur) {
  const hr = new Date().getHours();
  const hello = T(hr < 12 ? "home.morning" : hr < 18 ? "home.afternoon" : "home.evening");
  const y = addDays(today(), -1);
  const ySpent = spentOn(y, cur);
  return (
    '<section class="check"><p class="ck-q"><b>' +
    esc(hello) +
    ".</b> " +
    TH("home.checkQ") +
    (ySpent ? " " + TH("home.checkYesterday", { amount: money(ySpent, cur) }) : "") +
    '</p><div class="ckrows">' +
    checkRows(b)
      .map(
        a =>
          '<button class="ckrow" data-act="acc-open" data-v="' +
          a.id +
          '"><span class="ckn">' +
          emblem(accEmb(a), "sm") +
          '<span class="nm" dir="auto">' +
          esc(accInstLabel(a)) +
          "</span>" +
          /* every row of a mixed list is tagged Conta/Cartão (Sócrates, 14/12): the name
             truncates first, the tag and the figure never do */
          kindTag(a) +
          '</span><span class="ckv"><b>' +
          figHTML(mixedFigureOf(a, b)) +
          '</b><span class="fx">' +
          TH(mixedValueOf(a, b) === null ? "home.syncing" : "home.fix") +
          "</span></span></button>"
      )
      .join("") +
    '</div><button class="btn" data-act="check-ok">' +
    ic("check") +
    TH("home.allMatch") +
    '</button><button class="btn text" data-act="check-close">' +
    TH("common.cancel") +
    "</button>" +
    (window.Android && Android.bankNotificationPreview
      ? '<button class="btn tonal" data-act="bank-notif-review">Consultar notificações bancárias</button><div class="bank-review"></div>'
      : "") +
    "</section>"
  );
}
/* Search (on every tab: Home, Assets, Liabilities), History + Settings, always one tap away in the top bar. While
   Hide balances is on, the eye takes their room and History and Settings move into the ⋮ menu (moreMenu): the bar
   needs no more room than without it (docs/specs/plan-limits-cards.md §6.1; 22-layout.js checks the period's ‹ ›) */
const searchBtn = () =>
  '<button class="icon" data-act="search-open" aria-label="' + TH("search.title") + '">' + ic("search") + "</button>";
const settingsBtn = () =>
  '<button class="icon" data-act="go" data-v="settings" aria-label="' +
  TH("settings.title") +
  '">' +
  ic("settings") +
  "</button>";
/* the eye shows what it does: an eye to show the balances, a crossed eye to hide them again */
const eyeBtn = () =>
  S.settings.hide
    ? '<button class="icon" data-act="eye" aria-label="' +
      TH(SHOW_HIDDEN ? "privacy.hideAgain" : "privacy.show") +
      '">' +
      ic(SHOW_HIDDEN ? "eyeOff" : "eye") +
      "</button>"
    : "";
const topIcons = search =>
  S.settings.hide
    ? eyeBtn() +
      (search ? searchBtn() : "") +
      '<button class="icon" data-act="more" aria-haspopup="dialog" aria-label="' +
      TH("privacy.more") +
      '">' +
      ic("more") +
      "</button>"
    : (search ? searchBtn() : "") +
      '<button class="icon" data-act="go" data-v="history" aria-label="' +
      TH("common.history") +
      '">' +
      ic("history") +
      "</button>" +
      settingsBtn();
/* the ⋮ menu: History and Settings, under the button (or above it, without room below) */
function moreMenu(btn) {
  const item = (v, icon, key) =>
    '<button class="hmi" data-act="go" data-v="' + v + '">' + ic(icon) + "<span>" + TH(key) + "</span></button>";
  $("#pop").innerHTML =
    '<div class="pop" data-act="pop-bg"><div class="hmenu" role="dialog" aria-modal="true" aria-label="' +
    TH("privacy.more") +
    '">' +
    item("history", "history", "common.history") +
    item("settings", "settings", "settings.title") +
    "</div></div>";
  placeMenu($("#pop .hmenu"), btn);
}
function tabBar(title, search) {
  return '<header class="appbar"><h1>' + esc(title) + "</h1>" + topIcons(search) + "</header>";
}
function perCur(add) {
  const m = {};
  add((c, v) => {
    m[c] = rnd((m[c] || 0) + v);
  });
  return m;
}
/* Text wraps rather than shrinks or loses letters (a label, a name, a tile, a tab); only a figure too wide for its
   place (a long balance at a large text size on a small phone) is set smaller, a tenth at a time down to 60%: the
   summary cards' totals (still too wide: they wrap), a row's amount where the row can't hold it, and an opened row's
   or the loan sheet's and the entry form's fix option's figures (they never break: FIGS, fitted again when a row
   opens or the option is drawn). Also, measured
   here (again once the font has loaded): a list narrower than 20rem is tight (its rows stack, .list.tight); Home's
   period loses its ‹ › where the date doesn't fit beside them; Lend and Borrow put their icon above the word when a
   word doesn't fit beside it; a name that wrapped gets a box as wide as its longest line (fitWrapped). */
const FIGS = ".txo .bval, .txo .lpv, .txo .lhead b, .txo .rl b, .hero .lpv, .fxo .s b";
function fitFigures(root) {
  root
    .querySelectorAll(".sumcard .big[style], .tx .a[style], .hcol[style], .balbar b[style]")
    .forEach(el => el.removeAttribute("style"));
  root.querySelectorAll(FIGS).forEach(el => (el.style.fontSize = ""));
  root.querySelectorAll(".tx.en.stacked").forEach(el => el.classList.remove("stacked")); // measured side by side again
  const rem = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
  /* a list under 20rem is tight; one already set in from the side (data-tight: Summary's opened part) at its own width */
  root
    .querySelectorAll(".list")
    .forEach(l => l.classList.toggle("tight", l.clientWidth > 0 && l.clientWidth < (+l.dataset.tight || 20) * rem));
  root.querySelectorAll(".pnav").forEach(p => {
    p.classList.remove("noarr");
    const label = p.querySelector(".plabel"),
      l = p.querySelector(".plabel > span");
    if (!label || !l) return;
    /* the date shrinks a little before the ‹ › arrows give up their place (the Today chip beside it
       leaves a narrow phone just short of room for "Yesterday" / "Mon, Jun 15") */
    label.style.fontSize = "";
    let f = parseFloat(getComputedStyle(label).fontSize);
    while (l.scrollWidth > l.clientWidth + 1 && f > 13) label.style.fontSize = --f + "px";
    if (l.scrollWidth > l.clientWidth + 1) p.classList.add("noarr");
  });
  root.querySelectorAll(".loanbtns").forEach(r => {
    r.classList.remove("stack");
    if ([...r.children].some(b => b.scrollWidth > b.clientWidth + 1)) r.classList.add("stack");
  });
  fitWrapped(root, ".acc .n > span:last-child, .chip .chn");
  /* tabs too wide for one row together (a sideways phone's narrow dialog, a large text size): two rows of two */
  root.querySelectorAll(".seg").forEach(g => {
    g.classList.remove("two");
    if (g.children.length === 4 && g.scrollWidth > g.clientWidth + 1) g.classList.add("two");
  });
  const shrink = (el, over) => {
    if (!over()) return;
    const f = parseFloat(getComputedStyle(el).fontSize);
    for (let k = 0.9; k > 0.55 && over(); k -= 0.1) el.style.fontSize = f * k + "px";
  };
  root.querySelectorAll(".sumcard .big").forEach(el => {
    const over = () => el.scrollWidth > el.clientWidth + 1;
    shrink(el, over);
    if (over()) el.style.overflowWrap = "anywhere";
  });
  /* an opened row's figures, and the chips under the loan sheet's figure: one word each, set smaller where the figure
     is wider than its box (or pushes its line past the edge), never broken or cut */
  const over = el => el.scrollWidth > el.clientWidth + 1;
  root.querySelectorAll(FIGS).forEach(el => shrink(el, () => over(el) || over(el.parentElement)));
  /* a month's or day's figures (History's heading column): the whole column is set smaller, never cut */
  root.querySelectorAll(".hcol").forEach(el => shrink(el, () => el.scrollWidth > el.clientWidth + 1));
  /* Home's account chips fade at the edge the row still scrolls toward (not at its end, nor when it all fits) */
  root.querySelectorAll(".strip").forEach(el => {
    if (!el.fadeOn) {
      el.fadeOn = true;
      el.addEventListener("scroll", () => fadeStrip(el), { passive: true });
    }
    fadeStrip(el);
  });
  /* Home's balance bar: its figures (together, to stay in their column) a tenth smaller at a time down to 60%, never cut */
  root.querySelectorAll(".balbar .bt").forEach(el => {
    const bs = el.querySelectorAll("b"),
      f = parseFloat(getComputedStyle(bs[0]).fontSize);
    for (let k = 0.9; k > 0.55 && el.scrollWidth > el.clientWidth + 1; k -= 0.1)
      bs.forEach(x => (x.style.fontSize = f * k + "px"));
  });
  /* rows, given by their amounts: an entry's row in a list that isn't tight whose title the amount beside it cuts
     (clamped, measured side by side) stacks as a tight list's rows do (.stacked: the title whole, the amount under it);
     then a figure the row can't hold is set smaller. All read before any is changed. A day's list far off screen isn't
     laid out (content-visibility, .dl): its rows are fitted as they come near */
  const fitRows = as => {
    as.filter(el => {
      const row = el.closest(".tx.en"),
        d = row && !row.closest(".tight") && row.querySelector(".d");
      return d && d.scrollHeight > d.clientHeight + 1;
    }).forEach(el => el.closest(".tx").classList.add("stacked"));
    as.forEach(el => {
      const row = el.closest(".tx");
      shrink(el, () => row.scrollWidth > row.clientWidth + 1);
    });
  };
  if (root.fitIO) root.fitIO.disconnect();
  root.querySelectorAll("[data-far]").forEach(l => delete l.dataset.far); // a second pass: near now is fitted now
  const far = [...root.querySelectorAll(".dl")].filter(l => {
    const r = l.getBoundingClientRect();
    return r.top > innerHeight + 800 || r.bottom < -800;
  });
  if (far.length) {
    const io = (root.fitIO = new IntersectionObserver(
      es =>
        es.forEach(e => {
          if (!e.isIntersecting) return;
          io.unobserve(e.target);
          fitRows([...e.target.querySelectorAll(".tx .a")]);
        }),
      { root: root.querySelector(".p"), rootMargin: "800px 0px" } // a sheet scrolls its panel, the screen the page
    ));
    far.forEach(l => {
      l.dataset.far = "1";
      io.observe(l);
    });
  }
  fitRows([...root.querySelectorAll(".tx .a")].filter(el => !el.closest("[data-far]")));
  /* ring names are whole or left out (ringHTML measures them): should one still not fit its line as laid out (the web
     font arriving after the ring was drawn), the ring shows none */
  root.querySelectorAll(".ring").forEach(ring => {
    const cn = [...ring.querySelectorAll(".rt .cn")];
    cn.forEach(el => (el.hidden = false));
    if (cn.some(el => el.scrollWidth > el.clientWidth + 1)) cn.forEach(el => (el.hidden = true));
  });
  fitChargeLabel(root); // after the names, which it must stay clear of
}
function fadeStrip(el) {
  el.classList.toggle(
    "fade",
    el.scrollWidth > el.clientWidth + 1 && Math.abs(el.scrollLeft) + el.clientWidth < el.scrollWidth - 2
  );
}
/* A box sizes a wrapped text to the room it had, not to the text: a chip whose name took two lines would keep empty
   space beside its shorter line. These get the width of their longest line instead. */
function fitWrapped(root, sel) {
  root.querySelectorAll(sel).forEach(el => {
    el.style.width = "";
    const r = document.createRange();
    r.selectNodeContents(el);
    const lines = new Map();
    for (const q of r.getClientRects()) {
      if (!q.width) continue;
      const k = Math.round(q.top / 4),
        l = lines.get(k);
      lines.set(k, l ? [Math.min(l[0], q.left), Math.max(l[1], q.right)] : [q.left, q.right]);
    }
    if (lines.size < 2) return;
    el.style.width = Math.ceil(Math.max(...[...lines.values()].map(l => l[1] - l[0]))) + 1 + "px";
  });
}
/* a summary card's figures, a line per currency; hidden, one line of dots (how many currencies is not said either) */
const curLines = m =>
  hidden()
    ? '<div class="big">' + figHTML("") + "</div>"
    : Object.keys(m).length
      ? Object.entries(m)
          .sort((a, b) => mainFirst(a[0], b[0]))
          .map(([c, v]) => '<div class="big">' + esc(money(v, c)) + "</div>")
          .join("")
      : '<div class="big">' + esc(money(0, S.settings.cur)) + "</div>";
function netWorth() {
  const b = balances();
  return perCur(add => {
    activeAccounts().forEach(a => add(a.currency, b[a.id]));
    S.assets.forEach(x => add(x.currency, x.value));
    S.loans.forEach(l => {
      const i = loanInfo(l);
      if (i.open) add(i.cur, l.kind === "lend" ? i.left : -i.left);
    });
  });
}
/* Order by the figure the screen shows (Sócrates, 14/12/2026: "primeiro as contas que têm mais dinheiro e os
   cartões que têm mais crédito"; complement the same evening, video of the Home top row: that row mixes
   accounts and cards and is ordered by the LARGEST VALUE first, mixed): an account's key is its displayed
   balance (balances()[id]), a card's key is its available credit (card meta `available`, the same number
   cardsBlock shows as Crédito disponível / Disp. — never the total limit when the two differ; a card with no
   synced meta has UNKNOWN available credit: it shows "—", never a fabricated R$ 0,00, and sorts after
   every known figure). In a mixed list (Home top strip, balance check, archived)
   the two kinds interleave in ONE comparator by that key, and the card's chip/row shows the available credit
   it sorts by — not its balance/bill — so the order matches the visible number; the Conta/Cartão tag
   (kindTag) tells them apart. Presentation only: copies are sorted, S.accounts and every value stay
   untouched. Archived is the first key globally: an archived row never leads an active one, however large
   its figure; ties break by name, then keep the previous order (stable sort). */
function byNameTie(x, y) {
  return String(x.name || "").localeCompare(String(y.name || ""));
}
function sortAccountsByBalance(list, b) {
  return list
    .slice()
    .sort((x, y) => (x.archived ? 1 : 0) - (y.archived ? 1 : 0) || (b[y.id] || 0) - (b[x.id] || 0) || byNameTie(x, y));
}
/* null = meta not synced yet (unknown), which is not zero credit */
function cardAvailableOf(a, meta) {
  const m = (meta || sbLoadCardMeta())[a.id];
  if (!m || m.available === null || m.available === undefined || m.available === "") return null;
  const v = Number(m.available);
  return Number.isFinite(v) ? v : null;
}
const knownDesc = (x, y) => (x === null ? 1 : 0) - (y === null ? 1 : 0) || (y || 0) - (x || 0);
function sortCardsByAvailable(list, meta) {
  const m = meta || sbLoadCardMeta();
  return list
    .slice()
    .sort(
      (x, y) =>
        (x.archived ? 1 : 0) - (y.archived ? 1 : 0) ||
        knownDesc(cardAvailableOf(x, m), cardAvailableOf(y, m)) ||
        byNameTie(x, y)
    );
}
/* the figure a mixed list sorts by and shows: balance for an account, available credit for a card
   (null for a card whose meta has not synced: unknown, displayed as "—", never R$ 0,00) */
function mixedValueOf(a, b, meta) {
  return a.type === "card" ? cardAvailableOf(a, meta) : b[a.id] || 0;
}
function mixedFigureOf(a, b) {
  const v = mixedValueOf(a, b);
  return v === null ? "—" : money(v, a.currency);
}
function sortMixedAccounts(list, b) {
  const meta = sbLoadCardMeta();
  return list
    .slice()
    .sort(
      (x, y) =>
        (x.archived ? 1 : 0) - (y.archived ? 1 : 0) ||
        knownDesc(mixedValueOf(x, b, meta), mixedValueOf(y, b, meta)) ||
        byNameTie(x, y)
    );
}
/* Conta/Cartão: SÓ o ícone (Sócrates, 19/12 — o texto apertava a janela).
   Desenhos próprios, traço limpo: banco (frontão + colunas) para conta,
   cartão com tarja e chip para cartão. Sem texto visível; aria-label e
   title nomeiam o tipo para leitor de tela e toque longo/hover. */
const KIND_ICONS = {
  // Etiqueta conta/cartão: silhueta cheia com recorte — legível a 16px, sem templo nem retângulo vazio.
  account:
    '<svg viewBox="0 0 24 24" class="ic" aria-hidden="true"><path fill="currentColor" fill-rule="evenodd" d="M6 3h12a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2zm6 4.2a2.8 2.8 0 1 0 0 5.6 2.8 2.8 0 0 0 0-5.6zM8 15.4h8v1.8H8z"/></svg>',
  card: '<svg viewBox="0 0 24 24" class="ic" aria-hidden="true"><path fill="currentColor" fill-rule="evenodd" d="M3 5.5h18a1.5 1.5 0 0 1 1.5 1.5v10A1.5 1.5 0 0 1 21 18.5H3A1.5 1.5 0 0 1 1.5 17V7A1.5 1.5 0 0 1 3 5.5zm-1.5 3h21v2.6h-21zM5 13.8h4.4v2.6H5z"/></svg>',
};
const kindTag = a => {
  const card = a.type === "card";
  const label = TH(card ? "account.tagCard" : "account.tagAccount");
  return (
    '<span class="st kindtag" data-kind="' +
    (card ? "card" : "account") +
    '" role="img" aria-label="' +
    label +
    '" title="' +
    label +
    '">' +
    KIND_ICONS[card ? "card" : "account"] +
    "</span>"
  );
};
function accRow(a, b, tag) {
  return (
    '<button class="tx stk' +
    (FX.row === a.id ? " flash" : "") +
    '" data-act="acc-open" data-v="' +
    a.id +
    '" data-drag="acc:' +
    a.id +
    '">' +
    emblem(accEmb(a), "em") +
    '<span class="mid"><div class="d" dir="auto">' +
    esc(accInstLabel(a)) +
    '</div><div class="s">' +
    (tag ? kindTag(a) + " " : "") +
    esc(typeName(a.type) + " · " + a.currency) +
    '</div></span><span class="a">' +
    /* tagged rows are the mixed archived list: a card there shows the available credit it sorts by */
    figHTML(tag ? mixedFigureOf(a, b) : money(b[a.id], a.currency)) +
    (a.archived ? '<small><span class="st">' + TH("account.archivedSt") + "</span></small>" : "") +
    "</span></button>"
  );
}
/* drag targets: a list with data-zone, or (when that list is empty or collapsed) a drop box that only shows while
   dragging; icon: its icon's markup */
const dropBox = (z, label, icon) =>
  '<div class="dropbox" data-zone="' + z + '">' + (icon || "") + esc(label) + "</div>";
const zoneList = (z, rows) => '<div class="list" data-src="' + z + '">' + rows + "</div>";
const dragTip = () =>
  S.settings.dragTip ? "" : '<p class="hint" style="margin:8px 4px 0">' + TH("assets.dragTip") + "</p>";
/* bucket rule lives in cf-engine.js (cfBucket/cfTotals): filters, sort and
   the Em atraso/Vence 7d cards all derive from that single source */
function loansListHtml() {
  const todayKey = cfTodayManaus(),
    weekCut = addDays(todayKey, 7),
    q = loanNameKey(V.loanQ || ""),
    flt = V.loanFlt || "all";
  const mine = S.loans.filter(l => l.kind === "lend").map(l => [l, loanInfo(l)]);
  /* one card per client (loans.js): search and filters match the card when any of its contracts matches, and the
     card always totals every open contract of the client, not only the matching ones */
  const groupBucket = g =>
    loanGroupMatches(g, "late", "", todayKey, weekCut)
      ? "late"
      : loanGroupMatches(g, "soon", "", todayKey, weekCut)
        ? "soon"
        : "ok";
  const open = groupLoansByClient(mine.filter(([, i]) => i.open))
    .filter(g => loanGroupMatches(g, flt, q, todayKey, weekCut))
    .sort((a, b) => {
      const rank = { late: 0, soon: 1, ok: 2 };
      if (rank[groupBucket(a)] !== rank[groupBucket(b)]) return rank[groupBucket(a)] - rank[groupBucket(b)];
      return cmpDay(a.nextDue || "9999-12-31", b.nextDue || "9999-12-31") || b.left - a.left;
    });
  const done = mine.filter(([, i]) => !i.open);
  let h = "";
  if (!open.length) {
    h += '<div class="empty">' + (q || flt !== "all" ? TH("assets.noLoansFilter") : TH("assets.owedHint")) + "</div>";
  } else {
    h += zoneList(
      "lend-open",
      open.map(g => (g.items.length > 1 ? loanGroupRow(g) : loanRow(g.items[0][0], g.items[0][1]))).join("")
    );
  }
  /* drag targets like loanSection's, once even when grouped (each group has its own lend-open list) */
  h +=
    dropBox("lend-open", T("loans.dropActive"), ic("reset")) +
    dropBox("lend-done", T("loans.dropCleared"), ic("check"));
  if (done.length) {
    h +=
      '<button class="btn text" data-act="toggle-cleared">' +
      TH(V.showCleared ? "loans.hideCleared" : "loans.showCleared", { count: done.length }) +
      "</button>";
    if (V.showCleared) h += zoneList("lend-done", done.map(([l, i]) => loanRow(l, i)).join(""));
  }
  return h;
}
function renderLoansPane() {
  const el = $("#loans-list");
  if (el) el.innerHTML = loansListHtml();
}
function assetsView() {
  /* debt "today" is the civil date in America/Manaus (CapitalFlow parity) */
  const todayKey = cfTodayManaus(),
    weekCut = addDays(todayKey, 7),
    openPairs = S.loans
      .filter(l => l.kind === "lend")
      .map(l => [l, loanInfo(l)])
      .filter(([, i]) => i.open),
    allOpen = openPairs.map(([, i]) => i),
    tot = perCur(add => allOpen.forEach(i => add(i.cur, i.left))),
    /* Em atraso/Vence 7d money derives from cfTotals (single source, cf-engine.js);
       counts are client cards, as the list shows them */
    cfTot = cfTotals(allOpen, todayKey),
    groups = groupLoansByClient(openPairs),
    countOf = flt => groups.filter(g => loanGroupMatches(g, flt, "", todayKey, weekCut)).length,
    cur0 = S.settings.cur || "BRL",
    flt = V.loanFlt || "all",
    flts = [
      ["all", T("history.all"), groups.length],
      ["late", T("loan.st.overdue"), countOf("late")],
      ["soon", T("assets.days7"), countOf("soon")],
      ["part", T("assets.partial"), countOf("part")],
    ];
  const left =
    '<div class="sumcard soft"><div class="t">' +
    TH("assets.owedToYou") +
    "</div>" +
    curLines(tot) +
    "</div>" +
    '<div class="lstats">' +
    '<div class="lstat late"><div class="k">' +
    TH("loan.st.overdue") +
    " (" +
    countOf("late") +
    ')</div><div class="v">' +
    figHTML(money(cfTot.lateTotal, cur0)) +
    "</div></div>" +
    '<div class="lstat soon"><div class="k">' +
    TH("assets.due7Stat", { count: countOf("soon") }) +
    '</div><div class="v">' +
    figHTML(money(cfTot.soonTotal, cur0)) +
    "</div></div>" +
    '<div class="lstat"><div class="k">' +
    TH("assets.activeStat") +
    '</div><div class="v">' +
    groups.length +
    "</div></div></div>" +
    '<input id="loan-q" class="lsearch" type="search" placeholder="' +
    TH("assets.searchClient") +
    '" value="' +
    esc(V.loanQ || "") +
    '">' +
    '<div class="sidetabs">' +
    flts
      .map(
        ([k, lbl, cnt]) =>
          '<button class="stab" data-act="loan-flt" data-v="' +
          k +
          '" aria-selected="' +
          (flt === k) +
          '">' +
          esc(lbl) +
          '<span class="stcnt">' +
          cnt +
          "</span></button>"
      )
      .join("") +
    "</div>" +
    '<button class="btn" data-act="loan-new" data-v="lend">' +
    ic("add") +
    TH("assets.lendBtn") +
    "</button>";
  const right =
    '<button class="btn text" data-act="capital-list">' +
    TH("assets.planning") +
    '</button><div id="loans-list">' +
    loansListHtml() +
    "</div>";
  return tabBar(T("nav.assets"), true) + panes(left, right);
}
/* one kind of loan on Assets (lend) or Liabilities (borrow): the open ones (or a hint) and a button for a new one, then
   the cleared ones behind "Show cleared"; open and cleared are drop zones, to drag a loan between them */
function loanSection(kind, title, none, add) {
  const mine = S.loans.filter(l => l.kind === kind && !l.payable).map(l => [l, loanInfo(l)]),
    open = mine.filter(x => x[1].open),
    done = mine.filter(x => !x[1].open);
  let h =
    '<div class="sec">' +
    esc(title) +
    "</div>" +
    (open.length
      ? zoneList(kind + "-open", open.map(([l, i]) => loanRow(l, i)).join(""))
      : '<p class="hint" style="margin:0 4px">' + esc(none) + "</p>") +
    dropBox(kind + "-open", T("loans.dropActive"), ic("reset")) +
    '<button class="btn text" data-act="loan-new" data-v="' +
    kind +
    '" style="margin-top:4px">' +
    ic("add") +
    esc(add) +
    "</button>" +
    dropBox(kind + "-done", T("loans.dropCleared"), ic("check"));
  if (done.length) {
    h +=
      '<button class="btn text" data-act="toggle-cleared">' +
      TH(V.showCleared ? "loans.hideCleared" : "loans.showCleared", { count: done.length }) +
      "</button>";
    if (V.showCleared) h += zoneList(kind + "-done", done.map(([l, i]) => loanRow(l, i)).join("")) + dragTip();
  }
  return h;
}
function cardsBlock(cardAccs, b) {
  const addBtn =
    '<button class="btn text" data-act="card-form" style="margin-top:4px">' +
    ic("add") +
    TH("account.addCard") +
    "</button>";
  if (!cardAccs.length) return '<div class="empty">' + TH("liabs.noCardsSynced") + "</div>" + addBtn;
  const mode = V.cardSub || "faturas",
    meta = sbLoadCardMeta(),
    cur0 = (cardAccs[0] && cardAccs[0].currency) || S.settings.cur || "BRL",
    infoOf = a => {
      const m = meta[a.id],
        curBill = m ? m.current : Math.max(0, -(b[a.id] || 0));
      return {
        limit: m ? m.limit : null,
        current: curBill,
        future: m ? m.future : null,
        committed: m ? m.committed : curBill,
        available: m ? cardAvailableOf(a, meta) : null,
      };
    },
    totCur = rnd(cardAccs.reduce((s, a) => s + infoOf(a).current, 0)),
    totAvail = (() => {
      const k = cardAccs.map(a => infoOf(a).available).filter(v => v !== null);
      return k.length ? rnd(k.reduce((s, v) => s + v, 0)) : null;
    })(),
    totComm = rnd(cardAccs.reduce((s, a) => s + infoOf(a).committed, 0)),
    totLim = (() => {
      const k = cardAccs.map(a => infoOf(a).limit).filter(v => v !== null && v !== undefined);
      return k.length ? rnd(k.reduce((s, v) => s + Number(v), 0)) : null;
    })(),
    subs = [
      ["faturas", T("liabs.bills")],
      ["credito", T("liabs.credit")],
      ["futuro", T("liabs.committed")],
    ];
  const sumLabel =
    mode === "credito"
      ? TH("liabs.creditAvailable") + " · " + TH("liabs.limit") + " " + figHTML(money(totLim, cur0))
      : TH(mode === "futuro" ? "liabs.totalCommitted" : "liabs.openBills");
  const sumVal =
    mode === "credito" && totAvail === null
      ? "—"
      : money(mode === "credito" ? totAvail : mode === "futuro" ? -totComm : -totCur, cur0);
  const rows = sortCardsByAvailable(cardAccs, meta)
    .map(a => {
      const m = infoOf(a);
      let sub = "",
        val = 0,
        bar = "";
      if (mode === "credito") {
        const pct = m.limit > 0 ? Math.min(100, Math.round((m.committed / m.limit) * 100)) : 0;
        sub =
          m.limit === null
            ? T("liabs.currentBill")
            : T("liabs.limitUsed", { limit: hideFig(money(m.limit, a.currency)), pct });
        val = m.available;
        bar = '<div class="cbar"><span style="width:' + pct + '%"></span></div>';
      } else if (mode === "futuro") {
        sub =
          m.future === null
            ? T("liabs.currentBill")
            : T("liabs.currentFuture", {
                current: hideFig(money(m.current, a.currency)),
                future: hideFig(money(m.future, a.currency)),
              });
        val = -m.committed;
      } else {
        sub =
          m.available !== null
            ? T("liabs.currentBillAvail", { available: hideFig(money(m.available, a.currency)) })
            : T("liabs.currentBill");
        val = -m.current;
      }
      return (
        '<button class="tx stk" data-act="acc-open" data-v="' +
        a.id +
        '" data-drag="acc:' +
        a.id +
        '">' +
        emblem(accEmb(a), "em") +
        '<span class="mid"><div class="d" dir="auto">' +
        esc(accInstLabel(a)) +
        '</div><div class="s">' +
        esc(sub) +
        "</div>" +
        bar +
        '</span><span class="a' +
        (mode === "credito" && val !== null && val > 0 ? " cpos" : "") +
        '">' +
        figHTML(val === null ? "—" : money(val, a.currency)) +
        "</span></button>"
      );
    })
    .join("");
  return (
    '<div class="sidetabs" role="tablist">' +
    subs
      .map(
        ([k, lbl]) =>
          '<button class="stab" role="tab" data-act="card-sub" data-v="' +
          k +
          '" aria-selected="' +
          (mode === k) +
          '">' +
          esc(lbl) +
          "</button>"
      )
      .join("") +
    "</div>" +
    '<div class="cardsub-sum"><span>' +
    sumLabel +
    "</span><b>" +
    figHTML(sumVal) +
    "</b></div>" +
    zoneList("cards", rows) +
    addBtn
  );
}
function payableSection() {
  const list = S.loans.filter(l => l.payable).sort((a, b) => cfPayableOrder(a, b, cfTodayManaus()));
  if (!list.length) return "";
  const open = list.filter(l => loanInfo(l).open),
    done = list.filter(l => !loanInfo(l).open);
  return (
    '<section class="wallet-payables"><div class="sec">' +
    TH("liabs.loans") +
    "</div>" +
    (open.length
      ? '<div class="list">' + open.map(l => loanRow(l)).join("") + "</div>"
      : '<p class="hint">Nenhuma dívida em aberto.</p>') +
    (done.length
      ? '<button class="btn text" data-act="toggle-payable-history">' +
        (V.showPayableHistory ? "Ocultar" : "Ver") +
        " histórico (" +
        done.length +
        ")</button>" +
        (V.showPayableHistory ? '<div class="list">' + done.map(l => loanRow(l)).join("") + "</div>" : "")
      : "") +
    "</section>"
  );
}
function liabsView() {
  const b = balances();
  const accs = sortAccountsByBalance(
      activeAccounts().filter(a => a.type !== "card"),
      b
    ),
    arch = sortMixedAccounts(
      S.accounts.filter(a => a.archived),
      b
    ),
    cards = activeAccounts().filter(a => a.type === "card"),
    cashTot = perCur(add => accs.forEach(a => add(a.currency, b[a.id] || 0))),
    openBorrow = S.loans
      .filter(l => l.kind === "borrow")
      .map(loanInfo)
      .filter(i => i.open),
    owed = perCur(add => {
      openBorrow.forEach(i => add(i.cur, i.left));
      cards.forEach(a => {
        if (b[a.id] < 0) add(a.currency, -b[a.id]);
      });
    });
  let left =
    '<div class="sumcard soft"><div class="t">' +
    TH("home.accounts") +
    "</div>" +
    curLines(cashTot) +
    '<div class="muted small" style="margin-top:6px">' +
    TH("assets.netWorth") +
    ": " +
    Object.entries(netWorth())
      .map(([c, v]) => figHTML(money(v, c)))
      .join(" · ") +
    "</div></div>" +
    '<div class="sec">' +
    TH("home.accounts") +
    "</div>" +
    (accs.length
      ? zoneList("acc", accs.map(a => accRow(a, b)).join(""))
      : '<div class="empty">' + TH("assets.noAccounts") + "</div>") +
    dropBox("acc", T("assets.dropShow"), icUnarchive()) +
    '<button class="btn text" data-act="acc-form" style="margin-top:4px">' +
    ic("add") +
    TH("account.add") +
    "</button>";
  if (arch.length)
    left +=
      '<button class="btn text" data-act="toggle-arch">' +
      TH(V.showArchived ? "assets.hideArchived" : "assets.showArchived", { count: arch.length }) +
      "</button>";
  left +=
    dropBox("arch", T("assets.dropArchive"), icArchive()) +
    (arch.length && V.showArchived ? zoneList("arch", arch.map(a => accRow(a, b, true)).join("")) + dragTip() : "");
  /* Consumo/naturezas dentro da Carteira (27/12/2026): fora da inicial e
     de qualquer camada sobreposta, no fluxo da página, onde não
     atrapalha folha nenhuma. Cofrinho idem (25/12/2026). */
  /* Carteira essencial primeiro (contas/cartões/dívidas); consumo e
     cofrinho recolhidos (28/12/2026) */
  const walletWasOpen = label =>
    [...document.querySelectorAll(".wallet-more[open] > summary")].some(el => el.textContent.trim() === label)
      ? " open"
      : "";
  left +=
    '<details class="wallet-more"' +
    walletWasOpen("Gastos e cofrinho") +
    '><summary>Gastos e cofrinho</summary><div class="sec">Gastos</div>' +
    spendBarHtml("") +
    goalsSectionHtml() +
    "</details>";
  let right = '<div class="sumcard soft"><div class="t">' + TH("liabs.owe") + "</div>" + curLines(owed) + "</div>";
  right += payableSection();
  right += '<div class="sec">' + TH("liabs.cards") + "</div>" + cardsBlock(cards, b);
  right +=
    '<details class="wallet-more"' +
    walletWasOpen("Empréstimos tomados e outros bens") +
    "><summary>Empréstimos tomados e outros bens</summary>";
  right += loanSection("borrow", T("liabs.borrowed"), T("liabs.loansHint"), T("liabs.borrowBtn"));
  right +=
    '<div class="sec">' +
    TH("assets.other") +
    "</div>" +
    (S.assets.length
      ? '<div class="list" data-src="assets">' +
        S.assets
          .map(
            x =>
              '<button class="tx stk" data-act="asset-edit" data-v="' +
              x.id +
              '" data-drag="asset:' +
              x.id +
              '">' +
              emblem(x, "em") +
              '<span class="mid"><div class="d" dir="auto">' +
              esc(x.name) +
              '</div></span><span class="a">' +
              figHTML(money(x.value, x.currency)) +
              "</span></button>"
          )
          .join("") +
        "</div>"
      : '<p class="hint" style="margin:0 4px">' + TH("assets.otherHint") + "</p>") +
    '<button class="btn text" data-act="asset-edit" style="margin-top:4px">' +
    ic("add") +
    TH("asset.add") +
    "</button></details>";
  return tabBar(T("nav.liabs"), true) + panes(left, right);
}
/* Home's balance bar: what a tap opens ("4 entries · December 2026 ›", the period's entries) on the left, the
   account balance on the right (sum of the active non-card accounts, not a period flow): with one currency
   "Account balance (USD)" over the figure, with several one "Account balance", then a line each (its code in one column, the figures right-aligned in
   the other): the notebook's currency first, the others by code. The ring's ⇄ only changes the ring. A screen reader
   gets one sentence. */
let homeBalanceIndex = 0;
const HOME_BALANCE_COUNT = 2; // saldo em contas + crédito disponível; o resto mora nas abas
function stepHomeBalance(delta) {
  if (V.screen !== "home") return;
  homeBalanceIndex = (homeBalanceIndex + delta + HOME_BALANCE_COUNT) % HOME_BALANCE_COUNT;
  render();
}
function balBar(b, n) {
  const cs = currencies().sort(mainFirst),
    accounts = activeAccounts(),
    cards = accounts.filter(a => a.type === "card"),
    meta = sbLoadCardMeta(),
    panels = [
      {
        label: cs.length < 2 ? T("home.balanceIn", { cur: cs[0] }) : T("home.balance"),
        title: T("home.entries", { count: n }),
        sub: periodLabel(),
        act: "entries",
        target: "",
        value: c =>
          rnd(accounts.filter(a => a.currency === c && a.type !== "card").reduce((v, a) => v + (b[a.id] || 0), 0)),
      },
      {
        label: T("liabs.creditAvailable"),
        title: T("home.cardsTab"),
        sub: "",
        act: "tab",
        target: "liabs",
        value: c => {
          const list = cards.filter(a => a.currency === c);
          if (!list.length) return 0;
          const synced = list.filter(a => meta[a.id] && Number.isFinite(Number(meta[a.id].available)));
          return synced.length ? rnd(synced.reduce((v, a) => v + cardAvailableOf(a, meta), 0)) : null;
        },
      },
    ],
    panel = panels[homeBalanceIndex] || panels[0],
    say = cs.map(c => {
      const value = panel.value(c);
      return value === null ? "—" : hideFig(money(value, c));
    }),
    one = cs.length < 2,
    line = (c, i) =>
      '<span class="bcl">' +
      (one ? "" : '<span class="bcc">' + (say[i].includes(c) ? "" : esc(c)) + "</span>") +
      "<b>" +
      esc(say[i]) +
      "</b></span>";
  return (
    '<div class="balance-flip"><button class="balbar" data-act="' +
    panel.act +
    '" data-v="' +
    panel.target +
    '" aria-label="' +
    esc(
      T("home.barSay", {
        entries: panel.title + (panel.sub ? " · " + panel.sub : ""),
        total: T("common.labelValue", { label: panel.label, value: hideLabel(say.join(", ")) }),
      })
    ) +
    '"><span class="l" aria-hidden="true"><span class="ln"><b>' +
    esc(panel.title) +
    "</b>" +
    (panel.sub ? "<small>" + esc(panel.sub) + "</small>" : "") +
    "</span>" +
    ic("right") +
    '</span><span class="bt' +
    (one ? " one" : "") +
    '" aria-hidden="true"><span class="bcap">' +
    esc(panel.label) +
    "</span>" +
    cs.map(line).join("") +
    '</span></button><button class="balance-next" data-act="balance-next" aria-label="' +
    esc(T("common.next") + " · " + (homeBalanceIndex + 1) + "/" + HOME_BALANCE_COUNT) +
    '">' +
    ic("right") +
    "<small>" +
    (homeBalanceIndex + 1) +
    "/" +
    HOME_BALANCE_COUNT +
    "</small></button></div>"
  );
}
/* an account in an entry's row: a dot of its colour, then its name (#37); the name says which account, the colour only
   helps to spot it */
const accTag = a =>
  a ? '<bdi><span class="adot"' + accVar(a) + "></span>" + hl(accInstLabel(a)) + "</bdi>" : bdi("?");
/* what an entry was, as its row's first line (HTML, words search matched marked): a purchase's or income's payee · note,
   else its category; a transfer's note, else "Transfer"; a loan's "Lent to Rafi"; a balance fix; a fee met on its own */
function txTitle(t) {
  if (t.type === "transfer") return t.note ? hl(t.note) : esc(T("transfer.title"));
  if (t.type === "adjust") return TH("fix.title");
  if (t.type === "loan") {
    const l = loan(t.loan),
      lend = l && l.kind === "lend";
    return TH("tx." + (t.principal ? (lend ? "lentTo" : "borrowedFrom") : lend ? "theyPaidBack" : "youPaidBack"), {
      who: { html: "<bdi>" + hl(l ? loanWho(l) : "?") + "</bdi>" },
    });
  }
  if (t.feeOf) {
    const host = entry(t.feeOf) || {};
    return t.note && !autoNote(t.note)
      ? hl(t.type === "loan" ? displayLoanNote(t.note) : t.note)
      : esc(noteShown(t, host.type === "loan" && loan(host.loan) ? "loan.feeNote" : "transfer.feeNote"));
  }
  if (t.payee || t.note)
    return [t.payee, t.note]
      .filter(Boolean)
      .map(x => "<bdi>" + hl(x) + "</bdi>")
      .join(" \u00b7 ");
  return hl(catName(cat(t.cat)));
}
/* An entry's row: two lines. What it was | how much, the money that moved (a purchase: with its charge), with small
   lines under it naming what is inside it or on top of it (docs/specs/charges.md, "History rows": "incl. $150.00
   charge", "+ $10.00 transfer charge", "incl. $150.00 extra" in green; a transfer between currencies: what arrived),
   then its category when the title is a payee or a note (a note, for a loan) and its account with the dot of its
   colour; a transfer: From → To. No balance on the row: tapping it opens it in place (txOpenView), where the balances,
   the time it was written down and the actions are. An add-on has no row of its own (histRows). Every text wraps,
   nothing is cut but a very long title (two lines, three in a tight list). A tight list (fitFigures) gives the title
   the whole width, the amount the line below it, then the second line; so does a row whose title the amount beside it
   would cut (.stacked, fitFigures). Summary's opened rows (smEntries) show the same title and account. */
function txLine(t) {
  const a = acc(t.account),
    cur = a ? a.currency : S.settings.cur,
    f = addOnOf(t),
    d = txTitle(t);
  let em,
    amt,
    cls = "",
    sub = accTag(a),
    small = "";
  if (t.type === "transfer") {
    const to = acc(t.to);
    em = XFER_EMB;
    cls = "xfer";
    amt = esc(money(t.amount, cur));
    sub += ' <span class="ar">\u2192</span> ' + accTag(to);
    if (t.toAmount != null && to && to.currency !== cur)
      small += "<small>\u2192 " + esc(money(t.toAmount, to.currency)) + "</small>";
  } else if (t.type === "adjust") {
    em = { i: "balance", c: "#7a8190" };
    amt = esc(signed(t.amount, cur));
    cls = t.amount < 0 ? "spent" : "got";
    /* every bit of it taken out by entries, or undone by a later save that day (fixes.js): it stays, dim, at 0,
       saying so */
    if (fixExplained(t)) {
      cls = "";
      sub += " \u00b7 " + TH("fix.explained");
    }
  } else if (t.type === "loan") {
    const lend = (loan(t.loan) || {}).kind === "lend";
    em = LOAN_EMB[lend ? "lend" : "borrow"];
    amt = esc(signed(t.dir === "in" ? t.amount : -t.amount, cur));
    cls = t.dir === "in" ? "got" : "spent";
  } else if (t.feeOf) {
    /* a fee whose transfer or payment is gone (or one met outside History): its own row, never a category's spending */
    const host = entry(t.feeOf) || {},
      l = host.type === "loan" && loan(host.loan);
    cls = "xfer";
    amt = esc(signed(-t.amount, cur));
    em = l ? LOAN_EMB[l.kind === "lend" ? "lend" : "borrow"] : XFER_EMB;
  } else {
    const k = cat(t.cat),
      out = t.type === "expense";
    em = k;
    if (t.payee || t.note) sub = "<bdi>" + hl(catName(k)) + "</bdi> \u00b7 " + sub;
    /* compra parcelada (item 32): parcela N/M e total da compra na linha,
       ao lado da instituição (accTag) — o valor da linha é o restante */
    const parc = out ? parcOf(t) : null;
    if (parc)
      sub +=
        " \u00b7 " +
        esc(parcLabel(parc.n, parc.total)) +
        (parc.totalCents
          ? " \u00b7 " +
            esc(
              T(parc.approx ? "parc.totalApprox" : "parc.totalOf", {
                amount: hideFig(money(parc.totalCents / 100, cur)),
              })
            )
          : "");
    const sum = out && f && f.type === "expense" ? rnd(t.amount + f.amount) : t.amount; // a purchase with its charge
    amt = esc(signed(out ? -sum : sum, cur));
    cls = out ? "spent" : "got";
  }
  /* what is inside the amount (charges or an extra a payment covered, a purchase's charge), then what is on top of it */
  const top = t.type === "loan" && !t.principal ? topPaidOf(t.id) : 0,
    lendL = t.type === "loan" && (loan(t.loan) || {}).kind === "lend",
    line = (key, amount, extra) => "<small" + (extra ? ' class="xtra"' : "") + ">" + TH(key, { amount }) + "</small>";
  if (top > 0) small += line(lendL ? "tx.extraIncl" : "tx.chargesIncl", money(top, cur), lendL);
  if (f) {
    const fm = money(f.amount, (acc(f.account) || a || {}).currency || cur);
    if (f.type === "income") small += line("tx.extraOn", fm, true);
    else if (t.type === "expense") small += line("tx.chargeIncl", fm);
    else if (t.type === "loan" && t.dir === "in")
      small += line("tx.chargeOff", fm); // a lending payment's older fee
    else small += line("tx.xchargeOn", fm);
  }
  const marked = HARCH && t.archived, // an archived entry that search lists (Settings → History)
    selMode = !!V.sel && V.screen === "history",
    noSel = selMode && marked, // never selected (selRows): in sight, but a tap does nothing
    on = selMode && V.sel.has(t.id),
    isOpen = !selMode && V.open === t.id;
  /* search mode: a loan's or balance fix's note is not on its row; when a word matched it, it is a third line */
  let noteLine = "";
  if (HLW && t.note && (t.type === "loan" || t.type === "adjust")) {
    const n = hl(t.type === "loan" ? displayLoanNote(t.note) : t.note);
    if (n.includes("<mark"))
      noteLine = '<span class="hnote">' + TH("search.noteLine", { note: { html: "<bdi>" + n + "</bdi>" } }) + "</span>";
  }
  const hw = HLW; // the opened part shows no marks
  HLW = null;
  const opened = isOpen ? txOpenView(t) : "";
  HLW = hw;
  /* an archived entry that search lists (Settings → History): its second line starts with the archive box and the word
     "Archived", so it is said, not only seen (docs/specs/history-archive.md, C) */
  if (marked) sub = '<span class="tarch">' + icArchive() + TH("archive.mark") + "</span> \u00b7 " + sub;
  return (
    '<button class="tx en' +
    (on ? " on" : "") +
    (marked ? " txarch" : "") +
    (fixExplained(t) ? " dim" : "") +
    (noSel ? " unsel" : "") +
    (FX.row === t.id ? " flash" : "") +
    '"' +
    (noSel ? "" : ' data-act="' + (selMode ? "sel-toggle" : "row-open") + '"') +
    ' data-v="' +
    t.id +
    '"' +
    (noSel ? ' aria-disabled="true"' : selMode ? ' aria-pressed="' + on + '"' : ' aria-expanded="' + isOpen + '"') +
    ">" +
    (selMode && !noSel ? '<span class="em pick">' + ic(on ? "checked" : "unchecked") + "</span>" : emblem(em, "em")) +
    '<span class="mid"><span class="d" dir="auto">' +
    d +
    '</span><span class="a ' +
    cls +
    '">' +
    amt +
    small +
    '</span><span class="s">' +
    sub +
    "</span>" +
    noteLine +
    "</span></button>" +
    opened
  );
}
/* a loan's parts as chips (lend-refine), [[label key, amount]]: each a small outlined box, its label over its figure */
const partChips = (parts, cur) =>
  '<div class="lparts">' +
  parts
    .map(
      ([k, v]) =>
        '<div class="lpart"><span class="lpc">' +
        TH(k) +
        '</span><span class="lpv">' +
        esc(money(v, cur)) +
        "</span></div>"
    )
    .join("") +
  "</div>";
/* A balance fix's receipt (fixReceipt): words on the left, which wrap, figures in one column on the right, which don't;
   a hairline, then what is still not found. Entry amounts, not balances: shown while balances are hidden too. A list,
   so TalkBack steps through it line by line, each read "words, figure" (a hidden comma between the two). */
function fixReceiptHTML(rc, cur) {
  if (!rc) return "";
  const line = (cls, html, fig) => ({ cls, html, fig });
  /* what set it: one save ("Fixed by"), or each save of the day with its time */
  const lines = (
    rc.steps
      ? rc.steps.map(x =>
          line(
            "top",
            x.ts // an old save without a time: "Fixed by"
              ? TH("fix.at", { time: { html: '<span class="rd">' + esc(clockTime(x.ts)) + "</span>" } })
              : TH("fix.setBy"),
            signed(x.amount, cur)
          )
        )
      : [line("top", TH("fix.setBy"), signed(rc.was, cur))]
  )
    .concat(
      rc.lines.map(l => {
        const day = shortDay(l.date);
        return line(
          "sub",
          TH("fix.line", { what: { html: bdi(l.what) }, day: { html: '<span class="rd">' + esc(day) + "</span>" } }),
          signed(l.took, cur)
        );
      })
    )
    .concat(rc.rest ? line("rest", TH("fix.notFound"), signed(rc.rest, cur)) : line("rest", TH("fix.explained"), ""));
  return (
    '<ul class="rcpt" role="list">' +
    lines
      .map(
        l =>
          '<li class="rl ' +
          l.cls +
          '"><span>' +
          l.html +
          (l.fig ? '<span class="vh">, </span>' : "") +
          "</span>" +
          (l.fig ? "<b>" + esc(l.fig) + "</b>" : "") +
          "</li>"
      )
      .join("") +
    "</ul>"
  );
}
/* What an opened row adds to what the row shows: when it was written down, the balance it left (after its add-on), what a
   transfer or a loan adds, and the actions. A box is a small label over a bold figure; an account is named only to tell
   two balances apart. Never a total beside one of its parts (docs/specs/charges.md, "History rows"): the first box may
   repeat the row's figure, so the boxes read "this, plus that" ("Sent | Transfer charge"); a part a payment covered
   (an extra, charges) is a box of its own with what it counted as. A loan's box says what is owed, with a draw's own
   parts as chips inside it (lend-refine) or, on a payment while both are left, chips for what is left of the money
   and then on top.
   Built on demand: the tap that opens a row puts it after the row (rowToggle). */
function txOpenView(t) {
  const a = acc(t.account),
    cur = a ? a.currency : S.settings.cur,
    RB = runBal(),
    r = RB[t.id] || {},
    f = addOnOf(t),
    fc = f ? (acc(f.account) || a || {}).currency || cur : cur,
    after = (f && RB[f.id]) || r, // the balance after the entry and its add-on
    M = (v, c) => esc(money(v, c)),
    H = (v, c) => figHTML(money(v, c)); // a balance or what is owed: hidden with the balances
  const box = (cap, val, extra, cls) =>
    '<div class="fbox"><div class="bcap">' +
    cap +
    '</div><div class="bval' +
    (cls ? " " + cls : "") +
    '">' +
    val +
    "</div>" +
    (extra || "") +
    "</div>";
  const note = key => '<div class="bin">' + TH(key) + "</div>";
  const bal = (x, v) =>
    x && v != null
      ? box(
          TH("tx.leftAfter"),
          H(v, x.currency),
          '<div class="bin">' + TH("tx.inAcc", { account: { html: accTag(x) } }) + "</div>"
        )
      : "";
  const row = boxes => (boxes ? '<div class="frow">' + boxes + "</div>" : "");
  let h = "";
  if (t.ts) {
    const w = new Date(t.ts),
      time = "<b>" + esc(clockTime(t.ts)) + "</b>";
    h +=
      '<div class="added">' +
      ic("schedule") +
      "<span>" +
      (iso(w) !== t.date
        ? TH("tx.addedOn", {
            date: { html: "<b>" + esc(w.toLocaleDateString(DATE_LOC, { day: "numeric", month: "short" })) + "</b>" },
            time: { html: time },
          })
        : TH("tx.addedAt", { time: { html: time } })) +
      "</span></div>";
  }
  /* an entry taken out of a balance fix says so, one line per fix (a transfer can be part of one on each side) */
  partOfFixes(t).forEach(x => {
    h +=
      '<div class="added">' +
      icSym(ICONS.balance[0]) +
      "<span>" +
      TH("fix.partOf", { date: { html: "<b>" + esc(monthDay(x.date)) + "</b>" } }) +
      "</span></div>";
  });
  /* a loan's or fix's note lives here only; an expense's, income's and transfer's is their title */
  if (t.note && !autoNote(t.note) && (t.type === "loan" || t.type === "adjust"))
    h += '<div class="onote" dir="auto">' + bdi(t.type === "loan" ? displayLoanNote(t.note) : t.note) + "</div>";
  if (t.type === "transfer") {
    const to = acc(t.to);
    h += row(f ? box(TH("tx.sent"), M(t.amount, cur)) + box(TH("tx.xcharge"), M(f.amount, fc)) : "");
    h += row(bal(a, after.a) + bal(to, r.t));
  } else if (t.type === "loan" && loan(t.loan)) {
    const l = loan(t.loan),
      i = loanInfo(l),
      lend = l.kind === "lend",
      who = { html: bdi(loanWho(l)) },
      /* what is still owed; written off or forgiven, the money still unpaid (what is unpaid on top is let go) */
      owed = i.st === "writeoff" ? i.left : i.unpaid,
      paid = Math.max(0, rnd(i.total - i.unpaid)),
      pct = i.total ? Math.min(100, Math.round((paid / i.total) * 100)) : 0;
    let inBox = "",
      boxes = [];
    if (t.principal) {
      /* the draw's own parts, when it has more than its amount: Lent or Borrowed, a lend's transfer charge, the extra
         or charges on top */
      const parts = [[lend ? "tx.lent" : "tx.borrowed", t.amount]];
      if (f && f.type === "loan") parts.push(["tx.xcharge", f.amount]);
      if (t.onTop) parts.push([lend ? "tx.extra" : "tx.charges", t.onTop]);
      if (parts.length > 1) inBox = partChips(parts, cur);
      if (t.due && i.rem[t.id] > 0) boxes.push(box(TH("tx.due"), esc(shortDay(t.due))));
    } else {
      /* what is left, in the order it is paid: the money, then what is on top (the draw's chips, read the same way) */
      if (i.open && i.moneyLeft > 0 && i.topLeft > 0 && !hidden())
        inBox = partChips(
          [
            ["tx.moneyLeft", i.moneyLeft],
            [lend ? "tx.thenExtra" : "tx.thenCharges", i.topLeft],
          ],
          i.cur
        );
      const top = topPaidOf(t.id),
        tip = f && f.type === "income" ? f.amount : 0;
      /* what the payment covered on top (with a tip, one Extra box with their sum), then its charge; the amount itself
         only beside what is on top of it, never beside a part of it */
      if (rnd(top + tip) > 0)
        boxes.push(
          lend
            ? box(TH("tx.extra"), esc(signed(rnd(top + tip), cur)), note("tx.asIncome"), "got")
            : box(TH("tx.charges"), M(top, cur), note("tx.asSpending"))
        );
      if (f && f.type === "expense") boxes.push(box(TH(lend ? "tx.charge" : "tx.xcharge"), M(f.amount, fc)));
      if (boxes.length && !top) boxes.unshift(box(TH(lend ? "tx.gotBack" : "tx.paidBack"), M(t.amount, cur)));
    }
    h +=
      '<div class="lbox"><div class="lhead"><span>' +
      (owed > 0
        ? TH(lend ? "tx.owesYou" : "tx.youOwe", { who })
        : i.st === "writeoff" // nothing of the money left, only what was on top: let go, never "owes" or "Cleared"
          ? TH(lend ? "loan.st.writtenOff" : "loan.st.forgiven")
          : TH("tx.cleared")) +
      "</span>" +
      (owed > 0 ? "<b>" + H(owed, i.cur) + "</b>" : "") +
      "</div>" +
      /* how much is paid back (hidden: what is left would follow from it) */
      (hidden()
        ? ""
        : '<div class="ltrack" aria-hidden="true"><span style="width:' +
          pct +
          '%"></span></div><div class="lfoot">' +
          TH(lend ? "tx.backOf" : "tx.paidOf", { paid: money(paid, i.cur), total: money(i.total, i.cur) }) +
          "</div>") +
      inBox +
      "</div>";
    h += boxes.length > 1 ? row(boxes.join("")) + row(bal(a, after.a)) : row(boxes.join("") + bal(a, after.a));
  } else if (t.type === "adjust") {
    h += fixReceiptHTML(fixReceipt(t), cur);
    /* the balance around the fix: not for a fix that moved nothing (the same figure twice), nor while hidden (dots) */
    if (after.a != null && t.amount !== 0 && !hidden())
      h += row(box(TH("tx.before"), H(after.a - t.amount, cur)) + box(TH("tx.after"), H(after.a, cur)));
  } else if (t.type === "expense" && f) h += row(box(TH("tx.charge"), M(f.amount, fc)) + bal(a, after.a));
  else h += row(bal(a, after.a));
  return (
    '<div class="txo" data-v="' +
    t.id +
    '">' +
    h +
    /* an archived entry (the Archived screen, or search) is unarchived or deleted, not edited */
    '<div class="acts"><button class="btn tonal" data-act="' +
    (t.archived ? "unarchive" : "tx-open") +
    '" data-v="' +
    t.id +
    '">' +
    (t.archived ? icUnarchive() + TH("archive.unarchive") : ic("edit") + TH("common.edit")) +
    '</button><button class="btn text dng" data-act="tx-del" data-v="' +
    t.id +
    '">' +
    ic("delete") +
    TH("common.delete") +
    "</button></div></div>"
  );
}
/* the rows opened in a list, closed (not V.open: the caller says which one stays) */
function rowsClose(scope) {
  scope.querySelectorAll(".txo").forEach(x => x.remove());
  scope.querySelectorAll('.tx[aria-expanded="true"]').forEach(x => x.setAttribute("aria-expanded", "false"));
}
/* a tap on a row: it opens in place (the one open before closes), or closes. Only that row's part is added or removed,
   not the whole (long) list drawn anew. One row is open at a time, in the list that was tapped (the page or
   the entries sheet, never the page behind a sheet): a list in a sheet starts with none open and the page's row behind
   it is closed (entriesSheet), and closing that sheet leaves none open (closeSheet). */
function rowToggle(row, id) {
  const was = V.open === id;
  rowsClose(row.closest("#sheet, #app") || document);
  V.open = was ? "" : id;
  const t = entry(id);
  if (was || !t) return;
  row.setAttribute("aria-expanded", "true");
  row.insertAdjacentHTML("afterend", txOpenView(t));
  const o = row.nextElementSibling;
  if (!o) return;
  fitFigures(o);
  if (o.scrollIntoView) o.scrollIntoView({ block: "nearest" });
}
function loanPill(t) {
  const r = t.type === "loan" && runBal()[t.id];
  if (!r || !r.ls) return "";
  return '<span class="st ' + r.ls + '">' + TH(r.ls === "cleared" ? "loan.st.cleared" : "loan.st.partly") + "</span> ";
}
/* a period's rows by day (Home's two panes: box "#app"; the entries sheet: "#sheet"), or why there are none: nothing
   written down, or every entry archived (archived entries count in the day totals, never as rows). A year is
   thousands of rows: they are drawn in History's chunks, at least `n` entries (drawTo) and whole days, then a marker
   (.dmore) after which the rest follows as it comes near (dayWatch, dayMore), from the list kept in DAYL[box]. */
const DAYL = {},
  DAYIO = {};
function dayList(list, box, n) {
  if (!histRows(list).length)
    return (
      '<div class="empty">' + TH(list.some(t => t.archived) ? "history.none.archived" : "home.nothingYet") + "</div>"
    );
  DAYL[box] = list;
  return dayChunk(list, 0, Math.max(n || 0, HIST_CHUNK));
}
/* how many entries box's day list has drawn (0: all of them, or none drawn) */
const dayDrawn = box => {
  const end = $(box + " .dmore");
  return end ? +end.dataset.next : 0;
};
/* list[i..] for about `budget` entries, ending with a day (a day's total is the whole day's), then the marker */
function dayChunk(list, i, budget) {
  let e = Math.min(list.length, i + budget);
  while (e < list.length && list[e].date === list[e - 1].date) e++;
  return dayGroups(list.slice(i, e)) + (e < list.length ? '<div class="dmore" data-next="' + e + '"></div>' : "");
}
/* the rest of a day list is drawn when its marker comes within a few screens of the view (the sheet's panel, which
   scrolls itself, or the page) */
function dayWatch(box) {
  if (DAYIO[box]) DAYIO[box].disconnect();
  DAYIO[box] = null;
  const end = $(box + " .dmore");
  if (!end || typeof IntersectionObserver === "undefined") return;
  DAYIO[box] = new IntersectionObserver(es => es.some(e => e.isIntersecting) && dayMore(box), {
    root: end.closest(".p"),
    rootMargin: "1500px 0px",
  });
  DAYIO[box].observe(end);
}
function dayMore(box) {
  const end = $(box + " .dmore"),
    list = DAYL[box];
  if (!end || !list) return dayWatch(box);
  end.insertAdjacentHTML("beforebegin", "<div>" + dayChunk(list, +end.dataset.next, HIST_CHUNK) + "</div>");
  const part = end.previousElementSibling,
    next = part.querySelector(".dmore");
  end.remove();
  if (next) part.after(next); // the marker stays last, after the rows
  fitFigures(part);
  dayWatch(box); // still near the end? this says so again
}
/* the rows of a list by day, under day headings: History's (hist), each with its words; the Archived screen's (hist
   "arch"), the archived entries' rows under headings without totals; elsewhere, each day's spending */
function dayGroups(list, hist) {
  const arch = hist === "arch",
    whole = new Map(); // History's day words count the fees too (histLines)
  if (hist) list.forEach(x => whole.set(x.date, (whole.get(x.date) || []).concat(x)));
  /* elsewhere (Home, the entries sheet: the whole period), each day's spending per currency by the counting rule, the
     charges inside the rows and the worked-out parts included, in one pass (a year is thousands of rows) */
  const days = new Map(),
    rows = new Map(),
    spend = (d, c, v) => {
      const sp = days.get(d) || {};
      sp[c] = (sp[c] || 0) + v;
      days.set(d, sp);
    };
  if (!hist) eachSpend(list, x => spend(x.date, x.cur, x.amount));
  list = arch ? archRows(list) : hist ? listRows(list) : histRows(list); // a fee is shown inside what it was charged on
  let h = "",
    cur = "";
  list.forEach(x => rows.set(x.date, (rows.get(x.date) || 0) + 1));
  list.forEach(t => {
    if (t.date !== cur) {
      if (cur) h += "</div>";
      cur = t.date;
      const tot = Object.entries(days.get(cur) || {})
        .filter(e => rnd(e[1]))
        .sort((a, b) => mainFirst(a[0], b[0]))
        .map(([c, v]) => signed(-rnd(v), c))
        .join(" · ");
      const title = capFirst(dayLabel(t.date)),
        lines = hist && !arch ? histLines(whole.get(cur) || [], HF.kind, [cur, cur]) : [];
      h +=
        (hist
          ? '<div class="day dayh" role="heading" aria-level="3" aria-label="' +
            esc(histHeadSay(title, lines)) +
            '"><span aria-hidden="true">' +
            esc(title) +
            "</span>" +
            histColumn(lines)
          : '<div class="day"><span>' + esc(title) + "</span><span>" + esc(tot) + "</span>") +
        '</div><div class="list dl" style="contain-intrinsic-size:0 ' +
        rows.get(cur) * 5 + // an estimate (a row of two or three lines), in rem: it grows with the text size
        'rem">';
    }
    h += txLine(t);
  });
  return cur ? h + "</div>" : h;
}
/* a row ticked or unticked in History's selection: that row and the count change, not the whole (long) list */
function selSync(b) {
  const on = V.sel.has(b.dataset.v),
    n = V.sel.size;
  b.classList.toggle("on", on);
  b.setAttribute("aria-pressed", on);
  b.querySelector(".em.pick").innerHTML = ic(on ? "checked" : "unchecked");
  $("#app .appbar h1").outerHTML = selTitle(n);
  $('#app [data-act="sel-del"]').disabled = $('#app [data-act="sel-arch"]').disabled = !n;
  const all = $('#app [data-act="sel-all"]'),
    every = histAllSelected();
  all.setAttribute("aria-label", T(every ? "history.clearSel" : "history.selAll"));
  all.innerHTML = every ? icDeselect() : ic("selectall");
}
function catGrid(kind) {
  let h = '<div class="cgrid" data-kind="' + kind + '">';
  S.cats
    .filter(c => c.kind === kind && !c.hidden)
    .forEach(c => {
      h +=
        '<button class="cat tile" data-act="cat-edit" data-v="' +
        esc(c.id) +
        '">' +
        emblem(c, "ci") +
        '<span class="cn" dir="auto">' +
        esc(catName(c)) +
        "</span></button>";
    });
  return h + addTile("cat-new", kind) + "</div>";
}
/* the vibration-strength slider (Material 3 discrete slider): 5 stops, a bar handle that reaches both ends, the
   active track left of it and the inactive one right, stop dots on both; dragged in gestures.js */
function sliderHtml(n, off) {
  let dots = "";
  for (let i = 0; i < 5; i++)
    dots += '<span class="ms-dot' + (i < n - 1 ? " on" : i === n - 1 ? " cur" : "") + '" style="--i:' + i + '"></span>';
  return (
    '<div class="mslider' +
    (off ? " off" : "") +
    '" id="f-hlevel" role="slider" tabindex="' +
    (off ? "-1" : "0") +
    '" aria-label="' +
    TH("settings.strengthLabel") +
    '" aria-valuemin="1" aria-valuemax="5" aria-valuenow="' +
    n +
    '"' +
    (off ? ' aria-disabled="true"' : "") +
    ' style="--f:' +
    (n - 1) / 4 +
    '"><span class="ms-act"></span><span class="ms-in"></span>' +
    dots +
    '<span class="ms-thumb"></span></div>'
  );
}
/* moves the slider to stop n in place (no re-render): handle, tracks and which dots sit on the active track */
function sliderShow(el, n) {
  el.style.setProperty("--f", (n - 1) / 4);
  el.setAttribute("aria-valuenow", n);
  el.querySelectorAll(".ms-dot").forEach((d, i) => {
    d.classList.toggle("on", i < n - 1);
    d.classList.toggle("cur", i === n - 1);
  });
}
/* Settings → First day of week: the days' long names where they fit, else the short ones (the long one still read out) */
function fitWeekSeg() {
  const b = [...document.querySelectorAll('#app [data-act="week"]')],
    seg = b.length && b[0].parentElement; // each tab is as wide as its word: the three together may not fit
  if (seg && (seg.scrollWidth > seg.clientWidth + 1 || b.some(x => x.scrollWidth > x.clientWidth + 1)))
    b.forEach((/** @type {HTMLElement} */ x) => {
      x.setAttribute("aria-label", x.textContent);
      x.textContent = capFirst(weekdayName(+x.dataset.v, "short"));
    });
}
function settingsView() {
  /* each section in a block of its own (.ssec), its heading first: the heading stays under the bar while its section
     scrolls, until the next one pushes it up (histPin; docs/specs/history-archive.md, D) */
  let h = "",
    open = "";
  const wasOpen = new Set(
    [...document.querySelectorAll(".ssec-fold[open] > summary")].map(el => el.textContent.trim())
  );
  /* Ajustes em índice (28/12/2026): essencial aberto, secundário
     recolhido numa linha tocável — nada some, só não despeja tudo */
  const sec = (t, fold) => {
    const close = open === "fold" ? "</div></details>" : open ? "</div>" : "";
    open = fold ? "fold" : "open";
    return fold
      ? close +
          '<details class="ssec ssec-fold"' +
          (wasOpen.has(
            String(t)
              .replace(/<[^>]*>/g, "")
              .trim()
          )
            ? " open"
            : "") +
          '><summary class="sec">' +
          t +
          '</summary><div class="ssec-body">'
      : close + '<div class="ssec"><div class="sec">' + t + "</div>";
  };
  const th = S.settings.theme || "system";
  h +=
    sec(TH("capitalflow.section")) +
    sbSettingsHtml() +
    sec(TH("bankNotif.inboxTitle")) +
    '<p class="hint" style="margin:0 4px 8px">' +
    TH("bankNotif.inboxHint") +
    '</p><button class="btn tonal" data-act="bank-notif-inbox">' +
    TH("bankNotif.inboxOpen") +
    "</button>" +
    sec(TH("ai.title")) +
    aiSettingsHtml() +
    sec(TH("settings.theme"), true) +
    '<div class="seg">' +
    ["system", "light", "dark"]
      .map(
        k =>
          '<button data-act="theme" data-v="' +
          k +
          '" aria-pressed="' +
          (th === k) +
          '">' +
          TH("settings.themes." + k) +
          "</button>"
      )
      .join("") +
    "</div>";
  h +=
    sec(TH("settings.feel"), true) +
    '<div class="list"><div class="setrow"><span class="mid"><div>' +
    TH("settings.vibration") +
    '</div><div class="s">' +
    TH("settings.vibrationHint") +
    "</div></span>" +
    '<button class="sw" role="switch" data-act="haptics" aria-checked="' +
    (S.settings.haptics !== false) +
    '" aria-label="' +
    TH("settings.vibration") +
    '"></button></div>' +
    '<div class="setrow hlevel' +
    (S.settings.haptics === false ? " off" : "") +
    '"><span class="mid"><div>' +
    TH("settings.strength") +
    "</div>" +
    sliderHtml(S.settings.hapticLevel || 3, S.settings.haptics === false) +
    '<div class="s hends"><span>' +
    TH("settings.light") +
    "</span><span>" +
    TH("settings.strong") +
    "</span></div></span></div></div>";
  /* choices in a row, as one group named by the label shown above it (TalkBack) */
  const seg = (act, cur, opts, label) =>
    '<div class="seg" role="group" aria-label="' +
    esc(label) +
    '">' +
    opts
      .map(
        ([k, l]) =>
          '<button data-act="' + act + '" data-v="' + k + '" aria-pressed="' + (cur === k) + '">' + esc(l) + "</button>"
      )
      .join("") +
    "</div>";
  h +=
    sec(TH("settings.region"), true) +
    '<div class="lbl set">' +
    TH("settings.mainCur") +
    '</div><button class="fieldbtn" data-act="pick-maincur" aria-label="' +
    TH("common.labelValue", {
      label: T("settings.mainCur"),
      value: S.settings.cur ? curLabel(S.settings.cur) : T("welcome.notChosen"),
    }) +
    '"><span>' +
    esc(S.settings.cur ? curLabel(S.settings.cur) : T("settings.choose")) +
    "</span>" +
    ic("down") +
    '</button><div class="lbl set">' +
    TH("settings.opensOn") +
    "</div>" +
    seg(
      "home-opens",
      S.settings.home,
      ["day", "month", "year"].map(k => [k, T("settings.opens." + k)]),
      T("settings.opensOn")
    ) +
    '<div class="lbl set">' +
    TH("settings.week") +
    "</div>" +
    seg(
      "week",
      String(S.settings.week),
      [1, 0, 6].map(d => [String(d), capFirst(weekdayName(d, "long"))]),
      T("settings.week")
    ) +
    '<div class="lbl set">' +
    TH("settings.clock") +
    "</div>" +
    seg(
      "clock",
      S.settings.clock,
      [
        ["24", T("settings.h24")],
        ["12", T("settings.h12")],
      ],
      T("settings.clock")
    ) +
    langRow();
  /* a setting's switch row: its name, a line under it, the switch; swRow puts one in a card of its own */
  const swLine = (act, key, hint, on) =>
    '<div class="setrow"><span class="mid"><div>' +
    TH(key) +
    '</div><div class="s" id="' +
    act +
    '-s">' +
    TH(hint) +
    "</div></span>" +
    '<button class="sw" role="switch" data-act="' +
    act +
    '" aria-describedby="' +
    act +
    '-s" aria-checked="' +
    on +
    '" aria-label="' +
    TH(key) +
    '"></button></div>';
  const swRow = (act, key, hint, on) => '<div class="list">' + swLine(act, key, hint, on) + "</div>";
  /* one card: Lock SimpleCapital and its Lock after (bridge.js, LOCK; only where the shell has it), then Hide balances
     (core.js, hidden()): two switches, each usable alone (docs/specs/app-lock.md) */
  h +=
    sec(TH("privacy.title"), true) +
    '<div class="list">' +
    (LOCK.has
      ? swLine("lock", "privacy.lock", LOCK.can ? "privacy.lockHint" : "privacy.lockNeedsScreen", LOCK.on) +
        (LOCK.on
          ? '<div class="setrow"><span class="mid"><div>' +
            TH("privacy.lockAfter") +
            "</div>" +
            seg(
              "lock-after",
              String(LOCK.after),
              [
                ["0", T("privacy.lockNow")],
                ["60", T("privacy.lock1m")],
                ["300", T("privacy.lock5m")],
              ],
              T("privacy.lockAfter")
            ) +
            "</span></div>"
          : "")
      : "") +
    swLine("hide-bal", "privacy.hide", "privacy.hideHint", S.settings.hide === true) +
    "</div>";
  const r = S.settings.remind,
    remRow = (k, act, title, sub, on, time) =>
      '<div class="setrow"><span class="mid"><div>' +
      esc(title) +
      '</div><div class="s">' +
      esc(sub) +
      '</div></span><button class="fieldbtn tbtn" data-act="pick-time" data-v="' +
      k +
      '"' +
      (on ? "" : " disabled") +
      "><span>" +
      esc(timeLabel(time)) +
      "</span>" +
      ic("schedule") +
      '</button><button class="sw" role="switch" data-act="' +
      act +
      '" aria-checked="' +
      on +
      '" aria-label="' +
      esc(title) +
      '"></button></div>';
  h +=
    sec(TH("settings.reminders"), true) +
    healthCard() +
    '<div class="list">' +
    remRow("nudge", "rem-daily", T("remind.nudge"), T("remind.nudgeHint"), r.daily, r.time) +
    remRow("check", "rem-check", T("remind.check"), T("remind.checkHint"), r.check, r.checkTime) +
    remRow("due", "rem-dues", T("remind.dues"), T("remind.duesHint"), r.dues, r.dueTime) +
    "</div>";
  /* whether search finds archived entries too (docs/specs/history-archive.md, C) */
  h +=
    sec(TH("common.history"), true) +
    swRow("search-arch", "settings.searchArch", "settings.searchArchHint", S.settings.searchArch === true);
  /* apresentação + categorias numa seção só (present.js): no círculo o organizador
     interativo é a prévia; nas outras modalidades a prévia viva vem antes dele */
  const hid = S.cats.filter(c => c.hidden);
  h +=
    sec(TH("pres.section")) +
    presSettingsHtml(
      seg,
      ringHTML(outCats(), { mode: "edit" }) +
        '<div class="gap"></div><button class="btn tonal" data-act="cat-new" data-v="out">' +
        ic("add") +
        TH("settings.addOutCat") +
        "</button>",
      catGrid("in") +
        (hid.length
          ? '<p class="hint" style="margin:14px 4px 8px">' +
            TH("settings.removedCats") +
            '</p><div class="chips">' +
            hid
              .map(
                c =>
                  '<button class="chip" data-act="cat-back" data-v="' +
                  esc(c.id) +
                  '">' +
                  emblem(c, "sm") +
                  '<span class="chn" dir="auto">' +
                  esc(catName(c)) +
                  "</span></button>"
              )
              .join("") +
            "</div>"
          : "")
    );
  /* teto de consumo (item 31): mesma configuração da folha de naturezas, e a
     folha completa (consumo de tudo, retornável saiu/voltou, transferência,
     posição e teto) abre daqui — na inicial esse bloco saiu p/ o círculo
     de categorias respirar (25/12/2026) */
  h +=
    sec("Consumo × retornável", true) +
    '<div class="list"><button class="btn tonal" data-act="nature-open" data-v="">Ver consumo, retornável, posição e teto</button></div>';
  const noData =
    !S.accounts.length && !S.txns.length && !S.loans.length && !(S.plans && S.plans.length) && !S.assets.length;
  /* with auto backup on, Back up now replaces Save backup */
  const autoOn = canBackup() && S.settings.backup.on;
  h +=
    sec(TH("settings.data"), true) +
    '<p class="muted small" style="margin:0 4px 12px">' +
    TH(autoOn ? "settings.dataAuto" : "settings.dataLocal") +
    "</p>" +
    autoBackupHtml() +
    (keptKeys().length
      ? '<div class="card"><h3>' +
        TH("data.kept.title") +
        '</h3><p class="muted small" style="margin:0">' +
        TH("data.kept.body") +
        "</p>" +
        '<div class="gap"></div><div class="row"><button class="btn tonal" data-act="kept-save">' +
        TH("common.saveFile") +
        "</button>" +
        '<button class="btn tonal" data-act="kept-del">' +
        TH("data.kept.delete") +
        '</button></div></div><div class="gap"></div>'
      : "") +
    (autoOn
      ? ""
      : '<button class="btn tonal" data-act="backup">' + TH("backup.save") + '</button><div class="gap"></div>') +
    (canRestore()
      ? '<button class="btn tonal" data-act="restore">' + TH("restore.btn") + "</button>"
      : '<label class="btn tonal" style="position:relative">' +
        TH("restore.btn") +
        '<input type="file" id="restore-file" accept=".json,application/json" class="vh"></label>') +
    '<div class="gap"></div>' +
    '<button class="btn tonal" data-act="export">' +
    TH("settings.export") +
    '</button><div class="gap"></div>' +
    '<button class="btn danger" data-act="wipe"' +
    (noData ? " disabled" : "") +
    ">" +
    TH("settings.wipe") +
    "</button>" +
    /* botão apagado diz o porquê (item 36) */
    (noData ? '<p class="muted small" style="margin:6px 4px 0">' + TH("settings.wipeNone") + "</p>" : "");
  const ver =
    window.Android && Android.getVersion
      ? (() => {
          try {
            return Android.getVersion();
          } catch (e) {
            return "";
          }
        })()
      : "";
  const upd = updateSettingsHtml();
  if (upd) h += sec(TH("update.title"), true) + upd;
  h +=
    sec(TH("settings.about"), true) +
    '<div class="card">' +
    '<div class="abouthead"><img class="aboutlogo" src="favicon.svg" alt="SimpleCapital" width="40" height="40"><div>' +
    "<h3>SimpleCapital" +
    (ver ? ' <span class="muted small">· ' + TH("settings.version", { version: ver }) + "</span>" : "") +
    "</h3>" +
    '<p class="muted small" style="margin:2px 0 0">' +
    TH("settings.tagline") +
    " · " +
    TH("settings.by", { name: "socrateslever1" }) +
    "</p></div></div>" +
    '<div class="gap"></div>' +
    '<div class="row">' +
    '<button class="btn" data-act="donate-open"><svg viewBox="0 -960 960 960" class="ic" aria-hidden="true"><path d="' +
    ICONS.local_cafe[0] +
    '"/></svg>' +
    TH("settings.support") +
    "</button></div></div>";
  return (
    '<div class="hpin">' +
    subBar(T("settings.title")) +
    "</div>" +
    h +
    (open === "fold" ? "</div></details>" : "</div>")
  );
}
/* Settings → Region → Language, where Android has a language setting for each app (13+): the language SimpleCapital shows,
   and the way to Android's screen to change it. Elsewhere SimpleCapital simply follows the phone's language. */
function langRow() {
  let on = false;
  try {
    on = !!(window.Android && Android.appLanguage && Android.appLanguage());
  } catch (e) {}
  if (!on) return "";
  return (
    '<div class="lbl set">' +
    TH("settings.language") +
    '</div><button class="fieldbtn" data-act="lang-open" aria-label="' +
    TH("common.labelValue", { label: T("settings.language"), value: T("lang.name") }) +
    '"><span>' +
    TH("lang.name") +
    "</span>" +
    ic("right") +
    "</button>"
  );
}
/* Settings → Reminders: the permissions Android was denied, one row each with Allow (only while a reminder or the
   daily backup is on). A row goes as soon as its permission is allowed (simplecapitalPerms / resume re-render). */
function healthCard() {
  const r = S.settings.remind,
    hh = (r.daily || r.check || r.dues || S.settings.backup.on) && reminderHealth();
  if (!hh) return "";
  const rows = permRows(hh).filter(([k]) => hh[k] === false);
  if (!rows.length) return "";
  return (
    '<section class="rhealth list"><div class="rh-head">' +
    '<svg viewBox="0 -960 960 960" aria-hidden="true"><path fill="currentColor" d="' +
    ICONS.warning[0] +
    '"/></svg>' +
    "<b>" +
    TH("perms.title") +
    "</b></div>" +
    rows.map(p => permRow(p, false)).join("") +
    "</section>"
  );
}
/* when the last automatic backup was written: "Today, 23:00" or "Mon 3 Aug, 23:00" */
function backupWhen(ms, inSentence) {
  const d = new Date(ms),
    day = iso(d);
  return T("backup.when", {
    day: inSentence ? dayLabel(day) : dayName(day), // inside a sentence a date, not a capitalised "Today"
    time: timeLabel(pad(d.getHours()) + ":" + pad(d.getMinutes())),
  });
}
/* Settings → Your data: the daily automatic backup into one file in a folder the user picked (Android only) */
function autoBackupHtml() {
  const bs = backupStatus();
  if (!bs) return "";
  const b = S.settings.backup,
    lost = b.on && !bs.usable, // on, but its folder isn't reachable (a new phone, a reinstall)
    sub = !b.on
      ? TH("backup.offHint")
      : lost
        ? TH("backup.lost")
        : bs.error
          ? esc(nativeErr(bs.error))
          : bs.last
            ? TH("backup.last", { when: backupWhen(bs.last) })
            : TH("backup.first", { time: timeLabel(b.time) });
  return (
    '<div class="list" id="bk"><div class="setrow"><span class="mid"><div>' +
    TH("backup.auto") +
    '</div><div class="s' +
    (b.on && (bs.error || lost) ? " err" : "") +
    '">' +
    sub +
    "</div></span>" +
    (b.on
      ? '<button class="fieldbtn tbtn" data-act="pick-time" data-v="backup"><span>' +
        esc(timeLabel(b.time)) +
        "</span>" +
        ic("schedule") +
        "</button>"
      : "") +
    '<button class="sw" role="switch" data-act="bk-auto" aria-checked="' +
    b.on +
    '" aria-label="' +
    TH("backup.auto") +
    '"></button></div>' +
    (b.on
      ? '<div class="setrow"><span class="mid"><div>' +
        BACKUP_FILE +
        '</div><div class="s">' +
        esc(bs.folder || T("backup.noFolder")) +
        '</div></span><button class="btn text" data-act="bk-folder">' +
        TH("common.change") +
        "</button></div>" +
        '<div class="setrow"><button class="btn text" data-act="bk-now">' +
        TH("backup.now") +
        "</button></div>"
      : "") +
    '</div><div class="gap"></div>'
  );
}
