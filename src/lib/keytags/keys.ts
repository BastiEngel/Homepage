import type { Cells } from './blocks';

export const KEY_COLUMNS = 13;
export const KEY_ROWS = 34;
/** Row of the upper edge of the hole, there the key lies on the ring */
export const KEY_HOLE_TOP = 2;

const BRASS = '#e3b45a';
const STEEL = '#dfe2e8';
const COPPER = '#d98a62';

// Half width of the bow for every row, half width of the hole, teeth to the right of the shaft
const SHAPES = {
	round: { bow: [3, 5, 6, 6, 6, 6, 6, 5, 4, 2], shaft: 1, length: 30, teeth: [2, 3, 1, 3, 2, 1, 2, 3, 1, 2] },
	square: { bow: [5, 6, 6, 6, 6, 6, 6, 6, 5, 2], shaft: 2, length: 28, teeth: [1, 2, 0, 1, 2, 2, 0, 1, 2, 1] },
	hexagon: { bow: [3, 4, 5, 6, 6, 6, 5, 4, 3, 2], shaft: 1, length: 32, teeth: [3, 1, 2, 3, 0, 2, 3, 1, 1, 3] },
	antique: { bow: [3, 4, 5, 5, 5, 5, 4, 3, 1, 2, 1, 2], shaft: 1, length: 34, teeth: [4, 4, 2, 4, 4, 0, 0] },
	clover: { bow: [3, 4, 4, 3, 6, 6, 6, 6, 5, 2, 2], shaft: 1, length: 31, teeth: [2, 2, 3, 1, 2, 3, 3, 1, 2] },
	small: { bow: [4, 5, 5, 5, 5, 4, 3], shaft: 1, length: 23, teeth: [2, 3, 0, 3, 2] }
} satisfies Record<string, { bow: number[]; shaft: number; length: number; teeth: number[] }>;

export const KEYS: { shape: keyof typeof SHAPES; color: string }[] = [
	{ shape: 'round', color: STEEL },
	{ shape: 'antique', color: BRASS },
	{ shape: 'hexagon', color: STEEL },
	{ shape: 'square', color: COPPER },
	{ shape: 'clover', color: BRASS },
	{ shape: 'small', color: STEEL },
	{ shape: 'round', color: BRASS }
];

export const keyCells = (name: keyof typeof SHAPES): Cells => {
	const { bow, shaft, length, teeth } = SHAPES[name];
	return (x, y) => {
		const dx = x - (KEY_COLUMNS - 1) / 2;
		// Hole with cut corners, wide enough to swing on the ring
		if (y >= KEY_HOLE_TOP && y < KEY_HOLE_TOP + 4) {
			if (Math.abs(dx) <= (y === KEY_HOLE_TOP + 3 ? 1 : 2)) return false;
		}
		if (y < bow.length) return Math.abs(dx) <= bow[y];
		if (y >= length) return false;
		const tooth = teeth[y - (length - teeth.length - 1)] ?? 0;
		return dx >= -shaft && dx <= shaft + tooth && !(y === length - 1 && dx !== 0);
	};
};
