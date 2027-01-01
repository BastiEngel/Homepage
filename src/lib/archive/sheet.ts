import { boxed, site } from '$lib/content';
import type { Box } from '$lib/types';
import { CELL, INK, PAPER, PLACES, SIGNAL, drawIcon, globe, year, type CardArt } from './card';
import { barcode, pixelText, textWidth } from './pixels';

// All sizes in cells, as on the label
const COLUMNS = 100;
const ROWS = 190;
const LEFT = 2;
const TOP = 2;
const RIGHT = COLUMNS - LEFT;
const MARGIN = 5;
const EDGE = 1.2;
// Twice as many pixels as the label, small letters are read here
const FINE = 2;
const FONT = 'Satoshi';
// The part with the barcode is so high, and the text gets this small at most
const CODE = 13.2;
const SMALLEST = 0.72;
// All fields begin at one of four columns
const COLUMN = [2, 26, 50, 74];

/** The sheet of paper in the box of a project that doesn't lead to its page right away, made like the label on the outside. It gets smaller letters and no code if it would be higher than `tallest`, as a share of its width. */
export async function drawSheet(project: Box, number: number, { logo, icon }: CardArt, tallest = Infinity) {
	const canvas = document.createElement('canvas');
	canvas.width = COLUMNS * CELL * FINE;
	canvas.height = ROWS * CELL * FINE;
	const ctx = canvas.getContext('2d')!;
	ctx.scale(FINE, FINE);
	await document.fonts.load(`40px ${FONT}`).catch(() => {});
	const fill = (x: number, y: number, width: number, height: number, color = INK) => {
		ctx.fillStyle = color;
		ctx.fillRect(x * CELL, y * CELL, width * CELL, height * CELL);
		ctx.fillStyle = INK;
	};
	const across = (y: number, weight = 0.4, from = LEFT, to = RIGHT) => fill(from, y, to - from, weight);
	const down = (x: number, from: number, to: number, weight = 0.4) => fill(x, from, weight, to - from);
	const text = (value: string, x: number, y: number, cell: number, align?: 'left' | 'right' | 'center') =>
		pixelText(ctx, value, x * CELL, y * CELL, cell, align);
	// The largest size up to the given one that fits into the width
	const fitting = (value: string, width: number, cell: number) =>
		Math.min(cell, Math.floor((width * CELL) / textWidth(value, 1)));
	// Whole sentences in the font of the website, y is the upper edge of the first line
	const setFont = (size: number) => (ctx.font = `${size * CELL}px ${FONT}, sans-serif`);
	const lines = (value: string, width: number, size: number) => {
		setFont(size);
		const found = [''];
		for (const word of value.split(/\s+/)) {
			const longer = `${found[found.length - 1]} ${word}`.trim();
			if (ctx.measureText(longer).width > width * CELL && found[found.length - 1]) found.push(word);
			else found[found.length - 1] = longer;
		}
		return found;
	};
	const write = (value: string, x: number, y: number, size: number) => {
		setFont(size);
		ctx.textBaseline = 'alphabetic';
		ctx.fillText(value, x * CELL, (y + size * 0.8) * CELL);
	};
	const count = String(number).padStart(2, '0');
	const total = boxed.length;

	fill(0, 0, COLUMNS, ROWS, PAPER);

	// Sender and year
	drawIcon(ctx, logo, 9 * CELL, 8.6 * CELL, 9 * CELL, INK);
	down(COLUMN[0] + 13.4, TOP, 15);
	text(site.name, 17.6, 5, 4);
	text(`Archive box ${count}/${total}`, 17.6, 9.8, 3);
	down(COLUMN[2], TOP, 15);
	text(year(project), COLUMN[3] - 1.6, 5.4, 9, 'right');
	down(COLUMN[3], TOP, 15);
	text('↑↑', (COLUMN[3] + RIGHT) / 2, 5, 9, 'center');

	fill(LEFT, 15, RIGHT - LEFT, 6);
	if (!project.page) fill(COLUMN[2], 15, RIGHT - COLUMN[2], 6, SIGNAL);
	ctx.fillStyle = PAPER;
	text(project.category ?? '', MARGIN, 16.6, 4);
	if (!project.page) text('Coming soon', (COLUMN[2] + RIGHT) / 2, 16.3, 5, 'center');
	ctx.fillStyle = INK;

	// Small, the text needs the space. Long ones get narrower
	const width = RIGHT - MARGIN - 3;
	pixelText(ctx, project.name, MARGIN * CELL, 23.4 * CELL, fitting(project.name, width, 10), 'left', 10);
	let y = 32.6;
	if (project.shortSubtitle) {
		across(y);
		text(project.shortSubtitle, MARGIN, y + 1.8, fitting(project.shortSubtitle, width, 5));
		y += 6.8;
	}
	across(y, 1.2);
	y += 1.2;

	// Pictogram, globe and facts, each field as wide as one or two columns
	const side = COLUMN[1] - COLUMN[0];
	const where = project.place ? PLACES[project.place] : undefined;
	const term = project.subtitle?.replace('SoSe', 'Summer Semester').replace('WiSe', 'Winter Semester');
	const place = [project.place, where?.country].filter(Boolean).join(', ');
	// Two names below each other rather than small
	const size = tallest < 1.6 ? 3.5 : 3.9;
	const facts = Object.entries({ Time: term, Place: place, With: project.team })
		.filter(([, value]) => value)
		.map(([name, value]) => ({ name, rows: lines(value!, RIGHT - COLUMN[2] - 4, size) }));
	const needed = facts.map(({ rows }) => 4.6 + rows.length * size);
	const sum = needed.reduce((all, one) => all + one, 0);
	const height = Math.max(side, sum);
	fill(LEFT, y, side, height);
	if (icon) drawIcon(ctx, icon, (LEFT + side / 2) * CELL, (y + height / 2) * CELL, 16 * CELL, PAPER);
	if (where) {
		const dot = globe(ctx, (COLUMN[1] + 1.5) * CELL, (y + (height - 21) / 2) * CELL, 21 * CELL, where);
		// Two lines across the whole field aim at the place
		const [aimX, aimY] = [dot.x / CELL, dot.y / CELL];
		across(aimY - 0.15, 0.3, COLUMN[1], aimX - 2.6);
		across(aimY - 0.15, 0.3, aimX + 2.6, COLUMN[2]);
		down(aimX - 0.15, y, aimY - 2.6, 0.3);
		down(aimX - 0.15, aimY + 2.6, y + height, 0.3);
	}
	down(COLUMN[2], y, y + height);
	let top = y;
	facts.forEach(({ name, rows }, i) => {
		if (i) across(top, 0.4, COLUMN[2]);
		const spare = (height - sum) / facts.length;
		const start = top + 1.3 + spare / 2;
		text(name, COLUMN[2] + 2, start, 2.2);
		rows.forEach((line, j) => write(line, COLUMN[2] + 2, start + 2.2 + j * size, size));
		top += needed[i] + spare;
	});
	y += height;
	across(y, 1.2);
	y += 1.2;

	// In short what it is, then smaller the longer text
	const paragraphs = [project.description, project.about].flatMap((paragraph, i) => (paragraph ? { paragraph, size: i ? 4.9 : 5.6 } : []));
	const most = tallest * COLUMNS - TOP - y;
	const high = (share: number) => paragraphs.reduce((sum, { paragraph, size }) => sum + 3.6 + lines(paragraph, width, size * share).length * size * share * 1.28, 0);
	let share = 1;
	while (share > SMALLEST && high(share) + EDGE > most) share -= 0.02;
	const isShort = high(share) + CODE > most;
	paragraphs.forEach(({ paragraph, size }, i) => {
		if (i) across(y);
		y += 2;
		for (const line of lines(paragraph, width, size * share)) {
			write(line, MARGIN, y, size * share);
			y += size * share * 1.28;
		}
		y += 1.6;
	});

	// The same code as on the label, all boxes with this one marked, and its number
	const end = y + (isShort ? EDGE : CODE);
	if (!isShort) {
		across(y, 1.2);
		const code = `${year(project)}-${count}`;
		barcode(ctx, code, MARGIN * CELL, (y + 2.8) * CELL, (COLUMN[2] - MARGIN - 3) * CELL, 6 * CELL);
		text(code, MARGIN, y + 9.6, 2.5);
		down(COLUMN[2], y, end);
		for (let i = 0; i < total; i++) {
			const [left, top] = [COLUMN[2] + 1.6 + (i % 7) * 3.1, y + 2.4 + Math.floor(i / 7) * 3.2];
			fill(left, top, 2.6, 2.6);
			if (i !== number - 1) fill(left + 0.3, top + 0.3, 2, 2, PAPER);
		}
		fill(COLUMN[3], y, RIGHT - COLUMN[3], end - y);
		ctx.fillStyle = PAPER;
		text(count, (COLUMN[3] + RIGHT) / 2, y + 2.4, 13, 'center');
		ctx.fillStyle = INK;
	}

	// The frame around everything
	across(TOP, EDGE);
	across(end - EDGE, EDGE);
	down(LEFT, TOP, end, EDGE);
	down(RIGHT - EDGE, TOP, end, EDGE);

	// Cut off below the code
	const sheet = document.createElement('canvas');
	sheet.width = canvas.width;
	sheet.height = Math.round((end + TOP) * CELL * FINE);
	sheet.getContext('2d')!.drawImage(canvas, 0, 0);
	return sheet;
}
