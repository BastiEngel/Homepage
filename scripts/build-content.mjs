// @ts-nocheck
// Reads everything in content/, creates web-sized images in static/media/ and
// writes src/lib/generated/content.json, which the pages are built from.
// Runs automatically with `npm run dev` and `npm run build`.
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { copyFile, mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import YAML from 'yaml';
import { fetchFonts } from './fetch-fonts.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CONTENT = path.join(ROOT, 'content');
const MEDIA = path.join(ROOT, 'static/media');
const OUTPUT = path.join(ROOT, 'src/lib/generated/content.json');

const WIDTHS = [480, 960, 1600, 2400];
const QUALITY = 82;
const VIDEO_TYPES = ['.mov', '.mp4', '.webm'];
const OPTIONS = {
	layout: ['image-left', 'portrait-pair', 'landscape-pair', 'gallery', 'end-gallery', 'floating'],
	size: ['large'],
	aspect: null,
	focus: null,
	fit: ['contain', 'cover'],
	zoom: ['yes', 'no'],
	space: ['more', 'less']
};

const relative = (file) => path.relative(ROOT, file);
const fail = (file, message) => {
	throw new Error(`\n\n  ${relative(file)}\n  ${message}\n`);
};

// ── Images and videos ───────────────────────────────────────────────────────

async function createMedia(file, usedFiles, cache) {
	if (cache.has(file)) return cache.get(file);
	const promise = processMedia(file, usedFiles);
	cache.set(file, promise);
	return promise;
}

async function processMedia(file, usedFiles) {
	const ext = path.extname(file).toLowerCase();
	const buffer = await readFile(file);
	const hash = createHash('sha1').update(buffer).update(`${WIDTHS}-${QUALITY}`).digest('hex').slice(0, 8);
	const stem = `${path.basename(file, path.extname(file))}-${hash}`;

	// Name the published path and create the file if it doesn't exist yet.
	const publish = async (name, create) => {
		const target = path.join(MEDIA, name);
		usedFiles.add(target);
		if (!existsSync(target)) await create(target);
		return `/media/${encodeURIComponent(name)}`;
	};

	if (VIDEO_TYPES.includes(ext)) {
		const webm = file.slice(0, -ext.length) + '.webm';
		return {
			kind: 'video',
			src: await publish(stem + ext, (t) => copyFile(file, t)),
			fallback: ext !== '.webm' && existsSync(webm) ? (await processMedia(webm, usedFiles)).src : undefined
		};
	}

	if (ext === '.svg') {
		return { kind: 'image', src: await publish(stem + ext, (t) => copyFile(file, t)) };
	}

	const animated = ext === '.gif';
	const meta = await sharp(buffer, { animated }).metadata();
	const width = (meta.orientation ?? 1) >= 5 ? meta.height : meta.width;

	const widths = [...WIDTHS.filter((w) => w < width), Math.min(width, WIDTHS.at(-1))];
	const variants = [];
	for (const w of new Set(widths)) {
		const src = await publish(`${stem}-${w}.webp`, (t) =>
			sharp(buffer, { animated }).rotate().resize({ width: w }).webp({ quality: QUALITY }).toFile(t)
		);
		variants.push({ src, width: w });
	}
	return { kind: 'image', src: (variants.find((v) => v.width >= 1600) ?? variants.at(-1)).src, variants };
}

// ── Text files ──────────────────────────────────────────────────────────────

function parseYaml(source, file) {
	try {
		return YAML.parse(source) ?? {};
	} catch (error) {
		fail(file, `Im Kopf der Datei stimmt etwas nicht. Texte mit Doppelpunkt brauchen "Anführungszeichen".\n  ${error.message}`);
	}
}

function splitFrontmatter(source, file) {
	const match = source.replace(/\r\n/g, '\n').match(/^---\n([\s\S]*?)\n---[ \t]*(?:\n([\s\S]*))?$/);
	if (!match) fail(file, 'Die Datei muss mit einem Kopf zwischen zwei Zeilen --- beginnen (siehe content/projects/_vorlage).');
	return { meta: parseYaml(match[1], file), body: match[2] ?? '' };
}

// Splits "## Heading" and the text below it.
function headingAndText(source, file) {
	const text = source.trim().replace(/\n\s*\n/g, '\n\n');
	const match = text.match(/^#{1,4}\s+(.+?)[ \t]*(?:\n([\s\S]*))?$/);
	const result = match ? { heading: match[1], text: match[2]?.trim() } : { text };
	if (/^#{1,4}\s/m.test(result.text ?? '')) {
		fail(file, 'Pro Abschnitt ist eine Überschrift vor und eine nach dem Bild möglich. Weitere bitte mit --- abtrennen.');
	}
	return { heading: result.heading || undefined, text: result.text || undefined };
}

async function parseBlock(source, file, media) {
	const lines = source.trim().split('\n');
	const options = {};
	while (lines.length) {
		const match = lines[0].match(/^([a-z]+):\s*(.+?)\s*$/);
		if (!match || !(match[1] in OPTIONS)) break;
		const [, key, value] = match;
		if (OPTIONS[key] && !OPTIONS[key].includes(value)) {
			fail(file, `"${key}: ${value}" gibt es nicht. Möglich: ${OPTIONS[key].join(', ')}`);
		}
		options[key] = value;
		lines.shift();
	}

	const text = lines.join('\n');
	const images = [...text.matchAll(/!\[([^\]]*)\]\(([^)]+)\)/g)];
	const items = await Promise.all(images.map(([, , src]) => media(src, file)));
	const layout = options.layout ?? (items.length === 1 ? 'default' : 'gallery');
	const first = images[0]?.index ?? text.length;
	const before = text.slice(0, first);
	const after = text.slice(first).replace(/!\[[^\]]*\]\([^)]+\)/g, '');

	const single = layout === 'default' || layout === 'image-left' || layout === 'floating';
	if (single && items.length !== 1) fail(file, `Zu "layout: ${layout}" gehört genau ein Bild.`);
	if (layout.endsWith('-pair') && items.length !== 2) fail(file, `Zu "layout: ${layout}" gehören genau zwei Bilder.`);
	if (!['default', 'image-left', 'gallery'].includes(layout) && (before + after).trim()) {
		fail(file, `Zu "layout: ${layout}" gehört kein Text. Bitte mit --- in einen eigenen Abschnitt setzen.`);
	}
	if (layout === 'image-left' && items[0].kind === 'video') {
		fail(file, 'Neben Text ("layout: image-left") kann nur ein Bild stehen, kein Video.');
	}

	const block = {
		layout,
		large: options.size === 'large' || undefined,
		aspect: options.aspect === 'original' ? 'auto' : options.aspect,
		focus: options.focus,
		contain: options.fit === 'contain' || undefined,
		zoom: options.zoom === 'yes' || undefined,
		space: options.space
	};
	if (single) {
		block.image = items[0].src;
		block.imageFallback = items[0].fallback;
		block.alt = images[0][1].trim() || undefined;
	} else {
		block.images = items.map((item) => item.src);
	}
	// Next to an image and above a gallery there is only one place for text.
	const together = layout === 'image-left' || layout === 'gallery';
	return {
		...block,
		before: together ? {} : headingAndText(before, file),
		after: together ? headingAndText(`${before}\n\n${after}`, file) : headingAndText(after, file)
	};
}

async function readEntry(folder, id, media) {
	const file = path.join(folder, 'text.md');
	if (!existsSync(file)) fail(folder, 'In diesem Ordner fehlt die Datei text.md.');
	const { meta, body } = splitFrontmatter(await readFile(file, 'utf8'), file);
	if (!meta.name) fail(file, 'Im Kopf der Datei fehlt "name:".');

	const blocks = await Promise.all(
		body.split(/\n\s*\n---[ \t]*\n(?=\s*\n)/)
			.filter((part) => part.trim())
			.map((part) => parseBlock(part, file, media))
	);
	if (!meta.tile) fail(file, 'Es fehlt ein Vorschaubild, z. B. "tile: images/bild.jpg".');
	const tile = await media(meta.tile, file);
	if (tile.kind !== 'image') fail(file, 'Das Vorschaubild ("tile") muss ein Bild sein, kein Video.');
	const cover = meta.cover ? await media(meta.cover, file) : tile;

	const optional = async (name) =>
		existsSync(path.join(folder, name)) ? (await media(name, file)).src : undefined;
	const heroPath = await optional('path.svg');
	return {
		id,
		name: String(meta.name),
		description: meta.description && String(meta.description),
		shortSubtitle: meta.short && String(meta.short),
		subtitle: meta.subtitle?.trim(),
		credits: meta.credits?.trim(),
		place: meta.place && String(meta.place),
		category: meta.category && String(meta.category),
		link: meta.link,
		onlyLink: meta['only-link'],
		cover: cover.src,
		coverType: cover.kind,
		tile: tile.src,
		tileDark: meta['tile-dark'] && (await media(meta['tile-dark'], file)).src,
		tilePhone: meta['tile-phone'] && (await media(meta['tile-phone'], file)).src,
		tilePhoneDark: meta['tile-phone-dark'] && (await media(meta['tile-phone-dark'], file)).src,
		emoji: await optional('emoji.svg'),
		emojiText: meta.emoji,
		heroPath: heroPath && {
			src: heroPath,
			style: meta.path?.style,
			top: meta.path?.top,
			scale: meta.path?.scale,
			scaleX: meta.path?.['scale-x'],
			scaleY: meta.path?.['scale-y'],
			speed: meta.path?.speed,
			follow: meta.path?.follow,
			wave: meta.path?.wave
		},
		grass: meta.grass,
		keytag: meta.keytag,
		blocks
	};
}

// The tile on the start page and the page behind it
async function readAbout(media) {
	const folder = path.join(CONTENT, 'about');
	const file = path.join(folder, 'text.md');
	const entry = await readEntry(folder, 'about', media);
	const { meta, body } = splitFrontmatter(await readFile(file, 'utf8'), file);
	return {
		...entry,
		blocks: [],
		headline: String(meta.headline ?? meta.name),
		fields: meta.fields && String(meta.fields),
		text: body.trim(),
		lookingFor: meta['looking-for'] && String(meta['looking-for']),
		lists: meta.lists ?? []
	};
}

async function listFolders(parent) {
	return (await readdir(parent, { withFileTypes: true }))
		.filter((entry) => entry.isDirectory() && !/^[_.]/.test(entry.name))
		.map((entry) => entry.name)
		.sort((a, b) => a.localeCompare(b, 'en', { numeric: true }));
}

const folderId = (folder) => folder.replace(/^\d+[-_ ]+/, '').toLowerCase().replace(/[^a-z0-9]+/g, '-');

async function readProjects(media) {
	const parent = path.join(CONTENT, 'projects');
	const folders = await listFolders(parent);
	const ids = new Set(['archive', 'about']);
	return Promise.all(
		folders.map((folder) => {
			const id = folderId(folder);
			if (ids.has(id)) fail(path.join(parent, folder), `Der Name "${id}" ist schon vergeben.`);
			ids.add(id);
			return readEntry(path.join(parent, folder), id, media);
		})
	);
}

// Projects without a page, they only have a box in the archive
async function readBoxes(media) {
	const parent = path.join(CONTENT, 'boxes');
	return Promise.all(
		(await listFolders(parent)).map(async (folder) => {
			const file = path.join(parent, folder, 'text.md');
			if (!existsSync(file)) fail(path.join(parent, folder), 'In diesem Ordner fehlt die Datei text.md.');
			const { meta, body } = splitFrontmatter(await readFile(file, 'utf8'), file);
			if (!meta.name) fail(file, 'Im Kopf der Datei fehlt "name:".');
			return {
				id: folderId(folder),
				name: String(meta.name),
				description: meta.description && String(meta.description),
				shortSubtitle: meta.short && String(meta.short),
				subtitle: meta.subtitle?.trim(),
				place: meta.place && String(meta.place),
				category: meta.category && String(meta.category),
				team: meta.team && String(meta.team),
				website: meta.website && String(meta.website),
				page: meta.page && String(meta.page),
				about: body.trim() || undefined,
				tile: meta.tile && (await media(meta.tile, file)).src,
				emoji: existsSync(path.join(parent, folder, 'emoji.svg')) ? (await media('emoji.svg', file)).src : undefined
			};
		})
	);
}

// ── Everything together ─────────────────────────────────────────────────────

export async function buildContent() {
	const usedFiles = new Set();
	const cache = new Map();
	const media = (src, from) => {
		const file = path.resolve(path.dirname(from), decodeURI(src.trim()));
		if (!existsSync(file)) fail(from, `Die Datei "${src}" wurde nicht gefunden.`);
		return createMedia(file, usedFiles, cache);
	};
	await mkdir(MEDIA, { recursive: true });
	await mkdir(path.dirname(OUTPUT), { recursive: true });

	const siteFile = path.join(CONTENT, 'site.yml');
	const site = parseYaml(await readFile(siteFile, 'utf8'), siteFile);

	const projects = await readProjects(media);
	const boxes = await readBoxes(media);
	const archive = await readEntry(path.join(CONTENT, 'archive'), 'archive', media);
	const about = await readAbout(media);

	// Image widths, so the browser can pick a file that fits the screen
	const srcsets = {};
	for (const item of await Promise.all(cache.values())) {
		if (item.variants) srcsets[item.src] = item.variants;
	}

	const content = { site, projects, boxes, archive, about, srcsets };

	const json = JSON.stringify(content, null, '\t');
	const previous = existsSync(OUTPUT) ? await readFile(OUTPUT, 'utf8') : '';
	if (json !== previous) await writeFile(OUTPUT, json);

	for (const name of await readdir(MEDIA)) {
		const file = path.join(MEDIA, name);
		if (!usedFiles.has(file)) await rm(file, { recursive: true });
	}
	return json !== previous;
}

// Vite plugin: builds the content once at the start and again on every change.
export function contentPlugin() {
	let building;
	const build = () => (building = (building ?? Promise.resolve()).catch(() => {}).then(buildContent));
	return {
		name: 'portfolio-content',
		async config() {
			await fetchFonts();
			await (building ?? build());
		},
		configureServer(server) {
			server.watcher.add(CONTENT);
			let timer;
			server.watcher.on('all', (_event, file) => {
				if (!file.startsWith(CONTENT + path.sep)) return;
				clearTimeout(timer);
				timer = setTimeout(async () => {
					try {
						if (await build()) server.ws.send({ type: 'full-reload' });
					} catch (error) {
						server.config.logger.error(error.message);
						server.ws.send({ type: 'error', err: { message: error.message, stack: '' } });
					}
				}, 200);
			});
		}
	};
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
	try {
		await buildContent();
	} catch (error) {
		console.error(error.message);
		process.exit(1);
	}
}
