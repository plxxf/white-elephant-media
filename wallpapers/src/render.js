// Renders src/wallpapers.html to iphone/ (1179x2556) and 9x16/ (1080x1920) PNGs.
// usage: node src/render.js [outDir]
const { chromium } = require('playwright');
const path = require('path'); const fs = require('fs');
const jobs = [['iphone', 2167.5, 1.179], ['9x16', 1778, 1.08]];
(async () => {
  const out = path.resolve(process.argv[2] || path.join(__dirname, '..'));
  const browser = await chromium.launch();
  for (const [dir, h, scale] of jobs) {
    fs.mkdirSync(path.join(out, dir), { recursive: true });
    const page = await browser.newPage({ viewport: { width: 1100, height: 2300 }, deviceScaleFactor: scale });
    await page.goto('file://' + path.join(__dirname, 'wallpapers.html') + '?h=' + h, { waitUntil: 'networkidle' });
    await page.evaluate(() => document.fonts.ready); await page.waitForTimeout(400);
    for (const id of await page.$$eval('.pin', els => els.map(e => e.id))) {
      await (await page.$(`[id="${id}"]`)).screenshot({ path: path.join(out, dir, `ellie-wallpaper-${id}.png`) });
    }
    await page.close(); console.log('rendered', dir);
  }
  await browser.close();
})();
