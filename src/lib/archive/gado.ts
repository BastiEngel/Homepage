import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { group, plain, type Item } from './contents';
import { drawApp, SCREEN } from './gado-app';
import { nextFrame, rest, soon } from './soon';

// Modeled after the renderings and photos, the device measures 44 x 44 x 12 mm and its front looks along z.
// Bigger than in real life, otherwise everything would get lost in the box. The phone a bit more,
// at the same scale the device looks too big next to it
const SIZE = 1.15;
const PHONE = 1.45;

const GREEN = '#07905a';
const VIOLET = '#a426c4';
const PRINT = '#a9a498';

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
	// Soft touch paint, matt but not so much that the edge disappears
	const soft = new THREE.MeshPhysicalMaterial({ color, roughness: 0.68, specularIntensity: 0.75 });
	return group(
		[shell(DEVICE), soft],
		[release, soft],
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

// Woven elastic, one thread over and one under the other
function webbing(color = '#dddcd8') {
	const [map, bumpMap] = [0, 1].map((bump) => {
		const source = document.createElement('canvas');
		source.width = source.height = 128;
		const ctx = source.getContext('2d')!;
		for (let y = 0; y < 128; y++) {
			for (let x = 0; x < 128; x++) {
				const over = ((x >> 4) + (y >> 4)) % 2;
				const [a, b] = [Math.sin((((x % 16) + 0.5) / 16) * Math.PI), Math.sin((((y % 16) + 0.5) / 16) * Math.PI)];
				const high = over ? b * (0.6 + 0.4 * a) : a * (0.35 + 0.4 * b);
				const shade = bump ? 255 * high : 205 + 50 * high;
				ctx.fillStyle = `rgb(${shade} ${shade} ${shade})`;
				ctx.fillRect(x, y, 1, 1);
			}
		}
		const texture = new THREE.CanvasTexture(source);
		texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
		texture.anisotropy = 8;
		return texture;
	});
	map.colorSpace = THREE.SRGBColorSpace;
	return new THREE.MeshStandardMaterial({ color, roughness: 0.95, map, bumpMap, bumpScale: 1.2 });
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

// Where the seams end and the loose part of the strap starts
const LOOSE = { x: 45, z: WIRE_Z - (45 - BAR) * 0.36 - 0.5, heading: -0.346 };
// Together with the device about 80 cm, enough for a chest
const LENGTH = 355;
const STEPS = 280;

type Along = (s: number) => number;

// Straight lines between directions at equal distances are arcs, so the strap never has a kink
const arcs = (headings: number[]): Along => {
	const all = [LOOSE.heading, ...headings];
	return (s) => {
		const at = Math.min(s, 0.9999) * (all.length - 1);
		const i = Math.floor(at);
		return THREE.MathUtils.lerp(all[i], all[i + 1], at - i);
	};
};

/** A piece of the loose part between two positions, the second layer lies behind the first one. */
function layer(side: number, fabric: THREE.Material, from = 0, offset = 0) {
	const first = Math.round(from * STEPS);
	const rows = STEPS - first;
	const geometry = new THREE.BufferGeometry();
	const position = new THREE.BufferAttribute(new Float32Array((rows + 1) * 24), 3);
	const normal = new THREE.BufferAttribute(new Float32Array((rows + 1) * 24), 3);
	const uvs: number[] = [];
	const index: number[] = [];
	for (let i = 0; i <= rows; i++) {
		for (const v of [-1, 1, 1, -1, 1, 1, -1, -1]) uvs.push((side * ((i / STEPS) * LENGTH)) / 8, (v * WIDE) / 16);
		if (i === rows) continue;
		for (let k = 0; k < 8; k += 2) {
			const a = i * 8 + k;
			index.push(...(side > 0 ? [a, a + 8, a + 1, a + 1, a + 8, a + 9] : [a, a + 1, a + 8, a + 1, a + 9, a + 8]));
		}
	}
	geometry.setAttribute('position', position);
	geometry.setAttribute('normal', normal);
	geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
	geometry.setIndex(index);
	const mesh = new THREE.Mesh(geometry, fabric);
	mesh.castShadow = mesh.receiveShadow = true;
	// Its outline changes all the time
	mesh.frustumCulled = false;
	return { mesh, position, normal, first, rows, offset };
}

/** The loose part of the strap on one side. It bends and twists but always keeps its length. */
function looseEnd(side: number, fabric: THREE.Material, double: number, metal: { object: THREE.Object3D; at: number }[]) {
	const layers = [layer(side, fabric), layer(side, fabric, double, -THICK - 0.2)];
	const object = new THREE.Group().add(...layers.map(({ mesh }) => mesh), ...metal.map(({ object }) => object));
	const basis = new THREE.Matrix4();

	const bend = (heading: Along, twist: Along, sink: Along) => {
		let { x, z } = LOOSE;
		const step = LENGTH / STEPS;
		for (let i = 0; i <= STEPS; i++) {
			const s = i / STEPS;
			const [along, turn] = [heading(s), twist(s)];
			if (i) {
				x += Math.cos(along) * step;
				z += Math.sin(along) * step;
			}
			const [sin, cos] = [Math.sin(turn), Math.cos(turn)];
			// Across the strap and out of its surface
			const wide = [-Math.sin(along) * sin, cos, Math.cos(along) * sin];
			const out = [-Math.sin(along) * cos, -sin, Math.cos(along) * cos];
			const corners = [[-1, 1, 0], [1, 1, 0], [1, -1, 1], [-1, -1, 1], [1, 1, 2], [1, -1, 2], [-1, -1, 3], [-1, 1, 3]];
			for (const { position, normal, first, rows, offset } of layers) {
				if (i < first) continue;
				// Sealed at both ends
				const thick = i === STEPS || (offset && i === STEPS - rows) ? 0.05 : THICK / 2;
				corners.forEach(([w, o, face], k) => {
					const at = [0, 1, 2].map((n) => wide[n] * w * (WIDE / 2) + out[n] * (o * thick + offset));
					const [nx, ny, nz] = [out, out.map((n) => -n), wide, wide.map((n) => -n)][face];
					const row = (i - first) * 8 + k;
					position.setXYZ(row, side * (x + at[0]), at[1] + sink(s), z + at[2]);
					normal.setXYZ(row, side * nx, ny, nz);
				});
			}
			for (const { object, at } of metal) {
				if (i !== Math.round(at * STEPS)) continue;
				// Its x axis points along the strap, its z axis out of it on the right and into it on the left
				basis.set(
					side * Math.cos(along), side * wide[0], out[0], side * (x + out[0] * MIDDLE),
					0, wide[1], side * out[1], sink(s) + out[1] * MIDDLE,
					Math.sin(along), wide[2], side * out[2], z + out[2] * MIDDLE,
					0, 0, 0, 1
				);
				object.position.setFromMatrixPosition(basis);
				object.quaternion.setFromRotationMatrix(basis);
			}
		}
		for (const { position, normal } of layers) position.needsUpdate = normal.needsUpdate = true;
	};
	return { object, bend };
}

// ── Clasp ─────────────────────────────────────────────────────────────────

// Between the two layers of the strap
const MIDDLE = -(THICK + 0.2) / 2;

const chrome = new THREE.MeshStandardMaterial({ color: '#dfe1e4', roughness: 0.08, metalness: 1 });

// A ring of wire from one position along the strap to another one, wide enough for the strap
function eye(from: number, to: number, wire: number) {
	const shape = { width: (to - from) / 2, height: WIDE / 2 + 1.9, radius: Math.min(2.4, (to - from) / 2 - 0.1) };
	const loop = outline(shape, 0, 6).slice(0, -1).map(({ x, y }) => new THREE.Vector3(x + (from + to) / 2, y, 0));
	return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(loop, true, 'centripetal'), 120, wire, 12, true);
}

// The strap goes around the bar at the end
function sleeve() {
	const geometry = new THREE.CylinderGeometry(1.7, 1.7, WIDE, 20);
	// The same weave as on the strap
	const { uv } = geometry.attributes;
	for (let i = 0; i < uv.count; i++) uv.setY(i, (uv.getY(i) * WIDE) / 8);
	return geometry;
}

// The end of the strap, folded back and sewn
function loop(fabric: THREE.Material) {
	const path = [[-1, 0.55], [0.5, 0.65], [3, 1.5], [5, 1.9], [6.4, 1.3], [6.9, 0], [6.4, -1.3], [5, -1.9], [3, -1.5], [0.5, -0.65], [-1, -0.55]];
	return group([band(path, WIDE, 90), fabric]);
}

// Bent out of a single piece of wire: around the end of the strap, along its edge and back through the loop
function hook(fabric: THREE.Material) {
	const wire = 1.2;
	const [near, far, edge] = [0, 9, WIDE / 2 + 2.6];
	const path = [
		[near, edge - 0.6], [near, 6], [near, -6], [near, 2 - edge], [0.7, 0.6 - edge], [2.2, -edge], [far - 2.2, -edge],
		[far - 0.7, 0.6 - edge], [far, 2 - edge], [far, -6], [far, 6], [far, edge - 1.6], [far - 0.6, edge - 0.3], [far - 2.2, edge]
	].map(([x, y]) => new THREE.Vector3(x, y, 0));
	const ends = [path[0], path[path.length - 1]].map(({ x, y }) => new THREE.SphereGeometry(wire, 14, 10).translate(x, y, 0));
	const curve = new THREE.CatmullRomCurve3(path, false, 'centripetal');
	return group([mergeGeometries([new THREE.TubeGeometry(curve, 160, wire, 14), ...ends]), chrome], [sleeve(), fabric]);
}

// Changes the length
function slider() {
	const bar = new THREE.CylinderGeometry(0.8, 0.8, WIDE + 3, 14);
	return group([mergeGeometries([eye(-4.6, 4.6, 1.35), bar]), chrome]);
}

interface Rest {
	/** Directions along the strap in the box, 0 is away from the device and negative is behind it. */
	left: number[];
	right: number[];
	/** How far the ends sink to the floor. */
	sink?: number;
	/** Shows its back to the camera. */
	flipped?: boolean;
}

/** The whole wearable and how its strap moves in the seconds since it left. */
async function wearable(color: string, thread: string, { left, right, sink = 0, flipped }: Rest) {
	const fabric = webbing();
	const bands: THREE.BufferGeometry[] = [];
	const threads: THREE.BufferGeometry[] = [];
	// A seam of thread across the strap
	const seam = (x: number, z: number) =>
		Array.from({ length: 15 }, (_, i) =>
			new THREE.CapsuleGeometry(0.24, 1.1, 3, 6).rotateZ(i % 2 ? 0.35 : -0.35).translate(x, (i - 7) * 1.62, z)
		);
	const slope = 0.36;
	for (const side of [-1, 1]) {
		await rest();
		// Around the bar and back over itself
		const z = (x: number) => WIRE_Z - (x - BAR) * slope;
		const flap = [[45, z(45) + 0.5], [38, z(38) + 0.55], [31, z(31) + 1], [27, z(27) + 1.6], [BAR, WIRE_Z + 1.7]];
		const loop = [[BAR - 1.7, WIRE_Z], [BAR, WIRE_Z - 1.7], [27, z(27) - 1.3], [31, z(31) - 0.6], [38, z(38) - 0.5], [45, z(45) - 0.5]];
		bands.push(band([...flap, ...loop].map(([x, depth]) => [side * x, depth]), WIDE, 110));
		// Three seams in the color of the device
		for (const x of [42.6, 38, 33.4]) threads.push(...seam(side * x, z(x) + (x < 34 ? 1.3 : 1.05)));
	}
	const yarn = plain(thread, 0.8);
	await nextFrame();
	const object = new THREE.Group().add(device(color), frame());
	await nextFrame();
	object.add(group([mergeGeometries(bands), fabric], [mergeGeometries(threads), yarn]));
	const sewn = group([mergeGeometries([-1, 1].flatMap((face) => [...seam(-5, face), ...seam(-8.5, face)])), yarn]);
	const ends = [
		{ ...looseEnd(-1, fabric, 0.966, [{ object: loop(fabric), at: 1 }, { object: sewn, at: 1 }]), rest: arcs(left), late: 0 },
		{ ...looseEnd(1, fabric, 0.76, [{ object: hook(fabric), at: 1 }, { object: slider(), at: 0.78 }]), rest: arcs(right), late: 1.9 }
	];
	for (const end of ends) object.add(end.object);

	const move = (since: number) => {
		// Not before it's above the walls of the box, the ring opens to the back and needs more room
		const free = flipped ? smooth(since, 0.72, 1.4) : smooth(since, 0.98, 1.6);
		// The ends hang behind while the device is pulled up
		const drag = flipped ? 1 : -1;
		for (const { bend, rest, late } of ends) {
			const heading = (s: number) => {
				const wave = Math.sin(s * 9 - since * 6.5 + late) * 0.95 * s;
				return THREE.MathUtils.lerp(rest(s), LOOSE.heading + (drag * 1.05 - LOOSE.heading * 0.6) * Math.min(1, s * 2) + wave, free);
			};
			const twist = (s: number) => Math.sin(s * 5 - since * 4.2 + late) * 1.1 * s * free;
			bend(heading, twist, (s) => -sink * smooth(s, 0, 0.5) * (1 - free));
		}
	};
	move(0);
	return { object, move };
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
	if (bands.length) parts.push([mergeGeometries(bands), webbing(PRINT)]);
	const result = group(...parts);
	result.rotation.x = -Math.PI / 2;
	result.scale.setScalar(SIZE);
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

/** Two chest straps, two of the printed prototypes and a phone with the app, all at the same scale. */
export async function gadoItems(): Promise<Item[]> {
	const half = [-0.3803, -0.5029, -0.7162, -1.0087, -1.3619, -1.7517, -2.1497, -2.5241, -2.8399, -3.0591, -Math.PI, -Math.PI];
	// Stands there closed to a ring, as it's worn around the chest
	const green = await wearable(GREEN, '#0f7d55', {
		// Both ends meet in the middle of the back, there the hook holds the loop
		left: half,
		right: half,
		sink: 7.2
	});
	green.object.scale.setScalar(SIZE);
	const ring = new THREE.Group().add(green.object);
	ring.position.set(92, 23.6 * SIZE, 50);
	ring.rotation.y = -0.05;

	// Lies on its front, so that the sensors on the back can be seen
	const violet = await wearable(VIOLET, '#8d2aa8', {
		// Too long for the box, so the strap lies there in loose folds
		left: [0.32, 0.43, 0.15, -0.07, -0.04, 0.11, -0.07, -0.93, -2.11, -3.19, -3.77, -3.83, -3.5, -3.15, -2.9, -2.85],
		right: [0.71, 0.22, -0.11, -0.02, 0.16, -1.08, -2.65, -3.9, -3.53, -3.37, -2.86, -1.6, -0.09, 0.6, 0.1, -0.5],
		flipped: true
	});
	violet.object.scale.setScalar(SIZE);
	violet.object.rotation.y = Math.PI;
	const back = new THREE.Group().add(violet.object);
	back.position.set(10, 14 * SIZE, 136);
	back.rotation.set(-Math.PI / 2, 0, 0.015);

	const app = await soon(phone);
	app.scale.setScalar(PHONE);
	const screen = new THREE.Group().add(app);
	screen.position.set(-150, 107, -96);
	screen.rotation.set(-0.16, 0.1, 0);

	const lay = (object: THREE.Object3D, x: number, z: number, turn: number) => {
		object.position.set(x, 0, z);
		object.rotation.y = turn;
		return object;
	};
	const pad: Shape = { width: 22, height: 22, radius: 9 };
	const dents = lay(await soon(() => prototype({ ...pad, ridge: 4, dips: 'round' }, [-14])), -206, 34, 0.1);
	const layers = lay(await soon(() => prototype({ ...pad, radius: 5, ridge: 6, layers: true }, [], true)), -136, 52, -0.25);
	return [
		{ object: dents, away: new THREE.Vector2(-1, 0.6).normalize() },
		{ object: layers, away: new THREE.Vector2(-0.5, 1).normalize() },
		{ object: back, away: new THREE.Vector2(0.9, 1).normalize(), profile: true, move: violet.move },
		{ object: screen, away: new THREE.Vector2(-1, -0.3).normalize(), profile: true },
		{ object: ring, away: new THREE.Vector2(0.5, 1).normalize(), profile: true, move: green.move }
	];
}
