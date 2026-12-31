import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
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
// Phones and tablets can't calculate the cloth in every frame. They only blend between shapes that were made before,
// so many from one time to the other
const SHAPES = { count: 14, from: 0.45, to: 2 };

export const isTouch = matchMedia('(pointer: coarse)').matches;

async function load(modelUrl: string, mapUrl: string) {
	const [{ scene }, map] = await Promise.all([
		new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync(modelUrl),
		new THREE.TextureLoader().loadAsync(mapUrl)
	]);
	map.flipY = false;
	map.colorSpace = THREE.SRGBColorSpace;
	map.anisotropy = 8;
	const blend = { value: 0 };
	// Fur doesn't shine at all
	const fur = new THREE.MeshPhysicalMaterial({ map, roughness: 1, specularIntensity: 0, side: THREE.DoubleSide });
	// The scan has only one layer, its back is the lining
	fur.onBeforeCompile = (shader) => {
		shader.uniforms.lining = { value: new THREE.Color(LINING) };
		shader.uniforms.blend = blend;
		shader.vertexShader = shader.vertexShader
			.replace('#include <common>', '#include <common>\nattribute float shade;\nvarying float vShade;')
			.replace('#include <begin_vertex>', '#include <begin_vertex>\nvShade = shade;');
		shader.fragmentShader = shader.fragmentShader
			.replace('#include <common>', '#include <common>\nuniform vec3 lining;\nvarying float vShade;')
			.replace('#include <map_fragment>', '#include <map_fragment>\ndiffuseColor.rgb = gl_FrontFacing ? diffuseColor.rgb * vShade : lining;');
		if (!isTouch) return;
		shader.vertexShader = shader.vertexShader
			.replace('#include <common>', '#include <common>\nuniform float blend;\nattribute vec3 nextPosition;\nattribute vec3 nextNormal;\nattribute float nextShade;')
			.replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\nobjectNormal = mix(normal, nextNormal, blend);')
			.replace('vShade = shade;', 'vShade = mix(shade, nextShade, blend);\ntransformed = mix(position, nextPosition, blend);');
	};
	let geometry = new THREE.BufferGeometry();
	scene.traverse((child) => {
		if (child instanceof THREE.Mesh) geometry = child.geometry;
	});
	return { geometry, fur, blend };
}

/** The same movement without swinging, the graphics card does all of it. */
async function stiffen(geometry: THREE.BufferGeometry, blend: { value: number }, shape: ReturnType<typeof drape>['shape']) {
	const shapes: ReturnType<typeof shape>[] = [];
	const { count, from, to } = SHAPES;
	for (let i = 0; i < count; i++) {
		// The last one is at rest
		shapes.push(await soon(() => shape(i < count - 1 ? from + ((to - from) * i) / (count - 1) : 9)));
		for (const attribute of Object.values(shapes[i])) attribute.setUsage(THREE.StaticDrawUsage);
	}
	let shown = -1;
	return (time: number) => {
		const at = THREE.MathUtils.clamp((time - from) / (to - from), 0, 1) * (count - 1);
		const index = Math.min(count - 2, Math.floor(at));
		blend.value = at - index;
		if (index === shown) return;
		shown = index;
		const [now, next] = [shapes[index], shapes[index + 1]];
		geometry.setAttribute('position', now.position).setAttribute('normal', now.normal).setAttribute('shade', now.shade);
		geometry.setAttribute('nextPosition', next.position).setAttribute('nextNormal', next.normal).setAttribute('nextShade', next.shade);
	};
}

async function coat(modelUrl: string, mapUrl: string, x = 0): Promise<Item[]> {
	const { geometry, fur, blend } = await load(modelUrl, mapUrl);
	const cloth = await soon(() => drape(geometry, SIZE));
	const unfold = isTouch ? await stiffen(geometry, blend, cloth.shape) : cloth.unfold;
	await nextFrame();
	unfold(0, new THREE.Matrix4());
	const mesh = new THREE.Mesh(geometry, fur);
	mesh.castShadow = !isTouch;
	mesh.receiveShadow = true;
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
