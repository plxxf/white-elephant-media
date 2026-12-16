// Renders every .pin in wallpapers.html at 2:3 (Pinterest) and 9:16 (phone).
// usage: node src/render.js [outDir] [scale]
const { chromium } = require('playwright');
const path = require('path'); const fs = require('fs');
(async () => {
  const out = path.resolve(process.argv[2] || path.join(__dirname, '..'));
  const scale = Number(process.argv[3] || 2);
  const browser = await chromium.launch();
  for (const [dir, h] of [['2x3', 1500], ['9x16', 1778]]) {
    fs.mkdirSync(path.join(out, dir), { recursive: true });
    const page = await browser.newPage({ viewport: { width: 1100, height: 1900 }, deviceScaleFactor: scale });
    await page.goto('file://' + path.join(__dirname, 'wallpapers.html') + '?h=' + h, { waitUntil: 'networkidle' });
    await page.evaluate(() => document.fonts.ready); await page.waitForTimeout(400);
    for (const id of await page.$$eval('.pin', els => els.map(e => e.id))) {
      await (await page.$(`[id="${id}"]`)).screenshot({ path: path.join(out, dir, `white-elephant-${id}.png`) });
    }
    await page.close(); console.log('rendered', dir);
  }
  await browser.close();
})();
