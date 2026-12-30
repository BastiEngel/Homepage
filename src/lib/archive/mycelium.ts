import * as THREE from 'three';
import { ImprovedNoise } from 'three/examples/jsm/math/ImprovedNoise.js';

const noise = new ImprovedNoise();
// The distance to the surface in millimeters, negative inside
type Shape = (x: number, y: number, z: number) => number;
type Paint = (color: THREE.Color, x: number, y: number, z: number) => void;

/** Turns a shape into a surface of small squares, each corner with its own color. */
function grow([low, high]: [number[], number[]], step: number, shape: Shape, paint: Paint) {
	const [nx, ny, nz] = low.map((from, i) => Math.ceil((high[i] - from) / step) + 1);
	const index = (x: number, y: number, z: number) => x + nx * (y + ny * z);
	const values = new Float32Array(nx * ny * nz);
	for (let z = 0; z < nz; z++) {
		for (let y = 0; y < ny; y++) {
			for (let x = 0; x < nx; x++) {
				values[index(x, y, z)] = shape(low[0] + x * step, low[1] + y * step, low[2] + z * step);
			}
		}
	}

	// One point in every cell on the surface, in the middle of where its edges cross it
	const points = new Int32Array(values.length).fill(-1);
	const positions: number[] = [];
	const colors: number[] = [];
	const color = new THREE.Color();
	for (let z = 0; z < nz - 1; z++) {
		for (let y = 0; y < ny - 1; y++) {
			for (let x = 0; x < nx - 1; x++) {
				const sum = [0, 0, 0];
				let count = 0;
				for (let a = 0; a < 8; a++) {
					for (const bit of [1, 2, 4]) {
						if (a & bit) continue;
						const b = a | bit;
						const from = values[index(x + (a & 1), y + ((a >> 1) & 1), z + (a >> 2))];
						const to = values[index(x + (b & 1), y + ((b >> 1) & 1), z + (b >> 2))];
						if (from < 0 === to < 0) continue;
						const t = from / (from - to);
						sum[0] += (a & 1) + (bit === 1 ? t : 0);
						sum[1] += ((a >> 1) & 1) + (bit === 2 ? t : 0);
						sum[2] += (a >> 2) + (bit === 4 ? t : 0);
						count++;
					}
				}
				if (!count) continue;
				points[index(x, y, z)] = positions.length / 3;
				const at = [x, y, z].map((cell, i) => low[i] + (cell + sum[i] / count) * step) as [number, number, number];
				positions.push(...at);
				paint(color, ...at);
				colors.push(color.r, color.g, color.b);
			}
		}
	}

	// Four cells meet at every edge that crosses the surface
	const faces: number[] = [];
	const strides = [1, nx, nx * ny];
	for (let z = 1; z < nz - 1; z++) {
		for (let y = 1; y < ny - 1; y++) {
			for (let x = 1; x < nx - 1; x++) {
				const i = index(x, y, z);
				for (let axis = 0; axis < 3; axis++) {
					const inside = values[i] < 0;
					if (inside === values[i + strides[axis]] < 0) continue;
					const u = strides[(axis + 1) % 3];
					const v = strides[(axis + 2) % 3];
					const [a, b, c, d] = [i, i - u, i - u - v, i - v].map((cell) => points[cell]);
					if (inside) faces.push(a, b, c, a, c, d);
					else faces.push(a, c, b, a, d, c);
				}
			}
		}
	}
	const geometry = new THREE.BufferGeometry();
	geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
	geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
	geometry.setIndex(faces);
	geometry.computeVertexNormals();
	const mesh = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1 }));
	mesh.castShadow = mesh.receiveShadow = true;
	return mesh;
}

// Cushions, tufts and fluff
const lumps = (x: number, y: number, z: number, seed: number) =>
	noise.noise(x / 19 + seed, y / 19, z / 19) * 4 +
	noise.noise(x / 8, y / 8 + seed, z / 8) * 2.4 +
	noise.noise(x / 3.6, y / 3.6, z / 3.6 + seed) * 0.9;

const WHITE = new THREE.Color('#e9e6dd');
const CREAM = new THREE.Color('#dccf9f');
const GREY = new THREE.Color('#b9b5ab');
const COFFEE = new THREE.Color('#5a3517');
const CRUMB = new THREE.Color('#a8713a');
const TAN = new THREE.Color('#cfa468');

const mix = THREE.MathUtils.smoothstep;

// Grown through coffee grounds or wood, with white spots where the mycelium is thick
function crumbs(color: THREE.Color, dark: THREE.Color, light: THREE.Color, white: number, x: number, y: number, z: number, seed: number) {
	color.copy(dark).lerp(light, mix(noise.noise(x / 2.3, y / 2.3 + seed, z / 2.3), -0.2, 0.6));
	const thick = noise.noise(x / 15 + seed, y / 15, z / 15) + noise.noise(x / 4, y / 4, z / 4 + seed) * 0.6;
	color.lerp(WHITE, mix(thick + white, -0.1, 0.35));
}

/** The printed mushroom overgrown with mycelium, 9 cm wide like its print file and standing upright. */
export function mushroom(seed: number) {
	// The cap sits a bit askew
	const [sin, cos] = [Math.sin(0.17), Math.cos(0.17)];
	const shape: Shape = (x, y, z) => {
		const up = (y - 43) * cos - x * sin;
		const side = Math.hypot(x * cos + (y - 43) * sin, z);
		const dome = (Math.hypot(side / 43, up / 38) - 1) * 38;
		const cap = Math.max(dome, -up);
		// With round edges
		const wide = Math.hypot(x, z) - 14 + y * 0.08;
		const high = Math.abs(y - 31) - 22;
		const stem = Math.hypot(Math.max(wide, 0), Math.max(high, 0)) + Math.min(Math.max(wide, high), 0) - 8;
		// Both grow together
		const blend = Math.max(0, 1 - Math.abs(cap - stem) / 9);
		const distance = Math.min(cap, stem) - blend * blend * 2.2;
		return Math.abs(distance) > 12 ? distance : distance + lumps(x, y, z, seed) * 0.85;
	};
	return grow([[-58, -9, -56], [58, 94, 56]], 1.9, shape, (color, x, y, z) => {
		const spot = noise.noise(x / 13, y / 13 + seed, z / 13);
		color.copy(WHITE).lerp(y > 44 ? GREY : CREAM, mix(spot, 0, 0.5) * 0.8);
	});
}

/** A strip of a test, lying along x. */
export function sample(seed: number, white: number) {
	const shape: Shape = (x, y, z) => {
		const bend = Math.sin(x / 16 + seed) * 2;
		const [dx, dy, dz] = [Math.abs(x) - 35, Math.abs(y - 4) - 3.5, Math.abs(z - bend) - 7];
		return Math.max(dx, dy, dz) + lumps(x, y, z, seed) * 0.7;
	};
	return grow([[-43, -5, -16], [43, 15, 16]], 1.6, shape, (color, x, y, z) =>
		crumbs(color, TAN, WHITE, white, x, y, z, seed)
	);
}

/** A test print of coffee grounds, the outline of a mushroom lying flat with the cap pointing away. */
export function flatMushroom() {
	const seed = 8.4;
	const shape: Shape = (x, y, z) => {
		const cap = Math.max(Math.hypot(x, z) - 32, z);
		const stem = Math.max(Math.abs(x) - 9.5, Math.abs(z - 12) - 17);
		return Math.max(Math.min(cap, stem), Math.abs(y - 4) - 3.5) + lumps(x, y, z, seed) * 0.5;
	};
	return grow([[-40, -4, -40], [40, 13, 36]], 1.5, shape, (color, x, y, z) =>
		crumbs(color, COFFEE, CRUMB, -0.15, x, y, z, seed)
	);
}

/** Mycelium that crept over the bottom of a dish. */
export function carpet(radius: number, seed: number) {
	const shape: Shape = (x, y, z) => {
		const edge = radius * (0.72 + noise.noise(x / 26 + seed, 0.5, z / 26) * 0.5 + noise.noise(x / 6, seed, z / 6) * 0.16);
		return Math.max(Math.hypot(x, z) - edge, Math.abs(y) - 1.6 + noise.noise(x / 5, seed, z / 5) * 1.4);
	};
	const half = radius + 2;
	return grow([[-half, -5, -half], [half, 5, half]], 1.8, shape, (color) => color.copy(WHITE));
}
