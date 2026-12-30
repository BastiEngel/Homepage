import * as THREE from 'three';
import { ConvexGeometry } from 'three/examples/jsm/geometries/ConvexGeometry.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { metal, plain, type Item } from './contents';

// Measured in the photo of all parts next to one another, everything has the same scale
const SIZE = 0.7;

// The node is a cube with cut corners
const NODE = 80;
const HALF = NODE / 2;
const CUT = 18;
// Where the clamping block starts and how far the rods pass beside the middle
const BLOCK = -2;
const BESIDE = 16;
const ROD = 13;
const HOLE = ROD + 0.5;
const PITCH = 5.6;
const LONG = 385;
const SHORT = 275;

const GREEN = '#35b455';

// Fine lines along the grain, the material adds the color
function maple() {
	const source = document.createElement('canvas');
	source.width = source.height = 512;
	const ctx = source.getContext('2d')!;
	ctx.fillStyle = '#f4f0ea';
	ctx.fillRect(0, 0, 512, 512);
	// The same wood on every visit
	let seed = 11;
	const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
	for (let i = 0; i < 90; i++) {
		const [x, wide, bend] = [random() * 512, 1 + random() * 9, (random() - 0.5) * 26];
		ctx.strokeStyle = i % 3 ? `rgb(150 96 52 / ${0.05 + random() * 0.12})` : 'rgb(255 255 255 / 0.25)';
		ctx.lineWidth = wide;
		ctx.beginPath();
		ctx.moveTo(x, 0);
		// Ends where it began, so that the texture can repeat
		ctx.bezierCurveTo(x + bend, 170, x - bend, 340, x, 512);
		ctx.stroke();
	}
	for (let i = 0; i < 1500; i++) {
		ctx.fillStyle = `rgb(120 74 40 / ${0.08 + random() * 0.14})`;
		ctx.fillRect(random() * 512, random() * 512, 1.2, 4 + random() * 9);
	}
	const map = new THREE.CanvasTexture(source);
	map.wrapS = map.wrapT = THREE.RepeatWrapping;
	map.colorSpace = THREE.SRGBColorSpace;
	map.anisotropy = 8;
	return map;
}

// The laser leaves the edges of the plywood dark, one can still count its layers
function layers() {
	const source = document.createElement('canvas');
	source.width = 4;
	source.height = 128;
	const ctx = source.getContext('2d')!;
	for (let i = 0; i < 7; i++) {
		ctx.fillStyle = i % 2 ? '#a87b52' : '#5f3b25';
		ctx.fillRect(0, (i / 7) * 128, 4, 128 / 7 + 1);
	}
	const map = new THREE.CanvasTexture(source);
	map.wrapS = map.wrapT = THREE.RepeatWrapping;
	map.colorSpace = THREE.SRGBColorSpace;
	return map;
}

// The ribs of the cotton straps
function ribs() {
	const source = document.createElement('canvas');
	source.width = source.height = 64;
	const ctx = source.getContext('2d')!;
	for (let y = 0; y < 64; y += 4) {
		for (let x = 0; x < 64; x += 4) {
			const light = 200 + ((x * 7 + y * 13) % 5) * 9 + (x % 8 ? 0 : -46);
			ctx.fillStyle = `rgb(${light} ${light} ${light})`;
			ctx.fillRect(x, y, 4, 4);
		}
	}
	const map = new THREE.CanvasTexture(source);
	map.wrapS = map.wrapT = THREE.RepeatWrapping;
	map.colorSpace = THREE.SRGBColorSpace;
	map.anisotropy = 8;
	return map;
}

function materials() {
	const map = maple();
	const wood = (color: string) => new THREE.MeshStandardMaterial({ color, map, roughness: 0.6 });
	const cotton = ribs();
	return {
		node: wood('#dcb58c'),
		dark: wood('#a96f49'),
		rod: wood('#e0aa66'),
		// One looks into the holes from outside
		hole: new THREE.MeshStandardMaterial({ color: '#8a5c3a', roughness: 0.8, side: THREE.BackSide }),
		ply: wood('#ecd2a6'),
		edge: new THREE.MeshStandardMaterial({ map: layers(), roughness: 0.8 }),
		strap: new THREE.MeshStandardMaterial({ color: '#137058', map: cotton, bumpMap: cotton, bumpScale: 0.6, roughness: 0.95, side: THREE.DoubleSide }),
		metal,
		socket: plain('#26272a', 0.6),
		green: plain(GREEN, 0.5),
		red: plain('#d3202f', 0.5),
		violet: plain('#7655c4', 0.5),
		yellow: plain('#f2b41f', 0.5)
	};
}

type Materials = ReturnType<typeof materials>;
type Name = keyof Materials;
type Parts = [Name, THREE.BufferGeometry][];

/** Draws all parts with the same material at once. */
function assemble(all: Materials, parts: Parts) {
	const result = new THREE.Group();
	for (const name of new Set(parts.map(([name]) => name))) {
		const geometries = parts.filter((part) => part[0] === name).map(([, geometry]) => (geometry.index ? geometry.toNonIndexed() : geometry));
		if (!all[name].map) for (const geometry of geometries) geometry.deleteAttribute('uv');
		const mesh = new THREE.Mesh(mergeGeometries(geometries), all[name]);
		mesh.castShadow = mesh.receiveShadow = true;
		result.add(mesh);
	}
	return result;
}

const move = (parts: Parts, matrix: THREE.Matrix4): Parts => parts.map(([name, geometry]) => [name, geometry.clone().applyMatrix4(matrix)]);

// ── Node ──────────────────────────────────────────────────────────────────

// Lets the grain run along y on all sides
function grained(geometry: THREE.BufferGeometry, shift = 0) {
	const solid = geometry.index ? geometry.toNonIndexed() : geometry;
	const { position, normal } = solid.attributes;
	const uv = new Float32Array(position.count * 2);
	for (let i = 0; i < position.count; i++) {
		const end = Math.abs(normal.getY(i)) > 0.9;
		uv[i * 2] = (position.getX(i) + position.getZ(i) * (end ? 0.15 : 1)) / 150 + shift;
		uv[i * 2 + 1] = (end ? position.getZ(i) : position.getY(i)) / 150 + shift * 0.37;
	}
	solid.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
	return solid;
}

// Turns the three axes into one another, the node looks the same afterwards
const CYCLE = new THREE.Matrix4().makeBasis(new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, 0, 1), new THREE.Vector3(1, 0, 0));

/** Its block sits in the corner where x, y and z are positive, the rods pass each other around it. */
function node(wood: Name, color: Name, shift = 0): Parts {
	const s = HALF - CUT;
	const outline = (points: number[][]) => {
		const shape = new THREE.Shape(points.map(([x, y]) => new THREE.Vector2(x, y)));
		shape.holes.push(new THREE.Path().absarc(-BESIDE, BESIDE, HOLE, 0, Math.PI * 2, true));
		return new THREE.ShapeGeometry(shape, 20);
	};
	const front = outline([[-s, -HALF], [s, -HALF], [HALF, -s], [HALF, BLOCK], [BLOCK, BLOCK], [BLOCK, HALF], [-s, HALF], [-HALF, s], [-HALF, -s]]).translate(0, 0, HALF);
	// Turned around the diagonal of its hole
	const back = outline([[-s, -HALF], [s, -HALF], [HALF, -s], [HALF, s], [s, HALF], [-s, HALF], [-HALF, s], [-HALF, -s]])
		.applyMatrix4(new THREE.Matrix4().makeBasis(new THREE.Vector3(0, -1, 0), new THREE.Vector3(-1, 0, 0), new THREE.Vector3(0, 0, -1)))
		.translate(0, 0, -HALF);
	const tube = new THREE.CylinderGeometry(HOLE, HOLE, NODE, 28, 1, true).rotateX(Math.PI / 2).translate(-BESIDE, BESIDE, 0);
	const parts: Parts = [];
	const turn = new THREE.Matrix4();
	for (let i = 0; i < 3; i++) {
		for (const side of [front, back]) parts.push([wood, grained(side.clone().applyMatrix4(turn), shift)]);
		parts.push(['hole', tube.clone().applyMatrix4(turn)]);
		turn.premultiply(CYCLE);
	}
	for (let i = 1; i < 8; i++) {
		const [x, y, z] = [1, 2, 4].map((bit) => (i & bit ? -1 : 1));
		const corner = [[s * x, HALF * y, HALF * z], [HALF * x, s * y, HALF * z], [HALF * x, HALF * y, s * z]];
		// Always seen from outside
		if (x * y * z < 0) corner.reverse();
		const triangle = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(corner.flat(), 3));
		triangle.computeVertexNormals();
		parts.push([wood, grained(triangle, shift)]);
	}

	// The clamping block stands out a bit
	const [low, high] = [BLOCK + 0.5, HALF + 0.6];
	const corners: THREE.Vector3[] = [];
	for (const x of [low, high]) {
		for (const y of [low, high]) {
			for (const z of [low, high]) if (x + y + z < high * 3) corners.push(new THREE.Vector3(x, y, z));
		}
	}
	const cut = high - CUT;
	corners.push(new THREE.Vector3(cut, high, high), new THREE.Vector3(high, cut, high), new THREE.Vector3(high, high, cut));
	parts.push([color, new ConvexGeometry(corners)]);

	// The screw that pulls it to the middle sits in the opposite corner
	const inwards = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(-1, -1, -1).normalize());
	const depth = (HALF * 3 - CUT) / Math.sqrt(3);
	for (const [name, radius, height, sides] of [['metal', 6, 1.2, 28], ['socket', 3.2, 1.5, 6]] as const) {
		parts.push([name, new THREE.CylinderGeometry(radius, radius, height, sides).translate(0, depth + height / 2 - 0.3, 0).applyQuaternion(inwards)]);
	}
	return parts;
}

/** Turns the block of a node to another corner, without mirroring it. */
function towards(x: number, y: number, z: number) {
	const matrix = new THREE.Matrix4().makeScale(x, y, z);
	if (x * y * z > 0) return matrix;
	const swap = new THREE.Matrix4().makeBasis(new THREE.Vector3(0, 1, 0), new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 0, 1));
	return matrix.multiply(swap);
}

// ── Rods ──────────────────────────────────────────────────────────────────

/** Upright, with grooves from one end to the other. */
function rod(length: number, shift = 0) {
	const inner = ROD - 1.5;
	const half = length / 2;
	const profile = [[inner - 1, -half], [inner, -half + 1]];
	const count = Math.floor((length - 4) / PITCH);
	const start = (-count * PITCH) / 2;
	for (let i = 0; i < count; i++) {
		const y = start + i * PITCH;
		profile.push([inner, y + 0.5], [ROD, y + PITCH * 0.38], [ROD, y + PITCH * 0.68]);
	}
	profile.push([inner, half - 1], [inner - 1, half]);
	const geometry = new THREE.LatheGeometry(profile.map(([r, y]) => new THREE.Vector2(r, y)), 20);
	const { position, uv } = geometry.attributes;
	for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 0.5 + shift, position.getY(i) / 150 + shift * 3);
	const ends = [1, -1].map((side) => {
		const end = new THREE.CircleGeometry(inner - 1, 20).rotateX((-side * Math.PI) / 2).translate(0, side * half, 0);
		// Only a small part of the grain, the cut ends are plain
		for (let i = 0; i < end.attributes.uv.count; i++) end.attributes.uv.setXY(i, end.attributes.uv.getX(i) * 0.12 + shift, end.attributes.uv.getY(i) * 0.12);
		return end;
	});
	return mergeGeometries([geometry, ...ends]);
}

// ── Straps ────────────────────────────────────────────────────────────────

/** A closed loop with rounded edges, the points are its way in x and y and its width runs along z. */
function loop(points: THREE.Vector2[], wide: number, thick = 1.7) {
	const positions: number[] = [];
	const uv: number[] = [];
	const index: number[] = [];
	const section = [[-0.5, 0], [-0.485, 0.7], [-0.45, 1], [0.45, 1], [0.485, 0.7], [0.5, 0], [-0.5, 0]];
	let way = 0;
	for (let i = 0; i <= points.length; i++) {
		const [before, point, after] = [-1, 0, 1].map((k) => points[(i + k + points.length) % points.length]);
		const along = after.clone().sub(before).normalize();
		if (i) way += point.distanceTo(before);
		for (const [w, h] of section) {
			positions.push(point.x - along.y * h * thick, point.y + along.x * h * thick, w * wide);
			uv.push((w * wide) / 16, way / 16);
		}
		if (i === points.length) break;
		for (let k = 0; k < section.length - 1; k++) {
			const a = i * section.length + k;
			index.push(a, a + 1, a + section.length, a + 1, a + section.length + 1, a + section.length);
		}
	}
	const geometry = new THREE.BufferGeometry();
	geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
	geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
	geometry.setIndex(index);
	geometry.computeVertexNormals();
	return geometry;
}

/** The way around two rods at the same height, top tells how high it is between them. */
function around(reach: number, height: number, top: (at: number) => number) {
	const radius = ROD + 0.4;
	const points: THREE.Vector2[] = [];
	// Counterclockwise, so that the outside is on the left
	for (let i = 0; i <= 60; i++) points.push(new THREE.Vector2(THREE.MathUtils.lerp(reach, -reach, i / 60), top(THREE.MathUtils.lerp(reach, -reach, i / 60))));
	for (let i = 1; i < 14; i++) {
		const a = Math.PI / 2 + (i / 14) * Math.PI;
		points.push(new THREE.Vector2(-reach + Math.cos(a) * radius, height + Math.sin(a) * radius));
	}
	for (let i = 0; i <= 6; i++) points.push(new THREE.Vector2(THREE.MathUtils.lerp(-reach, reach, i / 6), height - radius));
	for (let i = 1; i < 14; i++) {
		const a = -Math.PI / 2 + (i / 14) * Math.PI;
		points.push(new THREE.Vector2(reach + Math.cos(a) * radius, height + Math.sin(a) * radius));
	}
	// The outside has to be on the right of the way for the section above
	return points.reverse();
}

// ── Stool ─────────────────────────────────────────────────────────────────

/** Stands on the ground, its seat is woven from six straps. */
function stool(all: Materials) {
	const [wide, deep] = [LONG / 2 - 5 - HALF, SHORT / 2 - 5 - HALF];
	const [seat, lower] = [LONG - 5 - HALF, 112];
	const parts: Parts = [];
	let count = 0;
	for (const x of [-wide, wide]) {
		for (const z of [-deep, deep]) {
			for (const y of [lower, seat]) {
				// The rods only fit if all blocks lie on the same diagonal
				const side = y === lower && z < 0 ? -1 : 1;
				const matrix = towards(-side, side, side).premultiply(new THREE.Matrix4().makeTranslation(x, y, z));
				parts.push(...move(node('node', 'green', count++ * 0.31), matrix));
			}
			parts.push(['rod', rod(LONG, count * 0.23).translate(x + BESIDE, LONG / 2, z + BESIDE)]);
		}
	}
	for (const y of [lower, seat]) {
		for (const z of [-deep, deep]) parts.push(['rod', rod(LONG, count++ * 0.23).rotateZ(Math.PI / 2).translate(0, y + BESIDE, z - BESIDE)]);
		for (const x of [-wide, wide]) parts.push(['rod', rod(SHORT, count++ * 0.23).rotateX(Math.PI / 2).translate(x - BESIDE, y - BESIDE, 0)]);
	}

	// The rods lie at two heights, the straps meet between them
	const middle = 8;
	const weave = 2.6;
	const across = [-79.5, -26.5, 26.5, 79.5];
	const along = [-26, 26];
	const radius = ROD + 0.4;
	const wave = (at: number, crossings: number[], sign: number) =>
		crossings.reduce((sum, crossing, i) => {
			const near = Math.max(0, 1 - Math.abs(at - crossing) / 27);
			return sum + (i % 2 ? -1 : 1) * sign * weave * THREE.MathUtils.smoothstep(near, 0, 0.6);
		}, 0);
	across.forEach((x, i) => {
		const path = around(deep, BESIDE, (at) => {
			const t = THREE.MathUtils.smoothstep(Math.abs(at), 38, deep);
			return THREE.MathUtils.lerp(middle, BESIDE + radius, t) + wave(at, along, i % 2 ? -1 : 1);
		});
		parts.push(['strap', loop(path, 51).rotateY(-Math.PI / 2).translate(x, seat, -BESIDE)]);
	});
	along.forEach((z, i) => {
		const path = around(wide, -BESIDE, (at) => {
			const t = THREE.MathUtils.smoothstep(Math.abs(at), 102, wide);
			return THREE.MathUtils.lerp(middle, -BESIDE + radius, t) + wave(at, across, i % 2 ? 1 : -1);
		});
		parts.push(['strap', loop(path, 50).translate(-BESIDE, seat, z - BESIDE)]);
	});
	return assemble(all, parts);
}

// ── Other parts of the kit ────────────────────────────────────────────────

/** A plywood board with holes for the rods, it lies on the ground. */
function board(all: Materials, shape: THREE.Shape, holes: [number, number][]) {
	const thick = 15;
	for (const [x, y] of holes) shape.holes.push(new THREE.Path().absarc(x, y, HOLE + 0.5, 0, Math.PI * 2, true));
	const geometry = new THREE.ExtrudeGeometry(shape, { depth: thick - 1.6, bevelSize: 0.8, bevelThickness: 0.8, bevelSegments: 2, curveSegments: 36 });
	const { uv } = geometry.attributes;
	const [caps] = geometry.groups;
	for (let i = 0; i < uv.count; i++) {
		if (i < caps.count) uv.setXY(i, uv.getX(i) / 150, uv.getY(i) / 150);
		else uv.setXY(i, 0, (uv.getY(i) - 0.2) / thick);
	}
	const mesh = new THREE.Mesh(geometry.translate(0, 0, 0.8).rotateX(-Math.PI / 2), [all.ply, all.edge]);
	mesh.castShadow = mesh.receiveShadow = true;
	return new THREE.Group().add(mesh);
}

function disc(all: Materials) {
	const holes: [number, number][] = [[0, 0]];
	for (let i = 0; i < 7; i++) holes.push([Math.cos((i / 7) * Math.PI * 2) * 46, Math.sin((i / 7) * Math.PI * 2) * 46]);
	return board(all, new THREE.Shape().absarc(0, 0, 70, 0, Math.PI * 2, false), holes);
}

function strut(all: Materials) {
	const reach = 34 * 4;
	const shape = new THREE.Shape().absarc(reach, 0, 22, -Math.PI / 2, Math.PI / 2, false).absarc(-reach, 0, 22, Math.PI / 2, Math.PI * 1.5, false);
	return board(all, shape, Array.from({ length: 9 }, (_, i): [number, number] => [(i - 4) * 34, 0]));
}

/** The hex key in its thick plastic handle, it lies on the ground. */
function key(all: Materials) {
	const radius = 9;
	const way = [[-46, 0], [18, 0]].map(([x, z]) => new THREE.Vector3(x, 0, z));
	const turn = 1.15;
	for (let i = 1; i <= 8; i++) {
		const a = (i / 8) * turn;
		way.push(new THREE.Vector3(18 + Math.sin(a) * 13, 0, 13 - Math.cos(a) * 13));
	}
	const out = new THREE.Vector3(Math.cos(turn), 0, Math.sin(turn));
	way.push(way[way.length - 1].clone().addScaledVector(out, 32));
	const rings = way.map((point, i) => {
		const ahead = (way[i + 1] ?? point).clone().sub(way[i - 1] ?? point).normalize();
		const side = new THREE.Vector3(-ahead.z, 0, ahead.x);
		return Array.from({ length: 6 }, (_, k) => {
			const a = ((k + 0.5) / 6) * Math.PI * 2;
			return point.clone().addScaledVector(side, Math.sin(a) * radius).add(new THREE.Vector3(0, Math.cos(a) * radius, 0));
		});
	});
	const corners: THREE.Vector3[] = [];
	for (let i = 0; i < rings.length - 1; i++) {
		for (let k = 0; k < 6; k++) {
			const [a, b, c, d] = [rings[i][k], rings[i][(k + 1) % 6], rings[i + 1][k], rings[i + 1][(k + 1) % 6]];
			corners.push(a, b, c, b, d, c);
		}
	}
	for (let k = 1; k < 5; k++) {
		corners.push(rings[0][0], rings[0][k + 1], rings[0][k]);
		const last = rings[rings.length - 1];
		corners.push(last[0], last[k], last[k + 1]);
	}
	const handle = new THREE.BufferGeometry().setFromPoints(corners);
	handle.computeVertexNormals();
	const tip = new THREE.CylinderGeometry(3, 3, 8, 6)
		.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), out))
		.translate(...way[way.length - 1].clone().addScaledVector(out, 4).toArray());
	const result = assemble(all, [['green', handle], ['metal', tip]]);
	for (const child of result.children) child.position.y = radius * Math.cos(Math.PI / 6);
	return result;
}

// ── Box ───────────────────────────────────────────────────────────────────

/** The box of SōZō: a stool and more parts of the kit, in the order in which they leave the box. */
export function sozoItems(): Item[] {
	const all = materials();
	const lay = (object: THREE.Object3D, x: number, z: number, turn = 0, y = 0) => {
		object.scale.setScalar(SIZE);
		object.position.set(x, y, z);
		object.rotation.y = turn;
		return object;
	};
	const loose = (color: Name, corner: [number, number, number], shift: number) => {
		const parts = move(node('dark', color, shift), towards(...corner));
		return assemble(all, parts).translateY(HALF);
	};
	// The origin of the nodes is in their middle
	const cube = (color: Name, corner: [number, number, number], x: number, z: number, turn: number, shift: number) =>
		lay(loose(color, corner, shift), x, z, turn, (HALF + 0.6) * SIZE);
	const stick = (length: number, x: number, z: number, turn: number, shift: number) => {
		const object = assemble(all, [['rod', rod(length, shift).rotateZ(Math.PI / 2)]]);
		return lay(object, x, z, turn, ROD * SIZE);
	};
	const away = (x: number, z: number) => new THREE.Vector2(x, z).normalize();

	const seat = lay(stool(all), 136, -68);
	// It turns around its own middle on the way out
	const chair = new THREE.Group().add(seat);
	const middle = new THREE.Box3().setFromObject(chair).getCenter(new THREE.Vector3());
	seat.position.sub(middle);
	chair.position.copy(middle);

	return [
		{ object: chair, away: away(0.8, -0.6), profile: true },
		{ object: cube('violet', [1, 1, 1], -225, -20, 0.3, 0.2), away: away(-1, 0) },
		{ object: cube('red', [1, 1, 1], -235, 60, -0.25, 0.5), away: away(-1, 0.5) },
		{ object: cube('yellow', [-1, 1, 1], -165, 25, 0.5, 0.8), away: away(-0.6, 0.7) },
		{ object: lay(disc(all), -210, -115, 0.4), away: away(-1, -0.7) },
		{ object: stick(LONG, -100, -30, 1.5, 0.1), away: away(-0.4, -1) },
		{ object: stick(SHORT, -65, -30, 1.62, 0.6), away: away(0.1, -1) },
		{ object: lay(strut(all), 110, 90, 0.06), away: away(0.5, 1) },
		{ object: lay(strut(all), 140, 140, -0.05), away: away(0.8, 1) },
		{ object: lay(key(all), -120, 140, 0.5), away: away(-0.2, 1) }
	];
}
