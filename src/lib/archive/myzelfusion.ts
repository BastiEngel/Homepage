import * as THREE from 'three';
import { group, lathe, metal, plain, type Item } from './contents';
import { flatMushroom, mushroom, sample } from './mycelium';
import { soon } from './soon';

// Everything a bit larger than in reality, because the objects are small
const SIZE = 1.45;
const EDGE = '#4fa89a';

// A regular pattern of 4 x 4 pixels, which blurs into an even tone
const DOTS = `
	ivec2 cell = ivec2(gl_FragCoord.xy) % 4;
	int order = int[16](0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5)[cell.x + cell.y * 4];
	if (diffuseColor.a < (float(order) + 0.5) / 16.0) discard;`;

/**
 * Only opaque objects shine through the plastic of the box, so there the glass is made of fine
 * dots. Everywhere else it is really transparent.
 */
export function glass(geometry: THREE.BufferGeometry, color = '#dcebea', opacity = 0.1, blurredOpacity = opacity) {
	const look = { color, opacity, side: THREE.DoubleSide };
	const clear = new THREE.MeshStandardMaterial({ ...look, roughness: 0.08, transparent: true, depthWrite: false });
	const dotted = new THREE.MeshStandardMaterial({ ...look, roughness: 0.5 });
	for (const material of [clear, dotted]) {
		// Glass is denser where it is seen from the side
		material.onBeforeCompile = (shader) => {
			shader.fragmentShader = shader.fragmentShader.replace(
				'#include <color_fragment>',
				`#include <color_fragment>
				float facing = abs(dot(normalize(vNormal), normalize(vViewPosition)));
				if (opacity > 0.0) diffuseColor.a = mix(diffuseColor.a, max(diffuseColor.a, 0.6), pow(1.0 - facing, 3.0));
				${material === dotted ? DOTS : ''}`
			);
		};
		material.customProgramCacheKey = () => (material === dotted ? 'dotted glass' : 'glass');
	}
	const blurred = new THREE.Mesh(geometry, dotted);
	blurred.onBeforeRender = (renderer) => {
		dotted.opacity = renderer.getRenderTarget() ? blurredOpacity : 0;
	};
	return new THREE.Group().add(new THREE.Mesh(geometry, clear), blurred);
}

// Colors what is behind it and stays clear
function liquid(geometry: THREE.BufferGeometry, color: string) {
	const tint = new THREE.MeshBasicMaterial({
		color,
		blending: THREE.MultiplyBlending,
		premultipliedAlpha: true,
		transparent: true,
		depthWrite: false,
		toneMapped: false,
		fog: false
	});
	return glass(geometry, '#f0b429', 0.06, 0.5).add(new THREE.Mesh(geometry, tint));
}

const ring = (radius: number, y: number, color: string, tube = 0.8) =>
	group([new THREE.TorusGeometry(radius, tube, 8, 64).rotateX(Math.PI / 2).translate(0, y, 0), plain(color, 0.2)]);

// Printed on the outside of a cylinder
function print(radius: number, height: number, y: number, angle: number, draw: (ctx: CanvasRenderingContext2D) => void) {
	const source = document.createElement('canvas');
	source.width = 256;
	source.height = 256;
	draw(source.getContext('2d')!);
	const map = new THREE.CanvasTexture(source);
	map.colorSpace = THREE.SRGBColorSpace;
	map.anisotropy = 4;
	const geometry = new THREE.CylinderGeometry(radius, radius, height, 24, 1, true, -angle / 2, angle);
	return new THREE.Mesh(
		geometry.translate(0, y + height / 2, 0),
		new THREE.MeshStandardMaterial({ map, alphaTest: 0.4, roughness: 0.6 })
	);
}

// ── Glassware ─────────────────────────────────────────────────────────────

function dish(radius: number, height: number) {
	return new THREE.Group().add(
		glass(lathe([[0, 0.6], [radius - 2, 0.6], [radius, 2.5], [radius, height]], 72)),
		ring(radius, height, EDGE),
		ring(radius - 1, 1, EDGE, 0.6)
	);
}

function petriDish(content: THREE.Object3D, turn: number) {
	content.position.y = 4;
	content.rotation.y = turn;
	const cover = dish(51.5, 13);
	cover.rotation.x = Math.PI;
	cover.position.y = 19;
	return new THREE.Group().add(dish(49, 16), cover, content);
}

function bell() {
	const wall = [[54, 0], [54, 74], [52, 86], [46, 97], [36, 105], [22, 110], [5, 112], [4.5, 115], [8, 119], [9, 124], [6, 129], [0, 131]];
	return new THREE.Group().add(glass(lathe(wall, 72), '#cfe8e4', 0.16, 0.25), ring(54, 0.8, EDGE));
}

function bottle(level: number) {
	const body = [[0, 1], [38, 1], [42, 4], [43, 9], [43, 112], [41, 121], [34, 132], [24, 141], [18, 147], [16.5, 153], [16.5, 160]];
	const cap = new THREE.CylinderGeometry(20.5, 20.5, 23, 72, 1);
	// Every second edge further inside makes the grip
	const { position } = cap.attributes;
	for (let i = 0; i < position.count; i++) {
		const angle = Math.round((Math.atan2(position.getX(i), position.getZ(i)) / Math.PI) * 36);
		if (angle % 2) position.setXYZ(i, position.getX(i) * 0.94, position.getY(i), position.getZ(i) * 0.94);
	}
	cap.computeVertexNormals();
	const blue = plain('#0b3fd0', 0.4);
	const scale = print(43.3, 72, 32, 1.5, (ctx) => {
		ctx.fillStyle = '#ffffff';
		ctx.font = '700 44px Satoshi';
		ctx.fillText('500 mL', 12, 56, 150);
		for (let i = 0; i < 9; i++) ctx.fillRect(188, 20 + i * 27, i % 2 ? 34 : 56, 7);
		ctx.fillRect(188, 20, 7, 223);
		ctx.strokeStyle = '#ffffff';
		ctx.lineWidth = 7;
		ctx.strokeRect(16, 88, 132, 86);
	});
	return new THREE.Group().add(
		liquid(lathe([[0, 3], [37, 3], [41, 9], [41, level], [0, level]]), '#ffd75e'),
		glass(lathe(body, 64)),
		group(
			[cap.translate(0, 168, 0), blue],
			[lathe([[20.5, 153], [21.5, 154], [21.5, 157], [20.5, 158]]), blue],
			[new THREE.CylinderGeometry(9, 9, 1.4, 32).translate(0, 180, 0), plain('#e2502e', 0.5)]
		),
		scale
	);
}

// Upright with the needle down
function syringe() {
	const barrel = [[3, 32], [4.5, 38], [15, 43], [18.5, 49], [18.5, 160], [21, 162], [27, 163], [27, 166], [18.5, 167]];
	const scale = print(18.8, 104, 50, 1.7, (ctx) => {
		ctx.fillStyle = '#1d3f8f';
		for (let i = 0; i < 21; i++) ctx.fillRect(40, 6 + i * 12, i % 5 ? 60 : 110, 4);
	});
	return new THREE.Group().add(
		liquid(lathe([[0, 42], [14, 45], [17, 50], [17, 104], [0, 104]]), '#ffe08a'),
		glass(lathe(barrel, 48)),
		group(
			// The ground glass of the plunger is milky
			[lathe([[0, 105], [17.4, 105], [17.4, 116], [13, 119], [13, 194], [22, 197], [23, 200], [22, 204], [0, 205]]), plain('#e3ecec', 0.45)],
			[lathe([[0, 22], [5, 22], [6.5, 26], [6.5, 33], [4, 36], [0, 36]], 28), metal],
			[lathe([[0, 12], [2.4, 12], [4.4, 23], [0, 23]], 24), plain('#e07a1f', 0.45)],
			[new THREE.CylinderGeometry(0.9, 0.9, 14, 12).translate(0, 6, 0), metal]
		),
		scale
	);
}

// ── Plastic container ─────────────────────────────────────────────────────

const JAR = { half: 56, height: 146, radius: 20 };

function square(half: number, radius: number, hole = 0) {
	const outline = (path: THREE.Path, half: number, radius: number) => {
		const c = half - radius;
		path.absarc(c, c, radius, 0, Math.PI / 2, false);
		path.absarc(-c, c, radius, Math.PI / 2, Math.PI, false);
		path.absarc(-c, -c, radius, Math.PI, Math.PI * 1.5, false);
		path.absarc(c, -c, radius, Math.PI * 1.5, Math.PI * 2, false);
		return path;
	};
	const shape = outline(new THREE.Shape(), half, radius) as THREE.Shape;
	if (hole) shape.holes.push(outline(new THREE.Path(), half - hole, radius - hole / 2));
	return shape;
}

function slab(shape: THREE.Shape, y: number, height: number, bevel = 1) {
	return new THREE.ExtrudeGeometry(shape, {
		depth: height - 2 * bevel,
		bevelSize: bevel,
		bevelOffset: -bevel,
		bevelThickness: bevel,
		bevelSegments: 2,
		curveSegments: 10
	}).rotateX(-Math.PI / 2).translate(0, y + bevel, 0);
}

function jar() {
	const { half, height, radius } = JAR;
	return new THREE.Group().add(
		glass(slab(square(half, radius, 2), 0, height), '#e6eaec', 0.08),
		group([slab(square(half - 3, radius - 2), 2, 15), plain('#2b1c12', 1)])
	);
}

function jarLid() {
	const { half, height, radius } = JAR;
	const grey = plain('#83898d', 0.5);
	return new THREE.Group().add(
		group([slab(square(half + 3, radius + 2, 9), height + 1, 17), grey], [slab(square(half - 3, radius - 2, 5), height - 9, 10), plain('#4a4e52', 0.7)]),
		glass(slab(square(half - 6, radius - 4), height + 12, 2, 0.5), '#e6eaec', 0.3)
	);
}

/** Mushrooms from the printer and what they grew in, in the order in which it leaves the box. */
export async function myzelfusionItems(): Promise<Item[]> {
	const items: Item[] = [];
	// Away is an angle seen from above, 0 is to the right and a quarter turn is towards the viewer
	function add(object: THREE.Object3D, [x, y, z]: number[], away: number, [a, b, c] = [0, 0, 0]) {
		object.position.set(x, y, z).multiplyScalar(SIZE);
		object.rotation.set(a, b, c);
		object.scale.setScalar(SIZE);
		items.push({ object, away: new THREE.Vector2(Math.cos(away), Math.sin(away)) });
	}

	const container = [-124, 0, -58];
	const shown = [34, 0, 24];
	const stack = [-138, 0, 62];

	add(await soon(jarLid), container, -2);
	// Lies in front, on the rim of its barrel
	add(await soon(syringe), [-20, 15, 107], 0.6, [0, 0.07, -Math.PI / 2 + 0.074]);
	add(petriDish(await flatMushroom(), 0.5), [stack[0] - 2, 40, stack[2]], 3);
	add(bell(), [shown[0], 2, shown[2]], -2.8);
	add(await soon(() => bottle(96)), [22, 0, -80], -1.3, [0, -0.5, 0]);
	add(await mushroom(11.3), [container[0], 21, container[2]], -2.6, [0, -0.6, 0]);
	add(await mushroom(3.7), [shown[0], 3, shown[2]], 1.2, [0, -0.3, 0]);
	items[items.length - 1].profile = true;
	add(await soon(() => bottle(78)), [122, 0, -78], -0.5, [0, -0.7, 0]);
	add(petriDish(await sample(3.4, -0.1), 3.4), [stack[0] + 2, 20, stack[2] + 1], 1.9);
	add(await soon(jar), container, 3.6);
	add(petriDish(await sample(1.3, 0.3), 1.3), stack, 2.7);
	add(dish(61, 15), shown, 1.1);
	// The mushroom that turns to the camera is slower
	items[items.length - 1].wait = 0.25;
	return items;
}
