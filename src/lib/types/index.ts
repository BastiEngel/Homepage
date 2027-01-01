// The shape of content.json, written by scripts/build-content.mjs

export interface Site {
	name: string;
	title: string;
	description: string;
	marquee: string;
	email: string;
	url: string;
	links: { name: string; url: string }[];
	colors: Record<string, string>;
	'colors-dark': Record<string, string>;
	fonts: { body: string };
}

export interface BlockText {
	heading?: string;
	text?: string;
}

export interface ProjectBlock {
	layout:
		| 'default'
		| 'image-left'
		| 'portrait-pair'
		| 'landscape-pair'
		| 'gallery'
		| 'end-gallery'
		| 'floating';
	image?: string;
	imageFallback?: string;
	alt?: string;
	images?: string[];
	before: BlockText;
	after: BlockText;
	large?: boolean;
	aspect?: string;
	focus?: string;
	contain?: boolean;
	zoom?: boolean;
	space?: 'more' | 'less';
}

export interface HeroPath {
	src: string;
	style?: 'mycelium';
	top?: number;
	scale?: number;
	scaleX?: number;
	scaleY?: number;
	speed?: number;
	follow?: boolean;
	wave?: boolean;
}

export interface Project {
	id: string;
	name: string;
	description?: string;
	shortSubtitle?: string;
	subtitle?: string;
	credits?: string;
	/** The city where it was made, marked on the globe of its label. */
	place?: string;
	/** The main discipline, printed on the label. */
	category?: string;
	link?: string;
	/** The page only shows the cover and a button to the link. */
	onlyLink?: boolean;
	cover: string;
	coverType: 'image' | 'video';
	tile: string;
	/** The same picture for the dark mode. */
	tileDark?: string;
	/** Both for phones, higher than wide. */
	tilePhone?: string;
	tilePhoneDark?: string;
	emoji?: string;
	emojiText?: string;
	heroPath?: HeroPath;
	grass?: boolean;
	/** `false`: only has a page, which is reached through the archive. */
	keytag?: boolean;
	blocks: ProjectBlock[];
}

export interface AboutList {
	title: string;
	items: { when?: string; what: string; where?: string; note?: string }[];
}

export interface About extends Project {
	headline: string;
	fields?: string;
	text: string;
	lookingFor?: string;
	lists: AboutList[];
}

/** A project without a page, it only has a box in the archive. */
export interface Box {
	id: string;
	name: string;
	description?: string;
	shortSubtitle?: string;
	subtitle?: string;
	place?: string;
	/** The main discipline, printed on the label. */
	category?: string;
	/** Everyone else who worked on it. */
	team?: string;
	/** The project has its own website. */
	website?: string;
	/** The id of the project whose page belongs to this box. */
	page?: string;
	/** A few more sentences for the sheet in the box. */
	about?: string;
	tile?: string;
	emoji?: string;
}

export interface GarlandPoint {
	x: number;
	y: number;
	angle?: number;
	fanAngle?: number;
	/** From the start of the line */
	distance: number;
}
