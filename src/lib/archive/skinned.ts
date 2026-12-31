import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { drape } from './cloth';
import type { Item } from './contents';
import { nextFrame, soon } from './soon';
// Cut out of the 3D scans, front towards the viewer, in millimeters
import sleevesUrl from './skinned-1.glb?url';
import sleevesMap from './skinned-1.webp?url';
import vestUrl from './skinned-2.glb?url';
import vestMap from './skinned-2.webp?url';

// Smaller than the real ones, so that they fit between the walls when they are folded
const SIZE = 0.6;
const LINING = '#33241f';

async function load(modelUrl: string, mapUrl: string) {
	const [{ scene }, map] = await Promise.all([
		new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync(modelUrl),
		new THREE.TextureLoader().loadAsync(mapUrl)
	]);
	map.flipY = false;
	map.colorSpace = THREE.SRGBColorSpace;
	map.anisotropy = 8;
	// Fur doesn't shine at all
	const fur = new THREE.MeshPhysicalMaterial({ map, roughness: 1, specularIntensity: 0, side: THREE.DoubleSide });
	// The scan has only one layer, its back is the lining
	fur.onBeforeCompile = (shader) => {
		shader.uniforms.lining = { value: new THREE.Color(LINING) };
		shader.vertexShader = shader.vertexShader
			.replace('#include <common>', '#include <common>\nattribute float shade;\nvarying float vShade;')
			.replace('#include <begin_vertex>', '#include <begin_vertex>\nvShade = shade;');
		shader.fragmentShader = shader.fragmentShader
			.replace('#include <common>', '#include <common>\nuniform vec3 lining;\nvarying float vShade;')
			.replace('#include <map_fragment>', '#include <map_fragment>\ndiffuseColor.rgb = gl_FrontFacing ? diffuseColor.rgb * vShade : lining;');
	};
	let geometry = new THREE.BufferGeometry();
	scene.traverse((child) => {
		if (child instanceof THREE.Mesh) geometry = child.geometry;
	});
	return { geometry, fur };
}

async function coat(modelUrl: string, mapUrl: string, x = 0): Promise<Item[]> {
	const { geometry, fur } = await load(modelUrl, mapUrl);
	const unfold = await soon(() => drape(geometry, SIZE));
	await nextFrame();
	unfold(0, new THREE.Matrix4());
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

/** The scan of a project as it is, without folds. */
export async function scanOf(id: string) {
	const { geometry, fur } = await (id === 'skinned' ? load(sleevesUrl, sleevesMap) : load(vestUrl, vestMap));
	const { count } = geometry.getAttribute('position');
	geometry.setAttribute('shade', new THREE.BufferAttribute(new Float32Array(count).fill(1), 1));
	// The texture splits points at its seams, without it they share their normal
	const bare = new THREE.BufferGeometry().setAttribute('position', geometry.getAttribute('position')).setIndex(geometry.index);
	const whole = mergeVertices(bare, 0.1);
	whole.computeVertexNormals();
	const normals = new Float32Array(count * 3);
	geometry.index!.array.forEach((point, i) => {
		const same = whole.index!.getX(i);
		for (let axis = 0; axis < 3; axis++) normals[point * 3 + axis] = whole.getAttribute('normal').getComponent(same, axis);
	});
	geometry.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
	geometry.center();
	return new THREE.Mesh(geometry, fur);
}
