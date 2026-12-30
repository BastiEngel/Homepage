import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

const LINE = 0.024;
// Behind the wall of a room there are more frames, each a bit smaller and further away
const FRAMES = 4;
const DEEPER = 2.3;
const SMALLER = 0.55;

export type LightRooms = ReturnType<typeof createLightRooms>;

/** Rooms of thin light lines, each corner is where the wall of a room meets the floor of the one above it. */
export function createLightRooms(corners: { y: number; z: number }[], width: number) {
	const lines: THREE.BufferGeometry[] = [];
	const line = (from: number[], to: number[]) => {
		const size = from.map((value, i) => Math.abs(to[i] - value) + LINE);
		const middle = from.map((value, i) => (value + to[i]) / 2);
		lines.push(new THREE.BoxGeometry(size[0], size[1], size[2]).translate(middle[0], middle[1], middle[2]));
	};
	corners.slice(1).forEach((next, i) => {
		const { y: top, z } = corners[i];
		for (let k = 0; k < FRAMES; k++) {
			const at = (x: number, up: boolean, k: number) => [
				x * (width - k * SMALLER),
				up ? top - k * SMALLER : next.y + k * SMALLER,
				z - k * DEEPER
			];
			for (const up of [true, false]) line(at(-1, up, k), at(1, up, k));
			for (const x of [-1, 1]) line(at(x, true, k), at(x, false, k));
		}
		// The floor and the sides, nothing crosses the way of the boxes
		for (const x of [-width, width]) {
			line([x, next.y, z], [x, next.y, next.z]);
			line([x, top, z], [x, top, next.z]);
			line([x, top, next.z], [x, next.y, next.z]);
		}
	});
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
