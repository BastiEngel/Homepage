import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { group, lathe, plain, type Item } from './contents';
import { glass } from './myzelfusion';
import { person } from './people';
import { nextFrame, soon } from './soon';

// Modeled after the renderings. The vehicle is 555 units high, it drives along x and
// stands on y = 0, the cabin is in front and the tanks are at the back.
const SIZE = 0.58;
// The little ones of the city model
const SMALL = 0.1;
const BLUE = '#2036e0';

type Point = [number, number, number];
type Part = [THREE.BufferGeometry, THREE.Material];

// The same on every visit
const dice = (seed: number) => () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const { lerp, clamp } = THREE.MathUtils;

function paint(width: number, height: number, draw: (ctx: CanvasRenderingContext2D) => void) {
	const source = document.createElement('canvas');
	source.width = width;
	source.height = height;
	draw(source.getContext('2d')!);
	const map = new THREE.CanvasTexture(source);
	map.colorSpace = THREE.SRGBColorSpace;
	map.wrapS = map.wrapT = THREE.RepeatWrapping;
	map.anisotropy = 8;
	return map;
}

// Softly through all points
function curve(points: [number, number][]) {
	return (x: number) => {
		let i = 0;
		while (i < points.length - 2 && x > points[i + 1][0]) i++;
		const slope = (k: number) => {
			const [a, b] = [points[Math.max(0, k - 1)], points[Math.min(points.length - 1, k + 1)]];
			return (b[1] - a[1]) / (b[0] - a[0]);
		};
		const [[x0, y0], [x1, y1]] = [points[i], points[i + 1]];
		const d = x1 - x0;
		const t = clamp((x - x0) / d, 0, 1);
		const u = 1 - t;
		return y0 * (1 + 2 * t) * u * u + slope(i) * d * t * u * u + y1 * t * t * (3 - 2 * t) - slope(i + 1) * d * t * t * u;
	};
}

function rounded(corners: [number, number, number][], steps = 8) {
	return corners.flatMap(([x, y, radius], i) => {
		const at = new THREE.Vector2(x, y);
		const ends = [corners.at(i - 1)!, corners[(i + 1) % corners.length]].map(([a, b]) => {
			const way = new THREE.Vector2(a, b).sub(at);
			return at.clone().add(way.setLength(Math.min(radius, way.length() * 0.48)));
		});
		return new THREE.QuadraticBezierCurve(ends[0], at, ends[1]).getPoints(steps);
	});
}

function pipe(points: Point[], radius: number, closed = false, round = 24) {
	const path = new THREE.CurvePath<THREE.Vector3>();
	const all = points.map((point) => new THREE.Vector3(...point));
	// Straight pieces with bent corners
	const bend = (i: number) => {
		const at = all[(i + all.length) % all.length];
		return [-1, 1].map((step) => {
			const way = all[(i + step + all.length) % all.length].clone().sub(at);
			return at.clone().add(way.setLength(Math.min(round, way.length() * 0.48)));
		});
	};
	const last = closed ? all.length : all.length - 1;
	let from = closed ? bend(0)[1] : all[0];
	for (let i = 1; i <= last; i++) {
		if (!closed && i === last) {
			path.add(new THREE.LineCurve3(from, all[i]));
			break;
		}
		const [start, end] = bend(i);
		path.add(new THREE.LineCurve3(from, start));
		path.add(new THREE.QuadraticBezierCurve3(start, all[i % all.length], end));
		from = end;
	}
	const pieces = path.curves.map((part) => new THREE.TubeGeometry(part, part instanceof THREE.LineCurve3 ? 1 : 8, radius, 12));
	// Closes the ends
	if (!closed) for (const at of [all[0], all[last]]) pieces.push(new THREE.SphereGeometry(radius, 12, 8).translate(at.x, at.y, at.z) as never);
	return mergeGeometries(pieces as THREE.BufferGeometry[]);
}

const both = (make: (side: number) => THREE.BufferGeometry) => [make(1), make(-1)];

// ── Cabin ─────────────────────────────────────────────────────────────────

const FRONT = 232;
const roof = curve([[-60, 550], [0, 553], [60, 548], [120, 538], [170, 520], [205, 495], [222, 474], [FRONT, 446]]);
const sill = curve([[-60, 178], [60, 172], [120, 156], [165, 130], [195, 100], [215, 74], [FRONT, 58]]);
const half = curve([[-60, 128], [60, 127], [150, 125], [FRONT, 121]]);

// Points along the straight edges too, at most so far apart
const dense = (points: THREE.Vector2[], gap: number) =>
	points.flatMap((at, i) => {
		const next = points[(i + 1) % points.length];
		const steps = Math.max(1, Math.round(at.distanceTo(next) / gap));
		return Array.from({ length: steps }, (_, k) => at.clone().lerp(next, k / steps));
	});

// In front of a slanted line the sides turn towards the door
function bevel(x: number, y: number) {
	const beyond = x - 172 - (y - 196) * 0.113;
	const soft = 4;
	const run = beyond < -soft ? 0 : beyond < soft ? (beyond + soft) ** 2 / (4 * soft) : beyond;
	return 1 - (run * 0.42) / half(x);
}

/** The outline of the cabin at x, z and y of each point. */
function section(x: number) {
	const [top, low] = [roof(x), sill(x)];
	// The sides are flat and lean in a little
	const right: [number, number, number][] = [[half(x), low, 12], [half(x) * 0.94, top, 30]];
	const left = right.map(([z, y, radius]) => [-z, y, radius] as [number, number, number]).reverse();
	const ring = rounded([...right, ...left]).flatMap((at, i, all) => {
		const next = all[(i + 1) % all.length];
		// The same number everywhere, so that the sections fit together
		return i % 9 === 8 ? Array.from({ length: 24 }, (_, k) => at.clone().lerp(next, k / 24)) : [at];
	});
	for (const at of ring) at.x *= bevel(x, at.y);
	return ring;
}

/** How far the wall is from the middle. */
function wall(x: number, y: number) {
	const ring = section(x);
	for (let i = 0; i < ring.length / 2; i++) {
		const [a, b] = [ring[i], ring[i + 1]];
		if (a.x > 0 && b.x > 0 && a.y <= y && b.y >= y && b.y > a.y) return lerp(a.x, b.x, (y - a.y) / (b.y - a.y));
	}
	return 0;
}

// Where the chamfer around the side window begins, the top follows the roof
const WINDOW = dense(rounded([[-46, 194, 20], [130, 194, 24], [167, 340, 110], [187, 480, 36], [90, 514, 90], [-46, 522, 24]]), 10);
const CHAMFER = { width: 13, depth: 9 };
// The part of the side that the picture with the hole covers
const HOLE = { x: -80, y: 160, width: 320, height: 400 };

function windowHole() {
	const map = paint(1024, 1280, (ctx) => {
		ctx.fillStyle = '#ffffff';
		ctx.fillRect(0, 0, 1024, 1280);
		ctx.fillStyle = '#000000';
		ctx.beginPath();
		for (const { x, y } of inset(1)) ctx.lineTo(((x - HOLE.x) / HOLE.width) * 1024, (1 - (y - HOLE.y) / HOLE.height) * 1280);
		ctx.fill();
		// A thin line of the wall is missing outside as well, there lies the edge of the chamfer
		ctx.strokeStyle = '#000000';
		ctx.lineWidth = 9;
		ctx.closePath();
		ctx.stroke();
	});
	map.wrapS = map.wrapT = THREE.ClampToEdgeWrapping;
	map.colorSpace = THREE.NoColorSpace;
	return map;
}

function cabin() {
	const sections: number[] = [];
	for (let x = -60; x < 150; x += 10) sections.push(x);
	for (let x = 150; x < 216; x += 4) sections.push(x);
	for (let i = 0; i <= 8; i++) sections.push(216 + (FRONT - 216) * Math.sin((i / 8) * Math.PI * 0.5));
	const positions: number[] = [];
	const index: number[] = [];
	let count = 0;
	for (const x of sections) {
		const ring = section(x);
		count = ring.length;
		for (const { x: z, y } of ring) positions.push(x, y, z);
	}
	for (let s = 0; s < sections.length - 1; s++) {
		for (let i = 0; i < count; i++) {
			const [a, b] = [s * count + i, s * count + ((i + 1) % count)];
			index.push(a, a + count, b, b, a + count, b + count);
		}
	}
	// Both ends
	for (const [s, flip] of [[0, 1], [sections.length - 1, 0]]) {
		// Points of their own, so that the edge stays sharp
		const from = positions.length / 3;
		positions.push(...positions.slice(s * count * 3, (s + 1) * count * 3));
		const middle = positions.length / 3;
		positions.push(sections[s], (roof(sections[s]) + sill(sections[s])) / 2, 0);
		for (let i = 0; i < count; i++) {
			const [a, b] = [from + i, from + ((i + 1) % count)];
			index.push(...(flip ? [middle, a, b] : [middle, b, a]));
		}
	}
	const uv: number[] = [];
	for (let i = 0; i < positions.length; i += 3) uv.push((positions[i] - HOLE.x) / HOLE.width, (positions[i + 1] - HOLE.y) / HOLE.height);
	const geometry = new THREE.BufferGeometry();
	geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
	geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
	geometry.setIndex(index);
	geometry.computeVertexNormals();
	return geometry;
}

// The outline of the window, so far inside
function inset(distance: number) {
	return WINDOW.map((at, i) => {
		const along = WINDOW[(i + 1) % WINDOW.length].clone().sub(WINDOW.at(i - 1)!).normalize();
		return new THREE.Vector2(at.x - along.y * distance, at.y + along.x * distance);
	});
}

// A surface between rings around the window, each is so far inside, scaled and in front of the wall
function around(side: number, rings: [number, number, number][]) {
	const positions: number[] = [];
	const index: number[] = [];
	const middle = new THREE.Vector2(62, 350);
	for (const [distance, scale, out] of rings) {
		for (const at of inset(distance)) {
			const { x, y } = at.sub(middle).multiplyScalar(scale).add(middle);
			positions.push(x, y, side * (wall(x, y) + out));
		}
	}
	const count = WINDOW.length;
	for (let s = 0; s < rings.length - 1; s++) {
		for (let i = 0; i < count; i++) {
			const [a, b] = [s * count + i, s * count + ((i + 1) % count)];
			index.push(...(side > 0 ? [a, b, a + count, b, b + count, a + count] : [a, a + count, b, b, a + count, b + count]));
		}
	}
	const geometry = new THREE.BufferGeometry();
	geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
	geometry.setIndex(index);
	geometry.computeVertexNormals();
	return geometry;
}

// A plate with round corners in front of the door
function plate(width: number, low: number, high: number, radius: number, out: number, gap = 0) {
	const outline = (more: number) =>
		rounded([
			[-width / 2 - more, low - more, radius + more],
			[width / 2 + more, low - more, radius + more],
			[width / 2 + more, high + more, radius + more],
			[-width / 2 - more, high + more, radius + more]
		]);
	const shape = new THREE.Shape(outline(gap));
	// Only the thin line around it
	if (gap) shape.holes.push(new THREE.Path(outline(0)));
	return new THREE.ExtrudeGeometry(shape, { depth: out + 9, bevelEnabled: false }).rotateY(Math.PI / 2).translate(FRONT - 9, 0, 0);
}

async function cabinParts(): Promise<Part[]> {
	const silver = new THREE.MeshStandardMaterial({ color: '#bcbbba', roughness: 0.36, metalness: 0.5 });
	const door = new THREE.MeshStandardMaterial({ color: '#c3c1bf', roughness: 0.42, metalness: 0.4 });
	const frosted = new THREE.MeshStandardMaterial({ color: '#d9dcde', roughness: 0.55, metalness: 0.15 });
	const lamp = new THREE.MeshStandardMaterial({ color: '#ffffff', emissive: '#ffffff', emissiveIntensity: 0.7 });
	// The window lies deeper, only a chamfer leads down to it
	const pierced = silver.clone();
	pierced.alphaMap = windowHole();
	pierced.alphaTest = 0.5;
	const { width, depth } = CHAMFER;
	const chamfers = await soon(() => both((side) => around(side, [[0, 1, 0], [width, 1, -depth]])));
	const lips = await soon(() => both((side) => around(side, [[-4, 1, 0.25], [0, 1, 0]])));
	const panes: THREE.BufferGeometry[] = [];
	for (const side of [1, -1]) {
		panes.push(await soon(() => around(side, [1, 0.9, 0.8, 0.7, 0.6, 0.5, 0.4, 0.3, 0.2, 0.1, 0].map((scale) => [width, scale, -depth]))));
	}
	await nextFrame();
	const base = new RoundedBoxGeometry(187, 128, 176, 4, 5).translate(128.5, 118, 0);
	return [
		[cabin(), pierced],
		[base, silver],
		[mergeGeometries([...lips, ...chamfers]), silver],
		[mergeGeometries(panes), frosted],
		// Flush with the front, there is only a thin gap around it
		[plate(172, 62, 436, 26, 1.4, 1.3), plain('#2b2b2d', 0.8)],
		[plate(172, 62, 436, 26, 1.4), door],
		[plate(134, 206, 420, 16, 2.8), new THREE.MeshStandardMaterial({ color: '#141518', roughness: 0.16 })],
		[mergeGeometries(both((side) => new RoundedBoxGeometry(6, 104, 5, 3, 2.4).translate(FRONT - 2, 178, side * 93))), lamp]
	];
}

// ── Frame at the back ─────────────────────────────────────────────────────

const bumper = (side: number, y: number, shorter = 0): Point[] => [[-66 - shorter, y, side * 122], [-236, y, side * 118], [-238, y, side * (84 + shorter)]];

function frame() {
	const plates: THREE.BufferGeometry[] = [];
	const pieces = both((side) =>
		pipe([[-68, 34, side * 112], [-68, 552, side * 112], [-228, 536, side * 102], [-228, 46, side * 102], [-196, 40, side * 92]], 7, false, 30)
	);
	// Across the back, the upper ones are bent a bit
	for (const [x, y, z, rise] of [[-222, 533, 100, 11], [-80, 550, 110, 9], [-228, 508, 102, 0], [-228, 190, 102, 0], [-224, 46, 98, 0], [-68, 40, 112, 0]]) {
		pieces.push(pipe([[x, y, -z], [x, y + rise, -z * 0.4], [x, y + rise, z * 0.4], [x, y, z]], 6.5));
	}
	for (const side of [1, -1]) {
		for (const y of [508, 344]) pieces.push(pipe([[-68, y, side * 112], [-228, y, side * 102]], 4.5));
		// The bumper around the corner with the light in between
		for (const y of [158, 190]) pieces.push(pipe(bumper(side, y), 9, false, 22));
		// Which sits in a plate between both pipes
		const plate = rounded([[-66, 126, 1], [-240, 122, 20], [-242, 84, 1], [-234, 84, 1], [-232, 114, 13], [-66, 118, 1]]);
		const band = new THREE.Shape(plate.map(({ x, y }) => new THREE.Vector2(x, side * y)));
		plates.push(new THREE.ExtrudeGeometry(band, { depth: 30, bevelEnabled: false }).rotateX(Math.PI / 2).translate(0, 189, 0));
		// Rails below the floor
		pieces.push(pipe([[-200, 40, side * 78], [225, 40, side * 78]], 7));
	}
	// Around the front of the cabin
	pieces.push(pipe([[60, 52, 97], [FRONT + 5, 52, 97], [FRONT + 5, 52, -97], [60, 52, -97]], 7.5, false, 20));
	return mergeGeometries([...pieces.map((piece) => piece.toNonIndexed()), ...plates]);
}

// The folded arms that spread the fertiliser
function sprayer(): Part[] {
	const blue: THREE.BufferGeometry[] = [pipe([[-254, 246, -118], [-254, 246, 118]], 7)];
	const thin: THREE.BufferGeometry[] = [pipe([[-254, 280, -118], [-254, 280, 118]], 2.6)];
	const holders: THREE.BufferGeometry[] = [];
	const tips: THREE.BufferGeometry[] = [];
	const nozzle = (x: number, z: number) => {
		thin.push(new THREE.CylinderGeometry(2, 2, 34, 8).translate(x, 264, z));
		holders.push(new THREE.CylinderGeometry(3.6, 3.6, 16, 10).translate(x, 230, z));
		tips.push(new THREE.CylinderGeometry(5, 0.8, 11, 12).translate(x, 217, z));
	};
	for (const side of [1, -1]) {
		blue.push(pipe([[-262, 246, side * 128], [-66, 240, side * 136]], 6.5));
		blue.push(new RoundedBoxGeometry(34, 26, 12, 2, 4).translate(-240, 238, side * 112));
		thin.push(pipe([[-250, 280, side * 128], [-110, 278, side * 134], [-68, 246, side * 136]], 2.6));
		for (const z of [28, 76]) nozzle(-254, side * z);
		for (const x of [-210, -160, -110]) nozzle(x, side * 131);
	}
	return [
		[mergeGeometries(blue.map((g) => (g.index ? g.toNonIndexed() : g))), plain(BLUE, 0.38)],
		[mergeGeometries(thin), plain('#c3c8cc', 0.25)],
		[mergeGeometries(holders), plain('#1a1b1e', 0.5)],
		[mergeGeometries(tips), plain('#f3df1f', 0.4)]
	];
}

// ── Tanks ─────────────────────────────────────────────────────────────────

const TANK = { x: -150, z: 50, radius: 46 };

// Urine with the microorganisms swimming in it
function brew() {
	const random = dice(11);
	return paint(1024, 1024, (ctx) => {
		const fill = ctx.createLinearGradient(0, 0, 0, 1024);
		for (const [at, color] of [[0, '#e8b414'], [0.12, '#ee9a16'], [0.8, '#dd7a14'], [1, '#c9a012']] as const) fill.addColorStop(at, color);
		ctx.fillStyle = fill;
		ctx.fillRect(0, 0, 1024, 1024);
		for (let i = 0; i < 2600; i++) {
			// Denser on one side
			const x = (0.5 + (random() - 0.5) * (random() < 0.75 ? 0.55 : 1)) * 1024;
			ctx.fillStyle = random() < 0.7 ? 'rgb(70 28 8 / 0.75)' : 'rgb(160 60 14 / 0.7)';
			ctx.beginPath();
			ctx.ellipse(x, 60 + random() * 964, 1 + random() * 4, 1 + random() * 5, random() * 3, 0, 7);
			ctx.fill();
		}
	});
}

const SILVER = new THREE.MeshStandardMaterial({ color: '#c9ccd0', roughness: 0.3, metalness: 0.6 });

// Four of them reach into the liquid through the necks of the bioreactor
function probes() {
	const [caps, heads, rods]: THREE.BufferGeometry[][] = [[], [], []];
	for (let i = 0; i < 4; i++) {
		const angle = Math.PI / 4 + (i * Math.PI) / 2;
		const place = (geometry: THREE.BufferGeometry) =>
			geometry.rotateZ(-0.24).translate(27, 500, 0).rotateY(angle);
		caps.push(place(new THREE.CylinderGeometry(6.5, 6.5, 9, 18)));
		heads.push(place(new RoundedBoxGeometry(11, 24, 11, 2, 1.2).translate(0, 16, 0)));
		// One is longer and stirs
		const length = i === 2 ? 112 : 74;
		rods.push(place(new THREE.CylinderGeometry(1.8, 1.8, length, 10).translate(0, -length / 2 - 1, 0)));
		if (i !== 2) continue;
		rods.push(place(new THREE.CylinderGeometry(3.4, 3.4, 8, 14).translate(0, -length, 0)));
		for (let k = 0; k < 3; k++) {
			const blade = new THREE.SphereGeometry(1, 16, 10).scale(12, 1.2, 7).rotateX(0.7).translate(13, -length, 0);
			rods.push(place(blade.rotateY((k * Math.PI * 2) / 3)));
		}
	}
	return group([mergeGeometries(caps), plain('#1b1c1f', 0.5)], [mergeGeometries(heads), SILVER], [mergeGeometries(rods), SILVER]);
}

// Closes the filter, long rods with nuts at their ends hold it together
function lid() {
	const radius = TANK.radius + 9;
	const plate = lathe([[0, 498], [radius - 1, 498], [radius, 499], [radius, 511], [radius - 1, 512], [0, 512]], 56);
	const rods: THREE.BufferGeometry[] = [];
	for (let i = 0; i < 4; i++) {
		const angle = Math.PI / 4 + (i * Math.PI) / 2;
		const [x, z] = [Math.cos(angle) * (radius - 4.5), Math.sin(angle) * (radius - 4.5)];
		rods.push(new THREE.CylinderGeometry(1.8, 1.8, 336, 10).translate(x, 350, z));
		rods.push(new THREE.CylinderGeometry(4, 4, 5, 6).translate(x, 514.5, z));
	}
	return group([plate, plain(BLUE, 0.38)], [mergeGeometries(rods), SILVER]);
}

// Like glass the liquid is only solid where it is blurred by the box, so that the stirrer can be seen in it
function cloudy(geometry: THREE.BufferGeometry) {
	const look = { map: brew(), roughness: 0.3, emissive: '#7a3c00', emissiveIntensity: 0.35 };
	const solid = new THREE.MeshStandardMaterial({ ...look, alphaTest: 0.5 });
	const blurred = new THREE.Mesh(geometry, solid);
	blurred.castShadow = true;
	blurred.onBeforeRender = (renderer) => {
		solid.opacity = renderer.getRenderTarget() ? 1 : 0;
	};
	const clear = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ ...look, transparent: true, opacity: 0.5 }));
	// Colors what is behind it before that
	const tint = new THREE.MeshBasicMaterial({
		color: '#f59a1c',
		blending: THREE.MultiplyBlending,
		premultipliedAlpha: true,
		transparent: true,
		depthWrite: false,
		toneMapped: false,
		fog: false
	});
	return new THREE.Group().add(blurred, new THREE.Mesh(geometry, tint), clear);
}

// Thin glass tubes in the gap between the tanks, one from the filter to the bioreactor and one to the pump
function tubes() {
	const over: Point[] = [[-165, 512, 28], [-165, 529, 28], [-196, 529, 7], [-196, 212, 7], [-196, 212, -7], [-196, 490, -7], [-179, 490, -23]];
	const down: Point[] = [[-196, 77, 27], [-208, 88, 12], [-208, 470, 5], [-208, 470, -9], [-208, 150, -9], [-172, 150, -29]];
	const filled = [
		pipe([[-196, 262, 7], [-196, 212, 7], [-196, 212, -7], [-196, 262, -7]], 1.9, false, 7),
		pipe(down, 1.9, false, 7)
	];
	const fittings = [
		new THREE.CylinderGeometry(5.5, 5.5, 8, 16).translate(-165, 516, 28),
		new THREE.CylinderGeometry(5, 5, 6, 16).rotateX(Math.PI / 2).translate(-196, 77, 27)
	];
	return group([mergeGeometries(filled), plain('#d9a21c', 0.25)], [mergeGeometries(fittings), plain('#1b1c1f', 0.5)]).add(
		glass(mergeGeometries([pipe(over, 3.2, false, 7), pipe(down, 3.2, false, 7)]), '#e6edf0', 0.2, 0.4)
	);
}

function tanks() {
	const result = new THREE.Group();
	const cone = [[0, 112], [9, 114], [12, 128], [TANK.radius - 4, 164], [TANK.radius, 178]];
	const inside = (points: number[][]) => {
		const geometry = lathe(points.map(([x, y]) => [Math.max(0, x - 3), y]), 40);
		// Even along the height
		const { position, uv } = geometry.attributes;
		for (let i = 0; i < uv.count; i++) uv.setY(i, (position.getY(i) - 112) / 328);
		return geometry;
	};
	const contents: [number, THREE.Object3D][] = [
		[-1, cloudy(inside([...cone, [TANK.radius, 440], [0, 440]]))],
		// The charcoal filter above and what has already run through it
		[1, group([inside([...cone, [TANK.radius, 268], [0, 268]]), plain('#241a0d', 0.2)], [inside([[0, 330], [TANK.radius, 330], [TANK.radius, 470], [0, 470]]), plain('#37383b', 0.95)])]
	];
	for (const [side, content] of contents) {
		const top = side < 0 ? [[TANK.radius, 468], [TANK.radius - 5, 488], [22, 502], [20, 512], [0, 512]] : [[TANK.radius, 500]];
		const tank = new THREE.Group().add(content, glass(lathe([...cone, ...top], 48), '#e6edf0', 0.14, 0.3));
		// Clamped to the frame
		const rings = [186, side < 0 ? 452 : 344];
		const bands = rings.map((y) => lathe([[TANK.radius + 0.5, y - 6], [TANK.radius + 4, y - 6], [TANK.radius + 4, y + 6], [TANK.radius + 0.5, y + 6]], 48));
		tank.add(group([mergeGeometries(bands), plain(BLUE, 0.38)]));
		tank.add(side < 0 ? probes() : lid());
		tank.position.set(TANK.x, 0, side * TANK.z);
		result.add(tank);
	}
	return result.add(tubes());
}

// The underside of the toilet, it hangs below the cabin and stands on the drawer
function toilet() {
	const bowl = lathe([[33, 184], [32, 152], [30, 138], [26, 126], [26, 113]], 48).scale(1, 1, 1.2);
	const ceramic = [bowl, pipe([[-46, 184, 14], [-46, 150, 14], [-14, 122, 14]], 7.5, false, 18), pipe([[40, 122, 45], [2, 122, 45]], 7.5)];
	ceramic.push(new THREE.CylinderGeometry(7.5, 5, 18, 16).rotateZ(-Math.PI / 2).translate(-7, 122, 45));
	// Leads the urine to the bioreactor
	const drain: Point[] = [[-20, 122, 45], [-64, 122, 45], [-64, 150, -6], [-127, 150, -31]];
	const coupling = new THREE.CylinderGeometry(7, 7, 8, 20).rotateZ(Math.PI / 2).translate(-18, 122, 45);
	return group(
		[mergeGeometries(ceramic), new THREE.MeshStandardMaterial({ color: '#d6d6d4', roughness: 0.55, side: THREE.DoubleSide })],
		[coupling, plain('#1b1c1f', 0.5)],
		[pipe(drain, 2.4, false, 14), plain('#d9a21c', 0.25)]
	).add(glass(pipe(drain, 4, false, 14), '#e6edf0', 0.2, 0.4));
}

// Pump, hoses and the drawer for the solids between the wheels
function machinery() {
	const hoses = [
		pipe([[-150, 116, -50], [-150, 72, -50], [-196, 66, -10], [-180, 66, 40]], 5, false, 30),
		pipe([[-128, 136, -34], [-120, 78, -20], [-150, 64, 20], [-120, 70, 60]], 4, false, 30),
		pipe([[-150, 116, 50], [-150, 80, 50], [-90, 72, 40], [-60, 90, 10]], 5, false, 30)
	];
	const pump = new THREE.CylinderGeometry(13, 13, 34, 24).rotateX(Math.PI / 2).translate(-196, 76, 46);
	return new THREE.Group().add(
		group(
			[new RoundedBoxGeometry(150, 12, 168, 2, 4).translate(-146, 54, 0), plain('#2a2b2e', 0.6)],
			[mergeGeometries(hoses), plain('#3b3d41', 0.55)],
			[pump, new THREE.MeshStandardMaterial({ color: '#d0d3d6', roughness: 0.25, metalness: 0.8 })],
			[new RoundedBoxGeometry(82, 26, 150, 2, 6).translate(-14, 70, 0), plain('#5b4a3a', 1)],
			[new RoundedBoxGeometry(92, 6, 160, 2, 2.5).translate(-14, 110, 0), plain(BLUE, 0.4)]
		),
		glass(new RoundedBoxGeometry(92, 56, 160, 3, 9).translate(-14, 80, 0), '#dfe4e6', 0.22, 0.4)
	);
}

// ── Wheels ────────────────────────────────────────────────────────────────

const WHEEL = { radius: 66, width: 42, y: 66, z: 150 };

/** Without air in it, the spokes of rubber carry the vehicle. Its axis is z, the outside is in front. */
function wheel(): Part[] {
	const { radius, width } = WHEEL;
	const w = width / 2;
	const tread = lathe([[radius - 9, -w + 2], [radius - 4, -w], [radius - 2.5, -w + 4], [radius - 2.5, w - 4], [radius - 4, w], [radius - 9, w - 2], [radius - 9, -w + 2]], 64).rotateX(Math.PI / 2);
	const rubber: THREE.BufferGeometry[] = [tread];
	const knobs = 44;
	for (let i = 0; i < knobs; i++) {
		for (const [z, long, shift] of [[-w + 5, 9, 0], [-6, 10, 0.5], [6, 10, 0.5], [w - 5, 9, 0]]) {
			rubber.push(new THREE.BoxGeometry(7, 4, long).translate(0, radius - 2, z).rotateZ(((i + shift) / knobs) * Math.PI * 2));
		}
	}
	const spokes = 40;
	for (let i = 0; i < spokes; i++) {
		// Each of them is bent like an arrow
		for (const [from, to, a, b] of [[36, 47, 0, 7], [47, 58, 7, 0]]) {
			const length = Math.hypot(to - from, b - a);
			rubber.push(
				new THREE.BoxGeometry(2.3, length + 1.5, width - 8)
					.rotateZ(-Math.atan2(b - a, to - from))
					.translate((a + b) / 2, (from + to) / 2, 0)
					.rotateZ((i / spokes) * Math.PI * 2)
			);
		}
	}
	const hub = lathe([[0, -w + 4], [36, -w + 4], [37.5, -w + 7], [37.5, w - 6], [35.5, w - 3], [30, w - 0.5], [9, w + 1.5], [8, w + 0.2], [0, w + 0.2]], 56).rotateX(Math.PI / 2);
	const slots = [0, 1, 2].map((i) => new RoundedBoxGeometry(3.4, 17, 2, 2, 0.9).translate(0, 20, w + 0.4).rotateZ((i / 3) * Math.PI * 2 + Math.PI));
	return [
		[mergeGeometries(rubber), plain('#17181a', 0.75)],
		[hub, new THREE.MeshStandardMaterial({ color: '#c6c1bc', roughness: 0.35, metalness: 0.5 })],
		[mergeGeometries(slots), plain('#f7f6f3', 0.3)]
	];
}

const AXLES = [-150, 138];

function wheels() {
	const result = new THREE.Group();
	const parts = wheel();
	for (const x of AXLES) {
		for (const side of [1, -1]) {
			const copy = group(...parts);
			copy.position.set(x, WHEEL.y, side * WHEEL.z);
			copy.rotation.y = side > 0 ? 0 : Math.PI;
			result.add(copy);
		}
	}
	const springs: THREE.BufferGeometry[] = [];
	const axles: THREE.BufferGeometry[] = [];
	for (const x of AXLES) {
		axles.push(new THREE.CylinderGeometry(8, 8, WHEEL.z * 2 - 20, 16).rotateX(Math.PI / 2).translate(x, WHEEL.y, 0));
		for (const side of [1, -1]) {
			for (let i = 0; i < 6; i++) springs.push(new THREE.TorusGeometry(9, 2.2, 8, 20).rotateX(Math.PI / 2).translate(x, 78 + i * 7, side * 108));
			axles.push(new THREE.CylinderGeometry(4.5, 4.5, 64, 12).translate(x, 96, side * 108));
		}
	}
	return result.add(group([mergeGeometries(springs), plain('#ecd51c', 0.4)], [mergeGeometries(axles), plain('#232427', 0.5)]));
}

async function vehicle() {
	const light = both((side) => pipe(bumper(side, 174, 9), 5.3, false, 22));
	return new THREE.Group().add(
		group(...(await cabinParts()), [frame(), plain(BLUE, 0.38)], [mergeGeometries(light), new THREE.MeshStandardMaterial({ color: '#ff3320', emissive: '#ff2410', emissiveIntensity: 0.5 })], ...sprayer()),
		await soon(tanks),
		await soon(machinery),
		await soon(toilet),
		await soon(wheels)
	);
}

// ── City model ────────────────────────────────────────────────────────────

/** Cast in blue resin. */
function smallVehicle() {
	const resin = new THREE.MeshPhysicalMaterial({ color: '#2415a8', roughness: 0.18, clearcoat: 0.6, emissive: '#1a0c9c', emissiveIntensity: 0.35 });
	const round: THREE.BufferGeometry[] = [];
	for (const x of AXLES) {
		for (const side of [1, -1]) round.push(new THREE.CylinderGeometry(WHEEL.radius, WHEEL.radius, 40, 28).rotateX(Math.PI / 2).translate(x, WHEEL.y, side * 135));
	}
	const base = new RoundedBoxGeometry(420, 100, 180, 2, 14).translate(10, 104, 0);
	const tank = new RoundedBoxGeometry(120, 340, 170, 3, 40).translate(-150, 330, 0);
	const result = group(
		[cabin(), resin],
		[frame(), resin],
		[base, resin],
		[mergeGeometries(round), resin],
		[tank, new THREE.MeshStandardMaterial({ color: '#b9cdf0', roughness: 0.3 })]
	);
	result.scale.setScalar(SMALL);
	return result;
}

function plywood(seed: number) {
	const random = dice(seed);
	const side = paint(512, 1024, (ctx) => {
		let y = 0;
		for (let i = 0; y < 1024; i++) {
			const height = 15 + random() * 9;
			const long = i % 2;
			const light = random() * 14;
			ctx.fillStyle = long ? `rgb(${226 + light} ${196 + light} ${152 + light})` : `rgb(${196 + light} ${158 + light} ${122 + light})`;
			ctx.fillRect(0, y, 512, height);
			// Grain along the layer or the fine slanted lines of a cut across it
			for (let k = 0; k < (long ? 7 : 60); k++) {
				ctx.strokeStyle = `rgb(112 72 44 / ${0.12 + random() * 0.3})`;
				ctx.lineWidth = 0.8 + random();
				const x = random() * 512;
				const at = y + random() * height;
				ctx.beginPath();
				ctx.moveTo(x, at);
				ctx.lineTo(x + (long ? 120 + random() * 260 : 10 + random() * 22), clamp(at + (random() - 0.5) * (long ? 3 : 16), y, y + height));
				ctx.stroke();
			}
			ctx.fillStyle = 'rgb(74 46 26 / 0.75)';
			ctx.fillRect(0, y - 1, 512, 1.8);
			// Here and there a piece is missing
			if (random() < 0.07) {
				ctx.fillStyle = '#1d130c';
				ctx.fillRect(random() * 420, y + 3, 24 + random() * 60, height - 6);
			}
			y += height;
		}
	});
	const top = paint(512, 512, (ctx) => {
		ctx.fillStyle = '#ecd2a0';
		ctx.fillRect(0, 0, 512, 512);
		for (let x = -40; x < 560; x += 16 + random() * 44) {
			ctx.strokeStyle = `rgb(206 140 62 / ${0.25 + random() * 0.4})`;
			ctx.lineWidth = 3 + random() * 9;
			ctx.beginPath();
			for (let y = 0; y <= 512; y += 16) ctx.lineTo(x + Math.sin(y / 140 + x / 90) * 16, y);
			ctx.stroke();
		}
	});
	return [side, top].map((map) => new THREE.MeshStandardMaterial({ map, roughness: 0.8 }));
}

function house(width: number, height: number, depth: number, seed: number) {
	const [side, top] = plywood(seed);
	side.map!.repeat.set(1, height / 200);
	const mesh = new THREE.Mesh(new THREE.BoxGeometry(width, height, depth).translate(0, height / 2, 0), [side, side, top, top, side, side]);
	mesh.castShadow = mesh.receiveShadow = true;
	return mesh;
}

/** A crumpled sheet of paper on a stick. */
function tree(height: number, radius: number, seed: number) {
	const random = dice(seed);
	const planes = (count: number, make: () => number) =>
		Array.from({ length: count }, () => ({
			along: new THREE.Vector3(random() - 0.5, random() - 0.5, random() - 0.5).normalize(),
			at: make(),
			deep: 0.05 + random() * 0.13
		}));
	const faces = planes(34, () => 0.8 + random() * 0.24);
	const folds = planes(22, () => random() * 1.5 - 0.75);
	const crown = new THREE.IcosahedronGeometry(1, 34);
	const { position } = crown.attributes;
	const point = new THREE.Vector3();
	for (let i = 0; i < position.count; i++) {
		point.fromBufferAttribute(position, i);
		let out = 1.15;
		// Flat faces with sharp edges, and folds as valleys between them
		for (const { along, at } of faces) {
			const facing = point.dot(along);
			if (facing > 0.1) out = Math.min(out, at / facing);
		}
		for (const { along, at, deep } of folds) out -= deep * Math.max(0, 1 - Math.abs(point.dot(along) - at) / 0.17);
		// Open and flatter below
		point.multiplyScalar(radius * (0.25 + out * 0.8));
		point.y *= point.y < 0 ? 0.62 : 0.86;
		position.setXYZ(i, point.x, point.y + height - radius * 0.8, point.z);
	}
	crown.computeVertexNormals();
	const paper = new THREE.MeshStandardMaterial({ color: '#fbfaf6', roughness: 0.95, flatShading: true });
	return group([crown, paper], [new THREE.CylinderGeometry(3.6, 3.6, height - radius, 16).translate(0, (height - radius) / 2, 0), plain('#d6ab74', 0.8)]);
}

/** The vehicle and parts of the city model, in the order in which they leave the box. */
export async function peebeeItems(): Promise<Item[]> {
	const place = (object: THREE.Object3D, x: number, z: number, turn = 0) => {
		object.position.set(x, 0, z);
		object.rotation.y = turn;
		return object;
	};
	// Turns around its middle and shows the cabin from its corner when it faces the camera
	const car = await vehicle();
	car.scale.setScalar(SIZE);
	const middle = 278 * SIZE;
	car.position.y = -middle;
	const corner = -0.5;
	const pivot = new THREE.Group().add(car);
	pivot.rotation.y = corner;
	const big = new THREE.Group().add(pivot);
	big.position.set(112, middle, -14);
	big.rotation.y = 0.14 - corner;

	const order: [THREE.Object3D, number, number][] = [
		[place(await soon(() => tree(150, 48, 5)), -226, 4), -1, 0.2],
		[place(await soon(() => tree(128, 42, 23)), -132, -46), -0.5, -1],
		[place(await soon(smallVehicle), -120, 92, 0.5), -0.3, 1],
		[place(await soon(() => house(88, 206, 88, 3)), -226, -118, 0.06), -1, -0.6],
		[place(person(30), -178, 62, 2), -0.8, 0.7],
		[place(await soon(smallVehicle), -222, 118, -0.7), -1, 0.7],
		[place(person(28, true), -166, 70, 2.4), -0.2, 1],
		[place(await soon(() => house(84, 128, 84, 8)), -122, -132, -0.05), -0.2, -1],
		[place(person(29), -92, 138, -1), 0.3, 1],
		[place(person(30, true), -190, 84, 1.4), -0.9, 0.4]
	];
	const disc = new THREE.CylinderGeometry(8.5, 8.5, 4.6, 28).translate(0, 2.3, 0);
	const resin = new THREE.MeshStandardMaterial({ color: '#171072', roughness: 0.15 });
	// The way it drives through the city
	for (let i = 0; i < 9; i++) {
		const t = i / 8;
		order.push([place(group([disc, resin]), -62 + t * 300, 156 - Math.sin(t * Math.PI) * -8 - t * 4), lerp(-0.4, 1, t), 1]);
	}
	return [
		{ object: big, away: new THREE.Vector2(1, 0.3).normalize(), profile: true },
		...order.map(([object, x, z]) => ({ object, away: new THREE.Vector2(x, z).normalize() }))
	];
}
