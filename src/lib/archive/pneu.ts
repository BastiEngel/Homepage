import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { group, lathe, metal, plain, type Item } from './contents';
import { glass } from './myzelfusion';

// Modeled after photos, their real size is estimated
const BASE = { at: new THREE.Vector3(160, 0, -25), radius: 98, height: 70 };
const CONTROL = { at: new THREE.Vector3(-166, 0, -30), turn: 0.42, width: 118, height: 80, depth: 100 };

const white = plain('#d9d7d1', 0.7);
const dark = plain('#232426', 0.6);

// ── Arm ───────────────────────────────────────────────────────────────────

const SEGMENTS = 8;
const LENGTH = 330;
// How far the tip is bent, in radians
const BEND = 1.42;
// Half the width of the film at the notches and between them
const NOTCH = 19;
const WIDE = 43;

// The welded seam along the edge and the creases of the film
function film(bump: boolean) {
	const source = document.createElement('canvas');
	source.width = 256;
	source.height = 1024;
	const ctx = source.getContext('2d')!;
	ctx.fillStyle = bump ? '#808080' : '#191d27';
	ctx.fillRect(0, 0, 256, 1024);
	let seed = 9;
	const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
	for (let i = 0; i < 260; i++) {
		const [x, y] = [random() * 256, random() * 1024];
		ctx.strokeStyle = `rgb(${random() > 0.5 ? '255 255 255' : '0 0 0'} / ${random() * (bump ? 0.3 : 0.05)})`;
		ctx.lineWidth = 1 + random() * 4;
		ctx.beginPath();
		ctx.moveTo(x, y);
		ctx.quadraticCurveTo(x + (random() - 0.5) * 60, y + (random() - 0.5) * 60, x + (random() - 0.5) * 90, y + (random() - 0.5) * 110);
		ctx.stroke();
	}
	ctx.fillStyle = bump ? '#303030' : '#39404f';
	for (const x of [18, 235]) ctx.fillRect(x, 0, 3, 1024);
	const map = new THREE.CanvasTexture(source);
	if (!bump) map.colorSpace = THREE.SRGBColorSpace;
	map.wrapT = THREE.RepeatWrapping;
	map.anisotropy = 8;
	return map;
}

// Four films are welded together at their edges, so there are four fins with an air chamber between each two of them
function arm() {
	const steps = [0, 0.08, 0.16, 0.25, 0.34, 0.42, 0.5, 0.58, 0.66, 0.75, 0.84, 0.92, 1];
	const rows: { along: number; wide: number; puff: number; segment: number; end: number }[] = [];
	for (let segment = 0; segment < SEGMENTS; segment++) {
		const last = segment === SEGMENTS - 1;
		for (const step of steps) {
			if (step === 0 && segment) continue;
			// Cut off straight at both ends, notched everywhere else
			const open = segment === 0 ? 1 : Math.min(1, step / 0.16);
			const close = last ? 1 : Math.min(1, (1 - step) / 0.16);
			rows.push({
				along: ((segment + step) / SEGMENTS) * LENGTH,
				wide: NOTCH + (WIDE - segment * 0.7 - NOTCH) * Math.min(open, close),
				puff: Math.sin(step * Math.PI),
				segment,
				end: last ? step : 0
			});
		}
	}

	const positions: number[] = [];
	const uvs: number[] = [];
	const index: number[] = [];
	const point = new THREE.Vector3();
	const curve = BEND / LENGTH;
	for (let side = 0; side < 4; side++) {
		const first = positions.length / 3;
		let across = 0;
		for (const { along, wide, puff, segment, end } of rows) {
			// The film is welded flat at the tip
			const core = (12.5 + puff * 5 + Math.sin(along * 0.31 + side * 2) * 1.6) * (1 - 0.75 * end ** 3);
			const outline: [number, number, number, number][] = [];
			for (const to of [1, -1]) {
				const fin = to > 0 ? side : (side + 1) % 4;
				const angle = 0.3 + (fin * Math.PI) / 2 + Math.sin(along * 0.021) * 0.1;
				const crease = Math.sin(along * 0.23 + fin * 1.7) * 0.9;
				// Cut by hand
				const edge = wide + Math.sin(segment * 5.1 + fin * 3.3) * 0.12 * (wide - NOTCH) + Math.sin(along * 0.4 + fin) * 0.5;
				const radii: [number, number, number][] = [
					[edge, 0.3, 0],
					[edge - (edge - core) * 0.14, 0.5, 0.08],
					[edge - (edge - core) * 0.5, 1.8 + crease * 1.8, 0.22],
					[core + 2, 3.6 + puff + crease, 0.36]
				];
				const part = radii.map(([radius, off, u]): [number, number, number, number] => {
					// The fins aren't completely flat
					const loose = Math.max(0, radius - core) / WIDE;
					const wave = Math.sin(segment * 2.3 + fin * 1.9) * 7 * loose * loose;
					const flap = off * to + wave;
					return [
						Math.cos(angle) * radius - Math.sin(angle) * flap,
						Math.sin(angle) * radius + Math.cos(angle) * flap,
						to > 0 ? u : 1 - u,
						// The corners stick out at the tip
						loose * end * 26
					];
				});
				if (to > 0) outline.push(...part, ...[0.3, 0.5, 0.7].map((turn): [number, number, number, number] => {
					const at = angle + (turn * Math.PI) / 2;
					return [Math.cos(at) * core, Math.sin(at) * core, turn, 0];
				}));
				else outline.push(...part.reverse());
			}
			across = outline.length;
			for (const [inwards, z, u, forward] of outline) {
				const bend = along * curve;
				point.set(
					-(1 - Math.cos(bend)) / curve - Math.cos(bend) * inwards - Math.sin(bend) * forward,
					Math.sin(bend) / curve - Math.sin(bend) * inwards + Math.cos(bend) * forward,
					z
				);
				positions.push(point.x, point.y, point.z);
				uvs.push(u, along / 160 + side * 0.27);
			}
		}
		for (let i = 0; i < rows.length - 1; i++) {
			for (let j = 0; j < across - 1; j++) {
				const a = first + i * across + j;
				index.push(a, a + across, a + 1, a + 1, a + across, a + across + 1);
			}
		}
	}
	const geometry = new THREE.BufferGeometry();
	geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
	geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
	geometry.setIndex(index);
	geometry.computeVertexNormals();
	const material = new THREE.MeshStandardMaterial({ map: film(false), bumpMap: film(true), bumpScale: 2.2, roughness: 0.6, side: THREE.DoubleSide });
	return group([geometry, material]);
}

// ── Lever ─────────────────────────────────────────────────────────────────

// The handle of a screwdriver
function handle() {
	const outline = [
		[0, 0], [6.5, 0], [7.5, 2], [6.6, 4], [8.6, 5.5], [9.2, 8], [8.4, 11], [7.2, 15], [7.4, 22], [8.6, 32], [9.4, 41], [8.8, 48],
		[8.4, 54], [10, 60], [13.6, 68], [14, 72], [13.4, 82], [12.4, 94], [11.4, 104], [10, 110], [7, 114], [3.5, 115.6], [0, 116]
	];
	const geometry = lathe(new THREE.CatmullRomCurve3(outline.map(([x, y]) => new THREE.Vector3(x, y, 0)), false, 'centripetal').getPoints(110).map(({ x, y }) => [Math.max(0, x), y]), 72);
	const { position } = geometry.attributes;
	const { smoothstep } = THREE.MathUtils;
	for (let i = 0; i < position.count; i++) {
		const [x, y, z] = [position.getX(i), position.getY(i), position.getZ(i)];
		const groove = Math.max(0, Math.cos(Math.atan2(z, x) * 6)) ** 2;
		const long = smoothstep(y, 58, 72) * (1 - smoothstep(y, 98, 108)) * 0.2 + smoothstep(y, 14, 22) * (1 - smoothstep(y, 40, 50)) * 0.13;
		const radius = 1 - groove * long;
		position.setXYZ(i, x * radius, y, z * radius);
	}
	geometry.computeVertexNormals();
	return geometry;
}

function control() {
	const { width, height, depth, at, turn } = CONTROL;
	// Two halves on top of each other
	const half = (y: number) => new THREE.BoxGeometry(width, height / 2 - 0.5, depth).translate(0, y, 0);
	const ball = height - 19;
	const box = group(
		[half(height * 0.25), white],
		[half(height * 0.75), white],
		[new THREE.BoxGeometry(width - 1.5, 2, depth - 1.5).translate(0, height / 2, 0), dark],
		[new THREE.TorusGeometry(17.4, 0.9, 10, 48).rotateX(Math.PI / 2).translate(0, height, 0), dark]
	);
	const steel = new THREE.MeshStandardMaterial({ color: '#6d6f73', roughness: 0.42, metalness: 0.75 });
	const lever = group(
		[new THREE.SphereGeometry(25.5, 40, 28), steel],
		[new THREE.CylinderGeometry(4, 4, 100, 24).translate(0, 50, 0), metal],
		[handle().translate(0, 94, 0), plain('#d3161b', 0.24)]
	);
	lever.position.y = ball;
	// Pushed to where the arm bends, in spite of the turned box
	lever.quaternion.setFromAxisAngle(new THREE.Vector3(0, 0, 1).applyAxisAngle(new THREE.Vector3(0, 1, 0), -turn), 0.5);
	box.add(lever);
	box.position.copy(at);
	box.rotation.y = turn;
	return box;
}

// ── Tubes ─────────────────────────────────────────────────────────────────

const TUBE = 3.2;
// How far the outlets are away from the top and from the ground
const OUTLET = 10;

/** Two outlets in the middle of each side. The upper ones lead to the chambers of the arm, the lower ones get the air. */
function tubes() {
	const { width, height, depth, at, turn } = CONTROL;
	const result = new THREE.Group();
	const up = new THREE.Vector3(0, 1, 0);
	const world = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z).applyAxisAngle(up, turn).add(at);
	const angle = -0.38;
	const inwards = new THREE.Vector3(-Math.sin(angle), 0, -Math.cos(angle));
	const hole = BASE.at.clone().addScaledVector(inwards, -BASE.radius).setY(13);
	const aside = new THREE.Vector3(inwards.z, 0, -inwards.x);
	const darks: THREE.BufferGeometry[] = [];

	// Front, right, back and left
	const sides = [[0, 1], [1, 0], [0, -1], [-1, 0]].map(([x, z]) => {
		const out = new THREE.Vector3(x, 0, z).applyAxisAngle(up, turn);
		const outlet = (y: number) => world((x * width) / 2, y, (z * depth) / 2);
		return { out, upper: outlet(height - OUTLET), lower: outlet(OUTLET) };
	});
	for (const { out, upper, lower } of sides) {
		const facing = new THREE.Quaternion().setFromAxisAngle(up, Math.atan2(out.x, out.z));
		// A slot, rounded towards the middle of the side
		for (const [outlet, flip] of [[upper, 1], [lower, -1]] as const) {
			const slot = new THREE.Shape();
			slot.moveTo(5.6, 5.4 * flip);
			slot.lineTo(5.6, 0);
			slot.absarc(0, 0, 5.6, 0, Math.PI, flip > 0);
			slot.lineTo(-5.6, 5.4 * flip);
			darks.push(new THREE.ExtrudeGeometry(slot, { depth: 1, bevelEnabled: false }).translate(0, 0, -0.7).applyQuaternion(facing).translate(outlet.x, outlet.y, outlet.z));
		}
	}

	const vector = ([x, y, z]: number[]) => new THREE.Vector3(x, y, z);
	const through = (points: THREE.Vector3[]) => new THREE.CatmullRomCurve3(points, false, 'centripetal');

	// Each on its own way from the upper outlet to the bundle
	const ways = [
		[[-122, 62, 62], [-84, 24, 112], [-20, 7, 134], [40, 6, 142]],
		[[-62, 76, -78], [-22, 58, -56], [4, 26, 14], [18, 17, 84], [44, 16, 131]],
		[[-207, 80, -122], [-166, 98, -148], [-92, 96, -138], [-14, 66, -90], [24, 24, -6], [36, 17, 76], [54, 16, 120]],
		[[-258, 66, 14], [-259, 32, 66], [-206, 9, 124], [-112, 6, 155], [0, 6, 162], [44, 6, 159]]
	];
	ways.forEach((over, i) => {
		const { upper, out } = sides[i];
		const shift = aside.clone().multiplyScalar((i % 2 ? -1 : 1) * TUBE * 1.1).setY((i === 1 || i === 2 ? 1 : -1) * TUBE * 1.1);
		const end = hole.clone().add(shift);
		const path = through([
			upper.clone().addScaledVector(out, -6),
			upper.clone().addScaledVector(out, 14),
			...over.map(vector),
			new THREE.Vector3(76 + (i % 2) * 4, 11 + shift.y, 141 + (i % 2) * 8),
			end.clone().addScaledVector(inwards, -30),
			end.clone().addScaledVector(inwards, 8)
		]);
		result.add(glass(new THREE.TubeGeometry(path, 200, TUBE, 14), '#eef1ee', 0.34, 0.6));
	});

	// Two tubes become one in each of these, they lie flat on the ground
	const SPREAD = 0.42;
	const REACH = 15;
	const joint = (x: number, z: number, heading: number) => {
		const middle = new THREE.Vector3(x, TUBE + 2.4, z);
		const toward = (angle: number) => new THREE.Vector3(Math.cos(heading + angle), 0, Math.sin(heading + angle));
		const arms = [toward(0), toward(Math.PI - SPREAD), toward(Math.PI + SPREAD)];
		const pieces: THREE.BufferGeometry[] = arms.map((arm) => new THREE.CylinderGeometry(5.4, 5.4, REACH, 24).translate(0, REACH / 2, 0).applyQuaternion(new THREE.Quaternion().setFromUnitVectors(up, arm)).translate(middle.x, middle.y, middle.z));
		pieces.push(new THREE.SphereGeometry(5.4, 24, 16).translate(middle.x, middle.y, middle.z));
		result.add(glass(mergeGeometries(pieces), '#f1efec', 0.6, 0.6));
		// Where a tube is plugged in and the direction in which it leaves
		return arms.map((arm) => ({ plug: middle.clone().addScaledVector(arm, 5), arm }));
	};
	const [right, left, last] = [joint(-38, 16, 0.1), joint(-220, -141, -0.95), joint(38, -152, 0)];
	// These are softer and milky
	const soft = (points: THREE.Vector3[], steps: number) => result.add(glass(new THREE.TubeGeometry(through(points), steps, TUBE + 0.7, 14), '#efe4df', 0.72, 0.6));
	const supply = (from: { plug: THREE.Vector3; arm: THREE.Vector3 }, to: { plug: THREE.Vector3; arm: THREE.Vector3 } | undefined, over: number[][]) =>
		soft([from.plug, from.plug.clone().addScaledVector(from.arm, 20), ...over.map(vector), ...(to ? [to.plug.clone().addScaledVector(to.arm, 20), to.plug] : [])], 120);
	const feed = ({ lower, out }: (typeof sides)[number], { plug, arm }: { plug: THREE.Vector3; arm: THREE.Vector3 }, bow: number) => {
		const line = new THREE.CubicBezierCurve3(lower.clone().addScaledVector(out, 8), lower.clone().addScaledVector(out, bow), plug.clone().addScaledVector(arm, bow), plug.clone().addScaledVector(arm, 12));
		soft([lower.clone().addScaledVector(out, -6), ...line.getPoints(12), plug], 80);
	};
	feed(sides[0], right[1], 44);
	feed(sides[1], right[2], 40);
	feed(sides[2], left[1], 24);
	feed(sides[3], left[2], 44);
	supply(right[0], last[1], [[5, 5, 0], [9, 5, -50], [-2, 5, -106]]);
	supply(left[0], last[2], [[-172, 5, -171], [-110, 5, -170], [-40, 5, -166]]);
	// The line for the air runs around the arm and ends open
	supply(last[0], undefined, [[120, 5, -148], [196, 5, -142], [252, 5, -92], [267, 5, -20], [262, 5, 48], [226, 5, 104], [186, 5, 122]]);
	darks.push(new THREE.CylinderGeometry(9.5, 9.5, 2, 32).applyQuaternion(new THREE.Quaternion().setFromUnitVectors(up, inwards)).translate(hole.x, hole.y, hole.z));
	return result.add(group(...darks.map((geometry): [THREE.BufferGeometry, THREE.Material] => [geometry, dark])));
}

/** An inflatable arm and the lever that moves it. */
export function pneuItems(): Item[] {
	const { at, radius, height } = BASE;
	const foot = group(
		[lathe([[0, 0], [radius - 1, 0], [radius, 1], [radius, height - 1.5], [radius - 1.5, height], [61, height], [60.4, height - 1.2], [59.6, height - 1.2], [59, height + 0.8], [0, height + 0.8]], 96), white]
	);
	const bent = arm();
	bent.position.y = height;
	foot.add(bent);
	foot.position.copy(at);
	const model = new THREE.Group().add(foot, control(), tubes());
	// Turns around its middle, otherwise it would swing through the wall
	const middle = new THREE.Box3().setFromObject(model, true).getCenter(new THREE.Vector3());
	model.position.copy(middle).negate();
	const object = new THREE.Group().add(model);
	object.position.copy(middle);
	return [{ object, away: new THREE.Vector2(1, 0.15), profile: true }];
}
