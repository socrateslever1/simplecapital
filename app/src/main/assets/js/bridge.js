/*
 * bridge.js — Talking to the Android shell (window.Android, see MainActivity.java): home-screen widget numbers,
 * reminders, notification actions, saving files, the recent searches, and the handlers behind the window.simplecapital* hooks.
 */
"use strict";

/* App lock (MainActivity.java, AppLock.java): kept by the shell on this phone only, never in S or backups. LOCK.has:
   the shell has it (absent in a browser and in older shells, where Settings leaves its rows out); on: the lock in
   force; after: Lock after, in seconds; can: the phone has a screen lock to unlock with. */
let LOCK = { has: false, on: false, after: 0, can: false };
/* Copies text using the Android shell's ClipboardManager when available (WebView often blocks
   navigator.clipboard.writeText), falling back to navigator.clipboard and execCommand("copy"). */
async function copyClipboard(text) {
  const value = String(text || "");
  if (!value) return false;
  try {
    if (window.Android && typeof Android.copyText === "function" && Android.copyText(value)) return true;
  } catch (e) {}
  try {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      await navigator.clipboard.writeText(value);
      return true;
    }
  } catch (e) {}
  try {
    const ta = document.createElement("textarea");
    ta.value = value;
    ta.setAttribute("readonly", "");
    ta.style.cssText = "position:fixed;top:-9999px;opacity:0";
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand && document.execCommand("copy");
    ta.remove();
    return !!ok;
  } catch (e) {
    return false;
  }
}
function readLock() {
  try {
    if (window.Android && Android.lockState) LOCK = Object.assign({ has: true }, JSON.parse(Android.lockState()));
  } catch (e) {}
}
/* What leaves SimpleCapital (the widget's balance, names and amounts in notifications) stays private while Hide balances or
   Lock SimpleCapital is on: someone holding the unlocked phone could read them without opening SimpleCapital. */
const privateOut = () => S.settings.hide === true || LOCK.on === true;
/* The shell's answer to the Lock SimpleCapital switch, after Android's prompt (or a cancel): Settings shows the state as it
   now is. Asked to lock on a phone without a screen lock, it says how to set one. */
let lockAsked = false;
function onLockState(o) {
  const asked = lockAsked;
  lockAsked = false;
  LOCK = Object.assign({ has: true }, o);
  if (asked && !LOCK.on && !LOCK.can) snack(T("privacy.lockNeedsScreen"));
  if (V.screen === "settings" && !$("#sheet").innerHTML && !$("#pop").innerHTML) render();
  syncWidget();
  syncReminders();
}
function toggleLock() {
  if (!(window.Android && Android.setLock)) return;
  /* no screen lock to unlock with: the phone's security settings, where one is set (back in SimpleCapital, onAppResume reads
     the state again) */
  if (!LOCK.on && !LOCK.can) return fixReminders("lock");
  lockAsked = !LOCK.on;
  try {
    Android.setLock(!LOCK.on);
  } catch (e) {}
}
function setLockAfter(sec) {
  LOCK.after = sec;
  try {
    Android.setLockAfter(sec);
  } catch (e) {}
  render();
}
/* home-screen widget: today's total balance (same number as the Home banner, main currency; dots while privateOut(),
   whatever the eye shows in SimpleCapital) and today's spending */
let lastWidget = "";
function syncWidget() {
  if (!(window.Android && Android.setWidget)) return;
  const act = activeAccounts(),
    cs = currencies(),
    t = today();
  let o = { date: t };
  if (act.length) {
    const cur = cs.includes(S.settings.cur) ? S.settings.cur : cs[0],
      b = balances();
    o = {
      date: t,
      balance: privateOut() ? HIDE_DOTS : money(balanceIn(cur, b), cur),
      ...(privateOut() ? { said: T("privacy.hiddenLabel") } : {}), // what TalkBack reads for the dots
      spent: money(spentOn(t, cur), cur),
      zero: money(0, cur),
    };
  }
  const j = JSON.stringify(o);
  if (j === lastWidget) return;
  lastWidget = j;
  try {
    Android.setWidget(j);
  } catch (e) {}
}
/* History search's recent searches, kept by the shell on this phone only (never in S, save(), localStorage, the shell's
   saved copy, backups or CSV); in memory where the shell lacks the methods (tests in a browser, older shells) */
let RECENT_MEM = [];
function recentLoad() {
  let a = RECENT_MEM;
  try {
    if (window.Android && Android.recentGet) a = JSON.parse(Android.recentGet() || "[]");
  } catch (e) {}
  return Array.isArray(a) ? a.filter(x => typeof x === "string" && x.trim()).slice(0, 5) : [];
}
function recentSave(list) {
  RECENT_MEM = list.slice();
  try {
    if (window.Android && Android.recentSet) Android.recentSet(JSON.stringify(list));
  } catch (e) {}
}
/* "HH:MM" → {h, m} for the shell's alarms */
const hmObj = t => ({ h: +t.slice(0, 2), m: +t.slice(3) });
/* the balance check's notification text: up to four accounts with their balances; while privateOut(), no names or
   figures */
function checkText() {
  if (privateOut()) return T("privacy.checkHidden");
  const act = activeAccounts(),
    b = balances();
  return (
    act
      .slice(0, 4)
      .map(a => a.name + " " + money(b[a.id], a.currency))
      .join(" · ") + (act.length > 4 ? " · …" : "")
  );
}
/* Sends the reminder settings to the shell (ReminderReceiver.java): the evening nudge, the balance check (skipped
   once the balances were confirmed today) and the loan / lending due days, each at its own time */
function syncReminders() {
  if (!(window.Android && Android.setReminders)) return;
  /* a +1 day tapped on a notification while the page was in the background: apply it first, or the old due date
     sent below would bring the reminder back */
  applyNativeActions();
  const r = S.settings.remind,
    now = today();
  /* the last day something was written: the day of its writing (an entry dated ahead counts on that day, never past
     today; an old one without a time on its date) */
  let maxTs = 0,
    maxDate = "";
  S.txns.forEach(t => {
    if (t.ts) maxTs = Math.max(maxTs, t.ts);
    else if (t.date > maxDate) maxDate = t.date;
  });
  const c = maxTs ? iso(new Date(maxTs)) : "",
    newest = c > maxDate ? c : maxDate,
    last = newest < now ? newest : now;
  /* an open tab with a payback day: on that day. One with none: monthly, on the day of the month the oldest money still
     out moved (the shell works out each next day, see MonthlyDue.java) */
  const dues =
    r.dues === false
      ? []
      : S.loans
          .map(l => ({ l, i: loanInfo(l) }))
          .filter(x => x.i.open && !x.i.extraActive) // prazo extra vigente: sem alerta de vencimento
          .map(({ l, i }) => {
            // none, or Lock SimpleCapital on (no names leave a locked notebook): the shell says "Someone" in the phone's language
            /* For CapitalFlow loans, resolve the name through the contract's
               clientId. The local loan name can be stale after a client
               rename, reassignment or contract unification. */
            const cfData =
                !LOCK.on && String(l.id).startsWith("cf-loan-") && typeof cfCollectData === "function"
                  ? cfCollectData(l.id)
                  : null,
              who = LOCK.on ? "" : (cfData && cfData.person) || displayPersonName(l.person) || "",
              hide = privateOut(); // what is owed stays off the notification, and so does the whole tab
            if (i.nextDue)
              return {
                id: l.id,
                date: i.nextDue,
                kind: l.kind,
                who,
                amount: hide ? HIDE_DOTS : money(i.dueAmt, i.cur),
                total: i.dueAmt < i.left && !hide ? money(i.left, i.cur) : "", // the whole tab, when more is out than is due
              };
            const out = i.draws.find(t => i.rem[t.id] > 0);
            return (
              out && {
                id: l.id,
                monthly: +out.date.slice(8),
                since: out.date,
                kind: l.kind,
                who,
                amount: hide ? HIDE_DOTS : money(i.left, i.cur),
              }
            );
          })
          .filter(Boolean);
  try {
    Android.setReminders(
      JSON.stringify({
        daily: Object.assign({ on: r.daily && activeAccounts().length > 0 }, hmObj(r.time)), // nothing to write in yet
        check: Object.assign({ on: r.check && activeAccounts().length > 0 }, hmObj(r.checkTime), {
          text: checkText(),
          checked: S.settings.lastCheck || "",
        }),
        duesAt: hmObj(r.dueTime),
        lastEntry: last,
        dues,
      })
    );
  } catch (e) {}
}
/* Settings switch for haptics on taps, drags and saves; turning it on gives one click to feel */
function toggleHaptics() {
  S.settings.haptics = S.settings.haptics === false;
  save();
  render();
  if (S.settings.haptics) buzz("tap");
}
/* Settings → Feel → Strength: moves the slider, saves the level and plays it — when the stop changes, or always with
   `force` (the first touch), so the finger feels every level it passes */
function setHapticLevel(v, force) {
  const n = Math.min(5, Math.max(1, Math.round(+v) || 3)),
    el = $("#f-hlevel");
  if (el) sliderShow(el, n);
  if (n === S.settings.hapticLevel && !force) return;
  S.settings.hapticLevel = n;
  save();
  buzz("tap");
}
/* Settings switch for the evening nudge ("daily"), the balance check ("check") or due-day reminders ("dues") */
function toggleReminder(k) {
  const r = S.settings.remind;
  r[k] = r[k] === false;
  save();
  syncReminders();
  render();
  if (r[k]) askNotify();
}
/* a time button in Settings: the wheel picker for that reminder (or the daily backup), then save and re-arm */
function pickTime(k) {
  const r = S.settings.remind,
    b = S.settings.backup,
    c = {
      nudge: [T("remind.nudgeAt"), r.time, v => (r.time = v)],
      check: [T("remind.checkAt"), r.checkTime, v => (r.checkTime = v)],
      due: [T("remind.duesAt"), r.dueTime, v => (r.dueTime = v)],
      backup: [T("backup.at"), b.time, v => (b.time = v)],
    }[k];
  if (!c) return;
  timePicker(c[0], c[1], v => {
    c[2](v);
    save();
    syncReminders();
    syncBackup();
    render();
  });
}
/* a reminder was switched on (or a due date set): Android's notification prompt, which the shell shows only while
   the permission is missing and Android still lets it ask. On first open, permsIntro() lists the permissions. */
function askNotify() {
  try {
    if (window.Android && Android.requestNotifications) Android.requestNotifications();
  } catch (e) {}
}
/* the permissions reminders need, shared by Settings' card and the first-open dialog: [kind] (texts perms.<kind>) */
const PERM_ROWS = [["notif"], ["battery"], ["exact"]];
/* the rows to offer: Android counts unrestricted battery as allowing alarms & reminders, so that row only shows on a
   phone where it's still off although battery is already allowed */
const permRows = h => PERM_ROWS.filter(([k]) => k !== "exact" || (h.battery !== false && h.exact === false));
/* one permission: Allow (the shell opens Android's prompt, popup or switch screen), or a quiet "Allowed" */
/** @param {string[]} row a row of PERM_ROWS: [kind, …] @param {boolean} ok */
function permRow([k], ok) {
  return (
    '<div class="setrow"><span class="mid"><div>' +
    TH("perms." + k) +
    '</div><div class="s">' +
    TH("perms." + k + "Why") +
    "</div></span>" +
    (ok
      ? '<span class="pok">' + ic("check") + TH("perms.allowed") + "</span>"
      : '<button class="btn tonal" data-act="rem-fix" data-v="' + k + '">' + TH("perms.allow") + "</button>") +
    "</div>"
  );
}
/* first open on this install (the shell remembers): one dialog listing the permissions, each with its own Allow, and
   Done. Nothing follows on its own; whatever stays denied waits in Settings → Reminders. Skipped when all's allowed.
   True when it showed. */
function permsIntro() {
  let first = false;
  try {
    first = !!(window.Android && Android.permsIntro && Android.permsIntro());
  } catch (e) {}
  const h = first && reminderHealth();
  if (!h || permRows(h).every(([k]) => h[k] !== false)) return false;
  $("#pop").innerHTML =
    '<div class="pop scrim" data-act="pop-bg"><div class="dialog" role="dialog" aria-modal="true" aria-label="' +
    TH("perms.title") +
    '">' +
    '<h3 class="dlg-t">' +
    TH("perms.title") +
    '</h3><p class="dlg-x">' +
    TH("perms.intro") +
    '</p><div id="pp-rows">' +
    permRows(h)
      .map(r => permRow(r, h[r[0]] !== false))
      .join("") +
    '</div><div class="dlg-act end"><button class="btn text" data-act="pd-close">' +
    TH("common.done") +
    "</button></div></div></div>";
  return true;
}
/* window.simplecapitalPerms / resume: a permission may have changed; the open dialog's rows and Settings' card follow at once
   (on Android, allowing unrestricted battery also allows alarms & reminders, so that row turns too) */
function onPerms() {
  const rows = $("#pp-rows"),
    h = rows && reminderHealth();
  if (h)
    rows.innerHTML = permRows(h)
      .map(r => permRow(r, h[r[0]] !== false))
      .join("");
  else if (V.screen === "settings" && !$("#sheet").innerHTML && !$("#pop").innerHTML) render();
}
/* +1 day / +1 week tapped on a notification while the app was closed */
function applyNativeActions() {
  if (!(window.Android && Android.takeActions)) return;
  let list = [];
  try {
    list = JSON.parse(Android.takeActions() || "[]");
  } catch (e) {}
  let changed = false;
  list.forEach(x => {
    const l = x && loan(x.id);
    if (x.type === "extend" && l && loanInfo(l).open) {
      extendLoan(l, +x.days || 1, /^\d{4}-\d{2}-\d{2}$/.test(x.on) && x.on <= today() ? x.on : "");
      changed = true;
    }
  });
  if (changed) {
    dropUndo(); // its snapshot is from before: Undo would take the new due date back
    save();
    render();
  }
}
/* ---- daily auto backup (BackupReceiver.java): the shell keeps a copy of S and writes it to the picked folder ---- */
/* the auto backup's file in the folder picked (BackupReceiver.NAME) */
const BACKUP_FILE = "SimpleCapital backup.json";
const canBackup = () => !!(window.Android && Android.setBackupData && Android.pickBackupFolder);
let mirrorT = 0;
/* after every save while auto backup is on, hand the shell the data (debounced: a drag saves many times) */
function mirrorSoon() {
  if (!S.settings.backup || !S.settings.backup.on || !canBackup()) return;
  clearTimeout(mirrorT);
  mirrorT = setTimeout(mirrorNow, 800);
}
/* going to the background (window.simplecapitalPause): hand over only data a save left waiting in the debounce */
function flushMirror() {
  if (mirrorT) mirrorNow();
}
function mirrorNow() {
  clearTimeout(mirrorT);
  mirrorT = 0;
  if (!S.settings.backup.on || !canBackup() || unreadable) return;
  try {
    Android.setBackupData(savedJson || JSON.stringify(S)); // what save() just stored (stringified once)
  } catch (e) {}
}
/* the daily alarm: on/off and its time; not while the saved data couldn't be read (the notebook in use is a blank
   stand-in, whose "off" would make the shell drop its copy of the real one) */
function syncBackup() {
  if (!canBackup() || unreadable) return;
  try {
    Android.setBackup(JSON.stringify(Object.assign({ on: S.settings.backup.on }, hmObj(S.settings.backup.time))));
  } catch (e) {}
}
/* a problem the shell reports as a code (no_folder, not_backup, …: BackupReceiver.E_*, MainActivity), said in SimpleCapital's
   language; a sentence an older SimpleCapital stored, or one the page made, is shown as it is */
const nativeErr = x =>
  /^[a-z_]+$/.test(x) && i18nGet("native.err." + x) != null
    ? T("native.err." + x, { file: x === "saved_temp" ? "SimpleCapital backup (new).json" : BACKUP_FILE })
    : String(x);
/* {on, folder, usable, last, error} from the shell (usable: SimpleCapital can still write there), or null in a browser */
function backupStatus() {
  if (!canBackup()) return null;
  try {
    return JSON.parse(Android.backupStatus() || "{}");
  } catch (e) {
    return {};
  }
}
/* The Auto backup switch. Off keeps the folder; on reuses it while SimpleCapital can still write there. Only the first time,
   or once that permission is gone, asks for a folder (the answer comes back in onFolderPicked); "Change" picks
   another one any time. Switching on only schedules it: the first backup comes at the set time (save() hands the
   data over, debounced), so the tap stays instant; Back up now is the one immediate write. */
function toggleAutoBackup() {
  if (S.settings.backup.on) {
    S.settings.backup.on = false;
    save();
    syncBackup();
    render();
    return;
  }
  const bs = backupStatus();
  if (!bs || !bs.folder || !bs.usable) return pickBackupFolder();
  if (!bs.last) return folderCheck(); // nothing of this install's in that folder yet: what's there is asked about
  backupOn();
}
function backupOn() {
  S.settings.backup.on = true;
  save();
  syncBackup();
  if (V.screen === "settings") render();
  snack(T("backup.on", { time: timeLabel(S.settings.backup.time) }));
}
function pickBackupFolder() {
  try {
    Android.pickBackupFolder();
  } catch (e) {}
}
/* window.simplecapitalFolder: null = cancelled (nothing changes), "" = folder saved, else what went wrong */
function onFolderPicked(err) {
  if (err == null) return;
  if (err) return snack(nativeErr(err));
  // the same folder picked again: its backup is this install's own (the shell keeps `last` only then), nothing to ask
  if ((backupStatus() || {}).last > 0) return backupOn();
  folderCheck();
}
/* Before auto backup first writes into a folder: a SimpleCapital backup already there (after a reinstall, from another phone,
   or SimpleCapital Dev's) is never written over unasked, nor one that can't be read; only an empty folder goes straight on */
function folderCheck() {
  readAutoBackup(r => {
    if (r.none) return backupOn();
    // the shell already writes to the new folder on schedule: until Restore or Overwrite, auto backup is off
    if (S.settings.backup.on) {
      S.settings.backup.on = false;
      save();
      syncBackup();
      if (V.screen === "settings") render();
    }
    const over = { role: "destroy", label: T("backup.overwrite"), run: backupOn };
    const plan = typeof r.text === "string" ? restorePlan(r.text) : { err: 1 };
    if (!plan.err)
      return choiceDialog(T("backup.found.title"), T("backup.found.body"), [
        {
          role: "keep",
          label: T("restore.ok"),
          run: () => plan.run(backupOn),
          confirm: { title: T("restore.q"), text: restoreBody(plan, r.when) },
        },
        {
          ...over,
          confirm: { title: T("backup.found.overwriteQ"), text: T("backup.found.overwriteBody") },
        },
        { role: "out", label: T("common.cancel") },
      ]);
    choiceDialog(T("backup.badFile.title"), r.error ? nativeErr(r.error) : T("backup.badFile.cantRead"), [
      { role: "main", label: T("backup.badFile.other"), run: pickBackupFolder },
      {
        ...over,
        confirm: { title: T("backup.found.overwriteQ"), text: T("backup.badFile.overwriteBody") },
      },
      { role: "out", label: T("common.cancel") },
    ]);
  });
}
/* Answers from the shell's own threads (a slow folder can't freeze the page), each matched to its request by number,
   so two in a row never trade answers */
let shellAsks = Date.now() % 1e9; // per page: an answer to the page before a recreate never matches (fits Java's int)
const shellThen = {};
function askShell(call, then, fail) {
  const id = ++shellAsks;
  shellThen[id] = then;
  try {
    call(id);
  } catch (e) {
    fail(id);
  }
}
function shellAnswer(id, v) {
  const then = shellThen[id];
  delete shellThen[id];
  if (then) then(v);
}
/* the auto backup's file (window.simplecapitalAutoBackup): `then` gets {text, when}, or {error}, with none: true when
   the folder holds no backup */
function readAutoBackup(then) {
  askShell(
    id => Android.readAutoBackup(id),
    then,
    id => onAutoBackup({ error: T("backup.unavailable") }, id)
  );
}
function onAutoBackup(r, id) {
  shellAnswer(id, r && typeof r === "object" ? r : {});
}
/* "Back up now": the shell writes the latest save into the auto backup's folder (window.simplecapitalBackedUp); `then` gets
   the problem, "" when done */
function backupNow(then) {
  mirrorNow();
  snack(T("backup.running"));
  askShell(
    id => Android.backupNow(id),
    then,
    id => onBackedUp(T("backup.unavailable"), id)
  );
}
function onBackedUp(err, id) {
  if (V.screen === "settings") render();
  snack(err ? nativeErr(err) : T("backup.done"));
  shellAnswer(id, err || "");
}
/* ---- what may keep reminders from arriving on time (Settings → Reminders shows a card with the fixes) ---- */
function reminderHealth() {
  if (!(window.Android && Android.reminderHealth)) return null;
  try {
    return JSON.parse(Android.reminderHealth());
  } catch (e) {
    return null;
  }
}
/* an Allow button on the permissions card; "notif": the shell shows Android's prompt while it still can, else the
   settings page; "exact": the Alarms & reminders switch; "battery": Android's battery popup; "lang": Android's
   language setting for SimpleCapital (Settings → Region); and "lock": the phone's security settings (Lock SimpleCapital) */
function fixReminders(kind) {
  try {
    Android.openSetting(kind);
  } catch (e) {}
}
/* the first-open permissions dialog stays up when SimpleCapital was first opened from the widget (it shows once per install) */
const keepPermsUp = () => {
  if (!$("#pp-rows")) closePop();
};
/* "add:out|in|tr" from the widget's quick add, "loan:<id>[:pay|:due]" from a reminder, "check" from the balance check,
   "backup" from a failed auto backup (window.simplecapitalOpen) */
function openFromNative(s) {
  const [k, id, pay] = String(s || "").split(":");
  if (k === "updates") {
    closeSheet();
    openUpdatePanel();
    return;
  }
  if (k === "add") {
    /* from the widget's quick add: today, on Home */
    applyNativeActions();
    keepPermsUp();
    BACKTO = null;
    closeSheet();
    V.screen = "home";
    V.period = "day";
    V.anchor = today();
    render();
    if (!activeAccounts().length) return;
    if (id === "out") txSheet(null, "expense");
    else if (id === "in") txSheet(null, "income");
    else if (id === "tr") trSheet();
    return;
  }
  if (k === "check" || k === "backup") {
    applyNativeActions();
    keepPermsUp();
    BACKTO = null;
    /* A notification is an explicit request to inspect balances. Do not let closing an already-open reminder
       mark that same request as deferred before the new sheet is shown. */
    if (k === "check") CHECK_SHEET = false;
    closeSheet();
    if (k === "check") {
      checkAsked = today(); // the notification was tapped: the card shows even before the check time
      V.screen = "home";
      V.period = "day";
      V.anchor = today();
    } else V.screen = "settings";
    render();
    if (k === "check") maybeOpenBalanceCheck();
    else {
      const el = $("#bk");
      if (el) el.scrollIntoView({ block: "center" });
    }
    return;
  }
  if (k !== "loan" || !loan(id)) return;
  applyNativeActions();
  keepPermsUp();
  closeSheet();
  loanOpen(id, pay === "pay");
  /* "Set a due date" on a monthly reminder: the payback day's picker, open */
  const due = pay === "due" && $("#f-due2");
  if (due) due.click();
}
/* the app came back to the foreground (window.simplecapitalResume) */
function onAppResume() {
  OPENING_INTERRUPTION = ""; // nova abertura: uma interrupção de novo, com as proteções de dispensa do dia
  readLock(); // the phone's screen lock may have been set or removed meanwhile (Settings redraws in onPerms below)
  applyNativeActions();
  /* Returning from CapitalFlow must pull its authoritative snapshot now. The
     WebView focus/visibility events are not guaranteed when Android resumes
     this activity, so waiting for the five-minute timer leaves new bank
     operations missing from the Home totals. */
  try {
    if (typeof sbPullWallet === "function" && typeof sbLoadSession === "function" && sbLoadSession()?.access_token)
      sbPullWallet({ silent: true }).then(() => maybeOpenHomeSheets());
  } catch (e) {}
  syncWidget();
  catchUpToday();
  syncReminders();
  onPerms(); // permissions may have changed in Android's settings
  updateRefresh(); // an update may have downloaded, or install permission been granted
  if (V.screen === "home" && !$("#sheet").innerHTML && !$("#pop").innerHTML) maybeOpenHomeSheets();
  backupNudge();
}
/* a file through Android's save dialog; `then` runs once it is saved (onFileSaved) */
function saveOut(name, mime, text, then) {
  const bridged = !!(window.Android && Android.saveFile);
  AFTER_SAVE = bridged ? then || null : null;
  if (bridged) Android.saveFile(name, mime, text);
  else snack(T("data.noSaving"));
}
/* Android back / Escape: closes the top layer first (a dialog, then the keypad of the sheet on top, then that sheet),
   then a selection, then the Archived screen goes back to History and another screen goes Home. False when there is
   nothing left to close (then the app closes). */
function goBack() {
  if ($("#pop").innerHTML) {
    closePop();
    return true;
  }
  if (CALC) {
    const top = $("#sheet2").innerHTML ? $("#sheet2") : $("#sheet");
    if (CALC.inp && CALC.inp.isConnected) {
      if (top.contains(CALC.inp)) {
        calcClose(CALC.id, calcToggleBtn(CALC.id));
        return true;
      }
    } else {
      stopRepeat(); // its sheet closed while it was open: forget it and go on
      CALC = null;
    }
  }
  if ($("#sheet2").innerHTML) {
    requestCloseSheet2(); // sujo: pergunta antes de descartar (o diálogo aberto, o próximo voltar só o fecha)
    return true;
  }
  if ($("#sheet").innerHTML) {
    requestCloseSheet();
    return true;
  }
  if (V.sel) {
    selEnd();
    return true;
  }
  if (V.find) {
    if (!findUndo()) findBack(); // a suggestion tapped is undone first, then search mode ends
    return true;
  }
  if (V.screen === "archive") {
    archBack();
    return true;
  }
  if (V.screen !== "home") {
    V.screen = "home";
    render();
    return true;
  }
  /* root: Back asks before leaving (only here — every window above closed first) */
  if (window.Android && Android.exitApp) {
    askDialog(T("common.exitQ"), "", T("common.exit"), () => Android.exitApp(), { cancel: T("common.cancel") });
    return true;
  }
  return false;
}
/* result of Android.saveFile (window.simplecapitalSaved) */
function onFileSaved(ok) {
  if (SAVING_BACKUP && ok) {
    S.settings.savedBackup = Date.now(); // Delete all data then knows a backup exists
    save();
  }
  SAVING_BACKUP = false;
  const then = AFTER_SAVE;
  AFTER_SAVE = null;
  /* what waited on the file (Delete all data) goes on only once it landed */
  snack(T(ok ? "data.fileSaved" : then ? "data.notSavedKept" : "data.notSaved"));
  if (then && ok) then();
}
/* Auto backup is off but there's something worth keeping (3+ entries): now and then (at start or on return, at most
   once a week, never over another dialog or sheet) suggest turning it on. "Turn on" is the Settings switch. */
function backupNudge() {
  const s = S.settings,
    bs = canBackup() && s.backup.on ? backupStatus() : null,
    lost = !!bs && !bs.usable; // on, but the folder isn't reachable (moved to a new phone, reinstalled)
  if (!canBackup() || (s.backup.on && !lost) || (!lost && S.txns.length < 3)) return;
  if ($("#pop").innerHTML || $("#sheet").innerHTML || (s.backupAsk && s.backupAsk > addDays(today(), -7))) return;
  s.backupAsk = today();
  save();
  if (lost)
    askDialog(T("backup.lostAsk.title"), T("backup.lostAsk.body"), T("backup.lostAsk.ok"), pickBackupFolder, {
      cancel: T("common.notNow"),
    });
  else
    askDialog(T("backup.nudge.title"), T("backup.nudge.body"), T("backup.nudge.ok"), toggleAutoBackup, {
      cancel: T("common.notNow"),
    });
}

/* Automatic updates (UpdateJob.java): the shell checks on opening and every 12 hours, downloads a newer
   build by itself after verifying package, signature and hash, and notifies; installing always ends on
   Android's own confirmation screen. The same card shows in the bell panel (with the app's other events) and in
   Settings → About. */
function updateStatus() {
  try {
    if (window.Android && Android.updateStatus) return JSON.parse(Android.updateStatus());
  } catch (e) {}
  return null;
}
/* The bell (app bar, Android shell): everything that waits on the user, not only updates — parity with the
   CapitalFlow bell (hooks/useAppNotifications.ts): installments two days ahead, due today or overdue, and card
   bills due within three days or overdue; plus SimpleCapital's own events: notification suggestions still to review
   (the radar, last 7 days), today's balance check, planned entries to confirm and an automatic backup that can't
   run. Worked out from what the page already holds on each render (never stored, nothing sent anywhere); the
   2-second update poll only repaints the badge. */
const BELL_LOAN_DAYS = 2,
  BELL_INVOICE_DAYS = 3,
  BELL_RADAR_MS = 7 * 24 * 60 * 60 * 1000,
  BELL_DISMISS_KEY = "sc_bell_dismissed_v1";
let BELL_EVENTS = [];
const bellDays = (date, ref) => Math.round((+parseISO(date) - +parseISO(ref || today())) / 86400000);
function bellDismissedMap() {
  try {
    const raw = localStorage.getItem(BELL_DISMISS_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : {};
  } catch (e) {
    return {};
  }
}
function bellSaveDismissed(map) {
  try {
    const keys = Object.keys(map);
    if (keys.length > 120) keys.slice(0, keys.length - 120).forEach(k => delete map[k]);
    localStorage.setItem(BELL_DISMISS_KEY, JSON.stringify(map));
  } catch (e) {}
}
/* [{key, sig, icon, title, line, warn, rank, days}], most urgent first */
function bellEvents() {
  const out = [];
  const dismissed = bellDismissedMap();
  const add = (rank, days, key, sig, icon, title, line, warn) => {
    if (dismissed[key] === sig) return;
    out.push({ rank, days, key, sig, icon, title, line, warn });
  };
  const manaus = typeof cfTodayManaus === "function" ? cfTodayManaus() : today();
  S.loans.forEach(l => {
    const i = loanInfo(l);
    if (!i.open || i.extraActive || !i.nextDue) return; // prazo extra vigente: sem alerta, como nos lembretes
    const isCf = String(l.id).startsWith("cf-loan-");
    const d = bellDays(i.nextDue, isCf ? manaus : today());
    if (d > BELL_LOAN_DAYS) return;
    const lend = l.kind === "lend",
      cfData = isCf && typeof cfCollectData === "function" ? cfCollectData(l.id) : null,
      who = (cfData && cfData.person) || loanWho(l),
      amount = hideFig(money(i.dueAmt > 0 ? i.dueAmt : i.left, i.cur), "loan:" + l.id),
      line = [who, amount].concat(d < 0 ? [T("loan.daysLate", { count: -d })] : []).join(" · ");
    const title =
      d < 0
        ? T(lend ? "bell.lendLate" : "bell.payLate")
        : d === 0
          ? T(lend ? "bell.lendToday" : "bell.payToday")
          : lend
            ? T("bell.lendSoon", { count: d })
            : T("bell.paySoon", { count: d });
    const stage = d < 0 ? "late" : d === 0 ? "today" : "soon";
    add(d < 0 ? 0 : d === 0 ? 1 : 2, d, "loan:" + l.id, i.nextDue + "|" + stage, "event", title, line, d <= 0);
  });
  const meta = typeof sbLoadCardMeta === "function" ? sbLoadCardMeta() : {};
  activeAccounts()
    .filter(a => a.type === "card")
    .forEach(a => {
      const inv = meta[a.id] && meta[a.id].invoice;
      if (!inv || !(inv.amount > 0) || !inv.dueDate) return;
      const attempt =
        typeof sbPayAttemptFor === "function"
          ? sbPayAttemptFor("invoice", String(a.id).slice("cf-card-".length), inv.dueMonth)
          : null;
      if (attempt && attempt.state === "paid") return; // paga aqui, esperando a sincronização
      const d = bellDays(inv.dueDate, String(a.id).startsWith("cf-card-") ? manaus : today());
      if (d > BELL_INVOICE_DAYS) return;
      const title = d < 0 ? T("bell.invLate") : d === 0 ? T("bell.invToday") : T("bell.invSoon", { count: d }),
        line = a.name + " · " + hideFig(money(inv.amount, a.currency), "acc:" + a.id);
      const stage = d < 0 ? "late" : d === 0 ? "today" : "soon";
      add(d < 0 ? 0 : d === 0 ? 1 : 2, d, "card:" + a.id, inv.dueDate + "|" + stage, "card", title, line, d <= 0);
    });
  const hist = bankNotifHistory(),
    selected = bankNotifSourcesSelected(),
    since = Date.now() - BELL_RADAR_MS,
    radar = Object.entries(hist).filter(
      ([key, e]) =>
        e &&
        e.item &&
        selected.includes(e.item.bank) &&
        bankNotifBrand(e.item) &&
        (Number(e.item.at) || 0) >= since &&
        !bankNotifHandledInfo(key)
    ).length;
  if (radar)
    add(3, 0, "radar", String(radar), "list", T("bell.radar", { count: radar }), T("bankNotif.inboxTitle"), false);
  if (checkDue() && checkRows(balances()).length)
    add(4, 0, "check", today(), "checklist", T("remind.check"), T("bell.checkLine"), false);
  const planned = capitalPendingCount();
  if (planned)
    add(
      5,
      0,
      "planned",
      today() + "|" + planned,
      "schedule",
      T("bell.planned", { count: planned }),
      T("assets.planning"),
      false
    );
  const bs = canBackup() && S.settings.backup.on ? backupStatus() : null;
  if (bs && !bs.usable) add(6, 0, "backup", "lost", "history", T("backup.lostAsk.title"), T("backup.lost"), true);
  else if (bs && bs.error)
    add(6, 0, "backup", "err:" + bs.error, "history", T("bell.backupFail"), nativeErr(bs.error), true);
  return out.sort((x, y) => x.rank - y.rank || x.days - y.days);
}
/* the update counts as an event from detection until it is installed (every visible error included) */
const updateLit = state =>
  !!state &&
  (["available", "downloading", "verifying", "ready", "permission", "signature", "error"].includes(state.stage) ||
    ((state.stage === "checking" || state.stage === "unavailable") && !!state.version));
/* on each render: the events again, then the badge */
function updateBell() {
  if (!updateStatus() || !$("#app .appbar")) return;
  BELL_EVENTS = bellEvents();
  bellPaint();
}
function bellPaint() {
  const state = updateStatus();
  const bar = $("#app .appbar");
  if (!state || !bar) return;
  let bell = bar.querySelector(".update-bell");
  if (!bell) {
    bell = document.createElement("button");
    bell.className = "icon update-bell";
    bell.setAttribute("data-act", "update-panel");
    bell.innerHTML =
      '<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21h4"/></svg><span class="update-dot" hidden></span>';
    bar.appendChild(bell);
  }
  /* the bell lights at detection — before the download — and stays lit through progress,
     verification, readiness and every visible error until the update is installed; every other
     event waiting on the user adds to the count */
  const count = BELL_EVENTS.length + (updateLit(state) ? 1 : 0),
    dot = bell.querySelector(".update-dot");
  dot.textContent = count > 9 ? "9+" : String(count);
  dot.toggleAttribute("hidden", !count);
  bell.setAttribute("aria-label", count ? T("bell.ariaCount", { count }) : T("bell.title"));
}
function bellListHtml() {
  if (!BELL_EVENTS.length) return '<p class="hint">' + TH("bell.empty") + "</p>";
  const bar =
    BELL_EVENTS.length > 1
      ? '<div class="bell-bar"><button class="btn text bell-clear" data-act="bell-clear">' +
        TH("bell.clearAll") +
        "</button></div>"
      : "";
  return (
    bar +
    '<div class="bell-list">' +
    BELL_EVENTS.map(
      e =>
        '<div class="bell-row' +
        (e.warn ? " warn" : "") +
        '" data-v="' +
        esc(e.key) +
        '">' +
        '<button class="bell-main" data-act="bell-go" data-v="' +
        esc(e.key) +
        '">' +
        ic(e.icon) +
        '<span class="bell-mid"><span class="bell-t">' +
        esc(e.title) +
        '</span><span class="bell-s">' +
        esc(e.line) +
        "</span></span></button>" +
        '<button class="bell-x" data-act="bell-dismiss" data-v="' +
        esc(e.key) +
        '" aria-label="' +
        TH("bell.dismiss") +
        ": " +
        esc(e.title) +
        '" title="' +
        TH("bell.dismiss") +
        '">' +
        ic("close") +
        "</button></div>"
    ).join("") +
    "</div>"
  );
}
function bellRepaintPanel() {
  BELL_EVENTS = bellEvents();
  bellPaint();
  const host = $("#bell-events");
  if (host) host.innerHTML = bellListHtml();
}
function bellDismiss(key) {
  const ev = BELL_EVENTS.find(e => e.key === key);
  if (!ev) return;
  const map = bellDismissedMap();
  map[ev.key] = ev.sig;
  bellSaveDismissed(map);
  bellRepaintPanel();
}
function bellClearAll() {
  if (!BELL_EVENTS.length) return;
  const map = bellDismissedMap();
  BELL_EVENTS.forEach(e => {
    map[e.key] = e.sig;
  });
  bellSaveDismissed(map);
  bellRepaintPanel();
}
/* a tap on an event: the bell closes and the screen or sheet that event belongs to opens */
function bellGo(key) {
  const at = key.indexOf(":"),
    kind = at < 0 ? key : key.slice(0, at),
    id = at < 0 ? "" : key.slice(at + 1);
  BACKTO = null;
  closeSheet();
  if (kind === "loan") {
    PEEK = "loan:" + id; // tapped: its own figures show (core.js)
    loanOpen(id);
  } else if (kind === "card") {
    PEEK = "acc:" + id;
    accOpen(id);
  } else if (kind === "radar") openBankNotifInbox();
  else if (kind === "check") {
    checkAsked = today();
    V.screen = "home";
    V.period = "day";
    V.anchor = today();
    render();
    openBalanceCheck();
  } else if (kind === "planned") openCapitalListSheet();
  else if (kind === "backup") {
    V.screen = "settings";
    render();
    const el = $("#bk");
    if (el) el.scrollIntoView({ block: "center" });
  }
}
/* real bytes, in the phone's number format: "0,5 MB" */
function updateBytes(n) {
  const mb = n / 1048576;
  const v = mb >= 0.1 ? mb : n / 1024;
  const text = new Intl.NumberFormat(LOC.fmt, { maximumFractionDigits: 1 }).format(v);
  return text + (mb >= 0.1 ? " MB" : " KB");
}
function updateStageText(state) {
  const version = state.version || "";
  switch (state.stage) {
    case "checking":
      return version ? sentences(T("update.available", { version }), T("update.checking")) : T("update.checking");
    case "current":
      return T("update.current");
    case "available":
      return version ? T("update.available", { version }) : T("update.availableNoVersion");
    case "downloading":
      if (state.progress >= 0 && state.totalBytes > 0)
        return T("update.downloadingBytes", {
          percent: state.progress,
          done: updateBytes(state.downloadedBytes || 0),
          total: updateBytes(state.totalBytes),
        });
      if (state.progress >= 0) return T("update.downloading", { percent: state.progress });
      return state.downloadedBytes > 0
        ? T("update.downloadingDone", { done: updateBytes(state.downloadedBytes) })
        : T("update.downloadingNoPercent");
    case "verifying":
      return T("update.verifying");
    case "ready":
      return version ? T("update.readyVersion", { version }) : T("update.ready");
    case "permission":
      return T("update.permission");
    case "signature":
      return T("update.signature");
    case "unavailable":
      return T("update.unavailable");
    case "error": {
      const key = {
        network: "update.errorNetwork",
        download: "update.errorDownload",
        integrity: "update.errorIntegrity",
        package: "update.errorIntegrity",
        storage: "update.errorStorage",
        install: "update.errorInstall",
        interrupted: "update.errorInterrupted",
      }[state.message];
      return T(key || "update.error");
    }
    default:
      return state.lastCheck ? T("update.current") : T("update.neverChecked");
  }
}
function updatePanelHtml(state) {
  if (!state) return "";
  const canInstall = state.stage === "ready" || state.stage === "permission";
  const canRetry = ["error", "signature", "unavailable"].includes(state.stage);
  const busy = state.stage === "downloading" || state.stage === "verifying";
  const known = state.version && ["error", "signature", "unavailable"].includes(state.stage);
  return (
    '<div class="sumcard soft" id="update-card"><div class="t">' +
    esc(updateStageText(state)) +
    "</div>" +
    (known ? '<p class="hint">' + TH("update.errorVersion", { version: state.version }) + "</p>" : "") +
    (busy
      ? state.progress >= 0 && state.stage === "downloading"
        ? '<div class="bar" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="' +
          state.progress +
          '"><span style="width:' +
          state.progress +
          '%"></span></div>'
        : /* honest indeterminate: no invented percentage while the total is unknown */
          '<div class="bar indet" role="progressbar" aria-valuemin="0" aria-valuemax="100"><span></span></div>'
      : "") +
    '<p class="hint">' +
    TH("update.installed", { version: state.installedVersion || "" }) +
    " · " +
    TH(state.channel === "test" ? "update.channelTest" : "update.channelOfficial") +
    (state.lastCheck
      ? "<br>" + TH("update.lastCheck", { when: backupWhen(state.lastCheck, true) })
      : "<br>" + TH("update.neverChecked")) +
    "</p>" +
    (state.notes
      ? '<p class="hint"><b>' + TH("update.notes") + '</b></p><p class="hint updnotes">' + esc(state.notes) + "</p>"
      : "") +
    /* no manual "check for updates" button: detection is automatic (on opening, every 12 hours,
       and right away when this panel is opened); a visible error gets its retry, and a detected
       update waiting to download can be fetched now */
    (canInstall
      ? '<div class="row"><button class="btn" data-act="update-install">' + TH("update.install") + "</button></div>"
      : canRetry || state.stage === "available"
        ? '<div class="row"><button class="btn" data-act="update-retry">' +
          TH(state.stage === "available" ? "update.downloadNow" : "update.retry") +
          "</button></div>"
        : "") +
    "</div>"
  );
}
/* Settings → About: the same card, in its own section (screens.js) */
function updateSettingsHtml() {
  const state = updateStatus();
  if (!state) return "";
  /* atualização mora no sino (28/12/2026): aqui só o atalho, sem
     duplicar o painel inteiro */
  return (
    '<div id="update-settings"><button class="btn tonal" data-act="update-panel">' +
    esc(updateStageText(state)) +
    "</button></div>"
  );
}
function openUpdatePanel() {
  /* opening the panel is the check: ask the shell now (it keeps a short anti-spam), so a
     release published minutes ago shows up here instead of at the next timed check */
  try {
    if (window.Android && Android.checkUpdate) Android.checkUpdate();
  } catch (e) {}
  const state = updateStatus();
  /* the radar's new notices reach the bell even with the automatic sheet off */
  try {
    bankNotifFetch();
  } catch (e) {
    /* no bridge or no permission: nothing new */
  }
  BELL_EVENTS = bellEvents();
  bellPaint();
  /* the update first while it waits on the user; otherwise the other events lead and the update card closes */
  const upd = state
      ? '<div class="sec">' + TH("update.title") + '</div><div id="update-content">' + updatePanelHtml(state) + "</div>"
      : "",
    list = '<div id="bell-events">' + bellListHtml() + "</div>";
  openSheet(T("bell.title"), updateLit(state) ? upd + list : list + upd);
  setTimeout(updateRefresh, 600);
}
let UPDATE_POLL = null;
function updateSchedule(state) {
  clearTimeout(UPDATE_POLL);
  UPDATE_POLL = null;
  if (!state) return;
  const active = ["checking", "available", "downloading", "verifying"].includes(state.stage) || !!$("#update-content");
  UPDATE_POLL = setTimeout(updateRefresh, active ? 2000 : 30000);
}
function updateRefresh() {
  bellPaint();
  const state = updateStatus();
  if (!state) return;
  updateSchedule(state);
  const html = updatePanelHtml(state);
  const shortcut = $("#update-settings [data-act='update-panel']");
  if (shortcut) shortcut.textContent = updateStageText(state);
  for (const id of ["#update-content"]) {
    const panel = $(id);
    if (!panel || panel.innerHTML === html) continue;
    const bar = panel.querySelector(".bar");
    if (
      bar &&
      (state.stage === "downloading" || state.stage === "verifying") &&
      panel.contains(document.activeElement)
    ) {
      /* progress ticks update in place, so they never pull focus off the card's buttons */
      if (state.progress >= 0 && state.stage === "downloading") {
        bar.classList.remove("indet");
        bar.setAttribute("aria-valuenow", state.progress);
        bar.querySelector("span").style.width = state.progress + "%";
      } else {
        bar.classList.add("indet");
        bar.removeAttribute("aria-valuenow");
        bar.querySelector("span").style.width = "";
      }
      panel.querySelector(".t").textContent = updateStageText(state);
      continue;
    }
    panel.innerHTML = html;
  }
}
function updateInstall() {
  if (window.Android && Android.installUpdate) Android.installUpdate();
  setTimeout(updateRefresh, 600);
}
function updateRetry() {
  try {
    if (window.Android && Android.retryUpdate) Android.retryUpdate();
    else if (window.Android && Android.checkUpdate) Android.checkUpdate();
  } catch (e) {}
  setTimeout(updateRefresh, 600);
}
function updateStart() {
  if (!updateStatus()) return;
  updateRefresh();
}
