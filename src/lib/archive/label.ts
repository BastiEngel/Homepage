import type { Box, Project } from '$lib/types';

export const LABEL_WIDTH = 1200;
export const LABEL_HEIGHT = 840;

const INK = '#1a1a1a';
const HAND = "'Caveat', cursive";

export function yearText(project: Project | Box): string {
	return project.subtitle?.match(/20\d{2}(\/\d{2})?/)?.[0] ?? '';
}

// "2024/25" spans into the next year, so it sorts after plain "2024".
export function yearValue(project: Project | Box): number {
	const [year, next] = yearText(project).split('/');
	return Number(year) + (next ? 0.5 : 0);
}

// The discipline tagline is the first line after the role that contains "|".
// Lines without one are credits.
function category(project: Project): string {
	const lines = project.subtitle?.split('\n') ?? [];
	return lines.slice(1).find((line) => line.includes('|')) ?? lines[1] ?? lines[0] ?? '';
}

// Slight per-character jitter, so repeated letters don't look like a font.
// Seeded by character and position, so it's the same on every redraw.
function handwrite(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, size: number) {
	ctx.font = `600 ${size}px ${HAND}`;
	[...text].forEach((ch, i) => {
		const h = (i * 131 + ch.charCodeAt(0) * 7) % 100;
		ctx.save();
		ctx.translate(x, y + (((h * 3) % 7) - 3) * size * 0.012);
		ctx.rotate(((h % 9) - 4) * 0.018);
		ctx.fillText(ch, 0, 0);
		ctx.restore();
		x += ctx.measureText(ch).width;
	});
}

function wrap(ctx: CanvasRenderingContext2D, text: string, width: number, size: number): string[] {
	ctx.font = `600 ${size}px ${HAND}`;
	const lines: string[] = [];
	let line = '';
	for (const word of text.split(/\s+/)) {
		const next = line ? `${line} ${word}` : word;
		if (line && ctx.measureText(next).width > width) {
			lines.push(line);
			line = word;
		} else {
			line = next;
		}
	}
	return line ? [...lines, line] : lines;
}

// Writes as large as possible, so that nothing is cut off.
function fitted(
	ctx: CanvasRenderingContext2D,
	text: string,
	box: { x: number; y: number; width: number; height: number },
	size: number
) {
	let lines = wrap(ctx, text, box.width, size);
	const tooBig = () =>
		lines.length * size * 0.95 > box.height ||
		lines.some((line) => ctx.measureText(line).width > box.width);
	while (size > 20 && tooBig()) {
		size -= 2;
		lines = wrap(ctx, text, box.width, size);
	}
	lines.forEach((line, i) => handwrite(ctx, line, box.x, box.y + size * (0.78 + i * 0.95), size));
}

export function drawLabel(canvas: HTMLCanvasElement, project: Project) {
	canvas.width = LABEL_WIDTH;
	canvas.height = LABEL_HEIGHT;
	const ctx = canvas.getContext('2d')!;
	ctx.fillStyle = '#f1eee8';
	ctx.fillRect(0, 0, LABEL_WIDTH, LABEL_HEIGHT);

	const left = 50;
	const top = 76;
	const width = LABEL_WIDTH - 2 * left;
	const height = LABEL_HEIGHT - top - 50;
	const split = left + width * 0.72;
	const rows = [0, 170, 300, 430, height].map((y) => top + y);

	ctx.strokeStyle = INK;
	ctx.lineWidth = 4;
	ctx.strokeRect(left, top, width, height);
	ctx.beginPath();
	for (const y of rows.slice(1, -1)) {
		ctx.moveTo(left, y);
		ctx.lineTo(left + width, y);
	}
	ctx.moveTo(split, rows[0]);
	ctx.lineTo(split, rows[1]);
	ctx.stroke();

	const field = (name: string, text: string, row: number, size: number, x = left, right = left + width) => {
		ctx.fillStyle = INK;
		ctx.font = "400 17px 'Satoshi', sans-serif";
		ctx.letterSpacing = '2px';
		ctx.fillText(name.toUpperCase(), x + 20, rows[row + 1] - 13);
		ctx.letterSpacing = '0px';
		const box = { x: x + 20, y: rows[row] + 12, width: right - x - 40, height: rows[row + 1] - rows[row] - 46 };
		fitted(ctx, text, box, size);
	};
	field('title', project.name, 0, 124, left, split);
	field('year', yearText(project), 0, 82, split);
	field('subtitle', project.shortSubtitle ?? '', 1, 70);
	field('category', category(project), 2, 70);
	field('description', project.description ?? '', 3, 70);
}
