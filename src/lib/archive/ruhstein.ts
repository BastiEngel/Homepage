import * as THREE from 'three';
import { group, plain, type Item } from './contents';

// Modeled after photos of the stone and its prototype, its real size is estimated
const HEIGHT = 190;
const RINGS = 360;
const AROUND = 192;
// The flat faces around the upper part
const FACES = 6;
// Half of the width from the foot to the tip
const PROFILE = [
	[0, 0], [15, 1.5], [29, 8], [39, 20], [44, 36], [45, 54], [42.5, 78], [37, 104], [30, 132], [22.5, 160], [18.5, 174], [13, 184], [6, 189], [0, HEIGHT]
];

const smooth = THREE.MathUtils.smoothstep;
// Always the same number between 0 and 1 for the same place
const random = (x: number, y: number, z: number) => {
	const value = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453;
	return value - Math.floor(value);
};

function noise(x: number, y: number, z: number) {
	const [i, j, k] = [Math.floor(x), Math.floor(y), Math.floor(z)];
	const [u, v, w] = [x - i, y - j, z - k].map((t) => t * t * (3 - 2 * t));
	const { lerp } = THREE.MathUtils;
	const row = (b: number, c: number) => lerp(random(i, j + b, k + c), random(i + 1, j + b, k + c), u);
	return lerp(lerp(row(0, 0), row(1, 0), v), lerp(row(0, 1), row(1, 1), v), w);
}

const outline = new THREE.CatmullRomCurve3(PROFILE.map(([x, y]) => new THREE.Vector3(x, y, 0)), false, 'centripetal').getSpacedPoints(RINGS);

function surface(ring: number, around: number, target: THREE.Vector3) {
	const { x: radius, y } = outline[ring];
	// Flat at the top, they run out where the stone is thickest
	const flat = smooth(y, 40, 115) * (1 - smooth(y, 178, HEIGHT));
	const part = (Math.PI * 2) / FACES;
	const angle = around * Math.PI * 2;
	const inside = (((angle % part) + part) % part) - part / 2;
	const out = radius * THREE.MathUtils.lerp(1, (Math.cos(part / 2) / Math.cos(inside)) * 1.07, flat);
	return target.set(Math.cos(angle) * out, y, Math.sin(angle) * out);
}

function stoneGeometry() {
	const positions: number[] = [];
	const uvs: number[] = [];
	const index: number[] = [];
	const at = new THREE.Vector3();
	for (let i = 0; i <= RINGS; i++) {
		for (let j = 0; j <= AROUND; j++) {
			positions.push(...surface(i, j / AROUND, at));
			uvs.push(j / AROUND, i / RINGS);
			if (i === RINGS || j === AROUND) continue;
			const a = i * (AROUND + 1) + j;
			index.push(a, a + AROUND + 1, a + 1, a + 1, a + AROUND + 1, a + AROUND + 2);
		}
	}
	const geometry = new THREE.BufferGeometry();
	geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
	geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
	geometry.setIndex(index);
	geometry.computeVertexNormals();
	// Closes the seam, where the first and the last column meet
	const { normal } = geometry.attributes;
	const [first, last] = [new THREE.Vector3(), new THREE.Vector3()];
	for (let i = 0; i <= RINGS; i++) {
		const a = i * (AROUND + 1);
		first.fromBufferAttribute(normal, a).add(last.fromBufferAttribute(normal, a + AROUND)).normalize();
		for (const n of [a, a + AROUND]) normal.setXYZ(n, first.x, first.y, first.z);
	}
	return geometry;
}

// Colors each point by its place in space, so the pattern isn't stretched at the ends
function paint(color: (at: THREE.Vector3) => number[]) {
	const width = 720;
	const height = 540;
	const source = document.createElement('canvas');
	source.width = width;
	source.height = height;
	const pixels = new ImageData(width, height);
	const at = new THREE.Vector3();
	for (let y = 0; y < height; y++) {
		for (let x = 0; x < width; x++) {
			surface(Math.round((1 - y / (height - 1)) * RINGS), x / width, at);
			pixels.data.set([...color(at), 255], (y * width + x) * 4);
		}
	}
	source.getContext('2d')!.putImageData(pixels, 0, 0);
	const map = new THREE.CanvasTexture(source);
	map.colorSpace = THREE.SRGBColorSpace;
	map.wrapS = THREE.RepeatWrapping;
	map.anisotropy = 4;
	return map;
}

// Pressed together from chips, each point belongs to the nearest one
const CHIPS = [[214, 181, 140], [207, 172, 128], [218, 187, 147], [201, 166, 121], [211, 175, 136], [180, 143, 98], [190, 154, 109]];
function cork({ x, y, z }: THREE.Vector3) {
	const size = 3.4;
	const [px, py, pz] = [x, y, z].map((value, i) => (value + (noise(x / 3 + i * 9, y / 3, z / 3) - 0.5) * 4) / size);
	const [i, j, k] = [Math.floor(px), Math.floor(py), Math.floor(pz)];
	let nearest = Infinity;
	let chip = 0;
	for (let n = 0; n < 27; n++) {
		const [a, b, c] = [i + (n % 3) - 1, j + (Math.floor(n / 3) % 3) - 1, k + Math.floor(n / 9) - 1];
		const away = (a + random(a, b, c) - px) ** 2 + (b + random(b, c, a) - py) ** 2 + (c + random(c, a, b) - pz) ** 2;
		if (away >= nearest) continue;
		nearest = away;
		chip = random(a + 0.5, b, c);
	}
	// No two chips are the same, some of them are bark
	const shade = (0.93 + ((chip * 97) % 1) * 0.1) * (chip > 0.975 ? 0.74 : 1);
	return CHIPS[Math.floor(chip * CHIPS.length)].map((value) => value * shade);
}

function concrete({ x, y, z }: THREE.Vector3) {
	const cloud = noise(x / 22, y / 22, z / 22) * 0.6 + noise(x / 8, y / 8, z / 8) * 0.3 + noise(x / 1.5, y / 1.5, z / 1.5) * 0.1;
	const shade = 118 + cloud * 44;
	return [shade, shade, shade * 0.99];
}

// Printed in two parts
function printed({ y }: THREE.Vector3) {
	const shade = Math.abs(y - 46) < 0.6 ? 0.86 : 1;
	return [240 * shade, 225 * shade, 200 * shade];
}

function yogaBlock() {
	const [x, z, radius] = [110, 70, 5];
	const shape = new THREE.Shape();
	shape.absarc(x - radius, z - radius, radius, 0, Math.PI / 2, false);
	shape.absarc(radius - x, z - radius, radius, Math.PI / 2, Math.PI, false);
	shape.absarc(radius - x, radius - z, radius, Math.PI, Math.PI * 1.5, false);
	shape.absarc(x - radius, radius - z, radius, Math.PI * 1.5, Math.PI * 2, false);
	const bevel = { bevelSize: 5, bevelThickness: 5, bevelSegments: 5 };
	const geometry = new THREE.ExtrudeGeometry(shape, { depth: 65, curveSegments: 8, ...bevel });
	return group([geometry.rotateX(-Math.PI / 2).translate(0, 5, 0), plain('#a99bc9', 0.95)]);
}

// Shorter than a real one to fit between the walls, lies along x
function yogaMat() {
	const length = 530;
	const thick = 5;
	const turns = 8.2;
	const spiral = (offset: number, from = 0) =>
		Array.from({ length: 420 }, (_, i) => {
			const angle = THREE.MathUtils.lerp(from, turns, i / 419) * Math.PI * 2;
			// A bit of air between the layers
			const radius = 10 + (angle / (Math.PI * 2)) * (thick + 0.7) + offset;
			return new THREE.Vector2(Math.cos(angle) * radius, Math.sin(angle) * radius);
		});
	const layer = (inner: number, outer: number, depth: number, from = 0) => {
		const shape = new THREE.Shape([...spiral(outer, from), ...spiral(inner, from).reverse()]);
		return new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false }).translate(0, 0, -depth / 2).rotateY(Math.PI / 2);
	};
	const roll = layer(0, thick, length);

	// Fine dots, so it isn't slippery
	const source = document.createElement('canvas');
	source.width = source.height = 32;
	const ctx = source.getContext('2d')!;
	ctx.fillStyle = '#000000';
	ctx.fillRect(0, 0, 32, 32);
	ctx.fillStyle = '#ffffff';
	for (const [x, y] of [[8, 8], [24, 24]]) {
		ctx.beginPath();
		ctx.arc(x, y, 6, 0, Math.PI * 2);
		ctx.fill();
	}
	const bumpMap = new THREE.CanvasTexture(source);
	bumpMap.wrapS = bumpMap.wrapT = THREE.RepeatWrapping;
	bumpMap.repeat.set(0.12, 0.12);
	bumpMap.anisotropy = 4;
	const rubber = new THREE.MeshStandardMaterial({ color: '#2f6b6e', bumpMap, bumpScale: 0.8, roughness: 0.92 });

	// Straps around the outermost layer
	const straps = [-150, 150].map((x) => layer(thick - 0.5, thick + 1.6, 28, turns - 1.01).translate(x, 0, 0));
	const fabric = plain('#e6e0d2', 0.95);
	return { object: group([roll, rubber], [straps[0], fabric], [straps[1], fabric]), radius: 10 + turns * (thick + 0.7) + thick + 1.6 };
}

/** The stone in three materials and positions, with a mat and a block for the yoga exercises it times. */
export function ruhsteinItems(): Item[] {
	const geometry = stoneGeometry();
	const stone = (map: THREE.Texture, roughness: number, bumpScale: number, at: [number, number, number], turn: [number, number, number]) => {
		const object = group([geometry, new THREE.MeshStandardMaterial({ map, bumpMap: map, bumpScale, roughness })]);
		object.rotation.set(...turn);
		// Touches the ground with its belly
		const { min } = new THREE.Box3().setFromObject(object, true);
		object.position.set(at[0], at[1] - min.y, at[2]);
		return object;
	};
	const block = yogaBlock();
	block.position.set(134, 0, 62);
	block.rotation.y = 0.16;
	const { object: mat, radius } = yogaMat();
	mat.position.set(0, radius, -108);
	mat.rotation.x = -0.9;

	// Turns around its middle
	const standing = new THREE.Group().add(stone(paint(cork), 0.85, 1.2, [0, -HEIGHT / 2, 0], [0, 0.35, 0]));
	standing.position.set(144, 75 + HEIGHT / 2, 62);
	const rising = stone(paint(concrete), 0.8, 0.8, [-182, 0, 8], [0, -0.35, -0.85]);
	const lying = stone(paint(printed), 0.42, 0, [-170, 0, 124], [0, 0.12, -1.43]);
	// The one on top goes first
	return [
		{ object: standing, away: new THREE.Vector2(0.9, 0.5).normalize(), profile: true },
		{ object: rising, away: new THREE.Vector2(-1, 0.2).normalize() },
		{ object: lying, away: new THREE.Vector2(-0.3, 1).normalize() },
		{ object: block, away: new THREE.Vector2(1, 0), wait: 0.15 },
		{ object: mat, away: new THREE.Vector2(-0.2, -1).normalize() }
	];
}
