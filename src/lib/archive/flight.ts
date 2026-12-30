import * as THREE from 'three';

// In seconds
export const FLIGHT = 1.5;
export const PROFILE_FLIGHT = 1.9;
// Passes the camera this far beside it, in millimeters
const ASIDE = 300;

const clamp = (value: number) => Math.min(1, Math.max(0, value));
// Starts slowly, gets faster and stops softly
export const phase = (time: number, from: number, to: number, late = 1.4) => {
	const t = clamp((time - from) / (to - from)) ** late;
	return t * t * (3 - 2 * t);
};

export interface Pose {
	at: THREE.Vector3;
	turn: THREE.Quaternion;
}

const axis = new THREE.Vector3();
const spin = new THREE.Quaternion();

/**
 * Moves an object on one long curve out of the box and closely past the camera above it.
 * The height of the camera is in millimeters, facing is only for those that turn their side to it.
 */
export function fly(
	object: THREE.Object3D,
	{ at, turn }: Pose,
	away: THREE.Vector2,
	since: number,
	index: number,
	height: number,
	facing?: THREE.Quaternion
) {
	const t = clamp(since / (facing ? PROFILE_FLIGHT : FLIGHT));
	// Faster and faster, straight up at first because of the walls and then more and more to the side
	const way = t ** 1.8;
	const bend = way * way;
	object.position.set(
		at.x + (away.x * ASIDE - at.x) * bend,
		at.y + (height - at.y) * way,
		at.z + (away.y * ASIDE - at.z) * bend
	);
	if (facing) object.quaternion.slerpQuaternions(turn, facing, phase(t, 0.25, 0.7));
	else {
		// Tumbles in the direction it flies, each at its own speed and only when it has room for that
		const tumble = clamp((t - 0.3) / 0.7) ** 2;
		spin.setFromAxisAngle(axis.set(away.y, 0, -away.x), tumble * (1 + ((index * 0.9) % 1.4)));
		object.quaternion.copy(turn).premultiply(spin);
	}
	object.visible = t < 1;
}
