import type { EffectId } from "../types/photobooth";

export const EFFECTS: Array<{
	id: EffectId;
	name: string;
	accent: string;
	description: string;
}> = [
	{ id: "neon", name: "Neon Draw", accent: "#4D96FF", description: "Glow brush for air drawing" },
	{ id: "rainbow", name: "Rainbow", accent: "#FFD93D", description: "Stacked color trail" },
	{ id: "spark", name: "Spark", accent: "#FFD93D", description: "Speed-triggered glitter" },
	{ id: "heart", name: "Heart", accent: "#FF5D5D", description: "Pinch heart trail" },
	{ id: "fire", name: "Fire", accent: "#FF5D5D", description: "Hot particle brush" },
	{ id: "snow", name: "Snow", accent: "#4D96FF", description: "Soft icy flakes" },
	{ id: "magic", name: "Magic Wand", accent: "#6BCB77", description: "Stars and dust" },
	{ id: "water", name: "Water", accent: "#4D96FF", description: "Droplet trail" },
	{ id: "flower", name: "Flower", accent: "#FF5D5D", description: "Tiny blooms" },
	{ id: "bubble", name: "Bubble", accent: "#4D96FF", description: "Floating bubbles" },
	{ id: "balloon", name: "Balloon Pop", accent: "#FFD93D", description: "Pinch to inflate" },
	{ id: "fireworks", name: "Fireworks", accent: "#FFD93D", description: "Clap burst" },
	{ id: "portal", name: "Portal", accent: "#6BCB77", description: "Circle motion vortex" },
	{ id: "cloud", name: "Cloud", accent: "#FFFFFF", description: "Puffy trail" },
	{ id: "leaf", name: "Leaf", accent: "#6BCB77", description: "Falling leaves" },
	{ id: "butterfly", name: "Butterfly", accent: "#FF5D5D", description: "Flutter particles" },
	{ id: "particle", name: "Particle Brush", accent: "#000000", description: "Dense particle paint" },
];
