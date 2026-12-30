import * as THREE from 'three';
import { group, lathe, plain } from './contents';

// Ticky the pigeon, after the figure in the boulder park planner. Drawn in meters like there, 1.85 high
const HEIGHT = 1.85;
const PINK = '#ffabd5';
const ORANGE = '#e75e29';

const feathers = plain(PINK, 0.85);
const shirt = plain(ORANGE, 0.8);
const trousers = plain('#f58fc2', 0.9);
const white = plain('#fbfaf6', 0.7);
const black = plain('#17181c', 0.6);
const beakColor = plain('#e9702f', 0.7);

const mix = THREE.MathUtils.lerp;
const ball = (radius: number, x = 0, y = 0, z = 0) => new THREE.SphereGeometry(radius, 32, 24).translate(x, y, z);
const cone = (top: number, bottom: number, length: number, y: number) =>
	new THREE.CylinderGeometry(top, bottom, length, 40).translate(0, y, 0);

// A round head that runs out into a collar of feathers with a wavy edge
const HEAD = [
	[0.225, 1.33], [0.222, 1.34], [0.21, 1.36], [0.196, 1.395], [0.184, 1.43], [0.176, 1.47], [0.171, 1.513],
	[0.168, 1.586], [0.164, 1.623], [0.155, 1.659], [0.139, 1.696], [0.111, 1.733], [0.08, 1.751], [0, 1.762]
];
const WAVES = 18;

// How far the collar hangs down there, deeper on the chest and higher on the shoulders
function hang(x: number, y: number, z: number) {
	const length = Math.hypot(x, z) || 1;
	const slope = 0.11 * (z / length) ** 2 - 0.07 * (x / length) ** 2;
	const wave = 0.026 * Math.abs(Math.sin((WAVES * Math.atan2(x, z)) / 2));
	return slope * THREE.MathUtils.clamp((1.47 - y) / 0.14, 0, 1) + wave * THREE.MathUtils.clamp((1.4 - y) / 0.065, 0, 1);
}

function hood(from: number, to: number, out = 0) {
	const outline: number[][] = [];
	const steps = 60;
	for (let i = 0; i <= steps; i++) {
		const y = mix(from, to, i / steps);
		const next = Math.max(1, HEAD.findIndex(([, high]) => high >= y - 1e-6));
		const [[r0, y0], [r1, y1]] = [HEAD[next - 1], HEAD[next]];
		outline.push([mix(r0, r1, (y - y0) / (y1 - y0)) + out, y]);
	}
	const geometry = lathe(outline, 216);
	const { position } = geometry.attributes;
	for (let i = 0; i < position.count; i++) {
		const [x, y, z] = [position.getX(i), position.getY(i), position.getZ(i)];
		// Flatter where it lies on the shirt
		position.setY(i, y - hang(x, y, z));
		position.setZ(i, z * mix(0.76, 1, THREE.MathUtils.clamp((y - 1.38) / 0.12, 0, 1)));
	}
	geometry.computeVertexNormals();
	return geometry;
}

function torso() {
	const [x, z, r, high, round] = [0.1725, 0.12, 0.065, 0.69, 0.11];
	const shape = new THREE.Shape();
	shape.moveTo(-x + r, -z).lineTo(x - r, -z).quadraticCurveTo(x, -z, x, -z + r).lineTo(x, z - r);
	shape.quadraticCurveTo(x, z, x - r, z).lineTo(-x + r, z).quadraticCurveTo(-x, z, -x, z - r);
	shape.lineTo(-x, -z + r).quadraticCurveTo(-x, -z, -x + r, -z);
	const geometry = new THREE.ExtrudeGeometry(shape, { depth: high, bevelEnabled: false, curveSegments: 10, steps: 46 });
	geometry.rotateX(-Math.PI / 2);
	const { position } = geometry.attributes;
	for (let i = 0; i < position.count; i++) {
		const y = position.getY(i);
		const wide = 1 + 0.03 * Math.max(0, 1 - y / 0.2);
		const over = Math.max(0, y - high + round);
		const inwards = round - Math.sqrt(Math.max(0, round * round - over * over));
		position.setX(i, position.getX(i) * wide * (1 - inwards / x));
		position.setZ(i, position.getZ(i) * wide * (1 - inwards / z));
	}
	geometry.computeVertexNormals();
	return geometry.translate(0, 0.73, 0);
}

/** A pyramid lying on its side with rounded edges, its tip points forwards. */
function beak(width: number, height: number, length: number) {
	const geometry = new THREE.SphereGeometry(1, 48, 32).rotateX(Math.PI / 2);
	const { position } = geometry.attributes;
	for (let i = 0; i < position.count; i++) {
		const [x, y, z] = [position.getX(i), position.getY(i), position.getZ(i)];
		const angle = Math.atan2(y, x);
		// Three soft corners, two below and one on top
		const corner = 1 + 0.2 * Math.cos(3 * (angle - Math.PI / 2));
		const front = Math.max(0, z);
		const round = Math.hypot(x, y) || 1;
		const size = (z > 0 ? 1 - front ** 1.15 * 0.97 : round) * corner;
		position.setXYZ(i, (x / round) * size * width, (y / round) * size * height, z > 0 ? front * length : z * length * 0.2);
	}
	geometry.computeVertexNormals();
	return geometry;
}

function face() {
	const result = group(
		[beak(0.075, 0.055, 0.16).rotateX(-0.03).translate(0, 1.525, 0.13), beakColor],
		[beak(0.05, 0.028, 0.105).rotateZ(Math.PI).rotateX(0.12).translate(0, 1.468, 0.13), beakColor]
	);
	for (const side of [-1, 1]) {
		const look = new THREE.Vector3(side * 0.38, 0.04, 1).normalize();
		const pupil = new THREE.SphereGeometry(0.0808, 32, 8, 0, Math.PI * 2, 0, 0.32);
		pupil.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), look));
		result.add(
			group(
				[ball(0.08, side * 0.074, 1.6, 0.088), white],
				[pupil.translate(side * 0.074, 1.6, 0.088), black],
				[ball(1).scale(0.026, 0.02, 0.03).translate(side * 0.02, 1.575, 0.19), white]
			)
		);
	}
	// Three feathers stand up on the head
	for (const [fan, length] of [[-0.32, 0.1], [0, 0.125], [0.32, 0.1]]) {
		const feather = ball(1).scale(0.016, length / 2, 0.016).translate(0, length / 2 - 0.01, 0);
		result.add(group([feather.rotateZ(fan).rotateX(-0.42).translate(0, 1.75, -0.01), feathers]));
	}
	return result;
}

function leg(side: number) {
	const shoe = (width: number, height: number) =>
		new THREE.CapsuleGeometry(width, 0.112, 16, 32).rotateX(Math.PI / 2).scale(1, height, 1);
	// Only the upper half of the pill, the sole closes it below
	const upper = shoe(0.054, 0.9);
	const { position } = upper.attributes;
	for (let i = 0; i < position.count; i++) position.setY(i, Math.max(0, position.getY(i)));
	upper.computeVertexNormals();
	const result = group(
		[cone(0.066, 0.09, 0.42, 0.64), trousers],
		[cone(0.09, 0.096, 0.34, 0.27), trousers],
		[cone(0.034, 0.036, 0.1, 0.08), feathers],
		[upper.translate(0, 0.024, 0.045), white],
		[shoe(0.058, 0.21).translate(0, 0.0125, 0.045), shirt]
	);
	result.position.x = side * 0.097;
	result.rotation.y = side * 0.12;
	return result;
}

/** One arm, thrown up in joy. */
function arm(side: number) {
	const result = group(
		[ball(0.06), shirt],
		[cone(0.06, 0.1, 0.2, -0.1), shirt],
		[cone(0.052, 0.049, 0.14, -0.23), feathers]
	);
	const lower = group(
		[ball(0.05), feathers],
		[cone(0.048, 0.043, 0.22, -0.11), feathers],
		[ball(0.056).scale(1, 1.1, 0.9).translate(0, -0.25, 0), feathers]
	);
	// The thumb
	lower.add(group([ball(1).scale(0.018, 0.034, 0.018).rotateZ(side * -0.5).translate(side * -0.05, -0.235, 0.022), feathers]));
	lower.position.y = -0.3;
	lower.rotation.z = side * 0.55;
	result.add(lower);
	result.position.set(side * 0.165, 1.31, 0);
	result.rotation.z = side * 2.05;
	return result;
}

/** Ticky, standing and that many millimeters high. */
export function ticky(height: number) {
	const collar = plain('#f07fb8', 0.85);
	collar.side = feathers.side = THREE.DoubleSide;
	const figure = group(
		[torso(), shirt],
		[new THREE.BoxGeometry(0.3, 0.1, 0.2).translate(0, 0.8, 0), trousers],
		[hood(1.33, 1.762), feathers],
		[hood(1.331, 1.36, 0.004), collar]
	);
	figure.add(face(), leg(-1), leg(1), arm(-1), arm(1));
	figure.scale.setScalar(height / HEIGHT);
	return new THREE.Group().add(figure);
}
