import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

type Point = [number, number, number];

interface Pose {
	/** How far the feet are apart from front to back. */
	stride?: number;
	/** Where the hands are, seen from the shoulder. */
	left?: Point;
	right?: Point;
	dress?: boolean;
}

const white = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.75 });

// A tapered piece with round ends
function limb(from: Point, to: Point, start: number, end: number) {
	const [a, b] = [new THREE.Vector3(...from), new THREE.Vector3(...to)];
	const along = b.clone().sub(a);
	const turn = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), along.clone().normalize());
	const middle = a.clone().add(b).divideScalar(2);
	return [
		new THREE.CylinderGeometry(end, start, along.length(), 20, 1, true).applyQuaternion(turn).translate(...middle.toArray()),
		new THREE.SphereGeometry(start, 20, 12).translate(...from),
		new THREE.SphereGeometry(end, 20, 12).translate(...to)
	];
}

// Round like a vase and then flattened from front to back
function body(profile: [number, number][], flat: number) {
	const curve = new THREE.SplineCurve(profile.map(([x, y]) => new THREE.Vector2(x, y)));
	return new THREE.LatheGeometry(curve.getPoints(32), 32).scale(1, 1, flat);
}

/** A plain white figure as in an architecture model, in real millimeters and looking along z. */
export function person(height: number, { stride = 0, left = [70, -560, 40], right = [-70, -560, 40], dress }: Pose = {}) {
	const parts = [
		new THREE.SphereGeometry(1, 28, 20).scale(80, 112, 98).translate(0, 1608, 14),
		...limb([0, 1400, -6], [0, 1530, 6], 58, 52),
		body([[0, 850], [120, 862], [172, 930], [150, 1100], [182, 1290], [178, 1390], [110, 1440], [0, 1460]], 0.62)
	];
	if (dress) parts.push(body([[235, 520], [205, 720], [174, 920], [148, 1090], [0, 1110]], 0.72));
	for (const [side, hand] of [[1, left], [-1, right]] as const) {
		const step = (side * stride) / 2;
		const hip: Point = [side * 88, 880, 0];
		const knee: Point = [side * 84, 480, step * 0.5 + 22];
		const foot: Point = [side * 86, 75, step];
		parts.push(...limb(hip, knee, 86, 58), ...limb(knee, foot, 58, 40));
		parts.push(...limb([side * 88, 38, step - 20], [side * 98, 32, step + 150], 40, 32));
		const shoulder: Point = [side * 178, 1385, 0];
		const wrist = shoulder.map((value, i) => value + hand[i]) as Point;
		// The elbow hangs a bit lower and further out than the straight line
		const elbow = shoulder.map((value, i) => (value + wrist[i]) / 2 + [side * 22, -20, -34][i]) as Point;
		parts.push(...limb(shoulder, elbow, 54, 42), ...limb(elbow, wrist, 42, 32));
		parts.push(new THREE.SphereGeometry(42, 16, 12).translate(...wrist));
	}
	const mesh = new THREE.Mesh(mergeGeometries(parts).scale(height / 1720, height / 1720, height / 1720), white);
	mesh.castShadow = mesh.receiveShadow = true;
	return mesh;
}
