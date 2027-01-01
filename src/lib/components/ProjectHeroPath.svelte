<script lang="ts">
	import { onMount } from 'svelte';
	import { base } from '$app/paths';
	import GlassLines from '$lib/components/GlassLines.svelte';
	import {
		contentFit,
		DESIGN_WIDTH,
		END_GAP,
		fitSegs,
		makeReveal,
		measureSegs,
		parseCubics,
		revealTipY,
		scaleSegs,
		spacedPoints,
		toPathD,
		type Seg
	} from '$lib/utils/fitPath';

	interface Props {
		src: string;
		color?: string;
		topOffset?: number;
		pathScale?: number;
		pathScaleX?: number;
		revealSpeed?: number;
		/** Keeps the tip of the line in the window and the drawing next to the content on every width. */
		follow?: boolean;
		wave?: boolean;
	}

	let { src, color, topOffset = 0, pathScale = 1, pathScaleX = 1, revealSpeed = 1, follow = false, wave = false }: Props = $props();

	let svgW = $state(1920);
	let svgH = $state(7737.26);
	let rawPathD = $state('');

	let svgEl: SVGSVGElement | undefined = $state();
	let pathEl: SVGPathElement | undefined = $state();

	let glass: ReturnType<typeof GlassLines> | undefined = $state();
	// Without WebGL the line is a plain stroke
	let plain = $state(false);

	let pageWidth   = $state(1440);
	let pageHeight  = $state(0);
	let innerH      = $state(0);
	let content     = $state.raw({ scale: 1, origin: 0 });

	let vwScale     = $derived(Math.min(1, pageWidth / 1440));
	let yShift      = $derived(-78 * vwScale * vwScale);
	// On wide windows only the cover grows, the content below keeps its size
	let drawWidth   = $derived(follow ? Math.min(pageWidth, DESIGN_WIDTH) : pageWidth);
	let drawOrigin  = $derived(content.origin * drawWidth / pageWidth);
	let svgTop      = $derived(content.origin + (topOffset * vwScale + yShift - drawOrigin) * content.scale);
	let svgLeft     = $derived((pageWidth - drawWidth * pathScale * pathScaleX * content.scale) / 2);
	let strokeWidth = $derived(Math.max(18, 36 * vwScale) * content.scale);

	// Below the design width the page is taller than the drawing — the line is
	// extended so it ends END_GAP px above the page end, as it does on desktop.
	let narrow = $derived(pageWidth < DESIGN_WIDTH);

	function fit(segs: Seg[]): Seg[] {
		const sx = (drawWidth / svgW) * pathScale * pathScaleX * content.scale;
		const sy = (drawWidth / svgW) * pathScale * 1.002 * content.scale;
		const scaled = scaleSegs(segs, sx, sy);
		return narrow || follow ? fitSegs(scaled, pageHeight - END_GAP - svgTop, pageWidth * 0.6 * content.scale).segs : scaled;
	}

	let rawSegs = $derived(parseCubics(rawPathD));
	let pathSegs = $derived(rawSegs.length && pageWidth && pageHeight ? fit(rawSegs) : []);
	let pathD = $derived(toPathD(pathSegs));
	let revealAt = $derived.by(() => {
		if (!pathSegs.length || !(narrow || follow)) return null;
		return makeReveal(pathSegs, follow ? Math.min(pageWidth * 0.8, innerH * 0.5) : pageWidth * 0.8);
	});

	let measured = $derived(measureSegs(pathSegs));
	let totalLength = $derived(measured.length);
	let glassLines = $derived.by(() => {
		if (!totalLength) return [];
		const { points, step } = spacedPoints(measured, 8);
		return [{ points: points.map(({ x, y }) => ({ x: x + svgLeft, y })), step }];
	});

	let cachedScrollY = 0;
	let cachedInnerH  = 0;
	let cachedPageH   = 0;

	function recalc() {
		pageWidth    = window.innerWidth;
		content      = contentFit(svgEl);
		pageHeight   = document.documentElement.scrollHeight;
		innerH       = window.innerHeight;
		cachedInnerH = innerH;
		cachedPageH  = pageHeight;
		cachedScrollY = window.scrollY;
	}

	onMount(() => {
		const speed = revealSpeed;

		let running = true;
		let rafId: number;
		let lastTime = 0;
		let currentOffset = -1;
		let prevTotalLength = 0;
		let lastWrittenOffset = '';

		function loop(now: number) {
			if (!running) return;

			const dt = lastTime === 0 ? 16.667 : Math.min(now - lastTime, 50);
			lastTime = now;

			const tl = totalLength;
			if (tl <= 0) { rafId = requestAnimationFrame(loop); return; }

			if (tl !== prevTotalLength) {
				currentOffset = prevTotalLength > 0 ? currentOffset * (tl / prevTotalLength) : tl;
				prevTotalLength = tl;
			}

			const lerpT          = 1 - Math.pow(0.88, dt / 16.667);
			const viewBottom     = cachedScrollY + cachedInnerH;
			const scrollFraction = cachedPageH > 0 ? Math.min(1, viewBottom / cachedPageH) : 0;
			const sf             = Math.min(1, scrollFraction * speed);
			const revealed       = revealAt
				? revealAt(revealTipY(cachedScrollY, cachedInnerH, cachedPageH, follow ? 6 : 1) - svgTop)
				: sf * (0.65 + sf * 0.35);
			const targetOffset   = tl * (1 - revealed);
			currentOffset += (targetOffset - currentOffset) * lerpT;
			if (Math.abs(currentOffset - targetOffset) < 0.5) currentOffset = targetOffset;

			// Skip the DOM write once settled and unchanged — avoids forcing a style/layout
			// recalc every frame forever after the reveal has finished and scrolling stopped.
			const offsetStr = currentOffset.toFixed(1);
			if (pathEl && offsetStr !== lastWrittenOffset) {
				pathEl.setAttribute('stroke-dashoffset', offsetStr);
				lastWrittenOffset = offsetStr;
			}

			glass?.draw([[0, tl - currentOffset]], now);

			rafId = requestAnimationFrame(loop);
		}

		let timers: ReturnType<typeof setTimeout>[] = [];
		const ro = new ResizeObserver(recalc);

		fetch(`${base}${src}`)
			.then(r => r.text())
			.then(text => {
				const doc = new DOMParser().parseFromString(text, 'image/svg+xml');
				const vb = doc.querySelector('svg')?.getAttribute('viewBox')?.trim().split(/[\s,]+/);
				if (vb && vb.length >= 4) {
					const w = parseFloat(vb[2]), h = parseFloat(vb[3]);
					if (w > 0 && h > 0) { svgW = w; svgH = h; }
				}
				const path = doc.querySelector('path');
				if (path) rawPathD = path.getAttribute('d') ?? '';
				recalc();
				timers = [setTimeout(recalc, 300), setTimeout(recalc, 1000)];
				window.addEventListener('resize', recalc, { passive: true });
				// Lazy images and videos change the page height after load
				ro.observe(document.body);
			})
			.catch(() => {});

		const onScroll = () => { cachedScrollY = window.scrollY; };
		window.addEventListener('scroll', onScroll, { passive: true });

		rafId = requestAnimationFrame(loop);

		return () => {
			running = false;
			cancelAnimationFrame(rafId);
			timers.forEach(clearTimeout);
			ro.disconnect();
			window.removeEventListener('resize', recalc);
			window.removeEventListener('scroll', onScroll);
		};
	});
</script>

<GlassLines
	bind:this={glass}
	bind:plain
	lines={glassLines}
	{color}
	{strokeWidth}
	top={svgTop}
	width={pageWidth}
	{pageHeight}
	wave={wave ? 0.22 : 0}
/>

<svg
	bind:this={svgEl}
	class="pointer-events-none absolute z-0"
	style="top: {svgTop}px; left: {svgLeft}px; transform: scaleY(1); transform-origin: top center; overflow: visible;"
	width={pageWidth}
	height={1}
	aria-hidden="true"
>
	{#if pathD}
		<path
			bind:this={pathEl}
			d={pathD}
			fill="none"
			stroke={plain ? (color ?? 'var(--color-line)') : 'none'}
			stroke-width={strokeWidth}
			stroke-linecap="round"
			stroke-linejoin="round"
			stroke-dasharray={totalLength > 0 ? totalLength : '0 999999'}
		/>
	{/if}
</svg>
