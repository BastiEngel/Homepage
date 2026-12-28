import * as THREE from 'three';
import { blockPlate, type Cells } from './blocks';
import { ICONS } from './icons';

export interface KeytagOptions {
	/** Project id, picks the icon */
	id: string;
	name: string;
	color: string;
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
const ROWS = 49;
const WINDOW = { left: 4, right: 14, top: 12, bottom: 36 };
const RING = 15;
const HOLE_ROW = 5;

const middle = (COLUMNS - 1) / 2;
const round = (x: number, y: number, cx: number, cy: number, radius: number) =>
	(x - cx) ** 2 + (y - cy) ** 2 <= radius ** 2;

const body: Cells = (x, y) => {
	const cy = Math.min(Math.max(y, middle), ROWS - 1 - middle);
	return round(x, y, middle, cy, middle + 0.35);
};
const hole: Cells = (x, y) => round(x, y, middle, HOLE_ROW, 2.3) || round(x, y, middle, ROWS - 1 - HOLE_ROW, 2.3);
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

// Every keytag uses the same plates, only icon, color and name differ
function buildShared() {
	return {
		head: blockPlate(part(head), COLUMNS, ROWS, 4.6, 0.2),
		foot: blockPlate(part(foot), COLUMNS, ROWS, 4.6, 0.2),
		frame: blockPlate(part((x, y) => !head(x, y) && !foot(x, y)), COLUMNS, ROWS, 3.8, 0.2),
		pane: blockPlate(pane, COLUMNS, ROWS, 1.2),
		ring: blockPlate(ring, RING, RING, 1.1, 0.22)
	};
}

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
			.replace('void main() {', 'uniform float clear;\nvarying vec3 vBlock;\nvoid main() {')
			.replace(
				'#include <opaque_fragment>',
				`float edge = 1.0 - abs(dot(normal, normalize(vViewPosition)));
				float rim = smoothstep(0.06, 0.6, edge);
				vec3 shine = totalSpecular + clearcoatSpecularDirect + clearcoatSpecularIndirect;
				// The face is a thin tint, in the edges the light travels through more plastic
				vec3 deep = pow(diffuseColor.rgb, vec3(1.7)) * 0.62;
				// Window light that wanders over the face while the tag turns
				float across = vBlock.x + vBlock.y * 0.55 + normal.x * 46.0 - normal.y * 30.0;
				float glare = smoothstep(-9.0, -7.5, across) * smoothstep(3.0, 1.0, across)
					+ 0.6 * smoothstep(5.0, 5.8, across) * smoothstep(8.4, 7.4, across);
				glare *= (1.0 - rim) * float(gl_FrontFacing) * 0.2;
				outgoingLight = mix(diffuseColor.rgb, deep, rim) + shine * 0.75 + glare;
				diffuseColor.a = clamp(mix(1.0 - clear, 0.95, rim) + dot(shine, vec3(0.25)), 0.0, 1.0);
				#include <opaque_fragment>`
			);
	};
	return material;
}

function nameTexture(name: string) {
	const canvas = document.createElement('canvas');
	canvas.width = 448;
	canvas.height = 160;
	const ctx = canvas.getContext('2d')!;
	ctx.fillStyle = '#1a1a2e';
	ctx.textBaseline = 'middle';
	let size = 66;
	do ctx.font = `700 ${--size}px Satoshi, sans-serif`;
	while (ctx.measureText(name).width > canvas.width - 8);
	ctx.fillText(name, 4, canvas.height / 2);
	const texture = new THREE.CanvasTexture(canvas);
	texture.colorSpace = THREE.SRGBColorSpace;
	texture.anisotropy = 8;
	return texture;
}

/**
 * One keytag. Its origin is the inner top of the ring, where it hangs on the line,
 * so rotating `group` swings it. `tag` turns around the hole.
 * Satoshi has to be loaded before, the name is drawn into a texture.
 */
export function createKeytag({ id, name, color }: KeytagOptions) {
	shared ??= buildShared();
	const colored = acrylic(color, 0.38);
	const raised = acrylic(color, 0.1);
	const milky = acrylic('#ffffff', 0.12);
	const steel = new THREE.MeshStandardMaterial({ color: '#d3d6de', metalness: 1, roughness: 0.2 });
	const texture = nameTexture(name);
	const ink = new THREE.MeshBasicMaterial({ map: texture, transparent: true, depthWrite: false });

	const group = new THREE.Group();
	const tag = new THREE.Group();
	group.add(tag);

	const ringMesh = new THREE.Mesh(shared.ring, steel);
	ringMesh.position.set(0, -RING / 2 + 1, 0);
	ringMesh.rotation.y = 1.0;
	group.add(ringMesh);

	// The lower edge of the ring runs through the hole
	tag.position.y = -RING + 2;
	const plates = new THREE.Group();
	plates.position.set(0, -(ROWS / 2 - HOLE_ROW) + 1.4, -1.9);
	tag.add(plates);

	const add = (geometry: THREE.BufferGeometry, material: THREE.Material, z: number, order: number) => {
		const mesh = new THREE.Mesh(geometry, material);
		mesh.position.z = z;
		mesh.renderOrder = order;
		plates.add(mesh);
		return mesh;
	};
	// Slightly smaller than its opening, otherwise the walls flicker
	add(shared.pane, milky, 1.1, 1).scale.set(0.98, 0.99, 1);
	add(shared.frame, colored, 0, 2);
	add(shared.head, colored, -0.4, 2);
	add(shared.foot, colored, -0.4, 2);

	const rows = ICONS[id];
	const icon = rows && blockPlate((x, y) => rows[y][x] === '#', 11, 11, 0.9, 0.2);
	if (icon) {
		const mesh = add(icon, raised, 2.2, 3);
		mesh.scale.setScalar(0.8);
		mesh.position.y = ROWS / 2 - WINDOW.top - 5.4;
	}

	const text = add(new THREE.PlaneGeometry(14.6, 5.2), ink, 2.34, 4);
	text.rotation.z = -Math.PI / 2;
	text.position.y = ROWS / 2 - WINDOW.top - 17.6;

	return {
		group,
		tag,
		ring: ringMesh,
		dispose() {
			icon?.dispose();
			text.geometry.dispose();
			texture.dispose();
			for (const material of [colored, raised, milky, steel, ink]) material.dispose();
		}
	};
}

/** Softboxes that the polished edges reflect. */
export function studioLight(renderer: THREE.WebGLRenderer) {
	const room = new THREE.Scene();
	room.background = new THREE.Color('#83868f');
	const panel = (width: number, height: number, position: [number, number, number], strength: number) => {
		const light = new THREE.Mesh(
			new THREE.PlaneGeometry(width, height),
			new THREE.MeshBasicMaterial({ color: new THREE.Color(strength, strength, strength), side: THREE.DoubleSide })
		);
		light.position.set(...position);
		light.lookAt(0, 0, 0);
		room.add(light);
	};
	panel(8, 3, [0, 7, 3], 9);
	panel(2, 9, [-7, 1, 3], 6);
	panel(1.2, 8, [7, 0, 2], 4);
	panel(8, 2, [0, -7, 2], 0.05);
	panel(5, 1.2, [-2, 4, 8], 3);

	const generator = new THREE.PMREMGenerator(renderer);
	const target = generator.fromScene(room, 0.02);
	generator.dispose();
	return target.texture;
}
