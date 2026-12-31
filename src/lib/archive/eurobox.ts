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
// How often the grain repeats per unit and how much it bends the light
const GRAIN = { fine: 1.6, rough: 0.5, waves: 0.12, soft: 0.03 };
// How much of the light behind it the plastic scatters
const GLOW = 0.65;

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

// The surface is as rough as if it was sandblasted, fine grain with soft waves below it
function grainMap() {
	const size = 256;
	const data = new Uint8Array(size * size * 4);
	for (let i = 0; i < data.length; i++) data[i] = Math.random() * 256;
	const map = new THREE.DataTexture(data, size, size);
	map.wrapS = map.wrapT = THREE.RepeatWrapping;
	map.magFilter = THREE.LinearFilter;
	// Gets smooth in the distance instead of flickering
	map.minFilter = THREE.LinearMipmapLinearFilter;
	map.generateMipmaps = true;
	map.needsUpdate = true;
	return map;
}

function milky(material: THREE.MeshPhysicalMaterial) {
	const grain = { value: grainMap() };
	material.onBeforeCompile = (shader) => {
		shader.uniforms.grain = grain;
		shader.vertexShader = shader.vertexShader
			.replace('#include <common>', '#include <common>\nvarying vec3 vPlace;\nvarying vec3 vSide;')
			.replace('#include <begin_vertex>', '#include <begin_vertex>\nvPlace = position;\nvSide = normal;');
		shader.fragmentShader = shader.fragmentShader
			.replace('#include <common>', '#include <common>\nuniform sampler2D grain;\nvarying vec3 vPlace;\nvarying vec3 vSide;')
			.replace(
				'#include <normal_fragment_maps>',
				/* glsl */ `#include <normal_fragment_maps>
				vec3 side = abs(vSide);
				vec2 spot = side.y > max(side.x, side.z) ? vPlace.xz : side.x > side.z ? vPlace.zy : vPlace.xy;
				vec3 bumps = (texture2D(grain, spot * ${GRAIN.fine.toFixed(2)}).xyz - 0.5) * ${GRAIN.rough.toFixed(2)}
					+ (texture2D(grain, spot * ${GRAIN.waves.toFixed(2)}).xyz - 0.5) * ${GRAIN.soft.toFixed(2)};
				normal = normalize(normal + bumps);`
			)
			// Light from the other side is scattered in the plastic and makes it glow
			.replace(
				'#include <lights_fragment_end>',
				/* glsl */ `#include <lights_fragment_end>
				#if NUM_POINT_LIGHTS > 0
				for (int i = 0; i < NUM_POINT_LIGHTS; i++) {
					getPointLightInfo(pointLights[i], geometryPosition, directLight);
					float through = 0.35 + 0.65 * saturate(dot(-geometryNormal, directLight.direction));
					// Not dazzling where a lamp is right behind it
					reflectedLight.directDiffuse += directLight.color / (1.0 + 0.12 * directLight.color.g) * through * ${GLOW.toFixed(2)} * BRDF_Lambert(material.diffuseColor);
				}
				#endif`
			);
	};
	return material;
}

let shapes: { body: THREE.BufferGeometry; lid: THREE.BufferGeometry; plastic: THREE.Material } | undefined;

// All boxes are alike
function shared() {
	const plastic = milky(new THREE.MeshPhysicalMaterial({
		color: '#f4f7f8',
		// Not quite clear, the rest is the milky surface
		transmission: 0.85,
		// Blurs the content, so only colors and shapes shine through
		roughness: 0.47,
		thickness: 0.2,
		ior: 1.5
	}));
	return { body: boxGeometry(), lid: lidGeometry(), plastic };
}

/** A translucent Euro container with a separate lid. */
export function createEurobox() {
	shapes ??= shared();
	const lid = new THREE.Mesh(shapes.lid, shapes.plastic);
	const group = new THREE.Group().add(new THREE.Mesh(shapes.body, shapes.plastic), lid);
	return { group, lid };
}
