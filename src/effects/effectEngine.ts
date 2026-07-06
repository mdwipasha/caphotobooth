import type { EffectId, GestureFrame, PhotoboothSettings, Point } from "../types/photobooth";

type Particle = {
	x: number;
	y: number;
	vx: number;
	vy: number;
	life: number;
	maxLife: number;
	size: number;
	color: string;
	kind: EffectId | "confetti";
};

type StrokePoint = Point & {
	color: string;
	size: number;
	life: number;
};

const particles: Particle[] = [];
const strokes: StrokePoint[] = [];
let lastExplosionAt = 0;
let hue = 0;

export function clearEffects() {
	particles.length = 0;
	strokes.length = 0;
}

export function renderEffects(
	ctx: CanvasRenderingContext2D,
	frame: GestureFrame,
	settings: PhotoboothSettings,
	width: number,
	height: number,
) {
	ctx.clearRect(0, 0, width, height);
	hue = (hue + 2.4) % 360;

	for (const hand of frame.hands) {
		const tip = toCanvas(hand.indexTip, width, height);
		drawHandSkeleton(ctx, hand.landmarks, width, height);

		if (hand.gesture === "Index Finger" || hand.gesture === "Pinch" || hand.gesture === "Peace") {
			strokes.push({
				x: tip.x,
				y: tip.y,
				color: settings.rainbow || frame.activeEffect === "rainbow" ? `hsl(${hue}, 95%, 55%)` : settings.brushColor,
				size: settings.brushSize + hand.speed * 7,
				life: 1,
			});
		}

		if (hand.speed > 0.42) spawnParticles(tip.x, tip.y, "spark", Math.round(settings.particleCount * 0.35));
		if (frame.activeEffect === "heart" || hand.gesture === "Pinch") spawnParticles(tip.x, tip.y, "heart", 3);
		if (frame.activeEffect === "fire") spawnParticles(tip.x, tip.y, "fire", 5);
		if (frame.activeEffect === "snow") spawnParticles(tip.x, tip.y, "snow", 4);
		if (frame.activeEffect === "magic") spawnParticles(tip.x, tip.y, "magic", 6);
		if (frame.activeEffect === "water") spawnParticles(tip.x, tip.y, "water", 5);
		if (frame.activeEffect === "flower") spawnParticles(tip.x, tip.y, "flower", 3);
		if (frame.activeEffect === "bubble") spawnParticles(tip.x, tip.y, "bubble", 3);
		if (frame.activeEffect === "cloud") spawnParticles(tip.x, tip.y, "cloud", 2);
		if (frame.activeEffect === "leaf") spawnParticles(tip.x, tip.y, "leaf", 3);
		if (frame.activeEffect === "butterfly") spawnParticles(tip.x, tip.y, "butterfly", 2);
		if (frame.activeEffect === "particle") spawnParticles(tip.x, tip.y, "particle", Math.round(settings.particleCount * 0.5));
		if (frame.activeEffect === "portal") drawPortal(ctx, tip.x, tip.y, width, height);
	}

	if (frame.events.includes("Open Palm")) clearEffects();
	if (frame.events.includes("Clap")) burst(width / 2, height * 0.42, "fireworks", settings.particleCount * 3);
	if (frame.events.includes("Double Hand")) burst(width / 2, height * 0.52, "confetti", settings.particleCount * 2);
	if (frame.events.includes("Pinch")) spawnBalloon(frame, width, height);
	if (frame.primaryGesture === "Open Palm" && frame.timestamp - lastExplosionAt > 900) {
		burst(width / 2, height / 2, "spark", settings.particleCount * 2);
		lastExplosionAt = frame.timestamp;
	}

	drawStrokes(ctx, settings);
	updateParticles(ctx);
}

export function composeCapture(video: HTMLVideoElement, effectCanvas: HTMLCanvasElement, mirror: boolean): string {
	const canvas = document.createElement("canvas");
	canvas.width = video.videoWidth || effectCanvas.width;
	canvas.height = video.videoHeight || effectCanvas.height;
	const ctx = canvas.getContext("2d");
	if (!ctx) return "";

	if (mirror) {
		ctx.translate(canvas.width, 0);
		ctx.scale(-1, 1);
	}
	ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
	if (mirror) {
		ctx.setTransform(1, 0, 0, 1, 0, 0);
	}
	ctx.drawImage(effectCanvas, 0, 0, canvas.width, canvas.height);
	return canvas.toDataURL("image/png");
}

function drawHandSkeleton(
	ctx: CanvasRenderingContext2D,
	landmarks: Array<{ x: number; y: number }>,
	width: number,
	height: number,
) {
	const paths = [
		[0, 1, 2, 3, 4],
		[0, 5, 6, 7, 8],
		[5, 9, 10, 11, 12],
		[9, 13, 14, 15, 16],
		[13, 17, 18, 19, 20],
		[0, 17],
	];
	ctx.save();
	ctx.lineWidth = 3;
	ctx.strokeStyle = "#000000";
	ctx.fillStyle = "#FFD93D";
	for (const path of paths) {
		ctx.beginPath();
		path.forEach((id, index) => {
			const point = toCanvas(landmarks[id], width, height);
			if (index === 0) ctx.moveTo(point.x, point.y);
			else ctx.lineTo(point.x, point.y);
		});
		ctx.stroke();
	}
	for (const landmark of landmarks) {
		const point = toCanvas(landmark, width, height);
		ctx.beginPath();
		ctx.arc(point.x, point.y, 4.5, 0, Math.PI * 2);
		ctx.fill();
		ctx.stroke();
	}
	ctx.restore();
}

function drawStrokes(ctx: CanvasRenderingContext2D, settings: PhotoboothSettings) {
	if (strokes.length < 2) return;
	ctx.save();
	ctx.lineCap = "round";
	ctx.lineJoin = "round";
	for (let index = 1; index < strokes.length; index += 1) {
		const previous = strokes[index - 1];
		const point = strokes[index];
		ctx.globalAlpha = Math.max(0, point.life);
		ctx.lineWidth = point.size;
		ctx.strokeStyle = point.color;
		if (settings.glow) {
			ctx.shadowBlur = 24;
			ctx.shadowColor = point.color;
		}
		ctx.beginPath();
		ctx.moveTo(previous.x, previous.y);
		ctx.quadraticCurveTo(previous.x, previous.y, point.x, point.y);
		ctx.stroke();
		point.life -= 0.0035;
	}
	ctx.restore();
	removeDeadStrokes();
}

function updateParticles(ctx: CanvasRenderingContext2D) {
	ctx.save();
	for (const particle of particles) {
		particle.x += particle.vx;
		particle.y += particle.vy;
		particle.vy += particle.kind === "bubble" || particle.kind === "cloud" ? -0.015 : 0.045;
		particle.life -= 1;
		const alpha = Math.max(0, particle.life / particle.maxLife);
		ctx.globalAlpha = alpha;
		ctx.fillStyle = particle.color;
		ctx.strokeStyle = "#000000";
		ctx.lineWidth = 2;
		drawParticle(ctx, particle);
	}
	ctx.restore();
	for (let index = particles.length - 1; index >= 0; index -= 1) {
		if (particles[index].life <= 0) particles.splice(index, 1);
	}
}

function drawParticle(ctx: CanvasRenderingContext2D, particle: Particle) {
	if (particle.kind === "heart") {
		ctx.font = `${particle.size * 3}px Arial`;
		ctx.fillText("♥", particle.x, particle.y);
		return;
	}
	if (particle.kind === "flower") {
		ctx.font = `${particle.size * 3}px Arial`;
		ctx.fillText("✿", particle.x, particle.y);
		return;
	}
	if (particle.kind === "butterfly") {
		ctx.font = `${particle.size * 3}px Arial`;
		ctx.fillText("✦", particle.x, particle.y);
		return;
	}
	if (particle.kind === "leaf") {
		ctx.ellipse(particle.x, particle.y, particle.size * 1.8, particle.size, Math.PI / 4, 0, Math.PI * 2);
		ctx.fill();
		ctx.stroke();
		return;
	}
	if (particle.kind === "cloud" || particle.kind === "bubble") {
		ctx.beginPath();
		ctx.arc(particle.x, particle.y, particle.size * 2.2, 0, Math.PI * 2);
		ctx.fill();
		ctx.stroke();
		return;
	}
	ctx.fillRect(particle.x - particle.size, particle.y - particle.size, particle.size * 2, particle.size * 2);
	ctx.strokeRect(particle.x - particle.size, particle.y - particle.size, particle.size * 2, particle.size * 2);
}

function drawPortal(ctx: CanvasRenderingContext2D, x: number, y: number, width: number, height: number) {
	const radius = Math.min(width, height) * 0.13;
	ctx.save();
	ctx.translate(x, y);
	ctx.rotate(hue / 18);
	for (let ring = 0; ring < 4; ring += 1) {
		ctx.beginPath();
		ctx.lineWidth = 5;
		ctx.strokeStyle = `hsl(${(hue + ring * 65) % 360}, 95%, 55%)`;
		ctx.ellipse(0, 0, radius + ring * 13, radius * 0.42 + ring * 8, ring * 0.35, 0, Math.PI * 2);
		ctx.stroke();
	}
	ctx.restore();
}

function spawnBalloon(frame: GestureFrame, width: number, height: number) {
	const point = frame.hands[0] ? toCanvas(frame.hands[0].indexTip, width, height) : { x: width / 2, y: height / 2 };
	burst(point.x, point.y, "balloon", 12);
}

function spawnParticles(x: number, y: number, kind: EffectId, count: number) {
	for (let index = 0; index < count; index += 1) {
		particles.push(makeParticle(x, y, kind));
	}
}

function burst(x: number, y: number, kind: EffectId | "confetti", count: number) {
	for (let index = 0; index < count; index += 1) {
		particles.push(makeParticle(x, y, kind));
	}
}

function makeParticle(x: number, y: number, kind: EffectId | "confetti"): Particle {
	const angle = Math.random() * Math.PI * 2;
	const speed = 1 + Math.random() * 7;
	const colors: Record<string, string> = {
		heart: "#FF5D5D",
		fire: Math.random() > 0.5 ? "#FF5D5D" : "#FFD93D",
		snow: "#EAF6FF",
		water: "#4D96FF",
		flower: "#FF5D5D",
		bubble: "rgba(77, 150, 255, 0.42)",
		cloud: "rgba(255,255,255,0.86)",
		leaf: "#6BCB77",
		butterfly: "#B967FF",
		fireworks: `hsl(${Math.random() * 360}, 95%, 58%)`,
		confetti: ["#FFD93D", "#FF5D5D", "#4D96FF", "#6BCB77"][Math.floor(Math.random() * 4)],
	};
	return {
		x,
		y,
		vx: Math.cos(angle) * speed,
		vy: Math.sin(angle) * speed,
		life: 28 + Math.random() * 45,
		maxLife: 72,
		size: 3 + Math.random() * 7,
		color: colors[kind] ?? `hsl(${hue + Math.random() * 80}, 95%, 55%)`,
		kind,
	};
}

function removeDeadStrokes() {
	for (let index = strokes.length - 1; index >= 0; index -= 1) {
		if (strokes[index].life <= 0) strokes.splice(index, 1);
	}
}

function toCanvas(point: Point | { x: number; y: number }, width: number, height: number) {
	return {
		x: point.x * width,
		y: point.y * height,
	};
}
