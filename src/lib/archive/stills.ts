import * as THREE from 'three';
import { BOX } from './eurobox';
import dayUrl from './stills/day.webp?url';
import nightUrl from './stills/night.webp?url';
import taken from './stills/stills.json';

// Closed boxes only show blurred colors. Pictures of their contents are enough for that, the objects
// themselves are built when somebody stops at a box. scripts/capture-stills.mjs takes the pictures
/** From where they are taken, this is about how the boxes are seen in the archive. */
export const STILL = { around: -0.36, down: 0.3, distance: 11, width: 3.1, height: 2.5 };
/** The place of each one in the image, and how much darker the contents are without the lamp in the box. */
export const TILE = { width: 372, height: 300, columns: 5 };
/** The lamp is brighter than white, so everything is stored darker. */
export const RANGE = 3;
// Comes this much closer to the viewer, or the path below the box would cut through it
const CLOSER = 0.75;

/** The one of a box below the main one. */
export const stillName = (id: string, below?: number) => (below === undefined ? id : `${id}/${below + 1}`);

const textures = new Map<string, Promise<THREE.Texture>>();
const load = (url: string) => {
	if (!textures.has(url)) {
		const loading = new THREE.TextureLoader().loadAsync(url).then((map) => {
			map.colorSpace = THREE.SRGBColorSpace;
			return map;
		});
		textures.set(url, loading);
	}
	return textures.get(url)!;
};

export type Still = NonNullable<ReturnType<typeof createStill>>;

/** Stands in the middle of a box, a new box has none until the pictures are taken again. */
export function createStill(name: string) {
	const index = (taken.names as string[]).indexOf(name);
	if (index < 0) return;
	const geometry = new THREE.PlaneGeometry(STILL.width, STILL.height);
	const rows = Math.ceil(taken.names.length / TILE.columns);
	const [column, row] = [index % TILE.columns, Math.floor(index / TILE.columns)];
	const { uv } = geometry.attributes;
	for (let i = 0; i < uv.count; i++) uv.setXY(i, (column + uv.getX(i)) / TILE.columns, (rows - 1 - row + uv.getY(i)) / rows);
	const material = new THREE.MeshBasicMaterial({ alphaTest: 0.5, depthWrite: false });
	material.onBeforeCompile = (shader) => {
		shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vPlace;\nvarying vec3 vEye;').replace(
			'#include <project_vertex>',
			`#include <project_vertex>
			vec4 closer = projectionMatrix * (mvPosition + vec4(0.0, 0.0, ${CLOSER.toFixed(2)}, 0.0));
			gl_Position.z = closer.z / closer.w * gl_Position.w;
			vPlace = (modelMatrix * vec4(transformed, 1.0)).xyz - modelMatrix[3].xyz;
			vEye = cameraPosition - modelMatrix[3].xyz;`
		);
		// Only where one looks into the box, from other angles the picture would stick out of it
		shader.fragmentShader = shader.fragmentShader
			.replace('#include <common>', '#include <common>\nvarying vec3 vPlace;\nvarying vec3 vEye;')
			.replace(
				'#include <map_fragment>',
				`#include <map_fragment>
				vec3 way = 1.0 / (vPlace - vEye);
				vec3 inside = vec3(${[BOX.inner.width / 2, BOX.height / 2 - BOX.inner.floor, BOX.inner.depth / 2].map((size) => size.toFixed(3)).join(', ')});
				vec3 enter = min((-inside - vEye) * way, (inside - vEye) * way);
				vec3 leave = max((-inside - vEye) * way, (inside - vEye) * way);
				if (max(enter.x, max(enter.y, enter.z)) > min(leave.x, min(leave.y, leave.z))) discard;`
			);
	};
	const mesh = new THREE.Mesh(geometry, material);
	mesh.name = 'still';
	mesh.position.y = BOX.height / 2;
	mesh.rotation.set(-STILL.down, STILL.around, 0, 'YXZ');
	// After the path, which it covers
	mesh.renderOrder = 1;
	mesh.visible = false;
	let dim = 1;
	return {
		mesh,
		async setDark(dark: boolean) {
			dim = dark ? taken.dim.night : taken.dim.day;
			const map = await load(dark ? nightUrl : dayUrl);
			const first = !material.map;
			material.map = map;
			if (first) material.needsUpdate = true;
		},
		/** From 0 to 1, how bright the lamp in the box is. */
		light(lit: number) {
			material.color.setScalar(RANGE * (dim + (1 - dim) * lit));
		}
	};
}
