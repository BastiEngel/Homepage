import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

// All sizes of the container are in millimeters, one unit is 25 cm
export const SCALE = 1 / 250;
const HALF = { x: 299, z: 199 };
const HEIGHT = 420;
const FOOT = 12;
const RADIUS = 21;
// The ribs stand out this far from the wall
const DEEP = 13;
const RIB = 3;
// Lower edge of the collar, the handle hangs below it
const COLLAR = 394;
const HANDLE = { half: 74, height: 33 };

export const BOX = {
	width: 2 * HALF.x * SCALE,
	depth: 2 * HALF.z * SCALE,
	height: HEIGHT * SCALE,
	// The free space inside
	inner: { width: 2 * (HALF.x - DEEP - 5) * SCALE, depth: 2 * (HALF.z - DEEP - 5) * SCALE, floor: (FOOT + 5) * SCALE },
	// Front of the smooth wall between the ribs
	wall: (HALF.z - DEEP) * SCALE
};

function outline(x: number, z: number, radius: number) {
	const shape = new THREE.Shape();
	shape.absarc(x - radius, z - radius, radius, 0, Math.PI / 2, false);
	shape.absarc(-x + radius, z - radius, radius, Math.PI / 2, Math.PI, false);
	shape.absarc(-x + radius, -z + radius, radius, Math.PI, Math.PI * 1.5, false);
	shape.absarc(x - radius, -z + radius, radius, Math.PI * 1.5, Math.PI * 2, false);
	return shape;
}

function extrude(shape: THREE.Shape, depth: number) {
	const bevel = 0.8;
	return new THREE.ExtrudeGeometry(shape, {
		depth: depth - 2 * bevel,
		bevelSize: bevel,
		bevelOffset: -bevel,
		bevelThickness: bevel,
		bevelSegments: 1,
		curveSegments: 8
	}).translate(0, 0, bevel);
}

// A slab around the box or, with a wall, a ring
function layer(y: number, height: number, inset: number, wall = 0) {
	const shape = outline(HALF.x - inset, HALF.z - inset, RADIUS - inset / 2);
	const inner = inset + wall;
	if (wall) shape.holes.push(outline(HALF.x - inner, HALF.z - inner, RADIUS - inner / 2));
	return extrude(shape, height).rotateX(-Math.PI / 2).translate(0, y, 0);
}

// The ribs of one side seen from the front, everything between them is a hole down to the wall
function ribs(half: number) {
	const post = half - 41;
	const end = half - RADIUS;
	const shape = new THREE.Shape();
	shape.moveTo(-end, FOOT).lineTo(end, FOOT).lineTo(end, HEIGHT).lineTo(-end, HEIGHT);

	const hole = (...points: [number, number][]) =>
		shape.holes.push(new THREE.Path(points.map(([x, y]) => new THREE.Vector2(x, y))));
	const box = (left: number, right: number, bottom: number, top: number) =>
		hole([left, bottom], [right, bottom], [right, top], [left, top]);
	const r = RIB / 2;
	const { half: grip, height } = HANDLE;

	// Between the rim and the collar, the long sides have one more rib
	const uprights = half > 250 ? [-post, -160, -grip, grip, 160, post] : [-post, -grip, grip, post];
	for (let i = 1; i < uprights.length; i++) {
		box(uprights[i - 1] + r, uprights[i] - r, COLLAR + r, HEIGHT - 5);
	}
	box(-grip + r, grip - r, COLLAR - height + r, COLLAR - r);
	hole(
		[-post + r, FOOT + RIB],
		[post - r, FOOT + RIB],
		[post - r, COLLAR - r],
		[grip + r, COLLAR - r],
		[grip + r, COLLAR - height - r],
		[-grip - r, COLLAR - height - r],
		[-grip - r, COLLAR - r],
		[-post + r, COLLAR - r]
	);
	for (const side of [-1, 1]) {
		const [left, right] = [post + r, end - r].map((x) => x * side).sort((a, b) => a - b);
		box(left, right, COLLAR + r, HEIGHT - 5);
		box(left, right, 112, COLLAR - r);
		for (const y of [15, 40, 64, 89]) box(left, right, y, y + 21);
	}
	return shape;
}

function boxGeometry() {
	const parts: THREE.BufferGeometry[] = [
		// Narrower foot, so that boxes stand in the rim of the one below
		layer(0, FOOT + 4, 18),
		layer(FOOT, HEIGHT - FOOT, DEEP, 4),
		layer(HEIGHT - 5, 5, 0, DEEP + 1)
	];
	for (const turn of [0, 1, 2, 3]) {
		const [half, out] = turn % 2 ? [HALF.z, HALF.x] : [HALF.x, HALF.z];
		const side = extrude(ribs(half), DEEP).translate(0, 0, out - DEEP);
		parts.push(side.rotateY((turn * Math.PI) / 2));
	}
	// Rounded columns close the corners below the collar
	const corner = new THREE.Shape();
	corner.absarc(0, 0, RADIUS, 0, Math.PI / 2, false);
	corner.lineTo(0, RADIUS - DEEP).lineTo(RADIUS - DEEP, 0);
	for (const [x, z, turn] of [[1, -1, 0], [-1, -1, 1], [-1, 1, 2], [1, 1, 3]]) {
		const column = extrude(corner, COLLAR + RIB / 2 - FOOT).rotateX(-Math.PI / 2).rotateY((turn * Math.PI) / 2);
		parts.push(column.translate(x * (HALF.x - RADIUS), FOOT, z * (HALF.z - RADIUS)));
	}
	return mergeGeometries(parts).scale(SCALE, SCALE, SCALE);
}

function lidGeometry() {
	return mergeGeometries([
		// Reaches over the rim of the box
		layer(HEIGHT - 11, 13, -4, 3),
		layer(HEIGHT + 1, 4, -4),
		// Holds the foot of the next box
		layer(HEIGHT + 4, 6, 11, 5)
	]).scale(SCALE, SCALE, SCALE);
}

// Blurs what is behind the plastic with many samples of a fine image. The single one of a coarse image that three.js
// takes jumps from pixel to pixel, so bright lines behind the boxes would flicker while scrolling
const SAMPLES = 20;
/** That image is drawn in a part of the full size, it gets blurred anyway. */
export const BEHIND = 0.5;
const SMOOTH_BLUR = /* glsl */ `
	vec4 getTransmissionSample( const in vec2 fragCoord, const in float roughness, const in float ior ) {
		vec2 full = transmissionSamplerSize / ${BEHIND.toFixed(2)};
		float lod = log2( full.x ) * applyIorToRoughness( roughness, ior );
		vec2 reach = 1.5 * exp2( lod ) / full;
		float fine = max( 0.0, lod - 2.0 + log2( ${BEHIND.toFixed(2)} ) );
		vec4 sum = vec4( 0.0 );
		float weights = 0.0;
		for ( int i = 0; i < ${SAMPLES}; i ++ ) {
			float away = ( float( i ) + 0.5 ) / ${SAMPLES}.0;
			float angle = float( i ) * 2.39996;
			float weight = exp( - 2.5 * away );
			sum += weight * textureLod( transmissionSamplerMap, fragCoord + sqrt( away ) * reach * vec2( cos( angle ), sin( angle ) ), fine );
			weights += weight;
		}
		return sum / weights;
	}
`;

let shapes: { body: THREE.BufferGeometry; lid: THREE.BufferGeometry; plastic: THREE.Material } | undefined;

// All boxes are alike
function shared() {
	const plastic = new THREE.MeshPhysicalMaterial({
		color: '#ffffff',
		// A faint light of its own, how much depends on the room
		emissive: '#f6f9fb',
		emissiveIntensity: 0,
		// Not quite clear, the rest is the milky surface
		transmission: 0.9,
		// Blurs the content, so only colors and shapes shine through
		roughness: 0.36,
		thickness: 0.12,
		ior: 1.45
	});
	plastic.onBeforeCompile = (shader) => {
		const chunk = THREE.ShaderChunk.transmission_pars_fragment.replace(/vec4 getTransmissionSample\([^{]*\{[^}]*\}/, SMOOTH_BLUR);
		shader.fragmentShader = shader.fragmentShader.replace('#include <transmission_pars_fragment>', chunk);
	};
	return { body: boxGeometry(), lid: lidGeometry(), plastic };
}

/** A translucent Euro container with a separate lid. */
export function createEurobox() {
	shapes ??= shared();
	const lid = new THREE.Mesh(shapes.lid, shapes.plastic);
	const group = new THREE.Group().add(new THREE.Mesh(shapes.body, shapes.plastic), lid);
	return { group, lid };
}
