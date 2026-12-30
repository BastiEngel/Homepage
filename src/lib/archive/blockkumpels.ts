import * as THREE from 'three';
import { group, marker, penCup, plain, split, type Item } from './contents';
import { ticky } from './ticky';

const RED = '#d2230f';
const BLUE = '#0b2fa0';
const PINK = '#f03c82';
const ORANGE = '#ff5a0a';
const NAVY = '#120a4a';
const PAPER = '#f6f4ee';

// ── Boulder block ─────────────────────────────────────────────────────────

const HIGH = 172;

// Each side of the block: where it points, how far it is from the middle and if it is painted white
const SIDES: [number, number, number, number, boolean][] = [
	[0.05, 0.3, 1, 84, true],
	[-0.07, -0.24, 1, 82, true],
	[0.85, -0.12, 0.75, 108, true],
	[0.75, 0.5, 0.6, 112, false],
	[1, 0.1, -0.25, 116, false],
	[-0.95, 0.35, 0.4, 110, false],
	[-0.9, -0.35, 0.45, 108, false],
	[-0.8, 0.1, -0.7, 108, false],
	[0.6, -0.1, -0.9, 98, false],
	[-0.1, 0.25, -1, 84, true],
	[0, 1, 0, HIGH / 2, false],
	[0, -1, 0, HIGH / 2, false]
];

/** The corners of every side, in order around it. */
function facets() {
	const planes = SIDES.map(([x, y, z, far]) => new THREE.Plane(new THREE.Vector3(x, y, z).normalize(), -far));
	const corners: THREE.Vector3[] = [];
	for (let a = 0; a < planes.length; a++) {
		for (let b = a + 1; b < planes.length; b++) {
			for (let c = b + 1; c < planes.length; c++) {
				const normals = [a, b, c].map((i) => planes[i].normal);
				const matrix = new THREE.Matrix3().set(
					...(normals.flatMap((normal) => normal.toArray()) as Parameters<THREE.Matrix3['set']>)
				);
				if (Math.abs(matrix.determinant()) < 1e-4) continue;
				const far = new THREE.Vector3(-planes[a].constant, -planes[b].constant, -planes[c].constant);
				const at = far.applyMatrix3(matrix.invert());
				if (planes.every((plane) => plane.distanceToPoint(at) < 1e-3)) corners.push(at);
			}
		}
	}
	return planes.map(({ normal, constant }) => {
		const ring = corners.filter((at) => Math.abs(normal.dot(at) + constant) < 1e-3);
		const middle = ring.reduce((sum, at) => sum.add(at), new THREE.Vector3()).divideScalar(ring.length);
		const right = new THREE.Vector3(0, 1, 0).cross(normal);
		if (right.lengthSq() < 0.01) right.set(1, 0, 0);
		right.normalize();
		const up = normal.clone().cross(right);
		const angle = (at: THREE.Vector3) => Math.atan2(at.clone().sub(middle).dot(up), at.clone().sub(middle).dot(right));
		return { ring: ring.sort((p, q) => angle(p) - angle(q)), frame: new THREE.Matrix4().makeBasis(right, up, normal).setPosition(middle) };
	});
}

// Plywood with a grain of sand in the paint
function paint(color: string) {
	const source = document.createElement('canvas');
	source.width = source.height = 256;
	const ctx = source.getContext('2d')!;
	const pixels = ctx.createImageData(256, 256);
	let seed = 11;
	for (let i = 0; i < pixels.data.length; i += 4) {
		seed = (seed * 16807) % 2147483647;
		const shade = 150 + (seed / 2147483647) * 105;
		pixels.data.set([shade, shade, shade, 255], i);
	}
	ctx.putImageData(pixels, 0, 0);
	const bumpMap = new THREE.CanvasTexture(source);
	bumpMap.wrapS = bumpMap.wrapT = THREE.RepeatWrapping;
	return new THREE.MeshStandardMaterial({ color, roughness: 0.9, bumpMap, bumpScale: 0.6 });
}

/** A hold like a kidney, bent around a point below it. */
function kidney(length: number, thick: number, bend = 0.9) {
	const radius = length / (Math.PI * bend);
	const from = Math.PI / 2 + (Math.PI * bend) / 2;
	const points = Array.from({ length: 12 }, (_, i) => {
		const angle = from - (i / 11) * Math.PI * bend;
		return new THREE.Vector3(Math.cos(angle) * radius, (Math.sin(angle) - 0.8) * radius, 0);
	});
	const arc = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points), 32, thick, 16);
	const ends = [points[0], points[11]].map(({ x, y }) => new THREE.SphereGeometry(thick, 16, 12).translate(x, y, 0));
	return [arc, ...ends].map((part) => part.scale(1, 1, 0.8));
}

const bump = (radius: number, wide = 1) => [new THREE.SphereGeometry(radius, 24, 16).scale(wide, 1, 0.62)];
const jug = (radius: number) => [new THREE.TorusGeometry(radius, radius * 0.5, 16, 32).scale(1, 1, 0.9)];
// A volume to stand on
const spike = (size: number) => [new THREE.ConeGeometry(size, size * 0.8, 3).toNonIndexed().rotateX(Math.PI / 2).translate(0, 0, size * 0.4)];

function block() {
	const [white, blue, red] = [paint('#f7f6f2'), paint(BLUE), plain(RED, 0.55)];
	const sides = facets();
	const result = new THREE.Group();
	const drawn = new Set<string>();
	sides.forEach(({ ring }, i) => {
		const points = ring.slice(2).flatMap((at, k) => [ring[0], ring[k + 1], at]);
		const geometry = new THREE.BufferGeometry().setFromPoints(points);
		geometry.setAttribute('uv', new THREE.Float32BufferAttribute(points.flatMap(({ x, y, z }) => [(x + z) / 70, (y + z * 0.3) / 70]), 2));
		geometry.computeVertexNormals();
		result.add(group([geometry, SIDES[i][4] ? white : blue]));
		// Every edge belongs to two sides
		ring.forEach((from, k) => {
			const to = ring[(k + 1) % ring.length];
			const name = [from, to].map((at) => at.toArray().map(Math.round).join()).sort().join('|');
			if (drawn.has(name) || from.distanceTo(to) < 0.5) return;
			drawn.add(name);
			const along = to.clone().sub(from);
			const edge = new THREE.CapsuleGeometry(1.7, along.length(), 6, 12);
			edge.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), along.normalize()));
			const middle = from.clone().add(to).divideScalar(2);
			result.add(group([edge.translate(middle.x, middle.y, middle.z), blue]));
		});
	});
	// Side of the block, position on it, turn and shape
	const holds: [number, number, number, number, THREE.BufferGeometry[]][] = [
		[0, 25, 13, 0.2, kidney(13, 2.2)],
		[0, 45, 15, -0.1, kidney(13, 2.2)],
		[0, 36, -5, Math.PI, kidney(32, 4, 0.7)],
		[0, -38, 6, 0.5, spike(16)],
		[0, -10, 15, 0.4, bump(6, 1.4)],
		[0, -4, -11, 0, jug(6)],
		[0, -54, -15, -0.6, bump(4, 1.4)],
		[0, -24, -18, 0.9, bump(3.6)],
		[0, 12, -20, -0.5, bump(4, 1.5)],
		[1, -14, 18, 0, jug(4.5)],
		[1, 8, 18, 0, jug(4.5)],
		[1, -3, -3, 0.1, kidney(34, 4, 0.6)],
		[1, -42, 14, 0.3, kidney(19, 3.8)],
		[1, 42, 8, 2.4, spike(16)],
		[1, -36, -14, 1.4, spike(12)],
		[1, 32, -22, -0.7, kidney(18, 3.8)],
		[1, -18, -26, 1, bump(4, 1.5)],
		[1, 10, -27, 0.4, bump(5, 1.4)],
		[2, 0, 12, 1.4, kidney(22, 4.5)],
		[2, 4, -24, 0.3, bump(6, 1.4)],
		[2, -8, 36, 0.3, bump(4.5, 1.3)],
		[4, 0, 6, 1.2, kidney(24, 5)],
		[5, 4, 2, 0.6, bump(7, 1.4)],
		[6, 0, 4, -0.8, kidney(22, 4.5)]
	];
	for (const [side, x, y, turn, parts] of holds) {
		const hold = group(...parts.map((part): [THREE.BufferGeometry, THREE.Material] => [part, red]));
		const place = new THREE.Matrix4().makeTranslation(x, y, 0).multiply(new THREE.Matrix4().makeRotationZ(turn));
		hold.applyMatrix4(sides[side].frame.clone().multiply(place));
		result.add(hold);
	}
	return result;
}

// ── Workshop material ─────────────────────────────────────────────────────

/** A thin sheet, printed on top. The drawing is in millimeters. */
function sheet(width: number, depth: number, draw: (ctx: CanvasRenderingContext2D) => void, thick = 1) {
	const source = document.createElement('canvas');
	source.width = width * 5;
	source.height = depth * 5;
	const ctx = source.getContext('2d')!;
	ctx.scale(5, 5);
	ctx.fillStyle = PAPER;
	ctx.fillRect(0, 0, width, depth);
	draw(ctx);
	const map = new THREE.CanvasTexture(source);
	map.colorSpace = THREE.SRGBColorSpace;
	map.anisotropy = 8;
	return group(
		[new THREE.BoxGeometry(width, thick, depth).translate(0, thick / 2, 0), plain(PAPER, 0.9)],
		[new THREE.PlaneGeometry(width, depth).rotateX(-Math.PI / 2).translate(0, thick + 0.15, 0), new THREE.MeshStandardMaterial({ map, roughness: 0.85 })]
	);
}

function dot(ctx: CanvasRenderingContext2D, x: number, y: number, radius: number, color: string) {
	ctx.fillStyle = color;
	ctx.beginPath();
	ctx.arc(x, y, radius, 0, Math.PI * 2);
	ctx.fill();
}

/** Adhesive dots, some of them are already used. */
const dots = (color: string, used: number[]) =>
	sheet(84, 118, (ctx) => {
		for (let i = 0; i < 24; i++) {
			const [x, y] = [12 + (i % 4) * 20, 14 + Math.floor(i / 4) * 18];
			ctx.strokeStyle = '#d8d4ca';
			ctx.lineWidth = 0.4;
			ctx.beginPath();
			ctx.arc(x, y, 7.6, 0, Math.PI * 2);
			ctx.stroke();
			if (!used.includes(i)) dot(ctx, x, y, 7.4, color);
		}
	});

/** The question from the workshop, answered with dots. */
const question = () =>
	sheet(210, 148, (ctx) => {
		ctx.font = '900 15px "Arial Black", Arial, sans-serif';
		ctx.lineJoin = 'round';
		['WIE HAST DU DICH', 'HEUTE GEFÜHLT?'].forEach((line, i) => {
			const width = 182 - i * 26;
			ctx.fillStyle = RED;
			ctx.fillRect(12, 11 + i * 19, width, 18);
			ctx.fillStyle = '#ffabd5';
			ctx.fillText(line, 16, 25.5 + i * 19, width - 8);
		});
		ctx.strokeStyle = BLUE;
		ctx.lineWidth = 1.2;
		ctx.beginPath();
		ctx.moveTo(18, 128);
		ctx.lineTo(192, 128);
		ctx.stroke();
		const colors = [PINK, ORANGE, BLUE, NAVY];
		for (let i = 0; i < 17; i++) {
			const x = 26 + ((i * 61) % 160);
			dot(ctx, x, 116 - ((i * 37) % 50) * (x / 190), 5.4, colors[(i * 7) % 4]);
		}
	});

const ream = (high: number, color: string) => group([new THREE.BoxGeometry(210, high, 148).translate(0, high / 2, 0), plain(color, 0.9)]);

/** What the workshop needs, and Ticky on top of the boulder. In the order in which it leaves the box. */
export function blockkumpelsItems(): Item[] {
	const place = (object: THREE.Object3D, at: [number, number, number], turn = 0) => {
		object.position.set(...at);
		object.rotation.y = turn;
		return object;
	};
	const [cup, ...cupPens] = split(place(penCup([PINK, BLUE, ORANGE, NAVY, RED]), [-206, 0, -118]));
	const pens = [PINK, BLUE, ORANGE].map((color, i) => place(marker(color), [-190 + i * 24, 40, 34 + i * 26], 0.3 - i * 0.22));
	const order: [THREE.Object3D, number, number][] = [
		[place(ticky(192), [106, HIGH + 1.7, -52], -0.1), 0.6, 1],
		[pens[2], 0.1, 1],
		[cupPens[1], -1, 0.2],
		[pens[0], -1, 0.6],
		[cupPens[3], -0.4, -1],
		[pens[1], -0.4, 1],
		[cupPens[0], -1, -0.4],
		[place(dots(PINK, [0, 1, 2, 5]), [214, 4.2, 112], 0.5), 1, 0.5],
		[place(question(), [-150, 30, 58], 0.1), -0.7, 1],
		[cupPens[4], -0.8, -0.8],
		[place(dots(BLUE, [0, 1]), [186, 2.8, 116], 0.1), 0.6, 1],
		[cupPens[2], -1, -0.1],
		[place(ream(10, '#ffabd5'), [-152, 19.5, 56], -0.04), -1, 0.5],
		[place(dots(ORANGE, [0, 1, 2, 3, 4, 7]), [158, 1.4, 112], -0.2), 0.3, 1],
		[cup, -1, -0.5],
		[place(dots(NAVY, [0]), [122, 0, 116], 0.12), 0, 1],
		[place(block(), [112, HIGH / 2 + 1.7, -56], -0.12), 1, -0.3],
		[place(ream(19, PAPER), [-150, 0, 58], 0.05), -1, 0.1]
	];
	return order.map(([object, x, z]) => ({ object, away: new THREE.Vector2(x, z).normalize() }));
}
