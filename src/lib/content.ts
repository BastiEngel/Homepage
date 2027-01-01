import { base } from '$app/paths';
import type { About, Box, Project, Site } from '$lib/types';
import content from './generated/content.json';

export const site: Site = content.site;
export const projects = content.projects as Project[];
/** The ones with a keytag, they are on the start page and in the menu. */
export const featured = projects.filter(({ keytag }) => keytag !== false);
export const boxes = content.boxes as Box[];
/** The boxes of the archive. A project can have its own ones, with things that are looked at there. */
export const boxed = [...projects.filter(({ id }) => !boxes.some(({ page }) => page === id)), ...boxes];
export const archive = content.archive as Project;
export const about = content.about as About;

const srcsets: Record<string, { src: string; width: number }[]> = content.srcsets;

// Attributes for an <img>: `sizes` tells the browser how wide the image is
// displayed, so it only downloads as many pixels as it needs.
export function responsive(src: string, sizes: string) {
	return {
		src: base + src,
		srcset: srcsets[src]?.map((v) => `${base}${v.src} ${v.width}w`).join(', '),
		sizes
	};
}

export function largest(src: string) {
	return base + (srcsets[src]?.at(-1)?.src ?? src);
}
