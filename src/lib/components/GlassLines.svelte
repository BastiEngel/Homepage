<script lang="ts">
	import { onMount } from 'svelte';
	import { createGlassLine, LOOKS, tintedLooks, type GlassPath } from '$lib/utils/glassLine';

	interface Props {
		/** The first one is the main line, all others grow out of it */
		lines: GlassPath[];
		/** Clear glass without one */
		color?: string;
		strokeWidth: number;
		/** Position of the drawing on the page */
		top: number;
		width: number;
		pageHeight: number;
		/** Height of a sideways ripple in tube radii */
		wave?: number;
		/** Several lines melt into one body */
		merge?: boolean;
		/** Without WebGL the line has to be a plain stroke */
		plain?: boolean;
	}

	let { lines, color, strokeWidth, top, width, pageHeight, wave = 0, merge = false, plain = $bindable(false) }: Props = $props();

	let canvasEl: HTMLCanvasElement | undefined = $state();
	let glass: ReturnType<typeof createGlassLine> | undefined = $state.raw();
	let looks = $derived(color ? tintedLooks(color) : LOOKS);

	// The canvas only covers the window plus a margin and moves along with the scroll position
	const BAND_MARGIN = 300;
	let viewHeight = $state(0);
	let lineBottom = $derived.by(() => {
		let bottom = 0;
		for (const { points } of lines) for (const { y } of points) bottom = Math.max(bottom, y);
		// Must not make the page longer
		return Math.min(bottom + strokeWidth, pageHeight - top);
	});
	let bandHeight = $derived(Math.max(1, Math.ceil(Math.min(lineBottom, viewHeight + 2 * BAND_MARGIN))));
	let bandTop = 0;
	let outdated = true;
	let dark = false;
	let lastTips = '';
	let lastWave = 0;

	function placeBand(force = false) {
		if (!canvasEl) return;
		const from = window.scrollY - top;
		const to = from + window.innerHeight;
		const slack = BAND_MARGIN / 3;
		const maxTop = Math.max(0, lineBottom - bandHeight);
		const covered =
			(bandTop <= 0 || from - slack >= bandTop) && (bandTop >= maxTop || to + slack <= bandTop + bandHeight);
		if (covered && !force) return;
		bandTop = Math.max(0, Math.min(maxTop, Math.round(from - BAND_MARGIN)));
		canvasEl.style.transform = `translateY(${bandTop}px)`;
		outdated = true;
	}

	/** Draws every line between two distances from its start, does nothing if the picture stays the same. */
	export function draw(parts: [number, number][], now: number) {
		if (!glass || !lines.length) return;
		placeBand();
		const tips = parts.map(([from, to]) => `${from.toFixed(1)} ${to.toFixed(1)}`).join();
		// ~30fps is enough for the ripple
		const waveDue = wave > 0 && now - lastWave >= 32;
		if (!outdated && !waveDue && tips === lastTips) return;
		outdated = false;
		lastTips = tips;
		if (waveDue) lastWave = now;
		glass.draw(bandTop, parts, dark ? looks.dark : looks.light, wave, (now * 0.005) % (Math.PI * 2));
	}

	onMount(() => {
		const darkMode = matchMedia('(prefers-color-scheme: dark)');
		const updateDark = () => {
			dark = darkMode.matches;
			outdated = true;
		};
		darkMode.addEventListener('change', updateDark);
		updateDark();
		// Only grows, so a phone's address bar doesn't keep resizing the canvas
		const updateView = () => (viewHeight = Math.max(viewHeight, window.innerHeight));
		window.addEventListener('resize', updateView, { passive: true });
		updateView();
		try {
			glass = createGlassLine(canvasEl!, () => (outdated = true), merge);
		} catch (error) {
			console.warn('The glass line is not available', error);
			plain = true;
		}
		return () => {
			darkMode.removeEventListener('change', updateDark);
			window.removeEventListener('resize', updateView);
			glass?.dispose();
		};
	});

	$effect(() => {
		if (!glass) return;
		glass.resize(width, bandHeight, 1);
		placeBand(true);
	});

	$effect(() => {
		if (!glass || !lines.length) return;
		glass.setLines(lines, strokeWidth);
		outdated = true;
	});
</script>

<canvas
	bind:this={canvasEl}
	class="pointer-events-none absolute left-0 z-0"
	style="top: {top}px; width: {width}px; height: {bandHeight}px;"
	aria-hidden="true"
></canvas>
