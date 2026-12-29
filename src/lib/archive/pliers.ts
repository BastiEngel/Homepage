import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

type Point = [number, number];

// One half of each head, in millimeters around the joint with the jaws at the top
const HEADS: Record<'cutter' | 'combination', Point[]> = {
	cutter: [[-6, -13], [9, -15], [15, -5], [17, 6], [15, 17], [9, 28], [3, 34], [0.4, 35], [0.4, 9], [-9, 5]],
	combination: [[-6, -13], [9, -15], [14, -5], [16, 6], [14, 17], [10, 34], [7, 47], [0.5, 47], [0.5, 31], [3, 27], [3, 19], [0.5, 15], [0.5, 10], [-9, 5]]
};
// Water pump pliers open to one side, so their jaws differ
const PUMP: [Point[], Point[]] = [
	[[-9, -20], [4, -22], [12, -8], [16, 6], [30, 15], [39, 25], [35, 30], [24, 24], [11, 19], [2, 12], [-8, 2]],
	[[9, -14], [-5, -22], [-13, -8], [-14, 14], [-9, 32], [2, 46], [18, 53], [29, 51], [32, 44], [20, 39], [9, 29], [4, 20], [6, 6]]
];

function plate(points: Point[], thickness: number) {
	const bevel = 1.4;
	const shape = new THREE.Shape(points.map(([x, y]) => new THREE.Vector2(x, y)));
	return new THREE.ExtrudeGeometry(shape, {
		depth: thickness - 2 * bevel,
		bevelSize: bevel,
		bevelOffset: -bevel,
		bevelThickness: bevel,
		bevelSegments: 2
	}).translate(0, 0, bevel - thickness / 2);
}

// A bent sleeve with round ends
function sleeve(points: Point[], radius: number) {
	const curve = new THREE.CatmullRomCurve3(points.map(([x, y]) => new THREE.Vector3(x, y, 0)));
	const ends = [points[0], points[points.length - 1]].map(([x, y]) =>
		new THREE.SphereGeometry(radius, 14, 10).translate(x, y, 0)
	);
	return mergeGeometries([new THREE.TubeGeometry(curve, 28, radius, 14), ...ends]);
}

const mirror = (points: Point[]) => points.map(([x, y]): Point => [-x, y]).reverse();

/** Pliers with red and blue grips, 18 cm long and lying flat with the jaws pointing away. */
export function pliers(kind: 'cutter' | 'combination' | 'pump') {
	const steel = new THREE.MeshStandardMaterial({ color: '#53565b', roughness: 0.36, metalness: 0.65 });
	const red = new THREE.MeshStandardMaterial({ color: '#d2101c', roughness: 0.45 });
	const blue = new THREE.MeshStandardMaterial({ color: '#0c3f94', roughness: 0.6 });

	const heads = kind === 'pump' ? PUMP : [HEADS[kind], mirror(HEADS[kind])];
	const metal: THREE.BufferGeometry[] = [];
	const grips: THREE.BufferGeometry[] = [];
	const inlays: THREE.BufferGeometry[] = [];
	[1, -1].forEach((side, i) => {
		const at = (points: Point[]) => points.map(([x, y]): Point => [x * side, y]);
		// The halves lie on top of each other at the joint
		metal.push(plate(heads[i], 9).translate(0, 0, side * 1.5));
		metal.push(sleeve(at([[2, -12], [9, -26], [15, -42]]), 4.6).scale(1, 1, 0.9));
		grips.push(sleeve(at([[12, -34], [18, -52], [22, -78], [21, -104], [17, -126]]), 6.6).scale(1, 1, 0.92));
		inlays.push(sleeve(at([[21, -50], [25.5, -78], [24.5, -102], [21.5, -118]]), 4.4).scale(1, 1, 1.05));
	});
	const joint = kind === 'pump' ? 6 : 8;
	metal.push(new THREE.CylinderGeometry(joint, joint, 14.5, 28).rotateX(Math.PI / 2));

	const result = new THREE.Group();
	for (const [parts, material] of [[metal, steel], [grips, red], [inlays, blue]] as const) {
		const flat = parts.map((part) => (part.index ? part.toNonIndexed() : part));
		// Its own middle is where it turns in flight
		const mesh = new THREE.Mesh(mergeGeometries(flat).translate(0, 42, 0).rotateX(-Math.PI / 2), material);
		mesh.castShadow = mesh.receiveShadow = true;
		result.add(mesh);
	}
	return result;
}
