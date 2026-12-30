import * as THREE from 'three';
import { group, type Item } from './contents';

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

// Everything on them is drawn around the middle, the edge is at 256
type Draw = (ctx: CanvasRenderingContext2D, random: () => number) => void;

function blob(ctx: CanvasRenderingContext2D, color: string, points: number[][]) {
	ctx.fillStyle = color;
	ctx.beginPath();
	points.forEach(([x, y], i) => {
		const [nx, ny] = points[(i + 1) % points.length];
		if (!i) ctx.moveTo((x + nx) / 2, (y + ny) / 2);
		const [ax, ay] = points[(i + 2) % points.length];
		ctx.quadraticCurveTo(nx, ny, (nx + ax) / 2, (ny + ay) / 2);
	});
	ctx.fill();
}

function star(ctx: CanvasRenderingContext2D, color: string, outer: number, inner: number, line = 0) {
	ctx.beginPath();
	for (let i = 0; i < 16; i++) {
		const angle = (i / 16) * Math.PI * 2 + 0.2;
		const reach = i % 2 ? inner : outer;
		ctx.lineTo(Math.cos(angle) * reach, Math.sin(angle) * reach);
	}
	ctx.closePath();
	ctx.lineWidth = line;
	ctx.strokeStyle = ctx.fillStyle = color;
	if (line) ctx.stroke();
	else ctx.fill();
}

// Paint that was dripped from above
function drip(ctx: CanvasRenderingContext2D, random: () => number, color: string, count: number, spread: number) {
	ctx.strokeStyle = ctx.fillStyle = color;
	ctx.lineCap = 'round';
	for (let i = 0; i < count; i++) {
		const angle = random() * Math.PI * 2;
		const away = Math.sqrt(random()) * spread;
		let [x, y] = [Math.cos(angle) * away, Math.sin(angle) * away];
		let turn = random() * Math.PI * 2;
		ctx.lineWidth = 0.8 + random() * 2.2;
		ctx.beginPath();
		ctx.moveTo(x, y);
		for (let s = 0; s < 5; s++) {
			turn += (random() - 0.5) * 0.9;
			x += Math.cos(turn) * (8 + random() * 16);
			y += Math.sin(turn) * (8 + random() * 16);
			ctx.lineTo(x, y);
		}
		ctx.stroke();
		ctx.beginPath();
		ctx.arc(x, y, 1 + random() * 3, 0, Math.PI * 2);
		ctx.fill();
	}
}

const stencil: Draw = (ctx) => {
	ctx.fillStyle = INK;
	ctx.textAlign = 'left';
	const lines: [string, number][] = [['CONVERSATION PIT 2026', 13], ['A SOCIAL DESIGN', 19], ['STUDIO PROJECT', 20], ['THIS STOOL WAS', 20], ['MADE BY:', 34]];
	let y = -48;
	for (const [text, size] of lines) {
		ctx.font = `900 ${size}px "Arial Black", Arial, sans-serif`;
		y += size * 1.08;
		ctx.fillText(text, -84, y, 168);
	}
};

const starry: Draw = (ctx) => {
	star(ctx, YELLOW, 170, 104, 10);
	star(ctx, YELLOW, 112, 54);
};

const halves: Draw = (ctx) => {
	ctx.fillStyle = RED;
	ctx.beginPath();
	ctx.arc(0, 0, 260, Math.PI + 0.12, 0.12);
	ctx.fill();
	ctx.lineWidth = 34;
	ctx.strokeStyle = BLUE;
	ctx.beginPath();
	ctx.arc(20, -108, 48, -1.2, 2.5);
	ctx.stroke();
	ctx.fillStyle = RED;
	for (let i = 0; i <= 8; i++) {
		const angle = (i / 8) * Math.PI * 2;
		ctx.beginPath();
		if (i === 8) ctx.arc(20, 116, 34, 0, Math.PI * 2);
		else ctx.ellipse(20 + Math.cos(angle) * 72, 116 + Math.sin(angle) * 72, 19, 11, angle, 0, Math.PI * 2);
		ctx.fill();
	}
};

const branches: Draw = (ctx) => {
	blob(ctx, BLUE, [[-210, -40], [-120, -100], [-30, -60], [-50, 20], [-130, 60], [-200, 40]]);
	blob(ctx, BLUE, [[60, 50], [150, 20], [220, 70], [160, 150], [70, 140]]);
	blob(ctx, WOOD, [[20, -200], [120, -180], [150, -110], [70, -90], [10, -130]]);
	ctx.strokeStyle = RED;
	ctx.lineCap = 'round';
	ctx.lineWidth = 38;
	for (const [x, y, bx, by, ex, ey] of [[-20, 10, 40, 120, -30, 270], [-20, 10, -120, -110, -260, -90], [-20, 10, 90, -60, 260, -70], [90, -48, 90, -140, 0, -260]]) {
		ctx.beginPath();
		ctx.moveTo(x, y);
		ctx.quadraticCurveTo(bx, by, ex, ey);
		ctx.stroke();
	}
};

const splashed: Draw = (ctx, random) => {
	drip(ctx, random, YELLOW, 190, 165);
	drip(ctx, random, BLUE, 26, 120);
};

const pegsAt = [0, 1, 2].map((i) => (i / 3) * Math.PI * 2 + 0.5);
// So far from the middle the legs are put through the seat
const PEG = 112;

function seat(color: string, edge: string | undefined, draw: Draw, seed: number) {
	const face = (paint: string, art: Draw, side: number) =>
		texture(512, 512, (ctx) => {
			const random = dice(seed);
			ctx.fillStyle = paint;
			ctx.fillRect(0, 0, 512, 512);
			ctx.translate(256, 256);
			art(ctx, random);
			// The wedged ends of the legs
			for (const angle of side > 0 ? pegsAt : []) {
				ctx.save();
				ctx.translate((Math.cos(angle) * PEG * 256) / RADIUS, (Math.sin(angle) * PEG * 256) / RADIUS);
				ctx.rotate(angle * 3);
				ctx.fillStyle = '#b98d55';
				ctx.beginPath();
				ctx.arc(0, 0, 17, 0, Math.PI * 2);
				ctx.fill();
				ctx.fillStyle = '#e6c793';
				ctx.beginPath();
				ctx.arc(0, 0, 15, 0, Math.PI * 2);
				ctx.fill();
				ctx.fillStyle = '#8d6535';
				ctx.fillRect(-15, -2, 30, 4);
				ctx.restore();
			}
			// Worn paint and dust
			for (let i = 0; i < 500; i++) {
				ctx.fillStyle = `rgb(${random() > 0.5 ? '255 255 255' : '60 40 20'} / ${random() * 0.12})`;
				ctx.fillRect(random() * 512 - 256, random() * 512 - 256, 1 + random() * 3, 1 + random() * 3);
			}
		});
	const layers = texture(512, 32, (ctx) => {
		const random = dice(seed + 7);
		for (let i = 0; i < 9; i++) {
			ctx.fillStyle = i % 2 ? '#a87a45' : '#e0bd88';
			ctx.fillRect(0, i * 3.6, 512, 3.6);
		}
		if (!edge) return;
		ctx.fillStyle = edge;
		// Not painted everywhere
		for (let x = 0; x < 512; x += 4) ctx.fillRect(x, 0, 4, 32 - (random() > 0.86 ? random() * 12 : 0));
	});
	const material = (map: THREE.Texture) => new THREE.MeshStandardMaterial({ map, roughness: 0.62 });
	const mesh = new THREE.Mesh(new THREE.CylinderGeometry(RADIUS, RADIUS, THICK, 96), [
		material(layers),
		material(face(color, draw, 1)),
		material(face(edge ?? YELLOW, stencil, -1))
	]);
	mesh.position.y = HEIGHT - THICK / 2;
	mesh.castShadow = mesh.receiveShadow = true;
	return mesh;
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

function legs(materials: THREE.Material[], kinds: number[], seed: number) {
	const random = dice(seed);
	const parts: [THREE.BufferGeometry, THREE.Material][] = [];
	pegsAt.forEach((angle, i) => {
		const out = new THREE.Vector3(Math.cos(angle), 0, Math.sin(angle));
		const off = () => (random() - 0.5) * 34;
		const spread = 130 + random() * 18;
		const top = HEIGHT - THICK;
		const at = (down: number) => out.clone().multiplyScalar(THREE.MathUtils.lerp(PEG, spread, down)).setY(top * (1 - down));
		const points = [at(0.045), at(0.3), at(0.55), at(0.8), at(1)];
		for (const point of points.slice(1, 4)) point.add(new THREE.Vector3(off(), 0, off()));
		const thick = 16 + random() * 4;
		const [wood, foot] = branch(points, thick, thick * (0.8 + random() * 0.35), random);
		// Carved to fit into the hole
		const peg = new THREE.CylinderGeometry(12, 12, 26, 20).translate(out.x * PEG, top - 11, out.z * PEG);
		parts.push([wood, materials[kinds[i]]], [foot, cut], [peg, cut]);
		if (random() < 0.45) return;
		// Where a twig was cut off
		const from = points[2];
		const side = new THREE.Vector3(off(), 24 + random() * 20, off()).add(out.clone().multiplyScalar(20)).normalize();
		const tip = from.clone().addScaledVector(side, 44 + random() * 26);
		const [twig, end] = branch([from, from.clone().lerp(tip, 0.5).add(new THREE.Vector3(3, 0, 3)), tip], thick * 0.62, thick * 0.45, random);
		parts.push([twig, materials[kinds[i]]], [end, cut]);
	});
	return group(...parts);
}

/** Five stools of the workshops, their legs are branches and each seat is painted differently. */
export function conversationpitItems(): Item[] {
	const materials = barks();
	const stool = (color: string, edge: string | undefined, draw: Draw, kinds: number[], seed: number, at: [number, number], turn: [number, number, number]) => {
		const object = legs(materials, kinds, seed);
		object.add(seat(color, edge, draw, seed));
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
	const items: [THREE.Object3D, number, number][] = [
		[stool(RED, BLUE, starry, [0, 0, 1], 41, [150, 83], [0.12, 0, Math.PI / 2 - 0.12]), 0.8, 0.8],
		[stool(YELLOW, undefined, splashed, [0, 1, 0], 57, [-150, 87], [Math.PI, 0.7, 0]), -0.8, 0.8],
		[stool(RED, undefined, splashed, [1, 0, 1], 93, [186, -84], [0, 1.9, 0]), 1, -0.4],
		[stool(YELLOW, YELLOW, branches, [0, 0, 0], 71, [-186, -84], [0, 0.3, 0]), -1, -0.4],
		[stool(BLUE, BLUE, halves, [1, 0, 0], 29, [0, -84], [0, -0.35, 0]), -0.1, -1]
	];
	return items.map(([object, x, z]) => ({ object, away: new THREE.Vector2(x, z).normalize() }));
}
