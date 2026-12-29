import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import type { Project } from '$lib/types';
import { yearText } from './label';
import { BOX, createEurobox } from './eurobox';

// Trial of a single box to judge the material, not linked anywhere
const DAY = { room: '#c9cdd0', floor: '#a9aeb2', sky: 0.9, sun: 1.3, rim: 0.6, env: 0.45, glow: 0.95, spill: 0.1 };
const NIGHT = { room: '#0d0e10', floor: '#17191c', sky: 0.12, sun: 0.3, rim: 1.1, env: 0.1, glow: 1.05, spill: 0.5 };
const FOV = 30;

export async function createProbe(canvas: HTMLCanvasElement, project: Project, number: number, src: string) {
	const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
	renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
	renderer.shadowMap.enabled = true;

	const scene = new THREE.Scene();
	const room = new THREE.Color();
	scene.background = room;
	const fog = new THREE.Fog(room, 8, 20);
	scene.fog = fog;
	const generator = new THREE.PMREMGenerator(renderer);
	scene.environment = generator.fromScene(new RoomEnvironment(), 0.04).texture;
	generator.dispose();
	const camera = new THREE.PerspectiveCamera(FOV, 1, 0.1, 60);

	const sky = new THREE.HemisphereLight('#ffffff', '#9a9da0');
	const sun = new THREE.DirectionalLight('#ffffff');
	sun.position.set(-4, 8, 3);
	sun.castShadow = true;
	sun.shadow.mapSize.set(1024, 1024);
	sun.shadow.radius = 8;
	sun.shadow.normalBias = 0.03;
	Object.assign(sun.shadow.camera, { left: -4, right: 4, top: 4, bottom: -4 });
	const ground = new THREE.MeshStandardMaterial({ roughness: 0.9 });
	const floor = new THREE.Mesh(new THREE.PlaneGeometry(120, 120), ground);
	floor.rotation.x = -Math.PI / 2;
	floor.receiveShadow = true;
	// Draws the edges against the dark room
	const rim = new THREE.DirectionalLight('#ffffff');
	rim.position.set(3, 3, -5);
	scene.add(sky, sun, rim, floor);

	const photo = await new THREE.TextureLoader().loadAsync(src);
	photo.colorSpace = THREE.SRGBColorSpace;
	photo.anisotropy = 8;
	const box = createEurobox(photo);
	box.fit();
	scene.add(box.group);

	const spill = createSpill(photo.image as HTMLImageElement);
	scene.add(spill);

	await Promise.all([document.fonts.load('700 40px Satoshi'), document.fonts.load('500 40px Satoshi')]);
	const card = label(project, number);
	card.position.set(-BOX.width / 2 + 0.67, 0.3, BOX.depth / 2 + 0.006);
	scene.add(card);

	let clear = 0;
	let clearTarget = 0;
	let turn = -0.5;
	let turnTarget = -0.5;
	let distance = 7;
	let frame = 0;
	let last = 0;

	function render(now: number) {
		frame = 0;
		const dt = Math.min(0.05, last ? (now - last) / 1000 : 0.016);
		last = now;
		clear += (clearTarget - clear) * (1 - Math.exp(-7 * dt));
		turn += (turnTarget - turn) * (1 - Math.exp(-5 * dt));
		box.setClear(clear);
		camera.position.set(Math.sin(turn) * distance, 2.1, Math.cos(turn) * distance);
		camera.lookAt(0, 0.62, 0);
		renderer.render(scene, camera);
		if (Math.abs(clearTarget - clear) + Math.abs(turnTarget - turn) > 0.002) wake();
		else last = 0;
	}

	function wake() {
		if (!frame) frame = requestAnimationFrame(render);
	}

	const raycaster = new THREE.Raycaster();

	return {
		/** x and y from -1 to 1, returns whether the pointer is on the box. */
		point(x: number, y: number) {
			raycaster.setFromCamera(new THREE.Vector2(x, -y), camera);
			const over = raycaster.intersectObject(box.group).length > 0;
			clearTarget = Number(over);
			turnTarget = -0.5 + x * 0.25;
			wake();
			return over;
		},
		leave() {
			clearTarget = 0;
			turnTarget = -0.5;
			wake();
		},
		resize(width: number, height: number) {
			if (!width || !height) return;
			camera.aspect = width / height;
			camera.updateProjectionMatrix();
			distance = Math.max(6, 3.3 / (2 * Math.tan((FOV * Math.PI) / 360) * camera.aspect) + 1);
			fog.near = distance + 1;
			fog.far = distance + 14;
			renderer.setSize(width, height, false);
			wake();
		},
		setDark(dark: boolean) {
			const look = dark ? NIGHT : DAY;
			room.set(look.room);
			fog.color.copy(room);
			ground.color.set(look.floor);
			sky.intensity = look.sky;
			sun.intensity = look.sun;
			rim.intensity = look.rim;
			scene.environmentIntensity = look.env;
			spill.material.opacity = look.spill;
			box.setGlow(look.glow);
			wake();
		},
		dispose() {
			cancelAnimationFrame(frame);
			frame = -1;
			renderer.dispose();
			renderer.forceContextLoss();
		}
	};
}

// The light of the photo on the floor around the box, blurred by drawing it very small first
function createSpill(photo: HTMLImageElement) {
	const size = 128;
	const small = document.createElement('canvas');
	small.width = 4;
	small.height = 2;
	small.getContext('2d')!.drawImage(photo, 0, 0, 4, 2);
	const source = document.createElement('canvas');
	source.width = source.height = size;
	const ctx = source.getContext('2d')!;
	ctx.imageSmoothingQuality = 'high';
	ctx.drawImage(small, 0, 0, size, size);
	ctx.globalCompositeOperation = 'destination-in';
	const fade = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
	for (let i = 0; i <= 10; i++) fade.addColorStop(i / 10, `rgba(0, 0, 0, ${(1 - i / 10) ** 2})`);
	ctx.fillStyle = fade;
	ctx.fillRect(0, 0, size, size);
	const map = new THREE.CanvasTexture(source);
	map.colorSpace = THREE.SRGBColorSpace;
	const spill = new THREE.Mesh(
		new THREE.PlaneGeometry(BOX.width * 2.6, BOX.depth * 3.2),
		new THREE.MeshBasicMaterial({ map, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false })
	);
	spill.rotation.x = -Math.PI / 2;
	spill.position.y = 0.004;
	return spill;
}

function label(project: Project, number: number) {
	const source = document.createElement('canvas');
	source.width = 800;
	source.height = 400;
	const ctx = source.getContext('2d')!;
	ctx.fillStyle = '#f5f5f3';
	ctx.fillRect(0, 0, 800, 400);
	ctx.fillStyle = '#16181b';
	ctx.font = '500 64px Satoshi';
	ctx.fillText(String(number).padStart(2, '0'), 48, 96);
	ctx.textAlign = 'right';
	ctx.fillText(yearText(project), 752, 96);
	ctx.textAlign = 'left';
	ctx.font = '700 112px Satoshi';
	ctx.fillText(project.name, 44, 344, 712);
	const map = new THREE.CanvasTexture(source);
	map.colorSpace = THREE.SRGBColorSpace;
	map.anisotropy = 8;
	// Transparent, because everything opaque shines through the plastic
	const material = new THREE.MeshStandardMaterial({ map, roughness: 0.8, transparent: true });
	return new THREE.Mesh(new THREE.PlaneGeometry(0.72, 0.36), material);
}
