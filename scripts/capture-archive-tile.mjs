// Captures a screenshot of the archive's initial view (before any
// scrolling) and saves it as the homepage tile image for the "Archive"
// project, so that tile always reflects the current state of the archive
// instead of a manually maintained static image.
import puppeteer from 'puppeteer';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';

const URL = process.argv[2] || 'http://localhost:5173/archive';
const OUT = process.argv[3] || 'content/archive/images/tile.webp';

mkdirSync(dirname(OUT), { recursive: true });

const browser = await puppeteer.launch({
	headless: true,
	// The last flag allows 3D on servers without a graphics card
	args: ['--no-sandbox', '--disable-setuid-sandbox', '--enable-unsafe-swiftshader']
});
const page = await browser.newPage();
await page.setViewport({ width: 2048, height: 1365, deviceScaleFactor: 1 });
await page.goto(URL, { waitUntil: 'networkidle0', timeout: 30000 });

// Wait until the 3D scene has its textures and has faded in
await page.waitForSelector('[data-ready]', { timeout: 60000 });
await new Promise((r) => setTimeout(r, 3000));

// Hide the fixed nav bar and the font consent banner, so the tile shows just
// the archive itself.
await page.evaluate(() => {
	document.querySelector('.nav-bar')?.style.setProperty('display', 'none');
	document.querySelector('.consent-overlay')?.style.setProperty('display', 'none');
});

await page.screenshot({ path: OUT, type: 'webp' });
await browser.close();
console.log(`Archive tile screenshot saved: ${OUT}`);
