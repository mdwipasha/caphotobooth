import type { EffectId, GestureFrame, GestureName, HandPose, Point } from "../types/photobooth";

const tipIds = [4, 8, 12, 16, 20] as const;
const pipIds = [3, 6, 10, 14, 18] as const;
const historyLimit = 28;

type HistoryPoint = Point & { timestamp: number };

const handHistory = new Map<string, HistoryPoint[]>();
let lastPrimary: GestureName = "None";
let currentEffect: EffectId = "neon";
let lastFistAt = 0;
let lastPinch = false;
let lastClapAt = 0;

const effectOrder: EffectId[] = [
	"neon",
	"rainbow",
	"spark",
	"heart",
	"fire",
	"snow",
	"magic",
	"water",
	"flower",
	"bubble",
	"balloon",
	"fireworks",
	"portal",
	"cloud",
	"leaf",
	"butterfly",
	"particle",
];

export function cycleEffect(direction: 1 | -1): EffectId {
	const index = effectOrder.indexOf(currentEffect);
	currentEffect = effectOrder[(index + direction + effectOrder.length) % effectOrder.length];
	return currentEffect;
}

export function setCurrentEffect(effect: EffectId): EffectId {
	currentEffect = effect;
	return currentEffect;
}

export function getCurrentEffect(): EffectId {
	return currentEffect;
}

export function buildGestureFrame(
	landmarks: Array<Array<{ x: number; y: number; z?: number }>>,
	handednesses: string[],
	timestamp: number,
): GestureFrame {
	const hands = landmarks.map((points, index) => toHandPose(points, handednesses[index] ?? "Unknown", index, timestamp));
	const events = detectEvents(hands, timestamp);
	const primaryGesture = events[0] ?? hands[0]?.gesture ?? "None";

	if (primaryGesture === "Swipe Left") cycleEffect(-1);
	if (primaryGesture === "Swipe Right") cycleEffect(1);
	if (primaryGesture === "Peace" && lastPrimary !== "Peace") cycleEffect(1);
	if (primaryGesture === "Circle Motion") currentEffect = "portal";
	if (primaryGesture === "Pinch") currentEffect = "heart";
	if (primaryGesture === "Clap") currentEffect = "fireworks";
	if (primaryGesture === "Double Hand") currentEffect = "particle";
	if (primaryGesture === "Index Finger") currentEffect = "rainbow";

	lastPrimary = primaryGesture;

	return {
		hands,
		primaryGesture,
		activeEffect: currentEffect,
		timestamp,
		events,
	};
}

function toHandPose(
	landmarks: Array<{ x: number; y: number; z?: number }>,
	handedness: string,
	index: number,
	timestamp: number,
): HandPose {
	const id = `${handedness}-${index}`;
	const indexTip = toPoint(landmarks[8]);
	const previous = handHistory.get(id)?.at(-1);
	const dt = previous ? Math.max(16, timestamp - previous.timestamp) : 16;
	const velocity = previous
		? { x: (indexTip.x - previous.x) / dt, y: (indexTip.y - previous.y) / dt }
		: { x: 0, y: 0 };
	const speed = Math.hypot(velocity.x, velocity.y) * 1000;
	const fingers = {
		thumb: isThumbOpen(landmarks),
		index: isFingerOpen(landmarks, tipIds[1], pipIds[1]),
		middle: isFingerOpen(landmarks, tipIds[2], pipIds[2]),
		ring: isFingerOpen(landmarks, tipIds[3], pipIds[3]),
		pinky: isFingerOpen(landmarks, tipIds[4], pipIds[4]),
	};

	pushHistory(id, { ...indexTip, timestamp });

	return {
		id,
		handedness: handedness === "Left" || handedness === "Right" ? handedness : "Unknown",
		landmarks: landmarks as any,
		indexTip,
		thumbTip: toPoint(landmarks[4]),
		middleTip: toPoint(landmarks[12]),
		ringTip: toPoint(landmarks[16]),
		pinkyTip: toPoint(landmarks[20]),
		palm: toPoint(landmarks[0]),
		velocity,
		speed,
		gesture: classifyGesture(landmarks, fingers, speed),
		fingers,
	};
}

function classifyGesture(
	landmarks: Array<{ x: number; y: number; z?: number }>,
	fingers: HandPose["fingers"],
	speed: number,
): GestureName {
	const openCount = Object.values(fingers).filter(Boolean).length;
	const pinchDistance = distance(landmarks[4], landmarks[8]);
	const thumbUp = fingers.thumb && !fingers.index && !fingers.middle && !fingers.ring && !fingers.pinky;

	if (speed < 0.015 && openCount > 0) return "Hold";
	if (pinchDistance < 0.055 && fingers.index) return "Pinch";
	if (openCount === 0) return "Closed Fist";
	if (openCount >= 5) return "Open Palm";
	if (thumbUp && landmarks[4].y < landmarks[3].y) return "Thumbs Up";
	if (fingers.index && fingers.middle && !fingers.ring && !fingers.pinky) return "Peace";
	if (fingers.index && fingers.pinky && !fingers.middle && !fingers.ring) return "Rock";
	if (pinchDistance < 0.075 && fingers.middle && fingers.ring && fingers.pinky) return "OK Sign";
	if (fingers.index && !fingers.middle && !fingers.ring && !fingers.pinky) return "Index Finger";
	return "None";
}

function detectEvents(hands: HandPose[], timestamp: number): GestureName[] {
	const events: GestureName[] = [];
	const primary = hands[0];

	if (hands.length >= 2) {
		events.push("Double Hand");
		const [first, second] = hands;
		if (distance(first.palm, second.palm) < 0.16 && timestamp - lastClapAt > 850) {
			events.push("Clap");
			lastClapAt = timestamp;
		}
	}

	if (!primary) return events;

	if (primary.gesture === "Closed Fist") lastFistAt = timestamp;
	if (lastPrimary === "Closed Fist" && primary.gesture === "Open Palm" && timestamp - lastFistAt < 700) {
		events.push("Open Palm");
	}

	if (primary.gesture === "Pinch" && !lastPinch) events.push("Pinch");
	lastPinch = primary.gesture === "Pinch";

	const history = handHistory.get(primary.id) ?? [];
	const oldest = history[0];
	const newest = history.at(-1);
	if (oldest && newest && timestamp - oldest.timestamp < 900) {
		const dx = newest.x - oldest.x;
		const dy = newest.y - oldest.y;
		if (Math.abs(dx) > 0.34 && Math.abs(dx) > Math.abs(dy) * 1.7) {
			events.push(dx > 0 ? "Swipe Right" : "Swipe Left");
			handHistory.set(primary.id, [newest]);
		}
		if (isCircular(history)) events.push("Circle Motion");
	}

	if (primary.speed > 0.72) events.push(primary.velocity.x > 0 ? "Swipe Right" : "Swipe Left");
	if (!events.length && primary.gesture !== "None") events.push(primary.gesture);
	return [...new Set(events)];
}

function isFingerOpen(landmarks: Array<{ x: number; y: number }>, tip: number, pip: number): boolean {
	return landmarks[tip].y < landmarks[pip].y - 0.018;
}

function isThumbOpen(landmarks: Array<{ x: number; y: number }>): boolean {
	return Math.abs(landmarks[4].x - landmarks[2].x) > 0.055;
}

function isCircular(history: HistoryPoint[]): boolean {
	if (history.length < 18) return false;
	const xs = history.map((point) => point.x);
	const ys = history.map((point) => point.y);
	const width = Math.max(...xs) - Math.min(...xs);
	const height = Math.max(...ys) - Math.min(...ys);
	const start = history[0];
	const end = history.at(-1);
	return width > 0.16 && height > 0.16 && Boolean(end && distance(start, end) < 0.1);
}

function pushHistory(id: string, point: HistoryPoint) {
	const points = handHistory.get(id) ?? [];
	points.push(point);
	handHistory.set(id, points.slice(-historyLimit));
}

function toPoint(point: { x: number; y: number; z?: number }): Point {
	return { x: point.x, y: point.y, z: point.z };
}

function distance(a: { x: number; y: number }, b: { x: number; y: number }): number {
	return Math.hypot(a.x - b.x, a.y - b.y);
}
