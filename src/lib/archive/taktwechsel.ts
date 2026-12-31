import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { assemble } from './assemble';
import { plain, type Item } from './contents';
import { nextFrame, rest, soon } from './soon';

// Modeled after the renderings, the real size is estimated and everything has the same scale
const SIZE = 0.3;

const LENGTH = 1800;
const DEPTH = 440;
const FRAME = 250;
const BAR = 80;
const POST = 45;
const SLAT = { wide: 46, high: 28 };
const STEP = (LENGTH - POST * 2) / 20;
const TUBE = 27;
const BALL = 43;
// The bench turns around this point below its seat
const PIVOT = 48;
const SEAT = 545;
const TILT = 0.06;

// The heat tints the steel, each color is a pitch, from high to low
const TINTS = [
	['#a9cf6a', '#eef3a8', '#79c79a', '#d9ec9c'],
	['#5fc4a0', '#b9f0d2', '#46a9a4', '#a4e8cb'],
	['#1f9fb4', '#8fe3e4', '#1b7fb0', '#5fcfd6'],
	['#1b57c8', '#6fb4f2', '#1a3fae', '#3f8fe6'],
	['#4a35bd', '#b48bea', '#2f3fc4', '#7d5be0']
];
const PITCHES = [230, 262, 296, 328, 360];
// The color of each slider and how far it is pushed to the front
const SLIDERS = [
	[1, 92], [0, -90], [2, 92], [4, 92], [3, -60], [1, -120], [2, 60], [0, -40], [4, 92], [3, 50],
	[1, -90], [0, 20], [3, 70], [2, -130], [1, 80], [4, 30], [3, 60], [2, 92], [0, 40], [4, -80]
];

function texture(width: number, height: number, draw: (ctx: CanvasRenderingContext2D) => void) {
	const source = document.createElement('canvas');
	source.width = width;
	source.height = height;
	draw(source.getContext('2d')!);
	const map = new THREE.CanvasTexture(source);
	map.wrapS = map.wrapT = THREE.RepeatWrapping;
	map.colorSpace = THREE.SRGBColorSpace;
	return map;
}

// Spots of rust and zinc or the fibers of the board, always the same ones
const spots = (ground: string, colors: string[], count: number, size: number) =>
	texture(256, 256, (ctx) => {
		ctx.fillStyle = ground;
		ctx.fillRect(0, 0, 256, 256);
		let seed = 23;
		const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
		for (let i = 0; i < count; i++) {
			ctx.globalAlpha = 0.15 + random() * 0.4;
			ctx.fillStyle = colors[i % colors.length];
			ctx.beginPath();
			ctx.ellipse(random() * 256, random() * 256, random() * size, random() * size * 1.8, 0, 0, Math.PI * 2);
			ctx.fill();
		}
	});

function materials() {
	const tints = texture(256, 40, (ctx) => {
		TINTS.forEach((colors, row) => {
			const gradient = ctx.createLinearGradient(0, 0, 256, 0);
			colors.forEach((color, i) => gradient.addColorStop(i / (colors.length - 1), color));
			ctx.fillStyle = gradient;
			ctx.fillRect(0, row * 8, 256, 8);
		});
	});
	// Smaller versions would mix the rows
	tints.generateMipmaps = false;
	tints.minFilter = THREE.LinearFilter;
	const sheet = (map: THREE.Texture) => new THREE.MeshStandardMaterial({ map, roughness: 0.55, metalness: 0.45 });
	return {
		// Blasted with beads, so it hardly shines
		steel: new THREE.MeshStandardMaterial({ color: '#cfd2d3', roughness: 0.5, metalness: 0.45 }),
		tint: new THREE.MeshStandardMaterial({ map: tints, roughness: 0.24, metalness: 0.5 }),
		ball: new THREE.MeshStandardMaterial({ color: '#74777a', roughness: 0.55, metalness: 0.4 }),
		chrome: new THREE.MeshStandardMaterial({ color: '#dfe1e4', roughness: 0.08, metalness: 1 }),
		dark: plain('#1d2430', 0.7),
		gray: new THREE.MeshStandardMaterial({ color: '#8b8d91', roughness: 0.55, metalness: 0.35 }),
		zinc: new THREE.MeshStandardMaterial({ color: '#b4b8b8', roughness: 0.5, metalness: 0.45 }),
		rust: sheet(spots('#8a6a3e', ['#6b4e2c', '#9c7c48', '#7a5a32', '#8c8a7c'], 2600, 3)),
		raw: sheet(spots('#7f7c76', ['#646059', '#96938b', '#71655a'], 2600, 2.5)),
		board: new THREE.MeshStandardMaterial({ map: spots('#bb9a75', ['#ad8b66', '#c7a883'], 1800, 1.6), roughness: 0.9 }),
		burnt: plain('#33241a', 0.95)
	};
}

type Materials = ReturnType<typeof materials>;
type Name = keyof Materials;
type Parts = [Name, THREE.BufferGeometry][];

/** A block from its size and the middle of it. */
const block = (size: [number, number, number], at: [number, number, number]) => new THREE.BoxGeometry(...size).translate(...at);
const rounded = (size: [number, number, number], at: [number, number, number], radius = 3) => new RoundedBoxGeometry(...size, 2, radius).translate(...at);

/** Colors a part with one of the tints, they change around it. */
function tinted(geometry: THREE.BufferGeometry, row: number) {
	const { position, uv } = geometry.attributes;
	for (let i = 0; i < uv.count; i++) uv.setXY(i, Math.abs(Math.atan2(position.getX(i), position.getZ(i))) / Math.PI, 1 - (row + 0.5) / TINTS.length);
	return geometry;
}

// ── Sound tubes ───────────────────────────────────────────────────────────

/** Stands on the ground, sawn open from below to a hole, which makes it sound. */
function tube(name: Name, round: boolean, radius: number, length: number, slit: number, gap = 5): Parts {
	const wall = 2.5;
	const way = (r: number, open: number) => {
		if (!round) return [[open / 2, -r], [r, -r], [r, r], [-r, r], [-r, -r], [-open / 2, -r]].map(([x, y]) => new THREE.Vector2(x, y));
		const from = Math.asin(open / 2 / r);
		return Array.from({ length: 33 }, (_, i) => {
			const angle = -Math.PI / 2 + THREE.MathUtils.lerp(from, Math.PI * 2 - from, i / 32);
			return new THREE.Vector2(Math.cos(angle) * r, Math.sin(angle) * r);
		});
	};
	const open = new THREE.Shape([...way(radius, gap), ...way(radius - wall, gap).reverse()]);
	const closed = new THREE.Shape(way(radius, 0));
	closed.holes.push(new THREE.Path(way(radius - wall, 0)));
	const solids = [
		new THREE.ExtrudeGeometry(open, { depth: slit, bevelEnabled: false }),
		new THREE.ExtrudeGeometry(closed, { depth: length - slit, bevelEnabled: false }).translate(0, 0, slit)
	];
	const hole = new THREE.CylinderGeometry(gap * 0.95, gap * 0.95, 1.6, 20).rotateX(Math.PI / 2).translate(0, slit, radius);
	return [
		...solids.map((solid): Parts[number] => {
			const { uv } = solid.attributes;
			for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) / 160, uv.getY(i) / 160);
			return [name, solid.rotateX(-Math.PI / 2)];
		}),
		['dark', hole]
	];
}

const colored = (row: number): Parts =>
	tube('tint', true, TUBE, PITCHES[row], PITCHES[row] * 0.62).map(([name, geometry]) => [name, name === 'tint' ? tinted(geometry, row) : geometry]);

// ── Seat ──────────────────────────────────────────────────────────────────

/** A sleeve that slides along a slat, open at the bottom. */
function sleeve(): THREE.BufferGeometry[] {
	const [wide, high, long] = [SLAT.wide + 7, SLAT.high + 5, 66];
	const top = rounded([wide, 5, long], [0, 2, 0], 2);
	const sides = [-1, 1].map((side) => block([3, high, long], [(side * (wide - 3)) / 2, 2 - high / 2, 0]));
	// Holds the tube
	return [top, ...sides, block([wide - 6, 4, 40], [0, -SLAT.high - 5, 0])];
}

/** A front of two bars, the ball rolls on the lower one. */
function front(name: Name, length: number, side: number): Parts {
	const z = (side * DEPTH) / 2;
	const inner = length - POST * 2;
	const parts: Parts = [
		[name, block([inner, BAR, 5], [0, -BAR / 2, z - side * 2.5])],
		[name, block([inner, BAR, 5], [0, BAR / 2 - FRAME, z - side * 2.5])],
		[name, block([inner, 4, 86], [0, BAR - FRAME - 2, z - side * 43])],
		[name, block([inner, 4, 50], [0, -2, z - side * 25])]
	];
	return parts;
}

async function bench(all: Materials) {
	const parts: Parts = [...front('steel', LENGTH, 1), ...front('steel', LENGTH, -1)];
	for (const side of [-1, 1]) parts.push(['steel', rounded([POST, FRAME + SLAT.high, DEPTH], [(side * (LENGTH - POST)) / 2, (SLAT.high - FRAME) / 2, 0], 4)]);
	for (const [i, [row, z]] of SLIDERS.entries()) {
		await rest();
		const x = (i - 9.5) * STEP;
		parts.push(['steel', rounded([SLAT.wide, SLAT.high, DEPTH + 8], [x, SLAT.high / 2 + 0.4, 0], 4)]);
		for (const part of sleeve()) parts.push(['tint', tinted(part, row).translate(x, SLAT.high + 2, z)]);
		for (const [name, geometry] of colored(row)) parts.push([name, geometry.translate(x, -PITCHES[row] - 5, z)]);
	}
	await nextFrame();
	const seat = assemble(all, parts);
	seat.position.y = PIVOT;
	const ball = new THREE.Mesh(new THREE.SphereGeometry(BALL, 40, 28), all.ball);
	ball.castShadow = ball.receiveShadow = true;
	ball.position.set(0, PIVOT + BAR - FRAME + BALL, DEPTH / 2 - 7 - BALL);
	const rocking = new THREE.Group().add(seat, ball);

	const stand: Parts = [['steel', block([270, 8, DEPTH + 60], [0, 4, 0])]];
	const height = SEAT + 8;
	const plate = new THREE.Shape([[-135, 0], [135, 0], [88, height], [-88, height]].map(([x, y]) => new THREE.Vector2(x, y)));
	for (const side of [-1, 1]) {
		const z = side * (DEPTH / 2 + 22);
		stand.push(['steel', new THREE.ExtrudeGeometry(plate, { depth: 16, bevelSize: 1.5, bevelThickness: 1.5, bevelSegments: 2 }).translate(0, 0, z - 8)]);
		stand.push(['ball', new THREE.CylinderGeometry(22, 22, 4, 32).rotateX(Math.PI / 2).translate(0, SEAT - PIVOT, z + side * 11)]);
	}
	rocking.position.y = SEAT - PIVOT;

	// Rocks on its way out, the ball always follows to the lower side
	const reach = LENGTH / 2 - POST - BALL - 2;
	const move = (since: number) => {
		rocking.rotation.z = TILT * Math.cos(since * 4);
		ball.position.x = -reach * Math.cos(Math.max(0, since - 0.18) * 4);
	};
	move(0);
	return { object: new THREE.Group().add(assemble(all, stand), rocking), move };
}

// ── Functional model ──────────────────────────────────────────────────────

/** A part of the seat in full size, held by a box of laser-cut board. */
function model(all: Materials) {
	const wide = STEP * 4 + 40;
	const [half, base, top] = [DEPTH / 2, 105, 340];
	const parts: Parts = front('gray', wide, 1).map(([name, geometry]) => [name, geometry.translate(0, top, 0)]);
	for (const side of [-1, 1]) {
		parts.push(['gray', rounded([POST, FRAME, 34], [(side * (wide - POST)) / 2, top - FRAME / 2, half - 17], 3)]);
		for (const y of [top - 28, top - 52, top - FRAME + 30]) {
			parts.push(['chrome', new THREE.CylinderGeometry(4, 4, 2, 14).rotateX(Math.PI / 2).translate((side * (wide - POST)) / 2, y, half + 0.6)]);
		}
	}
	// The board goes around the outside of the steel frame
	const [outer, deep] = [wide + 14, half + 7];
	parts.push(
		['board', block([outer, base, 5], [0, base / 2, deep])],
		['board', block([5, base, deep * 2 - 5], [-outer / 2 + 2.5, base / 2, 0])],
		['board', block([5, base, deep * 2 - 5], [outer / 2 - 2.5, base / 2, 0])],
		['board', block([outer - 10, 5, deep * 2 - 5], [0, 2.5, 0])],
		['board', block([outer, top - 0.5, 60], [0, top / 2, -deep + 27.5])]
	);
	// The laser burns the edges, they show where the boards meet
	const dash = (size: [number, number, number], at: [number, number, number]) => parts.push(['burnt', block(size, at)]);
	for (let i = 0; i < 7; i++) {
		const x = (i - 3) * (outer / 7.4);
		dash([26, 3, 5.6], [x, base - 1.3, deep]);
		dash([26, 4, 0.8], [x, 5, deep + 2.5]);
		for (const side of [-1, 1]) dash([5.6, 3, 28], [(side * (outer - 5)) / 2, base - 1.3, (i - 2.4) * 58]);
	}
	for (let i = 0; i < 3; i++) for (const side of [-1, 1]) dash([5.6, 20, 5.6], [(side * (outer - 5)) / 2, 20 + i * 33, deep]);
	for (let i = 0; i < 6; i++) for (const side of [-1, 1]) dash([0.8, 26, 4], [(side * outer) / 2, 30 + i * 54, 60 - deep]);

	[70, -70, 86, 20].forEach((z, i) => {
		const x = (i - 1.5) * STEP;
		parts.push(['gray', rounded([SLAT.wide, SLAT.high, DEPTH + 8], [x, top + SLAT.high / 2 + 0.4, 0], 5)]);
		for (const part of sleeve()) parts.push(['gray', part.translate(x, top + SLAT.high + 2, z)]);
		for (const [name, geometry] of tube('gray', false, 23, 190 + i * 12, 110)) parts.push([name, geometry.translate(x, top - 195 - i * 12, z)]);
	});
	parts.push(['chrome', new THREE.SphereGeometry(BALL, 48, 32).translate(POST + BALL + 3 - wide / 2, top + BAR - FRAME + BALL, half - 7 - BALL)]);
	return assemble(all, parts);
}

// ── Box ───────────────────────────────────────────────────────────────────

/** The five tubes that were compared, sawn open from above. */
function samples(all: Materials) {
	const upside = (parts: Parts, length: number, foot = 0): Parts => parts.map(([name, geometry]) => [name, geometry.rotateZ(Math.PI).translate(0, length + foot, 0)]);
	const flange = (radius: number): Parts => [
		['zinc', new THREE.CylinderGeometry(radius, radius, 3, 40).translate(0, 26.5, 0)],
		['zinc', block([26, 25, 3], [0, 12.5, 0])],
		['zinc', block([26, 3, 22], [0, 1.5, 0])]
	];
	return [
		upside(tube('rust', false, 20, 330, 150, 8), 330),
		upside(tube('rust', false, 26, 335, 165, 8), 335),
		[...upside(tube('zinc', false, 26, 285, 160, 2), 285, 25), ...[-14, 14].map((x): Parts[number] => ['zinc', block([3, 26, 24], [x, 13, 0])])],
		[...upside(tube('raw', true, 28, 225, 150, 7), 225, 28), ...flange(31)],
		[...upside(tube('raw', true, 20, 215, 145, 7), 215, 28), ...flange(29)]
	].map((parts) => assemble(all, parts as Parts));
}

/** The box of Taktwechsel: the bench, the model that tested it and its tubes, in the order in which they leave the box. */
export async function taktwechselItems(): Promise<Item[]> {
	const all = materials();
	const lay = (object: THREE.Object3D, x: number, z: number, turn = 0) => {
		object.scale.setScalar(SIZE);
		object.position.set(x, 0, z);
		object.rotation.y = turn;
		return object;
	};
	const away = (x: number, z: number) => new THREE.Vector2(x, z).normalize();

	const { object, move } = await bench(all);
	const lying = PITCHES.map((length, row) => {
		const inner = assemble(all, colored(row));
		inner.position.y = -length / 2;
		// Its slit looks up a bit
		inner.rotation.y = 0.5;
		const outer = lay(new THREE.Group().add(inner), -215 + row * 34, 85, 0);
		outer.rotation.set(-Math.PI / 2, 0, 0.08 * (row - 2));
		outer.position.y = TUBE * SIZE + 0.3;
		return outer;
	});
	return [
		{ object: lay(object, 0, -98), away: away(-0.1, 1), profile: true, move },
		{ object: lay(await soon(() => model(all)), 195, 88, -0.35), away: away(1, 0.5) },
		...(await soon(() => samples(all))).map((sample, i): Item => ({ object: lay(sample, -14 + i * 29, 62 + (i % 2) * 26, 0.2 - i * 0.12), away: away(-0.2 + i * 0.2, 1) })),
		...lying.map((tube, i): Item => ({ object: tube, away: away(-1, 0.8 - i * 0.25) }))
	];
}
