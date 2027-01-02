<script lang="ts">
	import { tick, onMount } from 'svelte';
	import { generateGarlandPath, lineWidth, sampleFanPoints, phoneScale } from '$lib/utils/garlandPath';
	import { DESIGN_WIDTH, makeReveal, measureSegs, parseCubics, revealTipY, type Measured } from '$lib/utils/fitPath';
	import { createGlassLine, LOOKS } from '$lib/utils/glassLine';
	import { site } from '$lib/content';
	import { createSwirl, type Swirl, type TrackPoint } from '$lib/utils/swirl';
	import type { Rail } from '$lib/keytags/slide';
	import type { GarlandPoint } from '$lib/types';

	interface Props {
		onpoints?: (points: GarlandPoint[], rail: Rail) => void;
		featuredCount?: number;
		/** The line flies in out of the camera first */
		intro?: boolean;
		/** The line reached the place where the keys hang */
		onlaid?: () => void;
	}

	let { onpoints, featuredCount = 3, intro = false, onlaid }: Props = $props();

	// ── Module-level cache ────────────────────────────────────────────────────
	// Survives component unmount/remount across SvelteKit navigations.
	// On back-navigation the expensive LUT + char-width builds are skipped
	// entirely when the viewport hasn't changed.
	type LUTEntry = { x: number; y: number; cos: number; sin: number };
	const _cache: {
		pathD: string;
		lut: LUTEntry[];
		lutStep: number;
		lutTotal: number;
		charWidths: number[];
		oneRepeatPx: number;
		width: number;
		height: number;
		fontSize: number;
	} = {
		pathD: '', lut: [], lutStep: 2, lutTotal: 0,
		charWidths: [], oneRepeatPx: 0,
		width: 0, height: 0, fontSize: 0
	};
	// ─────────────────────────────────────────────────────────────────────────

	let pathElement: SVGPathElement | undefined = $state();
	let canvasEl: HTMLCanvasElement | undefined = $state();
	let glassEl: HTMLCanvasElement | undefined = $state();
	let glass: ReturnType<typeof createGlassLine> | undefined = $state.raw();
	// Without WebGL the line is a plain stroke
	let plain = $state(false);
	let dark = false;
	let glassOutdated = true;
	let pathD = $state('');
	let totalLength = $state(0);
	let heroPathFraction = $state(0.15);
	let pageWidth = $state(1440);
	let pageHeight = $state(0);
	let heroHeight = $state(0);

	let vwScale = $derived(Math.min(1, pageWidth / 1440));
	let yShift = $derived(-80 * vwScale * vwScale);
	let yScale = $derived(0.85 + 0.15 * vwScale);
	// Below the design width the reveal follows the window instead of the page share
	let revealAt = $derived(
		pathD && pageWidth < DESIGN_WIDTH
			? makeReveal(parseCubics(pathD), pageWidth * 0.8)
			: null
	);
	let phone = $derived(phoneScale(pageWidth));
	let strokeWidth = $derived(lineWidth(pageWidth));
	let fontSize = $derived(phone ? 15 * phone : Math.max(12, (24 / 0.85) * vwScale));

	const marqueeText = `  ${site.marquee} `;
	const repeatCount = 40;
	const fullText = marqueeText.repeat(repeatCount);
	const chars = [...fullText]; // Unicode-aware split — emoji = 1 element

	// Path lookup table — built once per path change, interpolated per-frame
	let pathLUT: LUTEntry[] = [];
	let pathLUTStep = 2;
	let pathLUTTotal = 0;
	// The table once more, tells the glass line about a new path
	let currentLUT: LUTEntry[] = $state.raw([]);

	// Only while the line flies in
	let swirl: Swirl | null = null;
	let introTime = 0;
	let introDone = !intro;
	// Distance from the start to the last key
	let keysEnd = 0;

	// Character layout in CSS pixels
	let charCumWidths: number[] = [];
	let oneRepeatPx = 0;

	function buildPathLUT(line: Measured) {
		const total = line.length;
		if (total <= 0) return;
		// Still finer than a marquee character (~25px)
		const SAMPLE_COUNT = 600;
		const step = Math.max(1, total / SAMPLE_COUNT);
		const raw: { x: number; y: number }[] = [];
		for (let d = 0; d < total; d += step) {
			raw.push(line.at(d));
		}
		raw.push(line.at(total));
		const lut: LUTEntry[] = [];
		for (let i = 0; i < raw.length; i++) {
			const p1 = raw[i];
			const p2 = raw[i + 1] ?? p1;
			const angle = Math.atan2(p2.y - p1.y, p2.x - p1.x);
			lut.push({ x: p1.x, y: p1.y, cos: Math.cos(angle), sin: Math.sin(angle) });
		}
		pathLUT = lut;
		pathLUTStep = step;
		pathLUTTotal = total;
		// Persist to module cache
		_cache.lut = lut;
		_cache.lutStep = step;
		_cache.lutTotal = total;
	}

	// The render loop only ever reads indices [0, charsPerRepeat) of charCumWidths
	// (one repeat's worth) — measuring the other 39 repeats was pure waste.
	const repeatChars = [...marqueeText];

	// Distance from the line's middle down to the baseline. Measured from a capital,
	// since browsers disagree on where textBaseline 'middle' is
	let baselineOffset = 0;

	function buildCharWidths(ctx: CanvasRenderingContext2D) {
		ctx.setTransform(1, 0, 0, 1, 0, 0);
		ctx.font = `700 ${fontSize}px 'Satoshi', sans-serif`;
		ctx.textBaseline = 'alphabetic';
		baselineOffset = ctx.measureText('H').actualBoundingBoxAscent / 2;
		// Skip if font size and canvas dimensions are unchanged (cache hit)
		if (_cache.fontSize === fontSize && _cache.charWidths.length > 0) {
			charCumWidths = _cache.charWidths;
			oneRepeatPx = _cache.oneRepeatPx;
			return;
		}
		const cumWidths: number[] = [];
		let cum = 0;
		for (const ch of repeatChars) {
			cumWidths.push(cum);
			cum += ctx.measureText(ch).width + (ch === ' ' ? 12 : 0);
		}
		charCumWidths = cumWidths;
		oneRepeatPx = cum;
		_cache.charWidths = cumWidths;
		_cache.oneRepeatPx = oneRepeatPx;
		_cache.fontSize = fontSize;
	}

	// Every character drawn once, upright, at twice the screen resolution. Rotated
	// text on a canvas is rasterized again for each new angle, which made up most
	// of the page's load. Moving a finished image costs next to nothing.
	const ATLAS_SCALE = 2;
	let atlas: HTMLCanvasElement | null = null;
	let atlasKey = '';
	let atlasOutdated = true;
	const glyphs = new Map<string, { sx: number; width: number }>();
	let glyphPad = 0;
	let glyphHeight = 0;

	// The browser empties all canvases when it restarts its graphics, for example after standby
	function renewAtlas() {
		atlas = null;
		atlasOutdated = true;
	}

	function buildAtlas(dpr: number) {
		const color = plain ? '#ffffff' : (dark ? LOOKS.dark : LOOKS.light).text;
		const key = `${fontSize}|${dpr}|${color}`;
		if (atlas && atlasKey === key) return;
		if (!atlas) {
			atlas = document.createElement('canvas');
			atlas.addEventListener('contextrestored', renewAtlas);
		}
		const ctx = atlas.getContext('2d');
		if (!ctx) return;
		const scale = dpr * ATLAS_SCALE;
		const font = `700 ${fontSize}px 'Satoshi', sans-serif`;
		glyphPad = Math.ceil(fontSize * 0.25);
		glyphHeight = Math.ceil(fontSize * 1.6);
		glyphs.clear();
		ctx.font = font;
		let x = 0;
		for (const ch of new Set(repeatChars)) {
			if (ch === ' ') continue;
			const width = Math.ceil(ctx.measureText(ch).width) + 2 * glyphPad;
			glyphs.set(ch, { sx: x * scale, width });
			x += width;
		}
		atlas.width = Math.ceil(x * scale);
		atlas.height = Math.ceil(glyphHeight * scale);
		// Resizing a canvas resets its context
		ctx.setTransform(scale, 0, 0, scale, 0, 0);
		ctx.font = font;
		ctx.fillStyle = color;
		ctx.textBaseline = 'alphabetic';
		for (const [ch, g] of glyphs) {
			ctx.fillText(ch, g.sx / scale + glyphPad, glyphHeight / 2 + baselineOffset);
		}
		atlasKey = key;
	}

	function lutPoint(dist: number) {
		const lut: (LUTEntry & Partial<TrackPoint>)[] = swirl?.points ?? pathLUT;
		if (lut.length === 0) return { x: 0, y: 0, cos: 1, sin: 0, scale: 1 };
		const t = (dist - (swirl?.start ?? 0)) / pathLUTStep;
		const i = Math.max(0, Math.min(Math.floor(t), lut.length - 2));
		const frac = t - i;
		const a = lut[i];
		const b = lut[i + 1];
		const scale = a.scale ?? 1;
		return {
			x: a.x + (b.x - a.x) * frac,
			y: a.y + (b.y - a.y) * frac,
			cos: a.cos + (b.cos - a.cos) * frac,
			sin: a.sin + (b.sin - a.sin) * frac,
			scale: scale + ((b.scale ?? 1) - scale) * frac
		};
	}

	// Cached layout values — updated via passive scroll/resize listeners
	let cachedScrollY = 0;
	let cachedInnerH = 0;
	let cachedPageH = 0;

	// The canvas only covers the window plus a margin and moves along with the
	// scroll position. A page-length one has to be re-uploaded whole every frame.
	const BAND_MARGIN = 300;
	let viewHeight = $state(0);
	let logicalH = $derived(Math.ceil(pageHeight / yScale));
	let bandHeight = $derived(Math.min(logicalH, Math.ceil((viewHeight + 2 * BAND_MARGIN) / yScale)));
	let bandTop = 0;

	// Returns true if the canvas had to move, so its text has to be drawn again
	function placeBand(force = false) {
		if (!canvasEl) return false;
		const top = (cachedScrollY - yShift) / yScale;
		const bottom = top + cachedInnerH / yScale;
		const slack = BAND_MARGIN / 3;
		const maxTop = Math.max(0, logicalH - bandHeight);
		const covered =
			(bandTop <= 0 || top - slack >= bandTop) &&
			(bandTop >= maxTop || bottom + slack <= bandTop + bandHeight);
		if (covered && !force) return false;
		bandTop = Math.max(0, Math.min(maxTop, Math.round(top - BAND_MARGIN / yScale)));
		canvasEl.style.transform = `translateY(${bandTop * yScale}px) scaleY(${yScale})`;
		if (glassEl) glassEl.style.transform = `translateY(${bandTop * yScale}px)`;
		glassOutdated = true;
		return true;
	}

	function recalculate() {
		if (typeof document === 'undefined') return;
		const w = window.innerWidth;
		// Not scrollHeight — it includes the old canvas, so the page could never get shorter
		const h = document.body.offsetHeight;
		cachedInnerH = window.innerHeight;
		// Only grows, so a phone's address bar doesn't keep resizing the canvas
		viewHeight = Math.max(viewHeight, cachedInnerH);
		cachedPageH = h;
		cachedScrollY = window.scrollY;

		// Restore from cache if dimensions unchanged (back-navigation fast path)
		if (_cache.pathD && _cache.width === w && Math.abs(_cache.height - h) < 8) {
			pageWidth = w;
			pageHeight = h;
			heroHeight = cachedInnerH;
			pathD = _cache.pathD;
			if (_cache.lut.length > 0) {
				pathLUT = _cache.lut;
				pathLUTStep = _cache.lutStep;
				pathLUTTotal = _cache.lutTotal;
				charCumWidths = _cache.charWidths;
				oneRepeatPx = _cache.oneRepeatPx;
			}
			return;
		}

		pageWidth = w;
		pageHeight = h;
		const heroEl = document.querySelector('section.relative[class*="h-"]');
		heroHeight = heroEl ? heroEl.getBoundingClientRect().height : window.innerHeight;
		const effectiveYScale = 0.85 + 0.15 * Math.min(1, w / 1440);
		// The drawing ends beside the About tile, the curves after it lead to the page end
		const aboutEl = document.querySelector('#about .project-tile');
		const about = aboutEl?.getBoundingClientRect();
		const shift = -80 * Math.min(1, w / 1440) ** 2;
		const drawnEndY = about
			? (about.top + cachedScrollY + about.height * 0.62 - shift) / effectiveYScale
			: null;
		const newPathD = generateGarlandPath(w, h / effectiveYScale, drawnEndY, heroHeight / effectiveYScale);
		pathD = newPathD;
		_cache.pathD = newPathD;
		// The LUT and length belong to the old path — force a re-measure
		_cache.lut = [];
		_cache.lutTotal = 0;
		_cache.width = w;
		_cache.height = h;
	}

	$effect(() => {
		// Defer first recalculate behind RAF so browser paints the page first
		let rafId = requestAnimationFrame(() => recalculate());

		let resizeTimer: ReturnType<typeof setTimeout> | undefined;
		const onResize = () => {
			clearTimeout(resizeTimer);
			// Invalidate cache on resize
			_cache.width = 0;
			resizeTimer = setTimeout(recalculate, 150);
		};
		window.addEventListener('resize', onResize, { passive: true });

		// Deferred recalculate to catch late-loading fonts/images (only if needed)
		const timer = setTimeout(() => {
			if (_cache.width !== window.innerWidth) recalculate();
		}, 400);

		const ro = new ResizeObserver(() => {
			clearTimeout(resizeTimer);
			resizeTimer = setTimeout(recalculate, 150);
		});
		ro.observe(document.body);

		return () => {
			cancelAnimationFrame(rafId);
			window.removeEventListener('resize', onResize);
			clearTimeout(timer);
			clearTimeout(resizeTimer);
			ro.disconnect();
		};
	});

	// Cached canvas context and DPR — avoid per-frame lookups
	let cachedCtx: CanvasRenderingContext2D | null = null;
	let cachedDpr = 1;

	// Resize canvas to match layout — also rebuilds char widths on font-size change
	$effect(() => {
		if (!canvasEl || !pageWidth || !pageHeight) return;
		cachedDpr = window.devicePixelRatio || 1;
		atlasOutdated = true;
		canvasEl.width = Math.round(pageWidth * cachedDpr);
		canvasEl.height = Math.round(bandHeight * cachedDpr);
		canvasEl.style.width = pageWidth + 'px';
		canvasEl.style.height = bandHeight + 'px';
		placeBand(true);
		cachedCtx = canvasEl.getContext('2d');
		if (cachedCtx) buildCharWidths(cachedCtx);
	});

	onMount(() => {
		const darkMode = matchMedia('(prefers-color-scheme: dark)');
		const updateDark = () => {
			dark = darkMode.matches;
			glassOutdated = atlasOutdated = true;
		};
		darkMode.addEventListener('change', updateDark);
		updateDark();
		try {
			glass = createGlassLine(glassEl!, () => {
				glassOutdated = true;
				renewAtlas();
			});
		} catch (error) {
			console.warn('The glass line is not available', error);
			plain = true;
		}
		return () => {
			darkMode.removeEventListener('change', updateDark);
			glass?.dispose();
		};
	});

	$effect(() => {
		if (!glass || !pageWidth || !bandHeight) return;
		glass.resize(pageWidth, bandHeight * yScale, yScale);
		glassOutdated = true;
	});

	function reportPoints(line: Measured, heroH: number) {
		if (!onpoints || featuredCount <= 0) return;
		const points = sampleFanPoints(line, featuredCount, heroH, pageWidth).map((p) => ({ ...p, y: p.y * yScale + yShift }));
		keysEnd = points[points.length - 1].distance;
		const at = (distance: number) => {
			// Above the window it goes on straight
			const d = Math.max(0, distance);
			const [a, b] = [line.at(d), line.at(d + 4)];
			const [dx, dy] = [(b.x - a.x) / 4, (b.y - a.y) / 4];
			return {
				x: a.x + dx * (distance - d),
				y: (a.y + dy * (distance - d)) * yScale + yShift,
				angle: Math.atan2(dy * yScale, dx)
			};
		};
		onpoints(points, { at });
	}

	// Measure path, build LUT, compute fan points after DOM flush
	$effect(() => {
		if (!pathElement || !pathD) return;
		const hh = heroHeight;

		// Fast path: if cache is warm (same dimensions), restore LUT immediately
		if (_cache.lut.length > 0 && _cache.lutTotal > 0) {
			pathLUT = _cache.lut;
			pathLUTStep = _cache.lutStep;
			pathLUTTotal = _cache.lutTotal;
			totalLength = _cache.lutTotal;
			if (canvasEl) {
				const ctx = canvasEl.getContext('2d');
				if (ctx) buildCharWidths(ctx);
			}
			currentLUT = pathLUT;
			if (onpoints && featuredCount > 0) {
				tick().then(() => {
					if (!pathElement) return;
					reportPoints(measureSegs(parseCubics(pathD)), hh);
				});
			}
			return;
		}

		tick().then(() => {
			if (!pathElement) return;
			const line = measureSegs(parseCubics(pathD));
			const len = line.length;
			if (len <= 0) return;

			totalLength = len;

			// On phones the line starts out drawn all the way behind the first tile
			const drawnTo = pageWidth < 768 ? Math.max(hh, window.innerHeight / yScale) : hh;
			for (let i = 0; i <= 100; i++) {
				const pt = line.at((i / 100) * len);
				if (pt.y > drawnTo) {
					heroPathFraction = i / 100;
					break;
				}
				if (i === 100) heroPathFraction = 1;
			}

			buildPathLUT(line);
			currentLUT = pathLUT;

			if (canvasEl) {
				const ctx = canvasEl.getContext('2d');
				if (ctx) buildCharWidths(ctx);
			}

			reportPoints(line, hh);
		});
	});

	$effect(() => {
		if (!glass || !currentLUT.length) return;
		// Further down nobody would see it
		if (!introTime && window.scrollY > window.innerHeight / 2) introDone = true;
		swirl = introDone
			? null
			: createSwirl(currentLUT, pathLUTStep, Math.min(1, pageWidth / strokeWidth / 36, innerHeight / strokeWidth / 25), (x, y) => ({ x: x * pageWidth, y: (y * window.innerHeight - yShift) / yScale }));
		glass.setLines([swirl ? { points: swirl.points, step: pathLUTStep, start: swirl.start } : { points: currentLUT, step: pathLUTStep }], strokeWidth);
		glassOutdated = true;
	});

	// Text on a canvas doesn't wait for its font — measure again once it's there
	onMount(() => {
		document.fonts.load("700 20px 'Satoshi'").then(() => {
			_cache.fontSize = 0;
			atlasKey = '';
			atlasOutdated = true;
			if (cachedCtx) buildCharWidths(cachedCtx);
		}, () => {});
	});

	// Unified animation loop — direct DOM + Canvas writes, no Svelte state touched per frame
	onMount(() => {
		let running = true;
		let rafId: number;
		let lastTime = 0;
		let currentOffset = -1;
		let prevTotalLength = 0;
		let textStart = 0;
		let lastWrittenOffset = '';
		let canvasAccum = 0;
		let laid = false;

		function loop(now: number) {
			if (!running) return;

			const dt = lastTime === 0 ? 16.667 : Math.min(now - lastTime, 50);
			lastTime = now;

			const tl = totalLength;
			// The glass may come later than the path, the line must not be there before it flies in
			if (tl <= 0 || (!introDone && !swirl && !plain)) {
				rafId = requestAnimationFrame(loop);
				return;
			}

			// Proportional re-init on resize
			if (tl !== prevTotalLength) {
				currentOffset =
					prevTotalLength > 0
						? currentOffset * (tl / prevTotalLength)
						: tl * (1 - heroPathFraction);
				prevTotalLength = tl;
			}

			// Time-based lerp — consistent at any refresh rate
			const lerpT = 1 - Math.pow(0.88, dt / 16.667);

			const viewBottom = cachedScrollY + cachedInnerH;
			const scrollFraction = cachedPageH > 0 ? Math.min(1, viewBottom / cachedPageH) : 0;
			const progress = revealAt
				? revealAt((revealTipY(cachedScrollY, cachedInnerH, cachedPageH) - yShift) / yScale)
				: scrollFraction;
			const revealed = Math.max(heroPathFraction, Math.min(1, progress));
			const targetOffset = tl * (1 - revealed);
			currentOffset += (targetOffset - currentOffset) * lerpT;
			if (Math.abs(currentOffset - targetOffset) < 0.5) currentOffset = targetOffset;

			// Path draw — direct setAttribute, bypasses Svelte scheduler.
			// Skip the write once settled at the same value — avoids forcing a
			// style/layout recalc every frame once the user stops scrolling.
			const offsetStr = currentOffset.toFixed(1);
			const tipMoved = offsetStr !== lastWrittenOffset;
			if (pathElement && tipMoved) {
				pathElement.setAttribute('stroke-dashoffset', offsetStr);
				lastWrittenOffset = offsetStr;
				glassOutdated = true;
			}

			// Canvas text draw — skip entirely when path not yet visible
			const revealedLength = tl - currentOffset;
			// Both ends of the part that is drawn
			let tail = 0;
			let head = revealedLength;
			if (swirl) {
				introTime += dt;
				const ends = swirl.at(introTime, revealedLength);
				({ tail, head } = ends);
				glassOutdated = true;
				if (ends.done) {
					introDone = true;
					swirl = null;
					glass?.setLines([{ points: currentLUT, step: pathLUTStep }], strokeWidth);
				}
			}
			if (!laid && (!intro || plain || introDone || head > keysEnd)) {
				laid = true;
				onlaid?.();
			}
			// The text comes along with the line
			const shift = head - revealedLength;

			canvasAccum += dt;
			// ~30fps like the GarlandTag ticker, no visible difference for a slow marquee. Only a moving tip needs every frame
			if (cachedCtx && (revealedLength > 1 || swirl) && pathLUTTotal > 0 && oneRepeatPx > 0 && charCumWidths.length > 0 && (placeBand() || tipMoved || swirl || canvasAccum >= 33)) {
				const speedPx = pathLUTTotal * 0.00005 * (canvasAccum / 16.667);
				canvasAccum = 0;
				textStart = ((textStart - speedPx) % oneRepeatPx + oneRepeatPx) % oneRepeatPx;

				const dpr = cachedDpr;
				const ctx = cachedCtx;

				// Text outside the canvas band is "revealed" but invisible, so it's skipped
				const viewTopY = bandTop - fontSize;
				const viewBottomY = bandTop + bandHeight + fontSize;

				ctx.setTransform(1, 0, 0, 1, 0, 0);
				ctx.clearRect(0, 0, canvasEl!.width, canvasEl!.height);

				if (atlasOutdated) buildAtlas(dpr);
				atlasOutdated = false;
				const atlasScale = dpr * ATLAS_SCALE;

				const charsPerRepeat = Math.round(chars.length / repeatCount);
				const repeatsNeeded = Math.ceil((revealedLength + textStart) / oneRepeatPx) + 1;
				outerLoop: for (let r = Math.min(0, Math.floor((tail - shift) / oneRepeatPx)); r < repeatsNeeded; r++) {
					const repOffset = r * oneRepeatPx - textStart + shift;
					for (let j = 0; j < charsPerRepeat; j++) {
						const pathDist = repOffset + charCumWidths[j];
						if (pathDist < tail) continue;
						if (pathDist > head || pathDist >= pathLUTTotal) break outerLoop;
						const glyph = glyphs.get(chars[j]);
						if (!glyph) continue;
						const { x, y, cos, sin, scale } = lutPoint(pathDist);
						const size = dpr * scale;
						const spare = fontSize * (scale - 1);
						if (y < viewTopY - spare || y > viewBottomY + spare) continue;
						// Letters fade in once the line surrounds them completely
						const inside = (head - pathDist - glyph.width + 2 * glyphPad) / (fontSize * 0.6);
						if (inside <= 0) continue;
						ctx.globalAlpha = Math.min(1, inside, glass?.visible(pathDist + glyph.width / 2 - glyphPad, head, tail) ?? 1);
						ctx.setTransform(size * cos, size * sin, -size * sin, size * cos, x * dpr, (y - bandTop) * dpr);
						ctx.drawImage(
							atlas!,
							glyph.sx, 0, glyph.width * atlasScale, atlas!.height,
							-glyphPad, -glyphHeight / 2, glyph.width, atlas!.height / atlasScale
						);
					}
				}
			}

			if (glass && glassOutdated && pathLUTTotal > 0) {
				glass.draw(bandTop, [[tail, head]], dark ? LOOKS.dark : LOOKS.light);
				glassOutdated = false;
			}

			rafId = requestAnimationFrame(loop);
		}

		const onScroll = () => {
			cachedScrollY = window.scrollY;
		};
		window.addEventListener('scroll', onScroll, { passive: true });

		rafId = requestAnimationFrame(loop);
		return () => {
			running = false;
			cancelAnimationFrame(rafId);
			window.removeEventListener('scroll', onScroll);
		};
	});
</script>

<canvas
	bind:this={canvasEl}
	class="pointer-events-none absolute left-0 z-[5]"
	style="top: {yShift}px; transform-origin: top center;"
	aria-hidden="true"
></canvas>

<!-- On top of the text, which runs inside the pipe -->
<canvas
	bind:this={glassEl}
	class="pointer-events-none absolute left-0 z-[6]"
	style="top: {yShift}px; width: {pageWidth}px; height: {bandHeight * yScale}px;"
	aria-hidden="true"
></canvas>

<svg
	class="pointer-events-none absolute left-0 z-[5]"
	style="top: {yShift}px; transform: scaleY({yScale}); transform-origin: top center;"
	width={pageWidth}
	height={pageHeight}
	overflow="visible"
	aria-hidden="true"
>
	<path
		id="garland-path"
		bind:this={pathElement}
		d={pathD}
		fill="none"
		stroke={plain ? 'var(--color-line)' : 'none'}
		stroke-width={strokeWidth}
		stroke-linecap="round"
		stroke-dasharray={totalLength > 0 ? totalLength : '0 999999'}
	/>
</svg>
