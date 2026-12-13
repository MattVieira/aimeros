// boot() plus a real browser: the installed Chrome, headless, on the scratch server's new UI
// (docs/spec/contracts.md, "Tests").
const { chromium } = require('playwright-core');
const { boot } = require('../helpers/core');

const PHONE = { width: 390, height: 844 };

// open({spaces, viewport, hasTouch, path}) → everything boot() returns, plus `page`, `browser`, `context`,
// `newPage(opts)` for a second window on the same server (a phone beside the desk), and `errors`: what the
// pages logged as errors, so a test can assert the console stayed clean.
async function open({ spaces, viewport = { width: 1440, height: 900 }, hasTouch, path = '/next/' } = {}) {
  const t = await boot({ spaces });
  let browser;
  const errors = [];
  const stop = async () => { try { if (browser) await browser.close(); } finally { await t.stop(); } };
  try {
    browser = await chromium.launch({ channel: 'chrome', headless: true });
    const newPage = async ({ viewport: vp = viewport, hasTouch: touch, path: at = path } = {}) => {
      const phone = vp.width < 900;
      const context = await browser.newContext({ viewport: vp, hasTouch: touch == null ? phone : touch, isMobile: phone });
      const page = await context.newPage();
      page.on('pageerror', (e) => errors.push(String(e)));
      page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
      await page.goto(t.url + at);
      await page.waitForSelector('body[data-ready="1"]', { timeout: 15000 });
      return page;
    };
    const page = await newPage({ hasTouch });
    return { ...t, browser, context: page.context(), page, newPage, errors, stop };
  } catch (e) {
    await stop();
    throw e;
  }
}

module.exports = { open, PHONE };
