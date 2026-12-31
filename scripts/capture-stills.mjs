// Takes the pictures of the contents that closed boxes in the archive show.
// Run it again when a box is new or its contents have changed:
//   node scripts/capture-stills.mjs
// The dev server has to be running, and a computer with a graphics card.
import { writeFile } from 'node:fs/promises';
import puppeteer from 'puppeteer';

const URL = process.argv[2] || 'http://localhost:5173/archive';
const OUT = 'src/lib/archive/stills';

const browser = await puppeteer.launch({ headless: 'shell', args: ['--use-angle=metal', '--enable-gpu'], protocolTimeout: 300000 });
const page = await browser.newPage();
page.on('pageerror', (error) => console.error(error.message));
await page.goto(URL, { waitUntil: 'load', timeout: 30000 });
await page.waitForSelector('[data-ready]', { timeout: 60000 });
const { images, list } = await page.evaluate(async () => {
	const { takeStills } = await import('/src/lib/archive/take-stills.ts');
	return takeStills();
});
await browser.close();
for (const [look, image] of Object.entries(images)) await writeFile(`${OUT}/${look}.webp`, Buffer.from(image, 'base64'));
await writeFile(`${OUT}/stills.json`, JSON.stringify(list, null, '\t') + '\n');
console.log(`Saved ${list.names.length} pictures in ${OUT}`);
