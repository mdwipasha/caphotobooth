export type FrameLayout =
	| "strip-2"
	| "strip-3"
	| "grid-4"
	| "grid-6"
	| "magazine-3"
	| "polaroid-2"
	| "single";

export type CustomFrame = {
	id: string;
	name: string;
	slots: number;
	layout: FrameLayout;
	accent: string;
	bgColor: string;
	description: string;
};

export const CUSTOM_FRAMES: CustomFrame[] = [
	{
		id: "polaroid-duo",
		name: "Polaroid Duo",
		slots: 2,
		layout: "polaroid-2",
		accent: "#FFD93D",
		bgColor: "#FFFDF0",
		description: "2 foto gaya polaroid klasik",
	},
	{
		id: "film-strip",
		name: "Film Strip",
		slots: 3,
		layout: "strip-3",
		accent: "#1a1a1a",
		bgColor: "#222222",
		description: "3 foto strip film klasik",
	},
	{
		id: "magazine-split",
		name: "Magazine",
		slots: 3,
		layout: "magazine-3",
		accent: "#FF5D5D",
		bgColor: "#FFF8E8",
		description: "1 foto besar + 2 foto kecil",
	},
	{
		id: "classic-grid",
		name: "Classic Grid",
		slots: 4,
		layout: "grid-4",
		accent: "#4D96FF",
		bgColor: "#F0F6FF",
		description: "4 foto grid 2×2",
	},
	{
		id: "collage-6",
		name: "Collage",
		slots: 6,
		layout: "grid-6",
		accent: "#6BCB77",
		bgColor: "#F0FFF4",
		description: "6 foto grid 2×3",
	},
];

export const DEFAULT_FRAME_OPTIONS: Array<{ shots: 4 | 6; label: string; description: string }> = [
	{ shots: 4, label: "4 Foto", description: "Grid 2×2 standar" },
	{ shots: 6, label: "6 Foto", description: "Grid 2×3 extended" },
];
