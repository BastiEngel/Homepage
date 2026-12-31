import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/** Aluminum profiles of 30 mm with a strip of light in each side, one unit is 25 cm. */
export const PROFILE = 0.12;
const EDGE = 0.026;
const CORE = PROFILE - 0.016;
// Radius of a tube without a profile
const TUBE = 0.036;
// How far the air around it shines
const GLOW = 1.3;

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
	const halo = { position: [] as number[], start: [] as number[], end: [] as number[], corner: [] as number[], along: [] as number[], index: [] as number[] };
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

		const first = halo.position.length / 3;
		for (const [end, side] of [[0, -1], [1, -1], [1, 1], [0, 1]]) {
			halo.position.push(...(end ? to : from).toArray());
			halo.start.push(...from.toArray());
			halo.end.push(...to.toArray());
			halo.corner.push(end, side);
			halo.along.push(passed);
		}
		halo.index.push(first, first + 1, first + 2, first, first + 2, first + 3);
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

	// The air around the light, brighter the longer the piece is that shines there
	const air = new THREE.ShaderMaterial({
		transparent: true,
		depthWrite: false,
		blending: THREE.AdditiveBlending,
		side: THREE.DoubleSide,
		uniforms: { lit, strength, on, range },
		vertexShader: /* glsl */ `
			attribute vec3 start;
			attribute vec3 end;
			attribute vec2 corner;
			attribute float along;
			uniform float lit;
			varying vec2 vPlace;
			varying float vLength;
			varying float vDepth;
			void main() {
				vec3 a = (modelViewMatrix * vec4(start, 1.0)).xyz;
				vec3 b = (modelViewMatrix * vec4(end, 1.0)).xyz;
				float whole = length(b - a);
				vec3 way = (b - a) / whole;
				vec3 at = mix(a, b, corner.x);
				vec3 side = normalize(cross(way, normalize((a + b) / 2.0)) + vec3(0.0, 0.0001, 0.0));
				float beyond = (corner.x * 2.0 - 1.0) * ${GLOW.toFixed(1)};
				at += way * beyond + side * corner.y * ${GLOW.toFixed(1)};
				vPlace = vec2(corner.x * whole + beyond, corner.y * ${GLOW.toFixed(1)});
				vLength = clamp(lit - along, 0.0, whole);
				vDepth = -at.z;
				gl_Position = projectionMatrix * vec4(at, 1.0);
			}
		`,
		fragmentShader: /* glsl */ `
			uniform float strength;
			uniform vec3 on;
			uniform vec2 range;
			varying vec2 vPlace;
			varying float vLength;
			varying float vDepth;
			void main() {
				float side = max(abs(vPlace.y), 0.05);
				float reach = (atan((vLength - vPlace.x) / side) + atan(vPlace.x / side)) / 3.14159;
				float away = length(vec2(vPlace.x - clamp(vPlace.x, 0.0, vLength), vPlace.y)) / ${GLOW.toFixed(1)};
				float fade = pow(max(0.0, 1.0 - away), 3.0);
				float fog = 1.0 - smoothstep(range.x, range.y, vDepth);
				gl_FragColor = vec4(on * reach * fade * fog * strength, 1.0);
				#include <colorspace_fragment>
			}
		`
	});
	const glow = new THREE.BufferGeometry();
	for (const [name, size] of [['position', 3], ['start', 3], ['end', 3], ['corner', 2], ['along', 1]] as const) {
		glow.setAttribute(name, new THREE.Float32BufferAttribute(halo[name], size));
	}
	glow.setIndex(halo.index);

	const group = new THREE.Group().add(new THREE.Mesh(mergeGeometries(light), strip), new THREE.Mesh(glow, air));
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
