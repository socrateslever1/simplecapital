<p align="center">
  <img src="docs/logo.svg" width="112" height="112" alt="SimpleCapital logo">
</p>

<h1 align="center">SimpleCapital</h1>

<p align="center">
  <b>A pocket notebook for your money.</b> One tap per expense, every account in its own currency, all on your phone.
</p>

<p align="center">
  <a href="https://github.com/socrateslever1/simplecapital/releases"><img src="https://img.shields.io/badge/Downloads-GitHub%20Releases-2ea44f?logo=github&logoColor=white" alt="Download from GitHub Releases" height="28" align="middle"></a>
  <a href="https://ko-fi.com/iamandelib"><img src="https://storage.ko-fi.com/cdn/kofi2.png?v=6" alt="Buy Me a Coffee at ko-fi.com" height="54" align="middle"></a>
</p>

<p align="center">
  <img alt="Version" src="https://img.shields.io/badge/version-1.5.5-blue">
  <img alt="Android 7.0+" src="https://img.shields.io/badge/Android-7.0%2B-3ddc84?logo=android&logoColor=white">
  <a href="https://github.com/socrateslever1/simplecapital/actions/workflows/build-apk.yml"><img alt="Build APK workflow" src="https://img.shields.io/badge/build-GitHub%20Actions-2088ff?logo=githubactions&logoColor=white"></a>
  <a href="LICENSE"><img alt="MIT License" src="https://img.shields.io/badge/license-MIT-blue"></a>
</p>

SimpleCapital is a calm, offline-first money notebook. Record spending, income, transfers, loans and debts in one place,
then optionally connect to CapitalFlow to synchronize accounts, cards, clients and lending data across devices.

The original open-source work was created by [IamAndelib](https://github.com/IamAndelib). SimpleCapital is an independent
continuation of that work, maintained under the SimpleCapital name.

## Highlights

| | | |
|:-:|:-:|:-:|
| <img src="fastlane/metadata/android/en-US/images/phoneScreenshots/1-home.png" width="230" alt="Home"><br>**Home**: today's spending around the donut, every balance on top | <img src="fastlane/metadata/android/en-US/images/phoneScreenshots/2-add.png" width="230" alt="Writing down an expense"><br>**One tap per expense**: category, who you paid, a calculator | <img src="fastlane/metadata/android/en-US/images/phoneScreenshots/3-history.png" width="230" alt="History"><br>**History**: every entry with its payee, category and account |
| <img src="fastlane/metadata/android/en-US/images/phoneScreenshots/4-summary.png" width="230" alt="Spending summary"><br>**Spending summary**: by day, week, month or year, per category | <img src="fastlane/metadata/android/en-US/images/phoneScreenshots/5-assets.png" width="230" alt="Assets"><br>**Assets**: net worth per currency, and money owed to you | <img src="fastlane/metadata/android/en-US/images/phoneScreenshots/6-loan.png" width="230" alt="A loan"><br>**Loans**: what's left, due dates and payments |
| <img src="fastlane/metadata/android/en-US/images/phoneScreenshots/7-home-dark.png" width="230" alt="Home in the dark theme"><br>**Dark theme**: and your wallpaper's colours on Android 12+ | <img src="fastlane/metadata/android/en-US/images/phoneScreenshots/8-income-dark.png" width="230" alt="Received"><br>**Received**: with who it came from |  |

## Features

**Everyday**

- **One tap per expense.** Up to 24 spending categories sit around a donut of the day's spending. Tap a category, type
  the amount, save. New entries default to the day you're looking at.
- **Paid to / Received from:** who you paid or who paid you, beside the category, with names you used before offered
  as you type. A new category or account can be added right from the entry form.
- **Add a charge on spending**: VAT, a service charge or a card fee on top of the price. It comes off the same account,
  counts as spending in the purchase's own category, and sits inside the entry in History.
- **Every account, every currency.** Bank, mobile wallet, cash, credit card, savings — or your own account types. Each
  account keeps its own currency, any of the world's currencies.
- **Morning check.** Once a day SimpleCapital lists your balances and asks if they still match.
- **Transfers** between your own accounts never count as spending. Moving money between currencies asks for the amount
  that arrived; a transfer charge (an ATM or cash-out fee) can be added: it comes off the From account, shows with the
  transfer in History and counts as spending, in Charges.
- **Balance fixes.** When an account doesn't match reality, type what it really holds and SimpleCapital records the difference.
  Missed a few days? Fix the balance today and add the receipts as you find them.
- **Hide balances.** Settings → Privacy shows dots instead of balances and totals; the eye shows them until you leave.
- **Built-in calculator** on amount fields (`12+4.50`, `3×2.75`), grouping numbers as you type, with a cursor you can
  move.
- **Overdraw warning.** Accounts other than credit cards warn before a save takes them below zero.

**Loans and net worth**

- **Loans and lendings** per person: money you borrowed or lent, in several draws with their own due dates, partial
  payments (counted against the draw due soonest, so each draw shows what's left of it), a transfer charge on a
  payment or a lend (owed back on a lend), interest as an extra on a lend, charges on a borrow, a tip on a payback,
  "paid more than owed" (SimpleCapital asks: a charge or an extra, or a new loan or lending the other way), write-off /
  forgive, and reopen. What is owed includes them.
- **Assets and Liabilities** tabs with net worth per currency, other assets (a laptop, gold, …), cleared loans and
  archived accounts. Hold and drag a row to reorder its list (Home's balance chips too), or onto another section to
  archive it, mark it cleared or reopen it.

**CapitalFlow connection**

- **Optional login.** Sign in or create a CapitalFlow account to download your accounts, cards, clients, loans and debts.
- **Automatic synchronization.** The app refreshes in the background and sends queued offline entries when the connection returns.
- **Local mode.** Use SimpleCapital without an account; local data stays on the device until you choose to remove it.

**Looking back**

- **Home and History** for any day, date range, month or year. History starts on all time; narrow it with the period
  chip and the Filters sheet: account, kind of money movement, category, person, or the accounts a transfer went
  between, each option showing how many entries it leaves. Entries are two lines with the account marked by a dot of
  its colour; a charge or extra sits inside its entry. Months and days carry what was received over what was spent, and
  the bar, Filters and the month you're in stay at the top as you scroll. Tap an entry to open it in place; hold one to
  select several and delete or archive them together.
- **Archive instead of deleting:** an archived entry leaves History's list and changes nothing else; every balance,
  loan and total still counts it. The Archived button beside Filters lists them, each with Unarchive and Delete.
- **Search** inside History, from any tab: type a word, a number or a month and pick a suggestion (who was paid, who
  paid you, a category, an account, a person, a kind, a period or an amount) to narrow the list, each showing how many
  entries it leaves. Matches are marked, a typo offers the word it was close to, and your last searches wait under the
  empty field. They stay on this phone only, never in backups. Archived entries are left out, unless **Settings →
  History → Archived entries in search** is on.
- **Spending summary:** tap the donut for a day or a month as a pie of its categories, the last 8 weeks, or a year's 12
  months, compared with the period before; the bars show whole amounts. A category's row opens to its newest entries, with
  "Show all" to see the rest in History.

**Around the phone**

- **Reminders**, each at the time you pick: an evening nudge if nothing was written that day, a daily balance check,
  and due-date reminders for loans that open the loan, with *Record payment*, *+1 day* and *+1 week* buttons. A due
  reminder asks for what is due, with the whole tab beside it; one with no payback day reminds once a month, on the
  day the money was lent, with *Set a due date*. Reminders still showing update themselves when you
  write something down, and go away once they no longer apply.
  On first open SimpleCapital asks for the two things they need (notifications and unrestricted battery), each with its own
  Allow; whatever you leave off stays in Settings with a button.
- **Home-screen widget** with today's balance, today's spending and a quick-add button.
- **Material You:** follows your wallpaper colours on Android 12+, light and dark themes, and an emblem and colour for
  every category, account and asset. Choose what the middle of the donut shows.
- **Phones, foldables and tablets:** the layout adapts from small phones to tablets (a side rail and two panes on
  wide screens), and follows the phone's text size.
- **Region settings:** your main currency, what Home opens on (today, this month or this year), the first day of the
  week and 12- or 24-hour time.
- **In your language:** English, Spanish, Brazilian Portuguese, French, German, Russian, Simplified Chinese,
  Indonesian and Turkish, following the phone's language (or the one picked for SimpleCapital on Android 13+), with numbers,
  dates and money always written the phone's way. Translations other than English are drafts awaiting native
  speakers' review.
- **Haptic feedback** on every tap, with an on/off switch and a strength slider.

**Your data**

- Without a CapitalFlow login, everything stays on the phone. There are no ads or analytics.
- When CapitalFlow is connected, only the data required for synchronization is sent to the CapitalFlow Supabase service.
- **Backup and restore** (a JSON file you keep anywhere) and **CSV export** of every entry, with its payee, for a
  spreadsheet or an accounting app; a charge or an extra is its own line after its entry.
- **Daily auto backup** into one file, "SimpleCapital backup.json", in a folder you pick; it stays there even if SimpleCapital is
  uninstalled.
- **Undo** for every change.

## Requirements

| | |
| --- | --- |
| **Android** | 7.0 (API 24) or newer |
| **Android System WebView** | version 87 or newer — kept up to date through Google Play on almost every phone |
| **Storage** | about 2 MB for the app, plus your data |
| **Internet** | optional; required only for CapitalFlow login and synchronization |
| **Material You colours** | Android 12 or newer (older versions use SimpleCapital's own colours) |
| **Notifications** | optional; SimpleCapital asks on first open (Android 13+), and you can allow it later in Settings |

SimpleCapital is made for phones and runs on tablets and foldables too, with a side rail and two panes on wide screens.

## Install

**From GitHub:**

1. Open the [Releases page](https://github.com/socrateslever1/simplecapital/releases) on your phone.
2. Download the APK attached to the desired version.
3. Open the file. If Android asks, allow your browser or file manager to *install unknown apps*.
4. Open SimpleCapital and choose CapitalFlow login or local mode.

F-Droid publication is planned and will be linked here after the repository is accepted and the first build is indexed.

<details>
<summary>Verify your download (optional)</summary>

Every official release will list the APK's SHA-256 next to it (`SimpleCapital-vX.Y.Z.apk.sha256`). The release certificate
will be published with the first production release.

```
SHA-256: published with the official release
```

Check it with `apksigner verify --print-certs SimpleCapital-vX.Y.Z.apk` (Android SDK build-tools).
</details>

<details>
<summary>Coming from a test build?</summary>

Builds from before 1.0.0 were signed with a different key, so Android won't update them to a release. Move your data
once: in the old app, **Settings → Backup**, uninstall it, install the release, then **Settings → Restore from backup**.
Test builds from now on install as a separate app, *SimpleCapital Dev*.
</details>

## Privacy

Your data is stored only inside the app on your phone. SimpleCapital has no servers and sends nothing anywhere; the page even
carries a Content-Security-Policy that blocks any network request. Uninstalling the app deletes its data, so keep a
backup (**Settings → Your data**). Backup files are plain JSON, readable by anything that can open their folder. If
Android's own device backup is on, Android may include SimpleCapital's data in it, but only end-to-end encrypted; unencrypted
copies (such as `adb backup`) leave it out. Notifications never show amounts on a lock screen that hides sensitive
content.

| Permission | Why |
| --- | --- |
| Notifications | the evening nudge, the balance check and loan and lending reminders (only if you keep them on), and a notice if the daily backup fails |
| Alarms & reminders | so reminders and the daily backup happen at the exact time you chose (allowing unrestricted battery turns this on too) |
| Run in background (battery) | asked on first open, so phones that put apps to sleep don't hold back reminders or the backup; SimpleCapital only wakes at the times you chose |
| Run at startup | to re-arm reminders and the daily backup after the phone restarts |
| Vibrate | short ticks as you tap, drag and save (Settings → Feel turns them off) |
| Biometrics | Lock SimpleCapital, if you turn it on: Android's own fingerprint, face or screen-lock prompt (SimpleCapital never sees your fingerprint or face) |

## Build from source

You need **JDK 17 or newer** (releases are built with 21, as on F-Droid) and the **Android SDK** with platform 35 and
build-tools 35.0.0 (Android Studio includes both).

```sh
git clone https://github.com/socrateslever1/simplecapital.git
cd simplecapital
./gradlew assembleDebug        # app/build/outputs/apk/debug/app-debug.apk ("SimpleCapital Dev")
```

Debug builds install as *SimpleCapital Dev*, next to the release, with their own data. The interface itself is plain HTML, CSS
and JavaScript in `app/src/main/assets` (no framework, no build step) and runs in a desktop browser too.
[CONTRIBUTING.md](CONTRIBUTING.md) covers the rest: working in the browser, the tests, how the app is put together,
translations and releasing.

## Contributing

Bug reports, ideas, translations and pull requests are welcome: open an
[issue](https://github.com/socrateslever1/simplecapital/issues) or read [CONTRIBUTING.md](CONTRIBUTING.md). SimpleCapital stays small
on purpose, so new features are weighed against one tap per expense. Security problems go privately through
[SECURITY.md](SECURITY.md).

## Support

SimpleCapital is free, with no ads and nothing to sign up for. If it helps you, you can buy me a coffee on
[Ko-fi](https://ko-fi.com/iamandelib). **Settings → About → Buy me a coffee** opens the same page in your browser; SimpleCapital
itself still sends nothing anywhere.

## License

SimpleCapital is released under the [MIT License](LICENSE). It includes Material Symbols (Apache 2.0), the Onest typeface
(SIL Open Font License 1.1) and Unicode CLDR data (Unicode License v3) — see
[THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

Maintained by [socrateslever1](https://github.com/socrateslever1), building on the original work by
[IamAndelib](https://github.com/IamAndelib).
