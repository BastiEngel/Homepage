import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { scanOf } from './skinned';

const FOV = 30;
// The navigation above and the button below stay free, in pixels
const AROUND = 210;

/** A 3D scan that can be turned and looked at from close up. */
export async function createScan(canvas: HTMLCanvasElement, id: string) {
	const mesh = await scanOf(id);
	const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
	renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
	const scene = new THREE.Scene().add(mesh, new THREE.HemisphereLight('#ffffff', '#b5b0aa', 2.6));
	const sun = new THREE.DirectionalLight('#ffffff', 1.6);
	const camera = new THREE.PerspectiveCamera(FOV, 1, 10, 20000);
	// Lights what the viewer looks at
	sun.position.set(-600, 800, 600);
	camera.add(sun);
	scene.add(camera);

	mesh.geometry.computeBoundingSphere();
	const { radius } = mesh.geometry.boundingSphere!;
	const controls = new OrbitControls(camera, canvas);
	controls.enableDamping = true;
	controls.enablePan = false;
	controls.autoRotate = !matchMedia('(prefers-reduced-motion: reduce)').matches;
	controls.autoRotateSpeed = 1.6;
	controls.addEventListener('start', () => (controls.autoRotate = false));

	function resize() {
		const { clientWidth: width, clientHeight: height } = canvas;
		if (!width || !height) return;
		camera.aspect = width / height;
		camera.updateProjectionMatrix();
		const distance = radius / Math.sin((FOV * Math.PI) / 360) / Math.min(Math.max(0.4, 1 - AROUND / height), camera.aspect * 1.15);
		controls.minDistance = radius * 1.1;
		controls.maxDistance = distance * 1.3;
		// Keeps the direction it is looked at from
		if (!camera.position.lengthSq()) camera.position.set(0, 0.12, 1);
		camera.position.setLength(distance);
		renderer.setSize(width, height, false);
	}
	const observer = new ResizeObserver(resize);
	observer.observe(canvas);
	resize();
	renderer.setAnimationLoop(() => {
		controls.update();
		renderer.render(scene, camera);
	});

	return () => {
		observer.disconnect();
		renderer.setAnimationLoop(null);
		controls.dispose();
		mesh.geometry.dispose();
		mesh.material.map?.dispose();
		mesh.material.dispose();
		renderer.dispose();
		renderer.forceContextLoss();
	};
}
