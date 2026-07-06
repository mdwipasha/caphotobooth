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
		const activeEffectEnabled = settings.enabledEffects[frame.activeEffect];
		const canDrawStroke =
			activeEffectEnabled &&
			((frame.activeEffect === "neon" && settings.enabledEffects.neon) ||
				(frame.activeEffect === "rainbow" && settings.enabledEffects.rainbow) ||
				frame.activeEffect === "fire" ||
				frame.activeEffect === "snow" ||
				frame.activeEffect === "water" ||
				frame.activeEffect === "particle");

		if (canDrawStroke && (hand.gesture === "Index Finger" || hand.gesture === "Pinch" || hand.gesture === "Peace")) {
			strokes.push({
				x: tip.x,
				y: tip.y,
				color: settings.rainbow || frame.activeEffect === "rainbow" ? `hsl(${hue}, 95%, 55%)` : settings.brushColor,
				size: settings.brushSize + hand.speed * 7,
				life: 1,
			});
		}

		if (settings.enabledEffects.spark && hand.speed > 0.42) {
			spawnParticles(tip.x, tip.y, "spark", Math.round(settings.particleCount * 0.35));
		}
		if (settings.enabledEffects.heart && ((activeEffectEnabled && frame.activeEffect === "heart") || hand.gesture === "Pinch")) {
			spawnParticles(tip.x, tip.y, "heart", 3);
		}
		if (activeEffectEnabled && frame.activeEffect === "fire") spawnParticles(tip.x, tip.y, "fire", 5);
		if (activeEffectEnabled && frame.activeEffect === "snow") spawnParticles(tip.x, tip.y, "snow", 4);
		if (activeEffectEnabled && frame.activeEffect === "magic") spawnParticles(tip.x, tip.y, "magic", 6);
		if (activeEffectEnabled && frame.activeEffect === "water") spawnParticles(tip.x, tip.y, "water", 5);
		if (activeEffectEnabled && frame.activeEffect === "flower") spawnParticles(tip.x, tip.y, "flower", 3);
		if (activeEffectEnabled && frame.activeEffect === "bubble") spawnParticles(tip.x, tip.y, "bubble", 3);
		if (activeEffectEnabled && frame.activeEffect === "cloud") spawnParticles(tip.x, tip.y, "cloud", 2);
		if (activeEffectEnabled && frame.activeEffect === "leaf") spawnParticles(tip.x, tip.y, "leaf", 3);
		if (activeEffectEnabled && frame.activeEffect === "butterfly") spawnParticles(tip.x, tip.y, "butterfly", 2);
		if (activeEffectEnabled && frame.activeEffect === "particle") {
			spawnParticles(tip.x, tip.y, "particle", Math.round(settings.particleCount * 0.5));
		}
		if (activeEffectEnabled && frame.activeEffect === "portal") drawPortal(ctx, tip.x, tip.y, width, height);
	}

	if (frame.events.includes("Open Palm")) clearEffects();
	if (settings.enabledEffects.fireworks && frame.events.includes("Clap")) {
		burst(width / 2, height * 0.42, "fireworks", settings.particleCount * 3);
	}
	if (settings.enabledEffects.particle && frame.events.includes("Double Hand")) {
		burst(width / 2, height * 0.52, "confetti", settings.particleCount * 2);
	}
	if (settings.enabledEffects.balloon && frame.events.includes("Pinch")) spawnBalloon(frame, width, height);
	if (settings.enabledEffects.spark && frame.primaryGesture === "Open Palm" && frame.timestamp - lastExplosionAt > 900) {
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
		drawMirrored(ctx, video, canvas.width, canvas.height);
		drawMirrored(ctx, effectCanvas, canvas.width, canvas.height);
	} else {
		ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
		ctx.drawImage(effectCanvas, 0, 0, canvas.width, canvas.height);
	}
	return canvas.toDataURL("image/png");
}

export async function composeCloneCapture(
	frameUrls: string[],
	frameType: "default" | "custom" = "default",
	customFrameId?: string | null,
): Promise<string> {
	if (frameUrls.length === 0) return "";
	const images = await Promise.all(frameUrls.map(loadImage));
	const canvas = document.createElement("canvas");
	const ctx = canvas.getContext("2d");
	if (!ctx) return "";

	if (frameType === "custom" && customFrameId) {
		return composeCustomFrame(ctx, canvas, images, customFrameId);
	}

	// Default frame: 4 or 6 photos in grid
	if (images.length <= 4) {
		canvas.width = 1600;
		canvas.height = 1150;
		ctx.fillStyle = "#FFF8E8";
		ctx.fillRect(0, 0, canvas.width, canvas.height);
		drawPhotoboothGrid(ctx, images.slice(0, 4), canvas.width, canvas.height);
		drawCloneFrame(ctx, canvas.width, canvas.height, images.length);
	} else {
		canvas.width = 1600;
		canvas.height = 1600;
		ctx.fillStyle = "#FFF8E8";
		ctx.fillRect(0, 0, canvas.width, canvas.height);
		drawGrid6(ctx, images.slice(0, 6), canvas.width, canvas.height);
		drawDefaultFrame6(ctx, canvas.width, canvas.height, images.length);
	}
	return canvas.toDataURL("image/png");
}

function composeCustomFrame(
	ctx: CanvasRenderingContext2D,
	canvas: HTMLCanvasElement,
	images: HTMLImageElement[],
	frameId: string,
): string {
	switch (frameId) {
		case "polaroid-duo":
			canvas.width = 900;
			canvas.height = 1300;
			drawPolaroidDuo(ctx, images.slice(0, 2), canvas.width, canvas.height);
			break;
		case "film-strip":
			canvas.width = 560;
			canvas.height = 1600;
			drawFilmStrip(ctx, images.slice(0, 3), canvas.width, canvas.height);
			break;
		case "magazine-split":
			canvas.width = 1200;
			canvas.height = 1400;
			drawMagazineSplit(ctx, images.slice(0, 3), canvas.width, canvas.height);
			break;
		case "classic-grid":
			canvas.width = 1600;
			canvas.height = 1150;
			ctx.fillStyle = "#F0F6FF";
			ctx.fillRect(0, 0, canvas.width, canvas.height);
			drawPhotoboothGrid(ctx, images.slice(0, 4), canvas.width, canvas.height);
			drawCloneFrame(ctx, canvas.width, canvas.height, images.length);
			break;
		case "collage-6":
			canvas.width = 1600;
			canvas.height = 1600;
			ctx.fillStyle = "#F0FFF4";
			ctx.fillRect(0, 0, canvas.width, canvas.height);
			drawGrid6(ctx, images.slice(0, 6), canvas.width, canvas.height);
			drawDefaultFrame6(ctx, canvas.width, canvas.height, images.length);
			break;
		default:
			canvas.width = 1600;
			canvas.height = 1150;
			ctx.fillStyle = "#FFF8E8";
			ctx.fillRect(0, 0, canvas.width, canvas.height);
			drawPhotoboothGrid(ctx, images.slice(0, 4), canvas.width, canvas.height);
			drawCloneFrame(ctx, canvas.width, canvas.height, images.length);
	}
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
		drawHeart(ctx, particle.x, particle.y, particle.size);
		return;
	}
	if (particle.kind === "flower") {
		drawFlower(ctx, particle.x, particle.y, particle.size);
		return;
	}
	if (particle.kind === "butterfly") {
		drawButterfly(ctx, particle.x, particle.y, particle.size);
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

function loadImage(url: string): Promise<HTMLImageElement> {
	return new Promise((resolve, reject) => {
		const image = new Image();
		image.onload = () => resolve(image);
		image.onerror = () => reject(new Error("Clone frame failed to load."));
		image.src = url;
	});
}

function drawMirrored(
	ctx: CanvasRenderingContext2D,
	source: CanvasImageSource,
	width: number,
	height: number,
) {
	ctx.save();
	ctx.translate(width, 0);
	ctx.scale(-1, 1);
	ctx.drawImage(source, 0, 0, width, height);
	ctx.restore();
}

function drawPhotoboothGrid(ctx: CanvasRenderingContext2D, images: HTMLImageElement[], width: number, _height: number) {
	const margin = 100;
	const gap = 50;
	const cellWidth = (width - margin * 2 - gap) / 2;
	const cellHeight = Math.round(cellWidth * 9 / 16);

	images.forEach((image, index) => {
		const column = index % 2;
		const row = Math.floor(index / 2);
		const x = margin + column * (cellWidth + gap);
		const y = margin + row * (cellHeight + gap);
		drawCoverImage(ctx, image, x, y, cellWidth, cellHeight);
		ctx.save();
		ctx.lineWidth = 10;
		ctx.strokeStyle = "#000000";
		ctx.strokeRect(x, y, cellWidth, cellHeight);
		ctx.fillStyle = ["#FFD93D", "#FF5D5D", "#4D96FF", "#6BCB77"][index] ?? "#FFD93D";
		ctx.fillRect(x + 18, y + 18, 96, 64);
		ctx.strokeRect(x + 18, y + 18, 96, 64);
		ctx.fillStyle = "#000000";
		ctx.font = "900 34px Arial";
		ctx.fillText(String(index + 1).padStart(2, "0"), x + 40, y + 62);
		ctx.restore();
	});
}

function drawCloneFrame(ctx: CanvasRenderingContext2D, width: number, height: number, count: number) {
	const inset = 52;
	const labelWidth = 520;
	ctx.save();
	ctx.lineWidth = 16;
	ctx.strokeStyle = "#000000";
	ctx.strokeRect(inset, inset, width - inset * 2, height - inset * 2);
	ctx.fillStyle = "#FFD93D";
	ctx.fillRect(inset, height - inset - 108, labelWidth, 108);
	ctx.strokeRect(inset, height - inset - 108, labelWidth, 108);
	ctx.fillStyle = "#000000";
	ctx.font = "900 52px Arial";
	ctx.fillText(`FREEZE x${count}`, inset + 34, height - inset - 38);
	ctx.fillStyle = "#FF5D5D";
	ctx.fillRect(width - inset - 410, height - inset - 108, 410, 108);
	ctx.strokeRect(width - inset - 410, height - inset - 108, 410, 108);
	ctx.fillStyle = "#000000";
	ctx.font = "900 42px Arial";
	ctx.fillText("PHOTOBOOTH", width - inset - 374, height - inset - 40);
	ctx.restore();
}

/** 2×3 default grid for 6 photos */
function drawGrid6(ctx: CanvasRenderingContext2D, images: HTMLImageElement[], width: number, _height: number) {
	const margin = 80;
	const gap = 40;
	const cellWidth = (width - margin * 2 - gap) / 2;
	const cellHeight = Math.round(cellWidth * 9 / 16);

	images.forEach((image, index) => {
		const column = index % 2;
		const row = Math.floor(index / 2);
		const x = margin + column * (cellWidth + gap);
		const y = margin + row * (cellHeight + gap);
		drawCoverImage(ctx, image, x, y, cellWidth, cellHeight);
		ctx.save();
		ctx.lineWidth = 8;
		ctx.strokeStyle = "#000000";
		ctx.strokeRect(x, y, cellWidth, cellHeight);
		const colors = ["#FFD93D", "#FF5D5D", "#4D96FF", "#6BCB77", "#FF5D5D", "#FFD93D"];
		ctx.fillStyle = colors[index] ?? "#FFD93D";
		ctx.fillRect(x + 14, y + 14, 76, 50);
		ctx.strokeRect(x + 14, y + 14, 76, 50);
		ctx.fillStyle = "#000000";
		ctx.font = "900 28px Arial";
		ctx.fillText(String(index + 1).padStart(2, "0"), x + 28, y + 48);
		ctx.restore();
	});
}

function drawDefaultFrame6(ctx: CanvasRenderingContext2D, width: number, height: number, count: number) {
	const inset = 42;
	ctx.save();
	ctx.lineWidth = 14;
	ctx.strokeStyle = "#000000";
	ctx.strokeRect(inset, inset, width - inset * 2, height - inset * 2);
	ctx.fillStyle = "#FFD93D";
	ctx.fillRect(inset, height - inset - 90, 460, 90);
	ctx.strokeRect(inset, height - inset - 90, 460, 90);
	ctx.fillStyle = "#000000";
	ctx.font = "900 44px Arial";
	ctx.fillText(`FREEZE x${count}`, inset + 28, height - inset - 28);
	ctx.fillStyle = "#6BCB77";
	ctx.fillRect(width - inset - 380, height - inset - 90, 380, 90);
	ctx.strokeRect(width - inset - 380, height - inset - 90, 380, 90);
	ctx.fillStyle = "#000000";
	ctx.font = "900 38px Arial";
	ctx.fillText("PHOTOBOOTH", width - inset - 348, height - inset - 30);
	ctx.restore();
}

/** Polaroid Duo: 2 photos stacked vertically with polaroid white border */
function drawPolaroidDuo(ctx: CanvasRenderingContext2D, images: HTMLImageElement[], width: number, height: number) {
	const bg = "#FFFDF0";
	ctx.fillStyle = bg;
	ctx.fillRect(0, 0, width, height);

	const padH = 60;
	const padV = 50;
	const gapBetween = 50;
	const bottomLabel = 90;
	const cardWidth = width - padH * 2;
	const cardHeight = (height - padV * 2 - gapBetween - bottomLabel * 2) / 2;

	images.forEach((image, i) => {
		const cardX = padH;
		const cardY = padV + i * (cardHeight + bottomLabel + gapBetween);
		const photoPad = 18;
		const photoW = cardWidth - photoPad * 2;
		const photoH = cardHeight - photoPad * 2;

		// Card bg
		ctx.save();
		ctx.fillStyle = "#ffffff";
		ctx.lineWidth = 6;
		ctx.strokeStyle = "#000";
		roundRect(ctx, cardX, cardY, cardWidth, cardHeight + bottomLabel, 12);
		ctx.fill();
		ctx.stroke();

		// Photo
		drawCoverImage(ctx, image, cardX + photoPad, cardY + photoPad, photoW, photoH);
		ctx.lineWidth = 4;
		ctx.strokeRect(cardX + photoPad, cardY + photoPad, photoW, photoH);

		// Label area
		const labelY = cardY + cardHeight + photoPad;
		ctx.fillStyle = ["#FFD93D", "#FF5D5D"][i] ?? "#FFD93D";
		const labelH = bottomLabel - photoPad;
		ctx.fillRect(cardX + photoPad, labelY, photoW, labelH);
		ctx.strokeRect(cardX + photoPad, labelY, photoW, labelH);
		ctx.fillStyle = "#000";
		ctx.font = `900 ${Math.round(labelH * 0.55)}px Arial`;
		ctx.textAlign = "center";
		ctx.fillText(`PHOTOBOOTH — ${String(i + 1).padStart(2, "0")}`, cardX + cardWidth / 2, labelY + labelH * 0.72);
		ctx.textAlign = "left";
		ctx.restore();
	});
}

/** Film Strip: 3 photos in vertical strip with sprocket holes */
function drawFilmStrip(ctx: CanvasRenderingContext2D, images: HTMLImageElement[], width: number, height: number) {
	// Background: dark film
	ctx.fillStyle = "#1a1a1a";
	ctx.fillRect(0, 0, width, height);

	const sprocketW = 40;
	const sprocketH = 28;
	const sprocketGap = 36;
	const edgeW = 56;
	const photoW = width - edgeW * 2;
	const totalPhotoH = height - 80;
	const gap = 28;
	const photoH = (totalPhotoH - gap * 2) / 3;

	// Draw sprocket holes on left & right
	ctx.fillStyle = "#000";
	const holes = Math.floor(height / (sprocketH + sprocketGap));
	for (let i = 0; i < holes; i++) {
		const hy = 40 + i * (sprocketH + sprocketGap);
		for (const hx of [8, width - edgeW + 8]) {
			ctx.fillStyle = "#000";
			roundRect(ctx, hx, hy, sprocketW, sprocketH, 6);
			ctx.fill();
			ctx.strokeStyle = "#333";
			ctx.lineWidth = 2;
			ctx.stroke();
		}
	}

	// Edge lines
	ctx.strokeStyle = "#555";
	ctx.lineWidth = 3;
	ctx.beginPath();
	ctx.moveTo(edgeW, 0);
	ctx.lineTo(edgeW, height);
	ctx.moveTo(width - edgeW, 0);
	ctx.lineTo(width - edgeW, height);
	ctx.stroke();

	images.forEach((image, i) => {
		const py = 40 + i * (photoH + gap);
		drawCoverImage(ctx, image, edgeW, py, photoW, photoH);
		ctx.save();
		ctx.lineWidth = 4;
		ctx.strokeStyle = "#FFD93D";
		ctx.strokeRect(edgeW, py, photoW, photoH);
		// Slot number
		ctx.fillStyle = "#FFD93D";
		ctx.font = "900 22px Arial";
		ctx.textAlign = "right";
		ctx.fillText(String(i + 1).padStart(2, "0"), width - edgeW - 10, py + 28);
		ctx.textAlign = "left";
		ctx.restore();
	});

	// Bottom label
	ctx.fillStyle = "#FFD93D";
	ctx.font = "900 26px Arial";
	ctx.textAlign = "center";
	ctx.fillText("◆ PHOTOBOOTH ◆", width / 2, height - 18);
	ctx.textAlign = "left";
}

/** Magazine: 1 large photo top + 2 smaller below */
function drawMagazineSplit(ctx: CanvasRenderingContext2D, images: HTMLImageElement[], width: number, height: number) {
	ctx.fillStyle = "#FFF8E8";
	ctx.fillRect(0, 0, width, height);

	const margin = 60;
	const gap = 30;
	const headerH = 80;
	const footerH = 60;
	const innerW = width - margin * 2;
	const bigH = Math.round((height - margin * 2 - headerH - footerH - gap * 2) * 0.55);
	const smallH = height - margin * 2 - headerH - footerH - bigH - gap * 2;
	const smallW = (innerW - gap) / 2;

	// Header bar
	ctx.fillStyle = "#FF5D5D";
	ctx.fillRect(margin, margin, innerW, headerH);
	ctx.lineWidth = 6;
	ctx.strokeStyle = "#000";
	ctx.strokeRect(margin, margin, innerW, headerH);
	ctx.fillStyle = "#fff";
	ctx.font = "900 44px Arial";
	ctx.textAlign = "center";
	ctx.fillText("◆  PHOTOBOOTH  ◆", width / 2, margin + 56);
	ctx.textAlign = "left";

	// Big photo
	const bigY = margin + headerH + gap;
	if (images[0]) {
		drawCoverImage(ctx, images[0], margin, bigY, innerW, bigH);
		ctx.lineWidth = 8;
		ctx.strokeStyle = "#000";
		ctx.strokeRect(margin, bigY, innerW, bigH);
	}

	// Small photos row
	const smallY = bigY + bigH + gap;
	[images[1], images[2]].forEach((image, i) => {
		if (!image) return;
		const sx = margin + i * (smallW + gap);
		drawCoverImage(ctx, image, sx, smallY, smallW, smallH);
		ctx.lineWidth = 6;
		ctx.strokeStyle = "#000";
		ctx.strokeRect(sx, smallY, smallW, smallH);
		// Corner accent
		ctx.fillStyle = ["#FFD93D", "#4D96FF"][i] ?? "#FFD93D";
		ctx.fillRect(sx + 12, smallY + 12, 60, 40);
		ctx.strokeRect(sx + 12, smallY + 12, 60, 40);
		ctx.fillStyle = "#000";
		ctx.font = "900 22px Arial";
		ctx.fillText(String(i + 2).padStart(2, "0"), sx + 22, smallY + 38);
	});

	// Footer
	const footerY = smallY + smallH + gap;
	ctx.fillStyle = "#FFD93D";
	ctx.fillRect(margin, footerY, innerW, footerH);
	ctx.lineWidth = 6;
	ctx.strokeStyle = "#000";
	ctx.strokeRect(margin, footerY, innerW, footerH);
	ctx.fillStyle = "#000";
	ctx.font = "900 32px Arial";
	ctx.textAlign = "center";
	ctx.fillText(`GesturePop • ${new Date().getFullYear()}`, width / 2, footerY + 42);
	ctx.textAlign = "left";
}

function roundRect(
	ctx: CanvasRenderingContext2D,
	x: number,
	y: number,
	w: number,
	h: number,
	r: number,
) {
	ctx.beginPath();
	ctx.moveTo(x + r, y);
	ctx.lineTo(x + w - r, y);
	ctx.quadraticCurveTo(x + w, y, x + w, y + r);
	ctx.lineTo(x + w, y + h - r);
	ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
	ctx.lineTo(x + r, y + h);
	ctx.quadraticCurveTo(x, y + h, x, y + h - r);
	ctx.lineTo(x, y + r);
	ctx.quadraticCurveTo(x, y, x + r, y);
	ctx.closePath();
}

function drawCoverImage(
	ctx: CanvasRenderingContext2D,
	image: HTMLImageElement,
	x: number,
	y: number,
	width: number,
	height: number,
) {
	const imageRatio = image.naturalWidth / image.naturalHeight;
	const targetRatio = width / height;
	const sourceWidth = imageRatio > targetRatio ? image.naturalHeight * targetRatio : image.naturalWidth;
	const sourceHeight = imageRatio > targetRatio ? image.naturalHeight : image.naturalWidth / targetRatio;
	const sourceX = (image.naturalWidth - sourceWidth) / 2;
	const sourceY = (image.naturalHeight - sourceHeight) / 2;
	ctx.drawImage(image, sourceX, sourceY, sourceWidth, sourceHeight, x, y, width, height);
}

function drawHeart(ctx: CanvasRenderingContext2D, x: number, y: number, size: number) {
	ctx.beginPath();
	ctx.moveTo(x, y + size);
	ctx.bezierCurveTo(x - size * 2.5, y - size, x - size, y - size * 2.5, x, y - size);
	ctx.bezierCurveTo(x + size, y - size * 2.5, x + size * 2.5, y - size, x, y + size);
	ctx.fill();
}

function drawFlower(ctx: CanvasRenderingContext2D, x: number, y: number, size: number) {
	const originalFill = ctx.fillStyle;
	for (let index = 0; index < 6; index += 1) {
		const angle = (Math.PI * 2 * index) / 6;
		ctx.beginPath();
		ctx.arc(x + Math.cos(angle) * size, y + Math.sin(angle) * size, size, 0, Math.PI * 2);
		ctx.fill();
		ctx.stroke();
	}
	ctx.fillStyle = "#FFD93D";
	ctx.beginPath();
	ctx.arc(x, y, size * 0.9, 0, Math.PI * 2);
	ctx.fill();
	ctx.stroke();
	ctx.fillStyle = originalFill;
}

function drawButterfly(ctx: CanvasRenderingContext2D, x: number, y: number, size: number) {
	ctx.beginPath();
	ctx.ellipse(x - size, y, size * 1.2, size * 1.8, -0.45, 0, Math.PI * 2);
	ctx.ellipse(x + size, y, size * 1.2, size * 1.8, 0.45, 0, Math.PI * 2);
	ctx.fill();
	ctx.stroke();
}
