/*
 * events.js — Event wiring: one click dispatcher for every [data-act] element, plus input / change / key handlers, the page
 * lock while a layer is open, and resize / return-to-app handling.
 */
"use strict";

/* A second tap right where a tap just closed a sheet or dialog (a double tap on Save), or swapped the sheet for another
   (Add category from the entry form, and back), would land on whatever is there now: such a tap is dropped. Keyboard
   and script clicks (detail 0) always go through. */
let ghostTap = null,
  tapLayers = 0, // layers open when the tap began
  sheetSwap = false; // this tap swapped the entry form for Add category / Add account, or back (txQuickAdd)
const layersUp = () => ["#sheet", "#sheet2", "#pop"].filter(id => $(id).innerHTML).length;
/* where the press of a tap began: a backdrop closes its layer only when the tap began on it too. A tap on a field can
   end on the backdrop when the layout moves under the finger (the calculator closing as the field takes the focus
   shrinks the sheet), and that must not close the form and lose what was typed */
let tapFrom = null;
["pointerdown", "mousedown"].forEach(t => document.addEventListener(t, ev => (tapFrom = ev.target), true));
/* detalhe do consumo da inicial aberto: tocar fora dele fecha suavemente
   (26/12/2026, "clicou fora some") — sem engolir o toque, o que foi
   tocado fora continua agindo normalmente */
document.addEventListener(
  "pointerdown",
  ev => {
    if (!SPEND_DETAIL_OPEN) return;
    const t = /** @type {Element} */ (ev.target);
    if (!(t instanceof Element) || !t.closest(".spendwrap.spendhome")) spendDetailSet(false);
  },
  true
);
document.addEventListener(
  "wheel",
  ev => {
    const bar = ev.target instanceof Element ? ev.target.closest(".sidetabs, .accstrip, .strip") : null;
    if (!bar || !ev.deltaY || bar.scrollWidth <= bar.clientWidth) return;
    bar.scrollLeft += ev.deltaY;
    ev.preventDefault();
  },
  { passive: false }
);
const bgTap = (ev, el) => ev.target === el && (!ev.detail || tapFrom === el);
document.addEventListener(
  "click",
  ev => {
    if (!ev.detail) return;
    const g = ghostTap;
    ghostTap = null;
    if (g && ev.timeStamp - g.t < 300 && Math.abs(ev.clientX - g.x) < 24 && Math.abs(ev.clientY - g.y) < 24) {
      ev.preventDefault();
      ev.stopImmediatePropagation();
      return;
    }
    tapLayers = layersUp();
    sheetSwap = false;
  },
  true
);
document.addEventListener(
  "click",
  /** @param {MouseEvent & {target: HTMLElement}} ev */ ev => {
    if (swallowClick) {
      swallowClick = false;
      ev.preventDefault();
      ev.stopPropagation();
      return;
    }
    const el = /** @type {HTMLButtonElement} */ (ev.target.closest("[data-act]"));
    if (!el) return;
    const act = el.dataset.act,
      v = el.dataset.v;
    if (act === "sheet-bg") {
      if (bgTap(ev, el)) requestCloseSheet(); // sujo pede confirmação (layers.js)
      return;
    }
    if (act === "sheet2-bg") {
      if (bgTap(ev, el)) requestCloseSheet2();
      return;
    }
    if (act === "pop-bg") {
      if (bgTap(ev, el)) closePop();
      return;
    }
    /* every tap clicks (the keypad's buttons already did, on touch-down; a time wheel ticks as its rows pass) */
    if (!el.closest(".calc, .wheel")) buzz("tap");
    switch (act) {
      case "update-panel":
        openUpdatePanel();
        break;
      case "bell-go":
        bellGo(v);
        break;
      case "update-install":
        updateInstall();
        break;
      case "update-retry":
        updateRetry();
        break;
      case "home":
        V.screen = "home";
        render();
        scrollTo(0, 0);
        break;
      case "go":
        closePop(); // the ⋮ menu (moreMenu)
        closeSheet();
        if (v === "history") openHistory();
        else {
          V.screen = v;
          render();
        }
        scrollTo(0, 0);
        break;
      case "tab":
        V.screen = v;
        FLIP = v;
        render();
        scrollTo(0, 0);
        break;
      case "side-tab":
        V.sideTab = v;
        render();
        break;
      case "card-sub":
        V.cardSub = v;
        render();
        break;
      case "capital-open":
        capitalPlanForm();
        break;
      case "capital-save":
        capitalSavePlan();
        break;
      case "capital-confirm":
        capitalConfirmDue(v);
        break;
      case "capital-toggle":
        withUndo("Planejamento atualizado", () => {
          const plan = S.plans.find(p => p.id === v);
          if (plan) plan.active = !plan.active;
        });
        break;
      case "capital-list":
        openCapitalListSheet();
        break;
      case "capital-del":
        withUndo("Planejamento excluído", () => {
          S.plans = S.plans.filter(p => p.id !== v);
        });
        break;
      case "spend-win": {
        /* na folha da conta, só a barra troca (o resto da folha fica) */
        if (el.closest("#sheet")) {
          S.settings.spendWin = spendWindowOf(v).key;
          save();
          const bar = /** @type {HTMLElement} */ (el.closest(".spendwrap"));
          if (bar) {
            bar.outerHTML = spendBarHtml(bar.dataset.spendbar);
            fitFigures($("#sheet"));
          }
          break;
        }
        /* inicial (26/12/2026): tocar num período faz o detalhe descer
           suavemente; tocar de novo no mesmo período fecha. Sem render()
           da home inteira — só o bloco troca, o círculo não pula. */
        const wasOpen = SPEND_DETAIL_OPEN,
          sameWin = spendWinKey() === spendWindowOf(v).key;
        S.settings.spendWin = spendWindowOf(v).key;
        save();
        const wrap = /** @type {HTMLElement} */ (el.closest(".spendwrap"));
        if (!wrap) {
          render();
          break;
        }
        if (wasOpen && sameWin) {
          spendDetailSet(false);
          break;
        }
        SPEND_DETAIL_OPEN = wasOpen; // já aberto: troca os valores no lugar; fechado: nasce fechado e desce
        wrap.outerHTML = spendBarHtml("");
        fitFigures($("#app"));
        if (!wasOpen) requestAnimationFrame(() => requestAnimationFrame(() => spendDetailSet(true)));
        break;
      }
      case "spend-note":
        /* o ≠ da barra de gasto: explica total dos chips x categorias da rosca */
        snack(el.getAttribute("aria-label") || "");
        break;
      case "nature-open":
        spendDetailSet(false);
        openNatureSheet(v || "");
        break;
      case "nature-win":
        S.settings.spendWin = spendWindowOf(v).key;
        save();
        openNatureSheet(F && F.natureAccount);
        break;
      case "cap-toggle":
        capToggle();
        break;
      case "cap-save":
        capSave(v || "");
        break;
      case "goal-new":
        goalForm("");
        break;
      case "goal-edit":
        goalForm(v);
        break;
      case "goal-save":
        goalSave();
        break;
      case "goal-del":
        goalDelete(v);
        break;
      case "goal-add":
        goalMoveForm(v, 1);
        break;
      case "goal-take":
        goalMoveForm(v, -1);
        break;
      case "goal-move-save":
        goalMoveSave();
        break;
      case "loan-flt":
        V.loanFlt = v;
        render();
        break;
      case "loan-group-toggle":
        V.loanGrpOpen = V.loanGrpOpen === v ? null : v;
        renderLoansPane();
        break;
      case "toggle-payable-history":
        V.showPayableHistory = !V.showPayableHistory;
        render();
        break;
      case "cf-payable-edit":
        sbPayableEdit(v);
        break;
      case "cf-payable-save":
        sbRevisePayable(v, "EDIT");
        break;
      case "cf-payable-cancel":
        sbRevisePayable(v, "CANCEL");
        break;
      case "toggle-cleared":
        V.showCleared = !V.showCleared;
        render();
        break;
      case "loan-new":
        if (v === "lend" && sbIsConnected()) sbOpenContractSheet();
        else loanForm(v);
        break;
      case "cf-mod":
        sbPickContractMod(v);
        break;
      case "cf-client-pick":
        sbPickContractClient(v);
        break;
      case "cf-contract-submit":
        sbSubmitContract();
        break;
      case "cf-recv-inst":
        sbPickReceiveInstallment(v);
        break;
      case "cf-recv-dest":
        sbPickReceiveDestination(v);
        break;
      case "loan-save":
        saveLoan();
        break;
      case "loan-open":
        PEEK = "loan:" + v; // tapped: its own figures show (core.js)
        loanOpen(v);
        break;
      case "loan-pay":
        payLoan();
        break;
      case "loandraw-edit":
        loanDrawEdit(v);
        break;
      case "loandraw-save":
        saveLoanDraw();
        break;
      case "ed-acc":
        F.editAcc = v;
        setPressed("ed-acc", v);
        formPreview();
        break;
      /* sair da ficha do empréstimo com pagamento digitado pede confirmação (guardNavigate, layers.js) */
      case "loanpay-del":
        guardNavigate(() => deleteLoanEntry(v));
        break;
      case "loan-writeoff":
        guardNavigate(writeOffLoan);
        break;
      case "loan-del":
        guardNavigate(deleteLoan);
        break;
      case "asset-edit":
        PEEK = v ? "asset:" + v : "";
        assetForm(v);
        break;
      case "pick-assetcur":
        curPicker(F.cur, c => {
          if (F && F.kind === "assetf") {
            F.cur = c;
            $("#f-cur span").textContent = c;
          }
        });
        break;
      case "asset-save":
        saveAsset();
        break;
      case "asset-del":
        deleteAsset();
        break;
      case "rem-daily":
        toggleReminder("daily");
        break;
      case "rem-dues":
        toggleReminder("dues");
        break;
      case "rem-check":
        toggleReminder("check");
        break;
      case "rem-fix":
        fixReminders(v);
        break;
      case "bk-auto":
        toggleAutoBackup();
        break;
      case "bk-folder":
        pickBackupFolder();
        break;
      case "bk-now":
        backupNow();
        break;
      case "restore":
        restoreStart();
        break;
      case "haptics":
        toggleHaptics();
        break;
      /* Lock SimpleCapital: Android's prompt first, the answer comes back through window.simplecapitalLock (onLockState) */
      case "lock":
        toggleLock();
        break;
      case "lock-after":
        setLockAfter(+v);
        break;
      /* Settings → Privacy → Hide balances: on or off, the balances start hidden; the widget follows at once */
      case "hide-bal":
        S.settings.hide = S.settings.hide !== true;
        SHOW_HIDDEN = false;
        commit();
        break;
      /* the eye in the top bar: the balances shown until SimpleCapital leaves the screen, or hidden again */
      case "eye":
        SHOW_HIDDEN = !SHOW_HIDDEN;
        render();
        break;
      case "more":
        moreMenu(el);
        break;
      case "sb-login":
        sbOpenSheet("login");
        break;
      case "sb-signup":
        sbOpenSheet("signup");
        break;
      case "sb-auth-toggle":
        sbOpenSheet(SB_AUTH_MODE === "signup" ? "login" : "signup");
        break;
      case "local-mode":
        localStorage.setItem("sc_use_local", "1");
        render();
        snack(T("capitalflow.localMode"));
        accForm();
        break;
      case "sb-login-submit":
        sbSubmitLogin();
        break;
      case "sb-logout":
        sbSignOut();
        break;
      case "ai-retry":
        aiLoad(true);
        break;
      case "ai-new":
        aiOpenCreate();
        break;
      case "ai-create-submit":
        aiSubmitCreate();
        break;
      case "ai-copy-prompt":
        aiCopyCreated("prompt");
        break;
      case "ai-copy-link":
        aiCopyCreated("link");
        break;
      case "ai-copy-schema":
        aiCopySchema();
        break;
      case "ai-revoke-ask":
        aiAskRevoke(v);
        break;
      case "ai-revoke-cancel":
        aiAskRevoke("");
        break;
      case "ai-revoke":
        aiRevoke(v);
        break;
      case "ai-decide":
        aiDecideAct(v);
        break;
      case "donate-open":
        sbOpenDonateSheet();
        break;
      case "dn-pick":
        sbPickDonate(v);
        break;
      case "dn-submit":
        sbSubmitDonate();
        break;
      case "cf-recv-open": {
        /* "cf-loan-<id>" or "cf-loan-<id>|<installmentId>" from the schedule list: preselect that installment */
        const sep = String(v || "").indexOf("|");
        if (sep > 0) sbOpenReceiveSheet(String(v).slice(0, sep), String(v).slice(sep + 1));
        else sbOpenReceiveSheet(v);
        break;
      }
      case "cf-pay-invoice-open":
        guardNavigate(() => sbOpenPayInvoiceSheet(v)); // saldo real digitado na ficha não se perde sem perguntar
        break;
      case "cf-stmt-tab":
        sbStmtPick(v);
        break;
      case "cf-pay-payable-open":
        guardNavigate(() => sbOpenPayPayableSheet(v)); // idem: digitado na ficha não se perde sem perguntar
        break;
      case "cf-pay-acc":
        sbPickPayAccount(v);
        break;
      case "cf-pay-cycle":
        sbPickPayCycle(v);
        break;
      case "cf-pay-submit":
        sbSubmitPay();
        break;
      case "cf-recv-submit":
        sbSubmitReceive();
        break;
      case "cf-recv-recover":
        sbRecoverReceipt(v);
        break;
      case "cf-offer-open":
        guardNavigate(() => sbOpenOfferSheet(v));
        break;
      case "cf-offer-submit":
        sbSubmitOffer(false);
        break;
      case "cf-offer-cancel":
        askDialog(
          "Cancelar condição?",
          "A cobrança volta às condições normais do contrato.",
          "Cancelar condição",
          () => sbSubmitOffer(true),
          { danger: true, cancel: T("common.back") }
        );
        break;
      case "cf-unify-open":
        guardNavigate(() => sbOpenUnifySheet(v));
        break;
      case "cf-unify-main":
        sbPickUnifyMain(v);
        break;
      case "cf-unify-mode":
        sbPickUnifyMode(v);
        break;
      case "cf-unify-submit":
        sbSubmitUnify();
        break;
      case "cf-extra-open":
        guardNavigate(() => sbOpenExtraTermSheet(v)); // pagamento digitado na ficha não se perde sem perguntar
        break;
      case "cf-extra-freeze":
        sbToggleExtraFreeze();
        break;
      case "cf-extra-submit":
        sbSubmitExtraTerm();
        break;
      case "cf-extra-cancel":
        sbCancelExtraTerm();
        break;
      case "cf-collect-wa":
        cfCollectWhats(v);
        break;
      case "cf-collect-portal":
        cfCollectPortal(v);
        break;
      case "cf-collect-receipt":
        guardNavigate(() => cfCollectReceipt(v)); // troca a folha: pagamento digitado não se perde sem perguntar
        break;
      case "cf-receipt-copy":
        cfReceiptCopy();
        break;
      case "cf-receipt-share":
        cfReceiptShare();
        break;
      case "cf-receipt-wa":
        cfReceiptWhats();
        break;
      /* Settings → History: search finds archived entries too (stored only when on) */
      case "search-arch":
        if (S.settings.searchArch === true) delete S.settings.searchArch;
        else S.settings.searchArch = true;
        save();
        render();
        break;
      case "donut-mode":
        cycleDonut();
        break;
      case "pres-view":
        S.settings.homeView = v;
        PRES_TOUCH_AT = Date.now();
        save();
        render();
        break;
      case "pres-rotate":
        S.settings.homeRotate = +v;
        PRES_TOUCH_AT = Date.now();
        save();
        render();
        break;
      case "period-open":
        periodDialog(V);
        break;
      case "pd-tab":
        PD.tab = v;
        PD.pick = null;
        pdRender();
        break;
      case "pd-mon":
        PD.month = shiftMonth(PD.month, +v);
        pdRender();
        break;
      case "pd-year":
        PD.year += +v;
        pdRender();
        break;
      case "pd-day":
        setPeriod({ period: "day", anchor: v });
        break;
      case "pd-rday":
        if (!PD.pick) {
          PD.pick = v;
          pdRender();
        } else applyRange(PD.pick, v);
        break;
      case "pd-month":
        setPeriod({ period: "month", anchor: v + "-01" });
        break;
      case "pd-years":
        PD.yEnd += +v;
        pdRender();
        break;
      case "pd-yr":
        setPeriod({ period: "year", anchor: v + "-01-01" });
        break;
      case "pd-today":
        setPeriod({ period: "day", anchor: today() }); // always today's figures, whichever tab is open
        break;
      case "pd-close":
        closePop();
        break;
      case "ask-ok": {
        const f = ASK;
        closePop();
        if (f) f();
        break;
      }
      case "cd":
        choiceTap(+v);
        break;
      case "ask-alt": {
        const f = ASK_ALT;
        closePop();
        if (f) f();
        break;
      }
      case "go-today":
        homePeriod();
        render();
        break;
      case "prev":
        shiftPeriod(-1);
        render();
        break;
      case "next":
        if (canNext()) {
          shiftPeriod(1);
          render();
        }
        break;
      case "cur-next": {
        const cs = currencies();
        V.cur = cs[(cs.indexOf(viewCur()) + 1) % cs.length];
        render();
        break;
      }
      case "close":
        requestCloseSheet();
        break;
      case "close2":
        requestCloseSheet2();
        break;
      case "undo":
        if (undoFn) {
          const f = undoFn;
          undoFn = null;
          if (f.keep) {
            // a change inside the open form (a name taken out of its suggestions): the form stays
            $("#snack").innerHTML = "";
            f();
            break;
          }
          /* what an open layer shows may be what Undo takes away: back to the screen first */
          closePop();
          BACKTO = null;
          const entries = !!$("#sheet #ent-list"); // the entries list was open when Undo was tapped
          closeSheet();
          f(entries);
        }
        break;
      case "bank-notif-review":
        BANK_NOTIF_RETURN = "check";
        BANK_NOTIF_AUTO = false;
        BANK_NOTIF_AUTO_KEYS = [];
        reviewBankNotifications();
        break;
      case "bank-notif-ignore-all":
        bankNotifIgnoreAll();
        break;
      case "bank-notif-auto-later":
        requestCloseSheet(); // dispensa do dia + conferência de saldos (closeSheet)
        break;
      case "bank-notif-inbox":
        openBankNotifInbox();
        break;
      case "bank-notif-link":
        bankNotifLink(Number(v));
        break;
      case "bank-notif-permission":
        if (window.Android && Android.openSetting) Android.openSetting("bank-notif");
        break;
      case "bank-notif-launch":
        bankNotifLaunch(Number(v));
        break;
      case "bank-notif-ignore":
        bankNotifIgnore(Number(v));
        break;
      case "bank-notif-client-pick": {
        const parts = String(v).split("|");
        if (parts[0] === "sheet" && F && F.notifItem) bankNotifReceiveClientItem(F.notifItem, parts.slice(1).join("|"));
        else bankNotifReceiveClient(Number(parts[0]), parts.slice(1).join("|"));
        break;
      }
      case "bank-notif-dir":
        if (F && F.notifItem && (v === "in") !== bankNotifIncome(F.notifItem)) bankNotifFlipDraft();
        break;
      case "bank-notif-class-invoice":
        if (F && F.notifItem) bankNotifPayInvoiceItem(F.notifItem, v);
        break;
      case "bank-notif-class-client":
        if (F && F.notifItem) bankNotifReceiveClientItem(F.notifItem);
        break;
      case "bank-notif-class-loan":
        if (F && F.notifItem) bankNotifLoanItem(F.notifItem);
        break;
      case "bank-notif-class-transfer":
        if (F && F.notifItem) bankNotifTransferItem(F.notifItem);
        break;
      case "bank-notif-auto-toggle":
        bankNotifToggleAuto();
        break;
      case "bank-notif-enable-all":
        bankNotifEnableInstalled(false);
        break;
      case "bank-notif-new-enable":
        bankNotifEnableInstalled(true);
        break;
      case "bank-notif-new-dismiss":
        bankNotifDismissNew();
        break;
      case "check-close":
        closeBalanceCheck(false);
        break;
      case "check-ok":
        closeBalanceCheck(true);
        break;
      case "balance-next":
        stepHomeBalance(1);
        break;
      case "entries":
        entriesSheet();
        break;
      case "summary":
        summarySheet();
        break;
      case "sm-mode":
        SM.mode = v;
        SM.sel = null;
        SM.open = null; // another tab shows other days: an opened row closes
        setPressed("sm-mode", v);
        smRender();
        break;
      case "sm-reflect": {
        /* trocar o período da reflexão sem perder o lugar na folha */
        const sc = el.closest(".p"),
          y = sc ? sc.scrollTop : 0;
        SM.reflect = reflectPeriodOf(v).key;
        smRender();
        if (sc) sc.scrollTop = y;
        break;
      }
      case "sm-nav":
        smNav(+v);
        break;
      case "sm-pick":
        SM.sel = +v;
        SM.open = null;
        smRender();
        break;
      case "sm-open":
        smOpen();
        break;
      case "sm-part":
        smToggle(v);
        break;
      case "sm-all":
        smAll(v);
        scrollTo(0, 0);
        break;
      case "add-out":
        txSheet(null, "expense");
        break;
      case "add-in":
        txSheet(null, "income");
        break;
      case "add-cat":
        txSheet(null, "expense", v);
        break;
      case "tx-open":
        openEntry(v);
        break;
      case "row-open":
        if (V.find && V.open !== v) recentSession(true); // an entry opened from a search: the search is kept
        rowToggle(el, v);
        break;
      case "search-open":
        openFind();
        break;
      case "find-back":
        findBack();
        break;
      case "find-clear":
        findClear();
        break;
      case "fs-pick":
        findPick(+v);
        break;
      case "rec-use":
        recentUse(+v);
        break;
      case "rec-del":
        recentDel(+v);
        break;
      case "rec-clear":
        recentClear();
        break;
      case "find-fix":
        findFix();
        break;
      case "f-showcats": {
        const g = $("#f-catgrid");
        g.hidden = !g.hidden;
        el.setAttribute("aria-expanded", String(!g.hidden));
        break;
      }
      case "f-cat":
        pickCat(v);
        break;
      case "f-cat-new":
        txQuickAdd("cat");
        break;
      case "f-acc-new":
        txQuickAdd("acc");
        break;
      case "f-acc":
        pickAccount(v);
        break;
      case "tx-save":
        saveTx();
        break;
      case "row-exp": {
        const row = el.closest(".tx");
        row.classList.toggle("open");
        el.setAttribute("aria-expanded", String(row.classList.contains("open")));
        break;
      }
      case "tx-del":
      case "tr-del": {
        if (el.closest(".txo")) {
          rowDelete(v);
          break;
        }
        const id = F.id;
        deleteAsk([id], arch => {
          const to = !BACKTO && rowsAround([id]); // from the entries sheet, openEntry() places it on its way back
          if (V.open === id) V.open = ""; // its row was opened: it doesn't come back opened (after Unarchive or Undo)
          closeSheet();
          withUndo(T(arch ? "entries.archived" : "common.deleted"), () =>
            arch ? archiveEntries([id], true) : deleteEntries([id])
          );
          if (to) landFocus(to);
        });
        break;
      }
      case "tr-new":
        trSheet();
        break;
      case "tr-from":
        trPickFrom(v);
        break;
      case "tr-to":
        F.to = v;
        clearFieldError($("#tr-to-box"));
        trSync();
        break;
      case "tr-swap": {
        const x = F.from;
        F.from = F.to;
        F.to = x;
        $("#f-toamt").value = "";
        trSync();
        break;
      }
      case "addon-add":
        addOnAdd(el.closest(".p") || document, v);
        break;
      case "addon-remove":
        addOnRemove(el.closest(".p") || document, v);
        break;
      case "tr-save":
        saveTr();
        break;
      case "adj-del": {
        const id = F.id;
        deleteAsk([id], arch => {
          closeSheet();
          withUndo(T(arch ? "entries.archived" : "fix.deleted"), () =>
            arch ? archiveEntries([id], true) : deleteEntries([id])
          );
        });
        break;
      }
      case "acc-open":
        if (el.closest("#sheet .check")) {
          BACKTO = { screen: V.screen, open: openBalanceCheck };
          CHECK_SHEET = false; // the confirmation remains unresolved while its account adjustment is open
        }
        PEEK = "acc:" + v;
        accOpen(v);
        break;
      case "fix-save":
        saveFix();
        break;
      case "fix-opt":
        fixOptToggle(el);
        break;
      case "hist-acc":
        guardNavigate(() => {
          // saldo real digitado no sheet da conta não se perde sem perguntar
          closeSheet();
          openHistory({ acc: v });
          scrollTo(0, 0);
        });
        break;
      case "acc-form":
        guardNavigate(() => {
          if (!v && !S.accounts.length && !sbIsConnected()) localStorage.setItem("sc_use_local", "1");
          accForm(v);
        });
        break;
      case "card-form":
        guardNavigate(() => {
          if (!S.accounts.length && !sbIsConnected()) localStorage.setItem("sc_use_local", "1");
          accForm("", null, "card");
        });
        break;
      case "f-type":
        pickType(v);
        break;
      case "type-new":
        typeDialog();
        break;
      case "nt-add":
        addType();
        break;
      case "col-new":
        hexDialog();
        break;
      case "hx-ok":
        useHex();
        break;
      case "f-icon":
        iconPicker(F.i, F.col, r => {
          if (r.i) {
            F.i = r.i;
            F.e = "";
          } else {
            F.i = "";
            F.e = r.e;
          }
          F.iSet = true;
          prevUpd();
        });
        break;
      case "ic-pick": {
        const f = ICPICK && ICPICK.onPick;
        closeSheet2();
        if (f) f({ i: v });
        break;
      }
      case "ic-emoji":
        $("#ic-emo-box").hidden = false;
        el.hidden = true;
        $("#ic-emo").focus();
        break;
      case "ic-emo-ok": {
        const e = $("#ic-emo").value.trim();
        if (!e) {
          fieldError($("#ic-emo"), T("icon.emoji"));
          return;
        }
        const f = ICPICK && ICPICK.onPick;
        closeSheet2();
        if (f) f({ e });
        break;
      }
      case "pick-date":
        datePicker(el);
        break;
      case "dp-mon":
        DP.month = shiftMonth(DP.month, +v);
        dpRender();
        break;
      case "dp-day":
      case "dp-set":
        dpSet(v);
        break;
      case "pick-time":
        pickTime(v);
        break;
      case "tp-row":
        wheelRow(v);
        break;
      case "tp-ok":
        timeOk();
        break;
      case "pick-acccur":
        curPicker(F.cur, c => {
          if (F && F.kind === "accf") {
            F.cur = c;
            $("#f-cur span").textContent = c;
          }
        });
        break;
      case "pick-maincur":
        pickMainCur();
        break;
      case "week":
        S.settings.week = +v;
        commit();
        break;
      case "clock":
        S.settings.clock = v === "12" ? "12" : "24";
        commit();
        break;
      case "home-opens":
        S.settings.home = ["month", "year"].includes(v) ? v : "day";
        homePeriod(); // Home shows it as soon as you go back
        commit();
        break;
      case "cur-pick": {
        const f = CURPICK;
        closeSheet2();
        if (f) f(v);
        break;
      }
      case "acc-save":
        saveAccount();
        break;
      case "acc-arch":
      case "acc-unarch": {
        const id = F.id,
          on = act === "acc-arch";
        guardNavigate(() => {
          closeSheet();
          setArchived(id, on);
        });
        break;
      }
      case "loan-reopen": {
        const id = F.id;
        guardNavigate(() => {
          closeSheet();
          reopenLoan(id);
        });
        break;
      }
      case "acc-del":
        deleteAccount();
        break;
      case "toggle-arch":
        V.showArchived = !V.showArchived;
        render();
        break;
      case "show-arch": // Home with every account archived: accounts live on Payable now
        V.screen = "liabs";
        V.showArchived = true;
        render();
        break;
      case "hp-open":
        periodDialog(HP);
        break;
      case "hp-all":
        histAllTime();
        render();
        histFocus(".hpl");
        break;
      case "hf-open":
        filtersSheet();
        break;
      case "hfs-acc":
      case "hfs-kind":
      case "hfs-sub":
      case "hfs-pick":
        if (!HFD || el.getAttribute("aria-disabled") === "true") break; // a dimmed option has nothing to leave
        if (act === "hfs-acc") Object.assign(HFD, { acc: v, from: "", to: "" });
        else if (act === "hfs-kind") Object.assign(HFD, { kind: v, cat: "", who: "", from: "", to: "" });
        else if (act === "hfs-sub") HFD[el.dataset.k] = v;
        else {
          Object.assign(HFD, hfSide(HFD, HFSIDE, v));
          closePop();
        }
        HFD = histNorm(HFD);
        hfsDraw();
        break;
      case "hfs-from":
      case "hfs-to":
        hfMenu(act === "hfs-from" ? "from" : "to", el);
        break;
      case "hfs-swap":
        if (HFD) HFD = histNorm({ ...HFD, from: HFD.to, to: HFD.from });
        hfsDraw();
        break;
      case "hfs-clear":
        HFD = { ...histBlank(), q: HFD.q, pay: HFD.pay, amt: HFD.amt }; // only the sheet's own choices; words, payee, amount stay
        hfsDraw();
        break;
      case "hfs-show":
        if (!HFD || el.disabled) break;
        HF = { ...HFD };
        closeSheet();
        render();
        break;
      case "hf-del": {
        const chipAt = [...document.querySelectorAll("#app .hchips .hchip")].indexOf(el);
        if (v === "acc")
          Object.assign(HF, { acc: "", from: "", to: "" }); // a side may be the account: both go with it
        else if (v === "from" || v === "to" || v === "pay" || v === "amt") HF[v] = "";
        else if (v === "kind") Object.assign(HF, { kind: "", cat: "", who: "", from: "", to: "" });
        else Object.assign(HF, { cat: "", who: "", from: "", to: "" });
        HF = histNorm(HF);
        findChipGone();
        render();
        histFocus(".hchip", chipAt);
        break;
      }
      case "hf-clear":
        findReset();
        histClear();
        render();
        histFocus(".hfbtn");
        break;
      case "sel-start":
        V.sel = new Set();
        render();
        landFocus(['[data-act="sel-cancel"]']); // the bar's button that ends the selection
        break;
      case "sel-cancel":
        selEnd();
        break;
      case "sel-toggle":
        if (V.sel.has(v)) V.sel.delete(v);
        else V.sel.add(v);
        if (!V.sel.size) selEnd();
        else selSync(el);
        break;
      case "sel-all": {
        const ids = selRows(histList()).map(t => t.id); // a fee goes with its entry; never an archived entry
        V.sel = ids.every(id => V.sel.has(id)) ? new Set() : new Set(ids);
        render();
        break;
      }
      /* archiving asks nothing and is never refused (it changes no balance or loan): the selection goes, with Undo */
      case "sel-arch": {
        if (!V.sel || !V.sel.size) return;
        const ids = [...V.sel],
          to = rowsAround(ids);
        withUndo(T("entries.archived"), () => {
          archiveEntries(ids, true);
          V.sel = null;
        });
        landFocus(to);
        break;
      }
      case "arch-open":
        archOpen();
        break;
      case "arch-back":
        archBack();
        break;
      /* Unarchive (an opened row on the Archived screen, or in search): the entry, with its add-on, is back in History; a
       search keeps listing it, now unmarked */
      case "unarchive": {
        const to = rowsAround([v]);
        withUndo(T("archive.back"), () => {
          archiveEntries([v], false);
          V.open = "";
        });
        landFocus(to);
        break;
      }
      case "sel-del": {
        if (!V.sel || !V.sel.size) return;
        const ids = [...V.sel];
        deleteAsk(ids, arch => {
          const no = !arch && loanBlock(ids); // archiving never changes a loan: only Delete can be refused
          if (no) {
            snack(no);
            return;
          }
          /* the rows that went (a deleted loan's payments go with it), archived or not: an add-on is in its entry (as
           Delete in an opened row counts them) */
          let n = 0;
          const to = rowsAround(ids);
          withUndo(
            () => (arch ? T("entries.archived") : T("history.deleted", { count: n })),
            () => {
              n = entryRows(S.txns).length;
              if (arch) archiveEntries(ids, true);
              else deleteEntries(ids);
              n -= entryRows(S.txns).length;
              V.sel = null;
            }
          );
          landFocus(to);
        });
        break;
      }
      case "theme":
        S.settings.theme = v;
        save();
        applyTheme();
        render();
        break;
      case "cat-edit":
        catForm(v);
        break;
      case "cat-new":
        if (!catsFull(v)) catForm(null, v);
        break;
      case "cat-back":
        restoreCat(v);
        break;
      case "f-col":
        F.col = v;
        F.cSet = true;
        setPressed("f-col", v);
        prevUpd();
        break;
      case "calc-toggle":
        calcToggle(v, el);
        break;
      case "calc-pos":
        calcTapCaret(v, el, ev.clientX, ev.clientY);
        break;
      case "calc-kbd":
        calcToKeyboard(v);
        break;
      case "calc-key":
        calcKey(v);
        break;
      case "name-hide":
        hideName(v.slice(0, v.indexOf(":")), v.slice(v.indexOf(":") + 1));
        break;
      case "f-payee-pick":
        pickPayee(v);
        break;
      case "f-parc-mode":
        parcMode(v);
        break;
      case "f-parc-kind":
        parcKind(v);
        break;
      case "f-parc-confirm":
        parcConfirmCurrent();
        break;
      case "f-person-pick": {
        const el2 = $("#f-person");
        if (el2) el2.value = (loan(v) || {}).person || "";
        F.merge = v;
        $("#f-person-sug").hidden = true;
        formPreview(); // the hint and the preview name the tab picked
        if (el2) el2.focus({ preventScroll: true }); // the chips are gone: back to the name, now filled in
        break;
      }
      case "cat-save":
        saveCat();
        break;
      case "cat-del":
        removeCat();
        break;
      case "export":
        exportCsv();
        break;
      case "kept-save": {
        /* one file at a time (the shell saves one at a time): the oldest copy first, gone once saved (the next one is
         offered then) */
        const k = keptKeys().sort()[0];
        saveOut("simplecapital-unreadable-" + today() + ".json", "application/json", localStorage.getItem(k), () => {
          try {
            localStorage.removeItem(k);
          } catch (e) {}
          render();
        });
        break;
      }
      case "lang-open":
        fixReminders("lang"); // Android's language setting for SimpleCapital
        break;
      case "kept-del":
        askDialog(
          T("data.kept.deleteQ"),
          T("data.kept.deleteBody"),
          T("common.delete"),
          () => {
            keptKeys().forEach(k => localStorage.removeItem(k));
            render();
          },
          { danger: true }
        );
        break;
      case "backup":
        saveBackup();
        break;
      case "wipe":
        wipeAll();
        break;
    }
  }
);
/* after the tap has been handled (this listener comes after the one above): did it close a layer? */
document.addEventListener("click", ev => {
  if (ev.detail && (layersUp() < tapLayers || sheetSwap)) ghostTap = { x: ev.clientX, y: ev.clientY, t: ev.timeStamp };
  tapLayers = 0;
  sheetSwap = false;
});
/* the calculator and the system keyboard never show together: a text field that isn't the calculator's own closes it */
document.addEventListener(
  "focusin",
  /** @param {FocusEvent & {target: HTMLElement}} ev */ ev => {
    const t = ev.target;
    if (CALC && t !== CALC.inp && t.matches && t.matches("input, textarea, select, [contenteditable]"))
      calcClose(CALC.id, calcToggleBtn(CALC.id));
  }
);
document.addEventListener(
  "input",
  /** @param {InputEvent & {target: HTMLInputElement}} ev */ ev => {
    const id = ev.target.id,
      op = ev.inputType === "insertText" && ev.target.dataset.fill && HINT_OPS[ev.data];
    clearFieldError(ev.target); // corrigir o campo apaga o destaque do erro
    /* an operator typed first starts from the hint's number (hintFill), else it stays as typed */
    if (op && ev.target.value === ev.data) {
      ev.target.value = "";
      if (!hintFill(ev.target, op)) ev.target.value = ev.data;
    }
    if (ev.target.matches('input[inputmode="decimal"]') && !ev.target.readOnly) formatAmountInput(ev.target, ev);
    if (F && F.kind === "tr" && ["f-amt", "f-toamt", "f-charge"].includes(id)) trPreview();
    else if (F && F.kind === "tx" && ["f-amt", "f-charge"].includes(id)) {
      txPreview();
      parcRecognize();
      parcSummarySync();
    } else if (
      F &&
      F.kind === "loan" &&
      ["f-amt", "f-charge", "f-extra", "ed-amt", "ed-charge", "ed-extra"].includes(id)
    )
      loanPreviews();
    else if (id === "f-actual") fixPreview();
    else if (id === "cur-q") curList(ev.target.value);
    else if (id === "ic-q") icList(ev.target.value);
    else if (id === "loan-q") {
      V.loanQ = ev.target.value;
      renderLoansPane();
    } else if (id && (id.endsWith("cap-day") || id.endsWith("cap-week"))) {
      const prefix = id.slice(0, id.length - (id.endsWith("cap-day") ? 7 : 8));
      const dayEl = /** @type {HTMLInputElement|null} */ (document.getElementById(prefix + "cap-day")),
        weekEl = /** @type {HTMLInputElement|null} */ (document.getElementById(prefix + "cap-week"));
      CAP_TYPED = { prefix, day: dayEl ? dayEl.value : "", week: weekEl ? weekEl.value : "" };
    } else if (id === "dn-val") sbUpdateDonateSum();
    else if (id && id.startsWith("rc-")) sbOnRecvChange(id, ev.target.value);
    else if (id && id.startsWith("of-")) sbOfferChange(id);
    else if (id && id.startsWith("pg-")) sbOnPayChange(id, ev.target.value);
    else if (id && id.startsWith("px-")) sbOnExtraChange(id, ev.target.value);
    else if (id && id.startsWith("cf-")) sbOnContractInput(id, ev.target.value);
    else if (id === "find-q") findInput(ev.target.value);
    else if (id === "hx-in") hexPreview();
    else if (id === "f-person" && F && F.kind === "loanf") {
      /* a name typed out in full that has an open tab (same kind and currency) adds to it, as picking it would: the
       hint says so, and changing the name undoes it */
      const name = curFold(ev.target.value.trim()), // any case, any script's (Turkish İrem / irem / IREM)
        cur = (acc(F.account) || {}).currency,
        same = name && cur ? personCandidates(F.lk, cur, ev.target.value).find(l => curFold(l.person) === name) : null;
      F.merge = same ? same.id : null;
      formPreview(); // the hint and the preview, which names the person
      personSuggest(ev.target.value);
    } else if (id === "f-payee" && F && F.kind === "tx") {
      payeeSuggest(ev.target.value);
      parcRecognize();
    } else if (id === "f-note" && F && F.kind === "tx") parcRecognize();
    else if ((id === "f-parc-n" || id === "f-parc-total") && F && F.parc) {
      F.parc.touched = true;
      F.parc.applied = false;
      if (id === "f-parc-n") F.parc.startConfirmed = true;
      const n = parseInt(($("#f-parc-n") || {}).value, 10),
        total = parseInt(($("#f-parc-total") || {}).value, 10);
      /* campo apagado invalida: salvar não usa o número antigo invisível */
      F.parc.n = Number.isInteger(n) ? n : 0;
      F.parc.total = Number.isInteger(total) ? total : 0;
      parcSummarySync();
    } else if (F && F.kind === "loanf" && ["f-amt", "f-charge", "f-extra"].includes(id)) formPreview();
  }
);
document.addEventListener(
  "change",
  /** @param {Event & {target: HTMLInputElement}} ev */ ev => {
    const id = ev.target.id;
    if (id === "restore-file") restoreFile(ev.target);
    else if (ev.target.tagName === "SELECT" && id && id.startsWith("rc-")) sbOnRecvChange(id, ev.target.value);
    else if (ev.target.tagName === "SELECT" && id && id.startsWith("of-")) sbOfferChange(id);
    else if (ev.target.tagName === "SELECT" && id && id.startsWith("cf-")) sbOnContractInput(id, ev.target.value);
  }
);
document.addEventListener(
  "keydown",
  /** @param {KeyboardEvent & {target: HTMLInputElement}} e */ e => {
    if (e.key === "Escape" && SPEND_DETAIL_OPEN && !layersUp()) spendDetailSet(false);
    else if (e.key === "Escape") goBack();
    else if (e.target.id === "f-hlevel" && /^(Arrow(Left|Right|Up|Down)|Home|End)$/.test(e.key)) {
      e.preventDefault();
      const n = S.settings.hapticLevel || 3;
      setHapticLevel(e.key === "Home" ? 1 : e.key === "End" ? 5 : n + (/Right|Up/.test(e.key) ? 1 : -1));
    } else if (e.target.classList && e.target.classList.contains("wcol") && /^Arrow(Up|Down)$/.test(e.key)) {
      e.preventDefault();
      wheelStep(e.target.id.slice(3), e.key === "ArrowUp" ? -1 : 1);
    } else if (e.key === "Enter" && (e.target.id === "nt-name" || e.target.id === "hx-in")) {
      e.preventDefault();
      (e.target.id === "nt-name" ? addType : useHex)();
    } else if (e.key === "Enter" && e.target.id === "find-q") {
      if (e.isComposing || e.keyCode === 229) return; // an IME is still composing: Enter is its own
      e.preventDefault();
      findSubmit();
    } else if (e.key === "Enter" && e.target.id === "cur-q") {
      const b = $('#curlist [data-act="cur-pick"]');
      if (b) {
        e.preventDefault();
        b.click();
      }
    } else if (e.key === "Enter" && e.target.id === "ic-emo") {
      e.preventDefault();
      $('#sheet2 [data-act="ic-emo-ok"]').click();
    } else if (e.key === "Enter" && F && e.target.tagName === "INPUT") {
      /* Enter saves the layer the field is in: in the second sheet (editing a loan entry, an emblem search) it never
       saves, or records a payment on, the sheet underneath */
      const two = !!e.target.closest("#sheet2");
      const map = {
        tx: "tx-save",
        tr: "tr-save",
        acc: "fix-save",
        accf: "acc-save",
        catf: "cat-save",
        loanf: "loan-save",
        loan: "loan-pay",
        assetf: "asset-save",
      };
      const act = two ? (F.kind === "loan" ? "loandraw-save" : "") : map[F.kind],
        b = act && $((two ? "#sheet2" : "#sheet") + ' [data-act="' + act + '"]');
      if (b) {
        e.preventDefault();
        b.click();
      }
    }
  }
);
/* while a sheet or dialog is up, the page behind it doesn't scroll (CSS locks only <html>: see html.lock) */
["#sheet", "#sheet2", "#pop"].forEach(id =>
  new MutationObserver(() => {
    const on = !!($("#sheet").innerHTML || $("#sheet2").innerHTML || $("#pop").innerHTML);
    document.documentElement.classList.toggle("lock", on);
    document.body.classList.toggle("lock", on);
    if (!document.querySelector(".calc:not([hidden])")) document.body.classList.remove("calcopen"); // its sheet went
    layerFocus();
  }).observe($(id), { childList: true })
);
/* Screen readers and keyboards stay in the top layer: what lies behind it is hidden from them (aria-hidden, and inert
   where the WebView knows it), focus moves into a layer as it opens and back to where it was when it closes */
const LAYERS = ["#app", "#nav", "#sheet", "#sheet2", "#pop"],
  focusBack = {};
function layerFocus() {
  let top = -1,
    back = /** @type {{el: HTMLElement, k: any} | null} */ (null);
  LAYERS.forEach((id, i) => {
    const el = $(id),
      on = i > 1 && !!el.innerHTML;
    if (on) top = i;
    if (on && !el.dataset.up) {
      el.dataset.up = "1";
      const a = document.activeElement;
      focusBack[id] = a && a !== document.body ? { el: a, k: focusKey(a) } : null;
      /* a layer opened later covers the message bar: its Undo goes with it, so a tap meant for the layer can't undo
         the last change (a layer opened by that same change, like the list a saved entry came from, keeps it) */
      if (undoFn && Date.now() - SNACK_AT > 300) hideSnack();
    } else if (!on && el.dataset.up) {
      delete el.dataset.up;
      back = focusBack[id] || back;
      focusBack[id] = null;
    }
  });
  LAYERS.forEach((id, i) => {
    const el = $(id),
      below = i < top;
    if (below) el.setAttribute("aria-hidden", "true");
    else el.removeAttribute("aria-hidden");
    el.inert = below;
  });
  const land = LAND; // a change took away what had the focus (landFocus)
  LAND = null;
  if (land && landNow(land)) return;
  /* once what lay behind is reachable again: back to where the focus was before the closed layer opened */
  /* (or to the control that replaced it: saving redraws the screen) */
  if (back && back.el.isConnected) back.el.focus({ preventScroll: true });
  else if (back) refocus(document, back.k);
  if (top < 0) {
    if (land && document.activeElement === document.body) landNow([], true); // never the page
    return;
  }
  const t = $(LAYERS[top]);
  if (t.contains(document.activeElement)) return;
  const d = t.querySelector('[role="dialog"], [role="alertdialog"]');
  if (d) {
    d.tabIndex = -1;
    d.focus({ preventScroll: true });
  }
}
/* the ring is laid out in px from the window: redo it when the width changes (not when an upright phone's keyboard
   opens), any screen when the layout changes (rail, two panes, a phone turned sideways), and on a sideways phone when
   the height comes back (a sheet's keyboard closed) */
let lastW = innerWidth,
  lastH = innerHeight;
const sizeClass = () => (phoneLand() ? 3 : innerWidth >= PANES_AT ? 2 : innerWidth >= RAIL_AT ? 1 : 0);
let lastC = sizeClass();
addEventListener("resize", () => {
  const c = sizeClass(),
    w = innerWidth !== lastW,
    hh = innerHeight !== lastH,
    crossed = c !== lastC;
  lastW = innerWidth;
  lastH = innerHeight;
  lastC = c;
  /* altura cheia só sem folha aberta: com folha, a mudança pode ser só o teclado (HOME_FULL_H, screens.js) */
  if (!$("#sheet").innerHTML && !$("#sheet2").innerHTML) HOME_FULL_H = innerHeight;
  if (LP) return;
  if (crossed || (w && (V.screen === "home" || V.screen === "settings"))) render();
  else if (hh && V.screen === "home" && (c === 3 || innerWidth < 600) && !$("#sheet").innerHTML) render();
  else if (pinLike()) histPinSet(); // a new height (search's keyboard): what History or Settings can keep pinned
  fitCal($("#dp") || $("#pd"));
  fitSmRows();
  smFitOpen();
  /* turned with the keypad open: it moved (below the form ↔ beside it), so the field is brought back into view */
  if (CALC && CALC.inp && CALC.inp.isConnected)
    setTimeout(() => {
      if (CALC && CALC.inp.isConnected) calcKeepFieldVisible(CALC.inp, $("#calc-" + CALC.id));
    }, 0);
});
/* SimpleCapital left the screen: balances the eye showed, or a tapped account, loan or asset showed in its own sheet (PEEK), are
   hidden again: on the screen, in an open account's or loan's sheet (drawn anew, with what was typed in it put back),
   in an account's or asset's form (a stored figure not changed yet is emptied: Save keeps it), in the entry and lend
   forms' lines, and in a row opened in a sheet (the entries list: closed); a dialog or the ⋮ menu closes (nothing
   saved is lost: a question is asked again by doing it again). With Hide balances off nothing is hidden: nothing
   changes (a sheet left open to check the bank app keeps what is typed). */
function hideAgain() {
  if (!S.settings.hide) {
    SHOW_HIDDEN = false;
    PEEK = "";
    return;
  }
  if (!SHOW_HIDDEN && !PEEK) return;
  SHOW_HIDDEN = false;
  PEEK = "";
  closePop();
  if ($("#sheet .txo")) {
    V.open = "";
    rowsClose($("#sheet"));
  }
  render();
  if (!$("#sheet").innerHTML || !F) return;
  if (F.kind === "acc" || F.kind === "loan") {
    const typed = [...$("#sheet").querySelectorAll("input[id]")]
      .filter(el => el.value !== el.defaultValue)
      .map(el => ({ id: el.id, v: el.value, open: !!el.closest(".aorow:not([hidden])") }));
    if (F.kind === "acc") accOpen(F.id);
    else loanOpen(F.id);
    typed.forEach(({ id, v, open }) => {
      const now = $("#sheet #" + id),
        row = now && now.closest(".aorow");
      if (!now || (row && row.hidden && !open)) return;
      if (row && row.hidden) addOnShow(row.closest(".aocard").parentElement, row.dataset.k, true); // a charge's row
      now.value = v;
      now.dispatchEvent(new Event("input", { bubbles: true }));
    });
  } else if (F.kind === "accf" || F.kind === "assetf") {
    const el = $(F.kind === "accf" ? "#f-open" : "#f-aval"),
      kept = F.id && (F.kind === "accf" ? acc(F.id).opening : (S.assets.find(x => x.id === F.id) || {}).value);
    if (el && el.value.trim() && typeof kept === "number" && evalAmt(el.value) === kept) {
      el.value = "";
      el.placeholder = HIDE_DOTS;
      F.keep = true;
      guardSyncField("#sheet", el.id);
    }
  } else if (F.kind === "tx" || F.kind === "tr") fixOptSync();
  else formPreview();
}
document.addEventListener("visibilitychange", () => {
  if (document.hidden) hideAgain();
  else catchUpToday();
});

/* checkboxes de bancos/apps monitorados (configuração da seção do radar):
   change, não click — o rótulo envolve a caixa */
document.addEventListener("change", ev => {
  const target = /** @type {HTMLInputElement} */ (ev.target);
  const box =
    target && target.closest
      ? /** @type {HTMLInputElement|null} */ (target.closest('[data-act-change="bank-notif-source"]'))
      : null;
  if (box) bankNotifToggleSource(box.dataset.v, box.checked);
});
