import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import type { Item } from './contents';
import { person } from './people';
// Simplified from the CAD data in real millimeters, equal bins and concrete blocks share their geometry
import modelUrl from './binvisible.glb?url';

/** What is in a further box of the project. */
export interface Neighbour {
	content: THREE.Object3D;
}

interface Place {
	x: number;
	z: number;
	turn?: number;
}

// All five in the same scale, Highpoint just fits under the lid
const SIZE = 0.145;

// The label covers the lower left of each box
const MAIN: Record<string, Place> = { seesaw: { x: 112, z: 30 }, hopper: { x: -170, z: -100 } };
/** What the label of the main box says about its content. */
export const NAMES = ['Weigh', 'Echo'];
/** The boxes below the main one. */
export const NEIGHBOURS: { names: string[]; places: Record<string, Place> }[] = [
	{ names: ['Highpoint', 'Signature'], places: { poles: { x: -130, z: -30 }, sign: { x: 130, z: 30, turn: -0.35 } } },
	{ names: ['Trace'], places: { row: { x: 90, z: -10 } } }
];

// Put away on the left of Trace, one behind the other
function people() {
	const figures = [person(1830), person(1760), person(1690, true)];
	figures.forEach((figure, i) => {
		figure.position.set(-222, 0, -130 + i * 105);
		figure.scale.setScalar(SIZE);
	});
	return figures;
}

// The parts of Weigh and Echo in the order in which they leave the box
const ORDER = [
	'seesaw-bin-0', 'hopper-basket', 'seesaw-bin-1', 'hopper-tub',
	'seesaw-frame', 'hopper-frame', 'seesaw-block', 'hopper-block'
];

// Pale concrete with pebbles
function concrete() {
	const source = document.createElement('canvas');
	source.width = source.height = 512;
	const ctx = source.getContext('2d')!;
	ctx.fillStyle = '#bdb2a6';
	ctx.fillRect(0, 0, 512, 512);
	// The same stone on every visit
	let seed = 11;
	const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
	const colors = ['#b1a599', '#c8beb2', '#b8aa9d', '#c4b8ac'];
	for (let i = 0; i < 2600; i++) {
		const dark = i % 24 === 0;
		ctx.fillStyle = dark ? '#746b63' : colors[i % 4];
		ctx.globalAlpha = dark ? 0.8 : 0.5;
		ctx.beginPath();
		const size = dark ? 1 + random() * 2 : 2 + random() * 8;
		ctx.ellipse(random() * 512, random() * 512, size, size * 0.7, random() * 3, 0, Math.PI * 2);
		ctx.fill();
	}
	const map = new THREE.CanvasTexture(source);
	map.colorSpace = THREE.SRGBColorSpace;
	map.wrapS = map.wrapT = THREE.RepeatWrapping;
	map.anisotropy = 4;
	return new THREE.MeshStandardMaterial({ map, roughness: 0.9 });
}

// Projects the texture along the main direction of every face, half a meter wide
function project(mesh: THREE.Mesh) {
	const geometry = mesh.geometry.toNonIndexed();
	const { position } = geometry.attributes;
	const uv = new Float32Array(position.count * 2);
	const [a, b, c] = [0, 1, 2].map(() => new THREE.Vector3());
	mesh.updateWorldMatrix(true, false);
	for (let i = 0; i < position.count; i += 3) {
		const corners = [a, b, c].map((corner, k) => corner.fromBufferAttribute(position, i + k).applyMatrix4(mesh.matrixWorld));
		const normal = new THREE.Triangle(a, b, c).getNormal(new THREE.Vector3());
		const [x, y, z] = normal.toArray().map(Math.abs);
		corners.forEach((corner, k) => {
			const flat = y > x && y > z ? [corner.x, corner.z] : x > z ? [corner.z, corner.y] : [corner.x, corner.y];
			uv.set([flat[0] / 500, flat[1] / 500], (i + k) * 2);
		});
	}
	geometry.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
	mesh.geometry = geometry;
}

/** Weigh and Echo taken apart for the main box and the contents of the two boxes below it. */
export async function binvisibleItems(): Promise<{ items: Item[]; neighbours: Neighbour[] }> {
	const { scene } = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync(modelUrl);
	const materials: Record<string, THREE.Material> = {
		orange: new THREE.MeshStandardMaterial({ color: '#ff7a1c', roughness: 0.38 }),
		inside: new THREE.MeshStandardMaterial({ color: '#8c2204', roughness: 0.8 }),
		blue: new THREE.MeshStandardMaterial({ color: '#221cf0', roughness: 0.42 }),
		ink: new THREE.MeshStandardMaterial({ color: '#25292d', roughness: 0.6 }),
		white: new THREE.MeshStandardMaterial({ color: '#f4f4f2', roughness: 0.5 }),
		steel: new THREE.MeshStandardMaterial({ color: '#c3c7cb', roughness: 0.35, metalness: 0.7 }),
		mesh: new THREE.MeshStandardMaterial({ color: '#5a5f66', roughness: 0.6, side: THREE.DoubleSide }),
		concrete: concrete()
	};
	scene.traverse((child) => {
		if (!(child instanceof THREE.Mesh)) return;
		const { name } = child.material;
		child.material = materials[name];
		child.castShadow = child.receiveShadow = true;
		if (name === 'concrete') project(child);
	});
	const place = (name: string, { x, z, turn = 0 }: Place) => {
		const model = scene.getObjectByName(name)!;
		model.position.set(x, 0, z);
		model.rotation.y = turn;
		model.scale.setScalar(SIZE);
		model.updateMatrix();
		return model;
	};
	const neighbours = NEIGHBOURS.map(({ places }) => ({
		content: new THREE.Group().add(...Object.entries(places).map(([name, at]) => place(name, at)))
	}));
	neighbours[1].content.add(...people());
	for (const [name, at] of Object.entries(MAIN)) {
		const model = place(name, at);
		for (const part of [...model.children]) {
			part.applyMatrix4(model.matrix);
			scene.add(part);
		}
	}
	const items = ORDER.map((name, i) => {
		const object = scene.getObjectByName(name)!;
		// Away from the middle, neighbours a bit apart from each other
		const angle = Math.atan2(object.position.z, object.position.x) + ((i % 3) - 1) * 0.35;
		return { object, away: new THREE.Vector2(Math.cos(angle), Math.sin(angle)) };
	});
	return { items, neighbours };
}
