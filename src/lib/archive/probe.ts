import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import type { Box, Project } from '$lib/types';
import { BOX } from './eurobox';
import { FOV, STEP, createFilledBox, type BoxSources } from './filled-box';
import { phase } from './flight';

// Trial of the box of a single project, not linked anywhere
// Someone put the last box down next to the others
const BESIDE = { x: 3.05, z: 0.3, turn: -0.22 };
const DAY = { room: '#c9cdd0', floor: '#a9aeb2', sky: 0.9, sun: 1.1, rim: 0.5, env: 0.4, glow: 0.4, shadow: 0.3 };
const NIGHT = { room: '#0d0e10', floor: '#1c1e22', sky: 0.12, sun: 0.3, rim: 1.1, env: 0.1, glow: 5, shadow: 0.5 };

export async function createProbe(
	canvas: HTMLCanvasElement,
	project: Project | Box,
	number: number,
	sources: BoxSources
) {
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
	scene.add(sky, sun, rim);

	const box = createFilledBox(project, number, sources);
	await box.load();
	box.show();
	const shadow = createShadow();
	scene.add(box.group);
	// Shines out of the box in the dark
	const glow = new THREE.PointLight('#fff1dd', 1, 6, 1.6);
	glow.position.copy(box.lamp);
	let shine = 1;
	scene.add(glow);

	// The other boxes of the project stand below and beside the main one
	const base = new THREE.Group().add(floor);
	scene.add(base);
	const below = box.below.map((group) => {
		const light = glow.clone();
		light.position.set(0, BOX.height * 0.9, 0.68);
		group.add(light);
		base.add(group);
		return { group, light };
	});
	const shadows = [shadow, ...below.slice(1).map(() => shadow.clone())];
	base.add(...shadows);
	// The objects in the upper boxes would throw theirs far away from them
	floor.receiveShadow = !below.length;
	// The size of all boxes together and their middle
	const pile = { width: 3.3, height: 0, x: 0, y: 0.8 };
	// The main box stands on the first one, on narrow screens all of them make one stack
	function pileUp(narrow: boolean) {
		if (!below.length) return;
		const ground = narrow ? -below.length * STEP : -STEP;
		below.forEach(({ group }, i) => {
			const beside = !narrow && i > 0;
			group.position.set(beside ? BESIDE.x : 0, narrow ? -(i + 1) * STEP : -STEP, beside ? BESIDE.z : 0);
			group.rotation.y = beside ? BESIDE.turn : 0;
			shadows[i].position.set(group.position.x, ground + 0.004, group.position.z);
			shadows[i].rotation.z = group.rotation.y;
			shadows[i].visible = !narrow || !i;
		});
		floor.position.y = ground;
		pile.width = narrow ? 3.3 : 6.4;
		pile.height = BOX.height - ground + 1.4;
		pile.x = narrow ? 0 : BESIDE.x / 2;
		pile.y = (BOX.height + ground) / 2;
	}

	let turn = -0.5;
	let turnTarget = -0.5;
	let distance = 7;
	const target = new THREE.Vector3();
	let frame = 0;
	let last = 0;
	let opening: { time: number; done: (video?: HTMLVideoElement) => void } | undefined;

	function render(now: number) {
		frame = 0;
		const dt = Math.min(0.05, last ? (now - last) / 1000 : 0.016);
		last = now;
		turn += (turnTarget - turn) * (1 - Math.exp(-5 * dt));
		if (opening) opening.time += dt;
		const time = opening?.time ?? 0;
		const orbit = { around: turn, down: Math.atan2(1.6, distance), distance: Math.hypot(1.6, distance), target };
		box.placeCamera(camera, orbit, time, canvas.clientWidth, canvas.clientHeight);
		glow.intensity = shine * box.move(time, camera);
		// Seen from above they would dazzle through the floor of the open box
		for (const { light } of below) light.intensity = shine * (1 - phase(time, 0.4, 1.5));
		renderer.render(scene, camera);
		if (opening && opening.time > box.arrival() + 0.15) return opening.done(box.film());
		if (opening || Math.abs(turnTarget - turn) > 0.002) wake();
		else last = 0;
	}

	function wake() {
		if (!frame) frame = requestAnimationFrame(render);
	}

	const raycaster = new THREE.Raycaster();

	return {
		/** x and y from -1 to 1, returns whether the pointer is on the box. */
		point(x: number, y: number) {
			if (opening) return false;
			raycaster.setFromCamera(new THREE.Vector2(x, -y), camera);
			const over = raycaster.intersectObjects([box.shell, ...below.map(({ group }) => group)]).length > 0;
			if (over) box.loadVideo();
			turnTarget = -0.5 + x * 0.25;
			wake();
			return over;
		},
		leave() {
			if (opening) return;
			turnTarget = -0.5;
			wake();
		},
		resize(width: number, height: number) {
			if (!width || !height) return;
			camera.aspect = width / height;
			camera.updateProjectionMatrix();
			pileUp(camera.aspect < 1);
			const view = 2 * Math.tan((FOV * Math.PI) / 360);
			target.set(pile.x, pile.y, 0);
			distance = Math.max(6.6, pile.width / (view * camera.aspect) + 1, pile.height / view + 1);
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
			glow.intensity = shine = look.glow;
			shadow.material.opacity = look.shadow;
			box.page.color.set(getComputedStyle(document.body).backgroundColor);
			wake();
		},
		/** Opens the lid and flies to the picture on the floor, returns the video if it's playing there. */
		open() {
			return new Promise<HTMLVideoElement | undefined>((done) => {
				opening = { time: 0, done };
				box.play();
				wake();
			});
		},
		close() {
			opening = undefined;
			box.stop();
			wake();
		},
		dispose() {
			box.stop();
			cancelAnimationFrame(frame);
			frame = -1;
			renderer.dispose();
			renderer.forceContextLoss();
		}
	};
}

// Translucent plastic casts no hard shadow, only a soft one where the box stands
function createShadow() {
	const source = document.createElement('canvas');
	source.width = 256;
	source.height = 192;
	const ctx = source.getContext('2d')!;
	// The box itself is drawn outside, because Safari can't blur a canvas in any other way
	ctx.shadowColor = '#000';
	ctx.shadowBlur = 34;
	ctx.shadowOffsetX = 1000;
	ctx.fillRect(48 - 1000, 44, 160, 104);
	const map = new THREE.CanvasTexture(source);
	const shadow = new THREE.Mesh(
		new THREE.PlaneGeometry(BOX.width * 1.6, BOX.depth * 1.85),
		new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false })
	);
	shadow.rotation.x = -Math.PI / 2;
	shadow.position.y = 0.004;
	return shadow;
}
