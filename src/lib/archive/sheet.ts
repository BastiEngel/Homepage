import { boxes, projects, site } from '$lib/content';
import type { Box } from '$lib/types';
import { CELL, INK, PAPER, PLACES, SIGNAL, drawIcon, year, type CardArt } from './card';
import { barcode, pixelText, textWidth } from './pixels';

// All sizes in cells, as on the label
const COLUMNS = 100;
const ROWS = 160;
const LEFT = 2;
const TOP = 2;
const RIGHT = COLUMNS - LEFT;
const MARGIN = 5;
const FACT = 5.6;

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

	fill(0, 0, COLUMNS, ROWS, PAPER);

	// Sender, year and which side is up
	drawIcon(ctx, logo, 8.2 * CELL, 7.7 * CELL, 9 * CELL, INK);
	down(14, TOP, 13);
	text(site.name, 16, 4.2, 4);
	across(7.6, 0.2, 14, 56);
	text(`Archive box ${count}/${projects.length + boxes.length}`, 16, 9, 3);
	down(56, TOP, 13);
	text(year(project), 83.5, 4.6, 9, 'right');
	down(86, TOP, 13);
	text('↑↑', 87.4, 4.6, 8);

	fill(LEFT, 13, RIGHT - LEFT, 6);
	fill(56, 13, RIGHT - 56, 6, SIGNAL);
	ctx.fillStyle = PAPER;
	text(project.category ?? '', MARGIN, 14.6, 4);
	text('Coming soon', (56 + RIGHT) / 2, 14.3, 5, 'center');
	ctx.fillStyle = INK;

	// The title fills the height, long ones get narrower
	const width = RIGHT - MARGIN - 3;
	pixelText(ctx, project.name, MARGIN * CELL, 21.6 * CELL, fitting(project.name, width, 18), 'left', 18);
	let y = 36.8;
	if (project.shortSubtitle) {
		across(y, 0.2);
		text(project.shortSubtitle, MARGIN, y + 1.7, fitting(project.shortSubtitle, width, 4));
		y += 6;
	}
	across(y, 1.2);
	y += 1.2;

	// Pictogram and facts
	const term = project.subtitle?.replace('SoSe', 'Summer Semester').replace('WiSe', 'Winter Semester');
	const country = project.place && PLACES[project.place]?.country;
	const place = [project.place, country].filter(Boolean).join(', ');
	const facts = Object.entries({ Time: term, Place: place, With: project.team }).filter(([, value]) => value);
	const height = Math.max(3, facts.length) * FACT;
	fill(LEFT, y, 20, height);
	if (icon) drawIcon(ctx, icon, 12 * CELL, (y + height / 2) * CELL, 13 * CELL, PAPER);
	down(37, y, y + height);
	const row = height / facts.length;
	facts.forEach(([name, value], i) => {
		const top = y + i * row;
		if (i) across(top, 0.2, 22);
		text(name, 24, top + (row - 2.1) / 2, 3);
		const cell = fitting(value!, RIGHT - 39 - 2, 4);
		text(value!, 39, top + (row - cell * 0.7) / 2, cell);
	});
	y += height;
	across(y, 0.6);
	y += 6.4;

	// Longer texts are meant to be read, so they keep the font of the site
	ctx.font = font;
	for (const paragraph of [project.description, project.about]) {
		if (!paragraph) continue;
		let line = '';
		const print = () => {
			ctx.fillText(line, MARGIN * CELL, y * CELL);
			y += 4.8;
		};
		for (const word of paragraph.split(/\s+/)) {
			const longer = line ? `${line} ${word}` : word;
			if (line && ctx.measureText(longer).width > width * CELL) {
				print();
				line = word;
			} else line = longer;
		}
		print();
		y += 1.8;
	}

	// The same code as on the label
	y -= 2.6;
	const end = y + 13;
	across(y, 1.2);
	const code = `${year(project)}-${count}`;
	barcode(ctx, code, 5 * CELL, (y + 2.6) * CELL, 60 * CELL, 6 * CELL);
	text(code, 5, y + 9.6, 2.5);
	fill(78, y, RIGHT - 78, end - y);
	ctx.fillStyle = PAPER;
	text(count, 88, y + 2.2, 13, 'center');
	ctx.fillStyle = INK;

	across(TOP);
	across(end - 0.4);
	down(LEFT, TOP, end);
	down(RIGHT - 0.4, TOP, end);

	// Cut off below the code
	const sheet = document.createElement('canvas');
	sheet.width = canvas.width;
	sheet.height = Math.round((end + TOP) * CELL);
	sheet.getContext('2d')!.drawImage(canvas, 0, 0);
	return sheet;
}
