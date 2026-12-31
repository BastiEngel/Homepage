import { archiveBoxes, newestFirst } from './entries';
import { createStairs } from './stairs';
import { RANGE, TILE, stillName } from './stills';

// Takes the pictures for stills.ts, only scripts/capture-stills.mjs uses this
const toSrgb = (value: number) => (value <= 0.0031308 ? value * 12.92 : 1.055 * value ** (1 / 2.4) - 0.055);

export async function takeStills() {
	const entries = archiveBoxes(newestFirst);
	const canvas = document.createElement('canvas');
	const stairs = createStairs(canvas, entries, { onLost: () => {} });
	stairs.resize(390, 844);
	const views = entries.flatMap(({ project: { id } }, index) =>
		[undefined, ...(id === 'binvisible' ? [0, 1] : [])].map((below) => ({ index, below, name: stillName(id, below) }))
	);
	const rows = Math.ceil(views.length / TILE.columns);
	const names = views.map(({ name }) => name);
	const dim = { day: 1, night: 1 };
	const images: Record<string, string> = {};
	for (const look of ['day', 'night'] as const) {
		stairs.setDark(look === 'night');
		const sheet = new OffscreenCanvas(TILE.width * TILE.columns, TILE.height * rows);
		const context = sheet.getContext('2d')!;
		const sum = { lit: 0, unlit: 0 };
		for (const [i, { index, below }] of views.entries()) {
			const pixels = await stairs.take(index, below, true);
			const unlit = await stairs.take(index, below, false);
			const tile = new ImageData(TILE.width, TILE.height);
			for (let k = 0; k < pixels.length; k += 4) {
				// The image starts at the top
				const y = TILE.height - 1 - Math.floor(k / 4 / TILE.width);
				const to = (y * TILE.width + ((k / 4) % TILE.width)) * 4;
				const alpha = pixels[k + 3];
				if (alpha < 0.5) continue;
				for (let c = 0; c < 3; c++) {
					const value = Math.min(RANGE, pixels[k + c] / alpha);
					tile.data[to + c] = toSrgb(value / RANGE) * 255;
					sum.lit += value;
					sum.unlit += Math.min(RANGE, unlit[k + c] / alpha);
				}
				tile.data[to + 3] = 255;
			}
			context.putImageData(tile, (i % TILE.columns) * TILE.width, Math.floor(i / TILE.columns) * TILE.height);
		}
		dim[look] = +(sum.unlit / sum.lit).toFixed(3);
		const blob = await sheet.convertToBlob({ type: 'image/webp', quality: 0.85 });
		images[look] = await new Promise<string>((done) => {
			const reader = new FileReader();
			reader.onload = () => done((reader.result as string).split(',')[1]);
			reader.readAsDataURL(blob);
		});
	}
	stairs.dispose();
	return { images, list: { names, dim } };
}
