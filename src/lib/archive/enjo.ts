import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { plain, type Item } from './contents';
import { soon } from './soon';

// Modeled after the two renderings, further developed into a trailer for camping by bike.
// In real millimeters, the head end and the bike are to the left, the ground is at 0
const SIZE = 1 / 6.4;

const ORANGE = '#f07d1a';
const BED = 380;
// Half of the distance between the two tubes of the bed
const SIDE = 330;
const TUBE = 25;
// The hinge turns around two points, that leaves room for the tent and the bed when it's folded
const HINGE = 110;
const WHEEL = 340;

type Point = [number, number, number];
const vector = (point: Point) => new THREE.Vector3(...point);

// Woven carbon, the light threads run diagonally
function twill() {
	const source = document.createElement('canvas');
	source.width = source.height = 64;
	const ctx = source.getContext('2d')!;
	for (let y = 0; y < 8; y++) {
		for (let x = 0; x < 8; x++) {
			const light = (x + y) % 4 < 2;
			ctx.fillStyle = light ? '#55585d' : '#1b1c1f';
			ctx.fillRect(x * 8, y * 8, 8, 8);
		}
	}
	const map = new THREE.CanvasTexture(source);
	map.wrapS = map.wrapT = THREE.RepeatWrapping;
	map.colorSpace = THREE.SRGBColorSpace;
	map.anisotropy = 8;
	return new THREE.MeshStandardMaterial({ map, roughness: 0.32, metalness: 0.2 });
}

function materials() {
	const tent = new THREE.MeshStandardMaterial({ color: '#c3c1bf', roughness: 0.55, side: THREE.DoubleSide });
	const fabric = new THREE.MeshStandardMaterial({ color: '#2450d8', roughness: 0.75, side: THREE.DoubleSide });
	return {
		carbon: twill(),
		black: plain('#1a1b1e', 0.4),
		rubber: plain('#141416', 0.85),
		orange: plain(ORANGE, 0.5),
		steel: new THREE.MeshStandardMaterial({ color: '#c4c7cb', roughness: 0.3, metalness: 0.7 }),
		pole: plain('#4b4c50', 0.6),
		paint: plain('#d9d6cf', 0.35),
		bag: plain('#d8641a', 0.8),
		fabric,
		tent
	};
}

type Materials = ReturnType<typeof materials>;

/** Collects the parts by material, so that each of them is drawn at once. */
function builder(all: Materials) {
	const parts = new Map<keyof Materials, THREE.BufferGeometry[]>();
	const add = (name: keyof Materials, ...geometries: THREE.BufferGeometry[]) => {
		parts.set(name, [...(parts.get(name) ?? []), ...geometries]);
	};
	const rod = (name: keyof Materials, from: Point, to: Point, radius: number, segments = 18) => {
		const [a, b] = [vector(from), vector(to)];
		const along = b.clone().sub(a);
		const geometry = new THREE.CylinderGeometry(radius, radius, along.length(), segments);
		// The same size of the weave on every tube
		const { uv } = geometry.attributes;
		for (let i = 0; i < uv.count; i++) {
			uv.setXY(i, uv.getX(i) * Math.max(1, Math.round(radius / 9)), (uv.getY(i) * along.length()) / 60);
		}
		geometry.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), along.normalize()));
		add(name, geometry.translate(...a.add(b).divideScalar(2).toArray()));
	};
	const bent = (name: keyof Materials, points: Point[], radius: number, closed = false) => {
		const curve = new THREE.CatmullRomCurve3(points.map(vector), closed, 'centripetal');
		add(name, new THREE.TubeGeometry(curve, points.length * 10, radius, 14, closed));
	};
	const build = () => {
		const result = new THREE.Group();
		for (const [name, geometries] of parts) {
			// Only the weave needs them, not every shape has them
			if (name !== 'carbon') for (const geometry of geometries) geometry.deleteAttribute('uv');
			const mesh = new THREE.Mesh(mergeGeometries(geometries.map((geometry) => (geometry.index ? geometry.toNonIndexed() : geometry))), all[name]);
			mesh.castShadow = mesh.receiveShadow = true;
			result.add(mesh);
		}
		return result;
	};
	return { add, rod, bent, build };
}

type Builder = ReturnType<typeof builder>;

// ── Wheel ─────────────────────────────────────────────────────────────────

function wheel({ add, rod }: Builder, x: number, z: number, wide = 34) {
	const y = WHEEL;
	add('rubber', new THREE.TorusGeometry(WHEEL - 15, 15, 14, 72).translate(x, y, z));
	// A deep rim like on racing bikes
	const rim = [[272, 0], [280, 7], [316, 11], [320, 0], [316, -11], [280, -7], [272, 0]].map(([r, h]) => new THREE.Vector2(r, h));
	add('black', new THREE.LatheGeometry(rim, 72).rotateX(Math.PI / 2).translate(x, y, z));
	rod('black', [x, y, z - wide], [x, y, z + wide], 15);
	for (const side of [-1, 1]) rod('black', [x, y, z + side * (wide - 4)], [x, y, z + side * wide], 26);
	for (let i = 0; i < 24; i++) {
		const side = i % 2 ? 1 : -1;
		const [out, hub] = [(i / 24) * Math.PI * 2, ((i + (i % 4 < 2 ? 3.4 : -3.4)) / 24) * Math.PI * 2];
		rod(
			'steel',
			[x + Math.cos(hub) * 24, y + Math.sin(hub) * 24, z + side * (wide - 3)],
			[x + Math.cos(out) * 276, y + Math.sin(out) * 276, z],
			2.2,
			6
		);
	}
}

// ── Trailer ───────────────────────────────────────────────────────────────

// Hangs a bit between the tubes
function bed({ add }: Builder, from: number, to: number, y: number, sag: number) {
	const sheet = new THREE.PlaneGeometry(to - from, SIDE * 2, 12, 20).rotateX(-Math.PI / 2);
	const { position } = sheet.attributes;
	for (let i = 0; i < position.count; i++) position.setY(i, -sag * (1 - (position.getZ(i) / SIDE) ** 2));
	sheet.computeVertexNormals();
	add('fabric', sheet.translate((from + to) / 2, y, 0));
}

/** One of the two side tubes from the hinge at 0 on, with the fabric of the bed around it. */
function sideTube({ rod }: Builder, end: number, z: number, sleeves: number[][]) {
	const dir = Math.sign(end);
	rod('carbon', [-dir * 48, 0, z], [end, 0, z], TUBE, 24);
	rod('orange', [end, 0, z], [end + dir * 14, 0, z], TUBE + 2, 24);
	for (const [from, to] of sleeves) rod('fabric', [dir * from, 0, z], [dir * to, 0, z], TUBE + 4, 24);
}

/** The half with the head end, it has its hinge at the origin and extends to the left. */
function headHalf(all: Materials, sag = 26) {
	const b = builder(all);
	const { rod } = b;
	const [end, post] = [-920, -730];
	const floor = -BED;
	for (const side of [-1, 1]) {
		const z = side * SIDE;
		sideTube(b, end, z, [[92, 690], [770, 850]]);
		rod('black', [post, floor + 12, z], [post, 146, z], 18);
		rod('orange', [post, floor, z], [post, floor + 12, z], 19);
		rod('orange', [post, 128, z], [post, 154, z], 20);
		rod('orange', [post, 0, z], [post, 0, z + side * (TUBE + 3)], 6);
		// Stiffens the legs
		rod('black', [post, floor + 120, z - side * 6], [end + 70, -12, z - side * 6], 8, 10);
	}
	for (const y of [-300, -190, -80]) rod('black', [post, y, -SIDE], [post, y, SIDE], 12);
	rod('fabric', [end + 30, 0, -SIDE], [end + 30, 0, SIDE], TUBE - 3);
	bed(b, end + 30, -92, 6, sag);
	return b.build();
}

/** The half with the wheels, it has its hinge at the origin and extends to the right. */
function wheelHalf(all: Materials) {
	const b = builder(all);
	const { rod } = b;
	const axle = 690;
	for (const side of [-1, 1]) {
		const z = side * SIDE;
		sideTube(b, 890, z, [[92, 610], [770, 850]]);
		// Holds the wheel right below the tube
		rod('carbon', [axle, 14, z], [axle, WHEEL - BED - 22, z], 21);
		rod('steel', [axle, WHEEL - BED, z], [axle, WHEEL - BED, z + side * 48], 10);
	}
	rod('carbon', [axle, WHEEL - BED, -SIDE], [axle, WHEEL - BED, SIDE], 14);
	rod('fabric', [860, 0, -SIDE], [860, 0, SIDE], TUBE - 3);
	bed(b, 92, 860, 6, 26);
	const wheels = builder(all);
	for (const side of [-1, 1]) wheel(wheels, axle, side * (SIDE + 84));
	const turning = wheels.build();
	turning.position.y = -BED;
	return b.build().add(turning);
}

// Connects both halves, its two pins are the points everything turns around
function hinge(all: Materials) {
	const b = builder(all);
	for (const side of [-1, 1]) {
		const shape = new THREE.Shape().absarc(HINGE, 0, 27, -Math.PI / 2, Math.PI / 2, false).absarc(-HINGE, 0, 27, Math.PI / 2, Math.PI * 1.5, false);
		const plate = new THREE.ExtrudeGeometry(shape, { depth: 14, bevelSize: 3, bevelThickness: 3, bevelSegments: 3, curveSegments: 18 });
		const { uv } = plate.attributes;
		for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) / 60, uv.getY(i) / 60);
		b.add('carbon', plate.translate(0, 0, side * (SIDE + TUBE + 12) - 7));
		const [inside, outside] = [side * SIDE, side * (SIDE + TUBE + 24)];
		for (const x of [-HINGE, HINGE]) b.rod('steel', [x, 0, inside], [x, 0, outside], 13);
		b.rod('orange', [0, 0, inside], [0, 0, outside], 7);
	}
	return b.build();
}

// The legs in the middle, when it's folded they become the handle and hold the coupling
const GRIP = 318;
function handle(all: Materials) {
	const { rod, build } = builder(all);
	for (const side of [-1, 1]) {
		const z = side * SIDE;
		rod('black', [0, 20, z], [0, 12 - BED, z], 18);
		rod('orange', [0, 12 - BED, z], [0, -BED, z], 19);
		rod('orange', [0, -GRIP, z - side * 18], [0, -GRIP, z - side * 165], 17);
	}
	rod('black', [0, -130, -SIDE], [0, -130, SIDE], 11);
	rod('black', [0, -GRIP, -SIDE], [0, -GRIP, SIDE], 11);
	return build();
}

// ── Tent ──────────────────────────────────────────────────────────────────

// Arches one after another: where they stand, where their top is, half of their width, how high and how steep they are
const ARCHES = [
	[-1000, -1000, 338, 14, 2],
	[-20, -330, 352, 1000, 2],
	[0, 10, 353, 962, 2.05],
	[22, 340, 354, 1010, 2.1],
	[250, 510, 396, 780, 2.5],
	[470, 700, 502, 605, 4.4],
	[760, 880, 530, 490, 6],
	[980, 1030, 528, 392, 6],
	[1110, 1125, 506, 268, 5],
	[1165, 1170, 430, 130, 3.4],
	[1184, 1184, 330, 6, 2.6]
];
const FIRST = 1 / (ARCHES.length - 1);

// The first part is straight, everything behind it is smooth
const spans = ARCHES[0].map((_, k) => {
	const curve = new THREE.CatmullRomCurve3(ARCHES.slice(1).map((arch, i) => new THREE.Vector3(i * 300, arch[k], 0)), false, 'centripetal');
	return (u: number) => {
		if (u <= FIRST) return THREE.MathUtils.lerp(ARCHES[0][k], ARCHES[1][k], u / FIRST);
		return curve.getPoint((u - FIRST) / (1 - FIRST)).y;
	};
});

/** A position on the tent, u from the head end to the wheels and s from one side to the other. */
function onTent(u: number, s: number) {
	const [base, top, width, height, steep] = spans.map((span) => span(u));
	const up = 1 - Math.abs(s) ** steep;
	return new THREE.Vector3(base + (top - base) * up, BED + 12 + height * up, s * width);
}

function tentSkin() {
	const [rows, columns] = [120, 56];
	const positions: number[] = [];
	const index: number[] = [];
	for (let i = 0; i <= rows; i++) {
		for (let j = 0; j <= columns; j++) {
			positions.push(...onTent(i / rows, Math.sin((j / columns - 0.5) * Math.PI)).toArray());
			if (i === rows || j === columns) continue;
			const a = i * (columns + 1) + j;
			index.push(a, a + 1, a + columns + 1, a + 1, a + columns + 2, a + columns + 1);
		}
	}
	const geometry = new THREE.BufferGeometry();
	geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
	geometry.setIndex(index);
	geometry.computeVertexNormals();
	return geometry;
}

/** A flat orange band sewn onto the tent. */
function piping(path: [number, number][], wide = 13) {
	const points = path.map(([u, s]) => onTent(u, s));
	const positions: number[] = [];
	const index: number[] = [];
	path.forEach(([u, s], i) => {
		const e = 0.004;
		const inside = s > 0 ? -e : e;
		const across = onTent(u, s + inside).sub(points[i]).multiplyScalar(Math.sign(inside));
		const out = onTent(Math.min(1, u + e), s).sub(onTent(Math.max(0, u - e), s)).cross(across).normalize();
		if (out.y < 0) out.negate();
		const along = points[Math.min(i + 1, points.length - 1)].clone().sub(points[Math.max(i - 1, 0)]).normalize();
		const side = out.clone().cross(along).normalize();
		for (const [w, h] of [[-1, -3], [-1, 5], [-0.6, 8], [0.6, 8], [1, 5], [1, -3]]) {
			positions.push(...points[i].clone().addScaledVector(side, w * wide).addScaledVector(out, h).toArray());
		}
		if (i === path.length - 1) return;
		for (let k = 0; k < 5; k++) {
			const a = i * 6 + k;
			index.push(a, a + 6, a + 1, a + 1, a + 6, a + 7);
		}
	});
	const geometry = new THREE.BufferGeometry();
	geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
	geometry.setIndex(index);
	geometry.computeVertexNormals();
	return geometry;
}

function tent(all: Materials) {
	const { add, build } = builder(all);
	add('tent', tentSkin());
	const arch = (u: number) =>
		piping(Array.from({ length: 81 }, (_, i): [number, number] => [u, Math.sin((i / 80 - 0.5) * Math.PI)]));
	// The door is on the side towards the viewer, its edges are straight
	const door = new THREE.CatmullRomCurve3(
		[[-790, 0], [-680, 170], [-540, 386], [-400, 602], [-346, 660], [-302, 610], [-230, 394], [-162, 190], [-98, 0]].map(([x, y]) => new THREE.Vector3(x, y, 0)),
		false,
		'centripetal'
	);
	const path = door.getSpacedPoints(100).map(({ x, y }): [number, number] => {
		// Finds the arch that goes through this position
		let [low, high] = [0, FIRST];
		for (let i = 0; i < 30; i++) {
			const u = (low + high) / 2;
			const [base, top, , height] = spans.map((span) => span(u));
			if (base + ((top - base) * y) / height < x || y > height) low = u;
			else high = u;
		}
		return [low, Math.sqrt(1 - Math.min(1, Math.max(0, y / spans[3](low))))];
	});
	add('orange', arch(FIRST), arch(FIRST * 3), piping(path, 11));
	return build();
}

// Folded between the two halves, held together by two straps
function foldedTent(all: Materials) {
	const { add, bent, build } = builder(all);
	const [long, high, deep] = [330, 58, 262];
	const box = (grow: number) => {
		const geometry = new THREE.SphereGeometry(1, 72, 40);
		const { position } = geometry.attributes;
		const round = (v: number, power: number) => Math.sign(v) * Math.abs(v) ** power;
		for (let i = 0; i < position.count; i++) {
			const [x, y, z] = [round(position.getX(i), 0.42), round(position.getY(i), 0.6), round(position.getZ(i), 0.42)];
			// Folds lie on top of one another
			const fold = 1 + 0.035 * Math.sin(y * 13 + x * 1.5) + 0.05 * Math.sin(x * 6 + z * 3) * Math.abs(y);
			position.setXYZ(i, x * (long + grow) * fold, y * (high + grow), z * (deep + grow) * fold);
		}
		geometry.computeVertexNormals();
		return geometry;
	};
	add('tent', box(0));
	for (const x of [-150, 170]) {
		const ring: Point[] = [];
		for (let i = 0; i < 40; i++) {
			const a = (i / 40) * Math.PI * 2;
			const round = (v: number, power: number) => Math.sign(v) * Math.abs(v) ** power;
			ring.push([x, round(Math.sin(a), 0.6) * (high + 3), round(Math.cos(a), 0.42) * (deep + 8)]);
		}
		bent('orange', ring, 7, true);
	}
	return build();
}

// ── Duffel bag ────────────────────────────────────────────────────────────

const BAG = { long: 272, wide: 150, high: 138, middle: 88, round: 46 };

/** A position on the bag, x along it, the angle starts at the top and grow is the distance to the fabric. */
function onBag(x: number, angle: number, grow = 0, share = 1) {
	const round = (v: number, power: number) => Math.sign(v) * Math.abs(v) ** power;
	const over = Math.max(0, Math.abs(x) - (BAG.long - BAG.round));
	const corner = BAG.round - Math.sqrt(Math.max(0, BAG.round ** 2 - over ** 2));
	// Full in the middle, gathered towards the ends
	const full = 1 - 0.07 * (x / BAG.long) ** 2;
	const fold = 2.5 * Math.sin(x * 0.045 + angle * 2) + 3.5 * Math.sin(angle * 9 + x * 0.012) * (x / BAG.long) ** 2;
	const out = grow + fold - corner;
	const y = (round(Math.cos(angle), 0.85) * (BAG.high * full + out)) * share;
	const z = (round(Math.sin(angle), 0.85) * (BAG.wide * full + out)) * share;
	// Lies flat on the fabric of the bed
	return new THREE.Vector3(x, BAG.middle + Math.max(y, -108 + y * 0.02), z);
}

function bagSkin() {
	// From the middle of one end to the middle of the other one
	const rings: [number, number][] = [];
	for (let i = 0; i < 6; i++) rings.push([-BAG.long, i / 6]);
	for (let i = 0; i <= 8; i++) rings.push([-BAG.long + BAG.round * (1 - Math.cos((i / 8) * (Math.PI / 2))), 1]);
	for (let i = 1; i < 40; i++) rings.push([THREE.MathUtils.lerp(BAG.round - BAG.long, 0, i / 40), 1]);
	const all = [...rings, [0, 1] as [number, number], ...rings.toReversed().map(([x, share]): [number, number] => [-x, share])];
	const around = 72;
	const positions: number[] = [];
	const index: number[] = [];
	all.forEach(([x, share], i) => {
		for (let j = 0; j < around; j++) {
			positions.push(...onBag(x, (j / around) * Math.PI * 2, 0, share).toArray());
			if (i === all.length - 1) continue;
			const [a, b] = [i * around + j, i * around + ((j + 1) % around)];
			index.push(a, b, a + around, b, b + around, a + around);
		}
	});
	const geometry = new THREE.BufferGeometry();
	geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
	geometry.setIndex(index);
	geometry.computeVertexNormals();
	return geometry;
}

/** A flat strap through the given points, across is the direction of its width. */
function webbing(points: THREE.Vector3[], across: THREE.Vector3, wide: number, thick = 5) {
	const positions: number[] = [];
	const index: number[] = [];
	points.forEach((point, i) => {
		const along = points[Math.min(i + 1, points.length - 1)].clone().sub(points[Math.max(i - 1, 0)]);
		const out = along.cross(across).normalize();
		for (const [w, h] of [[-1, 0], [-1, thick], [1, thick], [1, 0]]) {
			positions.push(...point.clone().addScaledVector(across, (w * wide) / 2).addScaledVector(out, h).toArray());
		}
		if (i === points.length - 1) return;
		for (let k = 0; k < 4; k++) {
			const [a, b] = [i * 4 + k, i * 4 + ((k + 1) % 4)];
			index.push(a, a + 4, b, b, a + 4, b + 4);
		}
	});
	const geometry = new THREE.BufferGeometry();
	geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
	geometry.setIndex(index);
	// Keeps the edges sharp
	const flat = geometry.toNonIndexed();
	flat.computeVertexNormals();
	return flat;
}

/** Lies on the folded trailer and is lashed to its tubes, the origin is between them. */
function duffel(all: Materials) {
	const { add, rod, bent, build } = builder(all);
	const lengthwise = new THREE.Vector3(1, 0, 0);
	const arc = (x: number, from: number, to: number, grow: number) =>
		Array.from({ length: 49 }, (_, i) => onBag(x, THREE.MathUtils.lerp(from, to, i / 48), grow));
	add('bag', bagSkin());
	// The zipper
	add('rubber', webbing(Array.from({ length: 41 }, (_, i) => onBag((i - 20) * 10.5, 0, 0.5)), new THREE.Vector3(0, 0, -1), 14, 3));
	for (const side of [-1, 1]) {
		for (const x of [-90, 90]) {
			const path = arc(x, side * 0.5, side * 2.2, 0.5);
			add('rubber', webbing(side > 0 ? path : path.reverse(), lengthwise, 26));
		}
		// Both handles meet above the zipper
		const [a, b] = [onBag(-90, side * 0.52, 5), onBag(90, side * 0.52, 5)];
		const top = BAG.middle + BAG.high + 44;
		bent('rubber', [a.toArray(), [-74, top - 26, side * 42], [-40, top, side * 10], [40, top, side * 10], [74, top - 26, side * 42], b.toArray()], 7);
	}
	rod('black', [-36, BAG.middle + BAG.high + 44, 0], [36, BAG.middle + BAG.high + 44, 0], 21);
	// Straps go straight from the tubes to where they touch the bag
	for (const x of [-180, 180]) {
		const tight: THREE.Vector3[] = [];
		const ends = [-1, 1].map((side) => new THREE.Vector3(x, 26, side * (SIDE + 16)));
		for (const point of [ends[0], ...arc(x, -Math.PI / 2, Math.PI / 2, 4), ends[1]]) {
			while (tight.length > 1) {
				const [before, last] = tight.slice(-2);
				if ((last.z - before.z) * (point.y - before.y) < (last.y - before.y) * (point.z - before.z)) break;
				tight.pop();
			}
			tight.push(point);
		}
		add('rubber', webbing(tight, lengthwise, 24));
		for (const side of [-1, 1]) rod('rubber', [x - 13, 0, side * SIDE], [x + 13, 0, side * SIDE], TUBE + 8, 24);
	}
	return build();
}

// ── Coupling and bike ─────────────────────────────────────────────────────

// Where the rear axle of the bike is, seen from the hinge of the folded trailer
const REAR = -730;
const COUPLING = 84;

/** The drawbar from the handle at 0 down to the rear axle. */
function drawbar(all: Materials, height: number) {
	const { rod, bent, add, build } = builder(all);
	const end = REAR + GRIP;
	const drop = WHEEL - height;
	// A clamp around the handle with a quick release
	rod('orange', [0, 0, 28], [0, 0, 92], 24, 24);
	rod('steel', [4, 26, 60], [4, 44, 60], 7);
	rod('steel', [4, 42, 60], [52, 48, 66], 5);
	bent('carbon', [[-14, 0, 60], [-70, 0, 62], [-190, -18, 78], [end + 110, drop + 28, COUPLING + 6], [end + 44, drop + 4, COUPLING + 6]], 15);
	// The joint gives way in curves
	rod('rubber', [end + 50, drop + 5, COUPLING + 6], [end + 22, drop, COUPLING + 6], 19);
	add('orange', new THREE.SphereGeometry(23, 24, 16).translate(end, drop, COUPLING + 6));
	rod('steel', [end, drop, 58], [end, drop, COUPLING + 34], 8);
	rod('black', [end, drop, 64], [end, drop, 72], 19);
	// The strap that holds it if the joint should fail
	bent('orange', [[-120, -8, 84], [-210, -70, 98], [end + 90, drop - 46, 100], [end + 12, drop - 22, 96]], 4);
	return build();
}

function bike(all: Materials) {
	const b = builder(all);
	const { rod, bent, add } = b;
	const front = -1030;
	for (const x of [0, front]) wheel(b, x, 0, 44);
	const crank: Point = [-430, 278, 0];
	const seat: Point = [-280, 770, 0];
	const [low, high]: Point[] = [[front + 172, 722, 0], [front + 218, 862, 0]];
	const between = (a: Point, c: Point, t: number): Point => [0, 1, 2].map((i) => a[i] + (c[i] - a[i]) * t) as Point;

	rod('paint', crank, between(crank, seat, 1.05), 17);
	rod('paint', between(low, high, 0.22), crank, 20);
	rod('paint', between(low, high, 0.78), between(crank, seat, 0.94), 16);
	rod('paint', low, high, 23);
	for (const side of [-1, 1]) {
		rod('paint', [crank[0] + 24, crank[1] + 4, side * 26], [0, WHEEL, side * 58], 10);
		rod('paint', [seat[0] - 6, seat[1] - 34, side * 14], [0, WHEEL, side * 58], 8);
		bent('paint', [[low[0], low[1] - 6, side * 14], [low[0] - 12, low[1] - 40, side * 42], [front + 86, 520, side * 50], [front, WHEEL, side * 54]], 11);
		add('paint', new THREE.CylinderGeometry(17, 17, 7, 20).rotateX(Math.PI / 2).translate(0, WHEEL, side * 58));
	}
	rod('paint', [low[0], low[1] - 8, -30], [low[0], low[1] - 8, 30], 17);
	rod('black', [crank[0], crank[1], -36], [crank[0], crank[1], 36], 21);

	// Saddle
	rod('black', between(crank, seat, 1), between(crank, seat, 1.33), 13);
	const saddle = new THREE.SphereGeometry(1, 36, 24);
	const { position } = saddle.attributes;
	for (let i = 0; i < position.count; i++) {
		const [x, y, z] = [position.getX(i), position.getY(i), position.getZ(i)];
		// Narrow in front and wide where one sits
		const wide = THREE.MathUtils.lerp(20, 74, THREE.MathUtils.smoothstep(x, -0.5, 0.75));
		position.setXYZ(i, x * 138, y * (y > 0 ? 17 : 30) + 10 * x * x, z * wide);
	}
	saddle.computeVertexNormals();
	add('rubber', saddle.translate(-246, 952, 0));

	// Stem and handlebar
	const top = between(low, high, 1.32);
	rod('black', high, top, 16);
	const bar: Point = [top[0] - 92, top[1] + 12, 0];
	rod('black', top, bar, 15);
	rod('black', [bar[0], bar[1], -150], [bar[0], bar[1], 150], 13);
	for (const side of [-1, 1]) {
		const z = side * 205;
		bent('orange', [
			[bar[0], bar[1], side * 90], [bar[0], bar[1], side * 178], [bar[0] - 16, bar[1], z - side * 4], [bar[0] - 66, bar[1] - 6, z],
			[bar[0] - 96, bar[1] - 42, z], [bar[0] - 84, bar[1] - 96, z], [bar[0] - 38, bar[1] - 124, z], [bar[0] + 34, bar[1] - 128, z]
		], 15);
		bent('black', [[bar[0] - 74, bar[1] + 6, z], [bar[0] - 100, bar[1] + 34, z], [bar[0] - 112, bar[1] + 26, z], [bar[0] - 124, bar[1] - 60, z]], 9);
	}

	// Cranks, pedals and the chain on the right side of the bike
	const chain = -48;
	add('black', new THREE.TorusGeometry(88, 7, 8, 48).translate(crank[0], crank[1], chain));
	for (let i = 0; i < 5; i++) {
		const a = (i / 5) * Math.PI * 2;
		rod('black', [crank[0], crank[1], chain], [crank[0] + Math.cos(a) * 86, crank[1] + Math.sin(a) * 86, chain], 7, 10);
	}
	for (const radius of [46, 38, 30]) {
		add('steel', new THREE.CylinderGeometry(radius, radius, 5, 32).rotateX(Math.PI / 2).translate(0, WHEEL, -30 - (46 - radius)));
	}
	for (const side of [-1, 1]) rod('steel', [crank[0], crank[1] + side * 91, chain], [-4, WHEEL + side * 42, chain + 8], 4, 8);
	for (const side of [-1, 1]) {
		const [dx, dy, z] = [side * 160, side * 62, side * 62];
		rod('steel', [crank[0], crank[1], side * 36], [crank[0], crank[1], z], 12);
		rod('black', [crank[0], crank[1], z], [crank[0] + dx, crank[1] + dy, z], 11);
		const pedal = new THREE.BoxGeometry(84, 18, 78).translate(crank[0] + dx, crank[1] + dy, z + side * 48);
		add('rubber', pedal);
	}
	return b.build();
}

// ── Box ───────────────────────────────────────────────────────────────────

/** Unfolded with the tent, the drawbar is turned back below the bed. */
function open(all: Materials) {
	const result = new THREE.Group();
	const place = (part: THREE.Object3D, x: number, y: number) => {
		part.position.set(x, y, 0);
		result.add(part);
	};
	place(headHalf(all), -HINGE, BED);
	place(wheelHalf(all), HINGE, BED);
	place(hinge(all), 0, BED);
	place(handle(all), 0, BED);
	const coupling = drawbar(all, BED + HINGE);
	coupling.rotation.z = Math.PI;
	place(coupling, 0, BED - GRIP);
	result.add(tent(all));
	return result;
}

/** Folded to a trolley and coupled to the bike. */
function closed(all: Materials) {
	const result = new THREE.Group();
	const middle = BED + HINGE;
	// Upside down, but the fabric still hangs down
	const head = headHalf(all, -22);
	head.position.y = BED + HINGE * 2;
	head.rotation.z = Math.PI;
	const wheels = wheelHalf(all);
	wheels.position.y = BED;
	const joint = hinge(all);
	joint.position.y = middle;
	joint.rotation.z = Math.PI / 2;
	const grip = handle(all);
	grip.position.y = middle;
	grip.rotation.z = -Math.PI / 2;
	const fabric = foldedTent(all);
	fabric.position.set(410, middle + 2, 0);
	const coupling = drawbar(all, middle);
	coupling.position.set(-GRIP, middle, 0);
	const luggage = duffel(all);
	luggage.position.set(388, BED + HINGE * 2, 0);
	const pulling = bike(all);
	pulling.position.x = REAR;
	return result.add(head, wheels, joint, grip, fabric, luggage, coupling, pulling);
}

/** The box of Enjo: the shelter unfolded and another one folded behind a bike. */
export async function enjoItems(): Promise<Item[]> {
	const all = materials();
	const lay = (object: THREE.Object3D, x: number, z: number) => {
		object.scale.setScalar(SIZE);
		object.position.set(x, 0, z);
		return new THREE.Group().add(object);
	};
	const shelter = lay(await soon(() => open(all)), 58, 78);
	const trailer = lay(await soon(() => closed(all)), 82, -92);
	// They turn around their own middle on the way out
	for (const object of [shelter, trailer]) {
		const middle = new THREE.Box3().setFromObject(object).getCenter(new THREE.Vector3());
		object.children[0].position.sub(middle);
		object.position.copy(middle);
	}
	return [
		{ object: shelter, away: new THREE.Vector2(0.5, 1).normalize(), profile: true },
		{ object: trailer, away: new THREE.Vector2(-0.4, -1).normalize(), profile: true, wait: 0.25 }
	];
}
