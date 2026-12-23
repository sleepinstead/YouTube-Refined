/** Runs page.html, which checks the content script against YouTube-like markup, in headless Chrome. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const chrome = [
  process.env.CHROME_PATH,
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/Applications/Chrome.app/Contents/MacOS/Google Chrome',
  '/usr/bin/google-chrome',
  '/usr/bin/chromium',
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
].find((path) => path && existsSync(path));

const REPORT = /<script type="application\/json" id="report">([^]*?)<\/script>/;

/** Opens the page and resolves with its report. Chrome can be slow to quit, so it is stopped once the report is in. */
function runPage(profile) {
  return new Promise((resolve, reject) => {
    const browser = spawn(chrome, [
      '--headless=new', '--no-first-run', '--disable-gpu', `--user-data-dir=${profile}`,
      '--allow-file-access-from-files', '--virtual-time-budget=10000', '--dump-dom',
      new URL('page.html', import.meta.url).href,
    ], { stdio: ['ignore', 'pipe', 'ignore'], timeout: 45000 });
    let output = '';
    let report = null;
    browser.stdout.on('data', (chunk) => {
      output += chunk;
      report ??= REPORT.exec(output);
      if (report) browser.kill('SIGKILL');
    });
    browser.on('error', reject);
    browser.on('close', (code, signal) => {
      if (report) resolve(JSON.parse(report[1]));
      else reject(new Error(`Chrome quit without a report (code ${code}, signal ${signal})`));
    });
  });
}

test('page behavior', { skip: !chrome && 'Chrome not found. Set CHROME_PATH to run this.' }, async (t) => {
  const profile = mkdtempSync(join(tmpdir(), 'youtube-refined-'));
  try {
    // A second try covers Chrome failing to start. Failed checks are part of a report, so they are never retried.
    const results = await runPage(profile).catch(() => runPage(profile));
    assert.ok(results.length > 0);
    for (const { name, error } of results) await t.test(name, () => assert.equal(error, null));
  } finally {
    rmSync(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  }
});
