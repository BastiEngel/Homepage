import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { group, plain, type Item } from './contents';

// Modeled after photos, its real size is estimated. The front aims along -x.
const LENGTH = 292;
const HEIGHT = 122;
const WIDTH = 103;
// All ribs run from one point at the forehead to one at the back of the head, which lies higher
const TILT = 0.24;
const SIZE = 1.15;

const RIBS = 8;
const LOWEST = -0.25;
const SPACING = (Math.PI - LOWEST * 2) / (RIBS - 1);
const STRIP = 34;

// Where the ribs bend: how far to the back, how far away from the line between both points,
// and how much further down the foam of the outer ribs reaches than their strip
const BENDS = [
	[0, 0.045, 0.1], [0.02, 0.36, 0.2], [0.1, 0.66, 0.2], [0.24, 0.89, 0.16], [0.4, 0.985, 0.15], [0.555, 1, 0.14],
	[0.64, 0.97, 0.18], [0.78, 0.83, 0.28], [0.885, 0.62, 0.42], [0.955, 0.37, 0.5], [1, 0.07, 0.5]
];
// The strip across lies between these two bends
const CROSS = 5;

/** A point on the helmet, the angle starts at the side that is seen first and leads over the top. */
function at(along: number, away: number, angle: number, depth = 0) {
	// The inside is a smaller helmet
	const x = (along - 0.5) * (LENGTH - depth * 1.7);
	// The edge is almost level above the eyes
	const level = angle < 0 || angle > Math.PI ? 0.25 + 0.75 * THREE.MathUtils.smoothstep(along, 0, 0.3) : 1;
	const y = away * (HEIGHT - depth) * Math.sin(angle) * level;
	const z = away * (WIDTH - depth) * Math.cos(angle);
	return new THREE.Vector3(x, y, z).applyAxisAngle(new THREE.Vector3(0, 0, 1), TILT);
}

// Half the angle that a rib covers, they touch each other where there is no space for the whole strip
function half(away: number, angle: number) {
	const around = away * Math.hypot(HEIGHT * Math.cos(angle), WIDTH * Math.sin(angle));
	return Math.min(SPACING / 2 - 0.012, STRIP / 2 / around);
}

const angleOf = (rib: number) => LOWEST + rib * SPACING;

/** A solid through several outlines with the same number of corners, all of its faces are flat. */
function loft(outlines: THREE.Vector3[][]) {
	const points: THREE.Vector3[] = [];
	const uvs: number[] = [];
	const corners = outlines[0].length;
	const face = (list: THREE.Vector3[], u: number[]) => {
		points.push(...list);
		for (const value of u) uvs.push(value, 0.5);
	};
	let length = 0;
	for (let i = 0; i < outlines.length - 1; i++) {
		const [from, to] = [outlines[i], outlines[i + 1]];
		const next = length + from[0].distanceTo(to[0]);
		for (let j = 0; j < corners; j++) {
			const k = (j + 1) % corners;
			face([from[j], from[k], to[k], from[j], to[k], to[j]], [length, length, next, length, next, next]);
		}
		length = next;
	}
	const last = outlines[outlines.length - 1];
	for (let j = 1; j < corners - 1; j++) {
		face([outlines[0][0], outlines[0][j + 1], outlines[0][j]], [0, 0, 0]);
		face([last[0], last[j], last[j + 1]], [length, length, length]);
	}
	// The faces have to look outwards, no matter in which direction the outlines were drawn
	let volume = 0;
	for (let i = 0; i < points.length; i += 3) volume += points[i].dot(points[i + 1].clone().cross(points[i + 2]));
	if (volume < 0) {
		for (let i = 0; i < points.length; i += 3) {
			[points[i], points[i + 1]] = [points[i + 1], points[i]];
			[uvs[i * 2], uvs[i * 2 + 2]] = [uvs[i * 2 + 2], uvs[i * 2]];
		}
	}
	const geometry = new THREE.BufferGeometry().setFromPoints(points);
	geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
	geometry.computeVertexNormals();
	return geometry;
}

/** A flat band along a line, its width can change. */
function band(line: THREE.Vector3[], across: (i: number) => THREE.Vector3, width: (t: number) => number, thick: number) {
	return loft(
		line.map((point, i) => {
			const forward = line[Math.min(line.length - 1, i + 1)].clone().sub(line[Math.max(0, i - 1)]).normalize();
			const side = across(i).clone().addScaledVector(forward, -across(i).dot(forward)).normalize();
			const up = forward.cross(side).normalize().multiplyScalar(thick / 2);
			side.multiplyScalar(width(i / (line.length - 1)) / 2);
			return [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => point.clone().addScaledVector(side, a).addScaledVector(up, b));
		})
	);
}

const curve = (points: THREE.Vector3[], count: number, closed = false) => new THREE.CatmullRomCurve3(points, closed, 'centripetal').getSpacedPoints(count);

// Woven straps have a rib across every few millimeters
function woven(color: string, glow = 0) {
	const source = document.createElement('canvas');
	source.width = 512;
	source.height = 4;
	const ctx = source.getContext('2d')!;
	for (let x = 0; x < 512; x++) {
		const wave = Math.abs(Math.sin((x / 512) * Math.PI * 12));
		const shade = 205 + 50 * Math.sqrt(wave);
		ctx.fillStyle = `rgb(${shade} ${shade} ${shade})`;
		ctx.fillRect(x, 0, 1, 4);
	}
	const map = new THREE.CanvasTexture(source);
	map.wrapS = map.wrapT = THREE.RepeatWrapping;
	map.repeat.x = 1 / 34;
	map.anisotropy = 8;
	return new THREE.MeshStandardMaterial({ color, map, bumpMap: map, bumpScale: 1.5, roughness: 0.62, emissive: color, emissiveMap: map, emissiveIntensity: glow });
}

function helmet() {
	const foam: THREE.BufferGeometry[] = [];
	const strips: THREE.BufferGeometry[] = [];
	const shells: THREE.BufferGeometry[] = [];
	const pads: THREE.BufferGeometry[] = [];
	const DEPTH = 24;

	for (let rib = 0; rib < RIBS; rib++) {
		const angle = angleOf(rib);
		const outlines = BENDS.map(([along, away, down]) => {
			const wide = half(away, angle);
			// Only the outer ribs, they form the edge
			const start = angle - wide - (rib === 0 ? down : 0);
			const end = angle + wide + (rib === RIBS - 1 ? down : 0);
			return [at(along, away, start), at(along, away, angle - wide), at(along, away, angle + wide), at(along, away, end), at(along, away, end, DEPTH), at(along, away, start, DEPTH)];
		});
		// Cut into segments, so that the rib can bend outwards
		for (let i = 0; i < outlines.length - 1; i++) {
			const [from, to] = [outlines[i], outlines[i + 1]];
			const cut = 0.45 / from[1].distanceTo(to[1]);
			foam.push(loft([from.map((point, j) => point.clone().lerp(to[j], cut)), to.map((point, j) => point.clone().lerp(from[j], cut))]));
		}
		strips.push(
			loft(
				BENDS.map(([along, away]) => {
					const wide = half(away, angle) - 0.004;
					return [at(along, away, angle - wide, -0.1), at(along, away, angle + wide, -0.1), at(along, away, angle + wide, -2.6), at(along, away, angle - wide, -2.6)];
				})
			)
		);
		// Only the ribs that lie on the head are padded
		if (rib < 2 || rib > RIBS - 3) continue;
		const inside = curve(BENDS.map(([along, away]) => at(along, away, angle, DEPTH + 2.5)), 100);
		const over = curve(BENDS.map(([along, away]) => at(along, away, angle, DEPTH + 5)), 100);
		const side = at(0.5, 1, angle + 0.1).sub(at(0.5, 1, angle - 0.1));
		const spindle = (width: number) => (t: number) => width * Math.max(0.12, Math.sin(Math.PI * t)) ** 0.7;
		shells.push(band(inside.slice(20, 84), () => side, spindle(19), 2.4));
		pads.push(band(over.slice(36, 70), () => side, spindle(12), 3.6));
	}

	// The strip across, on small blocks between the ribs
	const [front, back] = [BENDS[CROSS], BENDS[CROSS + 1]];
	const edges: number[] = [];
	for (let rib = 0; rib < RIBS; rib++) {
		const wide = half(1, angleOf(rib));
		edges.push(angleOf(rib) - wide, angleOf(rib) + wide);
		if (rib === RIBS - 1) continue;
		const next = angleOf(rib + 1) - half(1, angleOf(rib + 1));
		const block = (angle: number) => [front, back].flatMap(([along, away], i) => (i ? [DEPTH - 4, 0.2] : [0.2, DEPTH - 4]).map((depth) => at(along, away, angle, depth)));
		foam.push(loft([block(edges[edges.length - 1] + 0.003), block(next - 0.003)]));
	}
	strips.push(
		loft(
			edges.map((angle) => {
				const point = (row: number[], other: number[], depth: number) => at(row[0], row[1], angle, depth).lerp(at(other[0], other[1], angle, depth), 0.04);
				return [point(front, back, -2.2), point(back, front, -2.2), point(back, front, -4), point(front, back, -4)];
			})
		)
	);

	// The ring around the head and its lock at the back
	const ring = (angle: number) => BENDS.slice(1, -1).map(([along, away]) => at(along, away, angle, DEPTH + 4));
	const around = curve([...ring(-0.12), ...ring(Math.PI + 0.12).reverse()], 90, true);
	const up = new THREE.Vector3(-Math.sin(TILT), Math.cos(TILT), 0);
	shells.push(band(around, () => up, () => 15, 1.6));
	const lock = at(0.955, 0, 0, DEPTH + 4);
	shells.push(new THREE.BoxGeometry(7, 26, 52).toNonIndexed().rotateZ(TILT).translate(lock.x - 2, lock.y - 6, lock.z));

	// The edge stands on the straps that come out below it
	const low = -4 + Math.min(...foam.map((geometry) => (geometry.computeBoundingBox(), geometry.boundingBox!.min.y)));

	// The straps lie on the ground beside it, a fork with one end of the buckle on each side
	const straps: THREE.BufferGeometry[] = [];
	const buckles: THREE.BufferGeometry[] = [];
	for (const side of [1, -1]) {
		const angle = (value: number) => (side > 0 ? value : Math.PI - value);
		const flat = (x: number, z: number, y = 1.2) => new THREE.Vector3(x, low + y, z * side);
		const joint = flat(18, 126);
		const lying = (line: THREE.Vector3[]) => (i: number) => {
			const forward = line[Math.min(line.length - 1, i + 1)].clone().sub(line[Math.max(0, i - 1)]);
			// Where it hangs down its flat side faces outwards
			return new THREE.Vector3(-forward.z - Math.abs(forward.y) * side, 0, forward.x);
		};
		for (const [bend, x] of [[3, -62], [7, 74]]) {
			const [along, away, down] = BENDS[bend];
			const edge = LOWEST - half(away, LOWEST) - down;
			// Out of the helmet below its edge
			const below = [DEPTH + 9, DEPTH / 2, -3].map((depth) => at(along, away, angle(edge), depth).add(new THREE.Vector3(0, -2.5, 0)));
			const line = curve([at(along, away, angle(0.1), DEPTH + 10), at(along, away, angle(-0.2), DEPTH + 10), ...below, flat(x * 0.9, 106), joint], 60);
			straps.push(band(line, lying(line), () => 15, 1.5));
		}
		const end = curve([joint.clone().setY(low + 2.6), flat(2, 137, 2.6), flat(-26, 143, 3.4), flat(-58, 140, 2.6), flat(-84, 132, 3)], 40);
		straps.push(band(end, lying(end), () => 15, 1.5));
		const turn = -Math.atan2(8, 26) * side;
		const box = (width: number, height: number, depth: number, x: number, z = 0) =>
			new THREE.BoxGeometry(width, height, depth).toNonIndexed().translate(x, 0, z).rotateY(turn).translate(end[40].x, low + 5, end[40].z);
		buckles.push(box(14, 7, 22, 18), box(24, 8, 21, -8));
		// One side has the tongue with its two hooks
		if (side > 0) buckles.push(box(18, 4, 5, -26), box(16, 5, 4, -26, 8), box(16, 5, 4, -26, -8));
		else buckles.push(box(10, 9, 23, -22));
	}

	const result = group(
		[mergeGeometries(foam), plain('#3d3b30', 0.55)],
		[mergeGeometries(strips), woven('#d2f500', 0.22)],
		[mergeGeometries(shells), plain('#f3f3f1', 0.45)],
		[mergeGeometries(pads), plain('#1d1d20', 0.95)],
		[mergeGeometries(straps), woven('#1b1b1e')],
		[mergeGeometries(buckles), plain('#141416', 0.4)]
	);
	result.position.y = -low;
	return new THREE.Group().add(result);
}

/** The helmet with its ribs pulled together. */
export function armadilloItems(): Item[] {
	const model = helmet();
	model.scale.setScalar(SIZE);
	// Turns around its middle
	const middle = 80 * SIZE;
	model.position.y = -middle;
	const object = new THREE.Group().add(model);
	object.position.y = middle;
	return [{ object, away: new THREE.Vector2(-1, 0.2).normalize(), profile: true }];
}
