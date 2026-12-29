import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

// All sizes of the container are in millimeters, one unit is 25 cm
const SCALE = 1 / 250;
const HALF = { x: 299, z: 199 };
const HEIGHT = 420;
const FOOT = 12;
const RADIUS = 21;
// The ribs stand out this far from the wall
const DEEP = 13;
const RIB = 3;
// Lower edge of the collar, it dips in the middle for the handle
const COLLAR = 394;
const HANDLE = { half: 74, height: 33 };

export const BOX = {
	width: 2 * HALF.x * SCALE,
	depth: 2 * HALF.z * SCALE,
	height: HEIGHT * SCALE,
	// Front of the smooth wall between the ribs
	wall: (HALF.z - DEEP) * SCALE
};

const collar = (x: number) => COLLAR - (Math.abs(x) < 125 ? 3 * (1 + Math.cos((Math.PI * x) / 125)) : 0);

function outline(x: number, z: number, radius: number) {
	const shape = new THREE.Shape();
	shape.absarc(x - radius, z - radius, radius, 0, Math.PI / 2, false);
	shape.absarc(-x + radius, z - radius, radius, Math.PI / 2, Math.PI, false);
	shape.absarc(-x + radius, -z + radius, radius, Math.PI, Math.PI * 1.5, false);
	shape.absarc(x - radius, -z + radius, radius, Math.PI * 1.5, Math.PI * 2, false);
	return shape;
}

function extrude(shape: THREE.Shape, depth: number) {
	const bevel = 0.8;
	return new THREE.ExtrudeGeometry(shape, {
		depth: depth - 2 * bevel,
		bevelSize: bevel,
		bevelOffset: -bevel,
		bevelThickness: bevel,
		bevelSegments: 1,
		curveSegments: 8
	}).translate(0, 0, bevel);
}

// A slab around the box or, with a wall, a ring
function layer(y: number, height: number, inset: number, wall = 0) {
	const shape = outline(HALF.x - inset, HALF.z - inset, RADIUS - inset / 2);
	const inner = inset + wall;
	if (wall) shape.holes.push(outline(HALF.x - inner, HALF.z - inner, RADIUS - inner / 2));
	return extrude(shape, height).rotateX(-Math.PI / 2).translate(0, y, 0);
}

// The ribs of one side seen from the front, everything between them is a hole down to the wall
function ribs(half: number) {
	const post = half - 41;
	const end = half - RADIUS;
	const shape = new THREE.Shape();
	shape.moveTo(-end, FOOT).lineTo(end, FOOT).lineTo(end, HEIGHT).lineTo(-end, HEIGHT);

	const steps = (from: number, to: number) => Array.from({ length: 17 }, (_, i) => from + ((to - from) * i) / 16);
	const line = (from: number, to: number, drop: number) =>
		steps(from, to).map((x) => new THREE.Vector2(x, collar(x) - drop));
	const hole = (points: THREE.Vector2[]) => shape.holes.push(new THREE.Path(points));
	const box = (left: number, right: number, bottom: number, top: number) =>
		hole([
			new THREE.Vector2(left, bottom),
			new THREE.Vector2(right, bottom),
			new THREE.Vector2(right, top),
			new THREE.Vector2(left, top)
		]);
	const r = RIB / 2;
	const { half: grip, height } = HANDLE;

	// Between the rim and the collar, the long sides have one more rib
	const uprights = half > 250 ? [-post, -160, -grip, grip, 160, post] : [-post, -grip, grip, post];
	for (let i = 1; i < uprights.length; i++) {
		const [left, right] = [uprights[i - 1] + r, uprights[i] - r];
		hole([...line(left, right, -r), new THREE.Vector2(right, HEIGHT - 5), new THREE.Vector2(left, HEIGHT - 5)]);
	}
	hole([...line(-grip + r, grip - r, height - r), ...line(grip - r, -grip + r, r)]);
	hole([
		new THREE.Vector2(-post + r, FOOT + RIB),
		new THREE.Vector2(post - r, FOOT + RIB),
		...line(post - r, grip + r, r),
		...line(grip + r, -grip - r, height + r),
		...line(-grip - r, -post + r, r)
	]);
	for (const side of [-1, 1]) {
		const [left, right] = [post + r, end - r].map((x) => x * side).sort((a, b) => a - b);
		box(left, right, COLLAR + r, HEIGHT - 5);
		box(left, right, 112, COLLAR - r);
		for (const y of [15, 40, 64, 89]) box(left, right, y, y + 21);
	}
	return shape;
}

function boxGeometry() {
	const parts: THREE.BufferGeometry[] = [
		// Narrower foot, so that boxes stand in the rim of the one below
		layer(0, FOOT + 4, 18),
		layer(FOOT, HEIGHT - FOOT, DEEP, 4),
		layer(HEIGHT - 5, 5, 0, DEEP + 1)
	];
	for (const turn of [0, 1, 2, 3]) {
		const [half, out] = turn % 2 ? [HALF.z, HALF.x] : [HALF.x, HALF.z];
		const side = extrude(ribs(half), DEEP).translate(0, 0, out - DEEP);
		parts.push(side.rotateY((turn * Math.PI) / 2));
	}
	// Rounded columns close the corners below the collar
	const corner = new THREE.Shape();
	corner.absarc(0, 0, RADIUS, 0, Math.PI / 2, false);
	corner.lineTo(0, RADIUS - DEEP).lineTo(RADIUS - DEEP, 0);
	for (const [x, z, turn] of [[1, -1, 0], [-1, -1, 1], [-1, 1, 2], [1, 1, 3]]) {
		const column = extrude(corner, COLLAR + RIB / 2 - FOOT).rotateX(-Math.PI / 2).rotateY((turn * Math.PI) / 2);
		parts.push(column.translate(x * (HALF.x - RADIUS), FOOT, z * (HALF.z - RADIUS)));
	}
	return mergeGeometries(parts).scale(SCALE, SCALE, SCALE);
}

// The front shows the photo, the sides only its outermost colors
function contentGeometry(width: number, height: number, depth: number) {
	const geometry = new THREE.BoxGeometry(width, height, depth);
	const { uv } = geometry.attributes;
	// Four corners per side in the order +x, -x, +y, -y, +z, -z
	for (let i = 0; i < 16; i++) {
		const side = Math.floor(i / 4);
		if (side === 0) uv.setX(i, 0.97 + uv.getX(i) * 0.03);
		if (side === 1) uv.setX(i, uv.getX(i) * 0.03);
		if (side === 2) uv.setY(i, 0.97 + uv.getY(i) * 0.03);
		if (side === 3) uv.setY(i, uv.getY(i) * 0.03);
	}
	return geometry;
}

/** A translucent Euro container with a glowing photo in it. */
export function createEurobox(photo: THREE.Texture) {
	const group = new THREE.Group();
	const plastic = new THREE.MeshPhysicalMaterial({
		color: '#f4f7f8',
		// Not quite clear, the rest is the milky surface
		transmission: 0.88,
		thickness: 0.12,
		ior: 1.45,
		specularIntensity: 1
	});
	const body = new THREE.Mesh(boxGeometry(), plastic);
	body.castShadow = true;

	// Ends below the rim, so it's never seen directly through the open top
	const size = { width: BOX.width - 0.28, height: BOX.height - 0.4, depth: BOX.depth - 0.5 };
	const light = new THREE.MeshBasicMaterial({ map: photo, toneMapped: false });
	const content = new THREE.Mesh(contentGeometry(size.width, size.height, size.depth), light);
	content.position.y = 0.1 + size.height / 2;
	group.add(content, body);

	return {
		group,
		/** Fills the front of the content with the loaded photo. */
		fit() {
			const { width, height } = photo.image as HTMLImageElement;
			const ratio = width / height / (size.width / size.height);
			photo.repeat.set(Math.min(1, 1 / ratio), Math.min(1, ratio));
			photo.offset.set((1 - photo.repeat.x) / 2, (1 - photo.repeat.y) / 2);
		},
		/** From 0, only colors and shapes shine through, to 1, almost clear. */
		setClear(clear: number) {
			plastic.roughness = 0.5 - 0.36 * clear;
		},
		setGlow(glow: number) {
			light.color.setScalar(glow);
		}
	};
}
