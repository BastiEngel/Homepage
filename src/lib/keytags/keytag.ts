import * as THREE from 'three';
import { blockPlate, type Cells } from './blocks';
import { KEYS, KEY_COLUMNS, KEY_HOLE_TOP, KEY_ROWS, keyCells } from './keys';
import { createSwing } from './swing';

export interface KeytagOptions {
	name: string;
	color: string;
	/** URL of the line drawing (SVG) printed on the paper */
	icon?: string;
	/** Print the drawing upright instead of along the name */
	iconUpright?: boolean;
	/** Which of the keys hangs behind the tag */
	key?: number;
	/** The breeze moves neighbours almost at the same time */
	together?: boolean;
	light: StudioLight;
}

/** Size of the plate in cells, `hole` is where it lies on the ring */
export const TAG_SIZE = { width: 19, height: 51, hole: 3 };

export const KEYTAG_COLORS: Record<string, string> = {
	'kick-and-vote': '#12b76a',
	binvisible: '#ff5a1f',
	myzelfusion: '#e6399b',
	peebee: '#ffb000',
	pivot: '#1a6bff',
	archive: '#e5293e',
	about: '#726bff'
};

// All sizes in cells
const COLUMNS = TAG_SIZE.width;
const ROWS = TAG_SIZE.height;
const WINDOW = { left: 4, right: 14, top: 12, bottom: 38 };
const RING = 23;
const HOLE_TOP = TAG_SIZE.hole;
const HOLE_BOTTOM = 7;
const PLATE = 4;
const FRAME = 3.4;
const PAPER_Z = 1.4;
const PRINT_SCALE = 40;
// From the line to the lower inside of the ring, and where on it the key hangs
export const REACH = RING - 4;
const KEY_PLACE = 3;
const KEYRING = 25;
/** Keys on this layer are drawn behind all tags */
export const KEY_LAYER = 1;

const middle = (COLUMNS - 1) / 2;
const round = (x: number, y: number, cx: number, cy: number, radius: number) =>
	(x - cx) ** 2 + (y - cy) ** 2 <= radius ** 2;

const body: Cells = (x, y) => {
	const cy = Math.min(Math.max(y, middle), ROWS - 1 - middle);
	return round(x, y, middle, cy, middle + 0.35);
};
const slot: Cells = (x, y) =>
	y >= HOLE_TOP && y <= HOLE_BOTTOM && Math.abs(x - middle) <= (y === HOLE_TOP || y === HOLE_BOTTOM ? 2 : 3);
const hole: Cells = (x, y) => slot(x, y) || slot(x, ROWS - 1 - y);
const PAPER = { width: WINDOW.right - WINDOW.left + 1, height: WINDOW.bottom - WINDOW.top + 1 };
const pane: Cells = (x, y) =>
	x >= WINDOW.left && x <= WINDOW.right && y >= WINDOW.top && y <= WINDOW.bottom;

// The body consists of three plates that meet in stepped joints
const head: Cells = (x, y) => y < 10 - Math.floor(Math.abs(x - middle) / 2);
const foot: Cells = (x, y) => head(x, ROWS - 1 - y);
const part = (area: Cells): Cells => (x, y) => body(x, y) && !hole(x, y) && !pane(x, y) && area(x, y);

const ring = (size: number): Cells => (x, y) => {
	const c = (size - 1) / 2;
	return round(x, y, c, c, c + 0.35) && !round(x, y, c, c, c - 1.1);
};

let shared: ReturnType<typeof buildShared> | undefined;

// Every keytag uses the same plates, only print, color and key differ
function buildShared() {
	const keys = new Map<string, THREE.BufferGeometry>();
	return {
		head: blockPlate(part(head), COLUMNS, ROWS, PLATE),
		foot: blockPlate(part(foot), COLUMNS, ROWS, PLATE),
		frame: blockPlate(part((x, y) => !head(x, y) && !foot(x, y)), COLUMNS, ROWS, FRAME),
		paper: new THREE.PlaneGeometry(PAPER.width, PAPER.height),
		ring: blockPlate(ring(RING), RING, RING, 1.1, 0.22).translate(0, 0, -0.55),
		key(shape: (typeof KEYS)[number]['shape']) {
			if (!keys.has(shape)) keys.set(shape, blockPlate(keyCells(shape), KEY_COLUMNS, KEY_ROWS, 1));
			return keys.get(shape)!;
		}
	};
}

// Window light that wanders over the face while the tag turns
const GLARE = `float windowLight(vec2 place, vec3 normal) {
	float across = place.x + place.y * 0.55 + normal.x * 46.0 - normal.y * 30.0;
	return smoothstep(-9.0, -7.5, across) * smoothstep(3.0, 1.0, across)
		+ 0.6 * smoothstep(5.0, 5.8, across) * smoothstep(8.4, 7.4, across);
}
`;

/** Clear plastic without a transmission pass, so the page behind the canvas shows through. */
function acrylic(color: string, clear: number, dark: Dark, side: THREE.Side) {
	const material = new THREE.MeshPhysicalMaterial({
		color,
		roughness: 0.12,
		clearcoat: 1,
		clearcoatRoughness: 0.03,
		transparent: true,
		side
	});
	material.onBeforeCompile = (shader) => {
		shader.uniforms.clear = { value: clear };
		shader.uniforms.dark = dark;
		shader.vertexShader = shader.vertexShader
			.replace('void main() {', 'varying vec3 vBlock;\nvoid main() {')
			.replace('#include <begin_vertex>', '#include <begin_vertex>\nvBlock = position;');
		shader.fragmentShader = shader.fragmentShader
			.replace('void main() {', `uniform float clear;\nuniform float dark;\nvarying vec3 vBlock;\n${GLARE}void main() {`)
			.replace(
				'#include <opaque_fragment>',
				`float edge = 1.0 - abs(dot(normal, normalize(vViewPosition)));
				float rim = smoothstep(0.06, 0.6, edge);
				vec3 shine = totalSpecular + clearcoatSpecularDirect + clearcoatSpecularIndirect;
				// The face is a thin tint, in the edges the light travels through more plastic
				vec3 deep = pow(diffuseColor.rgb, vec3(1.7)) * 0.62;
				// On a dark page the face gets deeper and the edges glow
				vec3 face = mix(diffuseColor.rgb, pow(diffuseColor.rgb, vec3(1.25)) * 0.72, dark);
				deep = mix(deep, diffuseColor.rgb * 1.1 + 0.03, dark);
				float glare = windowLight(vBlock.xy, normal) * (1.0 - rim) * float(gl_FrontFacing) * mix(0.2, 0.09, dark);
				outgoingLight = mix(face, deep, rim) + shine * mix(0.75, 0.5, dark) + glare;
				diffuseColor.a = clamp(mix(1.0 - clear, 0.95, rim) + dot(shine, vec3(0.25)), 0.0, 1.0);
				#include <opaque_fragment>`
			);
	};
	return material;
}

// Distance to the edge of the window, positive inside
const INSIDE = `float inside(vec2 place) {
	vec2 gap = vec2(${(PAPER.width / 2).toFixed(1)}, ${(PAPER.height / 2).toFixed(1)}) - abs(place);
	return min(gap.x, gap.y);
}
`;

/** Polished metal. It reflects the studio and, from below, the color of its own tag. */
function chrome(metal: string, tagColor: string, light: StudioLight, columns: number, rows: number) {
	const material = new THREE.MeshStandardMaterial({ color: metal, metalness: 1, roughness: 0.04, envMap: light.chrome });
	material.onBeforeCompile = (shader) => {
		shader.uniforms.tagColor = { value: new THREE.Color(tagColor) };
		shader.uniforms.dark = light.dark;
		shader.vertexShader = shader.vertexShader
			.replace('void main() {', 'varying vec2 vCell;\nvarying vec3 vSide;\nvoid main() {')
			.replace(
				'#include <begin_vertex>',
				`#include <begin_vertex>
				vCell = position.xy + vec2(${(columns / 2).toFixed(1)}, ${(rows / 2).toFixed(1)});
				vSide = normal;`
			);
		shader.fragmentShader = shader.fragmentShader
			.replace(
				'void main() {',
				'uniform vec3 tagColor;\nuniform float dark;\nuniform mat4 modelViewMatrix;\nvarying vec2 vCell;\nvarying vec3 vSide;\nvoid main() {'
			)
			.replace(
				'#include <normal_fragment_maps>',
				// Flat faces would mirror a single color, so the whole part is slightly curved and
				// every block shows one pixel of that reflection
				`#include <normal_fragment_maps>
				vec3 side = normalize(vSide);
				vec2 cell = floor(vCell - side.xy * 0.5) + 0.5;
				vec3 bulge = vec3((cell / vec2(${columns}.0, ${rows}.0) - 0.5) * vec2(1.1, 1.5), 0.0);
				bulge -= side * dot(bulge, side);
				normal = normalize(normal + mat3(modelViewMatrix) * bulge / length(modelViewMatrix[0].xyz));`
			)
			.replace(
				'#include <opaque_fragment>',
				`float below = smoothstep(0.05, -0.45, reflect(-normalize(vViewPosition), normal).y);
				outgoingLight = mix(outgoingLight, tagColor * (0.2 + outgoingLight), below * 0.3);
				// Black reflections would look like gaps on a dark page
				outgoingLight += diffuseColor.rgb * 0.09 * dark;
				#include <opaque_fragment>`
			);
	};
	material.customProgramCacheKey = () => `chrome-${columns}-${rows}`;
	return material;
}

/** The printed inlay. The frame throws a shadow on it that is tinted by the acrylic. */
function paper(print: THREE.Texture, color: string, dark: Dark) {
	const material = new THREE.MeshBasicMaterial({ map: print });
	material.onBeforeCompile = (shader) => {
		shader.uniforms.tagColor = { value: new THREE.Color(color) };
		shader.uniforms.dark = dark;
		shader.vertexShader = shader.vertexShader
			.replace('void main() {', 'varying vec2 vPlace;\nvarying vec3 vSun;\nvoid main() {')
			.replace(
				'#include <begin_vertex>',
				`#include <begin_vertex>
				vPlace = position.xy;
				vSun = transpose(mat3(modelViewMatrix)) * vec3(-0.42, 0.55, 0.72);`
			);
		shader.fragmentShader = shader.fragmentShader
			.replace(
				'void main() {',
				`uniform vec3 tagColor;
				uniform float dark;
				varying vec2 vPlace;
				varying vec3 vSun;
				${INSIDE}
				void main() {`
			)
			.replace(
				'#include <opaque_fragment>',
				`vec2 shift = vSun.xy / max(vSun.z, 0.25) * ${(FRAME - PAPER_Z).toFixed(1)};
				float lit = smoothstep(-0.7, 0.8, inside(vPlace + shift));
				float corner = smoothstep(1.4, 0.0, inside(vPlace));
				vec3 tint = mix(vec3(1.0), tagColor, 0.5) * 0.92;
				outgoingLight *= mix(tint, vec3(1.0), lit) * mix(vec3(1.0), tint, corner * 0.25);
				// The paper is not perfectly flat
				outgoingLight *= 0.97 + 0.03 * sin(vPlace.x * 0.5 + vPlace.y * 0.12 + vSun.x);
				outgoingLight *= mix(1.0, 0.68, dark);
				#include <opaque_fragment>`
			);
	};
	return material;
}

/** The thin clear sheet in front of the paper. Only its reflections are visible. */
function clearSheet(dark: Dark) {
	const material = new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false });
	material.onBeforeCompile = (shader) => {
		shader.uniforms.dark = dark;
		shader.vertexShader = shader.vertexShader
			.replace('void main() {', 'varying vec2 vPlace;\nvarying vec3 vFace;\nvoid main() {')
			.replace(
				'#include <begin_vertex>',
				`#include <begin_vertex>
				vPlace = position.xy;
				vFace = normalMatrix * vec3(0.0, 0.0, 1.0);`
			);
		shader.fragmentShader = shader.fragmentShader
			.replace(
				'void main() {',
				`uniform float dark;
				varying vec2 vPlace;
				varying vec3 vFace;
				${GLARE}
				void main() {`
			)
			.replace(
				'#include <opaque_fragment>',
				`vec3 face = normalize(vFace);
				float sheen = 0.5 + 0.5 * sin(vPlace.y * 0.16 + face.y * 9.0 + face.x * 6.0);
				float haze = 0.03 + 0.07 * sheen + 0.35 * pow(1.0 - abs(face.z), 1.5);
				outgoingLight = vec3(1.0);
				diffuseColor.a = clamp((haze + windowLight(vPlace, face) * 0.22) * mix(1.0, 0.45, dark), 0.0, 1.0);
				#include <opaque_fragment>`
			);
	};
	return material;
}

// The drawings have a viewBox only, a canvas needs their size
async function loadIcon(url: string) {
	const svg = await (await fetch(url)).text();
	const [, , width, height] = svg.match(/viewBox="([^"]+)"/)![1].split(/\s+/).map(Number);
	const sized = svg.replace('<svg', `<svg width="${width * 12}" height="${height * 12}"`);
	const image = new Image();
	image.src = `data:image/svg+xml,${encodeURIComponent(sized)}`;
	await image.decode();
	return image;
}

// Slightly warm and cloudy with a few fibres
function drawSheet(ctx: CanvasRenderingContext2D, width: number, height: number) {
	ctx.fillStyle = '#f3efe6';
	ctx.fillRect(0, 0, width, height);
	for (let i = 0; i < 2600; i++) {
		const x = Math.random() * width;
		const y = Math.random() * height;
		ctx.fillStyle = Math.random() < 0.5 ? 'rgba(120, 100, 70, 0.07)' : 'rgba(255, 255, 255, 0.35)';
		ctx.beginPath();
		ctx.arc(x, y, 1 + Math.random() * 5, 0, Math.PI * 2);
		ctx.fill();
	}
	for (let i = 0; i < 170; i++) {
		const x = Math.random() * width;
		const y = Math.random() * height;
		const turn = Math.random() * Math.PI * 2;
		const length = 8 + Math.random() * 22;
		ctx.strokeStyle = Math.random() < 0.6 ? 'rgba(110, 90, 60, 0.16)' : 'rgba(255, 255, 255, 0.7)';
		ctx.lineWidth = 1.5;
		ctx.beginPath();
		ctx.moveTo(x, y);
		ctx.quadraticCurveTo(x + length, y, x + Math.cos(turn) * length, y + Math.sin(turn) * length);
		ctx.stroke();
	}
}

function printPaper({ name, icon, iconUpright }: KeytagOptions) {
	const canvas = document.createElement('canvas');
	canvas.width = PAPER.width * PRINT_SCALE;
	canvas.height = PAPER.height * PRINT_SCALE;
	const ctx = canvas.getContext('2d')!;
	drawSheet(ctx, canvas.width, canvas.height);
	ctx.save();
	// Same size on every tag, chosen so that the longest name fits
	ctx.font = `700 ${1.85 * PRINT_SCALE}px Satoshi, sans-serif`;
	ctx.fillStyle = '#1a1a2e';
	ctx.textBaseline = 'middle';
	ctx.translate(canvas.width / 2, 10.7 * PRINT_SCALE);
	ctx.rotate(Math.PI / 2);
	ctx.fillText(name, 0, 0);
	ctx.restore();

	const texture = new THREE.CanvasTexture(canvas);
	texture.colorSpace = THREE.SRGBColorSpace;
	texture.anisotropy = 8;
	if (icon) {
		loadIcon(icon).then((image) => {
			const size = 7.4 * PRINT_SCALE;
			const scale = size / Math.max(image.width, image.height);
			ctx.save();
			ctx.translate(canvas.width / 2, 2.3 * PRINT_SCALE + size / 2);
			// Read in the same direction as the name
			if (!iconUpright) ctx.rotate(Math.PI / 2);
			ctx.scale(scale, scale);
			ctx.drawImage(image, -image.width / 2, -image.height / 2);
			ctx.restore();
			texture.needsUpdate = true;
		});
	}
	return texture;
}

/** The big ring that holds several keytags, its center is the origin. */
export function createKeyring(light: StudioLight) {
	const material = chrome('#d5d9e0', '#b4bac5', light, KEYRING, KEYRING);
	const geometry = blockPlate(ring(KEYRING), KEYRING, KEYRING, 1.1, 0.22).translate(0, 0, -0.55);
	return {
		mesh: new THREE.Mesh<THREE.BufferGeometry, THREE.Material>(geometry, material),
		dispose() {
			geometry.dispose();
			material.dispose();
		}
	};
}

/**
 * One keytag with ring and key. The origin is the inner top of the ring, where it hangs on the line.
 * Call `update` with the seconds since the last frame, `push` hits the tag.
 * Satoshi has to be loaded before, the name is drawn into a texture.
 */
export function createKeytag(options: KeytagOptions) {
	const { color, key = 0, together, light } = options;
	const parts = (shared ??= buildShared());
	// Back before front. With DoubleSide three.js does the same, but sets up the material again in every frame
	const plastic = [THREE.BackSide, THREE.FrontSide].map((side) => acrylic(color, 0.38, light.dark, side));
	const metal = chrome('#f4f5f8', color, light, RING, RING);
	const { shape, color: keyColor } = KEYS[key % KEYS.length];
	const keyMetal = chrome(keyColor, color, light, KEY_COLUMNS, KEY_ROWS);
	const print = printPaper(options);
	const inlay = paper(print, color, light.dark);
	const sheet = clearSheet(light.dark);

	const group = new THREE.Group();
	const ringMesh = new THREE.Mesh(parts.ring, metal);
	const ringPivot = new THREE.Group();
	ringMesh.position.set(0, -RING / 2 + 2, 0);
	const tag = new THREE.Group();
	const keyGroup = new THREE.Group();
	tag.rotation.order = 'ZYX';
	ringPivot.add(ringMesh, tag, keyGroup);
	// The line of the homepage is made of glass, so the back of the ring shines through
	const faintMetal = together && chrome('#f4f5f8', color, light, RING, RING);
	if (faintMetal) {
		Object.assign(faintMetal, {
			blending: THREE.CustomBlending,
			blendSrc: THREE.ConstantAlphaFactor,
			blendDst: THREE.OneMinusConstantAlphaFactor,
			blendAlpha: 0.3,
			depthFunc: THREE.GreaterDepth,
			depthWrite: false
		});
		const back = new THREE.Mesh(parts.ring, faintMetal);
		// Right after the mask of the line, before anything else can hide it
		back.renderOrder = -0.5;
		ringMesh.add(back);
	}
	group.add(ringPivot);

	const add = (geometry: THREE.BufferGeometry, material: THREE.Material, z: number, order: number) => {
		const mesh = new THREE.Mesh(geometry, material);
		// The upper edge of the hole lies on the ring
		mesh.position.set(0, -(ROWS / 2 - HOLE_TOP), z - PLATE / 2);
		mesh.renderOrder = order;
		tag.add(mesh);
	};
	add(parts.paper, inlay, (PLATE - FRAME) / 2 + PAPER_Z, 0);
	add(parts.paper, sheet, (PLATE - FRAME) / 2 + PAPER_Z + 0.9, 3);
	for (const side of plastic) add(parts.frame, side, (PLATE - FRAME) / 2, 2);
	for (const side of plastic) add(parts.head, side, 0, 2);
	for (const side of plastic) add(parts.foot, side, 0, 2);

	const keyMesh = new THREE.Mesh(parts.key(shape), keyMetal);
	keyMesh.position.set(0, -(KEY_ROWS / 2 - KEY_HOLE_TOP), -0.5);
	if (together) keyMesh.layers.set(KEY_LAYER);
	keyGroup.add(keyMesh);

	const swing = createSwing({
		ringLength: REACH,
		// Leaning tags already uncover their keys, those just hang down
		keyRest: together ? 0 : key % 2 ? 0.42 : -0.42,
		// Leaning tags hold each other, so they need more wind
		breeze: together ? 7 : 1,
		phase: key * (together ? 0.05 : 1.7)
	});

	function update(seconds: number) {
		const { ring, tag: tagAngle, key: keyAngle, ringYaw, tagYaw } = swing.update(seconds);
		ringPivot.rotation.z = ring;
		ringMesh.rotation.y = ringYaw;
		tag.position.y = -REACH;
		tag.rotation.set(0, tagYaw, tagAngle - ring);
		// Behind the tag on the same ring
		keyGroup.position.set(Math.cos(ringYaw) * KEY_PLACE, -REACH, -Math.sin(ringYaw) * KEY_PLACE);
		// Parallel to the tag, otherwise a turned key would cut through the paper
		keyGroup.quaternion.copy(tag.quaternion);
		keyGroup.rotateZ(keyAngle - tagAngle);
	}
	update(0);

	return {
		group,
		swing,
		pose: swing.state,
		update,
		push: swing.push,
		dispose() {
			print.dispose();
			for (const material of [...plastic, metal, keyMetal, inlay, sheet]) material.dispose();
			if (faintMetal) faintMetal.dispose();
		}
	};
}

export type StudioLight = ReturnType<typeof studioLight>;
/** Shared by all materials, 1 on a dark page and 0 on a light one */
type Dark = { value: number };

/** Softboxes for the polished edges and a studio with hard contrasts for the metal. */
export function studioLight(renderer: THREE.WebGLRenderer) {
	const generator = new THREE.PMREMGenerator(renderer);
	type Panel = [width: number, height: number, position: [number, number, number], strength: number];
	const build = (wall: string, panels: Panel[], blur: number) => {
		const room = new THREE.Scene();
		room.background = new THREE.Color(wall);
		for (const [width, height, position, strength] of panels) {
			const panel = new THREE.Mesh(
				new THREE.PlaneGeometry(width, height),
				new THREE.MeshBasicMaterial({ color: new THREE.Color(strength, strength, strength), side: THREE.DoubleSide })
			);
			panel.position.set(...position);
			panel.lookAt(0, 0, 0);
			room.add(panel);
		}
		return generator.fromScene(room, blur).texture;
	};
	const plastic = build(
		'#83868f',
		[
			[8, 3, [0, 7, 3], 9],
			[2, 9, [-7, 1, 3], 6],
			[1.2, 8, [7, 0, 2], 4],
			[8, 2, [0, -7, 2], 0.05],
			[5, 1.2, [-2, 4, 8], 3]
		],
		0.02
	);
	const metal = build(
		'#5d626e',
		[
			[14, 5, [0, 8, 2], 2.4],
			[16, 1.6, [0, 1.9, 8], 0.02],
			[5, 1.6, [1, -0.6, 9], 1.3],
			[3, 7, [-6, 3, 6], 2.6],
			[1.2, 14, [-8, 0, 1], 0.03],
			[1.4, 12, [6, 0, 6], 0.04],
			[2.5, 12, [8, 0, 1], 2.2],
			[16, 4, [0, -7, 4], 0.7]
		],
		0
	);
	generator.dispose();
	return {
		plastic,
		chrome: metal,
		dark: { value: 0 } as Dark,
		dispose() {
			plastic.dispose();
			metal.dispose();
		}
	};
}
