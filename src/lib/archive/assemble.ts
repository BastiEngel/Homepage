import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/** Draws all parts with the same material at once. */
export function assemble<Name extends string>(all: Record<Name, THREE.MeshStandardMaterial>, parts: [Name, THREE.BufferGeometry][]) {
	const result = new THREE.Group();
	for (const name of new Set(parts.map(([name]) => name))) {
		const geometries = parts.filter((part) => part[0] === name).map(([, geometry]) => (geometry.index ? geometry.toNonIndexed() : geometry));
		if (!all[name].map) for (const geometry of geometries) geometry.deleteAttribute('uv');
		const mesh = new THREE.Mesh(mergeGeometries(geometries), all[name]);
		mesh.castShadow = mesh.receiveShadow = true;
		result.add(mesh);
	}
	return result;
}
