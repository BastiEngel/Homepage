import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { group, plain, type Item } from './contents';
import { drawApp, SCREEN } from './gado-app';

// Modeled after the renderings and photos, the device measures 44 x 44 x 12 mm and its front looks along z.
// All of them are bigger than in real life, otherwise they would get lost in the box
const BIG = 3.1;
const SMALL = 1.75;
const PHONE = 1.55;

const GREEN = '#07905a';
const VIOLET = '#a426c4';
const PRINT = '#cfc9ba';

const steel = new THREE.MeshStandardMaterial({ color: '#d4d6d9', roughness: 0.16, metalness: 0.9 });

const smooth = (value: number, from: number, to: number) => {
	const t = Math.min(1, Math.max(0, (value - from) / (to - from)));
	return t * t * (3 - 2 * t);
};

// ── Device ────────────────────────────────────────────────────────────────

interface Shape {
	/** Half of the width and the height and the radius of the corners. */
	width: number;
	height: number;
	radius: number;
	/** How far the edge along the diagonal rises. */
	ridge?: number;
	dips?: 'square' | 'round';
	/** Printed layers can be seen on the slopes. */
	layers?: boolean;
	fine?: boolean;
}

const DEVICE: Shape = { width: 22, height: 22, radius: 11.5, ridge: 4.6, dips: 'square', fine: true };
const TOP = 7.6;
// The two buttons, both have to be pressed at once
const BUTTON = 8.6;

// How far from the middle, along squares with very round corners
const square = (x: number, y: number) => Math.cbrt(Math.abs(x) ** 3 + Math.abs(y) ** 3);

function surface({ width, height, ridge = 0, dips, layers }: Shape, x: number, y: number) {
	const [a, b] = [x / width, y / height];
	// Across the diagonal and along it, from the lower left to the upper right
	const across = Math.abs(a - b) / 1.45;
	const along = Math.abs(a + b) / 1.62;
	let z = TOP + ridge * Math.max(0, 1 - across) ** 1.2 * Math.max(0, 1 - along ** 3);
	if (layers) {
		const step = 0.42;
		const level = z / step;
		z = (Math.floor(level) + smooth(level % 1, 0.55, 1)) * step;
	}
	if (dips) {
		const side = x < y ? -1 : 1;
		const [dx, dy] = [x - side * BUTTON, y + side * BUTTON];
		if (dips === 'round') z -= 2.4 * (1 - smooth(Math.hypot(dx, dy), 0, 7.6));
		else {
			const out = square(dx, dy);
			// A slope down to the small square in the middle, which rises a bit, and a groove around it
			z -= 2.3 * (1 - smooth(out, 1, 7)) - 0.3 * (1 - smooth(out, 2.1, 2.9));
			z -= 0.35 * (1 - smooth(Math.abs(out - 6.3), 0.05, 0.5));
		}
	}
	return z;
}

// Its outline, moved inwards, starts and ends on the diagonal
function outline({ width, height, radius }: Shape, inset: number, steps: number) {
	const points: THREE.Vector2[] = [];
	for (let i = 0; i <= steps * 8; i++) {
		// The first half of the way along a side is in this part, then half of a corner follows or the other way round
		const part = Math.floor(i / steps) % 8;
		const t = (i % steps) / steps;
		const corner = Math.floor(((part + 1) % 8) / 2);
		const [sx, sy] = [[1, 1], [-1, 1], [-1, -1], [1, -1]][corner];
		const second = part % 2 === 0;
		const [cx, cy] = [width - radius, height - radius];
		const r = radius - inset;
		const flat = corner % 2 ? cy : cx;
		const arc = (Math.PI / 4) * radius;
		const way = (second ? t : 1 - t) * (arc + flat);
		const turn = (Math.PI / 4) * Math.min(1, way / arc);
		const straight = Math.max(0, way - arc);
		const angle = Math.PI / 4 + corner * (Math.PI / 2) + (second ? turn : -turn);
		const point = new THREE.Vector2(sx * cx + Math.cos(angle) * r, sy * cy + Math.sin(angle) * r);
		const upright = Math.abs(Math.cos(angle)) > 0.99;
		if (straight) {
			if (upright) point.y -= sy * Math.min(straight / flat, 1) * cy;
			else point.x -= sx * Math.min(straight / flat, 1) * cx;
		}
		points.push(point);
	}
	return points;
}

// Lip, groove for the frame and lower part, as distance from the outline and height
const SIDE = [
	[0.9, 7.58], [0.42, 7.42], [0.12, 7.12], [0, 6.75], [0.02, 6.6], [0.2, 6.4], [0.7, 6.25], [1.5, 6.1], [1.7, 5.9],
	[1.7, 4], [1.6, 3.8], [0.9, 3.6], [0.75, 3.4], [0.75, 1.6], [0.95, 0.8], [1.5, 0.25], [2.4, 0]
];

function shell(shape: Shape) {
	const steps = shape.fine ? 30 : 16;
	const rings = shape.fine ? 60 : 34;
	const rim = outline(shape, SIDE[0][0], steps);
	const rows = Array.from({ length: rings }, (_, i) =>
		rim.map(({ x, y }) => {
			const s = i / (rings - 1);
			const at = [x * s, y * s] as const;
			return new THREE.Vector3(...at, THREE.MathUtils.lerp(surface(shape, ...at), SIDE[0][1], smooth(s, 0.93, 1)));
		})
	);
	for (const [inset, z] of SIDE.slice(1)) {
		rows.push(outline(shape, inset, steps).map(({ x, y }) => new THREE.Vector3(x, y, z)));
	}
	rows.push(rim.map(() => new THREE.Vector3()));
	// Two halves with their own normals, so that the edge between them stays sharp
	const half = steps * 4;
	const halves = [0, half].map((start) => {
		const positions: number[] = [];
		const index: number[] = [];
		rows.forEach((row, i) => {
			for (let j = 0; j <= half; j++) {
				positions.push(...row[start + j].toArray());
				if (!i || j === half) continue;
				const a = (i - 1) * (half + 1) + j;
				index.push(a, a + half + 1, a + 1, a + 1, a + half + 1, a + half + 2);
			}
		});
		const geometry = new THREE.BufferGeometry();
		geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
		geometry.setIndex(index);
		geometry.computeVertexNormals();
		return geometry;
	});
	return mergeGeometries(halves);
}

function device(color: string) {
	const disc = (radius: number, depth: number, x = 0, y = 0) =>
		new THREE.CylinderGeometry(radius, radius, depth, 40).rotateX(Math.PI / 2).translate(x, y, -depth / 2 + 0.1);
	const holes = [[1, 1], [-1, 1], [1, -1], [-1, -1]].map(([x, y]) => disc(0.45, 0.14, x * 14.2, y * 14.2));
	const lights = [0, 1, 2, 3].map((i) => disc(1.1, 1.36, Math.cos(i * 1.57) * 4.6, Math.sin(i * 1.57) * 4.6));
	// The button that releases it from the frame
	const release = new THREE.BoxGeometry(15, 0.3, 1.5).translate(0, -21.3, 2.4);
	return group(
		[shell(DEVICE), plain(color, 0.42)],
		[release, plain(color, 0.6)],
		[disc(13.4, 0.8), steel],
		[disc(12, 1.3), new THREE.MeshStandardMaterial({ color: '#0b0b0d', roughness: 0.12 })],
		[mergeGeometries(holes), plain('#0d2018')],
		[mergeGeometries(lights), plain('#2c2c31', 0.3)]
	);
}

// ── Frame and strap ───────────────────────────────────────────────────────

const WIRE = 1.15;
const WIRE_Z = 5;
const BAR = 24.6;

function frame() {
	const loop = outline(DEVICE, -0.75, 14).slice(0, -1).map(({ x, y }) => new THREE.Vector3(x, y, WIRE_Z));
	const parts: THREE.BufferGeometry[] = [new THREE.TubeGeometry(new THREE.CatmullRomCurve3(loop, true), 200, WIRE, 14, true)];
	// The bars for the strap stand out a bit on both sides
	for (const side of [-1, 1]) {
		const path = [[21.2, 16.6], [23.4, 16.2], [24.6, 15], [BAR, 13.6], [BAR, 0], [BAR, -13.6], [24.6, -15], [23.4, -16.2], [21.2, -16.6]];
		const points = path.map(([x, y]) => new THREE.Vector3(side * x, y, WIRE_Z));
		parts.push(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points, false, 'centripetal'), 60, WIRE, 12));
	}
	return group([mergeGeometries(parts), steel]);
}

// Elastic band with fine ribs
function webbing() {
	const source = document.createElement('canvas');
	source.width = source.height = 64;
	const ctx = source.getContext('2d')!;
	for (let y = 0; y < 64; y++) {
		for (let x = 0; x < 64; x++) {
			const shade = 118 + 30 * Math.sin((x / 64) * Math.PI * 16) + (((x >> 2) + (y >> 2)) % 2) * 26;
			ctx.fillStyle = `rgb(${shade} ${shade} ${shade})`;
			ctx.fillRect(x, y, 1, 1);
		}
	}
	const map = new THREE.CanvasTexture(source);
	map.wrapS = map.wrapT = THREE.RepeatWrapping;
	map.anisotropy = 8;
	return new THREE.MeshStandardMaterial({ color: '#cbcac6', roughness: 0.95, bumpMap: map, bumpScale: 0.6 });
}

const WIDE = 26;
const THICK = 0.9;

// A flat band along a path seen from above, the third number lowers it
function band(path: number[][], wide = WIDE, steps = 160) {
	const curve = new THREE.CatmullRomCurve3(path.map(([x, z, y = 0]) => new THREE.Vector3(x, y, z)), false, 'centripetal');
	const points = curve.getSpacedPoints(steps);
	const length = curve.getLength();
	const out = points.map((_, i) => {
		const along = points[Math.min(i + 1, steps)].clone().sub(points[Math.max(i - 1, 0)]);
		return new THREE.Vector3(along.z, 0, -along.x).normalize().multiplyScalar(THICK / 2);
	});
	const positions: number[] = [];
	const uvs: number[] = [];
	const index: number[] = [];
	const h = wide / 2;
	const strip = (from: [number, number], to: [number, number]) => {
		const start = positions.length / 3;
		points.forEach((point, i) => {
			for (const [side, y] of [from, to]) {
				positions.push(point.x + out[i].x * side, point.y + y, point.z + out[i].z * side);
				uvs.push(((i / steps) * length) / 8, y / 8);
			}
			if (i === steps) return;
			const a = start + i * 2;
			index.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
		});
	};
	strip([1, h], [1, -h]);
	strip([-1, -h], [-1, h]);
	strip([-1, h], [1, h]);
	strip([1, -h], [-1, -h]);
	for (const i of [0, steps]) {
		const start = positions.length / 3;
		for (const [side, y] of [[1, h], [1, -h], [-1, h], [-1, -h]]) {
			positions.push(points[i].x + out[i].x * side, points[i].y + y, points[i].z + out[i].z * side);
			uvs.push(side / 16, y / 8);
		}
		index.push(...(i ? [0, 2, 1, 1, 2, 3] : [0, 1, 2, 1, 3, 2]).map((n) => start + n));
	}
	const geometry = new THREE.BufferGeometry();
	geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
	geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
	geometry.setIndex(index);
	geometry.computeVertexNormals();
	return geometry;
}

/** The whole wearable, the strap continues behind the seams along both paths. */
function wearable(color: string, paths: { left: number[][]; right: number[][] }) {
	const fabric = webbing();
	const bands: THREE.BufferGeometry[] = [];
	const threads: THREE.BufferGeometry[] = [];
	const slope = 0.36;
	for (const [side, path] of [[-1, paths.left], [1, paths.right]] as const) {
		// Around the bar and back over itself
		const z = (x: number) => WIRE_Z - (x - BAR) * slope;
		const flap = [[45, z(45) + 0.5], [38, z(38) + 0.55], [31, z(31) + 1], [27, z(27) + 1.6], [BAR, WIRE_Z + 1.7]];
		const loop = [[BAR - 1.7, WIRE_Z], [BAR, WIRE_Z - 1.7], [27, z(27) - 1.3], [31, z(31) - 0.6], [38, z(38) - 0.5], [45, z(45) - 0.5]];
		const points = [...flap, ...loop].map(([x, depth]) => [side * x, depth]);
		bands.push(band([...points, ...path], WIDE, 260));
		// Three seams of green thread
		for (const x of [42.6, 38, 33.4]) {
			for (let i = 0; i < 15; i++) {
				const stitch = new THREE.CapsuleGeometry(0.24, 1.1, 3, 6).rotateZ(i % 2 ? 0.35 : -0.35);
				threads.push(stitch.translate(side * x, (i - 7) * 1.62, z(x) + (x < 34 ? 1.3 : 1.05)));
			}
		}
	}
	const result = new THREE.Group().add(device(color), frame());
	result.add(group([mergeGeometries(bands), fabric], [mergeGeometries(threads), plain('#0f7d55', 0.8)]));
	return result;
}

// ── Prototypes ────────────────────────────────────────────────────────────

const white = plain(PRINT, 0.62);

// Lies on its back with a short piece of band through its slots
function prototype(shape: Shape, tails: number[], slots = false) {
	const parts: [THREE.BufferGeometry, THREE.Material][] = [[shell(shape), white]];
	const edge = shape.width;
	if (slots) {
		const holes = [-1, 1].map((side) =>
			new THREE.CapsuleGeometry(0.9, 17, 4, 10).scale(1, 1, 0.12).translate(side * (edge - 4.6), 0, TOP)
		);
		parts.push([mergeGeometries(holes), plain('#6d685c', 0.9)]);
	}
	const bands = tails.map((length) => {
		const side = Math.sign(length);
		const end = Math.abs(length);
		const start = slots ? edge - 4.4 : edge - 1.4;
		const points = slots
			? [[start, TOP - 1], [start + 0.6, TOP + 0.9], [edge - 1, TOP + 1.1], [edge + 2.4, TOP - 0.6]]
			: [[start, 4.8], [edge + 3, 5]];
		points.push([edge + end * 0.35, 5.6], [edge + end * 0.7, 2.2], [edge + end, 1.2]);
		return band(points.map(([x, z]) => [side * x, z]), 21, 60);
	});
	if (bands.length) parts.push([mergeGeometries(bands), webbing()]);
	const result = group(...parts);
	result.rotation.x = -Math.PI / 2;
	result.scale.setScalar(SMALL);
	return new THREE.Group().add(result);
}

// ── Phone ─────────────────────────────────────────────────────────────────

function phone() {
	const rounded = (width: number, height: number, radius: number) => {
		const [x, y] = [width / 2, height / 2];
		const shape = new THREE.Shape().moveTo(-x + radius, -y);
		shape.lineTo(x - radius, -y).absarc(x - radius, -y + radius, radius, -Math.PI / 2, 0, false);
		shape.lineTo(x, y - radius).absarc(x - radius, y - radius, radius, 0, Math.PI / 2, false);
		shape.lineTo(-x + radius, y).absarc(-x + radius, y - radius, radius, Math.PI / 2, Math.PI, false);
		shape.lineTo(-x, -y + radius).absarc(-x + radius, -y + radius, radius, Math.PI, Math.PI * 1.5, false);
		return shape;
	};
	const body = new THREE.ExtrudeGeometry(rounded(69.6, 144.8, 10), {
		depth: 6,
		bevelThickness: 0.8,
		bevelSize: 0.8,
		bevelSegments: 4,
		curveSegments: 14
	}).translate(0, 0, -3);
	const [width, height] = [65.4, (65.4 * SCREEN.height) / SCREEN.width];
	const glass = new THREE.ShapeGeometry(rounded(68.8, 144, 9.6), 14).translate(0, 0, 3.86);
	const screen = new THREE.ShapeGeometry(rounded(width, height, 8.4), 14).translate(0, 0, 4.1);
	const { position, uv } = screen.attributes;
	for (let i = 0; i < position.count; i++) uv.setXY(i, position.getX(i) / width + 0.5, position.getY(i) / height + 0.5);
	const source = document.createElement('canvas');
	drawApp(source);
	const map = new THREE.CanvasTexture(source);
	map.colorSpace = THREE.SRGBColorSpace;
	map.anisotropy = 8;
	// Shines by itself
	const lit = new THREE.MeshStandardMaterial({ color: '#000000', emissive: '#ffffff', emissiveMap: map, roughness: 0.25 });
	const buttons = [[-35.7, 38, 9], [-35.7, 26, 9], [35.7, 30, 16]].map(([x, y, long]) =>
		new THREE.BoxGeometry(0.8, long, 2.2).translate(x, y, 0)
	);
	const dark = new THREE.MeshStandardMaterial({ color: '#2b2c30', roughness: 0.3, metalness: 0.7 });
	return group(
		[body, dark],
		[mergeGeometries(buttons), dark],
		[glass, new THREE.MeshStandardMaterial({ color: '#050506', roughness: 0.15 })],
		[screen, lit]
	);
}

// ── Box ───────────────────────────────────────────────────────────────────

/** The chest strap, an earlier color, the printed prototypes and a phone with the app. */
export function gadoItems(): Item[] {
	// Stands on the lower side of the device and on the strap, which sinks to the floor behind it
	const stand = (color: string, size: number, paths: Parameters<typeof wearable>[1], x: number, z: number, turn: number) => {
		const thing = wearable(color, paths);
		const pivot = new THREE.Group().add(thing);
		thing.scale.setScalar(size);
		const middle = 23.6 * size;
		const object = new THREE.Group().add(pivot);
		object.position.set(x, middle, z);
		object.rotation.y = turn;
		return object;
	};
	const big = stand(
		GREEN,
		BIG,
		{
			left: [[-52, -6, -1], [-55, -16, -4], [-46, -30, -8], [-24, -38, -10], [4, -41, -10], [26, -37, -10]],
			right: [[52, -6, -1], [57, -17, -4], [51, -32, -8], [31, -42, -10], [2, -46, -10], [-28, -44, -10]]
		},
		103,
		-14,
		-0.16
	);
	const violet = stand(
		VIOLET,
		SMALL,
		{
			left: [[-52, -5, -1], [-60, -13, -4], [-58, -24, -8], [-44, -28, -10]],
			right: [[52, -5, -1], [60, -13, -4], [58, -24, -8], [44, -28, -10]]
		},
		172,
		142,
		0.12
	);
	const app = phone();
	app.scale.setScalar(PHONE);
	const screen = new THREE.Group().add(app);
	screen.position.set(-166, 114, -130);
	screen.rotation.set(-0.16, 0.1, 0);

	const lay = (object: THREE.Object3D, x: number, z: number, turn: number) => {
		object.position.set(x, 0, z);
		object.rotation.y = turn;
		return object;
	};
	const pad: Shape = { width: 22, height: 22, radius: 9 };
	const order: [THREE.Object3D, number, number][] = [
		[lay(prototype({ ...pad, ridge: 4, dips: 'round' }, [18, -20]), -30, 134, 0.08), 0, 1],
		[lay(prototype({ ...pad, width: 26, height: 26, radius: 5, ridge: 6, layers: true }, [-14], true), -196, 16, 0.12), -1, 0.1],
		[lay(prototype({ width: 19, height: 25, radius: 15 }, [], true), -148, 124, -0.3), -0.5, 1],
		[lay(prototype({ width: 24, height: 24, radius: 19 }, [], true), -234, 124, -0.5), -1, 0.8],
		[lay(prototype({ ...pad, ridge: 4, dips: 'round' }, []), -98, 44, -0.7), -0.7, 0.3]
	];
	return [
		...order.map(([object, x, z]) => ({ object, away: new THREE.Vector2(x, z).normalize() })),
		{ object: violet, away: new THREE.Vector2(0.8, 1).normalize() },
		{ object: screen, away: new THREE.Vector2(-1, -0.3).normalize(), profile: true },
		{ object: big, away: new THREE.Vector2(0.5, 1).normalize(), profile: true }
	];
}
