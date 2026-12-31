import { base } from '$app/paths';
import { boxes, largest, projects } from '$lib/content';
import type { Box, Project } from '$lib/types';
import { yearValue } from './label';
import type { ArchiveBox } from './stairs';

export interface Entry {
	project: Project | Box;
	/** A box without a project page only shows its content. */
	page?: Project;
}

/** Reversed instead of sorted downwards, so that the numbers of the boxes stay the same. */
export const newestFirst: Entry[] = [...projects, ...boxes]
	.sort((a, b) => yearValue(a) - yearValue(b))
	.reverse()
	.map((project) => ({ project, page: projects.find(({ id }) => id === project.id) }));

export function archiveBoxes(entries: Entry[]): ArchiveBox[] {
	return entries.map(({ project, page }, i) => {
		const isVideo = page?.coverType === 'video';
		const poster = isVideo ? page?.tile : (page?.cover ?? project.tile);
		return {
			project,
			number: entries.length - i,
			sources: {
				poster: poster && largest(poster),
				video: isVideo ? base + page?.cover : undefined,
				stay: !page
			}
		};
	});
}
