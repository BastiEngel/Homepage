import * as THREE from 'three';
import { group, type Item } from './contents';
// Unrolled from the 3D scan, without the light that was on it
import copperUrl from './ato.webp?url';
// How far the copper is away from the middle, in micrometers, row by row from the top
import radiiUrl from './ato.bin?url';

const AROUND = 320;
const ROWS = 200;
const HEIGHT = 150;
// It would get lost in the box, the real one is this many times smaller
const SIZE = 1.7;

/** The tea canister with its lid. */
export async function atoItems(): Promise<Item[]> {
	const [map, response] = await Promise.all([new THREE.TextureLoader().loadAsync(copperUrl), fetch(radiiUrl)]);
	const radii = new Uint16Array(await response.arrayBuffer());
	map.colorSpace = THREE.SRGBColorSpace;
	map.wrapS = THREE.RepeatWrapping;
	map.anisotropy = 8;

	// A ring for each row, a bit closer to the middle if needed
	const rings = (rows: { row: number; y: number; less?: number; scale?: number }[]) => {
		const positions: number[] = [];
		const uvs: number[] = [];
		const index: number[] = [];
		rows.forEach(({ row, y, less = 0, scale = 1 }, i) => {
			for (let j = 0; j <= AROUND; j++) {
				const angle = (j / AROUND - 0.5) * Math.PI * 2;
				const radius = (radii[row * AROUND + (j % AROUND)] / 1000 - less) * scale;
				positions.push(Math.sin(angle) * radius, y, Math.cos(angle) * radius);
				uvs.push(j / AROUND, 1 - row / (ROWS - 1));
				if (!i || j === AROUND) continue;
				const a = (i - 1) * (AROUND + 1) + j;
				index.push(a, a + AROUND + 1, a + 1, a + 1, a + AROUND + 1, a + AROUND + 2);
			}
		});
		const geometry = new THREE.BufferGeometry();
		geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
		geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
		geometry.setIndex(index);
		geometry.computeVertexNormals();
		// Closes the seam, where the first and the last column meet
		const { normal } = geometry.attributes;
		const [first, last] = [new THREE.Vector3(), new THREE.Vector3()];
		for (let i = 0; i < rows.length; i++) {
			const a = i * (AROUND + 1);
			first.fromBufferAttribute(normal, a).add(last.fromBufferAttribute(normal, a + AROUND)).normalize();
			for (const n of [a, a + AROUND]) normal.setXYZ(n, first.x, first.y, first.z);
		}
		return geometry;
	};
	const wall = rings(Array.from({ length: ROWS }, (_, row) => ({ row, y: HEIGHT * (1 - row / (ROWS - 1)) })));
	const edge = rings([{ row: 0, y: HEIGHT + 0.9, less: 0.9 }, { row: 0, y: HEIGHT }]);
	const top = rings([{ row: 0, y: HEIGHT + 0.9, scale: 0 }, { row: 0, y: HEIGHT + 0.9, less: 0.9 }]);
	const bottom = rings([{ row: ROWS - 1, y: 0 }, { row: ROWS - 1, y: 0, scale: 0 }]);

	const copper = new THREE.MeshStandardMaterial({ map, bumpMap: map, bumpScale: 1.5, roughness: 0.4, metalness: 0.75 });
	const sheet = new THREE.MeshStandardMaterial({ color: '#b9805c', roughness: 0.36, metalness: 0.75 });
	const canister = group([wall, copper], [edge, sheet], [top, sheet], [bottom, sheet]);
	// Turns around its middle
	canister.position.y = (-HEIGHT * SIZE) / 2;
	canister.scale.setScalar(SIZE);
	canister.rotation.y = 2.3;
	const object = new THREE.Group().add(canister);
	object.position.set(0, (HEIGHT * SIZE) / 2, 0);
	return [{ object, away: new THREE.Vector2(1, 0.3).normalize(), profile: true }];
}
