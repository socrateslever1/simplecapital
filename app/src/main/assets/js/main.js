/*
 * main.js — Start-up. Runs last, after every other file has defined its part.
 */
"use strict";

loadState();
homePeriod();
applyTextScale();
readSys();
readLock();
applyTheme();
applyNativeActions();
render();
setTimeout(maybeOpenHomeSheets, 0); // sugestões novas primeiro, conferência depois (screens.js)
armMidnight();
syncReminders();
syncWidget();
syncBackup();
mirrorNow();
sbAutoSync();
updateStart();
if (unreadable)
  askDialog(
    T("data.unreadable.title"),
    unreadableKept ? T("data.unreadable.kept") : T("data.unreadable.notKept"),
    T("common.saveFile"),
    () => saveOut("simplecapital-unreadable-" + today() + ".json", "application/json", unreadable),
    { cancel: T("common.notNow") }
  );
else if (!permsIntro()) backupNudge();
/* follow the phone's light/dark switch */
matchMedia("(prefers-color-scheme: dark)").addEventListener("change", () => {
  applyTheme();
  render();
});
/* hooks the Android shell (MainActivity.java) calls, installed last so they never run before the app is ready */
Object.assign(window, {
  simplecapitalBack: goBack,
  simplecapitalOpen: openFromNative,
  simplecapitalResume: onAppResume,
  simplecapitalTheme: onSystemTheme,
  simplecapitalSaved: onFileSaved,
  simplecapitalFolder: onFolderPicked,
  simplecapitalRestore: onRestorePicked,
  simplecapitalAutoBackup: onAutoBackup,
  simplecapitalBackedUp: onBackedUp,
  simplecapitalPerms: onPerms,
  simplecapitalPause: flushMirror,
  simplecapitalLock: onLockState,
});
/* the page is drawn: the shell ends its launch screen (the logo). Called right away, not from requestAnimationFrame,
   which a still-hidden WebView may never run. */
try {
  if (window.Android && Android.ready) Android.ready();
} catch (e) {}
