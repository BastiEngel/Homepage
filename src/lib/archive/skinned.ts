import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import type { Item } from './contents';
// Cut out of the 3D scans, front towards the viewer, in millimeters
import sleevesUrl from './skinned-1.glb?url';
import sleevesMap from './skinned-1.webp?url';
import vestUrl from './skinned-2.glb?url';
import vestMap from './skinned-2.webp?url';

// Smaller than the real ones, so that they fit between the walls when they are folded
const SIZE = 0.6;
const LINING = '#33241f';
// Of the bends, the layers of fabric between them need their space
const RADIUS = 30;
// How much of its depth is left when a coat lies flat
const FLAT = 0.2;
// The length of the coat is walked along in this many steps
const STEPS = 160;

const smooth = (value: number) => {
	const t = Math.min(1, Math.max(0, value));
	return t * t * (3 - 2 * t);
};

// Falls open, swings a little too far and back, then comes to rest
const drop = (value: number) => {
	const past = Math.max(0, value - 1);
	return 1 - smooth(value) - 0.55 * past * Math.exp(-2.4 * past) * Math.sin(past * 6);
};

/** Folded twice like a letter, 0 is folded and 1 is hanging. The time lets the fabric move. */
function folding(geometry: THREE.BufferGeometry) {
	const position = geometry.getAttribute('position') as THREE.BufferAttribute;
	const { count } = position;
	const index = geometry.index!.array;
	geometry.computeBoundingBox();
	const { min, max } = geometry.boundingBox!;
	const length = (max.y - min.y) * SIZE;
	const arc = Math.PI * RADIUS;
	const panel = (length - arc * 2) / 3;

	// The texture splits points at its seams, they still have to share their normal
	const shared = new Map<string, number>();
	const point = new Uint32Array(count);
	const rest: number[] = [];
	for (let i = 0; i < count; i++) {
		const at = [position.getX(i), position.getY(i), position.getZ(i)];
		const key = at.map((value) => Math.round(value * 10)).join();
		if (!shared.has(key)) {
			shared.set(key, shared.size);
			rest.push((at[0] - (min.x + max.x) / 2) * SIZE, (max.y - at[1]) * SIZE, at[2] * SIZE);
		}
		point[i] = shared.get(key)!;
	}
	const triangles = Uint32Array.from(index, (i) => point[i]);
	const moved = new Float32Array(rest.length);
	const normals = new Float32Array(rest.length);
	const normal = new THREE.BufferAttribute(new Float32Array(count * 3), 3);
	geometry.setAttribute('normal', normal);
	position.setUsage(THREE.DynamicDrawUsage);
	normal.setUsage(THREE.DynamicDrawUsage);

	// Middle line of the fabric: height, depth and angle
	const line = Array.from({ length: STEPS + 1 }, () => [0, 0, 0]);
	let last: string | undefined;

	return (open: number, time: number, trail: number) => {
		const state = open > 0 ? `${open},${time},${trail}` : '';
		if (state === last) return;
		last = state;

		// The upper fold opens first, the lower part follows
		const first = Math.PI * drop(open / 0.68);
		const second = Math.PI * drop((open - 0.22) / 0.78);
		const depth = FLAT + (1 - FLAT) * smooth((open - 0.25) / 0.75);
		// Strong while it falls open, never quite still afterwards
		const loose = smooth(open / 0.5);
		const swing = loose * (0.09 + 0.17 * Math.exp(-1.6 * Math.max(0, open - 0.6)));
		const step = length / STEPS;
		let y = 0;
		let z = 0;
		let middleY = 0;
		let middleZ = 0;
		for (let i = 0; i <= STEPS; i++) {
			const at = i * step;
			const bend = (from: number) => Math.min(1, Math.max(0, (at - from) / arc));
			const wave = swing * (at / length) * (Math.sin(at * 0.009 - time * 3.4) + 0.4 * Math.sin(at * 0.021 - time * 5.3));
			const angle = first * bend(panel) - second * bend(panel * 2 + arc) + wave;
			line[i][0] = y;
			line[i][1] = z;
			line[i][2] = angle;
			middleY += y / (STEPS + 1);
			middleZ += z / (STEPS + 1);
			y -= Math.cos(angle) * step;
			z -= Math.sin(angle) * step;
		}

		for (let i = 0; i < rest.length; i += 3) {
			const at = Math.min(STEPS - 0.001, Math.max(0, rest[i + 1] / step));
			const from = line[Math.floor(at)];
			const to = line[Math.floor(at) + 1];
			const part = at % 1;
			const angle = from[2] + (to[2] - from[2]) * part;
			// The further down, the looser it hangs
			const down = Math.min(1, Math.max(0, rest[i + 1] / length));
			const ripple = Math.sin(rest[i] * 0.022 + rest[i + 1] * 0.013 - time * 2.6) * 9 * loose * down;
			const out = rest[i + 2] * depth + ripple;
			const sway = Math.sin(time * 1.9 - down * 2.4) * 20 * loose * down * down;
			moved[i] = rest[i] + sway;
			moved[i + 1] = from[0] + (to[0] - from[0]) * part - Math.sin(angle) * out - middleY;
			moved[i + 2] = from[1] + (to[1] - from[1]) * part + Math.cos(angle) * out - middleZ;
			// Turning winds it up from the shoulders to the hem and lifts the hem outwards
			const twist = trail * down ** 1.5;
			const flare = 1 + Math.min(0.14, Math.abs(trail) * 0.2) * down;
			const x = moved[i] * flare;
			const z = moved[i + 2] * flare;
			moved[i] = x * Math.cos(twist) + z * Math.sin(twist);
			moved[i + 2] = z * Math.cos(twist) - x * Math.sin(twist);
		}

		normals.fill(0);
		for (let i = 0; i < triangles.length; i += 3) {
			const a = triangles[i] * 3;
			const b = triangles[i + 1] * 3;
			const c = triangles[i + 2] * 3;
			const ux = moved[b] - moved[a];
			const uy = moved[b + 1] - moved[a + 1];
			const uz = moved[b + 2] - moved[a + 2];
			const vx = moved[c] - moved[a];
			const vy = moved[c + 1] - moved[a + 1];
			const vz = moved[c + 2] - moved[a + 2];
			const nx = uy * vz - uz * vy;
			const ny = uz * vx - ux * vz;
			const nz = ux * vy - uy * vx;
			for (const corner of [a, b, c]) {
				normals[corner] += nx;
				normals[corner + 1] += ny;
				normals[corner + 2] += nz;
			}
		}
		for (let i = 0; i < count; i++) {
			const at = point[i] * 3;
			const size = Math.hypot(normals[at], normals[at + 1], normals[at + 2]) || 1;
			position.setXYZ(i, moved[at], moved[at + 1], moved[at + 2]);
			normal.setXYZ(i, normals[at] / size, normals[at + 1] / size, normals[at + 2] / size);
		}
		position.needsUpdate = normal.needsUpdate = true;
	};
}

async function coat(modelUrl: string, mapUrl: string, x = 0): Promise<Item[]> {
	const [{ scene }, map] = await Promise.all([
		new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync(modelUrl),
		new THREE.TextureLoader().loadAsync(mapUrl)
	]);
	map.flipY = false;
	map.colorSpace = THREE.SRGBColorSpace;
	map.anisotropy = 8;
	const fur = new THREE.MeshStandardMaterial({ map, roughness: 0.95, side: THREE.DoubleSide });
	// The scan has only one layer, its back is the lining
	fur.onBeforeCompile = (shader) => {
		shader.uniforms.lining = { value: new THREE.Color(LINING) };
		shader.fragmentShader = shader.fragmentShader
			.replace('#include <common>', '#include <common>\nuniform vec3 lining;')
			.replace('#include <map_fragment>', '#include <map_fragment>\nif (!gl_FrontFacing) diffuseColor.rgb = lining;');
	};
	let geometry = new THREE.BufferGeometry();
	scene.traverse((child) => {
		if (child instanceof THREE.Mesh) geometry = child.geometry;
	});
	const unfold = folding(geometry);
	unfold(0, 0, 0);
	const mesh = new THREE.Mesh(geometry, fur);
	mesh.castShadow = mesh.receiveShadow = true;
	// Its outline changes all the time
	mesh.frustumCulled = false;
	const object = new THREE.Group().add(mesh);
	// Lies on its back
	object.rotation.x = -Math.PI / 2;
	object.position.x = x;
	object.position.y = new THREE.Box3().setFromObject(object, true).min.y * -1;
	return [{ object, away: new THREE.Vector2(0.4, -1).normalize(), unfold }];
}

/** The coat with sleeves. */
export const coatItems = () => coat(sleevesUrl, sleevesMap);

/** The one without, it is narrower and would hide behind the label. */
export const vestItems = () => coat(vestUrl, vestMap, 70);
