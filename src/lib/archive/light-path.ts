import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { createGlow, type Shining } from './glow';

/** Aluminum profiles of 30 mm with a strip of light in each side, one unit is 25 cm. */
export const PROFILE = 0.12;
const EDGE = 0.026;
const CORE = PROFILE - 0.016;
// Radius of a tube without a profile
const TUBE = 0.036;

export type LightPath = ReturnType<typeof createLightPath>;

// A cube that joins the profiles, with the hole for the screw in each of its sides
function connectorGeometry(size: number) {
	const half = size / 2;
	const deep = 0.022;
	const plate = new THREE.Shape([[-half, -half], [half, -half], [half, half], [-half, half]].map(([x, y]) => new THREE.Vector2(x, y)));
	plate.holes.push(new THREE.Path().absarc(0, 0, size * 0.27, 0, Math.PI * 2, true));
	const side = () => new THREE.ExtrudeGeometry(plate, { depth: deep, bevelEnabled: false, curveSegments: 10 }).translate(0, 0, half - deep);
	return mergeGeometries([
		...[0, 1, 2, 3].map((turn) => side().rotateY((turn * Math.PI) / 2)),
		side().rotateX(Math.PI / 2),
		side().rotateX(-Math.PI / 2)
	]);
}

/** Runs from point to point, always along one of the axes, and lights up from its beginning. A bare one is only a tube without the aluminum. */
export function createLightPath(points: THREE.Vector3[], environment: THREE.Texture, bare = false) {
	const metal: THREE.BufferGeometry[] = [];
	const light: THREE.BufferGeometry[] = [];
	const holes: THREE.BufferGeometry[] = [];
	const shining: Shining[] = [];
	const lengths = [0];

	// The core runs through the connectors, so that no gap is left in the corners
	const connector = PROFILE + 0.012;
	const cube = connectorGeometry(connector);
	const inside = connector - 0.03;
	for (const { x, y, z } of bare ? [] : points) {
		metal.push(cube.clone().translate(x, y, z));
		holes.push(new THREE.BoxGeometry(inside, inside, inside).translate(x, y, z));
	}
	const along = new THREE.Vector3();
	for (let i = 1; i < points.length; i++) {
		const [from, to] = [points[i - 1], points[i]];
		along.subVectors(to, from);
		const length = along.length();
		const passed = lengths[i - 1];
		lengths.push(passed + length);
		const turn = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(1, 0, 0), along.divideScalar(length));
		const lay = (geometry: THREE.BufferGeometry) =>
			geometry.translate(length / 2, 0, 0).applyQuaternion(turn).translate(from.x, from.y, from.z);
		for (const y of bare ? [] : [-1, 1]) {
			for (const z of [-1, 1]) {
				const side = (PROFILE - EDGE) / 2;
				metal.push(lay(new THREE.BoxGeometry(length, EDGE, EDGE).toNonIndexed().translate(0, y * side, z * side)));
			}
		}
		const core = bare ? new THREE.CylinderGeometry(TUBE, TUBE, length, 16).rotateZ(Math.PI / 2) : new THREE.BoxGeometry(length, CORE, CORE);
		const place = core.attributes.position;
		core.setAttribute('along', new THREE.Float32BufferAttribute(Array.from({ length: place.count }, (_, k) => passed + place.getX(k) + length / 2), 1));
		light.push(lay(core));

		shining.push({ from, to, passed });
	}

	const lit = { value: 0 };
	const strength = { value: 1 };
	const on = { value: new THREE.Color() };
	const off = { value: new THREE.Color() };
	const range = { value: new THREE.Vector2(10, 20) };

	const aluminum = new THREE.MeshStandardMaterial({ color: '#d3d6d9', roughness: 0.34, metalness: 0.9, envMap: environment });
	const strip = new THREE.MeshBasicMaterial({ toneMapped: false });
	strip.onBeforeCompile = (shader) => {
		Object.assign(shader.uniforms, { lit, on, off });
		shader.vertexShader = shader.vertexShader
			.replace('#include <common>', '#include <common>\nattribute float along;\nvarying float vAlong;')
			.replace('#include <begin_vertex>', '#include <begin_vertex>\nvAlong = along;');
		shader.fragmentShader = shader.fragmentShader
			.replace('#include <common>', '#include <common>\nuniform float lit;\nuniform vec3 on;\nuniform vec3 off;\nvarying float vAlong;')
			.replace('#include <map_fragment>', 'diffuseColor.rgb = mix(on, off, smoothstep(lit - 0.12, lit, vAlong));');
	};

	const glow = createGlow(shining, { lit, strength, on, range });

	const group = new THREE.Group().add(new THREE.Mesh(mergeGeometries(light), strip), glow);
	if (!bare) {
		const frame = new THREE.Mesh(mergeGeometries(metal), aluminum);
		frame.castShadow = frame.receiveShadow = true;
		group.add(frame, new THREE.Mesh(mergeGeometries(holes), new THREE.MeshStandardMaterial({ color: '#1b1d20', roughness: 0.8 })));
	}
	for (const child of group.children) child.frustumCulled = false;

	return {
		group,
		/** How far each point is from the beginning. */
		lengths,
		/** Lights the path up to this length. */
		light(length: number) {
			lit.value = length;
		},
		setLook(look: { light: string; off: string; air: number; metal: number }) {
			on.value.set(look.light);
			off.value.set(look.off);
			strength.value = look.air;
			aluminum.envMapIntensity = look.metal;
		},
		setFog(near: number, far: number) {
			range.value.set(near, far);
		},
		dispose() {
			for (const child of group.children as THREE.Mesh[]) {
				child.geometry.dispose();
				(child.material as THREE.Material).dispose();
			}
		}
	};
}
