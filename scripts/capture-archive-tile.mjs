// Captures the first view of the archive for its tile on the main page, once
// light and once dark. Run it again when a new box is in front:
//   node scripts/capture-archive-tile.mjs
// The dev server has to be running, and a computer with a graphics card.
import { writeFile } from 'node:fs/promises';
import puppeteer from 'puppeteer';

const URL = process.argv[2] || 'http://localhost:5173/archive';
const OUT = 'content/archive/images';

const browser = await puppeteer.launch({ headless: 'shell', args: ['--use-angle=metal', '--enable-gpu'] });
const pictures = [];
for (const [scheme, name] of [['light', 'tile'], ['dark', 'tile-dark']]) {
	const page = await browser.newPage();
	await page.emulateMediaFeatures([{ name: 'prefers-color-scheme', value: scheme }]);
	// Wider than most windows, the picture fills their height when it is opened
	await page.setViewport({ width: 1600, height: 800, deviceScaleFactor: 1.5 });
	await page.goto(URL, { waitUntil: 'load', timeout: 30000 });
	await page.waitForSelector('[data-ready]', { timeout: 60000 });
	// The boxes get their contents one after the other
	await new Promise((r) => setTimeout(r, 8000));
	// Only the 3D view, without the navigation and the banner
	await page.addStyleTag({ content: '.nav-bar, .consent-overlay { display: none !important }' });
	pictures.push([`${OUT}/${name}.webp`, await page.screenshot({ type: 'webp', quality: 92 })]);
	await page.close();
}
await browser.close();
// Saved at the end, a new file reloads the page
for (const [file, picture] of pictures) await writeFile(file, picture);
