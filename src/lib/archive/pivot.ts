import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import type { Item } from './contents';
import { pliers } from './pliers';
// Simplified from the CAD data, only what is visible from outside and one of the five equal legs
import modelUrl from './pivot.glb?url';

// Almost half of the real size, so that it stands under the lid
const SIZE = 0.47;
const BEECH = '#e3b87c';
// The texture coordinates of the wood count in this many millimeters
const UV = 1024;
const VENEER = 340;
// Turned a bit towards the viewer
const SEAT_TURN = 0.5;
// The feet of the five legs just fit between the walls like this
const BASE_TURN = Math.PI / 2;
// A star with five legs is not centered around its column
const MIDDLE = new THREE.Vector3(0, -3.5, -10.6);

function paint(width: number, height: number, draw: (ctx: CanvasRenderingContext2D) => void) {
	const source = document.createElement('canvas');
	source.width = width;
	source.height = height;
	const ctx = source.getContext('2d')!;
	ctx.fillStyle = BEECH;
	ctx.fillRect(0, 0, width, height);
	draw(ctx);
	const map = new THREE.CanvasTexture(source);
	map.colorSpace = THREE.SRGBColorSpace;
	map.wrapS = map.wrapT = THREE.RepeatWrapping;
	map.anisotropy = 8;
	return map;
}

// Broad soft bands and the short dark flecks of beech, all along the grain
function veneerTexture() {
	const map = paint(1024, 1024, (ctx) => {
		// The same wood on every visit
		let seed = 7;
		const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
		for (let i = 0; i < 70; i++) {
			ctx.fillStyle = i % 2 ? 'rgb(255 226 170 / 0.09)' : 'rgb(168 104 48 / 0.06)';
			ctx.fillRect(random() * 1024, 0, 8 + random() * 70, 1024);
		}
		for (let i = 0; i < 5200; i++) {
			ctx.fillStyle = `rgb(140 80 34 / ${0.05 + random() * 0.1})`;
			ctx.fillRect(random() * 1024, random() * 1024, 1.6, 5 + random() * 12);
		}
	});
	map.repeat.setScalar(UV / VENEER);
	return map;
}

// The layers of plywood seen from the side
function plyTexture() {
	const layers = 9;
	return paint(8, 256, (ctx) => {
		for (let i = 0; i < layers; i++) {
			const y = (i * 256) / layers;
			ctx.fillStyle = i % 2 ? '#c08f52' : '#ecca92';
			ctx.fillRect(0, y, 8, 256 / layers);
			ctx.fillStyle = '#84592c';
			if (i) ctx.fillRect(0, y - 3, 8, 6);
		}
	});
}

/** The Pivot stool, taken apart from top to bottom, and pliers. */
export async function pivotItems(): Promise<Item[]> {
	const { scene } = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync(modelUrl);
	const materials: Record<string, THREE.Material> = {
		veneer: new THREE.MeshStandardMaterial({ map: veneerTexture(), roughness: 0.5 }),
		ply: new THREE.MeshStandardMaterial({ map: plyTexture(), roughness: 0.7 }),
		blue: new THREE.MeshStandardMaterial({ color: '#0a38e6', roughness: 0.42 }),
		chrome: new THREE.MeshStandardMaterial({ color: '#d5d7da', roughness: 0.2, metalness: 0.85 }),
		rubber: new THREE.MeshStandardMaterial({ color: '#1b1b1d', roughness: 0.75 })
	};
	scene.traverse((child) => {
		if (!(child instanceof THREE.Mesh)) return;
		child.material = materials[child.material.name];
		child.castShadow = child.receiveShadow = true;
	});

	const up = new THREE.Vector3(0, 1, 0);
	const items: Item[] = [];
	// Away is an angle seen from above, 0 is to the right and a quarter turn is towards the viewer
	function add(name: string, turn: number, away: number) {
		const object = scene.getObjectByName(name)!.clone();
		object.position.applyAxisAngle(up, turn).multiplyScalar(SIZE).add(MIDDLE);
		object.rotation.y = turn;
		object.scale.setScalar(SIZE);
		items.push({ object, away: new THREE.Vector2(Math.cos(away), Math.sin(away)) });
	}

	add('seat', SEAT_TURN, -2.2);
	add('right', SEAT_TURN, -SEAT_TURN);
	add('left', SEAT_TURN, Math.PI - SEAT_TURN);
	add('head', SEAT_TURN, 0.9);
	add('column', SEAT_TURN, -1.2);
	// A small pile in the front right corner, the top one leaves first
	const pile = [
		[pliers('pump'), 158, 36, 118, 1.86, 0.9],
		[pliers('combination'), 176, 22, 120, 1.3, 0.1],
		[pliers('cutter'), 166, 8, 122, -1.42, 0.5]
	] as const;
	for (const [object, x, y, z, turn, away] of pile) {
		object.position.set(x, y, z);
		object.rotation.y = turn;
		items.push({ object, away: new THREE.Vector2(Math.cos(away), Math.sin(away)) });
	}
	// Not one leg after its neighbour, so that they leave to all sides
	const legs = [0, 2, 4, 1, 3].map((i) => BASE_TURN + (i * Math.PI * 2) / 5);
	// The leg in the file points to the left
	const outwards = (turn: number) => Math.PI - turn;
	for (const name of ['clip', 'arm', 'caster']) {
		for (const turn of legs) add(name, turn, outwards(turn));
	}
	add('hub', BASE_TURN, 1.9);
	return items;
}
