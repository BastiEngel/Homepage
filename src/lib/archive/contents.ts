import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { rest } from './soon';

// Everything in millimeters like the box, the origin is the middle of its floor
const BLACK = '#17171a';
const WHITE = '#f1efe9';
const YELLOW = '#f5b800';

export interface Item {
	object: THREE.Object3D;
	/** Where it flies when the box is emptied, seen from above. */
	away: THREE.Vector2;
	/** Turns its side to the camera on the way out instead of tumbling, and takes more time. */
	profile?: boolean;
	/** Leaves so many seconds later than usual, so that it doesn't fly through the ones before it. */
	wait?: number;
	/** Changes its shape on the way out, called with the seconds since it left. */
	move?: (since: number) => void;
	/** Shows itself above the box before it leaves, folded at 0 seconds. The matrix is where it is by then. */
	unfold?: (time: number, matrix: THREE.Matrix4, back?: number) => void;
}

export const plain = (color: string, roughness = 0.6) => new THREE.MeshStandardMaterial({ color, roughness });

function cylinder(radius: number, height: number, y: number, top = radius) {
	return new THREE.CylinderGeometry(top, radius, height, 28).translate(0, y + height / 2, 0);
}

export function group(...parts: [THREE.BufferGeometry, THREE.Material][]) {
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
async function ballTextures() {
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
		await rest();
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

async function football() {
	const [map, bumpMap] = await ballTextures();
	map.colorSpace = THREE.SRGBColorSpace;
	const leather = new THREE.MeshStandardMaterial({ map, bumpMap, bumpScale: 4, roughness: 0.42 });
	return group([new THREE.SphereGeometry(110, 64, 40), leather]);
}

// ── Workshop material ─────────────────────────────────────────────────────

export const metal = new THREE.MeshStandardMaterial({ color: '#c9ccd0', roughness: 0.3, metalness: 0.8 });
const white = plain('#f4f2ec', 0.85);

export const lathe = (profile: number[][], segments = 48) =>
	new THREE.LatheGeometry(profile.map(([x, y]) => new THREE.Vector2(x, y)), segments);

// The printed label around a can
function canLabel(color: string) {
	const source = document.createElement('canvas');
	source.width = 512;
	source.height = 384;
	const ctx = source.getContext('2d')!;
	const ink = color === BLACK ? WHITE : BLACK;
	ctx.fillStyle = color;
	ctx.fillRect(0, 0, 512, 384);
	ctx.fillStyle = ink;
	ctx.fillRect(0, 322, 512, 6);
	for (const x of [0, 256]) {
		ctx.beginPath();
		ctx.arc(x + 128, 120, 46, 0, Math.PI * 2);
		ctx.fill();
		ctx.fillRect(x + 82, 200, 92, 12);
		for (let i = 0; i < 4; i++) ctx.fillRect(x + 82, 232 + i * 16, 92 - (i % 2) * 24, 4);
	}
	const map = new THREE.CanvasTexture(source);
	map.colorSpace = THREE.SRGBColorSpace;
	map.anisotropy = 4;
	return new THREE.MeshStandardMaterial({ map, roughness: 0.32 });
}

function sprayCan(color: string, open = false) {
	const label = new THREE.CylinderGeometry(32.5, 32.5, 142, 48, 1, true).translate(0, 77, 0);
	// Seams at both ends, the domed shoulder and the cup with the valve
	const tin = lathe([
		[0, 3], [29, 3], [31, 0], [33.4, 0.8], [33.8, 3], [33.4, 5.2], [32.4, 6], [32.4, 148],
		[33.4, 148.8], [33.8, 151], [33.2, 153.2], [31, 154], [29.5, 158], [26, 162.5], [21, 166], [17, 167.5],
		[17.6, 169.5], [17, 171.5], [14.5, 172], [13, 169], [5, 168], [4.5, 174], [0, 174]
	]);
	const parts: [THREE.BufferGeometry, THREE.Material][] = [
		[tin, metal],
		[label, canLabel(color)]
	];
	if (open) {
		const nozzle = lathe([[0, 172], [7.5, 172], [8, 174], [8, 184], [7, 186.5], [4, 187], [0, 186]], 28);
		const jet = new THREE.CylinderGeometry(2, 2, 2, 16).rotateX(Math.PI / 2).translate(0, 180, 7.8);
		parts.push([nozzle, white], [jet, plain(BLACK)]);
	} else {
		const cap = lathe([[29.8, 155], [30.6, 156], [30, 190], [28.8, 193.5], [26, 195], [0, 195.6]]);
		parts.push([cap, plain(color, 0.45)]);
	}
	return group(...parts);
}

// Lies along x
export function marker(color: string) {
	const parts: [THREE.BufferGeometry, THREE.Material][] = [
		[cylinder(8.5, 92, 0), white],
		[mergeGeometries([cylinder(9, 44, 92), cylinder(8.6, 6, -6)]), plain(color, 0.45)]
	];
	for (const [geometry] of parts) geometry.translate(0, -65, 0).rotateZ(-Math.PI / 2);
	return group(...parts);
}

export function penCup(colors = [BLACK, YELLOW, WHITE, YELLOW, BLACK]) {
	const profile = [[0, 0], [38, 0], [41, 105], [38, 105], [35, 4], [0, 4]].map(([x, y]) => new THREE.Vector2(x, y));
	const cup = group([new THREE.LatheGeometry(profile, 32), plain('#2b2d31', 0.5)]);
	colors.forEach((color, i) => {
		const pen = marker(color);
		const angle = (i / colors.length) * Math.PI * 2;
		pen.position.set(Math.cos(angle) * 19, 78, Math.sin(angle) * 19);
		pen.rotation.set(Math.sin(angle) * 0.13, 0, Math.PI / 2 - Math.cos(angle) * 0.13);
		cup.add(pen);
	});
	return cup;
}

function paperStack() {
	const stack = new THREE.Group();
	const sheets = [['#f4f2ec', 26], ['#f4f2ec', 5], ['#ffd84d', 4], ['#f4f2ec', 6], ['#f4f2ec', 3], ['#f4f2ec', 4]] as const;
	let y = 0;
	sheets.forEach(([color, height], i) => {
		const sheet = group([new THREE.BoxGeometry(297, height, 210).translate(0, y + height / 2, 0), plain(color, 0.9)]);
		sheet.rotation.y = Math.sin(i * 2.4) * 0.04;
		stack.add(sheet);
		y += height;
	});
	[YELLOW, WHITE, BLACK].forEach((color, i) => {
		const pen = marker(color);
		pen.position.set(-30 + i * 14, y + 9, -50 + i * 36);
		pen.rotation.y = 0.25 - i * 0.16;
		stack.add(pen);
	});
	return stack;
}

function paperRoll(length: number, radius: number) {
	const roll = lathe([[radius - 5, 0], [radius, 0], [radius, length], [radius - 5, length], [radius - 5, 0]]);
	// Only around the outside, the roll stays hollow
	const band = lathe([[radius, 0], [radius + 1, 0], [radius + 1, 12], [radius, 12]]).translate(0, length * 0.6, 0);
	return group([roll, plain('#efe9dc', 0.9)], [band, plain(BLACK, 0.7)]);
}

function tapeRoll() {
	const profile = [[38, 0], [54, 0], [54, 25], [38, 25], [38, 0]].map(([x, y]) => new THREE.Vector2(x, y));
	return group([new THREE.LatheGeometry(profile, 40), plain('#d9b36c', 0.8)]);
}

// Frees the parts of an object, so each can fly on its own
export function split(object: THREE.Object3D) {
	object.updateMatrix();
	const parts = [...object.children];
	for (const part of parts) part.applyMatrix4(object.matrix);
	return parts;
}

/** A football and what a workshop needs, in the order in which it leaves the box. */
export async function workshopItems(): Promise<Item[]> {
	const place = (object: THREE.Object3D, at: [number, number, number], turn = [0, 0, 0]) => {
		object.position.set(...at);
		object.rotation.set(turn[0], turn[1], turn[2]);
		return object;
	};
	const [ream, note1, note2, note3, note4, note5, ...pens] = split(place(paperStack(), [-118, 0, 60], [0, 0.03, 0]));
	const [cup, ...cupPens] = split(place(penCup(), [86, 0, 128]));
	const order: [THREE.Object3D, number, number][] = [
		[pens[0], -0.5, 1],
		[place(await football(), [168, 110, -20], [0.5, 0.4, 0.2]), 1, -0.2],
		[cupPens[1], 0.2, 1],
		[place(paperRoll(350, 27), [-244, 5, -146], [0.02, 0, -0.14]), -1, -0.3],
		[pens[2], -0.1, 1],
		[place(sprayCan(YELLOW), [78, 0, -138], [0, -0.2, 0]), 0.5, -1],
		[cupPens[3], 0.8, 0.7],
		[pens[1], -1, 0.3],
		[place(tapeRoll(), [222, 0, 124]), 1, 0.5],
		[note5, -0.8, 0.8],
		[cupPens[0], 1, 0.3],
		[place(sprayCan(BLACK), [-72, 0, -132], [0, 0.3, 0]), -0.5, -1],
		[note4, 0.1, 1],
		[cupPens[4], 1, 0.5],
		[place(paperRoll(310, 23), [-172, 3, -148], [0.02, 0, -0.07]), -0.9, -0.7],
		[note3, -1, 0.1],
		[cupPens[2], 1, 0.9],
		[place(sprayCan(WHITE, true), [4, 0, -140], [0, -0.4, 0]), 0.1, -1],
		[note2, -0.4, 1],
		[cup, 0.7, 1],
		[note1, -1, 0.5],
		[ream, -0.9, -0.1]
	];
	return order.map(([object, x, z]) => ({ object, away: new THREE.Vector2(x, z).normalize() }));
}
