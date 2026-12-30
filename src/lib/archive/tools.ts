import * as THREE from 'three';
import { group, lathe, metal, plain } from './contents';

// The tools of a wood workshop in millimeters, they all lie flat on the ground except for the bottle

const steel = new THREE.MeshStandardMaterial({ color: '#4a4d52', roughness: 0.42, metalness: 0.7 });
const blade = new THREE.MeshStandardMaterial({ color: '#b9bdc2', roughness: 0.36, metalness: 0.75, side: THREE.DoubleSide });

function print(width: number, height: number, draw: (ctx: CanvasRenderingContext2D) => void) {
	const source = document.createElement('canvas');
	source.width = width;
	source.height = height;
	draw(source.getContext('2d')!);
	const map = new THREE.CanvasTexture(source);
	map.colorSpace = THREE.SRGBColorSpace;
	map.anisotropy = 8;
	return map;
}

const curve = (points: number[][]) => new THREE.CatmullRomCurve3(points.map(([x, y]) => new THREE.Vector3(x, y, 0)), true, 'centripetal').getSpacedPoints(120).map(({ x, y }) => new THREE.Vector2(x, y));

/** A handsaw, its blade points along x and the teeth towards the viewer. */
export function handsaw() {
	const outline = new THREE.Shape();
	outline.moveTo(-6, 104);
	outline.lineTo(405, 52);
	outline.quadraticCurveTo(418, 50, 420, 36);
	outline.lineTo(420, 4);
	const tooth = 6;
	for (let x = 420; x > 24; x -= tooth) {
		outline.lineTo(x - 1.5, 0);
		outline.lineTo(x - tooth, 4.4);
	}
	outline.lineTo(-6, 6);
	const sheet = new THREE.ExtrudeGeometry(outline, { depth: 1.6, bevelEnabled: false }).translate(0, 0, -0.8);

	const grip = new THREE.Shape(curve([
		[34, 98], [0, 113], [-38, 114], [-78, 124], [-116, 121], [-122, 108], [-106, 94], [-99, 66], [-104, 38], [-122, 18], [-120, 2], [-96, -5], [-60, 4], [-20, -3], [22, 4], [44, 24], [32, 50], [46, 76]
	]));
	grip.holes.push(new THREE.Path(curve([[-34, 88], [-62, 90], [-70, 64], [-72, 36], [-58, 24], [-34, 27], [-24, 44], [-30, 62], [-24, 78]]).reverse()));
	const wood = print(256, 256, (ctx) => {
		ctx.fillStyle = '#a8662f';
		ctx.fillRect(0, 0, 256, 256);
		for (let i = 0; i < 90; i++) {
			ctx.strokeStyle = i % 3 ? 'rgb(92 48 18 / 0.28)' : 'rgb(222 160 92 / 0.3)';
			ctx.lineWidth = 0.6 + (i % 4) * 0.7;
			const y = (i * 47) % 256;
			ctx.beginPath();
			ctx.moveTo(0, y);
			ctx.bezierCurveTo(80, y + 14, 170, y - 12, 256, y + 5);
			ctx.stroke();
		}
	});
	wood.wrapS = wood.wrapT = THREE.RepeatWrapping;
	wood.repeat.set(0.008, 0.008);
	const handle = new THREE.ExtrudeGeometry(grip, { depth: 12, bevelSize: 5, bevelThickness: 5, bevelSegments: 5, bevelOffset: -5 }).translate(0, 0, -6);
	const bolts = [[20, 84], [14, 54], [22, 24]].map(([x, y]) => new THREE.CylinderGeometry(6, 6, 24, 24).rotateX(Math.PI / 2).translate(x, y, 0));
	const brass = new THREE.MeshStandardMaterial({ color: '#d9a94e', roughness: 0.35, metalness: 0.35 });
	const parts: [THREE.BufferGeometry, THREE.Material][] = [[sheet, blade], [handle, new THREE.MeshStandardMaterial({ map: wood, roughness: 0.5 })]];
	for (const bolt of bolts) parts.push([bolt, brass]);
	for (const [geometry] of parts) geometry.translate(-150, -55, 0).rotateX(-Math.PI / 2).translate(0, 12, 0);
	return group(...parts);
}

/** A hammer, its handle points towards the viewer. */
export function hammer() {
	const side = new THREE.Shape([[-52, -11], [-52, 11], [-49, 13.5], [-32, 13.5], [-28, 11.5], [-18, 11.5], [-13, 13.5], [13, 13.5], [58, 2.5], [58, -2.5], [13, -13.5], [-13, -13.5], [-18, -11.5], [-28, -11.5], [-32, -13.5], [-49, -13.5]].map(([x, y]) => new THREE.Vector2(x, y)));
	const head = new THREE.ExtrudeGeometry(side, { depth: 23, bevelSize: 1.5, bevelThickness: 1.5, bevelSegments: 2, bevelOffset: -1.5 }).translate(0, 0, -11.5).rotateX(-Math.PI / 2);
	const shaft = lathe([[0, -17], [9, -17], [9, 20], [8, 60], [8.4, 130]], 32);
	const grip = lathe([[8.6, 122], [11.5, 126], [12, 150], [13.6, 190], [12.6, 225], [13.4, 262], [16, 284], [14, 294], [0, 296]], 32);
	const rings = [0, 1, 2, 3, 4].map((i) => new THREE.TorusGeometry(13, 1.1, 8, 32).rotateX(Math.PI / 2).translate(0, 168 + i * 13, 0));
	const rubber = plain('#1c1d20', 0.85);
	const parts: [THREE.BufferGeometry, THREE.Material][] = [[shaft, plain('#2461a8', 0.5)], [grip, rubber]];
	for (const ring of rings) parts.push([ring, rubber]);
	// Oval, so it doesn't turn in the hand
	for (const [geometry] of parts) geometry.scale(0.86, 1, 1.12).rotateX(Math.PI / 2);
	parts.push([head, steel]);
	for (const [geometry] of parts) geometry.translate(0, 14, -130);
	return group(...parts);
}

/** A bottle of wood glue with its nozzle. */
export function glue() {
	const body = lathe([[0, 0], [30, 0], [33, 3], [33, 128], [31, 142], [22, 156], [15, 161], [15, 168], [0, 168]]);
	const cap = lathe([[17, 164], [17, 180], [14, 183], [8, 187], [4.5, 212], [3.4, 216], [0, 216]]);
	const label = print(1024, 480, (ctx) => {
		ctx.fillStyle = '#1f4f9c';
		ctx.fillRect(0, 0, 1024, 480);
		ctx.fillStyle = '#f4cb1f';
		ctx.fillRect(0, 380, 1024, 100);
		ctx.textAlign = 'center';
		for (const x of [256, 768]) {
			ctx.fillStyle = '#ffffff';
			ctx.font = '900 104px "Arial Black", Arial, sans-serif';
			ctx.fillText('HOLZ', x, 180, 420);
			ctx.fillText('LEIM', x, 290, 420);
			ctx.fillStyle = '#1d1d20';
			ctx.font = '700 44px Arial, sans-serif';
			ctx.fillText('wasserfest', x, 446);
		}
	});
	return group(
		[body, plain('#f3f0e8', 0.4)],
		[cap, plain('#d23c46', 0.45)],
		[new THREE.CylinderGeometry(33.4, 33.4, 92, 48, 1, true).translate(0, 68, 0), new THREE.MeshStandardMaterial({ map: label, roughness: 0.45 })]
	);
}

/** A folding rule, the last parts are open. */
export function foldingRule() {
	const [length, wide, thick] = [232, 16, 3.3];
	// From one joint to the next
	const reach = length - 14;
	const scale = (part: number) =>
		print(1024, 72, (ctx) => {
			ctx.fillStyle = '#f0c93a';
			ctx.fillRect(0, 0, 1024, 72);
			ctx.fillStyle = '#1d1d20';
			ctx.textAlign = 'center';
			const cm = 1024 / 23.2;
			for (let mm = 0; mm < 232; mm++) {
				const long = mm % 10 === 0 ? 24 : mm % 5 === 0 ? 17 : 11;
				for (const y of [0, 72 - long]) ctx.fillRect((mm * cm) / 10, y, 1.4, long);
			}
			for (let i = 1; i < 23; i++) {
				const number = part * 20 + i;
				ctx.fillStyle = number % 10 ? '#1d1d20' : '#c8202c';
				ctx.font = '700 25px Arial, sans-serif';
				ctx.fillText(String(number), i * cm, 45);
			}
		});
	const wood = plain('#e3b92f', 0.6);
	const result = new THREE.Group();
	const joint = new THREE.Vector3();
	// How far each part is turned against the one before, folded is half a turn
	const folds = [0, 1, 1, 1, 1, 1, 0.84, 0.72].map((turn) => turn * Math.PI);
	let angle = 0;
	folds.forEach((fold, i) => {
		angle += fold;
		const face = new THREE.MeshStandardMaterial({ map: scale(i), roughness: 0.5 });
		const slat = new THREE.Mesh(new THREE.BoxGeometry(length, thick - 0.2, wide).translate(reach / 2, thick / 2, 0), [wood, wood, face, face, wood, wood]);
		const rivet = new THREE.Mesh(new THREE.CylinderGeometry(4.6, 4.6, thick + 0.5, 20).translate(0, thick / 2, 0), metal);
		const part = new THREE.Group().add(slat, rivet);
		slat.castShadow = slat.receiveShadow = true;
		part.position.copy(joint).setY(i * thick);
		part.rotation.y = angle;
		result.add(part);
		joint.add(new THREE.Vector3(Math.cos(angle) * reach, 0, -Math.sin(angle) * reach));
	});
	for (const part of result.children) part.position.x -= reach / 2;
	return result;
}
