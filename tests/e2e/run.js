#!/usr/bin/env node
// Runs every end-to-end suite (or the ones named on the command line) against the app,
// served from app/src/main/assets by a throwaway static server. Exits 1 if any suite fails.
//
//   node e2e/run.js                 all suites
//   node e2e/run.js 13 14           only suites whose file name starts with 13 or 14

const fs = require("fs");
const path = require("path");
const { spawn } = require("child_process");
const { serve } = require("./serve");

/* A suite that hangs (a wedged headless Chromium, as in CI run 50424366390, where
   22-layout never returned and the job burned its whole 6h limit) is killed after
   SUITE_TIMEOUT_MS and retried once; a second hang fails the suite with the output
   it produced. Normal suites finish in seconds; the slowest (22-layout) takes ~7
   minutes on CI, so 12 minutes only ever fires on a real hang. */
const SUITE_TIMEOUT_MS = Number(process.env.SUITE_TIMEOUT_MS) || 12 * 60 * 1000;
function runSuiteOnce(file, url) {
  return new Promise(resolve => {
    const child = spawn(process.execPath, [file], {
      env: { ...process.env, SIMPLECAPITAL_URL: url },
      stdio: ["ignore", "pipe", "pipe"],
      detached: true, // own process group, so the timeout kills Chromium too
    });
    let out = "",
      timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      try {
        process.kill(-child.pid, "SIGKILL");
      } catch (e) {
        child.kill("SIGKILL");
      }
    }, SUITE_TIMEOUT_MS);
    child.stdout.on("data", d => (out += d));
    child.stderr.on("data", d => (out += d));
    child.on("close", code => {
      clearTimeout(timer);
      resolve({ code: timedOut ? 124 : code, out, timedOut });
    });
  });
}
async function runSuite(file, url) {
  const first = await runSuiteOnce(file, url);
  if (!first.timedOut) return first;
  console.log(`      ${file.split("/").pop()} hung for ${SUITE_TIMEOUT_MS / 1000}s; retrying once`);
  const second = await runSuiteOnce(file, url);
  if (second.timedOut) second.out += `\nFAIL suite hung twice (>${SUITE_TIMEOUT_MS / 1000}s each); killed\n`;
  return second;
}

(async () => {
  const filters = process.argv.slice(2);
  const suites = fs
    .readdirSync(__dirname)
    .filter(f => /^\d\d-.+\.js$/.test(f))
    .filter(f => !filters.length || filters.some(p => f.startsWith(p)))
    .sort();

  const server = await serve();
  const url = `http://127.0.0.1:${server.address().port}/index.html`;
  let failed = 0;

  for (const suite of suites) {
    const { code, out } = await runSuite(path.join(__dirname, suite), url);
    const passed = code === 0;
    if (!passed) failed++;
    const checks = (out.match(/^PASS /gm) || []).length;
    console.log(`${passed ? "ok  " : "FAIL"}  ${suite}  (${checks} checks)`);
    if (!passed || process.env.VERBOSE) {
      process.stdout.write(out.replace(/^/gm, "      "));
    }
  }

  server.close();
  console.log(`\n${suites.length - failed}/${suites.length} suites passed`);
  process.exit(failed ? 1 : 0);
})();
