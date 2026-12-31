import * as THREE from 'three';
import type { Item } from './contents';
import { nextFrame, rest } from './soon';

// Modeled after photos, both bodies are much smaller than in real life
const RINGS = 260;
const AROUND = 220;

const smooth = (value: number, from: number, to: number) => {
	const t = Math.min(1, Math.max(0, (value - from) / (to - from)));
	return t * t * (3 - 2 * t);
};

interface Shape {
	length: number;
	/** Half of the width and height along the body, from the first end to the second. */
	width: number[];
	height: number[];
	/** Where the ribs begin and end, how many there are and how far they stick out. */
	ribs: { from: number; to: number; count: number; depth: number };
	/** Where the fabric is pulled to a point: along the body, around it in degrees and how far. */
	points: [along: number, around: number, reach: number][];
	/** How far the corners at both ends stick out and how much the body is bent sideways. */
	corner: number;
	bend: number;
}

function curve(values: number[]) {
	const points = values.map((value, i) => new THREE.Vector3(i / (values.length - 1), value, 0));
	const spline = new THREE.CatmullRomCurve3(points);
	// Asked for the same places again and again
	const known = new Map<number, number>();
	return (at: number) => {
		if (!known.has(at)) known.set(at, spline.getPoint(at).y);
		return known.get(at)!;
	};
}

// Two halves of fabric, sewn together along both sides and flat at the ends like a pillow
async function body({ length, width, height, ribs, points, corner, bend }: Shape) {
	const [wide, high] = [curve(width), curve(height)];
	const at = (along: number, around: number) => {
		const end = Math.min(along, 1 - along);
		const [c, s] = [Math.cos(around), Math.sin(around)];
		// Blown up in the middle and closing towards the seam at the end
		const closing = Math.min(1, end / 0.17);
		const swell = (1 - (1 - closing) ** 2) ** 0.42;
		// Almost a rounded box in the middle, a lens with sharp sides at the ends
		const lens = 1 - smooth(end, 0, 0.16);
		const square = 0.8 + 0.5 * lens;
		let z = Math.sign(c) * Math.abs(c) ** (0.8 + 0.2 * lens) * wide(along);
		let y = Math.sign(s) * Math.abs(s) ** square * high(along) * swell;
		// The fabric hangs between the ribs, so they are sharp outside and round inside
		const place = ((along - ribs.from) / (ribs.to - ribs.from)) * ribs.count;
		const crest = 1 - Math.abs(Math.sin(Math.PI * place)) ** 0.62;
		// They are strongest along the four edges and fade out at the sides
		const edge = Math.exp(-(((Math.abs(s) - 0.72) / 0.3) ** 2));
		const fade = smooth(along, ribs.from - 0.02, ribs.from + 0.05) * (1 - smooth(along, ribs.to - 0.14, ribs.to));
		let out = ribs.depth * (crest - 0.2) * fade * (0.22 + 0.78 * edge);
		for (const [where, turn, reach] of points) {
			const apart = Math.atan2(Math.sin(around - turn * (Math.PI / 180)), Math.cos(around - turn * (Math.PI / 180)));
			const away = Math.hypot((along - where) * length, apart * high(where) * 1.1) / high(where);
			out += reach * Math.exp(-Math.sqrt(away * away + 0.012) * 2.6);
		}
		const size = Math.hypot(z, y) || 1;
		z += (z / size) * out;
		y += (y / size) * out * swell;
		// The corners at the ends are pulled outwards, the seam between them is hollow
		const pull = corner * Math.abs(c) ** 2 * Math.exp(-end * 13);
		z += Math.sign(c) * pull * 0.35;
		// Small folds that run from the seam at the end into the body
		y += Math.sign(s) * 0.08 * high(along) * Math.cos(c * 11) * Math.exp(-c * c * 5) * Math.sin(Math.PI * smooth(end, 0, 0.13)) * Math.abs(s);
		const x = (along - 0.5) * length + Math.sign(along - 0.5) * pull;
		return new THREE.Vector3(x, y, z + bend * (1 - (2 * along - 1) ** 2));
	};

	const positions: number[] = [];
	const uvs: number[] = [];
	const index: number[] = [];
	for (let i = 0; i <= RINGS; i++) {
		await rest();
		// Closer together at the ends
		const along = 0.5 - 0.5 * Math.cos((Math.PI * i) / RINGS);
		for (let j = 0; j <= AROUND; j++) {
			positions.push(...at(along, (j / AROUND) * Math.PI * 2));
			uvs.push((along * length) / 40, (j / AROUND) * 12);
			if (i === RINGS || j === AROUND) continue;
			const a = i * (AROUND + 1) + j;
			index.push(a, a + 1, a + AROUND + 1, a + 1, a + AROUND + 2, a + AROUND + 1);
		}
	}
	await nextFrame();
	const geometry = new THREE.BufferGeometry();
	geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
	geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
	geometry.setIndex(index);
	geometry.computeVertexNormals();

	await nextFrame();
	// Along one side, across the end, back along the other side and across the other end
	const seam = [0, 1, 2, 3].flatMap((side) =>
		Array.from({ length: 100 }, (_, i) => {
			const step = i / 100;
			if (side % 2) return at(side === 1 ? 1 : 0, Math.PI * (side === 1 ? step : 1 - step));
			return at(side ? 1 - step : step, side ? Math.PI : 0);
		})
	);
	const thread = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(seam, true), 800, 0.45, 5, true);
	geometry.computeBoundingBox();
	return { geometry, thread, at, bottom: geometry.boundingBox!.min.y };
}

// The fine threads of the fabric
function weave() {
	const source = document.createElement('canvas');
	source.width = source.height = 128;
	const ctx = source.getContext('2d')!;
	for (let y = 0; y < 64; y++) {
		for (let x = 0; x < 64; x++) {
			const shade = (x + y) % 2 ? 150 : 105;
			ctx.fillStyle = `rgb(${shade} ${shade} ${shade})`;
			ctx.fillRect(x * 2, y * 2, 2, 2);
		}
	}
	const map = new THREE.CanvasTexture(source);
	map.wrapS = map.wrapT = THREE.RepeatWrapping;
	map.anisotropy = 4;
	return map;
}

function tag() {
	const source = document.createElement('canvas');
	source.width = 360;
	source.height = 270;
	const ctx = source.getContext('2d')!;
	ctx.fillStyle = '#ffffff';
	ctx.fillRect(0, 0, 360, 270);
	ctx.fillStyle = '#26262a';
	ctx.textAlign = 'center';
	const lines = ['CORPUS CLIMATIS', '~ Human made ~', '', 'The ruling class performs', 'its theatre of good intentions.', 'Speech without action.', 'Looking away is a luxury.'];
	lines.forEach((line, i) => {
		ctx.font = `${i === 1 ? 'italic ' : ''}${i ? 22 : 25}px Georgia, serif`;
		ctx.fillText(line, 180, 48 + i * 31);
	});
	const map = new THREE.CanvasTexture(source);
	map.colorSpace = THREE.SRGBColorSpace;
	map.anisotropy = 8;
	const paper = new THREE.MeshStandardMaterial({ map, roughness: 0.9, side: THREE.DoubleSide });
	const mesh = new THREE.Mesh(new THREE.PlaneGeometry(32, 24).translate(0, -12, 0), paper);
	mesh.castShadow = true;
	return mesh;
}

async function sewn(shape: Shape, color: string, bumpMap: THREE.Texture) {
	const { geometry, thread, at, bottom } = await body(shape);
	const fabric = new THREE.MeshPhysicalMaterial({
		color,
		bumpMap,
		bumpScale: 0.25,
		roughness: 0.52,
		sheen: 0.5,
		sheenRoughness: 0.4,
		sheenColor: new THREE.Color('#dfe0ff'),
		side: THREE.DoubleSide
	});
	const cloth = new THREE.Mesh(geometry, fabric);
	cloth.castShadow = cloth.receiveShadow = true;
	const line = new THREE.Mesh(thread, new THREE.MeshStandardMaterial({ color: new THREE.Color(color).multiplyScalar(0.62), roughness: 0.9 }));
	return { object: new THREE.Group().add(cloth, line), at, bottom };
}

/** The two inflated bodies, the small gray one lies in front of the white one. */
export async function corpusclimatisItems(): Promise<Item[]> {
	const bumpMap = weave();
	const white = await sewn(
		{
			length: 430,
			width: [62, 84, 92, 90, 84, 72, 60, 62, 62],
			height: [72, 80, 84, 82, 76, 64, 52, 60, 62],
			ribs: { from: 0.13, to: 0.68, count: 9, depth: 15 },
			points: [[0.12, 90, 34], [0.13, -90, 16], [0.84, 58, 30], [0.86, 122, 30], [0.86, -58, 24], [0.86, -122, 24]],
			corner: 13,
			bend: 14
		},
		'#d9d9e6',
		bumpMap
	);
	const gray = await sewn(
		{
			length: 170,
			width: [32, 37, 38, 37, 34, 32, 32],
			height: [30, 34, 35, 34, 31, 30, 30],
			ribs: { from: 0.16, to: 0.86, count: 7, depth: 7 },
			points: [[0.14, 90, 9], [0.86, 60, 11], [0.86, 120, 11], [0.86, -90, 9]],
			corner: 6,
			bend: 12
		},
		'#8fa0aa',
		bumpMap
	);
	const paper = tag();
	paper.position.copy(white.at(0, 0.5));
	paper.rotation.set(-0.25, -0.75, -0.1);
	white.object.add(paper);

	white.object.position.set(0, -white.bottom, -38);
	white.object.rotation.y = 0.14;
	gray.object.position.set(118, -gray.bottom, 112);
	gray.object.rotation.y = -0.16;
	return [
		{ object: gray.object, away: new THREE.Vector2(0.6, 0.8) },
		{ object: white.object, away: new THREE.Vector2(-1, -0.2) }
	];
}
