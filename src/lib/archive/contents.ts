import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

// Everything in millimeters like the box, the origin is the middle of its floor
const COLORS = ['#e5391f', '#f6b90a', '#1f5fd6', '#16924f', '#1b1c1f'];

export interface Item {
	object: THREE.Object3D;
	/** Where it flies when the box is emptied, seen from above. */
	away: THREE.Vector2;
}

const plain = (color: string, roughness = 0.6) => new THREE.MeshStandardMaterial({ color, roughness });

function cylinder(radius: number, height: number, y: number, top = radius) {
	return new THREE.CylinderGeometry(top, radius, height, 28).translate(0, y + height / 2, 0);
}

function group(...parts: [THREE.BufferGeometry, THREE.Material][]) {
	const result = new THREE.Group();
	for (const [geometry, material] of parts) {
		const mesh = new THREE.Mesh(geometry, material);
		mesh.castShadow = mesh.receiveShadow = true;
		result.add(mesh);
	}
	return result;
}

// ── Football ──────────────────────────────────────────────────────────────

// The classic ball is a blown up truncated icosahedron, so each point belongs to its nearest face
function ballTextures() {
	const { position } = new THREE.IcosahedronGeometry(1).attributes;
	const faces: { at: THREE.Vector3; black: boolean }[] = [];
	const corner = (i: number) => new THREE.Vector3().fromBufferAttribute(position, i);
	for (let i = 0; i < position.count; i += 3) {
		const corners = [corner(i), corner(i + 1), corner(i + 2)];
		for (const at of corners) {
			if (!faces.some((face) => face.black && face.at.distanceTo(at) < 0.01)) faces.push({ at, black: true });
		}
		const middle = corners[0].clone().add(corners[1]).add(corners[2]).normalize();
		faces.push({ at: middle, black: false });
	}
	// The pentagons lie a bit further out than the hexagons
	for (const { at, black } of faces) at.divideScalar(black ? 2.327 : 2.267);

	const width = 1024;
	const height = 512;
	const [color, bump] = [0, 1].map(() => {
		const source = document.createElement('canvas');
		source.width = width;
		source.height = height;
		return { source, pixels: new ImageData(width, height) };
	});
	for (let y = 0; y < height; y++) {
		const down = ((y + 0.5) / height) * Math.PI;
		const ring = Math.sin(down);
		for (let x = 0; x < width; x++) {
			const around = ((x + 0.5) / width) * Math.PI * 2;
			const px = -Math.cos(around) * ring;
			const py = Math.cos(down);
			const pz = Math.sin(around) * ring;
			let first = 0;
			let second = 0;
			let black = false;
			for (const face of faces) {
				const near = px * face.at.x + py * face.at.y + pz * face.at.z;
				if (near > first) {
					second = first;
					first = near;
					black = face.black;
				} else if (near > second) second = near;
			}
			const seam = Math.min(1, (first - second) / 0.008);
			const shade = black ? 24 : 120 + 122 * seam;
			const i = (y * width + x) * 4;
			color.pixels.data.set([shade, shade, shade, 255], i);
			bump.pixels.data.set([255 * seam, 255 * seam, 255 * seam, 255], i);
		}
	}
	return [color, bump].map(({ source, pixels }) => {
		source.getContext('2d')!.putImageData(pixels, 0, 0);
		const texture = new THREE.CanvasTexture(source);
		texture.wrapS = THREE.RepeatWrapping;
		texture.anisotropy = 4;
		return texture;
	});
}

function football() {
	const [map, bumpMap] = ballTextures();
	map.colorSpace = THREE.SRGBColorSpace;
	const leather = new THREE.MeshStandardMaterial({ map, bumpMap, bumpScale: 4, roughness: 0.42 });
	return group([new THREE.SphereGeometry(110, 64, 40), leather]);
}

// ── Workshop material ─────────────────────────────────────────────────────

const metal = new THREE.MeshStandardMaterial({ color: '#c9ccd0', roughness: 0.3, metalness: 0.8 });
const white = plain('#f4f2ec', 0.85);

function sprayCan(color: string) {
	return group(
		[mergeGeometries([cylinder(33, 4, 0), cylinder(32, 12, 150, 20), cylinder(9, 6, 162)]), metal],
		[cylinder(32, 146, 4), plain(color, 0.35)],
		[mergeGeometries([cylinder(22, 34, 160, 21), cylinder(7, 8, 194)]), plain(color, 0.5)]
	);
}

// Lies along x
function marker(color: string) {
	const parts: [THREE.BufferGeometry, THREE.Material][] = [
		[cylinder(8.5, 92, 0), white],
		[mergeGeometries([cylinder(9, 44, 92), cylinder(8.6, 6, -6)]), plain(color, 0.45)]
	];
	for (const [geometry] of parts) geometry.translate(0, -65, 0).rotateZ(-Math.PI / 2);
	return group(...parts);
}

function penCup() {
	const profile = [[0, 0], [38, 0], [41, 105], [38, 105], [35, 4], [0, 4]].map(([x, y]) => new THREE.Vector2(x, y));
	const cup = group([new THREE.LatheGeometry(profile, 32), plain('#2b2d31', 0.5)]);
	COLORS.forEach((color, i) => {
		const pen = marker(color);
		const angle = (i / COLORS.length) * Math.PI * 2;
		pen.position.set(Math.cos(angle) * 19, 78, Math.sin(angle) * 19);
		pen.rotation.set(Math.sin(angle) * 0.13, 0, Math.PI / 2 - Math.cos(angle) * 0.13);
		cup.add(pen);
	});
	return cup;
}

function paperStack() {
	const stack = new THREE.Group();
	const sheets = [['#f4f2ec', 26], ['#f4f2ec', 5], ['#ffd84d', 4], ['#f4f2ec', 6], ['#ff9fb6', 3], ['#f4f2ec', 4]] as const;
	let y = 0;
	sheets.forEach(([color, height], i) => {
		const sheet = group([new THREE.BoxGeometry(210, height, 297).translate(0, y + height / 2, 0), plain(color, 0.9)]);
		sheet.rotation.y = Math.sin(i * 2.4) * 0.07;
		stack.add(sheet);
		y += height;
	});
	COLORS.slice(0, 3).forEach((color, i) => {
		const pen = marker(color);
		pen.position.set(-45 + i * 14, y + 9, -70 + i * 30);
		pen.rotation.y = 0.5 - i * 0.35;
		stack.add(pen);
	});
	return stack;
}

function paperRoll(length: number, radius: number) {
	const wall = [[radius - 5, 0], [radius, 0], [radius, length], [radius - 5, length], [radius - 5, 0]];
	const roll = new THREE.LatheGeometry(wall.map(([x, y]) => new THREE.Vector2(x, y)), 32);
	return group([roll, plain('#efe9dc', 0.9)], [cylinder(radius + 0.8, 12, length * 0.6), plain('#e5391f', 0.7)]);
}

function tapeRoll() {
	const profile = [[38, 0], [54, 0], [54, 25], [38, 25], [38, 0]].map(([x, y]) => new THREE.Vector2(x, y));
	return group([new THREE.LatheGeometry(profile, 40), plain('#d9b36c', 0.8)]);
}

/** A football and what a workshop needs. */
export function workshopItems(): Item[] {
	const place = (object: THREE.Object3D, at: [number, number, number], away: [number, number], turn = [0, 0, 0]) => {
		object.position.set(...at);
		object.rotation.set(turn[0], turn[1], turn[2]);
		return { object, away: new THREE.Vector2(...away) };
	};
	return [
		place(football(), [165, 110, 12], [1, 0.7], [0.5, 0.4, 0.2]),
		place(paperStack(), [-120, 0, 14], [-1, 0.6], [0, 0.12, 0]),
		place(paperRoll(350, 27), [-240, 2, -145], [-1, -0.6], [0.05, 0, -0.16]),
		place(paperRoll(310, 23), [-172, 2, -152], [-0.6, -1], [0.02, 0, -0.1]),
		place(sprayCan(COLORS[0]), [-38, 48, -110], [-0.2, -1], [0, 0, 0]),
		place(sprayCan(COLORS[2]), [38, 0, -138], [0.2, -1]),
		place(sprayCan(COLORS[1]), [112, 0, -140], [0.6, -1]),
		place(penCup(), [32, 0, 122], [0.1, 1]),
		place(tapeRoll(), [222, 0, 126], [1, 1])
	];
}
