const KEYTAG_COLORS: Record<string, string> = {
	'kick-and-vote': '#12b76a',
	binvisible: '#ff5a1f',
	myzelfusion: '#00b3c4',
	peebee: '#ffb000',
	pivot: '#1a6bff',
	blockkumpels: '#e6399b',
	archive: '#e5293e',
	about: '#726bff'
};

/** Color of the acrylic. */
export const keytagColor = (id: string) => KEYTAG_COLORS[id] ?? '#726bff';

/** Color of the line on the project page, it is clear glass if the project has none. */
export const lineColor = (id: string): string | undefined => KEYTAG_COLORS[id];
