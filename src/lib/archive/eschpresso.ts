import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { group, plain, type Item } from './contents';

// Measured on a photo of its front, y points down there and one unit is a pixel. Its depth is estimated.
const LEFT = 38;
const RIGHT = 1464;
const TOP = 8;
const BOTTOM = 924;
const GROUND = 1195;
const DEPTH = 480;
const FRONT = DEPTH / 2;
const THICK = 30;
// The boards of the honeycombs and shelves
const THIN = 19;
// The length of one side of a honeycomb
const SIDE = 245;
const MIDDLE = (LEFT + RIGHT) / 2;
// Small enough for the box
const SIZE = 0.27;

type Point = [number, number];

// The same on every visit
const dice = (seed: number) => () => (seed = (seed * 16807) % 2147483647) / 2147483647;

// ── Wood ──────────────────────────────────────────────────────────────────

const GRAIN = { width: 2048, height: 1024, long: 1400, wide: 700 };

// Ash with its rows of pores along the year rings, in several glued strips. Only as dark as the grain is, the material adds the color.
function ash(seed: number, strips: number, strength: number) {
	const random = dice(seed);
	const { width, height } = GRAIN;
	const source = document.createElement('canvas');
	source.width = width;
	source.height = height;
	const ctx = source.getContext('2d')!;
	const wide = height / strips;
	for (let strip = 0; strip < strips; strip++) {
		const top = strip * wide;
		const tint = strips > 1 ? 218 + random() * 37 : 246;
		ctx.save();
		ctx.beginPath();
		ctx.rect(0, top, width, wide);
		ctx.clip();
		ctx.fillStyle = `rgb(${tint} ${tint - 3} ${tint - 7})`;
		ctx.fillRect(0, top, width, wide);
		const phase = random() * 6;
		const heart = top + wide * (0.2 + random() * 0.6);
		for (let y = top - 160; y < top + wide + 160; y += 4 + random() * 13) {
			// The rings are wavier where the board was cut close to the middle of the tree
			const wavy = 0.25 + 1.1 * Math.exp(-(((y - heart) / 90) ** 2));
			// It has to continue where the picture ends
			const line = (x: number) => {
				const turn = (x / width) * Math.PI * 2;
				return y + (Math.sin(turn + phase) * 26 + Math.sin(turn * 2 + phase * 2) * 13 + Math.sin(turn * 5 + phase) * 4) * wavy;
			};
			const dark = strength * (0.35 + random() * 0.65);
			ctx.strokeStyle = `rgb(58 26 8 / ${dark * 0.32})`;
			ctx.lineWidth = 1.5 + random() * 3.5;
			ctx.beginPath();
			for (let x = 0; x <= width; x += 16) ctx.lineTo(x, line(x));
			ctx.stroke();
			ctx.fillStyle = `rgb(44 18 4 / ${dark * 0.5})`;
			for (let x = random() * 20; x < width; x += 8 + random() * 26) ctx.fillRect(x, line(x) + random() * 3 - 1, 4 + random() * 13, 1.1);
		}
		ctx.restore();
	}
	const map = new THREE.CanvasTexture(source);
	map.colorSpace = THREE.SRGBColorSpace;
	map.wrapS = map.wrapT = THREE.RepeatWrapping;
	map.anisotropy = 8;
	return map;
}

// Lets the grain run along a direction on all sides of a board
function grained(solid: THREE.BufferGeometry, along: THREE.Vector3, shift: number) {
	const geometry = solid.index ? solid.toNonIndexed() : solid;
	const { position } = geometry.attributes;
	const uvs = new Float32Array(position.count * 2);
	const [a, b, c] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
	const across = new THREE.Vector3();
	for (let i = 0; i < position.count; i += 3) {
		const corners = [a, b, c].map((corner, j) => corner.fromBufferAttribute(position, i + j));
		across.subVectors(b, a).cross(c.clone().sub(a)).normalize().cross(along);
		// The end grain has no direction
		if (across.lengthSq() < 0.1) across.set(0, 0, 1);
		across.normalize();
		corners.forEach((corner, j) => {
			uvs[(i + j) * 2] = corner.dot(along) / GRAIN.long + shift * 0.37;
			uvs[(i + j) * 2 + 1] = corner.dot(across) / GRAIN.wide + shift * 0.61;
		});
	}
	geometry.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
	return geometry;
}

// ── Mokka pot ─────────────────────────────────────────────────────────────

// Stands on the ground in the same units as the sideboard
function pot() {
	const facets = (profile: number[][]) => {
		const geometry = new THREE.LatheGeometry(profile.map(([x, y]) => new THREE.Vector2(x, y)), 8, Math.PI / 8).toNonIndexed();
		geometry.computeVertexNormals();
		return geometry;
	};
	const ring = new THREE.CylinderGeometry(43, 43, 20, 40).translate(0, 76, 0);
	const seal = new THREE.CylinderGeometry(39, 39, 5, 40).translate(0, 89, 0);
	const spout = new THREE.ConeGeometry(17, 46, 3, 1).toNonIndexed().rotateX(Math.PI).scale(1.3, 1, 0.9).translate(56, 142, 0);
	spout.computeVertexNormals();
	const steel = new THREE.MeshStandardMaterial({ color: '#d6d8db', roughness: 0.2, metalness: 0.85 });
	const grip = new THREE.TubeGeometry(
		new THREE.CatmullRomCurve3([[-46, 152], [-82, 158], [-98, 146], [-94, 118], [-82, 88]].map(([x, y]) => new THREE.Vector3(x, y, 0)), false, 'centripetal'),
		32, 7.5, 12
	);
	return group(
		[facets([[0, 0], [50, 0], [51, 3], [44, 66], [0, 66]]), steel],
		[ring, steel],
		[seal, steel],
		[facets([[0, 91], [43, 91], [52, 158], [53, 161], [49, 162], [12, 174], [0, 174]]), steel],
		[spout, steel],
		[grip, plain('#6d3f22', 0.5)],
		[new THREE.CylinderGeometry(9, 6, 20, 16).translate(0, 184, 0), plain('#3a2418', 0.5)]
	);
}

// ── Sideboard ─────────────────────────────────────────────────────────────

function sideboard() {
	const glued = ash(11, 6, 0.75);
	const whole = ash(5, 1, 1);
	const pale = ash(23, 1, 0.3);
	const wood = (color: string, map: THREE.Texture, roughness = 0.62) => new THREE.MeshStandardMaterial({ color, map, bumpMap: map, bumpScale: 0.4, roughness });
	const woods = {
		body: wood('#b9712f', glued),
		ends: wood('#6e3717', whole),
		legs: wood('#824820', whole),
		white: wood('#e6e2e3', pale, 0.6),
		drawer: wood('#bb7840', whole),
		light: wood('#d2a271', whole),
		dark: wood('#84451d', whole)
	};
	const parts = new Map<THREE.Material, THREE.BufferGeometry[]>();
	let count = 0;
	const add = (material: THREE.Material, geometry: THREE.BufferGeometry, along: THREE.Vector3) => {
		const list = parts.get(material) ?? [];
		list.push(grained(geometry, along, count++));
		parts.set(material, list);
	};
	const X = new THREE.Vector3(1, 0, 0);
	const Y = new THREE.Vector3(0, 1, 0);
	/** Its outline as seen on the photo, from the back to the front. */
	const board = (material: THREE.Material, outline: Point[], back: number, front: number, along: THREE.Vector3, bevel = 0.8) => {
		const shape = new THREE.Shape(outline.map(([x, y]) => new THREE.Vector2(x - MIDDLE, GROUND - y)));
		const geometry = new THREE.ExtrudeGeometry(shape, { depth: front - back - bevel * 2, bevelSize: bevel, bevelThickness: bevel, bevelOffset: -bevel, bevelSegments: 2 });
		add(material, geometry.translate(0, 0, back + bevel), along);
	};
	const rectangle = (x1: number, y1: number, x2: number, y2: number): Point[] => [[x1, y1], [x2, y1], [x2, y2], [x1, y2]];
	const inside = { left: LEFT + THICK, right: RIGHT - THICK, top: TOP + THICK, bottom: BOTTOM - THICK };

	board(woods.body, rectangle(LEFT, TOP, RIGHT, inside.top), -FRONT, FRONT, X, 2);
	board(woods.body, rectangle(LEFT, inside.bottom, RIGHT, BOTTOM), -FRONT, FRONT, X, 2);
	board(woods.body, rectangle(LEFT, inside.top, inside.left, inside.bottom), -FRONT, FRONT, Y, 1);
	board(woods.body, rectangle(inside.right, inside.top, RIGHT, inside.bottom), -FRONT, FRONT, Y, 1);

	// The dovetails show their end grain on both sides of each corner
	const teeth = 4;
	const pitch = DEPTH / (teeth + 0.5);
	for (const [x, out] of [[LEFT, -1], [RIGHT, 1]]) {
		for (const [y, up] of [[TOP, 1], [BOTTOM, -1]]) {
			for (let i = 0; i <= teeth; i++) {
				const z = -FRONT + pitch * (i + 0.5);
				if (i < teeth) {
					const pin = new THREE.BoxGeometry(THICK, 1, pitch * 0.46);
					add(woods.ends, pin.translate(x - MIDDLE - (out * THICK) / 2, GROUND - y + up * 0.1, z + pitch * 0.25), X);
				}
				const from = Math.max(-FRONT + 2, z - pitch * 0.25);
				const to = Math.min(FRONT - 2, z + pitch * 0.02);
				if (to - from < 8) continue;
				// Wider towards the middle of the board
				const tail = new THREE.Shape([[from + 5, 0], [to - 5, 0], [to + 3, THICK], [from - 3, THICK]].map(([w, h]) => new THREE.Vector2(w, h)));
				const geometry = new THREE.ExtrudeGeometry(tail, { depth: 1, bevelEnabled: false }).translate(0, 0, -0.5).rotateY(-Math.PI / 2).scale(1, -up, 1);
				// Mirrored, so its faces have to turn around again
				if (up > 0) flip(geometry);
				add(woods.ends, geometry.translate(x - MIDDLE + out * 0.1, GROUND - y - up * 1.5, 0), Y);
			}
		}
	}

	const back = plain('#3b3a40', 0.8);
	board(back, rectangle(inside.left, inside.top, inside.right, inside.bottom), -FRONT + 6, -FRONT + 14, X);

	// ── Honeycombs and shelves
	const white = { back: -FRONT + 14, front: FRONT - 10 };
	const corner = (at: Point, radius: number, i: number): Point => [at[0] + Math.cos((i * Math.PI) / 3) * radius, at[1] + Math.sin((i * Math.PI) / 3) * radius];
	const slope = (i: number) => new THREE.Vector3(Math.cos((i * Math.PI) / 3), -Math.sin((i * Math.PI) / 3), 0);
	const height = (SIDE * Math.sqrt(3)) / 2;
	const upper: Point = [563, inside.top + 2 + height];
	const lower: Point = [upper[0] + SIDE * 1.5, upper[1] + height];
	for (const at of [upper, lower]) {
		const inner = SIDE - THIN / Math.cos(Math.PI / 6);
		// Mitred at the corners
		for (let i = 0; i < 6; i++) board(woods.white, [corner(at, SIDE - 0.5, i), corner(at, SIDE - 0.5, i + 1), corner(at, inner, i + 1), corner(at, inner, i)], white.back, white.front, slope(i + 2));
	}
	const lean = THIN / Math.sin(Math.PI / 3);
	const tan = Math.tan(Math.PI / 6);
	/** A board that leans like the sides of the honeycombs, from its upper to its lower end. */
	const leaning = (x: number, y1: number, y2: number, to: 1 | -1, front = white.front) => {
		const end = x + to * (y2 - y1) * tan;
		board(woods.white, [[x, y1], [x + lean, y1], [end + lean, y2], [end, y2]], white.back, front, slope(to));
	};
	// Next to the upper honeycomb, it carries the upper shelf
	const [left] = corner(upper, SIDE, 3);
	leaning(left + height * tan - lean, inside.top, upper[1], -1);
	board(woods.white, rectangle(inside.left, upper[1] - THIN, left - lean / 2, upper[1]), white.back, white.front, X);
	const shelf = upper[1] + height * 2;
	const edge = upper[0] - SIDE;
	board(woods.white, [[inside.left, shelf], [edge, shelf], [edge - THIN * tan, shelf + THIN], [inside.left, shelf + THIN]], white.back, white.front, X);
	leaning(edge - lean / 2 + 1, shelf, inside.bottom, 1);

	// ── Drawer and doors, a bit in front of the boards between them
	const behind = FRONT - 30;
	const [tip] = corner(lower, SIDE, 5);
	leaning(tip + height * tan - lean / 2 + 2, inside.top, lower[1] - height, -1, behind);
	leaning(tip - lean / 2, lower[1] + height, inside.bottom, 1, FRONT - 20);
	const end = lower[0] + SIDE;
	board(woods.white, rectangle(end, lower[1] - THIN / 2, inside.right, lower[1] + THIN / 2), white.back, behind, X);
	board(woods.white, rectangle(1416, inside.top, inside.right, inside.bottom), white.back, behind, Y);
	const face = (material: THREE.Material, outline: Point[]) => board(material, outline, behind + 2, FRONT - 6, X, 2.5);
	face(woods.drawer, [[714, 54], [1152, 54], [1048, 236], [819, 236]]);
	face(woods.light, [[1190, 54], [1418, 54], [1418, 448], [1190, 448], [1077, 251]]);
	face(woods.dark, [[1190, 473], [1418, 473], [1418, 878], [1190, 878], [1077, 675]]);

	// ── Legs, thinner at the ground and leaning outwards
	for (const x of [-1, 1]) {
		for (const z of [-1, 1]) {
			const long = GROUND - BOTTOM;
			const leg = new THREE.CylinderGeometry(42 * Math.SQRT1_2 * 1.35, 17 * Math.SQRT2, long, 4, 1).rotateY(Math.PI / 4).toNonIndexed();
			const { position } = leg.attributes;
			for (let i = 0; i < position.count; i++) {
				const down = 0.5 - position.getY(i) / long;
				position.setXYZ(i, position.getX(i) + x * (505 + down * 48), position.getY(i) + long / 2, position.getZ(i) + z * (150 + down * 48));
			}
			leg.computeVertexNormals();
			add(woods.legs, leg, Y);
		}
	}

	const result = group(...[...parts].map(([material, list]): [THREE.BufferGeometry, THREE.Material] => [mergeGeometries(list), material]));
	const mokka = pot();
	mokka.position.set(578 - MIDDLE, GROUND - (upper[1] + height - THIN), 90);
	mokka.rotation.y = 0.2;
	return result.add(mokka);
}

function flip(geometry: THREE.BufferGeometry) {
	for (const { array, itemSize } of Object.values(geometry.attributes)) {
		for (let i = 0; i < array.length; i += itemSize * 3) {
			for (let j = 0; j < itemSize; j++) [array[i + j], array[i + itemSize + j]] = [array[i + itemSize + j], array[i + j]];
		}
	}
	return geometry;
}

/** The sideboard with its honeycombs, as a small model with a mokka pot in it. */
export function eschpressoItems(): Item[] {
	const model = sideboard();
	model.scale.setScalar(SIZE);
	// Turns around its middle
	const middle = ((GROUND - TOP) * SIZE) / 2;
	model.position.y = -middle;
	const object = new THREE.Group().add(model);
	object.position.set(0, middle, 0);
	return [{ object, away: new THREE.Vector2(1, 0.15).normalize(), profile: true }];
}
