// Draws a line as a tube of clear glass. Where it crosses itself, the upper part
// bends the lower one and splits its light into colors.
//
// The page behind it can't be read by WebGL, it only shines through the transparent body.

/** With a `scale` it is closer than the page, so the tube is wider there. */
export interface GlassPoint { x: number; y: number; scale?: number }

/** Points at equal distances along a line, `start` is the distance of the first one. */
export interface GlassPath { points: GlassPoint[]; step: number; start?: number }

export interface Look {
	page: string;
	/** Tint of the glass */
	body: string;
	/** Color of the outline */
	edge: string;
	/** Color of the text inside */
	text: string;
	/** Opacity of the tint in the middle and at the edge */
	density: [number, number];
	/** How far red and blue are apart, in tube radii */
	spread: number;
	/** Light that the wall adds, or take away if negative. A white page can't get brighter */
	glow: number;
	/** Strength of the colors */
	vivid: number;
	/** Strength of dark reflections, only clear glass on a white page needs them */
	shade: number;
	/** Strength of the lamps that mirror in it, in solid colors they look drawn */
	lamps: number;
	/** Light that a crossing collects */
	focus: number;
}

export const LOOKS: { light: Look; dark: Look } = {
	light: { page: '#ffffff', body: '#b9bdd6', edge: '#8b90b8', text: '#2f3d5c', density: [0.24, 0.5], spread: 0.11, glow: -0.58, vivid: 0.55, shade: 0.8, lamps: 0.9, focus: -0.05 },
	dark: { page: '#14141c', body: '#8ea6d8', edge: '#dfe9ff', text: '#ffffff', density: [0.03, 0.26], spread: 0.055, glow: 1, vivid: 1, shade: 0, lamps: 0.9, focus: 0.06 }
};

const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);

/** Acrylic in the given color. */
export function tintedLooks(color: string): { light: Look; dark: Look } {
	const mixed = (other: string, amount: number) => {
		const [a, b] = [rgb(color), rgb(other)];
		return '#' + a.map((v, i) => Math.round((v + (b[i] - v) * amount) * 255).toString(16).padStart(2, '0')).join('');
	};
	// Unlike clear glass, it is dark enough for bright reflections on a white page
	const tint = { body: color, spread: 0.05, vivid: 0.25, shade: 0, lamps: 0 };
	return {
		light: { ...LOOKS.light, ...tint, edge: color, density: [0.82, 1], glow: 0.7, focus: 0 },
		dark: { ...LOOKS.dark, ...tint, edge: mixed('#ffffff', 0.35), density: [0.72, 0.95], glow: 0.7, focus: 0.03 }
	};
}

// Points between two samples of the path
const SUBDIVISION = 4;
// Half the width of the drawn ribbon compared to the tube, leaves room for soft edges
const SPARE = 1.15;
const FLOATS = 9;

const VERTEX = `#version 300 es
layout(location = 0) in vec2 position;
layout(location = 1) in vec2 normal;
layout(location = 2) in vec4 place;
layout(location = 3) in float scale;
uniform vec2 size;
uniform float top, yScale, radius;
// Height of the ripple in tube radii and its phase
uniform vec2 wave;
out vec2 vNormal;
out vec4 vPlace;
out float vScale;
void main() {
	// Any shorter and the inside of its bends would fold
	float along = place.y / radius * 1.6 - wave.y;
	vec2 across = normalize(normal + vec2(0.0, cos(along) * 1.6 * wave.x));
	vec2 p = position + vec2(sin(along) * wave.x * radius, 0.0) + across * place.x * radius * scale;
	p.y = (p.y - top) * yScale;
	gl_Position = vec4(p.x / size.x * 2.0 - 1.0, 1.0 - p.y / size.y * 2.0, 0.0, 1.0);
	vNormal = normal;
	vPlace = place;
	vScale = scale;
}`;

const FRAGMENT = `#version 300 es
precision highp float;
uniform vec2 size;
uniform float yScale, radius, start, tip, pixel, spread, glow, vivid, shade, gloss, focus;
uniform vec2 density;
uniform vec3 page, body, edge;
uniform sampler2D below;
uniform bool crossing, knockout;
in vec2 vNormal;
// Across the tube from -1 to 1, along it in px, from the crossing in tube radii, how much it bends
in vec4 vPlace;
// How much wider the tube is here
in float vScale;
out vec4 color;

float hash(float n) {
	return fract(sin(n * 91.17) * 437.58);
}

float noise(float x) {
	float i = floor(x), f = x - i;
	return mix(hash(i), hash(i + 1.0), f * f * (3.0 - 2.0 * f));
}

float bump(float x, float width) {
	x /= width;
	return exp(-x * x);
}

// Light that runs along the wall of the tube. It swells and fades, most of it gathers in bends
float glints(float x, float u, float bend) {
	float side = sign(x);
	float strong = abs(bend) * smoothstep(0.15, 0.75, noise(u * 0.31 + side * 20.0));
	float swell = smoothstep(0.35, 0.8, noise(u * 0.19 + side * 40.0));
	float drift = noise(u * 0.13 + side * 70.0);
	float line = bump(abs(x) - 0.84 + drift * 0.12, 0.05 + 0.05 * swell) * min(0.15 + 0.7 * swell + 0.5 * strong, 1.0);
	// The inside of a bend collects light
	line += bump(x - sign(bend) * (0.45 + 0.25 * drift), 0.07 + 0.08 * drift) * smoothstep(0.25, 0.7, strong) * 0.7;
	return min(line, 1.0);
}

// Reflections of long soft lamps, one per stretch of the tube
float lamps(float x, float u, float side) {
	float cell = floor(u / 11.0);
	float size = 2.0 + 2.2 * hash(cell);
	float middle = (cell + 0.5) * 11.0 + (hash(cell + 7.0) - 0.5);
	vec2 p = vec2((u - middle) / size, (x - side * 0.62) / 0.17);
	return smoothstep(1.12, 0.88, length(p)) * (0.75 - 0.25 * p.x);
}

void main() {
	float across = vPlace.x;
	// Round ends
	float beyond = max(max(vPlace.y - tip, start - vPlace.y), 0.0) / radius;
	float r = length(vec2(beyond, across));
	float cover = 1.0 - smoothstep(1.0 - pixel / vScale, 1.0 + pixel / vScale, r);
	if (cover <= 0.0) discard;
	// Merged lines show whatever is closest to its middle, so their outlines end where they meet
	gl_FragDepth = r * 0.5;
	if (knockout) {
		color = vec4(cover);
		return;
	}

	vec3 back = page;
	float open = 1.0;
	if (crossing) {
		// Every color is bent a bit more than the one before
		vec2 along = vec2(vNormal.y, -vNormal.x);
		vec3 amount = 0.1 + 0.3 * across * across + vec3(-0.075, 0.0, 0.075);
		vec4 parts[3];
		for (int i = 0; i < 3; i++) {
			vec2 shift = along * vPlace.z * amount[i] - vNormal * across * 0.3;
			shift.y *= yScale;
			parts[i] = texture(below, gl_FragCoord.xy / vec2(textureSize(below, 0)) + shift * radius * vScale * vec2(1.0, -1.0) / size);
		}
		vec3 filled = vec3(parts[0].a, parts[1].a, parts[2].a);
		back = vec3(parts[0].r, parts[1].g, parts[2].b) + (1.0 - filled) * page;
		back += focus * filled;
		open = 1.0 - max(filled.r, max(filled.g, filled.b));
	}

	float u = vPlace.y / radius;
	float bend = clamp(vPlace.w * 1.6, -1.0, 1.0);
	// The lamps are at the top left, reflections change the side where the tube turns away
	float lamp = dot(vNormal, normalize(vec2(-0.5, -0.85)));
	float side = lamp / sqrt(lamp * lamp + 0.03);

	// Red, green and blue leave the glass at slightly different places.
	// Colors only show where light and shadow meet, everything else stays clear
	float bent = spread * (1.0 + 0.5 * abs(bend));
	float x = across < 0.0 ? -r : r;
	vec3 line, shine, dim;
	for (int i = 0; i < 3; i++) {
		float shift = float(i - 1) * bent;
		line[i] = glints(x + shift * sign(x), u, bend);
		shine[i] = lamps(x + shift * 0.6, u + shift * 2.0, side);
		// Dark surroundings on the other side, between the lamps
		dim[i] = lamps(x + shift * 0.6 + side * 0.1, u + shift * 2.0 + 505.5, -side);
	}

	line = mix(vec3(dot(line, vec3(1.0 / 3.0))), line, vivid);
	dim = mix(vec3(dim.g), dim, vivid);

	// Both sides meet in the round ends, only the outline goes around
	float straight = 1.0 - smoothstep(0.0, 0.7, beyond);
	line *= straight;
	shine *= straight;
	dim *= straight;

	vec3 glass = mix(back, body, mix(density.x, density.y, r * r * r));
	float rim = bump(1.0 - r, max(0.07, pixel / vScale * 1.3));
	glass = mix(glass, edge, rim * (0.55 + 0.45 * noise(u * 0.23 + x)));
	glass = glow < 0.0 ? glass * (1.0 + glow * line) : mix(glass, vec3(1.0), line * glow);
	glass = mix(glass, vec3(0.2, 0.22, 0.34), dim * shade);
	glass = mix(glass, vec3(1.0), shine * gloss);

	// As transparent as this color allows, so the text and the page stay visible
	vec3 needed = max((glass - page) / max(1.0 - page, 0.001), (page - glass) / page);
	float alpha = clamp(max(max(needed.r, needed.g), max(needed.b, 1.0 - open)), 0.0, 1.0);
	color = vec4(clamp(glass - (1.0 - alpha) * page, 0.0, 1.0), alpha) * cover;
}`;

/** Distances from the start of the lower and the upper part, `reach` and `overReach` are how far they overlap in tube radii. */
interface Crossing { under: number; over: number; reach: number; overReach: number }

/** All places where the line crosses itself. */
function findCrossings({ points, step, start = 0 }: GlassPath) {
	const found: Crossing[] = [];
	for (let i = 0; i < points.length - 1; i++) {
		const a = points[i], b = points[i + 1];
		const ux = b.x - a.x, uy = b.y - a.y;
		for (let j = i + 2; j < points.length - 1; j++) {
			const c = points[j], d = points[j + 1];
			const vx = d.x - c.x, vy = d.y - c.y;
			const cross = ux * vy - uy * vx;
			if (!cross) continue;
			const t = ((c.x - a.x) * vy - (c.y - a.y) * vx) / cross;
			const u = ((c.x - a.x) * uy - (c.y - a.y) * ux) / cross;
			if (t < 0 || t >= 1 || u < 0 || u >= 1) continue;
			// Flat crossings overlap on a longer stretch
			const lengths = Math.hypot(ux, uy) * Math.hypot(vx, vy);
			const sine = Math.max(Math.abs(cross) / lengths, 0.25);
			const cosine = Math.abs(ux * vx + uy * vy) / lengths;
			const first = { at: start + (i + t) * step, scale: a.scale ?? 1 };
			const second = { at: start + (j + u) * step, scale: c.scale ?? 1 };
			// The closer part is on top, in the plane of the page it's the later one
			const [low, high] = first.scale > second.scale ? [second, first] : [first, second];
			found.push({
				under: low.at,
				over: high.at,
				reach: (high.scale / low.scale + cosine) / sine,
				overReach: (low.scale / high.scale + cosine) / sine
			});
		}
	}
	return found;
}

/** Several lines are only possible with `merge`, they melt into one body. Throws if WebGL 2 is not available. */
export function createGlassLine(canvas: HTMLCanvasElement, onrestore: () => void, merge = false) {
	const context = canvas.getContext('webgl2', { antialias: false, depth: merge, premultipliedAlpha: true });
	if (!context) throw new Error('WebGL 2 is not available');
	const gl = context;

	let uniforms: Record<string, WebGLUniformLocation | null> = {};
	let texture: WebGLTexture | null = null;
	let framebuffer: WebGLFramebuffer | null = null;
	let vertices = new Float32Array();
	// First and last cross-section of every line and its vertical extent
	let ribbons: { first: number; last: number; top: number; bottom: number }[] = [];
	let crossings: Crossing[] = [];
	// First and last cross-section of the parts around the crossings
	let under: [number, number][] = [];
	let over: [number, number][] = [];
	let radius = 1;
	let yScale = 1;
	let width = 1;
	let height = 1;
	let dpr = 1;

	function setup() {
		const program = gl.createProgram()!;
		for (const [type, source] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, FRAGMENT]] as const) {
			const shader = gl.createShader(type)!;
			gl.shaderSource(shader, source);
			gl.compileShader(shader);
			gl.attachShader(program, shader);
		}
		gl.linkProgram(program);
		if (!gl.getProgramParameter(program, gl.LINK_STATUS) && !gl.isContextLost()) {
			throw new Error('The glass shader does not work here');
		}
		gl.useProgram(program);
		uniforms = {};
		const total = gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS) ?? 0;
		for (let i = 0; i < total; i++) {
			const { name } = gl.getActiveUniform(program, i)!;
			uniforms[name] = gl.getUniformLocation(program, name);
		}

		gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
		[[2, 0], [2, 2], [4, 4], [1, 8]].forEach(([length, offset], i) => {
			gl.enableVertexAttribArray(i);
			gl.vertexAttribPointer(i, length, gl.FLOAT, false, FLOATS * 4, offset * 4);
		});

		texture = gl.createTexture();
		gl.bindTexture(gl.TEXTURE_2D, texture);
		for (const [name, value] of [
			[gl.TEXTURE_MIN_FILTER, gl.LINEAR],
			[gl.TEXTURE_MAG_FILTER, gl.LINEAR],
			[gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE],
			[gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]
		]) gl.texParameteri(gl.TEXTURE_2D, name, value);
		framebuffer = gl.createFramebuffer();
		gl.enable(merge ? gl.DEPTH_TEST : gl.BLEND);
	}

	function upload() {
		gl.bufferData(gl.ARRAY_BUFFER, vertices, gl.STATIC_DRAW);
		if (!under.length) return;
		gl.bindTexture(gl.TEXTURE_2D, texture);
		gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, canvas.width, canvas.height, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
		gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer);
		gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0);
		gl.bindFramebuffer(gl.FRAMEBUFFER, null);
	}

	const onLost = (e: Event) => e.preventDefault();
	const onRestored = () => {
		setup();
		upload();
		onrestore();
	};
	canvas.addEventListener('webglcontextlost', onLost);
	canvas.addEventListener('webglcontextrestored', onRestored);
	setup();

	function addRibbon(data: number[], { points, step, start = 0 }: GlassPath) {
		const last = points.length - 1;
		const at = (i: number) => points[Math.max(0, Math.min(last, i))];
		const add = (x: number, y: number, nx: number, ny: number, s: number, bend: number, scale: number) => {
			let near = 99;
			for (const { over } of crossings) if (Math.abs(s - over) < Math.abs(near * radius)) near = (s - over) / radius;
			for (const side of [-SPARE, SPARE]) data.push(x, y, nx, ny, side, s, near, bend, scale);
		};
		// Tube radius compared to the one of the bend, positive if it turns towards the normal
		const turn = (i: number) => {
			const reach = Math.max(2, Math.round(radius / step));
			const [a, b, c] = [at(i - reach), at(i), at(i + reach)];
			const [ux, uy, vx, vy] = [b.x - a.x, b.y - a.y, c.x - b.x, c.y - b.y];
			return (Math.atan2(ux * vy - uy * vx, ux * vx + uy * vy) * radius) / (reach * step);
		};
		// The ends have only one neighbour, they bend like the point next to them
		const bends = points.map((_, i) => turn(Math.max(1, Math.min(last - 1, i))));
		for (let i = 0; i < last; i++) {
			const [a, b, c, d] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
			for (let k = 0; k < SUBDIVISION + Number(i === last - 1); k++) {
				const t = k / SUBDIVISION;
				const curve = (p: number, q: number, r: number, s: number) =>
					q + 0.5 * t * (r - p + t * (2 * p - 5 * q + 4 * r - s + t * (3 * (q - r) + s - p)));
				const slope = (p: number, q: number, r: number, s: number) =>
					0.5 * (r - p + t * (2 * (2 * p - 5 * q + 4 * r - s) + 3 * t * (3 * (q - r) + s - p)));
				const x = curve(a.x, b.x, c.x, d.x);
				const y = curve(a.y, b.y, c.y, d.y);
				const dx = slope(a.x, b.x, c.x, d.x);
				const dy = slope(a.y, b.y, c.y, d.y);
				const length = Math.hypot(dx, dy) || 1;
				const [tx, ty] = [dx / length, dy / length];
				const s = start + (i + t) * step;
				const scale = (b.scale ?? 1) + ((c.scale ?? 1) - (b.scale ?? 1)) * t;
				const bend = bends[i] + (bends[i + 1] - bends[i]) * t;
				const end = radius * SPARE;
				// Room for the round ends
				if (!i && !k) add(x - tx * end * scale, y - ty * end * scale, -ty, tx, start - end, bend, scale);
				add(x, y, -ty, tx, s, bend, scale);
				if (i === last - 1 && k === SUBDIVISION) add(x + tx * end * scale, y + ty * end * scale, -ty, tx, s + end, bend, scale);
			}
		}
	}

	const strip = ([first, last]: [number, number]) => gl.drawArrays(gl.TRIANGLE_STRIP, first * 2, (last - first + 1) * 2);

	return {
		/** `height` is the one on screen, `scale` squeezes the line vertically. */
		resize(w: number, h: number, scale: number) {
			width = w;
			height = h;
			yScale = scale;
			dpr = Math.min(window.devicePixelRatio || 1, 2);
			canvas.width = Math.round(w * dpr);
			canvas.height = Math.round(h * dpr);
			upload();
		},
		setLines(lines: GlassPath[], lineWidth: number) {
			radius = lineWidth / 2;
			crossings = merge ? [] : findCrossings(lines[0]);
			const data: number[] = [];
			ribbons = lines.map((line) => {
				const first = data.length / FLOATS / 2;
				addRibbon(data, line);
				const ys = line.points.map(({ y }) => y);
				return { first, last: data.length / FLOATS / 2 - 1, top: Math.min(...ys), bottom: Math.max(...ys) };
			});
			vertices = new Float32Array(data);

			const { step, start = 0 } = lines[0];
			const { last } = ribbons[0];
			const ranges = (key: 'under' | 'over') => {
				const merged: [number, number][] = [];
				const index = (s: number) => Math.max(0, Math.min(last, Math.round(((s - start) / step) * SUBDIVISION) + 1));
				for (const crossing of [...crossings].sort((a, b) => a[key] - b[key])) {
					// The lower part is needed a bit further, its image is bent. In small loops both parts must not touch
					const wanted = (key === 'under' ? crossing.reach + 2 : crossing.overReach + 0.5) * radius;
					const reach = Math.min(wanted, Math.abs(crossing.over - crossing.under) / 2 - radius);
					const [from, to] = [index(crossing[key] - reach), index(crossing[key] + reach)];
					const previous = merged[merged.length - 1];
					if (previous && from <= previous[1]) previous[1] = Math.max(previous[1], to);
					else merged.push([from, to]);
				}
				return merged;
			};
			under = ranges('under');
			over = ranges('over');
			upload();
		},
		/** How much of a letter at a distance from the start is seen, it vanishes below a crossing. */
		visible(distance: number, tip: number, tail = 0) {
			let part = 1;
			for (const { under, over, reach } of crossings) {
				if (tip < over || tail > over) continue;
				part = Math.min(part, Math.max(0, Math.abs(distance - under) / radius - reach));
			}
			return part;
		},
		/** Draws the lines between two distances from their start each, `top` is the y of the upper canvas edge. */
		draw(top: number, parts: [number, number][], look: Look, wave = 0, phase = 0) {
			if (!ribbons.length || gl.isContextLost()) return;
			gl.viewport(0, 0, canvas.width, canvas.height);
			gl.clearColor(0, 0, 0, 0);
			gl.uniform2f(uniforms.size, width, height);
			gl.uniform1f(uniforms.top, top);
			gl.uniform1f(uniforms.yScale, yScale);
			gl.uniform1f(uniforms.radius, radius);
			gl.uniform2f(uniforms.wave, wave, phase);
			gl.uniform1f(uniforms.pixel, 0.75 / (radius * dpr));
			gl.uniform2fv(uniforms.density, look.density);
			gl.uniform1f(uniforms.spread, look.spread);
			gl.uniform1f(uniforms.glow, look.glow);
			gl.uniform1f(uniforms.vivid, look.vivid);
			gl.uniform1f(uniforms.shade, look.shade);
			gl.uniform1f(uniforms.gloss, look.lamps);
			gl.uniform1f(uniforms.focus, look.focus);
			gl.uniform3fv(uniforms.page, rgb(look.page));
			gl.uniform3fv(uniforms.body, rgb(look.body));
			gl.uniform3fv(uniforms.edge, rgb(look.edge));
			gl.uniform1i(uniforms.crossing, 0);
			gl.uniform1i(uniforms.knockout, 0);
			const setPart = ([from, to]: [number, number]) => {
				gl.uniform1f(uniforms.start, from);
				gl.uniform1f(uniforms.tip, to);
			};
			if (merge) {
				gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
				ribbons.forEach(({ first, last, top: upper, bottom }, i) => {
					const part = parts[i];
					if (!part || part[1] - part[0] < 1 || bottom + radius < top || upper - radius > top + height / yScale) return;
					setPart(part);
					strip([first, last]);
				});
				return;
			}
			setPart(parts[0]);

			// In tight bends the ribbon folds over itself, those pixels must not add up
			gl.blendEquation(gl.MAX);

			// A texture can't be read while it is drawn to, not even in a branch that never runs
			gl.bindTexture(gl.TEXTURE_2D, null);
			if (under.length) {
				gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer);
				gl.clear(gl.COLOR_BUFFER_BIT);
				under.forEach(strip);
				gl.bindFramebuffer(gl.FRAMEBUFFER, null);
			}

			gl.clear(gl.COLOR_BUFFER_BIT);
			let start = 0;
			for (const [from, to] of over) {
				strip([start, from]);
				start = to;
			}
			strip([start, ribbons[0].last]);

			// The upper parts replace what is below them with its bent image
			gl.bindTexture(gl.TEXTURE_2D, texture);
			gl.blendEquation(gl.FUNC_ADD);
			for (const range of over) {
				gl.uniform1i(uniforms.knockout, 1);
				gl.blendFunc(gl.ZERO, gl.ONE_MINUS_SRC_ALPHA);
				strip(range);
				gl.uniform1i(uniforms.knockout, 0);
				gl.uniform1i(uniforms.crossing, 1);
				gl.blendFunc(gl.ONE, gl.ONE);
				strip(range);
			}
		},
		dispose() {
			canvas.removeEventListener('webglcontextlost', onLost);
			canvas.removeEventListener('webglcontextrestored', onRestored);
			gl.getExtension('WEBGL_lose_context')?.loseContext();
		}
	};
}
