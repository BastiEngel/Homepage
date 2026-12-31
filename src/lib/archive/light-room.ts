import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { createGlow, type Shining } from './glow';

const LINE = 0.065;
// All tubes are on the same grid, so they look like parts of one room
const GRID = 0.9;
const PER_STEP = 20;
// They fill the space so far to the sides, below the stair and above it
const WIDE = 10;
const BELOW = 11;
const ABOVE = 5;
// Nothing hangs between the viewer and the boxes
const CLEAR = 3.2;
const AIR = 0.7;

export type LightRoom = ReturnType<typeof createLightRoom>;

/** Single tubes of light that hang around the stair, together they form a room. */
export function createLightRoom(steps: THREE.Vector3[], boxes: THREE.Box3[]) {
	// Always the same ones
	let seed = 7;
	const random = () => {
		seed = (seed * 16807) % 2147483647;
		return seed / 2147483647;
	};
	const between = (from: number, to: number) => from + random() * (to - from);
	const snap = (value: number) => Math.round(value / GRID) * GRID;

	const [first, last] = [steps[0], steps[steps.length - 1]];
	const stair = (z: number) => {
		const i = steps.findIndex((step) => step.z > z);
		if (i < 1) {
			const [from, to] = i ? [steps[steps.length - 2], last] : [first, steps[1]];
			return from.y + ((z - from.z) / (to.z - from.z)) * (to.y - from.y);
		}
		return THREE.MathUtils.mapLinear(z, steps[i - 1].z, steps[i].z, steps[i - 1].y, steps[i].y);
	};
	const tube = new THREE.Box3();
	const isFree = (from: THREE.Vector3, to: THREE.Vector3) => {
		tube.setFromPoints([from, to]).expandByScalar(AIR);
		if (boxes.some((box) => box.intersectsBox(tube))) return false;
		// The viewer looks from the left, on the right there is space next to the boxes
		return [from, to].every(({ x, y, z }) => y < stair(z) - CLEAR || (x > CLEAR + 1 && y < stair(z) + ABOVE));
	};

	const tubes: THREE.BufferGeometry[] = [];
	const shining: Shining[] = [];
	const count = PER_STEP * (steps.length + 8);
	for (let i = 0; i < count; i++) {
		const z = snap(between(first.z - 14, last.z + 8));
		let from = new THREE.Vector3(snap(between(-WIDE, WIDE)), snap(stair(z) + between(-BELOW, ABOVE)), z);
		let before = '';
		// Some meet another one at a right angle
		for (let parts = random() < 0.35 ? 2 : 1; parts > 0; parts--) {
			const pick = random();
			let axis: 'x' | 'y' | 'z' = pick < 0.5 ? 'x' : pick < 0.75 ? 'y' : 'z';
			if (axis === before) axis = axis === 'x' ? 'y' : 'x';
			before = axis;
			const to = from.clone();
			to[axis] += Math.round(between(2, 5)) * GRID * (random() < 0.5 ? -1 : 1);
			if (!isFree(from, to)) break;
			const size = to.clone().sub(from);
			const middle = from.clone().add(to).multiplyScalar(0.5);
			tubes.push(new THREE.BoxGeometry(Math.abs(size.x) + LINE, Math.abs(size.y) + LINE, Math.abs(size.z) + LINE).translate(middle.x, middle.y, middle.z));
			shining.push({ from, to, passed: 0 });
			from = to;
		}
	}
	const material = new THREE.MeshBasicMaterial({ toneMapped: false });
	const mesh = new THREE.Mesh(mergeGeometries(tubes), material);
	mesh.frustumCulled = false;
	const strength = { value: 0 };
	const range = { value: new THREE.Vector2(10, 20) };
	const glow = createGlow(shining, { lit: { value: 1000 }, strength, on: { value: material.color }, range });
	return {
		group: new THREE.Group().add(mesh, glow),
		setLook(look: { lines: string; haze: number }) {
			material.color.set(look.lines);
			strength.value = look.haze;
		},
		setFog(near: number, far: number) {
			range.value.set(near, far);
		},
		dispose() {
			for (const { geometry } of [mesh, glow]) geometry.dispose();
			material.dispose();
			glow.material.dispose();
		}
	};
}
