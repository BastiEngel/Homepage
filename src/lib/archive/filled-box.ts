import * as THREE from 'three';
import type { Box, Project } from '$lib/types';
import { CARD_RATIO, cardArt, drawCard, type CardArt } from './card';
import { BOX, SCALE, createEurobox } from './eurobox';
import { workshopItems, type Item } from './contents';
import { FLIGHT, PROFILE_FLIGHT, fly, phase, type Pose } from './flight';
import { armadilloItems } from './armadillo';
import { atoItems } from './ato';
import { NAMES, NEIGHBOURS, binvisibleItems, type Neighbour } from './binvisible';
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
import { drawSheet } from './sheet';
import { coatItems, isTouch, vestItems } from './skinned';
import { sozoItems } from './sozo';
import { taktwechselItems } from './taktwechsel';

export const FOV = 30;
/** From one box to the one on top of it. */
export const STEP = 430 * SCALE;
// The height of the navigation, the picture of a project page starts below it
const NAV = 80;
// All in seconds. The lid opens first, then one object after the other leaves the box
const START = 0.85;
const GAP = 0.062;
// Into the box at the end, starts before the camera is all the way up so that it never stands still
const DIVE = 2;
// The same from above an open box that has stopped there
export const ENTER = 1.7;
// Rises, unfolds, turns around once and leaves
const UNFOLD_FLIGHT = 7.8;
const UNFOLD_LEAVE = 6.5;
// So high above the floor of the box, in millimeters, and this much has to be in view up there
const UNFOLD_LIFT = 560;
const UNFOLD_VIEW = 1020;
const UNFOLD_CLOSER = 1700;
// From here on only the coat moves until the sheet rises, this is left out on the way back
const UNFOLD_SETTLED = 2.6;
// So long the things take back into the box, for the coats first the sheet and then the coat
const BACK = 1.3;
const UNFOLD_BACK = { sheet: 0.5, coat: 1.6 };
// The sheet with the text follows the last object out of the box and stops in front of the camera, up to this size in pixels
const SHEET = { width: 0.86, rise: 2.1, largest: 380 };
// In portrait the box is as wide as the screen and the sheet below it takes the rest, at least a part of the height is left for it.
// Phones have no buttons, only a link if there is a page or a website. The sheet is as wide as the picture there, which begins at `top`
const STACK = { gap: 12, buttons: 58, larger: 112, phone: 720, box: 0.62, top: 68 };

type Filling = Item[] | { items: Item[]; neighbours: Neighbour[] };
const FILL: Record<string, () => Filling | Promise<Filling>> = {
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

// Where the lamp in the box is, beside the things that would be too close to it
const LAMPS: Record<string, [number, number, number]> = {
	pivot: [0.95, BOX.height * 0.6, 0.55],
	myzelfusion: [-0.32, BOX.height * 0.88, 0.2]
};

const { lerp } = THREE.MathUtils;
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

export interface BoxSources {
	poster?: string;
	video?: string;
	/** The camera stays above the open box until it is sent into the picture. */
	stay?: boolean;
}

/** The view of a closed box, as a circle around a point relative to the box. */
export interface Orbit {
	around: number;
	down: number;
	distance: number;
	target: THREE.Vector3;
}

/** The sheet where it stops, in pixels of the page. */
export interface Reading {
	canvas: HTMLCanvasElement;
	left: number;
	top: number;
	width: number;
}

/** The box of a project, it stays empty until it is loaded. */
export function createFilledBox(project: Project | Box, number: number, { poster, video: videoSrc, stay }: BoxSources) {
	const box = createEurobox();
	const group = new THREE.Group().add(box.group);
	const lamp = new THREE.Vector3(...(LAMPS[project.id] ?? [0.1, BOX.height * 0.88, 0.35]));
	const names = project.id === 'binvisible' ? NAMES : [];

	const contents = new THREE.Group();
	contents.scale.setScalar(SCALE);
	contents.position.y = BOX.inner.floor + 0.006;
	contents.visible = false;
	group.add(contents);

	// More closed boxes of the same project, the main box always stays on top of them
	const below = (project.id === 'binvisible' ? NEIGHBOURS : []).map(() => new THREE.Group().add(createEurobox().group));

	const printed = cardArt(project).then((art) => {
		group.add(label(project, number, names, art));
		below.forEach((neighbour, i) => neighbour.add(label(project, number, NEIGHBOURS[i].names, art)));
		return art;
	});

	const neighbours: THREE.Object3D[] = [];
	let items: Item[] = [];
	let rest: Pose[] = [];
	let starts: number[] = [];
	let unfolds = false;
	let arrival = 2.4;
	const axis = new THREE.Vector3();
	const spin = new THREE.Quaternion();
	const tilt = new THREE.Euler();
	const leaning = new THREE.Quaternion();
	// Where a coat was when it was called back
	let recalled: (Pose & { time: number; bright: number }) | undefined;
	let glare = 1;
	// How far somebody has turned the coat
	let turned = 0;
	// Seconds since the camera was sent into the picture
	let entered = 0;

	// The picture of the project page lies on the floor of the box
	let photo = new THREE.Texture();
	const print = new THREE.MeshBasicMaterial({ map: photo, toneMapped: false, fog: false });
	const picture = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), print);
	picture.rotation.x = -Math.PI / 2;
	picture.position.y = BOX.inner.floor + 0.003;
	picture.renderOrder = 11;
	picture.visible = false;
	// All of it, on the floor there is only as much as fits
	const whole = new THREE.Vector2();
	/** Shows the part that fills the floor, or everything when it is unfolded. */
	function crop(unfolded = 0) {
		picture.scale.x = lerp(BOX.inner.width, whole.x, unfolded);
		picture.scale.y = lerp(BOX.inner.depth, whole.y, unfolded);
		const { map } = print;
		if (!map) return;
		map.repeat.set(picture.scale.x / whole.x, picture.scale.y / whole.y);
		map.offset.set((1 - map.repeat.x) / 2, (1 - map.repeat.y) / 2);
	}
	function fit(width: number, height: number) {
		const ratio = width / height;
		whole.x = Math.max(BOX.inner.width, BOX.inner.depth * ratio);
		whole.y = whole.x / ratio;
		crop();
	}
	const fitPhoto = () => {
		const { width, height } = (photo.image as HTMLImageElement | null) ?? { width: 3, height: 2 };
		fit(width, height);
	};
	fitPhoto();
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
	group.add(picture, paper);

	// Without a project page a sheet about the project lies on the picture
	const sheet = new THREE.Mesh(
		new THREE.PlaneGeometry(SHEET.width, SHEET.width),
		new THREE.MeshBasicMaterial({ toneMapped: false, fog: false })
	);
	const sheetRest = new THREE.Vector3(BOX.inner.width / 2 - SHEET.width / 2 - 0.12, BOX.inner.floor + 0.0045, 0.03);
	// Where it stops, as seen from the camera, and where that is
	const sheetClose = new THREE.Vector3();
	const eye = new THREE.Vector3();
	let drawn: HTMLCanvasElement | undefined;
	const shown = { left: 0, top: 0, width: 0 };
	sheet.rotation.set(-Math.PI / 2, 0, -0.06);
	sheet.position.copy(sheetRest);
	sheet.visible = false;
	sheet.renderOrder = 12;
	group.add(sheet);

	/** In portrait: how high the box is, how large the picture in it and how much is left for the sheet, all in pixels. */
	function stack(width: number, height: number) {
		const phone = width < STACK.phone;
		const buttons = !phone ? STACK.larger : 'website' in project || 'page' in project ? STACK.buttons : 0;
		const free = height - NAV - buttons - STACK.gap * 3;
		const shape = BOX.depth / BOX.width;
		const wide = Math.min(width, (free * STACK.box) / shape);
		// The camera is so high above the box then
		const top = Math.tan((FOV * Math.PI) / 360);
		const near = BOX.height + (BOX.width * height) / wide / (2 * top);
		const pixels = height / (2 * top * (near - picture.position.y));
		const [across, down] = [BOX.inner.width * pixels, BOX.inner.depth * pixels];
		return { phone, buttons, free, high: wide * shape, near, across, down, room: height - STACK.top - down - buttons - STACK.gap * 2 };
	}

	async function fill(width: number, height: number) {
		const { phone, across, room } = stack(width, height);
		const tallest = phone && height > width ? room / across : undefined;
		const [filling, loaded, written] = await Promise.all([
			FILL[project.id]?.() ?? [],
			poster ? new THREE.TextureLoader().loadAsync(poster) : undefined,
			'blocks' in project ? undefined : printed.then((art) => drawSheet(project, number, art, tallest)),
			printed
		]);
		if (loaded) {
			photo = loaded;
			photo.colorSpace = THREE.SRGBColorSpace;
			photo.anisotropy = 8;
			print.map = photo;
			print.needsUpdate = true;
			fitPhoto();
		}
		if (written) {
			drawn = written;
			// In the 3D view there are not as many pixels anyway
			const small = document.createElement('canvas');
			small.width = written.width / 2;
			small.height = written.height / 2;
			const ctx = small.getContext('2d')!;
			ctx.imageSmoothingQuality = 'high';
			ctx.drawImage(written, 0, 0, small.width, small.height);
			const map = new THREE.CanvasTexture(small);
			map.colorSpace = THREE.SRGBColorSpace;
			map.anisotropy = 8;
			sheet.material.map = map;
			sheet.material.needsUpdate = true;
			sheet.scale.y = written.height / written.width;
		}
		const full = Array.isArray(filling) ? { items: filling, neighbours: [] } : filling;
		items = full.items;
		for (const { object } of items) contents.add(object);
		full.neighbours.forEach(({ content }, i) => {
			content.scale.setScalar(SCALE);
			content.position.y = contents.position.y;
			content.visible = false;
			neighbours.push(content);
			below[i].add(content);
		});
		rest = items.map(({ object }) => ({ at: object.position.clone(), turn: object.quaternion.clone() }));
		// Some wait until the way is free
		let wait = 0;
		// The first ones take their time, then they follow faster and faster
		starts = items.map((item, i) => START + items.length * GAP * (i / items.length) ** 0.7 + (wait += item.wait ?? 0));
		// The camera waits above the box until it's almost empty and arrives at the picture then
		unfolds = items.some(({ unfold }) => unfold);
		const gone = Math.max(...items.map(({ profile, unfold }, i) => starts[i] + (unfold ? UNFOLD_FLIGHT : profile ? PROFILE_FLIGHT : FLIGHT)));
		if (items.length) arrival = gone + (unfolds ? (stay ? 1.6 : 0.2) : 0.9);
	}
	let filled: Promise<void> | undefined;

	let video: HTMLVideoElement | undefined;
	let film: THREE.VideoTexture | undefined;
	let playing = false;
	function loadVideo() {
		if (video || !videoSrc) return;
		video = document.createElement('video');
		Object.assign(video, { src: videoSrc, muted: true, loop: true, playsInline: true, preload: 'auto' });
	}

	// How high the camera rises above the open box, further away from it when the objects fly past
	function summit(aspect: number) {
		const half = Math.tan((FOV * Math.PI) / 360) * aspect;
		return BOX.height + (BOX.width * (unfolds || !items.length ? 0.6 : 0.85)) / half;
	}

	return {
		group,
		/** Once the label is on it. */
		printed,
		lid: box.lid,
		below,
		lamp,
		page,
		/** When the camera is at the picture, known once the box is loaded. */
		arrival: () => arrival,
		/** Everything stays hidden until it is shown, so that it can be prepared for drawing. */
		load: (width: number, height: number) => (filled ??= fill(width, height)),
		show() {
			for (const content of [contents, ...neighbours]) content.visible = true;
			picture.visible = !!print.map?.image;
			sheet.visible = !!sheet.material.map;
		},
		hide() {
			for (const content of [contents, ...neighbours, picture, sheet]) content.visible = false;
		},
		loadVideo,
		play() {
			loadVideo();
			playing = true;
			video?.play().then(
				() => {
					if (!video || !playing) return;
					film ??= new THREE.VideoTexture(video);
					film.colorSpace = THREE.SRGBColorSpace;
					// Otherwise it stays black until the next frame
					film.needsUpdate = true;
					print.map = film;
					fit(video.videoWidth, video.videoHeight);
					// Videos convert their colors in the shader
					print.needsUpdate = true;
				},
				() => {}
			);
		},
		pause: () => video?.pause(),
		stop() {
			playing = false;
			video?.pause();
			print.map = photo;
			print.needsUpdate = true;
			fitPhoto();
		},
		/** The sheet to read it, once the camera is there. */
		reading: (): Reading | undefined => (drawn && stay ? { canvas: drawn, ...shown } : undefined),
		/** What is playing on the floor of the box. */
		film: () => film && video,

		/** From the given view up above the open box, then down until the picture lies where the project page shows it. */
		placeCamera(camera: THREE.PerspectiveCamera, { around, down, distance, target }: Orbit, time: number, width: number, height: number, bar = 0) {
			const half = Math.tan((FOV * Math.PI) / 360) * camera.aspect;
			const rise = unfolds ? phase(time, 0.3, 2.6) : phase(time, 0.3, arrival - (stay ? 1.8 : 1.1), 1.1);
			const dive = stay ? phase(entered, 0, ENTER, 1.1) : unfolds ? phase(time, arrival - 1.15, arrival) : phase(time, arrival - DIVE, arrival, 1.1);
			const pixel = whole.x / width;
			const end = ((height - whole.y / pixel) / 2 - NAV) * pixel;

			const turn = around * (1 - rise);
			const tip = lerp(down, Math.PI / 2, rise);
			let above = summit(camera.aspect);
			const top = Math.tan((FOV * Math.PI) / 360);
			// In portrait the sheet is below the box
			const beneath = stay && height > width;
			const { phone, buttons, free, high: boxHigh, near, across, down: pictureHigh, room: left } = stack(width, height);
			if (beneath) {
				// Closer, until the edge of the box is at the edge of the screen
				above = lerp(above, near, phase(time, arrival - SHEET.rise, arrival));
			}
			if (unfolds) {
				const view = Math.tan((FOV * Math.PI) / 360) * Math.min(1, camera.aspect);
				const high = (UNFOLD_LIFT + UNFOLD_VIEW / 2 / view) * SCALE;
				// Comes closer again when the coat is gone
				above = lerp(Math.max(above, high), above, phase(time, arrival - (stay ? 1.6 : 1), arrival));
			}
			const away = lerp(lerp(distance, above, rise), whole.x / 2 / half, dive);
			const flat = Math.cos(tip) * away;
			// Circles around a point, which unlike lookAt also works straight from above
			camera.rotation.set(-tip, turn, 0, 'YXZ');
			camera.position.set(
				target.x * (1 - rise) + Math.sin(turn) * flat,
				lerp(target.y * (1 - rise), picture.position.y, dive) + Math.sin(tip) * away,
				target.z * (1 - rise) + Math.cos(turn) * flat + end * dive
			);
			if (stay) {
				const room = !beneath ? height - NAV * 2.2 : phone ? left : free - boxHigh;
				const widest = !beneath ? Math.min(SHEET.largest, width * 0.8) : phone ? across : width - STACK.gap * 2;
				const size = Math.min(widest, room / sheet.scale.y);
				const far = (SHEET.width * height) / size / (2 * top);
				const aside = Math.max(0, Math.min(width / 2 - size / 2 - 40, width * 0.34));
				sheetClose.set(((beneath ? 0 : aside) / size) * SHEET.width, far, 0);
				let lower = 0;
				if (beneath) {
					// The sheet is at the bottom, what is left is around the box
					const spare = (room - size * sheet.scale.y) / 3;
					const start = phone ? STACK.top + spare + pictureHigh / 2 : NAV + STACK.gap + spare + boxHigh / 2;
					const up = height / 2 - start;
					const moved = phase(time, arrival - SHEET.rise, arrival, 1) ** 1.5;
					lower = height / 2 - buttons - STACK.gap - (size * sheet.scale.y) / 2;
					sheetClose.z = ((lower + (phone ? up : 0)) / size) * SHEET.width;
					if (phone && camera.view) {
						// Only the picture moves, from further down the wall of the box would cover the photo
						camera.view.offsetY = up * moved * (1 - dive) - bar;
						camera.updateProjectionMatrix();
					} else camera.position.z += up * ((2 * top * (above - BOX.height)) / height) * moved * (1 - dive);
				}
				Object.assign(shown, {
					left: width / 2 + (beneath ? 0 : aside) - size / 2,
					top: height / 2 + lower - (size * sheet.scale.y) / 2,
					width: size
				});
				eye.copy(camera.position);
			}
			return rise;
		},

		/** So many seconds on the way from above the box into the picture, which the page shows then. */
		enter(seconds: number) {
			// Its shader was made for an opaque sheet and would never fade
			if (!entered && seconds) sheet.material.needsUpdate = true;
			entered = seconds;
		},

		/** Turns the coat to this angle, in addition to its own movement. */
		turnTo: (angle: number) => (turned = angle),

		/** When a coat hangs above the box, there it can go on turning. */
		hold: () => (unfolds ? starts[0] + UNFOLD_LEAVE : undefined),

		/** The time after so many seconds of flying back. */
		rewind(time: number, seconds: number) {
			if (!unfolds) return time - (seconds * arrival) / BACK;
			const leaving = arrival - SHEET.rise;
			if (time > leaving) return Math.max(leaving, time - (seconds * SHEET.rise) / UNFOLD_BACK.sheet);
			return Math.min(time, UNFOLD_SETTLED) - (seconds * UNFOLD_SETTLED) / UNFOLD_BACK.coat;
		},

		/** Moves the lid and everything in the box, returns how bright the lamp may be. A coat keeps turning with the clock. */
		move(time: number, camera: THREE.PerspectiveCamera, closing = false, clock = time) {
			let bright = 1;
			if (!closing) recalled = undefined;
			// The lid goes up and behind the box
			const up = phase(time, 0.1, 0.9);
			const back = phase(time, 0.4, 1.4);
			box.lid.position.set(0, up * 0.5 - back * 0.4, -back * 2.6);
			box.lid.rotation.x = -back * 0.5;
			const height = (summit(camera.aspect) - contents.position.y) / SCALE;
			items.forEach(({ object, away, profile, move, unfold }, i) => {
				if (unfold) {
					// Waits where it is until the sheet is back
					if (closing && time > UNFOLD_SETTLED) return void (bright = glare);
					if (closing) recalled ??= { at: object.position.clone(), turn: object.quaternion.clone(), time, bright: glare };
					const since = Math.max(0, time - starts[i]);
					const turning = closing ? since : Math.max(0, clock - starts[i]);
					const { at, turn } = rest[i];
					const out = clamp((since - UNFOLD_LEAVE) / (UNFOLD_FLIGHT - UNFOLD_LEAVE));
					// Swings back a little, then comes up to the camera and closely passes it while that dives into the box
					const leave = out * out * (2.3 * out - 1.3);
					// The camera is higher above it on narrow screens
					const closer = UNFOLD_CLOSER / Math.min(1, camera.aspect);
					const aside = out ** 6 * 620;
					const around = whirl(turning) + turned + Math.max(0, leave) * 1.2;
					const lift = soar(since);
					object.position.set(
						at.x * (1 - lift) + away.x * aside,
						at.y + lift * (UNFOLD_LIFT - at.y) + leave * closer,
						at.z + away.y * aside
					);
					// Leans from side to side while it turns, on phones and tablets it only turns
					const lean = isTouch ? 0 : phase(turning, 0.8, 2.6);
					tilt.set(Math.sin(turning * 0.9) * 0.1 * lean - leave * 0.5, 0, Math.sin(turning * 1.25 - 0.6) * 0.15 * lean);
					spin.setFromAxisAngle(axis.set(0, 1, 0), around);
					object.quaternion.copy(turn).multiply(leaning.setFromEuler(tilt)).multiply(spin);
					object.visible = since < UNFOLD_FLIGHT;
					// The coat comes so close to the lamp in the box that it would be dazzling
					bright = 1 - phase(since, 0, 0.25) * (1 - phase(since, UNFOLD_LEAVE, UNFOLD_FLIGHT));
					let back: number | undefined;
					if (recalled) {
						// From where it was it turns the short way to the pose in which it came out
						const way = clamp(1 - time / recalled.time);
						const eased = phase(way, 0, 0.5, 1);
						object.position.lerpVectors(recalled.at, object.position, eased);
						object.quaternion.slerp(recalled.turn, 1 - eased);
						bright = lerp(recalled.bright, bright, eased);
						back = phase(way, 0, 0.35, 1);
					}
					glare = bright;
					object.updateMatrix();
					if (object.visible) unfold(turning, object.matrix, back);
					return;
				}
				fly(object, rest[i], away, time - starts[i], i, height, profile ? camera.quaternion : undefined);
				if (object.visible) move?.(Math.max(0, time - starts[i]));
			});
			const read = phase(time, arrival - SHEET.rise, arrival, 1);
			sheet.position.copy(sheetRest);
			if (read) {
				// Even in the picture and not in the room, otherwise it would shoot up right in front of the camera
				const deep = eye.y - sheetRest.y;
				// Past the camera on the way into the picture
				const near = 1 + phase(entered, 0, 0.7, 1) * 0.6;
				const far = 1 / lerp(1 / deep, near / sheetClose.y, read);
				// Straight up at first because of the walls, like the objects
				const bend = read ** 1.5;
				sheet.position.set(
					eye.x + far * lerp((sheetRest.x - eye.x) / deep, (sheetClose.x * near) / sheetClose.y, bend),
					eye.y - far,
					eye.z + far * lerp((sheetRest.z - eye.z) / deep, (sheetClose.z * near) / sheetClose.y, bend)
				);
			}
			// Leans into the curve and comes to rest flat
			const sway = Math.sin(Math.PI * read);
			sheet.rotation.set(-Math.PI / 2 + sway * 0.22, sway * 0.28, -0.06 * (1 - read) - sway * 0.12);
			// Otherwise the glow of the tube beside the box would be on top of it
			sheet.material.transparent = read > 0;
			sheet.material.opacity = 1 - phase(entered, 0, 0.5, 1);
			// The camera ends so deep in the box that a wall would cut through it, the things are gone by then
			sheet.material.depthTest = read < 0.35;
			const left = stay ? ENTER - entered : arrival - time;
			paper.visible = left < 0.55;
			page.opacity = phase(-left, -0.4, 0);
			crop(phase(-left, -0.55, -0.05));
			// On top of everything while the box around it disappears
			print.transparent = paper.visible;
			print.depthTest = !paper.visible;
			return bright;
		}
	};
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
	card.name = 'label';
	card.position.set(-BOX.width / 2 + 0.24 + CARD.width / 2, 0.16 + CARD.height / 2, BOX.wall + 0.004);
	return card;
}
