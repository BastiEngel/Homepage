import * as THREE from 'three';
import { group, lathe, type Item } from './contents';
// Unrolled from the 3D scan, without the light that was on it
import copperUrl from './ato.webp?url';
// How far the copper is away from the middle, in micrometers, row by row from the top
import radiiUrl from './ato.bin?url';
import { soon } from './soon';

const AROUND = 320;
const ROWS = 200;
const HEIGHT = 150;
// It would get lost in the box, the real one is this many times smaller
const SIZE = 1.35;

// ── Tea set ───────────────────────────────────────────────────────────────

const CLAY = '#4a2f26';

/** Speckled clay, with a glaze that ran down from the top if there is one. */
function ceramic(seed: number, glaze?: string) {
	const source = document.createElement('canvas');
	source.width = 1024;
	source.height = 512;
	const ctx = source.getContext('2d')!;
	const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
	const speckle = (colors: string[], count: number, size: number, to = 512) => {
		for (let i = 0; i < count; i++) {
			ctx.fillStyle = colors[Math.floor(random() * colors.length)];
			ctx.beginPath();
			ctx.arc(random() * 1024, random() * to, random() ** 3 * size + 0.4, 0, Math.PI * 2);
			ctx.fill();
		}
	};
	ctx.fillStyle = CLAY;
	ctx.fillRect(0, 0, 1024, 512);
	speckle(['rgb(0 0 0 / 0.25)', 'rgb(255 190 150 / 0.16)'], 5000, 2.4);
	if (glaze) {
		ctx.save();
		ctx.beginPath();
		ctx.moveTo(0, 0);
		const waves = [1, 2, 3, 5, 9].map((times) => [times, random() * 7, 26 / times ** 0.7]);
		for (let x = 0; x <= 1024; x += 4) {
			const run = waves.reduce((sum, [times, from, high]) => sum + Math.sin((x / 1024) * Math.PI * 2 * times + from) * high, 0);
			ctx.lineTo(x, 318 + run);
		}
		ctx.lineTo(1024, 0);
		ctx.clip();
		ctx.fillStyle = glaze;
		ctx.fillRect(0, 0, 1024, 512);
		speckle(['rgb(70 45 25 / 0.55)', 'rgb(255 255 255 / 0.2)', 'rgb(90 80 50 / 0.2)'], 2600, 3.2);
		// Thinner at the rim, so the clay shines through
		const rim = ctx.createLinearGradient(0, 0, 0, 40);
		rim.addColorStop(0, 'rgb(105 66 44 / 0.9)');
		rim.addColorStop(1, 'rgb(105 66 44 / 0)');
		ctx.fillStyle = rim;
		ctx.fillRect(0, 0, 1024, 40);
		ctx.restore();
	}
	const map = new THREE.CanvasTexture(source);
	map.colorSpace = THREE.SRGBColorSpace;
	map.wrapS = THREE.RepeatWrapping;
	map.anisotropy = 8;
	return new THREE.MeshStandardMaterial({ map, bumpMap: map, bumpScale: 0.8, roughness: glaze ? 0.34 : 0.62 });
}

// Turned on a wheel: evenly divided and never perfectly round
function turned(outline: number[][], wobble = 0.008) {
	const path = new THREE.CatmullRomCurve3(outline.map(([x, y]) => new THREE.Vector3(x, y, 0)), false, 'centripetal');
	const geometry = lathe(path.getSpacedPoints(90).map(({ x, y }) => [Math.max(0, x), y]), 96);
	const { position } = geometry.attributes;
	for (let i = 0; i < position.count; i++) {
		const [x, y, z] = [position.getX(i), position.getY(i), position.getZ(i)];
		const out = 1 + Math.sin(Math.atan2(z, x) * 2 + y * 0.03) * wobble + Math.sin(y * 0.9) * 0.004;
		position.setXYZ(i, x * out, y, z * out);
	}
	geometry.computeVertexNormals();
	return geometry;
}

/** A cup without a handle. */
function cup(seed: number, glaze: string) {
	const outside = [[0, 5], [18, 5], [20, 0], [24, 0], [25, 6], [33, 13], [39, 27], [41.5, 46], [42, 66], [41.5, 70]];
	const inside = [[41.5, 70], [40, 71.2], [38.6, 69], [38.4, 46], [35.5, 28], [28, 15], [14, 10], [0, 9.5]];
	const cover = ceramic(seed, glaze);
	return group([turned(outside), cover], [turned(inside), new THREE.MeshStandardMaterial({ color: glaze, roughness: 0.3 })]);
}

/** A pipe that changes its width along the way. */
function pipe(points: number[][], radius: (t: number) => number) {
	const path = new THREE.CatmullRomCurve3(points.map(([x, y, z]) => new THREE.Vector3(x, y, z)), false, 'centripetal');
	const geometry = new THREE.TubeGeometry(path, 60, 1, 32);
	const { position, normal } = geometry.attributes;
	for (let i = 0; i < position.count; i++) {
		const more = radius(Math.floor(i / 33) / 60) - 1;
		position.setXYZ(i, position.getX(i) + normal.getX(i) * more, position.getY(i) + normal.getY(i) * more, position.getZ(i) + normal.getZ(i) * more);
	}
	geometry.computeVertexNormals();
	return geometry;
}

/** A kyusu, its handle sticks out at a right angle to the spout. */
function teapot() {
	const clay = ceramic(77);
	clay.side = THREE.DoubleSide;
	const body = [[0, 3], [34, 3], [36, 0], [41, 0], [44, 5], [60, 18], [68, 38], [64, 58], [49, 71], [39, 74.5], [37, 74.5]];
	const lid = [[38.5, 75], [38, 77.5], [30, 80], [14, 83], [7, 84.5], [6.5, 88], [10.5, 93], [10.5, 98], [6, 101], [0, 101.6]];
	return group(
		[turned(body), clay],
		[turned(lid, 0.004), clay],
		[pipe([[56, 36, 0], [72, 46, 0], [84, 62, 0], [95, 75, 0]], (t) => 14 - 8.5 * t ** 0.6), clay],
		[pipe([[0, 45, 58], [0, 50, 82], [0, 58, 116], [0, 63, 134]], (t) => 8.5 + 4.5 * t ** 1.5), clay],
		[new THREE.SphereGeometry(13, 32, 16, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 0.35, 1).rotateX(Math.PI / 2 - 0.27).translate(0, 63, 134), clay]
	);
}

/** The tea canister with its lid, two cups and a teapot. */
export async function atoItems(): Promise<Item[]> {
	const [map, response] = await Promise.all([new THREE.TextureLoader().loadAsync(copperUrl), fetch(radiiUrl)]);
	const radii = new Uint16Array(await response.arrayBuffer());
	map.colorSpace = THREE.SRGBColorSpace;
	map.wrapS = THREE.RepeatWrapping;
	map.anisotropy = 8;

	// A ring for each row, a bit closer to the middle if needed
	const rings = (rows: { row: number; y: number; less?: number; scale?: number }[]) => {
		const positions: number[] = [];
		const uvs: number[] = [];
		const index: number[] = [];
		rows.forEach(({ row, y, less = 0, scale = 1 }, i) => {
			for (let j = 0; j <= AROUND; j++) {
				const angle = (j / AROUND - 0.5) * Math.PI * 2;
				const radius = (radii[row * AROUND + (j % AROUND)] / 1000 - less) * scale;
				positions.push(Math.sin(angle) * radius, y, Math.cos(angle) * radius);
				uvs.push(j / AROUND, 1 - row / (ROWS - 1));
				if (!i || j === AROUND) continue;
				const a = (i - 1) * (AROUND + 1) + j;
				index.push(a, a + AROUND + 1, a + 1, a + 1, a + AROUND + 1, a + AROUND + 2);
			}
		});
		const geometry = new THREE.BufferGeometry();
		geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
		geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
		geometry.setIndex(index);
		geometry.computeVertexNormals();
		// Closes the seam, where the first and the last column meet
		const { normal } = geometry.attributes;
		const [first, last] = [new THREE.Vector3(), new THREE.Vector3()];
		for (let i = 0; i < rows.length; i++) {
			const a = i * (AROUND + 1);
			first.fromBufferAttribute(normal, a).add(last.fromBufferAttribute(normal, a + AROUND)).normalize();
			for (const n of [a, a + AROUND]) normal.setXYZ(n, first.x, first.y, first.z);
		}
		return geometry;
	};
	const wall = await soon(() => rings(Array.from({ length: ROWS }, (_, row) => ({ row, y: HEIGHT * (1 - row / (ROWS - 1)) }))));
	const edge = rings([{ row: 0, y: HEIGHT + 0.9, less: 0.9 }, { row: 0, y: HEIGHT }]);
	const top = rings([{ row: 0, y: HEIGHT + 0.9, scale: 0 }, { row: 0, y: HEIGHT + 0.9, less: 0.9 }]);
	const bottom = rings([{ row: ROWS - 1, y: 0 }, { row: ROWS - 1, y: 0, scale: 0 }]);

	const copper = new THREE.MeshStandardMaterial({ map, bumpMap: map, bumpScale: 1.5, roughness: 0.4, metalness: 0.75 });
	const sheet = new THREE.MeshStandardMaterial({ color: '#b9805c', roughness: 0.36, metalness: 0.75 });
	const canister = group([wall, copper], [edge, sheet], [top, sheet], [bottom, sheet]);
	// Turns around its middle
	canister.position.y = (-HEIGHT * SIZE) / 2;
	canister.scale.setScalar(SIZE);
	canister.rotation.y = 2.3;
	const object = new THREE.Group().add(canister);
	object.position.set(116, (HEIGHT * SIZE) / 2, -100);

	const place = (thing: THREE.Object3D, x: number, z: number, turn: number, awayX: number, awayZ: number): Item => {
		thing.position.set(x, 0, z);
		thing.rotation.y = turn;
		return { object: thing, away: new THREE.Vector2(awayX, awayZ).normalize() };
	};
	return [
		place(await soon(() => cup(5, '#c9c6a8')), 58, 116, 0.4, 0.2, 1),
		place(await soon(() => cup(31, '#8fa08c')), 158, 138, 2.1, 0.9, 0.8),
		place(await soon(() => teapot()), 206, 12, 2.98, 1, 0.1),
		{ object, away: new THREE.Vector2(0.4, 1).normalize(), profile: true }
	];
}
