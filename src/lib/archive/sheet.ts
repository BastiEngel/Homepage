import { site } from '$lib/content';
import type { Box } from '$lib/types';
import { INK, PAPER, SIGNAL } from './card';

const WIDTH = 1000;
const HEIGHT = 1400;
// Of the line around everything
const FRAME = { inset: 28, line: 4 };
const LEFT = 80;
const RIGHT = WIDTH - LEFT;

/** The sheet of paper in the box of a project that has no page yet, with everything about it in short. */
export async function drawSheet(project: Box) {
	const font = (size: number, weight = 400) => `${weight} ${size}px '${site.fonts.body}', sans-serif`;
	await Promise.all([400, 700].map((weight) => document.fonts.load(font(40, weight)))).catch(() => {});
	const canvas = document.createElement('canvas');
	canvas.width = WIDTH;
	canvas.height = HEIGHT;
	const ctx = canvas.getContext('2d')!;
	ctx.fillStyle = PAPER;
	ctx.fillRect(0, 0, WIDTH, HEIGHT);

	ctx.fillStyle = SIGNAL;
	ctx.fillRect(FRAME.inset, FRAME.inset, WIDTH - FRAME.inset * 2, 112);
	ctx.fillStyle = PAPER;
	ctx.font = font(50, 700);
	ctx.fillText('Coming soon', LEFT, 102);

	ctx.fillStyle = INK;
	ctx.fillRect(FRAME.inset, FRAME.inset + 112, WIDTH - FRAME.inset * 2, FRAME.line);
	ctx.font = font(100, 700);
	ctx.font = font(Math.min(100, (100 * (RIGHT - LEFT)) / ctx.measureText(project.name).width), 700);
	ctx.fillText(project.name, LEFT, 258);

	function paragraph(text: string, y: number, height: number) {
		let line = '';
		for (const word of text.split(/\s+/)) {
			const longer = line ? `${line} ${word}` : word;
			if (line && ctx.measureText(longer).width > RIGHT - LEFT) {
				ctx.fillText(line, LEFT, y);
				y += height;
				line = word;
			} else line = longer;
		}
		ctx.fillText(line, LEFT, y);
		return y + height;
	}

	let y = 335;
	if (project.shortSubtitle) {
		ctx.font = font(42, 700);
		y = paragraph(project.shortSubtitle, y, 52) + 14;
	}
	const facts = { Year: project.subtitle, Place: project.place, Field: project.category, With: project.team };
	for (const [name, value] of Object.entries(facts)) {
		if (!value) continue;
		ctx.fillRect(LEFT, y - 36, RIGHT - LEFT, 2);
		ctx.font = font(32, 700);
		ctx.fillText(name, LEFT, y + 8);
		ctx.font = font(32);
		ctx.fillText(value, LEFT + 150, y + 8);
		y += 58;
	}
	ctx.fillRect(LEFT, y - 36, RIGHT - LEFT, 2);
	y += 34;
	ctx.font = font(36);
	for (const text of [project.description, project.about]) if (text) y = paragraph(text, y, 50) + 22;
	// Cut off below the text
	const sheet = document.createElement('canvas');
	sheet.width = WIDTH;
	sheet.height = Math.min(HEIGHT, y + 30);
	const paper = sheet.getContext('2d')!;
	paper.drawImage(canvas, 0, 0);
	paper.strokeStyle = INK;
	paper.lineWidth = FRAME.line;
	paper.strokeRect(FRAME.inset, FRAME.inset, WIDTH - FRAME.inset * 2, sheet.height - FRAME.inset * 2);
	return sheet;
}
