import { encode } from 'uqr';
import { base } from '$app/paths';
import { boxes, projects, site } from '$lib/content';
import { loadIcon } from '$lib/keytags/keytag';
import type { Box, Project } from '$lib/types';
import { yearText } from './label';
import { LAND } from './land';
import { barcode, pixelText, textWidth } from './pixels';

// All sizes in cells
const CELL = 10;
const COLUMNS = 120;
const ROWS = 100;
const LEFT = 2;
const TOP = 2;
const RIGHT = COLUMNS - LEFT;
const BOTTOM = ROWS - TOP;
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

// The same in the blocks of the globe
function drawPixels(ctx: CanvasRenderingContext2D, icon: HTMLImageElement, x: number, y: number, size: number, color: string) {
	const cell = CELL / 2;
	const count = Math.round(size / cell);
	const small = document.createElement('canvas');
	small.width = small.height = count;
	const ink = small.getContext('2d', { willReadFrequently: true })!;
	drawIcon(ink, icon, count / 2, count / 2, count, color);
	const { data } = ink.getImageData(0, 0, count, count);
	const [left, top] = [x, y].map((middle) => Math.round((middle - size / 2) / cell) * cell);
	ctx.fillStyle = color;
	for (let i = 0; i < count * count; i++) {
		if (data[i * 4 + 3] > 115) ctx.fillRect(left + (i % count) * cell, top + Math.floor(i / count) * cell, cell, cell);
	}
	ctx.fillStyle = INK;
}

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
			// The sea is crossed by meridians and parallels
			const grid = Math.abs(north - Math.round(north / 20) * 20) < 1.4 || Math.abs(east - Math.round(east / 20) * 20) * Math.cos(north * degrees) < 1.4 / Math.max(0.3, pz);
			if (rim || isLand(north, east) || grid) {
				ctx.fillRect(x + column * cell, y + row * cell, cell, cell);
			}
		}
	}
	const across = (place.east - middle) * degrees;
	const up = place.north * degrees;
	const px = Math.cos(up) * Math.sin(across);
	const py = Math.sin(up) * Math.cos(tilt) - Math.cos(up) * Math.cos(across) * Math.sin(tilt);
	const dot = { x: x + (px + 1) * radius * cell, y: y + (1 - py) * radius * cell };
	for (const [color, reach] of [[PAPER, 26], [SIGNAL, 17]] as const) {
		ctx.fillStyle = color;
		ctx.beginPath();
		ctx.arc(dot.x, dot.y, reach, 0, Math.PI * 2);
		ctx.fill();
	}
	ctx.fillStyle = INK;
	return dot;
}

// Winter terms span two years, everything else only names the year
function term(project: Project | Box) {
	const year = yearText(project).replace(/20(\d\d\/)/, '$1');
	if (year.includes('/')) return `WS ${year}`;
	return /\b(SoSe|SS)\b/.test(project.subtitle ?? '') ? `SS ${year}` : year;
}

const degreesText = (value: number, directions: string) =>
	`${Math.abs(value).toFixed(2)} ${directions[value < 0 ? 1 : 0]}`;

function wrap(text: string, letters: number) {
	const lines = [''];
	for (const word of text.split(/\s+/)) {
		const last = lines[lines.length - 1];
		if (last && last.length + 1 + word.length > letters) lines.push(word);
		else lines[lines.length - 1] = last ? `${last} ${word}` : word;
	}
	return lines;
}

export function drawCard(project: Project | Box, number: number, names: string[], { logo, icon }: CardArt) {
	const canvas = document.createElement('canvas');
	canvas.width = COLUMNS * CELL;
	canvas.height = ROWS * CELL;
	const ctx = canvas.getContext('2d')!;
	const fill = (x: number, y: number, width: number, height: number, color = INK) => {
		ctx.fillStyle = color;
		ctx.fillRect(x * CELL, y * CELL, width * CELL, height * CELL);
		ctx.fillStyle = INK;
	};
	// Lines between the fields, they start at the given place and grow to the right or down
	const across = (y: number, weight = 0.4, from = LEFT, to = RIGHT) => fill(from, y, to - from, weight);
	const down = (x: number, from: number, to: number, weight = 0.4) => fill(x, from, weight, to - from);
	const text = (value: string, x: number, y: number, cell: number, align?: 'left' | 'right' | 'center') =>
		pixelText(ctx, value, x * CELL, y * CELL, cell, align);

	const count = String(number).padStart(2, '0');
	const total = projects.length + boxes.length;
	const place = project.place ? PLACES[project.place] : undefined;
	// Term and number of the box
	const code = `${term(project).replace(/ (20)?|^20|\//g, '')}-${count}`;

	fill(0, 0, COLUMNS, ROWS, PAPER);
	across(TOP);
	across(BOTTOM - 0.4);
	down(LEFT, TOP, BOTTOM);
	down(RIGHT - 0.4, TOP, BOTTOM);

	// Sender, term and which side is up
	drawIcon(ctx, logo, 8.2 * CELL, 7.7 * CELL, 9 * CELL, INK);
	down(14, TOP, 13);
	text(site.name, 16, 4.2, 4);
	across(7.6, 0.2, 14, 56);
	text(`Archive box ${count}/${total}`, 16, 9, 3);
	down(56, TOP, 13);
	text(term(project), 104, 4.6, 9, 'right');
	down(106, TOP, 13);
	text('↑↑', 107.4, 4.6, 8);

	fill(LEFT, 13, RIGHT - LEFT, 4.6);
	ctx.fillStyle = PAPER;
	text('Eurobox 600 x 400 x 420 mm', 4, 14.2, 3);
	text(site.url.replace(/^https?:\/\//, ''), RIGHT - 2, 14.2, 3, 'right');
	ctx.fillStyle = INK;

	// The title fills the height, long ones get narrower
	const size = Math.min(20, Math.floor((112 * CELL) / textWidth(project.name, 1)));
	pixelText(ctx, project.name, 4 * CELL, 19.6 * CELL, size, 'left', 20);
	across(35, 0.2);
	text(names.length ? names.join(' + ') : (project.shortSubtitle ?? ''), 4, 36, 4);
	across(39.6, 1.2);

	// Pictogram, globe and the way to the page
	const top = 40.8;
	const bottom = 73;
	fill(LEFT, top, 34, bottom - top);
	if (icon) drawPixels(ctx, icon, 19 * CELL, ((top + bottom) / 2) * CELL, 22 * CELL, PAPER);
	if (place) {
		const dot = globe(ctx, 38 * CELL, 42.4 * CELL, 29 * CELL, place);
		// Two lines across the whole field aim at the place
		const [x, y] = [dot.x / CELL, dot.y / CELL];
		across(y - 0.15, 0.3, 36, x - 2.6);
		across(y - 0.15, 0.3, x + 2.6, 69);
		down(x - 0.15, top, y - 2.6, 0.3);
		down(x - 0.15, y + 2.6, bottom, 0.3);
	}
	down(69, top, bottom);

	// Boxes without a page lead to the archive until they have one
	const page = 'blocks' in project ? `/projects/${project.id}` : '/archive';
	const { data } = encode(site.url + page, { ecc: 'L', border: 0 });
	const module = 29 / data.length;
	data.forEach((row, y) =>
		row.forEach((dark, x) => {
			if (!dark) return;
			const [left, upper] = [x, y].map((at) => Math.round(at * module * CELL) / CELL);
			fill(72 + left, 42.4 + upper, Math.ceil(module * CELL) / CELL, Math.ceil(module * CELL) / CELL);
		})
	);

	// Place and what it is about
	across(bottom, 0.6, LEFT, 104);
	if (place) {
		text(project.place!, 4, 74.6, 4);
		text(place.country, 4, 78, 3);
		text(`${degreesText(place.north, 'NS')} / ${degreesText(place.east, 'EW')}`, 4, 81.8, 2.5);
		across(80.8, 0.2, LEFT, 36);
	}
	down(36, bottom, 85);
	const about = project.description?.replace(/"/g, '') ?? '';
	const lines = wrap(about, 36);
	// Long texts are printed smaller
	if (lines.length > 4) wrap(about, 43).forEach((line, i) => text(line, 38, 74.4 + i * 2.1, 2.5));
	else lines.forEach((line, i) => text(line, 38, 74.6 + i * 2.6, 3));

	// The place is in the upright barcode, term and number are in the lying one
	down(104, top, 85, 0.6);
	if (place) {
		ctx.save();
		ctx.translate(116 * CELL, 43.5 * CELL);
		ctx.rotate(Math.PI / 2);
		const position = [place.north, place.east].map((value) => Math.round(value * 100)).join('-');
		barcode(ctx, position, 0, 0, 39 * CELL, 10 * CELL);
		ctx.restore();
	}
	across(85, 1.2);
	barcode(ctx, code, 7 * CELL, 87.4 * CELL, 62 * CELL, 6.6 * CELL);
	text(code, 7, 95, 2.5);
	text(project.category ?? '', 69, 95, 2.5, 'right');
	down(74, 85, BOTTOM);

	// All boxes of the archive with this one marked
	for (let i = 0; i < total; i++) {
		const [x, y] = [76 + (i % 6) * 3.5, 87.6 + Math.floor(i / 6) * 3.3];
		fill(x, y, 2.7, 2.7);
		if (i !== number - 1) fill(x + 0.3, y + 0.3, 2.1, 2.1, PAPER);
	}
	fill(98, 85, RIGHT - 98, BOTTOM - 85);
	ctx.fillStyle = PAPER;
	text(count, 108, 87.2, 14, 'center');
	return canvas;
}
