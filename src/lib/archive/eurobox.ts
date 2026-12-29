import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

// 600 × 400 × 320 mm, one unit is 25 cm
export const BOX = { width: 2.4, depth: 1.6, height: 1.28 };

const WALL = 0.035;
const CORNER = 0.12;
// The ribbed collar below the rim
const COLLAR = { height: 0.3, out: 0.055, ribs: 0.2 };
const LID = 0.07;

function outline(width: number, depth: number, radius: number) {
	const x = width / 2;
	const y = depth / 2;
	const shape = new THREE.Shape();
	shape.moveTo(-x + radius, -y);
	shape.lineTo(x - radius, -y).absarc(x - radius, -y + radius, radius, -Math.PI / 2, 0, false);
	shape.lineTo(x, y - radius).absarc(x - radius, y - radius, radius, 0, Math.PI / 2, false);
	shape.lineTo(-x + radius, y).absarc(-x + radius, y - radius, radius, Math.PI / 2, Math.PI, false);
	shape.lineTo(-x, -y + radius).absarc(-x + radius, -y + radius, radius, Math.PI, Math.PI * 1.5, false);
	return shape;
}

// A slab or, with a wall, a ring that stands on `y`. `out` makes it wider than the box
function layer(y: number, height: number, out: number, wall = 0) {
	const { width, depth } = BOX;
	const shape = outline(width + 2 * out, depth + 2 * out, CORNER + out);
	if (wall) {
		const inner = out - wall;
		shape.holes.push(outline(width + 2 * inner, depth + 2 * inner, CORNER + inner));
	}
	const bevel = Math.min(0.012, height / 3);
	const geometry = new THREE.ExtrudeGeometry(shape, {
		depth: height - 2 * bevel,
		bevelSize: bevel,
		bevelOffset: -bevel,
		bevelThickness: bevel,
		bevelSegments: 2,
		curveSegments: 8
	});
	geometry.rotateX(-Math.PI / 2);
	geometry.translate(0, y + bevel, 0);
	return geometry;
}

function rib(x: number, z: number, along: 'x' | 'z') {
	const { height, out } = COLLAR;
	const size: [number, number, number] = along === 'x' ? [0.022, height, out] : [out, height, 0.022];
	const geometry = new THREE.BoxGeometry(...size).toNonIndexed();
	geometry.translate(x, BOX.height - height / 2, z);
	return geometry;
}

function boxGeometry() {
	const { width, depth, height } = BOX;
	const { out, ribs } = COLLAR;
	const parts: THREE.BufferGeometry[] = [
		// Narrower foot, so that boxes sit in the rim of the one below
		layer(0, 0.07, -0.045),
		layer(0.06, height - 0.06, 0, WALL),
		layer(height - 0.05, 0.05, out, out + WALL),
		layer(height - COLLAR.height, 0.03, out, out + WALL)
	];
	const spread = (length: number) => {
		const count = Math.round((length - 2 * CORNER) / ribs);
		return Array.from({ length: count + 1 }, (_, i) => (i / count - 0.5) * (length - 2 * CORNER));
	};
	for (const side of [-1, 1]) {
		for (const x of spread(width)) parts.push(rib(x, side * (depth / 2 + out / 2), 'x'));
		for (const z of spread(depth)) parts.push(rib(side * (width / 2 + out / 2), z, 'z'));
	}
	for (const side of [-1, 1]) {
		parts.push(grip(side));
		// Stiffening ribs down to the foot
		for (const x of [-1, 1]) {
			const post = new THREE.BoxGeometry(0.03, height - COLLAR.height - 0.06, 0.03).toNonIndexed();
			post.translate(x * (width / 2 - 0.24), (height - COLLAR.height + 0.06) / 2, side * (depth / 2 + 0.012));
			parts.push(post);
		}
	}
	return mergeGeometries(parts);
}

// The frame of the handle on the short sides
function grip(side: number) {
	const shape = outline(0.62, 0.24, 0.1);
	shape.holes.push(outline(0.54, 0.16, 0.07));
	const geometry = new THREE.ExtrudeGeometry(shape, { depth: 0.05, bevelSize: 0.008, bevelThickness: 0.008, bevelSegments: 2 });
	geometry.rotateY((side * Math.PI) / 2);
	geometry.translate(side * (BOX.width / 2 - 0.005), BOX.height - COLLAR.height - 0.2, 0);
	return geometry;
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
	const lid = new THREE.Mesh(
		mergeGeometries([layer(BOX.height, LID, COLLAR.out + 0.01), layer(BOX.height + LID - 0.01, 0.03, -0.06, 0.05)]),
		plastic
	);
	body.castShadow = lid.castShadow = true;

	const size = { width: BOX.width - 0.3, height: BOX.height - 0.2, depth: BOX.depth - 0.5 };
	const light = new THREE.MeshBasicMaterial({ map: photo, toneMapped: false });
	const content = new THREE.Mesh(contentGeometry(size.width, size.height, size.depth), light);
	content.position.y = 0.1 + size.height / 2;
	group.add(content, body, lid);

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
