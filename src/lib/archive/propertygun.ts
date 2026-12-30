import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { group, lathe, metal, plain, type Item } from './contents';

// Modeled after photos in its real size, the middle of the long bar above the handle is the origin.
// It aims along -x, the bar lies behind the tube.
const SIZE = 0.8;
const BAR = { front: -275, back: 365, height: 42, thick: 22 };
const TUBE = { front: -238, y: 24, z: 84 };
const FLOOR = -153;

type Part = [THREE.BufferGeometry, THREE.Material];

function paint(width: number, height: number, draw: (ctx: CanvasRenderingContext2D) => void, color = true) {
	const source = document.createElement('canvas');
	source.width = width;
	source.height = height;
	draw(source.getContext('2d')!);
	const map = new THREE.CanvasTexture(source);
	map.wrapS = map.wrapT = THREE.RepeatWrapping;
	map.anisotropy = 8;
	if (color) map.colorSpace = THREE.SRGBColorSpace;
	return map;
}

// The same on every visit
const dice = (seed: number) => () => (seed = (seed * 16807) % 2147483647) / 2147483647;

// Pine with its wavy year rings along the board
function pine(seed: number) {
	const random = dice(seed);
	const map = paint(2048, 128, (ctx) => {
		ctx.fillStyle = '#e6c08a';
		ctx.fillRect(0, 0, 2048, 128);
		const phase = random() * 6;
		// The rings are cut open where the board leaves the middle of the tree
		for (let y = -90; y < 220; y += 5 + random() * 9) {
			ctx.strokeStyle = `rgb(178 112 52 / ${0.18 + random() * 0.34})`;
			ctx.lineWidth = 1 + random() * 3;
			ctx.beginPath();
			for (let x = 0; x <= 2048; x += 16) {
				const wave = Math.sin(x / 330 + phase) * 22 + Math.sin(x / 120 + phase * 2) * 5;
				ctx.lineTo(x, y + wave * (0.4 + Math.abs(y - 64) / 110));
			}
			ctx.stroke();
		}
		for (let i = 0; i < 900; i++) {
			ctx.fillStyle = `rgb(140 88 42 / ${0.05 + random() * 0.1})`;
			ctx.fillRect(random() * 2048, random() * 128, 10 + random() * 50, 1);
		}
	});
	return new THREE.MeshStandardMaterial({ map, roughness: 0.68 });
}

const endGrain = () =>
	new THREE.MeshStandardMaterial({
		roughness: 0.85,
		map: paint(128, 128, (ctx) => {
			ctx.fillStyle = '#d2a56c';
			ctx.fillRect(0, 0, 128, 128);
			ctx.strokeStyle = 'rgb(138 84 38 / 0.5)';
			for (let radius = 60; radius < 260; radius += 11) {
				ctx.lineWidth = 2 + (radius % 3);
				ctx.beginPath();
				ctx.arc(-40, 190, radius, 0, Math.PI * 2);
				ctx.stroke();
			}
		})
	});

// A board along x, only its short sides show the end grain
function board(length: number, height: number, thick: number, wood: THREE.Material, end: THREE.Material) {
	const mesh = new THREE.Mesh(new THREE.BoxGeometry(length, height, thick), [end, end, wood, wood, wood, wood]);
	mesh.castShadow = mesh.receiveShadow = true;
	return mesh;
}

// Profiles are drawn from the front to the back, this turns them so that they aim along -x
const aim = (geometry: THREE.BufferGeometry) => geometry.rotateZ(-Math.PI / 2);

function tube() {
	const random = dice(5);
	const paper = new THREE.MeshStandardMaterial({
		color: '#ffffff',
		roughness: 0.95,
		map: paint(512, 512, (ctx) => {
			ctx.fillStyle = '#3a393d';
			ctx.fillRect(0, 0, 512, 512);
			for (let i = 0; i < 9000; i++) {
				ctx.fillStyle = i % 2 ? 'rgb(255 255 255 / 0.05)' : 'rgb(0 0 0 / 0.12)';
				ctx.fillRect(random() * 512, random() * 512, 2, 2);
			}
		})
	});
	const tape = plain('#131315', 0.3);
	const glass = new THREE.MeshPhysicalMaterial({
		// The room mirrored in the lens, a wide and a narrow arc
		map: paint(512, 128, (ctx) => {
			ctx.fillStyle = '#4b7d66';
			ctx.fillRect(0, 0, 512, 128);
			ctx.filter = 'blur(5px)';
			ctx.fillStyle = '#a9d6bf';
			ctx.fillRect(40, 22, 120, 26);
			ctx.fillStyle = '#7fb39a';
			ctx.fillRect(300, 14, 90, 18);
		}),
		roughness: 0.04,
		metalness: 0.5,
		clearcoat: 1,
		clearcoatRoughness: 0.02,
		envMapIntensity: 2.4
	});
	// The edge of the thick lens catches the light
	const bright = new THREE.MeshPhysicalMaterial({ color: '#a9cdbd', roughness: 0.08, metalness: 0.4, clearcoat: 1, envMapIntensity: 2 });
	const parts: Part[] = [
		[lathe([[48, 30], [47, 120], [45.5, 215], [44, 262]], 72), paper],
		// The rim that holds the lens, wrapped in tape several times
		[lathe([[51, 9], [54, 2], [56.5, 0], [58, 1.5], [58, 15], [56.5, 16], [56.8, 23], [55, 24.5], [55.4, 34], [53.6, 35.5], [53.8, 45], [51, 47.5], [50.4, 53], [47.6, 53.5]], 72), tape],
		[lathe([[44.6, 258], [45.2, 259], [45, 288], [43, 290], [38, 290], [38, 240]], 14), tape],
		[lathe([[51.5, 11], [49, 8.5], [46.5, 7.4]], 72), bright],
		[lathe([[46.5, 7.4], [40, 4.4], [30, 1], [20, -1.2], [10, -2.5], [0, -3]].reverse(), 72), glass],
		[new THREE.TorusGeometry(46.9, 2, 10, 72).scale(1, 1, 1.7).rotateX(Math.PI / 2).translate(0, 205, 0), plain('#eeece4', 0.6)]
	];
	for (const [, material] of parts) material.side = THREE.DoubleSide;
	const result = group(...parts.map(([geometry, material]): Part => [aim(geometry), material]));
	// Strips of tape across the paper at the back
	[0.5, 1.15].forEach((turn, i) => {
		const strip = new THREE.Mesh(new THREE.CylinderGeometry(45.4, 46.1, 44, 12, 1, true, turn, 0.24), tape);
		aim(strip.geometry.translate(0, 238, 0)).rotateX(i * 0.1);
		result.add(strip);
	});
	return result;
}

// The rubber of the zoom ring, a grid of small blocks
const grip = (across: number, along: number) => {
	const bumpMap = paint(
		64,
		64,
		(ctx) => {
			ctx.fillStyle = '#000';
			ctx.fillRect(0, 0, 64, 64);
			ctx.fillStyle = '#fff';
			ctx.fillRect(8, 10, 48, 44);
		},
		false
	);
	const map = paint(64, 64, (ctx) => {
		ctx.fillStyle = '#0a0a0b';
		ctx.fillRect(0, 0, 64, 64);
		ctx.fillStyle = '#2a2a2d';
		ctx.fillRect(8, 10, 48, 44);
	});
	for (const texture of [map, bumpMap]) texture.repeat.set(across, along);
	return new THREE.MeshStandardMaterial({ map, bumpMap, bumpScale: 5, roughness: 0.7 });
};

function camera() {
	const shell = plain('#1b1b1d', 0.5);
	const rubber = plain('#141416', 0.9);
	const gloss = plain('#0d0d0f', 0.22);
	const print = plain('#d9d9d6', 0.6);

	// Seen from above: the body with the round grip on the side of the handle
	const plan = new THREE.Shape();
	plan.moveTo(-58, -14);
	plan.quadraticCurveTo(-64, -14, -64, -6);
	plan.lineTo(-64, 26);
	plan.quadraticCurveTo(-64, 33, -57, 33);
	plan.lineTo(56, 33);
	plan.quadraticCurveTo(62, 33, 62, 26);
	plan.lineTo(62, -8);
	plan.quadraticCurveTo(61, -15, 52, -15);
	plan.lineTo(-22, -15);
	plan.bezierCurveTo(-30, -16, -28, -34, -40, -35);
	plan.bezierCurveTo(-54, -36, -60, -28, -60, -14);
	const slab = (height: number, y: number, size: number) =>
		new THREE.ExtrudeGeometry(plan, { depth: height, bevelSize: 3, bevelThickness: 3, bevelSegments: 4, curveSegments: 14 })
			.scale(size, size, 1)
			.applyMatrix4(new THREE.Matrix4().makeBasis(new THREE.Vector3(0, 0, 1), new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 1, 0)))
			.translate(0, y, 0);

	// The hump of the viewfinder, narrower towards the top and the front
	const hump = new RoundedBoxGeometry(62, 30, 48, 5, 5);
	const { position } = hump.attributes;
	for (let i = 0; i < position.count; i++) {
		const up = (position.getY(i) + 15) / 30;
		position.setZ(i, position.getZ(i) * (1.15 - up * 0.35));
		if (position.getX(i) < 0) position.setX(i, position.getX(i) * (0.82 + up * 0.18));
	}
	hump.computeVertexNormals();
	hump.translate(-2, 82, 6);

	const box = (size: [number, number, number], at: [number, number, number], round = 1) =>
		new RoundedBoxGeometry(...size, 3, round).translate(...at);
	const button = (radius: number, high: number, at: [number, number, number]) =>
		lathe([[radius, 0], [radius, high - 0.8], [radius - 0.8, high], [0, high]], 28).translate(...at);
	const front = (radius: number, y: number, z: number) => button(radius, 2.4, [0, 0, 0]).rotateZ(Math.PI / 2).translate(-15.5, y, z);

	const parts: Part[] = [
		[slab(66, 5, 1), shell],
		[slab(44, 13, 1.008), rubber],
		[hump, shell],
		// Hot shoe and the foot that carries the tube
		[box([20, 3, 21], [10, 98, 6]), metal],
		[box([26, 20, 24], [8, 108, 6], 3), gloss],
		[button(16, 7, [8, 114, 6]), shell],
		[box([7, 34, 18], [0, 0, 0], 2).rotateZ(0.6).translate(29, 104, 6), gloss],
		// Dial and release on top
		[button(11, 8, [6, 73, -42]), rubber],
		[button(6, 5, [-20, 74, -42]), gloss],
		[button(2.6, 3, [-6, 74, -26]), gloss],
		// Buttons beside the lens and the doors for the cables
		[front(3, 62, 45), gloss],
		[front(3, 50, 46), gloss],
		[front(4.6, 26, 48), gloss],
		[box([20, 40, 1.6], [12, 36, 62.4], 0.6), rubber],
		[box([4, 58, 90], [34.5, 38, 6], 1.5), gloss],
		[box([1, 1.4, 9], [-16.4, 56, 46], 0.3), print]
	];

	const lens: Part[] = [
		[lathe([[33, 0], [33, 6], [35, 8], [36, 30], [36.5, 32]], 64), shell],
		[lathe([[37.6, 32], [37.6, 44]], 64), grip(90, 1)],
		[lathe([[36.5, 44], [37, 45], [37.4, 58], [38, 59]], 64), shell],
		[lathe([[38.8, 59], [38.8, 98]], 64), grip(52, 7)],
		[lathe([[38, 98], [38.6, 99], [38.6, 118], [37.6, 120], [35, 120], [34, 116], [27, 108], [26, 104]], 64), gloss],
		[lathe([[37.6, 31.6], [36, 31.6]], 64), shell],
		[lathe([[27, 105], [22, 108.5], [14, 111], [6, 112.2], [0, 112.4]], 48), new THREE.MeshPhysicalMaterial({ color: '#23262f', roughness: 0.04, metalness: 0.6, clearcoat: 1, envMapIntensity: 2.2 })]
	];
	for (const [, material] of lens) material.side = THREE.DoubleSide;
	// The marks of the focal lengths
	for (let i = 0; i < 6; i++) lens.push([box([0.8, 4, 0.5], [0, 0, 0], 0.2).translate(0, 51, 37.6).rotateY(-0.2 + i * 0.32), print]);
	for (const [geometry] of lens) geometry.rotateZ(Math.PI / 2).translate(-14, 42, 6);
	return group(...parts, ...lens);
}

function bolt() {
	const hex = new THREE.CylinderGeometry(8, 8, 6, 6).translate(0, -3, 0);
	const washer = new THREE.CylinderGeometry(10, 10, 1.4, 32);
	return group([hex, metal], [washer, metal], [new THREE.CylinderGeometry(4, 4, 14, 20).translate(0, -7, 0), metal]);
}

/** The camera with a telescope on a wooden stock. */
export function propertygunItems(): Item[] {
	const gun = new THREE.Group();
	const end = endGrain();
	const bar = board(BAR.back - BAR.front, BAR.height, BAR.thick, pine(11), end);
	bar.position.x = (BAR.front + BAR.back) / 2;

	// The handle is let into the outer side of the bar and stands a bit above it
	const handle = board(196, 40, 22, pine(29), end);
	handle.rotation.z = Math.PI / 2;
	handle.position.set(0, FLOOR - 24 + 98, -17);
	const base = board(166, 40, 22, pine(53), end);
	base.quaternion.setFromRotationMatrix(
		new THREE.Matrix4().makeBasis(new THREE.Vector3(0, 0, 1), new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 1, 0))
	);
	base.position.set(0, FLOOR - 11, 77);

	const rod = lathe([[0, 0], [7, 0], [7, 40], [6, 41], [6, 64]], 28).rotateX(Math.PI / 2).translate(-185, 4, 10);
	const head = lathe([[0, 5], [5, 4.4], [9, 2.4], [10.5, 0]].reverse(), 32).rotateX(-Math.PI / 2).translate(-185, 4, -11);
	const nut = bolt();
	nut.position.set(6, FLOOR - 22, TUBE.z + 6);

	const barrel = tube();
	barrel.position.set(TUBE.front, TUBE.y, TUBE.z);
	const shot = camera();
	shot.position.set(-4, FLOOR, TUBE.z - 6);
	shot.scale.setScalar(1.07);
	gun.add(bar, handle, base, nut, barrel, shot, group([rod, plain('#18181a', 0.35)], [head, metal]));

	// It stands on the lower board, the bolt disappears in the shadow below
	gun.position.set(-45, -FLOOR + 36, -60);
	const object = new THREE.Group().add(gun);
	object.scale.setScalar(SIZE);
	object.rotation.y = 0.13;
	return [{ object, away: new THREE.Vector2(1, 0.15), profile: true }];
}
