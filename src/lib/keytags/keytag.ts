import * as THREE from 'three';
import { blockPlate, type Cells } from './blocks';
import { KEYS, KEY_COLUMNS, KEY_HOLE_TOP, KEY_ROWS, keyCells } from './keys';
import { createSwing } from './swing';

export interface KeytagOptions {
	name: string;
	color: string;
	/** URL of the line drawing (SVG) printed on the paper */
	icon?: string;
	/** Which of the keys hangs behind the tag */
	key?: number;
	light: StudioLight;
}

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
const COLUMNS = 19;
const ROWS = 51;
const WINDOW = { left: 4, right: 14, top: 12, bottom: 38 };
const RING = 15;
const HOLE_TOP = 3;
const HOLE_BOTTOM = 7;
const PLATE = 4;
const FRAME = 3.4;
const PAPER_Z = 1.4;
const PRINT_SCALE = 40;
// From the line to the lower inside of the ring, and where on it the key hangs
const REACH = RING - 4;
const KEY_PLACE = 3;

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

const ring: Cells = (x, y) => {
	const c = (RING - 1) / 2;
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
		ring: blockPlate(ring, RING, RING, 1.1, 0.22).translate(0, 0, -0.55),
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
function acrylic(color: string, clear: number) {
	const material = new THREE.MeshPhysicalMaterial({
		color,
		roughness: 0.12,
		clearcoat: 1,
		clearcoatRoughness: 0.03,
		transparent: true,
		side: THREE.DoubleSide
	});
	material.onBeforeCompile = (shader) => {
		shader.uniforms.clear = { value: clear };
		shader.vertexShader = shader.vertexShader
			.replace('void main() {', 'varying vec3 vBlock;\nvoid main() {')
			.replace('#include <begin_vertex>', '#include <begin_vertex>\nvBlock = position;');
		shader.fragmentShader = shader.fragmentShader
			.replace('void main() {', `uniform float clear;\nvarying vec3 vBlock;\n${GLARE}void main() {`)
			.replace(
				'#include <opaque_fragment>',
				`float edge = 1.0 - abs(dot(normal, normalize(vViewPosition)));
				float rim = smoothstep(0.06, 0.6, edge);
				vec3 shine = totalSpecular + clearcoatSpecularDirect + clearcoatSpecularIndirect;
				// The face is a thin tint, in the edges the light travels through more plastic
				vec3 deep = pow(diffuseColor.rgb, vec3(1.7)) * 0.62;
				float glare = windowLight(vBlock.xy, normal) * (1.0 - rim) * float(gl_FrontFacing) * 0.2;
				outgoingLight = mix(diffuseColor.rgb, deep, rim) + shine * 0.75 + glare;
				diffuseColor.a = clamp(mix(1.0 - clear, 0.95, rim) + dot(shine, vec3(0.25)), 0.0, 1.0);
				#include <opaque_fragment>`
			);
	};
	return material;
}

/** Polished metal. It reflects the studio and, from below, the color of its own tag. */
function chrome(metal: string, tagColor: string, envMap: THREE.Texture, columns: number, rows: number) {
	const material = new THREE.MeshStandardMaterial({ color: metal, metalness: 1, roughness: 0.04, envMap });
	material.onBeforeCompile = (shader) => {
		shader.uniforms.tagColor = { value: new THREE.Color(tagColor) };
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
				'uniform vec3 tagColor;\nuniform mat4 modelViewMatrix;\nvarying vec2 vCell;\nvarying vec3 vSide;\nvoid main() {'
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
				normal = normalize(normal + mat3(modelViewMatrix) * bulge);`
			)
			.replace(
				'#include <opaque_fragment>',
				`float below = smoothstep(0.05, -0.45, reflect(-normalize(vViewPosition), normal).y);
				outgoingLight = mix(outgoingLight, tagColor * (0.2 + outgoingLight), below * 0.3);
				#include <opaque_fragment>`
			);
	};
	material.customProgramCacheKey = () => `chrome-${columns}-${rows}`;
	return material;
}

/** The printed inlay. The frame throws a shadow on it that is tinted by the acrylic. */
function paper(print: THREE.Texture, color: string) {
	const material = new THREE.MeshBasicMaterial({ map: print });
	material.onBeforeCompile = (shader) => {
		shader.uniforms.tagColor = { value: new THREE.Color(color) };
		shader.vertexShader = shader.vertexShader
			.replace('void main() {', 'varying vec2 vPlace;\nvarying vec3 vSun;\nvarying vec3 vFace;\nvoid main() {')
			.replace(
				'#include <begin_vertex>',
				`#include <begin_vertex>
				vPlace = position.xy;
				vFace = normalMatrix * vec3(0.0, 0.0, 1.0);
				vSun = transpose(mat3(modelViewMatrix)) * vec3(-0.42, 0.55, 0.72);`
			);
		shader.fragmentShader = shader.fragmentShader
			.replace(
				'void main() {',
				`uniform vec3 tagColor;
				varying vec2 vPlace;
				varying vec3 vSun;
				varying vec3 vFace;
				${GLARE}
				// Distance to the edge of the window, positive inside
				float inside(vec2 place) {
					vec2 gap = vec2(${(PAPER.width / 2).toFixed(1)}, ${(PAPER.height / 2).toFixed(1)}) - abs(place);
					return min(gap.x, gap.y);
				}
				void main() {`
			)
			.replace(
				'#include <opaque_fragment>',
				`vec2 shift = vSun.xy / max(vSun.z, 0.25) * ${(FRAME - PAPER_Z).toFixed(1)};
				float lit = smoothstep(-0.25, 0.45, inside(vPlace + shift));
				float corner = smoothstep(1.6, 0.0, inside(vPlace));
				vec3 tint = mix(vec3(1.0), tagColor, 0.8) * 0.86;
				outgoingLight *= mix(tint, vec3(1.0), lit) * mix(vec3(1.0), tint, corner * 0.35);
				outgoingLight += windowLight(vPlace, normalize(vFace)) * 0.012;
				#include <opaque_fragment>`
			);
	};
	return material;
}

// The drawings have a viewBox only and thin lines, on the small paper they need a size and more weight
async function loadIcon(url: string) {
	const svg = await (await fetch(url)).text();
	const [, , width, height] = svg.match(/viewBox="([^"]+)"/)![1].split(/\s+/).map(Number);
	const line = (Math.max(width, height) * 0.05).toFixed(2);
	const sized = svg
		.replace('<svg', `<svg width="${width * 12}" height="${height * 12}"`)
		.replace(/stroke-width(:\s*|=")[\d.]+(px)?/g, `stroke-width$1${line}`);
	const image = new Image();
	image.src = `data:image/svg+xml,${encodeURIComponent(sized)}`;
	await image.decode();
	return image;
}

function printPaper(name: string, icon?: string) {
	const canvas = document.createElement('canvas');
	canvas.width = PAPER.width * PRINT_SCALE;
	canvas.height = PAPER.height * PRINT_SCALE;
	const ctx = canvas.getContext('2d')!;
	ctx.fillStyle = '#fbfaf7';
	ctx.fillRect(0, 0, canvas.width, canvas.height);
	ctx.save();
	// Same size on every tag, chosen so that the longest name fits
	ctx.font = `700 ${1.85 * PRINT_SCALE}px Satoshi, sans-serif`;
	ctx.fillStyle = '#1a1a2e';
	ctx.textBaseline = 'middle';
	ctx.translate(canvas.width / 2, 10.9 * PRINT_SCALE);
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
			const [width, height] = [image.width * scale, image.height * scale];
			ctx.drawImage(image, (canvas.width - width) / 2, 2.6 * PRINT_SCALE + (size - height) / 2, width, height);
			texture.needsUpdate = true;
		});
	}
	return texture;
}

/**
 * One keytag with ring and key. The origin is the inner top of the ring, where it hangs on the line.
 * Call `update` with the seconds since the last frame, `push` hits the tag.
 * Satoshi has to be loaded before, the name is drawn into a texture.
 */
export function createKeytag({ name, color, icon, key = 0, light }: KeytagOptions) {
	const parts = (shared ??= buildShared());
	const plastic = acrylic(color, 0.38);
	const metal = chrome('#f4f5f8', color, light.chrome, RING, RING);
	const { shape, color: keyColor } = KEYS[key % KEYS.length];
	const keyMetal = chrome(keyColor, color, light.chrome, KEY_COLUMNS, KEY_ROWS);
	const print = printPaper(name, icon);
	const inlay = paper(print, color);

	const group = new THREE.Group();
	const ringMesh = new THREE.Mesh(parts.ring, metal);
	const ringPivot = new THREE.Group();
	ringMesh.position.set(0, -RING / 2 + 2, 0);
	const tag = new THREE.Group();
	const keyGroup = new THREE.Group();
	for (const part of [tag, keyGroup]) part.rotation.order = 'ZYX';
	ringPivot.add(ringMesh, tag, keyGroup);
	group.add(ringPivot);

	const add = (geometry: THREE.BufferGeometry, material: THREE.Material, z: number, order: number) => {
		const mesh = new THREE.Mesh(geometry, material);
		// The upper edge of the hole lies on the ring
		mesh.position.set(0, -(ROWS / 2 - HOLE_TOP), z - PLATE / 2);
		mesh.renderOrder = order;
		tag.add(mesh);
	};
	add(parts.paper, inlay, (PLATE - FRAME) / 2 + PAPER_Z, 0);
	add(parts.frame, plastic, (PLATE - FRAME) / 2, 2);
	add(parts.head, plastic, 0, 2);
	add(parts.foot, plastic, 0, 2);

	const keyMesh = new THREE.Mesh(parts.key(shape), keyMetal);
	keyMesh.position.set(0, -(KEY_ROWS / 2 - KEY_HOLE_TOP), -0.5);
	keyGroup.add(keyMesh);

	const swing = createSwing({ ringLength: REACH, keyRest: key % 2 ? 0.42 : -0.42, phase: key * 1.7 });

	function update(seconds: number) {
		const { ring, tag: tagAngle, key: keyAngle, ringYaw, tagYaw } = swing.update(seconds);
		ringPivot.rotation.z = ring;
		ringMesh.rotation.y = ringYaw;
		tag.position.y = -REACH;
		tag.rotation.set(0, tagYaw, tagAngle - ring);
		// Behind the tag on the same ring
		keyGroup.position.set(Math.cos(ringYaw) * KEY_PLACE, -REACH, -Math.sin(ringYaw) * KEY_PLACE);
		keyGroup.rotation.set(0, tagYaw, keyAngle - ring);
	}
	update(0);

	return {
		group,
		tag,
		update,
		push: swing.push,
		dispose() {
			print.dispose();
			for (const material of [plastic, metal, keyMetal, inlay]) material.dispose();
		}
	};
}

export type StudioLight = ReturnType<typeof studioLight>;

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
		dispose() {
			plastic.dispose();
			metal.dispose();
		}
	};
}
