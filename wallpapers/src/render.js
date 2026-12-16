// Renders the wallpapers.
//   wallpapers.html -> 2x3/ (1000x1500 @2x) and 9x16/ (1000x1778 @2x)   Pinterest pins with text
//   phone.html      -> phone/9x16/ (1080x1920) and phone/iphone/ (1179x2556)   simple phone wallpapers
// usage: node src/render.js [outDir]
const { chromium } = require('playwright');
const path = require('path'); const fs = require('fs');
const jobs = [
  ['wallpapers.html', '2x3', 1500, 2],
  ['wallpapers.html', '9x16', 1778, 2],
  ['phone.html', 'phone/9x16', 1778, 1.08],
  ['phone.html', 'phone/iphone', 2167.5, 1.179],
];
(async () => {
  const out = path.resolve(process.argv[2] || path.join(__dirname, '..'));
  const only = process.argv[3];
  const browser = await chromium.launch();
  for (const [file, dir, h, scale] of jobs) {
    if (only && !file.startsWith(only)) continue;
    fs.mkdirSync(path.join(out, dir), { recursive: true });
    const page = await browser.newPage({ viewport: { width: 1100, height: 2300 }, deviceScaleFactor: scale });
    await page.goto('file://' + path.join(__dirname, file) + '?h=' + h, { waitUntil: 'networkidle' });
    await page.evaluate(() => document.fonts.ready); await page.waitForTimeout(400);
    const prefix = file === 'phone.html' ? 'ellie-wallpaper-' : 'white-elephant-';
    for (const id of await page.$$eval('.pin', els => els.map(e => e.id))) {
      await (await page.$(`[id="${id}"]`)).screenshot({ path: path.join(out, dir, `${prefix}${id}.png`) });
    }
    await page.close(); console.log('rendered', dir);
  }
  await browser.close();
})();
