import * as THREE from 'three';
import { group, type Item } from './contents';
import { foldingRule, glue, hammer, handsaw } from './tools';
import sheetUrl from './conversationpit.webp?url';

// Modeled after photos, half as big as the real ones, so that five of them fit
const SIZE = 0.53;
const RADIUS = 172;
const THICK = 21;
const HEIGHT = 440;

const RED = '#d23c46';
const YELLOW = '#f4cb1f';
const BLUE = '#c6d8ea';
const WOOD = '#dcb47c';
const INK = '#1d1d20';
// The tools would hide the stools in their real size
const TOOLS = 0.7;

// The same stools every time
function dice(seed: number) {
	return () => {
		seed = (seed * 16807) % 2147483647;
		return seed / 2147483647;
	};
}

function texture(width: number, height: number, draw: (ctx: CanvasRenderingContext2D) => void) {
	const source = document.createElement('canvas');
	source.width = width;
	source.height = height;
	draw(source.getContext('2d')!);
	const map = new THREE.CanvasTexture(source);
	map.colorSpace = THREE.SRGBColorSpace;
	map.wrapS = map.wrapT = THREE.RepeatWrapping;
	map.anisotropy = 8;
	return map;
}

// ── Seats ─────────────────────────────────────────────────────────────────

const PIXELS = 1024;
// The painted side is sharper
const SHARP = 1280;

interface Painting {
	/** Its place in the picture with all of them. */
	index: number;
	/** The edge has the color of the seat next to it, when it isn't given. */
	edge?: string;
	under: string;
	/** Where the ends of the legs are in the picture, from -1 to 1. */
	pegs: [number, number][];
}

// Painted by hand in the workshops, redrawn from a photo, which is too small for its own pixels
const paintings = {
	halves: { index: 0, under: BLUE, pegs: [[-0.49, -0.45], [0.46, -0.27], [-0.09, 0.57]] },
	star: { index: 1, edge: BLUE, under: RED, pegs: [[-0.63, 0.05], [0.26, -0.47], [0.3, 0.54]] },
	splash: { index: 2, edge: RED, under: RED, pegs: [[-0.47, -0.55], [0.57, -0.34], [-0.1, 0.41]] },
	branches: { index: 3, under: YELLOW, pegs: [[-0.38, -0.58], [0.46, 0.01], [-0.49, 0.39]] },
	hand: { index: 4, edge: YELLOW, under: YELLOW, pegs: [[-0.71, -0.02], [0.35, -0.57], [0.24, 0.57]] }
} satisfies Record<string, Painting>;

// The picture is turned by a quarter on the top of a cylinder
const place = ([x, y]: [number, number]) => new THREE.Vector3(-y, 0, x);

// The furrows of a brush, gray where the paint is flat
function furrows() {
	return texture(PIXELS, PIXELS, (ctx) => {
		const random = dice(5);
		ctx.fillStyle = '#808080';
		ctx.fillRect(0, 0, PIXELS, PIXELS);
		ctx.lineCap = 'round';
		for (let i = 0; i < 420; i++) {
			const length = 160 + random() * 380;
			const width = 26 + random() * 30;
			const bend = (random() - 0.5) * 60;
			ctx.save();
			ctx.translate(random() * PIXELS, random() * PIXELS);
			ctx.rotate(-0.35 + (random() - 0.5) * 1.5);
			for (let y = -width / 2; y < width / 2; y += 1.5 + random() * 2.5) {
				ctx.strokeStyle = `rgb(${random() > 0.5 ? '255 255 255' : '0 0 0'} / ${0.05 + random() * 0.2})`;
				ctx.lineWidth = 0.7 + random() * 1.6;
				// The bristles don't leave the wood at the same time
				ctx.beginPath();
				ctx.moveTo(-length / 2 + random() * 40, y);
				ctx.quadraticCurveTo(0, y + bend, length / 2 - random() * 60, y);
				ctx.stroke();
			}
			ctx.restore();
		}
	});
}

// Sprayed through a stencil, so its edges are soft and there is some dust around them
function stencil(ctx: CanvasRenderingContext2D, random: () => number) {
	ctx.textAlign = 'left';
	ctx.fillStyle = ctx.shadowColor = INK;
	const lines: [string, number][] = [['CONVERSATION PIT 2026', 26], ['A SOCIAL DESIGN', 38], ['STUDIO PROJECT', 40], ['THIS STOOL WAS', 40], ['MADE BY:', 68]];
	let y = -96;
	for (const [text, size] of lines) {
		ctx.font = `900 ${size}px "Arial Black", Arial, sans-serif`;
		y += size * 1.08;
		ctx.shadowBlur = 7;
		ctx.globalAlpha = 0.82;
		ctx.fillText(text, -168, y, 336);
	}
	ctx.shadowBlur = 0;
	for (let i = 0; i < 1500; i++) {
		ctx.globalAlpha = random() * 0.35;
		ctx.fillRect((random() + random() - 1) * 250, (random() + random() - 1) * 190, 1.5, 1.5);
	}
	ctx.globalAlpha = 1;
}

function seat(sheet: HTMLImageElement, brush: THREE.Texture, { index, edge, under, pegs }: Painting, seed: number) {
	const middle = PIXELS / 2;
	const relief = (ctx: CanvasRenderingContext2D, strength: number) => {
		ctx.globalCompositeOperation = 'soft-light';
		ctx.globalAlpha = strength;
		ctx.drawImage(brush.image as HTMLCanvasElement, 0, 0, ctx.canvas.width, ctx.canvas.height);
		ctx.globalCompositeOperation = 'source-over';
		ctx.globalAlpha = 1;
	};
	let rim = new Uint8ClampedArray();
	const top = texture(SHARP, SHARP, (ctx) => {
		const size = sheet.height;
		ctx.imageSmoothingQuality = 'high';
		ctx.drawImage(sheet, index * size, 0, size, size, 0, 0, SHARP, SHARP);
		rim = ctx.getImageData(0, 0, SHARP, SHARP).data;
		relief(ctx, 0.4);
	});
	const bottom = texture(PIXELS, PIXELS, (ctx) => {
		const random = dice(seed);
		ctx.fillStyle = WOOD;
		ctx.fillRect(0, 0, PIXELS, PIXELS);
		// Wide strokes, the wood stays visible between them at the edge
		ctx.strokeStyle = under;
		ctx.beginPath();
		ctx.arc(middle, middle, middle * 0.9, 0, Math.PI * 2);
		ctx.fillStyle = under;
		ctx.fill();
		for (let i = 0; i < 70; i++) {
			const angle = random() * Math.PI * 2;
			ctx.globalAlpha = 0.75;
			ctx.lineWidth = 18 + random() * 34;
			ctx.beginPath();
			ctx.arc(middle, middle, middle * (0.86 + random() * 0.1), angle, angle + 0.2 + random() * 0.5);
			ctx.stroke();
		}
		ctx.globalAlpha = 1;
		relief(ctx, 0.85);
		ctx.translate(middle, middle);
		stencil(ctx, random);
	});
	const layers = texture(PIXELS, 32, (ctx) => {
		const random = dice(seed + 7);
		for (let i = 0; i < 9; i++) {
			ctx.fillStyle = i % 2 ? '#a87a45' : '#e0bd88';
			ctx.fillRect(0, i * 3.6, PIXELS, 3.6);
		}
		let bare = 0;
		for (let x = 0; x < PIXELS; x += 2) {
			const angle = (x / PIXELS) * Math.PI * 2;
			const [px, py] = [Math.cos(angle), -Math.sin(angle)].map((at) => Math.round((SHARP / 2) * (1 + at * 0.93)));
			const pixel = (py * SHARP + px) * 4;
			ctx.fillStyle = edge ?? `rgb(${rim[pixel]} ${rim[pixel + 1]} ${rim[pixel + 2]})`;
			// The brush didn't get everywhere
			bare = Math.max(0, Math.min(12, bare + (random() - 0.55) * 5));
			ctx.fillRect(x, 0, 2, 32 - bare);
		}
	});
	const paint = (map: THREE.Texture) => new THREE.MeshStandardMaterial({ map, bumpMap: brush, bumpScale: 1.6, roughness: 0.58 });
	const mesh = new THREE.Mesh(new THREE.CylinderGeometry(RADIUS, RADIUS, THICK, 96), [
		new THREE.MeshStandardMaterial({ map: layers, roughness: 0.65 }),
		paint(top),
		paint(bottom)
	]);
	mesh.position.y = HEIGHT - THICK / 2;
	mesh.castShadow = mesh.receiveShadow = true;
	return { mesh, pegs: pegs.map((peg) => place(peg).multiplyScalar(RADIUS)) };
}

// ── Legs ──────────────────────────────────────────────────────────────────

function barks() {
	const bark = texture(128, 512, (ctx) => {
		const random = dice(11);
		ctx.fillStyle = '#5d5147';
		ctx.fillRect(0, 0, 128, 512);
		for (let i = 0; i < 1500; i++) {
			const shade = 48 + random() * 72;
			ctx.fillStyle = `rgb(${shade + 10} ${shade} ${shade - 9} / 0.5)`;
			ctx.fillRect(random() * 128, random() * 512, 1 + random() * 3, 4 + random() * 22);
		}
		for (let i = 0; i < 34; i++) {
			ctx.fillStyle = `rgb(150 132 108 / ${0.3 + random() * 0.4})`;
			ctx.fillRect(random() * 128, random() * 512, 6 + random() * 16, 2);
		}
	});
	const birch = texture(128, 512, (ctx) => {
		const random = dice(23);
		ctx.fillStyle = '#d9d0c2';
		ctx.fillRect(0, 0, 128, 512);
		for (let i = 0; i < 260; i++) {
			ctx.fillStyle = random() > 0.4 ? `rgb(240 236 226 / ${random() * 0.7})` : `rgb(176 150 122 / ${random() * 0.5})`;
			ctx.fillRect(random() * 128, random() * 512, 10 + random() * 50, 1 + random() * 5);
		}
		// The dark scars across the trunk
		for (let i = 0; i < 46; i++) {
			ctx.fillStyle = `rgb(42 36 32 / ${0.45 + random() * 0.5})`;
			ctx.fillRect(random() * 128, random() * 512, 6 + random() * 34, 1.5 + random() * 4);
		}
	});
	return [bark, birch].map((map) => new THREE.MeshStandardMaterial({ map, bumpMap: map, bumpScale: 2.5, roughness: 0.95 }));
}

const cut = new THREE.MeshStandardMaterial({ color: '#dfc08f', roughness: 0.85 });

// A crooked branch between two points, thicker at the knots and closed with the pale wood at the ends
function branch(points: THREE.Vector3[], from: number, to: number, random: () => number): [THREE.BufferGeometry, THREE.BufferGeometry] {
	const path = new THREE.CatmullRomCurve3(points);
	const [rings, around] = [60, 18];
	const geometry = new THREE.TubeGeometry(path, rings, 1, around);
	const { position, uv } = geometry.attributes;
	const knots = Array.from({ length: 4 }, () => [random(), random() * around, 0.12 + random() * 0.2]);
	const middle = new THREE.Vector3();
	const point = new THREE.Vector3();
	const phase = random() * 9;
	for (let i = 0; i <= rings; i++) {
		const along = i / rings;
		path.getPointAt(along, middle);
		for (let j = 0; j <= around; j++) {
			const n = i * (around + 1) + j;
			let radius = THREE.MathUtils.lerp(from, to, along) * (1 + 0.05 * Math.sin(along * 17 + phase) + 0.04 * Math.sin(((j % around) / around) * Math.PI * 4 + along * 5));
			for (const [at, side, size] of knots) {
				const turn = Math.cos((((j % around) - side) / around) * Math.PI * 2);
				radius *= 1 + size * Math.exp(-(((along - at) / 0.03) ** 2)) * (0.6 + 0.4 * turn);
			}
			point.fromBufferAttribute(position, n).sub(middle).multiplyScalar(radius).add(middle);
			position.setXYZ(n, point.x, point.y, point.z);
			uv.setXY(n, j / around, along * path.getLength() * 0.0024 + phase);
		}
	}
	geometry.computeVertexNormals();
	const end = new THREE.CircleGeometry(to * 0.97, around);
	const direction = path.getTangentAt(1);
	end.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), direction));
	end.translate(...path.getPointAt(1).addScaledVector(direction, 0.4).toArray());
	return [geometry, end];
}

function legs(materials: THREE.Material[], kinds: number[], pegs: THREE.Vector3[], seed: number) {
	const random = dice(seed);
	const parts: [THREE.BufferGeometry, THREE.Material][] = [];
	pegs.forEach((hole, i) => {
		const out = hole.clone().normalize();
		const from = hole.length();
		const off = () => (random() - 0.5) * 34;
		const spread = 130 + random() * 18;
		const top = HEIGHT - THICK;
		const at = (down: number) => out.clone().multiplyScalar(THREE.MathUtils.lerp(from, spread, down)).setY(top * (1 - down));
		const points = [at(0.045), at(0.3), at(0.55), at(0.8), at(1)];
		for (const point of points.slice(1, 4)) point.add(new THREE.Vector3(off(), 0, off()));
		const thick = 16 + random() * 4;
		const [wood, foot] = branch(points, thick, thick * (0.8 + random() * 0.35), random);
		// Carved to fit into the hole
		const peg = new THREE.CylinderGeometry(12, 12, 26, 20).translate(hole.x, top - 11, hole.z);
		parts.push([wood, materials[kinds[i]]], [foot, cut], [peg, cut]);
		if (random() < 0.45) return;
		// Where a twig was cut off
		const knot = points[2];
		const side = new THREE.Vector3(off(), 24 + random() * 20, off()).add(out.clone().multiplyScalar(20)).normalize();
		const tip = knot.clone().addScaledVector(side, 44 + random() * 26);
		const [twig, end] = branch([knot, knot.clone().lerp(tip, 0.5).add(new THREE.Vector3(3, 0, 3)), tip], thick * 0.62, thick * 0.45, random);
		parts.push([twig, materials[kinds[i]]], [end, cut]);
	});
	return group(...parts);
}

/** Five stools of the workshops, their legs are branches and each seat is painted differently. The tools lie across under the ones at the back. */
export async function conversationpitItems(): Promise<Item[]> {
	const sheet = await new THREE.ImageLoader().loadAsync(sheetUrl);
	const brush = furrows();
	// It is a height, not a color
	brush.colorSpace = THREE.NoColorSpace;
	const materials = barks();
	const stool = (painting: Painting, kinds: number[], seed: number, at: [number, number], turn: [number, number, number]) => {
		const { mesh, pegs } = seat(sheet, brush, painting, seed);
		const object = legs(materials, kinds, pegs, seed);
		object.add(mesh);
		object.scale.setScalar(SIZE);
		object.rotation.set(...turn);
		// Turns around its middle, otherwise the seat would swing through the wall
		const bounds = new THREE.Box3().setFromObject(object, true);
		const middle = bounds.getCenter(new THREE.Vector3());
		object.position.copy(middle).negate();
		const whole = new THREE.Group().add(object);
		whole.position.set(at[0], middle.y - bounds.min.y, at[1]);
		return whole;
	};
	const tool = (object: THREE.Object3D, at: [number, number, number], turn = 0) => {
		object.scale.setScalar(TOOLS);
		object.position.set(...at);
		object.rotation.y = turn;
		return object;
	};
	const { halves, star, splash, branches, hand } = paintings;
	// Whatever is on top goes first, the tools lie under the seats
	const items: [THREE.Object3D, number, number, number?][] = [
		[stool(splash, [1, 0, 1], 93, [186, -84], [0, 2.95, 0]), 1, -0.4],
		[stool(branches, [0, 0, 0], 71, [-186, -84], [0, 1.32, 0]), -1, -0.4],
		[stool(halves, [1, 0, 0], 29, [0, -84], [0, 4.63, 0]), -0.1, -1],
		[stool(hand, [0, 1, 0], 57, [-150, 87], [Math.PI, 0.7, 0]), -0.8, 0.8],
		[stool(star, [0, 0, 1], 41, [150, 83], [0.12, 0, Math.PI / 2 - 0.12]), 0.8, 0.8],
		[tool(glue(), [-56, 1, 8]), -1, 0.1, 0.12],
		[tool(foldingRule(), [176, 1.2, -96], Math.PI), 0, 1],
		[tool(hammer(), [-128, 2.3, -32], Math.PI / 2), -0.6, 1],
		[tool(handsaw(), [-88, 0.3, -96], Math.PI), 0.5, 1]
	];
	return items.map(([object, x, z, wait]) => ({ object, away: new THREE.Vector2(x, z).normalize(), wait }));
}
