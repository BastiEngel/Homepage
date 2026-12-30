import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import type { Box, Project } from '$lib/types';
import { CARD_RATIO, cardArt, drawCard, type CardArt } from './card';
import { BOX, SCALE, createEurobox } from './eurobox';
import { workshopItems, type Item } from './contents';
import { FLIGHT, PROFILE_FLIGHT, fly, phase } from './flight';
import { armadilloItems } from './armadillo';
import { atoItems } from './ato';
import { binvisibleItems, type Neighbour } from './binvisible';
import { blockkumpelsItems } from './blockkumpels';
import { conversationpitItems } from './conversationpit';
import { corpusclimatisItems } from './corpusclimatis';
import { eschpressoItems } from './eschpresso';
import { enjoItems } from './enjo';
import { gadoItems } from './gado';
import { myzelfusionItems } from './myzelfusion';
import { peebeeItems } from './peebee';
import { pivotItems } from './pivot';
import { pneuItems } from './pneu';
import { propertygunItems } from './propertygun';
import { ruhsteinItems } from './ruhstein';
import { coatItems, vestItems } from './skinned';
import { sozoItems } from './sozo';
import { taktwechselItems } from './taktwechsel';

// Trial of the box of a single project, not linked anywhere
// From one box to the one on top of it
const STEP = 430 * SCALE;
// Someone put the last box down next to the others
const BESIDE = { x: 3.05, z: 0.3, turn: -0.22 };
const DAY = { room: '#c9cdd0', floor: '#a9aeb2', sky: 0.9, sun: 1.1, rim: 0.5, env: 0.4, glow: 0.4, shadow: 0.3 };
const NIGHT = { room: '#0d0e10', floor: '#1c1e22', sky: 0.12, sun: 0.3, rim: 1.1, env: 0.1, glow: 5, shadow: 0.5 };
const FOV = 30;
// The height of the navigation, the picture of a project page starts below it
const NAV = 80;
// All in seconds. The lid opens first, then one object after the other leaves the box
const START = 0.85;
const GAP = 0.062;
// Into the box at the end, starts before the camera is all the way up so that it never stands still
const DIVE = 2;
// Rises, unfolds, turns around once and leaves
const UNFOLD_FLIGHT = 7.8;
const UNFOLD_LEAVE = 6.5;
// So high above the floor of the box, in millimeters, and this much has to be in view up there
const UNFOLD_LIFT = 560;
const UNFOLD_VIEW = 1020;
const UNFOLD_CLOSER = 1700;

const clamp = (value: number) => Math.min(1, Math.max(0, value));

// Pulled out of the box with a jerk, a bit too high, and then it settles
const soar = (time: number) => {
	const t = clamp(time / 1.15);
	const back = 1 - t;
	return phase(t, 0, 0.35) * (1 - back * back * (3.1 * back - 2.1));
};

// The angle of a coat: gets going softly, slows down at its back and at its front but never stops
const whirl = (time: number) => {
	const t = Math.max(0, time - 1.2) / 4.8;
	const round = t < 0.4 ? (t * t) / 0.8 : t - 0.2;
	return Math.PI * 2 * round - Math.sin(Math.PI * 4 * round) * 0.36;
};

export interface ProbeSources {
	poster?: string;
	video?: string;
	/** Without a project page the camera stays above the open box. */
	stay?: boolean;
}

export async function createProbe(
	canvas: HTMLCanvasElement,
	project: Project | Box,
	number: number,
	{ poster, video: videoSrc, stay }: ProbeSources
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

	const box = createEurobox();
	const shadow = createShadow();
	scene.add(box.group);
	// Shines out of the box in the dark
	const glow = new THREE.PointLight('#fff1dd', 1, 6, 1.6);
	glow.position.set(0.1, BOX.height * 0.88, 0.35);
	// The seat of the stool is up there, so the light moves beside it
	if (project.id === 'pivot') glow.position.set(0.95, BOX.height * 0.6, 0.55);
	// The white mushroom would fly right through it
	if (project.id === 'myzelfusion') glow.position.set(-0.32, BOX.height * 0.88, 0.2);
	let shine = 1;
	scene.add(glow);

	type Filling = Item[] | { items: Item[]; names: string[]; neighbours: Neighbour[] };
	const fill: Record<string, () => Filling | Promise<Filling>> = {
		'kick-and-vote': workshopItems,
		eschpresso: eschpressoItems,
		armadillo: armadilloItems,
		ato: atoItems,
		gado: gadoItems,
		enjo: enjoItems,
		peebee: peebeeItems,
		pivot: pivotItems,
		pneu: pneuItems,
		myzelfusion: myzelfusionItems,
		binvisible: binvisibleItems,
		conversationpit: conversationpitItems,
		corpusclimatis: corpusclimatisItems,
		propertygun: propertygunItems,
		ruhstein: ruhsteinItems,
		sozo: sozoItems,
		taktwechsel: taktwechselItems,
		skinned: coatItems,
		'skinned-2': vestItems,
		blockkumpels: blockkumpelsItems
	};
	const art = await cardArt(project);
	const filling = (await fill[project.id]?.()) ?? [];
	const { items, names, neighbours } = Array.isArray(filling) ? { items: filling, names: [], neighbours: [] } : filling;
	const contents = new THREE.Group();
	contents.scale.setScalar(SCALE);
	contents.position.y = BOX.inner.floor + 0.006;
	for (const { object } of items) contents.add(object);
	scene.add(contents);

	// More closed boxes of the same project, the main box always stays on top of them
	const base = new THREE.Group().add(floor);
	scene.add(base);
	const below = neighbours.map(({ names, content }) => {
		content.scale.setScalar(SCALE);
		content.position.y = contents.position.y;
		const light = glow.clone();
		light.position.set(0, BOX.height * 0.9, 0.68);
		const group = new THREE.Group().add(createEurobox().group, content, light, label(project, number, names, art));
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

	const rest = items.map(({ object }) => ({ at: object.position.clone(), turn: object.quaternion.clone() }));
	// Some wait until the way is free
	let wait = 0;
	// The first ones take their time, then they follow faster and faster
	const starts = items.map((item, i) => START + items.length * GAP * (i / items.length) ** 0.7 + (wait += item.wait ?? 0));
	// The camera waits above the box until it's almost empty and arrives at the picture then
	const unfolds = items.some(({ unfold }) => unfold);
	const gone = Math.max(...items.map(({ profile, unfold }, i) => starts[i] + (unfold ? UNFOLD_FLIGHT : profile ? PROFILE_FLIGHT : FLIGHT)));
	const arrival = items.length ? gone + (unfolds ? 0.2 : 0.9) : 2.4;
	const axis = new THREE.Vector3();
	const spin = new THREE.Quaternion();
	const tilt = new THREE.Euler();
	const leaning = new THREE.Quaternion();

	// The picture of the project page lies on the floor of the box
	const photo = poster ? await new THREE.TextureLoader().loadAsync(poster) : new THREE.Texture();
	photo.colorSpace = THREE.SRGBColorSpace;
	photo.anisotropy = 8;
	const print = new THREE.MeshBasicMaterial({ map: photo, toneMapped: false, fog: false });
	const picture = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), print);
	picture.rotation.x = -Math.PI / 2;
	picture.position.y = BOX.inner.floor + 0.003;
	picture.renderOrder = 11;
	picture.visible = !!poster;
	let ratio = 1;
	function fit(width: number, height: number) {
		ratio = width / height;
		picture.scale.x = Math.min(BOX.inner.width, BOX.inner.depth * ratio);
		picture.scale.y = picture.scale.x / ratio;
	}
	const { width: photoWidth, height: photoHeight } = poster ? (photo.image as HTMLImageElement) : { width: 3, height: 2 };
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

	scene.add(label(project, number, names, art));

	let turn = -0.5;
	let turnTarget = -0.5;
	let distance = 7;
	let frame = 0;
	let last = 0;
	let opening: { time: number; done: (video?: HTMLVideoElement) => void } | undefined;
	camera.rotation.order = 'YXZ';

	// How high the camera rises above the open box, further away from it when the objects fly past
	function summit() {
		const half = Math.tan((FOV * Math.PI) / 360) * camera.aspect;
		return BOX.height + (BOX.width * (unfolds || !items.length ? 0.6 : 0.85)) / half;
	}

	// Circles around a point, which unlike lookAt also works straight from above
	function placeCamera(time: number) {
		const half = Math.tan((FOV * Math.PI) / 360) * camera.aspect;
		// Rise above the open box, then down until the picture lies where the project page shows it
		const rise = unfolds ? phase(time, 0.3, 2.6) : phase(time, 0.3, arrival - (stay ? 1.8 : 1.1), 1.1);
		const dive = stay ? 0 : unfolds ? phase(time, arrival - 1.15, arrival) : phase(time, arrival - DIVE, arrival, 1.1);
		const pixel = picture.scale.x / canvas.clientWidth;
		const end = ((canvas.clientHeight - picture.scale.y / pixel) / 2 - NAV) * pixel;
		const { lerp } = THREE.MathUtils;

		const around = turn * (1 - rise);
		const down = lerp(Math.atan2(1.6, distance), Math.PI / 2, rise);
		let above = summit();
		if (unfolds) {
			const view = Math.tan((FOV * Math.PI) / 360) * Math.min(1, camera.aspect);
			const high = (UNFOLD_LIFT + UNFOLD_VIEW / 2 / view) * SCALE;
			// Comes closer again when the coat is gone
			above = lerp(Math.max(above, high), above, phase(time, arrival - 1, arrival));
		}
		const away = lerp(lerp(Math.hypot(1.6, distance), above, rise), picture.scale.x / 2 / half, dive);
		const flat = Math.cos(down) * away;
		camera.position.set(
			pile.x * (1 - rise) + Math.sin(around) * flat,
			lerp(pile.y * (1 - rise), picture.position.y, dive) + Math.sin(down) * away,
			Math.cos(around) * flat + end * dive
		);
		camera.rotation.set(-down, around, 0);
	}

	function moveItems(time: number) {
		// The lid goes up and behind the box
		const up = phase(time, 0.1, 0.9);
		const back = phase(time, 0.4, 1.4);
		box.lid.position.set(0, up * 0.5 - back * 0.4, -back * 2.6);
		box.lid.rotation.x = -back * 0.5;
		const height = (summit() - contents.position.y) / SCALE;
		items.forEach(({ object, away, profile, move, unfold }, i) => {
			if (unfold) {
				const since = Math.max(0, time - starts[i]);
				const { at, turn } = rest[i];
				const out = clamp((since - UNFOLD_LEAVE) / (UNFOLD_FLIGHT - UNFOLD_LEAVE));
				// Swings back a little, then comes up to the camera and closely passes it while that dives into the box
				const leave = out * out * (2.3 * out - 1.3);
				// The camera is higher above it on narrow screens
				const closer = UNFOLD_CLOSER / Math.min(1, camera.aspect);
				const aside = out ** 6 * 620;
				const around = whirl(since) + Math.max(0, leave) * 1.2;
				const lift = soar(since);
				object.position.set(
					at.x * (1 - lift) + away.x * aside,
					at.y + lift * (UNFOLD_LIFT - at.y) + leave * closer,
					at.z + away.y * aside
				);
				// Leans from side to side while it turns
				const lean = phase(since, 0.8, 2.6);
				tilt.set(Math.sin(since * 0.9) * 0.1 * lean - leave * 0.5, 0, Math.sin(since * 1.25 - 0.6) * 0.15 * lean);
				spin.setFromAxisAngle(axis.set(0, 1, 0), around);
				object.quaternion.copy(turn).multiply(leaning.setFromEuler(tilt)).multiply(spin);
				object.visible = since < UNFOLD_FLIGHT;
				object.updateMatrix();
				if (object.visible) unfold(since, object.matrix);
				// The coat comes so close to the lamp in the box that it would be dazzling
				glow.intensity = shine * (1 - phase(since, 0, 0.25) * (1 - phase(since, UNFOLD_LEAVE, UNFOLD_FLIGHT)));
				return;
			}
			fly(object, rest[i], away, time - starts[i], i, height, profile ? camera.quaternion : undefined);
			if (object.visible) move?.(Math.max(0, time - starts[i]));
		});
		// Seen from above they would dazzle through the floor of the open box
		for (const { light } of below) light.intensity = shine * (1 - phase(time, 0.4, 1.5));
		paper.visible = !stay && time > arrival - 0.55;
		page.opacity = phase(time, arrival - 0.4, arrival);
		// On top of everything while the box around it disappears
		print.transparent = paper.visible;
		print.depthTest = !paper.visible;
	}

	function render(now: number) {
		frame = 0;
		const dt = Math.min(0.05, last ? (now - last) / 1000 : 0.016);
		last = now;
		turn += (turnTarget - turn) * (1 - Math.exp(-5 * dt));
		if (opening) opening.time += dt;
		placeCamera(opening?.time ?? 0);
		moveItems(opening?.time ?? 0);
		renderer.render(scene, camera);
		if (opening && opening.time > arrival + 0.15) return opening.done(film && video);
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
			const over = raycaster.intersectObjects([box.group, ...below.map(({ group }) => group)]).length > 0;
			if (over) loadVideo();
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
			page.color.set(getComputedStyle(document.body).backgroundColor);
			wake();
		},
		/** Opens the lid and flies to the picture on the floor, returns the video if it's playing there. */
		open() {
			return new Promise<HTMLVideoElement | undefined>((done) => {
				opening = { time: 0, done };
				playVideo();
				wake();
			});
		},
		close() {
			opening = undefined;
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

const CARD = { width: 0.96, height: 0.96 / CARD_RATIO };

function label(project: Project | Box, number: number, names: string[], art: CardArt) {
	const source = drawCard(project, number, names, art);
	const map = new THREE.CanvasTexture(source);
	map.colorSpace = THREE.SRGBColorSpace;
	map.anisotropy = 8;
	// Transparent, because everything opaque shines through the plastic
	const material = new THREE.MeshStandardMaterial({ map, roughness: 0.8, transparent: true });
	const card = new THREE.Mesh(new THREE.PlaneGeometry(CARD.width, CARD.height), material);
	card.position.set(-BOX.width / 2 + 0.24 + CARD.width / 2, 0.16 + CARD.height / 2, BOX.wall + 0.004);
	return card;
}
