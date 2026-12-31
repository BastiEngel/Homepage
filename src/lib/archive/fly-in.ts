import { responsive } from '$lib/content';

// The picture of the archive on the main page grows until it is the archive itself
const SECONDS = 0.95;
const FADE = 0.45;
// The archive has to take over by then, even if it isn't completely loaded
const LATEST = 5;

let flight: { layer: HTMLElement; done: Promise<unknown> } | undefined;

/** Is there between the click and the first picture of the 3D view, resolves when the picture fills the window. */
export const flying = () => flight?.done;

/** Starts from the picture in the tile, `src` shows the archive as high as the window. */
export function flyIn(tile: HTMLImageElement, src: string) {
	if (flight || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
	const from = tile.getBoundingClientRect();
	const ratio = tile.naturalWidth / tile.naturalHeight;
	const { innerWidth: width, innerHeight: height } = window;
	const layer = document.createElement('div');
	layer.setAttribute('aria-hidden', 'true');
	// Below the navigation, and higher than the window because of Safari, see ArchiveStairs.svelte
	layer.style.cssText = 'position:fixed;inset:0 0 -10%;z-index:45;overflow:hidden;pointer-events:none';
	// Like the 3D view it always fills the height, on very wide windows also the width
	const high = Math.max(height, width / ratio);
	const wide = high * ratio;
	const picture = document.createElement('div');
	picture.style.cssText = `position:absolute;left:${(width - wide) / 2}px;top:${(height - high) / 2}px;width:${wide}px;height:${high}px;background:url("${tile.currentSrc}") center/100% 100%`;
	const sharp = Object.assign(new Image(), { sizes: `${Math.round(wide)}px`, srcset: responsive(src, '').srcset ?? '', src: tile.currentSrc });
	sharp.style.cssText = 'width:100%;height:100%;opacity:0;transition:opacity 0.2s';
	sharp.decode().then(() => (sharp.style.opacity = '1'), () => {});
	picture.append(sharp);
	layer.append(picture);
	document.body.append(layer);

	// The tile shows only a part of it
	const scale = Math.max(from.width / wide, from.height / high);
	const cutX = Math.max(0, wide - from.width / scale) / 2;
	const cutY = Math.max(0, high - from.height / scale);
	const cutTop = (cutY * parseFloat(getComputedStyle(tile).objectPosition.split(' ')[1])) / 100;
	const x = from.left + from.width / 2 - width / 2;
	const y = from.top - cutTop * scale + (high * scale) / 2 - height / 2;
	const growing = picture.animate(
		[
			{ transform: `translate(${x}px, ${y}px) scale(${scale})`, clipPath: `inset(${cutTop}px ${cutX}px ${cutY - cutTop}px round ${16 / scale}px)` },
			{ transform: 'none', clipPath: 'inset(0px 0px 0px round 0px)' }
		],
		{ duration: SECONDS * 1000, easing: 'cubic-bezier(0.6, 0, 0.2, 1)', fill: 'both' }
	);
	flight = { layer, done: growing.finished };
	setTimeout(land, LATEST * 1000);
}

/** The 3D view is there and takes over. */
export async function land() {
	const landing = flight;
	if (!landing) return;
	await landing.done;
	if (flight !== landing) return;
	flight = undefined;
	await landing.layer.animate([{ opacity: 1 }, { opacity: 0 }], { duration: FADE * 1000, fill: 'both' }).finished;
	landing.layer.remove();
}
