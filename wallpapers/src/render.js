// Renders every .pin section of wallpapers.html to PNG (2000x3000) and JPG.
// usage: node render.js [outDir] [scale]
const { chromium } = require('playwright');
const path = require('path');
(async () => {
  const out = path.resolve(process.argv[2] || path.join(__dirname, '..'));
  const scale = Number(process.argv[3] || 2);
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1100, height: 1600 }, deviceScaleFactor: scale });
  await page.goto('file://' + path.join(__dirname, 'wallpapers.html'), { waitUntil: 'networkidle' });
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(500);
  const ids = await page.$$eval('.pin', els => els.map(e => e.id));
  for (const id of ids) {
    const el = await page.$(`[id="${id}"]`);
    await el.screenshot({ path: path.join(out, `white-elephant-${id}.png`) });
    console.log('rendered', id);
  }
  await browser.close();
})();
