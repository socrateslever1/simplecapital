/*
 * Types for TypeScript's checker over the page's plain JavaScript (`npm run types`, tests/tsconfig.json). Nothing
 * here runs or ships: it says what the page's scripts share that the checker can't see on its own. Keep it in step
 * with MainActivity.java's @JavascriptInterface methods (the bridge) and js/main.js (the hooks).
 */

/** The Android shell's bridge (MainActivity.java). Absent in a browser: every use checks it, and some methods are
 *  missing in older shells. */
interface SimpleCapitalBridge {
  appLanguage(): boolean;
  bankNotificationPreview(banks: string): string;
  backupNow(id: number): void;
  backupStatus(): string;
  copyText(text: string): boolean;
  fontScale(): number;
  getColors(): string | null;
  getLocale(): string;
  getVersion(): string;
  updateStatus(): string;
  checkUpdate(): void;
  exitApp(): void;
  installUpdate(): void;
  retryUpdate(): void;
  haptic(kind: string, level: number): void;
  is24h(): boolean;
  keepState(seq: number, json: string): void;
  keptState(): string;
  keptStatus(seq: number): number;
  openSetting(kind: string): void;
  permsIntro(): boolean;
  lockState(): string;
  setLock(on: boolean): void;
  setLockAfter(sec: number): void;
  pickBackupFolder(): void;
  pickRestoreFile(): void;
  readAutoBackup(id: number): void;
  ready(): void;
  recentGet(): string;
  recentSet(json: string): void;
  reminderHealth(): string;
  requestNotifications(): void;
  saveFile(name: string, mime: string, content: string): void;
  setBackup(json: string): void;
  setBackupData(json: string): void;
  setBars(color: string, dark: boolean): void;
  setReminders(json: string): void;
  setWidget(json: string): void;
  takeActions(): string;
}

declare var Android: SimpleCapitalBridge | undefined;

declare function openCapitalListSheet(): void;
declare function capitalRefreshSheet(): void;
declare function capitalPlanForm(): void;
declare function capitalSavePlan(): void;
declare function capitalConfirmDue(planId: string): void;
declare function capitalPendingCount(): number;
declare function capitalView(): string;

/* js/insights.js is a module for its unit tests, so its page globals are declared here */
declare function spendWindowOf(key: string): { key: string; days: number; label: string };
declare function spendWinKey(): string;
declare function spendBarHtml(accountId: string): string;
declare let SPEND_DETAIL_OPEN: boolean;
declare function spendDetailSet(open: boolean): void;
declare function classifyNature(t: any, catLabel: string): any;
declare function natureTotals(txns: any[], extra: any[], opts: any): any;
declare function natureOpts(accountId: string, cur: string): any;
declare function natureCatNameOf(t: any): string;
declare function natureRow(label: string, value: number, cur: string, cls?: string): string;
declare function openNatureSheet(accountId?: string): void;
declare function capConfigHtml(prefix: string): string;
declare function capToggle(): void;
declare function capSave(prefix: string): void;
declare var CAP_TYPED: { prefix: string; day: string; week: string } | null;
declare function spendExtraParts(): { date: string; amount: number; account: string }[];
declare const REFLECT_PERIODS: { key: string; label: string }[];
declare function reflectPeriodOf(key: string): { key: string; label: string };
declare function spendReflection(
  items: { date: string; amount: number; cat: string }[],
  key: string,
  todayKey: string
): {
  key: string;
  curRange: [string, string];
  prevRange: [string, string];
  total: number;
  prevTotal: number;
  delta: number;
  pct: number | null;
  hasBase: boolean;
  risers: { cat: string; cur: number; prev: number; delta: number; pct: number | null }[];
  fallers: { cat: string; cur: number; prev: number; delta: number; pct: number | null }[];
};
declare function reflectPct(pct: number): string;
declare function reflectionVerdict(
  r: ReturnType<typeof spendReflection>,
  fmt: (v: number) => string,
  nameOf: (cat: string) => string
): string;
declare function goalsSectionHtml(): string;
declare function reservedOn(accountId: string): number;
declare function openGoalsSheet(): void;
declare function goalForm(id: string): void;
declare function goalSave(): void;
declare function goalDelete(id: string): void;
declare function goalMoveForm(id: string, dir: number): void;
declare function goalMoveSave(): void;

/* js/cf-engine.js is a module for its unit tests, so its page globals are declared here */
declare const CF_ZERO: number;
declare const CF_META_KEYS: { meta: string; contracts: string; installments: string; agreements: string };
declare function cfRound2(n: any): number;
declare function cfTodayManaus(now?: Date): string;
declare function cfIsoDate(v: any): string;
declare function cfNum(v: any): number;
declare function cfAgreementActive(agreement: any): boolean;
declare function cfIsPaidInstallment(inst: any, contractStatus?: any): boolean;
declare function cfOffer(inst: any, ref?: string): any;
declare function cfAgreementDebt(inst: any, ref?: string, contractStatus?: any): any;
declare function cfInstallmentDebt(contract: any, inst: any, ref?: string, agreement?: any): any;
declare function cfReceiptDecision(
  amount: number,
  debt: { principal: number; interest: number; lateFee: number },
  billingCycle: string,
  action?: string
): { operationType: string; needsBusinessChoice: boolean };
declare function cfAllocate(amount: number, debt: any): any;
declare function cfContractSummary(contract: any, installments: any, agreement: any, ref?: string): any;
declare function cfIsUnifiedChild(contract: any): boolean;
declare function cfScheduleRows(contract: any, installments: any, agreement: any, ref?: string): any;
declare function cfOfferAllowsDate(offer: any, paymentDate?: string): boolean;
declare function cfFirstPositive(values: any[]): number;
declare function cfBucket(info: any, todayKey: string, weekCut: string): string;
declare function cfTotals(summaries: any, ref?: string): any;
declare function cfStoreMeta(storage: any, meta: any): boolean;
declare function cfLoadMeta(): any;
declare function cfInvalidateMetaCache(): void;
declare function cfSummaryForLoan(loanId: string, ref?: string): any;
declare function cfPayableSnapshot(
  rows: any[],
  payments: any[],
  sources: any[],
  expenses: any[],
  operations: any[],
  ref: string
): any[];
declare function cfPayableInfo(loan: any, ref: string): any;
declare function cfPayableOrder(a: any, b: any, ref: string): number;
declare function cfPayablePaymentSources(
  total: number,
  primary: string,
  extras: any[],
  allowed: string[],
  primaryInterest?: number | string
): any[] | null;

interface Window {
  Android?: SimpleCapitalBridge;
  /** the texts of each language, filled by js/i18n/<code>.js */
  I18N: Record<string, any>;
  /** Material Symbols' paths, from js/icons.js */
  SIMPLECAPITAL_ICONS: Record<string, any>;
  /** the shell's calls into the page, installed last by js/main.js */
  simplecapitalBack?: () => void;
  simplecapitalOpen?: (what: string) => void;
  simplecapitalResume?: () => void;
  simplecapitalPause?: () => void;
  simplecapitalLock?: (o: { on: boolean; after: number; can: boolean }) => void;
  simplecapitalTheme?: () => void;
  simplecapitalSaved?: (...a: any[]) => void;
  simplecapitalFolder?: (...a: any[]) => void;
  simplecapitalRestore?: (...a: any[]) => void;
  simplecapitalBackedUp?: (...a: any[]) => void;
  simplecapitalAutoBackup?: (...a: any[]) => void;
  simplecapitalPerms?: (...a: any[]) => void;
}
