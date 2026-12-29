import type { Project } from '$lib/types';

export const LABEL_WIDTH = 1200;
export const LABEL_HEIGHT = 740;

const INK = '#1a1a1a';
const HAND = "'Caveat', cursive";
const PRINT = "'Sligoil Micro', monospace";

export function yearText(project: Project): string {
	return project.subtitle?.match(/20\d{2}(\/\d{2})?/)?.[0] ?? '';
}

// "2024/25" spans into the next year, so it sorts after plain "2024".
export function yearValue(project: Project): number {
	const [year, next] = yearText(project).split('/');
	return Number(year) + (next ? 0.5 : 0);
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
	const top = box.y + (box.height - lines.length * size * 0.95) / 2;
	lines.forEach((line, i) => handwrite(ctx, line, box.x, top + size * (0.72 + i * 0.95), size));
}

export function drawLabel(canvas: HTMLCanvasElement, project: Project, number: number, icon?: CanvasImageSource) {
	canvas.width = LABEL_WIDTH;
	canvas.height = LABEL_HEIGHT;
	const ctx = canvas.getContext('2d')!;
	ctx.fillStyle = '#f7f3ea';
	ctx.fillRect(0, 0, LABEL_WIDTH, LABEL_HEIGHT);

	const edge = 40;
	const right = LABEL_WIDTH - edge;
	const row = edge + 250;
	const block = edge + 560;
	const split = block + 250;

	ctx.strokeStyle = ctx.fillStyle = INK;
	ctx.lineWidth = 10;
	ctx.strokeRect(edge, edge, right - edge, LABEL_HEIGHT - 2 * edge);
	ctx.beginPath();
	ctx.moveTo(edge, row);
	ctx.lineTo(right, row);
	ctx.moveTo(split, edge);
	ctx.lineTo(split, row);
	ctx.stroke();

	ctx.fillRect(edge, edge, block - edge, row - edge);
	ctx.fillStyle = '#f7f3ea';
	ctx.font = `700 112px ${PRINT}`;
	ctx.fillText('ARCHIVE', edge + 34, edge + 116, block - edge - 68);
	ctx.fillText(`No. ${String(number).padStart(2, '0')}`, edge + 34, edge + 216);

	ctx.fillStyle = INK;
	if (icon) ctx.drawImage(icon, block + 25, edge + 25, 200, 200);
	fitted(ctx, yearText(project), { x: split + 24, y: edge + 70, width: right - split - 48, height: 130 }, 110);
	const name = { x: edge + 50, y: row + 50, width: right - edge - 100, height: LABEL_HEIGHT - edge - row - 80 };
	fitted(ctx, project.name, name, 330);
}
