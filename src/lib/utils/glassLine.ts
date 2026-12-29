// Draws a line as a tube of clear glass. Where it crosses itself, the upper part
// bends the lower one and splits its light into colors.
//
// The page behind it can't be read by WebGL, it only shines through the transparent body.

export interface GlassPoint { x: number; y: number }

interface Look {
	page: string;
	/** Color of the glass where it is thick */
	body: string;
	/** Light on the edges */
	rim: string;
	/** Color of the text inside */
	text: string;
	/** Opacity in the middle and of the wall */
	density: [number, number];
	/** Strength of the split colors */
	rainbow: number;
	/** Light that a crossing collects */
	focus: number;
}

export const LOOKS: { light: Look; dark: Look } = {
	light: { page: '#ffffff', body: '#8fa3bd', rim: '#4d5f7d', text: '#2f3d5c', density: [0.16, 0.5], rainbow: 0.6, focus: -0.08 },
	dark: { page: '#14141c', body: '#5d6f8a', rim: '#f0f6ff', text: '#ffffff', density: [0.16, 0.42], rainbow: 0.75, focus: 0.14 }
};

// Points between two samples of the path
const SUBDIVISION = 4;
// Half the width of the drawn ribbon compared to the tube, leaves room for soft edges
const SPARE = 1.15;
const FLOATS = 7;

const VERTEX = `#version 300 es
layout(location = 0) in vec2 position;
layout(location = 1) in vec2 normal;
layout(location = 2) in vec3 place;
uniform vec2 size;
uniform float top, yScale, radius;
out vec2 vNormal;
out vec3 vPlace;
void main() {
	vec2 p = position + normal * place.x * radius;
	p.y = (p.y - top) * yScale;
	gl_Position = vec4(p.x / size.x * 2.0 - 1.0, 1.0 - p.y / size.y * 2.0, 0.0, 1.0);
	vNormal = normal;
	vPlace = place;
}`;

const FRAGMENT = `#version 300 es
precision highp float;
uniform vec2 size;
uniform float yScale, radius, tip, pixel, rainbow, focus;
uniform vec2 density;
uniform vec3 page, body, rim;
uniform sampler2D below;
uniform bool crossing, knockout;
in vec2 vNormal;
// Across the tube from -1 to 1, along it in px, from the crossing in tube radii
in vec3 vPlace;
out vec4 color;

float hash(vec2 p) {
	p = fract(p * vec2(0.1031, 0.1137));
	p += dot(p, p.yx + 33.33);
	return fract((p.x + p.y) * p.x * 7.13);
}

float noise(vec2 p) {
	vec2 i = floor(p), f = fract(p);
	f *= f * (3.0 - 2.0 * f);
	return mix(
		mix(hash(i), hash(i + vec2(1, 0)), f.x),
		mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x),
		f.y
	);
}

// From red at 0 to violet at 1
vec3 spectrum(float t) {
	vec3 d = (vec3(t) - vec3(0.2, 0.5, 0.8)) / 0.24;
	return exp(-d * d) + vec3(0.35, 0.0, 0.0) * exp(-pow((t - 0.98) / 0.12, 2.0));
}

float bump(float x, float width) {
	x /= width;
	return exp(-x * x);
}

void main() {
	float across = vPlace.x;
	// Round ends
	float beyond = max(max(vPlace.y - tip, -vPlace.y), 0.0) / radius;
	float r = length(vec2(beyond, across));
	float cover = 1.0 - smoothstep(1.0 - pixel, 1.0 + pixel, r);
	if (cover <= 0.0) discard;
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
			parts[i] = texture(below, gl_FragCoord.xy / vec2(textureSize(below, 0)) + shift * radius * vec2(1.0, -1.0) / size);
		}
		vec3 filled = vec3(parts[0].a, parts[1].a, parts[2].a);
		back = vec3(parts[0].r, parts[1].g, parts[2].b) + (1.0 - filled) * page;
		back += focus * smoothstep(0.0, density.x, filled);
		open = 1.0 - max(filled.r, max(filled.g, filled.b));
	}

	// The surface is rough and slightly wavy, like drawn glass
	float u = vPlace.y / radius;
	float wave = noise(vec2(u * 0.9, across * 1.2)) - 0.5;
	float grit = noise(vec2(u, across) * 13.0) - 0.5;
	float x = across + wave * 0.16 + grit * 0.045;
	float edge = max(1.0 - r + grit * 0.05, 0.0);

	// A pipe has a thick wall around a clear middle
	float wall = smoothstep(0.45, 0.85, r + wave * 0.12);
	float dense = mix(density.x, density.y, wall) + grit * 0.09;
	vec3 glass = mix(back, body, dense);
	open *= 1.0 - dense;

	// Light falls in from the top left and leaves split into colors on the other side
	float lamp = dot(vNormal, normalize(vec2(-0.5, -0.85)));
	float patches = smoothstep(0.3, 0.75, noise(vec2(u * 0.32, 3.0)));
	float leave = (x + lamp * 0.62) * (lamp < 0.0 ? -1.0 : 1.0);
	float band = leave / 0.62 + 0.5;
	vec3 colors = spectrum(band) * (0.25 + 0.75 * patches) * smoothstep(0.1, 0.5, abs(lamp));
	// A narrow second one in the wall
	float other = smoothstep(0.45, 0.8, noise(vec2(u * 0.4, 9.0 + sign(across))));
	colors += spectrum((r - 0.7) / 0.27) * other;
	colors = min(colors * rainbow * (1.0 + grit), 1.0);
	float colored = max(colors.r, max(colors.g, colors.b));
	glass = mix(glass, colors / max(colored, 0.001), colored * 0.8);
	open *= 1.0 - colored * 0.8;

	float mirror = bump(edge, max(0.06, pixel * 1.2)) * 0.9 + bump(abs(x) - 0.72, 0.04) * 0.3 * (1.0 - patches);
	mirror = min(mirror + exp(-edge / 0.14) * 0.3, 1.0);
	glass = mix(glass, rim, mirror);
	open *= 1.0 - mirror;

	// The lamp itself, a long bright streak with gaps. It stays beside the text where possible
	float beside = 0.72 * lamp / sqrt(lamp * lamp + 0.06);
	float gaps = smoothstep(0.25, 0.6, noise(vec2(u * 0.22, 21.0)));
	float streak = bump(x - beside, 0.075) * (0.3 + 0.7 * gaps) + bump(x - beside * 0.8, 0.24) * 0.2;
	streak = min(streak * (1.0 + grit * 0.8), 1.0);
	glass = mix(glass, vec3(1.0), streak);
	open *= 1.0 - streak;

	color = vec4(clamp(glass - open * page, 0.0, 1.0), 1.0 - open) * cover;
}`;

const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);

/** Distances from the start of the lower and the upper part, `reach` is how far they overlap in tube radii. */
interface Crossing { under: number; over: number; reach: number }

/** All places where the line crosses itself. */
function findCrossings(points: GlassPoint[], step: number) {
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
			found.push({ under: (i + t) * step, over: (j + u) * step, reach: (1 + cosine) / sine });
		}
	}
	return found;
}

/** Throws if WebGL 2 is not available. */
export function createGlassLine(canvas: HTMLCanvasElement, onrestore: () => void) {
	const context = canvas.getContext('webgl2', { antialias: false, depth: false, premultipliedAlpha: true });
	if (!context) throw new Error('WebGL 2 is not available');
	const gl = context;

	let uniforms: Record<string, WebGLUniformLocation | null> = {};
	let texture: WebGLTexture | null = null;
	let framebuffer: WebGLFramebuffer | null = null;
	let vertices = new Float32Array();
	let count = 0;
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
		[2, 2, 3].forEach((length, i) => {
			gl.enableVertexAttribArray(i);
			gl.vertexAttribPointer(i, length, gl.FLOAT, false, FLOATS * 4, i * 8);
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
		gl.enable(gl.BLEND);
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
		/** Points at equal distances along the line. */
		setLine(points: GlassPoint[], step: number, lineWidth: number) {
			radius = lineWidth / 2;
			crossings = findCrossings(points, step);
			const last = points.length - 1;
			const at = (i: number) => points[Math.max(0, Math.min(last, i))];
			const data: number[] = [];
			const add = (x: number, y: number, nx: number, ny: number, s: number) => {
				let near = 99;
				for (const { over } of crossings) if (Math.abs(s - over) < Math.abs(near * radius)) near = (s - over) / radius;
				for (const side of [-SPARE, SPARE]) data.push(x, y, nx, ny, side, s, near);
			};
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
					const s = (i + t) * step;
					const end = radius * SPARE;
					// Room for the round ends
					if (!i && !k) add(x - tx * end, y - ty * end, -ty, tx, -end);
					add(x, y, -ty, tx, s);
					if (i === last - 1 && k === SUBDIVISION) add(x + tx * end, y + ty * end, -ty, tx, s + end);
				}
			}
			vertices = new Float32Array(data);
			count = data.length / FLOATS / 2;

			const ranges = (key: 'under' | 'over') => {
				const merged: [number, number][] = [];
				const index = (s: number) => Math.max(0, Math.min(count - 1, Math.round((s / step) * SUBDIVISION) + 1));
				for (const crossing of [...crossings].sort((a, b) => a[key] - b[key])) {
					// The lower part is needed a bit further, its image is bent. In small loops both parts must not touch
					const wanted = (crossing.reach + (key === 'under' ? 2 : 0.5)) * radius;
					const reach = Math.min(wanted, (crossing.over - crossing.under) / 2 - radius);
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
		visible(distance: number, tip: number) {
			let part = 1;
			for (const { under, over, reach } of crossings) {
				if (tip < over) continue;
				part = Math.min(part, Math.max(0, Math.abs(distance - under) / radius - reach));
			}
			return part;
		},
		/** Draws the line up to the distance `tip`, `top` is the y of the upper canvas edge. */
		draw(top: number, tip: number, dark: boolean) {
			if (!count || gl.isContextLost()) return;
			const look = dark ? LOOKS.dark : LOOKS.light;
			gl.viewport(0, 0, canvas.width, canvas.height);
			gl.clearColor(0, 0, 0, 0);
			gl.uniform2f(uniforms.size, width, height);
			gl.uniform1f(uniforms.top, top);
			gl.uniform1f(uniforms.yScale, yScale);
			gl.uniform1f(uniforms.radius, radius);
			gl.uniform1f(uniforms.tip, tip);
			gl.uniform1f(uniforms.pixel, 0.75 / (radius * dpr));
			gl.uniform2fv(uniforms.density, look.density);
			gl.uniform1f(uniforms.rainbow, look.rainbow);
			gl.uniform1f(uniforms.focus, look.focus);
			gl.uniform3fv(uniforms.page, rgb(look.page));
			gl.uniform3fv(uniforms.body, rgb(look.body));
			gl.uniform3fv(uniforms.rim, rgb(look.rim));
			gl.uniform1i(uniforms.crossing, 0);
			gl.uniform1i(uniforms.knockout, 0);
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
			strip([start, count - 1]);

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
