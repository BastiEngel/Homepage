import { encode } from 'uqr';
import { base } from '$app/paths';
import { site } from '$lib/content';
import { loadIcon } from '$lib/keytags/keytag';
import type { Box, Project } from '$lib/types';
import { yearText } from './label';
import { LAND } from './land';
import { barcode, blockRect, pixelText, textWidth } from './pixels';

// All sizes in cells
const CELL = 10;
const COLUMNS = 120;
const ROWS = 100;
const EDGE = 5;
const RIGHT = COLUMNS - EDGE;
export const CARD_RATIO = COLUMNS / ROWS;

const INK = '#16181b';
const PAPER = '#f5f5f3';
const SIGNAL = '#ff3d1f';

// North and east in degrees
const PLACES: Record<string, { country: string; north: number; east: number }> = {
	Braunschweig: { country: 'Germany', north: 52.26, east: 10.52 },
	Essen: { country: 'Germany', north: 51.46, east: 7.01 },
	Kyoto: { country: 'Japan', north: 35.01, east: 135.77 },
	Vienna: { country: 'Austria', north: 48.21, east: 16.37 }
};

export type CardArt = Awaited<ReturnType<typeof cardArt>>;

/** The drawings on the label, they have to be loaded before it is printed. */
export async function cardArt({ emoji }: Project | Box) {
	const [logo, icon] = await Promise.all([loadIcon(`${base}/images/logo.svg`), emoji && loadIcon(base + emoji)]);
	return { logo, icon };
}

// As large as possible in a square around the middle, in one color
function drawIcon(ctx: CanvasRenderingContext2D, icon: HTMLImageElement, x: number, y: number, size: number, color: string) {
	const scale = size / Math.max(icon.width, icon.height);
	const tinted = document.createElement('canvas');
	tinted.width = icon.width * scale;
	tinted.height = icon.height * scale;
	const ink = tinted.getContext('2d')!;
	ink.drawImage(icon, 0, 0, tinted.width, tinted.height);
	ink.globalCompositeOperation = 'source-in';
	ink.fillStyle = color;
	ink.fillRect(0, 0, tinted.width, tinted.height);
	ctx.drawImage(tinted, x - tinted.width / 2, y - tinted.height / 2);
}

const isLand = (north: number, east: number) => {
	const column = Math.floor((((east + 180) % 360) + 360) % 360 / 2);
	const row = Math.min(89, Math.floor((90 - north) / 2));
	return !!(parseInt(LAND[row][column >> 2], 16) & (8 >> (column & 3)));
};

// The side of the earth where the project was made, with a dot on the place
function globe(ctx: CanvasRenderingContext2D, x: number, y: number, size: number, place: { north: number; east: number }) {
	const cell = CELL / 2;
	const count = size / cell;
	const radius = count / 2;
	const degrees = Math.PI / 180;
	// Turned a bit away, so the dot is off the middle and more land is in sight
	const tilt = place.north * 0.55 * degrees;
	const middle = place.east + 14 * Math.sign(60 - place.east);
	for (let row = 0; row < count; row++) {
		for (let column = 0; column < count; column++) {
			const px = (column + 0.5) / radius - 1;
			const py = 1 - (row + 0.5) / radius;
			const flat = px * px + py * py;
			if (flat > 1) continue;
			const pz = Math.sqrt(1 - flat);
			const north = Math.asin(py * Math.cos(tilt) + pz * Math.sin(tilt)) / degrees;
			const east = middle + Math.atan2(px, pz * Math.cos(tilt) - py * Math.sin(tilt)) / degrees;
			const rim = flat > (1 - 1.5 / radius) ** 2;
			// The sea is a loose grid of dots
			if (rim || isLand(north, east) || (row % 4 === 0 && column % 4 === 0)) {
				ctx.fillRect(x + column * cell, y + row * cell, cell, cell);
			}
		}
	}
	const across = (place.east - middle) * degrees;
	const up = place.north * degrees;
	const px = Math.cos(up) * Math.sin(across);
	const py = Math.sin(up) * Math.cos(tilt) - Math.cos(up) * Math.cos(across) * Math.sin(tilt);
	const snap = (value: number) => Math.round((value * radius + radius) - 0.5) * cell;
	const [dotX, dotY] = [x + snap(px), y + snap(-py)];
	for (const [color, reach] of [[PAPER, 4], [SIGNAL, 3]] as const) {
		ctx.fillStyle = color;
		blockRect(ctx, dotX - reach * cell, dotY - reach * cell, (2 * reach + 1) * cell, (2 * reach + 1) * cell, cell);
	}
	ctx.fillStyle = INK;
}

// Winter terms span two years, everything else only names the year
function term(project: Project | Box) {
	const year = yearText(project).replace(/20(\d\d\/)/, '$1');
	if (year.includes('/')) return `WS ${year}`;
	return /\b(SoSe|SS)\b/.test(project.subtitle ?? '') ? `SS ${year}` : year;
}

const degreesText = (value: number, directions: string) =>
	`${Math.abs(value).toFixed(2)} ${directions[value < 0 ? 1 : 0]}`;

export function drawCard(project: Project | Box, number: number, names: string[], { logo, icon }: CardArt) {
	const canvas = document.createElement('canvas');
	canvas.width = COLUMNS * CELL;
	canvas.height = ROWS * CELL;
	const ctx = canvas.getContext('2d')!;
	ctx.fillStyle = PAPER;
	blockRect(ctx, 0, 0, canvas.width, canvas.height, CELL);
	ctx.fillStyle = INK;
	const line = (y: number, height: number) => ctx.fillRect(EDGE * CELL, y * CELL, (RIGHT - EDGE) * CELL, height * CELL);
	const count = String(number).padStart(2, '0');

	drawIcon(ctx, logo, (EDGE + 5) * CELL, 10 * CELL, 10.5 * CELL, INK);
	pixelText(ctx, site.name, (EDGE + 13) * CELL, 8.25 * CELL, CELL / 2);
	pixelText(ctx, term(project), RIGHT * CELL, 6.5 * CELL, CELL, 'right');

	// The title fills the height, long ones get narrower
	line(17, 1);
	const room = (RIGHT - EDGE) * CELL;
	const half = CELL / 2;
	const size = Math.min(names.length ? 14 : 20, Math.floor(room / textWidth(project.name, 1)));
	pixelText(ctx, project.name, EDGE * CELL, (names.length ? 20.5 : 21) * CELL, size, 'left', names.length ? 14 : 20);
	if (names.length) pixelText(ctx, names.join(' + '), EDGE * CELL, 32.25 * CELL, half);
	line(38, 1);

	// Pictogram, globe and the way to the page
	const top = 43;
	blockRect(ctx, EDGE * CELL, top * CELL, 34 * CELL, 37 * CELL, CELL);
	if (icon) drawIcon(ctx, icon, (EDGE + 17) * CELL, (top + 18.5) * CELL, 26 * CELL, PAPER);

	const place = project.place ? PLACES[project.place] : undefined;
	if (place) {
		globe(ctx, 46 * CELL, top * CELL, 29 * CELL, place);
		pixelText(ctx, project.place!, 60.5 * CELL, (top + 31) * CELL, half * 0.8, 'center');
		pixelText(ctx, place.country, 60.5 * CELL, (top + 34.75) * CELL, half * 0.8, 'center');
	}

	// Boxes without a page lead to the archive until they have one
	const page = 'blocks' in project ? `/projects/${project.id}` : '/archive';
	const { data } = encode(site.url + page, { ecc: 'L', border: 0 });
	const module = (29 * CELL) / data.length;
	data.forEach((row, y) =>
		row.forEach((dark, x) => dark && ctx.fillRect(Math.round(86 * CELL + x * module), Math.round(top * CELL + y * module), Math.ceil(module), Math.ceil(module)))
	);
	if (place) {
		pixelText(ctx, degreesText(place.north, 'NS'), RIGHT * CELL, (top + 31) * CELL, half * 0.8, 'right');
		pixelText(ctx, degreesText(place.east, 'EW'), RIGHT * CELL, (top + 34.75) * CELL, half * 0.8, 'right');
	}

	// Term and number of the box, both are in the barcode as well
	line(83, 1);
	const code = `${term(project).replace(/ (20)?|^20|\//g, '')}-${count}`;
	barcode(ctx, code, EDGE * CELL, 87 * CELL, 80 * CELL, 84);
	pixelText(ctx, count, RIGHT * CELL, 87 * CELL, 12, 'right');
	return canvas;
}
