import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import type { Project } from '$lib/types';
import { yearText } from './label';
import { BOX, SCALE, createEurobox } from './eurobox';
import { workshopItems, type Item } from './contents';

// Trial of a single box, not linked anywhere
const DAY = { room: '#c9cdd0', floor: '#a9aeb2', sky: 0.9, sun: 1.1, rim: 0.5, env: 0.4, glow: 0.4, shadow: 0.3 };
const NIGHT = { room: '#0d0e10', floor: '#1c1e22', sky: 0.12, sun: 0.3, rim: 1.1, env: 0.1, glow: 5, shadow: 0.5 };
const FOV = 30;
// The space above the picture of a project page in rem
const NAV = 4;
const OPENING = 2.3;

const clamp = (value: number) => Math.min(1, Math.max(0, value));
const phase = (time: number, from: number, to: number) => {
	const t = clamp((time - from) / (to - from));
	return t * t * (3 - 2 * t);
};

export interface ProbeSources {
	poster: string;
	video?: string;
}

export async function createProbe(
	canvas: HTMLCanvasElement,
	project: Project,
	number: number,
	{ poster, video: videoSrc }: ProbeSources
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
	scene.add(sky, sun, rim, floor);

	const box = createEurobox();
	const shadow = createShadow();
	scene.add(box.group, shadow);
	// Shines out of the box in the dark
	const glow = new THREE.PointLight('#fff1dd', 1, 6, 1.6);
	glow.position.set(0.1, BOX.height * 0.88, 0.35);
	scene.add(glow);

	const items: Item[] = project.id === 'kick-and-vote' ? workshopItems() : [];
	const contents = new THREE.Group();
	contents.scale.setScalar(SCALE);
	contents.position.y = BOX.inner.floor + 0.006;
	for (const { object } of items) contents.add(object);
	scene.add(contents);
	const rest = items.map(({ object }) => ({ at: object.position.clone(), turn: object.rotation.clone() }));

	// The picture of the project page lies on the floor of the box
	const photo = await new THREE.TextureLoader().loadAsync(poster);
	photo.colorSpace = THREE.SRGBColorSpace;
	photo.anisotropy = 8;
	const print = new THREE.MeshBasicMaterial({ map: photo, toneMapped: false, fog: false });
	const picture = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), print);
	picture.rotation.x = -Math.PI / 2;
	picture.position.y = BOX.inner.floor + 0.003;
	picture.renderOrder = 11;
	let ratio = 1;
	function fit(width: number, height: number) {
		ratio = width / height;
		picture.scale.x = Math.min(BOX.inner.width, BOX.inner.depth * ratio);
		picture.scale.y = picture.scale.x / ratio;
	}
	const { width: photoWidth, height: photoHeight } = photo.image as HTMLImageElement;
	fit(photoWidth, photoHeight);
	// Becomes the background of the project page around the picture
	const page = new THREE.MeshBasicMaterial({
		transparent: true,
		opacity: 0,
		toneMapped: false,
		fog: false,
		depthTest: false
	});
	const paper = new THREE.Mesh(new THREE.PlaneGeometry(40, 40), page);
	paper.rotation.x = -Math.PI / 2;
	paper.renderOrder = 10;
	paper.visible = false;
	scene.add(picture, paper);

	let video: HTMLVideoElement | undefined;
	let film: THREE.VideoTexture | undefined;
	function loadVideo() {
		if (video || !videoSrc) return;
		video = document.createElement('video');
		Object.assign(video, { src: videoSrc, muted: true, loop: true, playsInline: true, preload: 'auto' });
	}
	function playVideo() {
		loadVideo();
		video?.play().then(
			() => {
				if (!video || !opening) return;
				film ??= new THREE.VideoTexture(video);
				film.colorSpace = THREE.SRGBColorSpace;
				// Otherwise it stays black until the next frame
				film.needsUpdate = true;
				fit(video.videoWidth, video.videoHeight);
				print.map = film;
				// Videos convert their colors in the shader
				print.needsUpdate = true;
			},
			() => {}
		);
	}

	await Promise.all([document.fonts.load('700 40px Satoshi'), document.fonts.load('500 40px Satoshi')]);
	const card = label(project, number);
	card.position.set(-BOX.width / 2 + 0.64, 0.34, BOX.wall + 0.004);
	scene.add(card);

	let clear = 0;
	let clearTarget = 0;
	let turn = -0.5;
	let turnTarget = -0.5;
	let distance = 7;
	let frame = 0;
	let last = 0;
	let opening: { time: number; done: () => void } | undefined;
	const eye = new THREE.Vector3();
	const look = new THREE.Vector3();
	const next = new THREE.Vector3();

	function placeCamera(time: number) {
		eye.set(Math.sin(turn) * distance, 2.4, Math.cos(turn) * distance);
		look.set(0, 0.8, 0);
		if (time > 0) {
			// Rise above the open box, then down until the picture lies where the project page shows it
			const half = Math.tan((FOV * Math.PI) / 360) * camera.aspect;
			const rise = phase(time, 0.1, 1.25);
			const dive = phase(time, 1.2, 2.15);
			next.set(0, BOX.height + (BOX.width * 0.6) / half, 0.02);
			eye.lerp(next, rise);
			look.lerp(next.set(0, 0, 0), rise);
			const pixel = picture.scale.x / canvas.clientWidth;
			const nav = NAV * parseFloat(getComputedStyle(document.documentElement).fontSize);
			const z = ((canvas.clientHeight - picture.scale.y / pixel) / 2 - nav) * pixel;
			next.set(0, picture.position.y + picture.scale.x / 2 / half, z + 0.001);
			eye.lerp(next, dive);
			look.lerp(next.set(0, 0, z), dive);
		}
		camera.position.copy(eye);
		camera.lookAt(look);
	}

	function moveItems(time: number) {
		// The lid goes up and behind the box
		const up = phase(time, 0, 0.5);
		const back = phase(time, 0.25, 0.95);
		box.lid.position.set(0, up * 0.5 - back * 0.4, -back * 2.6);
		box.lid.rotation.x = -back * 0.5;
		items.forEach(({ object, away }, i) => {
			const start = 0.45 + i * 0.03;
			const lift = phase(time, start, start + 0.6);
			const leave = phase(time, start + 0.25, start + 0.95);
			const { at, turn } = rest[i];
			object.position.set(at.x + away.x * leave * 900, at.y + lift * 420, at.z + away.y * leave * 700);
			object.rotation.set(turn.x + leave * away.y, turn.y + leave * 0.6, turn.z - leave * away.x);
		});
		paper.visible = time > 1.6;
		page.opacity = phase(time, 1.75, 2.15);
		// On top of everything while the box around it disappears
		print.transparent = paper.visible;
		print.depthTest = !paper.visible;
	}

	function render(now: number) {
		frame = 0;
		const dt = Math.min(0.05, last ? (now - last) / 1000 : 0.016);
		last = now;
		clear += (clearTarget - clear) * (1 - Math.exp(-7 * dt));
		turn += (turnTarget - turn) * (1 - Math.exp(-5 * dt));
		if (opening) opening.time += dt;
		box.setClear(clear);
		moveItems(opening?.time ?? 0);
		placeCamera(opening?.time ?? 0);
		renderer.render(scene, camera);
		if (opening && opening.time > OPENING) return opening.done();
		if (opening || Math.abs(clearTarget - clear) + Math.abs(turnTarget - turn) > 0.002) wake();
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
			const over = raycaster.intersectObject(box.group).length > 0;
			clearTarget = Number(over);
			if (over) loadVideo();
			turnTarget = -0.5 + x * 0.25;
			wake();
			return over;
		},
		leave() {
			if (opening) return;
			clearTarget = 0;
			turnTarget = -0.5;
			wake();
		},
		resize(width: number, height: number) {
			if (!width || !height) return;
			camera.aspect = width / height;
			camera.updateProjectionMatrix();
			distance = Math.max(6.6, 3.3 / (2 * Math.tan((FOV * Math.PI) / 360) * camera.aspect) + 1);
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
			glow.intensity = look.glow;
			shadow.material.opacity = look.shadow;
			page.color.set(getComputedStyle(document.body).backgroundColor);
			wake();
		},
		/** Opens the lid and flies to the picture on the floor. */
		open() {
			clearTarget = 1;
			return new Promise<void>((done) => {
				opening = { time: 0, done };
				playVideo();
				wake();
			});
		},
		close() {
			opening = undefined;
			clearTarget = 0;
			video?.pause();
			print.map = photo;
			print.needsUpdate = true;
			fit(photoWidth, photoHeight);
			wake();
		},
		dispose() {
			video?.pause();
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
