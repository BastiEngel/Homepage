import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

const LINE = 0.07;
// How far a path goes back when it leaves the wall
const DEEP = 3.4;

type Way = 'down' | 'across' | 'behind' | 'back';
// Together the paths draw the edges of the rooms, but they change sides, so no edge belongs to one of them.
// The first two swap in the same room: one goes along the wall, the other behind it.
const PATHS: { side: number; inset: number; back: number; ways: Way[] }[] = [
	{ side: -1, inset: 0, back: 0, ways: ['across', 'down', 'behind', 'back'] },
	{ side: 1, inset: 0.45, back: 0.45, ways: ['behind', 'back', 'across', 'down'] },
	{ side: 1, inset: 1.5, back: 4.6, ways: ['down', 'behind', 'down', 'across', 'back'] }
];

export type LightRooms = ReturnType<typeof createLightRooms>;

/** Angular paths of light that form rooms, each corner is where the wall of a room meets the floor of the one above it. */
export function createLightRooms(corners: { y: number; z: number }[], width: number) {
	const lines: THREE.BufferGeometry[] = [];
	for (const { side, inset, back, ways } of PATHS) {
		const reach = width * (1 - inset / 6);
		const at = [side * reach, corners[0].y + inset, corners[0].z - back];
		const go = (axis: number, value: number) => {
			const size = [LINE, LINE, LINE];
			size[axis] += Math.abs(value - at[axis]);
			const middle = [...at];
			middle[axis] = (at[axis] + value) / 2;
			lines.push(new THREE.BoxGeometry(size[0], size[1], size[2]).translate(middle[0], middle[1], middle[2]));
			at[axis] = value;
		};
		corners.slice(1).forEach((next, i) => {
			const way = ways[i % ways.length];
			const floor = next.y + inset;
			if (way === 'behind' || way === 'back') go(2, at[2] - DEEP);
			if (way === 'behind') go(1, (at[1] + floor) / 2);
			if (way === 'behind' || way === 'across') go(0, -at[0]);
			go(1, floor);
			go(2, next.z - back);
		});
	}
	const material = new THREE.MeshBasicMaterial({ toneMapped: false });
	const mesh = new THREE.Mesh(mergeGeometries(lines), material);
	mesh.frustumCulled = false;
	return {
		mesh,
		setColor(color: string) {
			material.color.set(color);
		},
		dispose() {
			mesh.geometry.dispose();
			material.dispose();
		}
	};
}
