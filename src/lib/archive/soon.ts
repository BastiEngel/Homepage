export const nextFrame = () => new Promise(requestAnimationFrame);

/** Makes something in the next frame, all parts of a box at once would stop the scrolling. */
export async function soon<T>(make: () => T) {
	await nextFrame();
	return make();
}

let since = 0;
let busy = 5;

/** Somebody waits for a box, so more is done per frame. */
export const hurry = (on: boolean) => (busy = on ? 40 : 5);

/** For long loops, waits for the next frame as soon as this one had enough to do. */
export async function rest() {
	if (performance.now() - since < busy) return;
	await nextFrame();
	since = performance.now();
}
