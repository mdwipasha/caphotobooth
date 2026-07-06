import type { NormalizedLandmark } from "@mediapipe/tasks-vision";

export type Point = {
	x: number;
	y: number;
	z?: number;
};

export type Handedness = "Left" | "Right" | "Unknown";

export type GestureName =
	| "Open Palm"
	| "Closed Fist"
	| "Pinch"
	| "Peace"
	| "Thumbs Up"
	| "OK Sign"
	| "Rock"
	| "Index Finger"
	| "Swipe Left"
	| "Swipe Right"
	| "Circle Motion"
	| "Hold"
	| "Double Hand"
	| "Clap"
	| "None";

export type EffectId =
	| "neon"
	| "rainbow"
	| "spark"
	| "heart"
	| "fire"
	| "snow"
	| "magic"
	| "water"
	| "flower"
	| "bubble"
	| "balloon"
	| "fireworks"
	| "portal"
	| "cloud"
	| "leaf"
	| "butterfly"
	| "particle";

export type BrushStyle = "Neon" | "Rainbow" | "Marker" | "Chalk" | "Brush" | "Fire" | "Snow" | "Water";

export type CameraResolution = "640x480" | "1280x720" | "1920x1080";

export type CountdownSeconds = 3 | 5 | 10;

export type PhotoboothSettings = {
	mirror: boolean;
	targetFps: number;
	brushSize: number;
	brushColor: string;
	glow: boolean;
	rainbow: boolean;
	particleCount: number;
	resolution: CameraResolution;
	countdown: CountdownSeconds;
	sound: boolean;
};

export type HandPose = {
	id: string;
	handedness: Handedness;
	landmarks: NormalizedLandmark[];
	indexTip: Point;
	thumbTip: Point;
	middleTip: Point;
	ringTip: Point;
	pinkyTip: Point;
	palm: Point;
	velocity: Point;
	speed: number;
	gesture: GestureName;
	fingers: {
		thumb: boolean;
		index: boolean;
		middle: boolean;
		ring: boolean;
		pinky: boolean;
	};
};

export type GestureFrame = {
	hands: HandPose[];
	primaryGesture: GestureName;
	activeEffect: EffectId;
	timestamp: number;
	events: GestureName[];
};

export type GalleryItem = {
	id: string;
	url: string;
	createdAt: Date;
};
