import * as THREE from 'three';
import { toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js';

/** Tells whether the cell in this column and row (counted from the top left) is filled. */
export type Cells = (column: number, row: number) => boolean;

// Walks around the filled cells. Outlines run counterclockwise, holes clockwise.
function traceLoops(cells: Cells, columns: number, rows: number, radius: number) {
	const filled = (x: number, y: number) =>
		x >= 0 && y >= 0 && x < columns && y < rows && cells(x, rows - 1 - y);
	const edges = new Map<string, [number, number][]>();
	const add = (x: number, y: number, dx: number, dy: number) => {
		const key = `${x},${y}`;
		edges.set(key, [...(edges.get(key) ?? []), [dx, dy]]);
	};
	for (let y = 0; y < rows; y++) {
		for (let x = 0; x < columns; x++) {
			if (!filled(x, y)) continue;
			if (!filled(x, y - 1)) add(x, y, 1, 0);
			if (!filled(x + 1, y)) add(x + 1, y, 0, 1);
			if (!filled(x, y + 1)) add(x + 1, y + 1, -1, 0);
			if (!filled(x - 1, y)) add(x, y + 1, 0, -1);
		}
	}

	const loops: THREE.Vector2[][] = [];
	while (edges.size) {
		const start = edges.keys().next().value!;
		let [x, y] = start.split(',').map(Number);
		let previous: [number, number] | undefined;
		const loop: { x: number; y: number; dx: number; dy: number }[] = [];
		do {
			const key = `${x},${y}`;
			const options = edges.get(key)!;
			// Where two blocks only touch at a corner, stay with the same block
			const turn = options.findIndex(([dx, dy]) => previous && previous[0] * dy - previous[1] * dx > 0);
			const [direction] = options.splice(Math.max(0, turn), 1);
			if (!options.length) edges.delete(key);
			const [dx, dy] = direction;
			if (!previous || previous[0] !== dx || previous[1] !== dy) loop.push({ x, y, dx, dy });
			previous = direction;
			x += dx;
			y += dy;
		} while (`${x},${y}` !== start);
		if (loop[0].dx === previous[0] && loop[0].dy === previous[1]) loop.shift();

		loops.push(
			loop.flatMap((corner, i) => {
				const before = loop[(i + loop.length - 1) % loop.length];
				return [
					new THREE.Vector2(corner.x - before.dx * radius, corner.y - before.dy * radius),
					new THREE.Vector2(
						corner.x + (corner.dx - before.dx) * radius * 0.29,
						corner.y + (corner.dy - before.dy) * radius * 0.29
					),
					new THREE.Vector2(corner.x + corner.dx * radius, corner.y + corner.dy * radius)
				];
			})
		);
	}
	return loops;
}

function contains(loop: THREE.Vector2[], point: THREE.Vector2) {
	let inside = false;
	for (let i = 0, j = loop.length - 1; i < loop.length; j = i++) {
		const a = loop[i];
		const b = loop[j];
		if (a.y > point.y !== b.y > point.y && point.x < ((b.x - a.x) * (point.y - a.y)) / (b.y - a.y) + a.x) {
			inside = !inside;
		}
	}
	return inside;
}

/** A plate with stepped outline and polished edges. One cell is one unit, z starts at 0. */
export function blockPlate(cells: Cells, columns: number, rows: number, thickness: number, bevel = 0.2) {
	// The corner has to be rounder than the bevel, otherwise the bevel folds over itself
	const loops = traceLoops(cells, columns, rows, bevel * 1.15);
	const outlines = loops.filter((loop) => THREE.ShapeUtils.area(loop) > 0);
	const holes = loops.filter((loop) => THREE.ShapeUtils.area(loop) < 0);
	const shapes = outlines.map((outline) => {
		const shape = new THREE.Shape(outline);
		for (const hole of holes) {
			if (contains(outline, hole[0])) shape.holes.push(new THREE.Path(hole));
		}
		return shape;
	});
	const geometry = new THREE.ExtrudeGeometry(shapes, {
		depth: thickness - bevel * 2,
		bevelThickness: bevel,
		bevelSize: bevel,
		bevelOffset: -bevel,
		bevelSegments: 3
	});
	geometry.translate(-columns / 2, -rows / 2, bevel);
	return flattenFaces(toCreasedNormals(geometry, 0.7));
}

// Only the bevel is shaded round, front and back stay perfectly flat
function flattenFaces(geometry: THREE.BufferGeometry) {
	const position = geometry.getAttribute('position');
	const normal = geometry.getAttribute('normal');
	for (let i = 0; i < position.count; i += 3) {
		const z = position.getZ(i);
		if (Math.abs(z - position.getZ(i + 1)) > 1e-4 || Math.abs(z - position.getZ(i + 2)) > 1e-4) continue;
		const direction = Math.sign(normal.getZ(i) + normal.getZ(i + 1) + normal.getZ(i + 2));
		for (let k = 0; k < 3; k++) normal.setXYZ(i + k, 0, 0, direction);
	}
	return geometry;
}
