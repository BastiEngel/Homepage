import * as THREE from 'three';

// How far the air around a light shines
const GLOW = 1.3;

/** A straight piece of light, and how much of the path is before it. */
export interface Shining {
	from: THREE.Vector3;
	to: THREE.Vector3;
	passed: number;
}

interface GlowUniforms extends Record<string, THREE.IUniform> {
	/** Only this length of the path shines. */
	lit: { value: number };
	strength: { value: number };
	on: { value: THREE.Color };
	/** Where the fog begins and ends. */
	range: { value: THREE.Vector2 };
}

/** The air around the light, brighter the longer the piece is that shines there. */
export function createGlow(pieces: Shining[], uniforms: GlowUniforms) {
	const halo = { position: [] as number[], start: [] as number[], end: [] as number[], corner: [] as number[], along: [] as number[], index: [] as number[] };
	for (const { from, to, passed } of pieces) {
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
	const air = new THREE.ShaderMaterial({
		transparent: true,
		depthWrite: false,
		blending: THREE.AdditiveBlending,
		side: THREE.DoubleSide,
		uniforms,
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
	const geometry = new THREE.BufferGeometry();
	for (const [name, size] of [['position', 3], ['start', 3], ['end', 3], ['corner', 2], ['along', 1]] as const) {
		geometry.setAttribute(name, new THREE.Float32BufferAttribute(halo[name], size));
	}
	geometry.setIndex(halo.index);
	const mesh = new THREE.Mesh(geometry, air);
	mesh.frustumCulled = false;
	return mesh;
}
