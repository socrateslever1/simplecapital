"use strict";

/* Unit checks for the one-card-per-client grouping on the Capital list (js/loans.js).
   loans.js is a page script of globals, not a module (a module.exports there would
   hide its globals from the type checker), so it is loaded in a vm context and the
   grouping functions are read back from the same script scope. Run: node tests/loan-grouping.unit.js */

const assert = require("assert");
const fs = require("fs");
const path = require("path");
const vm = require("vm");

const src =
  fs.readFileSync(path.join(__dirname, "../app/src/main/assets/js/cf-engine.js"), "utf8") +
  "\n" +
  fs.readFileSync(path.join(__dirname, "../app/src/main/assets/js/loans.js"), "utf8");
const { loanClientKey, groupLoansByClient, loanGroupMatches, displayPersonName } = vm.runInNewContext(
  src + "\n;({ loanClientKey, groupLoansByClient, loanGroupMatches, displayPersonName });",
  {}
);

const TODAY = "2026-12-14",
  WEEK = "2026-12-21";
assert.strictEqual(displayPersonName("MARINA ALVES PRADO"), "Marina Prado");
assert.strictEqual(displayPersonName("MARIA JOSÉ"), "Maria José");
const info = (left, st, nextDue, paid = 0, cur = "BRL") => ({ left, st, nextDue, paid, cur, open: true });
const loan = (id, person, clientId) => ({ id, person, ...(clientId ? { clientId } : {}), kind: "lend", note: "" });

/* four contracts of one CapitalFlow client: one card, summed total, overdue sum,
   earliest due date, worst status */
const maria = [
  [loan("cf-loan-1", "Maria Silva", "cli-1"), info(910, "overdue", "2026-12-01")],
  [loan("cf-loan-2", "Maria Silva", "cli-1"), info(650, "overdue", "2026-12-10")],
  [loan("cf-loan-3", "Maria Silva", "cli-1"), info(500, "active", "2027-01-05")],
  [loan("cf-loan-4", "Maria Silva", "cli-1"), info(280, "partly", "2026-12-20", 100)],
];
const groups = groupLoansByClient(maria);
assert.strictEqual(groups.length, 1);
assert.strictEqual(groups[0].items.length, 4);
assert.strictEqual(groups[0].left, 2340);
assert.strictEqual(groups[0].lateLeft, 1560);
assert.strictEqual(groups[0].nextDue, "2026-12-01");
assert.strictEqual(groups[0].st, "overdue");

/* a client with a single contract stays a single-item group (the list renders the
   plain row for it, exactly as before) */
const single = groupLoansByClient([[loan("cf-loan-9", "João", "cli-9"), info(300, "active", "2027-01-01")]]);
assert.strictEqual(single.length, 1);
assert.strictEqual(single[0].items.length, 1);
assert.strictEqual(single[0].left, 300);

/* same name, different CapitalFlow clients: never merge */
const homonyms = groupLoansByClient([
  [loan("cf-loan-a", "Maria Silva", "cli-1"), info(100, "active", "2027-01-01")],
  [loan("cf-loan-b", "Maria Silva", "cli-2"), info(200, "active", "2027-01-01")],
]);
assert.strictEqual(homonyms.length, 2);

/* local lendings (no client id) group by normalised name: accents, case and extra
   spaces do not split the client. If there is exactly one synced client with that
   name, the id-less record is folded into it (older/local cache recovery). */
assert.strictEqual(loanClientKey(loan("l1", "  María   SILVA ")), loanClientKey(loan("l2", "maria silva")));
const local = groupLoansByClient([
  [loan("l1", "María Silva"), info(100, "active", "2027-01-01")],
  [loan("l2", "maria  silva"), info(50, "partly", "2026-12-18", 10)],
  [loan("cf-loan-c", "Maria Silva", "cli-1"), info(70, "active", "2027-01-01")],
]);
assert.strictEqual(local.length, 1);
assert.strictEqual(local[0].items.length, 3);
assert.strictEqual(local[0].left, 220);
assert.strictEqual(local[0].st, "partly");

/* an id-less record stays separate when the same name belongs to two distinct
   synced CapitalFlow clients, avoiding an unsafe homonym merge */
const ambiguous = groupLoansByClient([
  [loan("l3", "Maria Silva"), info(50, "active", "2027-01-01")],
  [loan("cf-loan-d1", "Maria Silva", "cli-1"), info(100, "active", "2027-01-01")],
  [loan("cf-loan-d2", "Maria Silva", "cli-2"), info(200, "active", "2027-01-01")],
]);
assert.strictEqual(ambiguous.length, 3);

/* different currencies never sum into one card */
const currencies = groupLoansByClient([
  [loan("cf-loan-d", "Ana", "cli-3"), info(100, "active", "2027-01-01", 0, "BRL")],
  [loan("cf-loan-e", "Ana", "cli-3"), info(100, "active", "2027-01-01", 0, "USD")],
]);
assert.strictEqual(currencies.length, 2);

/* filters and search match the card when any contract matches; "soon" excludes
   overdue, as the single-contract list did */
const g = groups[0];
assert.strictEqual(loanGroupMatches(g, "all", "", TODAY, WEEK), true);
assert.strictEqual(loanGroupMatches(g, "late", "", TODAY, WEEK), true);
assert.strictEqual(loanGroupMatches(g, "soon", "", TODAY, WEEK), true); // the 20/12 contract
assert.strictEqual(loanGroupMatches(g, "part", "", TODAY, WEEK), true);
assert.strictEqual(loanGroupMatches(g, "all", "maria silva", TODAY, WEEK), true);
assert.strictEqual(loanGroupMatches(g, "all", "joao", TODAY, WEEK), false);
const overdueOnly = groupLoansByClient([[loan("cf-loan-f", "Bia", "cli-4"), info(100, "overdue", "2026-12-01")]])[0];
assert.strictEqual(loanGroupMatches(overdueOnly, "soon", "", TODAY, WEEK), false);
assert.strictEqual(loanGroupMatches(overdueOnly, "part", "", TODAY, WEEK), false);

/* late/soon are the cfBucket buckets: a vigente prazo extra is not late even past
   its due date, and a CapitalFlow classification of ATRASADO is late */
const extra = groupLoansByClient([
  [loan("cf-loan-g", "Cida", "cli-5"), { ...info(100, "overdue", "2026-12-01"), extraActive: true }],
])[0];
assert.strictEqual(loanGroupMatches(extra, "late", "", TODAY, WEEK), false);
assert.strictEqual(loanGroupMatches(extra, "soon", "", TODAY, WEEK), false);
const classified = groupLoansByClient([
  [loan("cf-loan-h", "Duda", "cli-6"), { ...info(100, "active", "2027-01-10"), classification: "ATRASADO" }],
])[0];
assert.strictEqual(loanGroupMatches(classified, "late", "", TODAY, WEEK), true);
assert.strictEqual(loanGroupMatches(classified, "soon", "", TODAY, WEEK), false);

console.log("loan-grouping.unit: 28 checks passed");
