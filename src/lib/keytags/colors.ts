const KEYTAG_COLORS: Record<string, string> = {
	'kick-and-vote': '#12b76a',
	binvisible: '#ff5a1f',
	myzelfusion: '#e6399b',
	peebee: '#ffb000',
	pivot: '#1a6bff',
	skinned: '#00b3c4',
	archive: '#e5293e',
	about: '#726bff'
};

/** Color of the acrylic, also used for the line on the project page. */
export const keytagColor = (id: string) => KEYTAG_COLORS[id] ?? '#726bff';
