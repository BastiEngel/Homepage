import { boxes, projects, site } from '$lib/content';
import type { Box } from '$lib/types';
import { CELL, INK, PAPER, PLACES, SIGNAL, drawIcon, globe, year, type CardArt } from './card';
import { barcode, pixelText, textWidth } from './pixels';

// All sizes in cells, as on the label
const COLUMNS = 100;
const ROWS = 160;
const LEFT = 2;
const TOP = 2;
const RIGHT = COLUMNS - LEFT;
const MARGIN = 5;
const EDGE = 1.2;
// All fields begin at one of four columns
const COLUMN = [2, 26, 50, 74];

/** The sheet of paper in the box of a project that has no page yet, made like the label on the outside. */
export async function drawSheet(project: Box, number: number, { logo, icon }: CardArt) {
	const font = `500 ${3.5 * CELL}px '${site.fonts.body}', sans-serif`;
	await document.fonts.load(font).catch(() => {});
	const canvas = document.createElement('canvas');
	canvas.width = COLUMNS * CELL;
	canvas.height = ROWS * CELL;
	const ctx = canvas.getContext('2d')!;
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
	const count = String(number).padStart(2, '0');
	const total = projects.length + boxes.length;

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
	fill(COLUMN[2], 15, RIGHT - COLUMN[2], 6, SIGNAL);
	ctx.fillStyle = PAPER;
	text(project.category ?? '', MARGIN, 16.6, 4);
	text('Coming soon', (COLUMN[2] + RIGHT) / 2, 16.3, 5, 'center');
	ctx.fillStyle = INK;

	// The title fills the height, long ones get narrower
	const width = RIGHT - MARGIN - 3;
	pixelText(ctx, project.name, MARGIN * CELL, 23.6 * CELL, fitting(project.name, width, 18), 'left', 18);
	let y = 38.8;
	if (project.shortSubtitle) {
		across(y);
		text(project.shortSubtitle, MARGIN, y + 1.8, fitting(project.shortSubtitle, width, 4));
		y += 6;
	}
	across(y, 1.2);
	y += 1.2;

	// Pictogram, globe and facts, each field as wide as one or two columns
	const height = COLUMN[1] - COLUMN[0];
	fill(LEFT, y, height, height);
	if (icon) drawIcon(ctx, icon, (LEFT + height / 2) * CELL, (y + height / 2) * CELL, 16 * CELL, PAPER);
	const where = project.place ? PLACES[project.place] : undefined;
	if (where) {
		const dot = globe(ctx, (COLUMN[1] + 1.5) * CELL, (y + 1.5) * CELL, 21 * CELL, where);
		// Two lines across the whole field aim at the place
		const [aimX, aimY] = [dot.x / CELL, dot.y / CELL];
		across(aimY - 0.15, 0.3, COLUMN[1], aimX - 2.6);
		across(aimY - 0.15, 0.3, aimX + 2.6, COLUMN[2]);
		down(aimX - 0.15, y, aimY - 2.6, 0.3);
		down(aimX - 0.15, aimY + 2.6, y + height, 0.3);
	}
	down(COLUMN[2], y, y + height);
	const term = project.subtitle?.replace('SoSe', 'Summer Semester').replace('WiSe', 'Winter Semester');
	const place = [project.place, where?.country].filter(Boolean).join(', ');
	const facts = Object.entries({ Time: term, Place: place, With: project.team }).filter(([, value]) => value);
	const row = height / facts.length;
	facts.forEach(([name, value], i) => {
		const top = y + i * row;
		if (i) across(top, 0.4, COLUMN[2]);
		text(name, COLUMN[2] + 2, top + row / 2 - 2.6, 2);
		text(value!, COLUMN[2] + 2, top + row / 2 - 0.2, fitting(value!, RIGHT - COLUMN[2] - 4, 3));
	});
	y += height;
	across(y, 1.2);
	y += 1.2;

	// Longer texts are meant to be read, so they keep the font of the site
	ctx.font = font;
	for (const [i, paragraph] of [project.description, project.about].filter((text) => !!text).entries()) {
		if (i) across(y);
		y += 5.6;
		let line = '';
		const print = () => {
			ctx.fillText(line, MARGIN * CELL, y * CELL);
			y += 4.8;
		};
		for (const word of paragraph!.split(/\s+/)) {
			const longer = line ? `${line} ${word}` : word;
			if (line && ctx.measureText(longer).width > width * CELL) {
				print();
				line = word;
			} else line = longer;
		}
		print();
		y -= 1.8;
	}

	// The same code as on the label, all boxes with this one marked, and its number
	const end = y + 13.2;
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

	// The frame around everything
	across(TOP, EDGE);
	across(end - EDGE, EDGE);
	down(LEFT, TOP, end, EDGE);
	down(RIGHT - EDGE, TOP, end, EDGE);

	// Cut off below the code
	const sheet = document.createElement('canvas');
	sheet.width = canvas.width;
	sheet.height = Math.round((end + TOP) * CELL);
	sheet.getContext('2d')!.drawImage(canvas, 0, 0);
	return sheet;
}
