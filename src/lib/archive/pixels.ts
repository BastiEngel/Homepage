// Print made of square cells, with letters in the block style of the keytags

/** Capitals and digits, 5 cells wide and 7 high, every row is one number in binary. */
const GLYPHS: Record<string, number[]> = {
	A: [14, 17, 17, 31, 17, 17, 17],
	B: [30, 17, 17, 30, 17, 17, 30],
	C: [14, 17, 16, 16, 16, 17, 14],
	D: [30, 17, 17, 17, 17, 17, 30],
	E: [31, 16, 16, 30, 16, 16, 31],
	F: [31, 16, 16, 30, 16, 16, 16],
	G: [14, 17, 16, 23, 17, 17, 14],
	H: [17, 17, 17, 31, 17, 17, 17],
	I: [14, 4, 4, 4, 4, 4, 14],
	J: [7, 2, 2, 2, 2, 18, 12],
	K: [17, 18, 20, 24, 20, 18, 17],
	L: [16, 16, 16, 16, 16, 16, 31],
	M: [17, 27, 21, 21, 17, 17, 17],
	N: [17, 25, 21, 19, 17, 17, 17],
	O: [14, 17, 17, 17, 17, 17, 14],
	P: [30, 17, 17, 30, 16, 16, 16],
	Q: [14, 17, 17, 17, 21, 18, 13],
	R: [30, 17, 17, 30, 20, 18, 17],
	S: [15, 16, 16, 14, 1, 1, 30],
	T: [31, 4, 4, 4, 4, 4, 4],
	U: [17, 17, 17, 17, 17, 17, 14],
	V: [17, 17, 17, 17, 17, 10, 4],
	W: [17, 17, 17, 21, 21, 27, 17],
	X: [17, 17, 10, 4, 10, 17, 17],
	Y: [17, 17, 10, 4, 4, 4, 4],
	Z: [31, 1, 2, 4, 8, 16, 31],
	Ä: [10, 0, 14, 17, 31, 17, 17],
	Ö: [10, 0, 14, 17, 17, 17, 14],
	Ü: [10, 0, 17, 17, 17, 17, 14],
	0: [14, 17, 19, 21, 25, 17, 14],
	1: [4, 12, 4, 4, 4, 4, 14],
	2: [14, 17, 1, 6, 8, 16, 31],
	3: [30, 1, 1, 14, 1, 1, 30],
	4: [2, 6, 10, 18, 31, 2, 2],
	5: [31, 16, 30, 1, 1, 17, 14],
	6: [14, 16, 16, 30, 17, 17, 14],
	7: [31, 1, 2, 4, 8, 8, 8],
	8: [14, 17, 17, 14, 17, 17, 14],
	9: [14, 17, 17, 15, 1, 1, 14],
	'&': [12, 18, 20, 8, 21, 18, 13],
	'-': [0, 0, 0, 14, 0, 0, 0],
	'/': [1, 1, 2, 4, 8, 16, 16],
	'.': [0, 0, 0, 0, 0, 12, 12],
	',': [0, 0, 0, 0, 12, 4, 8],
	'*': [0, 4, 21, 14, 21, 4, 0],
	'+': [0, 4, 4, 31, 4, 4, 0],
	'(': [2, 4, 8, 8, 8, 4, 2],
	')': [8, 4, 2, 2, 2, 4, 8],
	'"': [10, 10, 0, 0, 0, 0, 0],
	"'": [4, 4, 0, 0, 0, 0, 0],
	'?': [14, 17, 1, 2, 4, 0, 4],
	':': [0, 12, 12, 0, 12, 12, 0],
	'↑': [4, 14, 31, 4, 4, 4, 4]
};

export const textWidth = (text: string, cell: number) => (text.length * 6 - 1) * cell;

/** Writes from the upper left corner, or from the upper right one. */
export function pixelText(
	ctx: CanvasRenderingContext2D,
	text: string,
	x: number,
	y: number,
	cell: number,
	align: 'left' | 'right' | 'center' = 'left',
	// Taller cells make narrow letters
	rowHeight = cell
) {
	const width = textWidth(text, cell);
	x -= align === 'right' ? width : align === 'center' ? width / 2 : 0;
	for (const letter of text.toUpperCase().normalize('NFC')) {
		// Letters with other accents are printed without them
		(GLYPHS[letter] ?? GLYPHS[letter.normalize('NFD')[0]] ?? []).forEach((row, down) => {
			for (let i = 0; i < 5; i++) if (row & (16 >> i)) ctx.fillRect(x + i * cell, y + down * rowHeight, cell, rowHeight);
		});
		x += 6 * cell;
	}
}

// Code 39: bar and gap take turns, a 1 is a wide one
const CODE_39: Record<string, string> = {
	0: '000110100',
	1: '100100001',
	2: '001100001',
	3: '101100000',
	4: '000110001',
	5: '100110000',
	6: '001110000',
	7: '000100101',
	8: '100100100',
	9: '001100100',
	W: '111000000',
	S: '001000110',
	'-': '010000101',
	'*': '010010100'
};

/** Draws a barcode that scanners can read, up to the given width. */
export function barcode(
	ctx: CanvasRenderingContext2D,
	text: string,
	x: number,
	y: number,
	width: number,
	height: number
) {
	const bars = [...`*${text}*`].map((letter) => `${CODE_39[letter]}0`).join('');
	const units = [...bars].reduce((sum, bar) => sum + (bar === '1' ? 2.5 : 1), 0) - 1;
	// Short codes stay narrow, scanners need the empty space beside them
	const unit = Math.min(4.5, width / units);
	[...bars].forEach((bar, i) => {
		const size = unit * (bar === '1' ? 2.5 : 1);
		if (i % 2 === 0) ctx.fillRect(Math.round(x), y, Math.round(x + size) - Math.round(x), height);
		x += size;
	});
}
