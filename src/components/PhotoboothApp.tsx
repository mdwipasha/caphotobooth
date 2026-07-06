import {
	Camera,
	Check,
	Download,
	Eraser,
	ImageDown,
	RefreshCcw,
	Settings,
	Sparkles,
	Trash2,
	Volume2,
	VolumeX,
	Wand2,
} from "lucide-react";
import { AnimatePresence, motion } from "framer-motion";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Toaster, toast } from "sonner";
import { FilesetResolver, HandLandmarker } from "@mediapipe/tasks-vision";
import type { HandLandmarkerResult } from "@mediapipe/tasks-vision";
import { EFFECTS } from "../effects/effectCatalog";
import { clearEffects, composeCapture, renderEffects } from "../effects/effectEngine";
import { buildGestureFrame, setCurrentEffect } from "../gesture/gestureEngine";
import { useCamera } from "../hooks/useCamera";
import { downloadDataUrl } from "../utils/download";
import type { EffectId, GalleryItem, GestureFrame, PhotoboothSettings } from "../types/photobooth";

const defaultSettings: PhotoboothSettings = {
	mirror: true,
	targetFps: 30,
	brushSize: 11,
	brushColor: "#4D96FF",
	glow: true,
	rainbow: true,
	particleCount: 28,
	resolution: "1280x720",
	countdown: 3,
	sound: false,
};

const visionVersion = "0.10.35";

export default function PhotoboothApp() {
	const [settings, setSettings] = useState(defaultSettings);
	const { videoRef, isReady, error, startCamera } = useCamera(settings.resolution);
	const canvasRef = useRef<HTMLCanvasElement | null>(null);
	const landmarkerRef = useRef<HandLandmarker | null>(null);
	const frameRef = useRef<number | null>(null);
	const lastInferenceRef = useRef(0);
	const latestFrameRef = useRef<GestureFrame | null>(null);
	const captureLockRef = useRef(false);
	const lastResetToastRef = useRef(0);
	const [isModelReady, setIsModelReady] = useState(false);
	const [activeEffect, setActiveEffect] = useState<EffectId>("neon");
	const [gesture, setGesture] = useState("Waiting");
	const [gallery, setGallery] = useState<GalleryItem[]>([]);
	const [countdown, setCountdown] = useState<number | null>(null);
	const [settingsOpen, setSettingsOpen] = useState(false);
	const [cameraDenied, setCameraDenied] = useState(false);

	const activeEffectMeta = useMemo(
		() => EFFECTS.find((effect) => effect.id === activeEffect) ?? EFFECTS[0],
		[activeEffect],
	);

	useEffect(() => {
		let disposed = false;
		async function loadModel() {
			try {
				const vision = await FilesetResolver.forVisionTasks(
					`https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${visionVersion}/wasm`,
				);
				const landmarker = await HandLandmarker.createFromOptions(vision, {
					baseOptions: {
						modelAssetPath: `https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/latest/hand_landmarker.task`,
						delegate: "GPU",
					},
					runningMode: "VIDEO",
					numHands: 2,
					minHandDetectionConfidence: 0.55,
					minHandPresenceConfidence: 0.5,
					minTrackingConfidence: 0.55,
				});
				if (!disposed) {
					landmarkerRef.current = landmarker;
					setIsModelReady(true);
					toast.success("Hand tracking siap.");
				}
			} catch {
				if (!disposed) {
					setIsModelReady(false);
					toast.error("Model hand tracking gagal dimuat.");
				}
			}
		}
		void loadModel();
		return () => {
			disposed = true;
			landmarkerRef.current?.close();
		};
	}, []);

	useEffect(() => {
		setCameraDenied(Boolean(error));
	}, [error]);

	const changeEffect = useCallback((effect: EffectId) => {
		setCurrentEffect(effect);
		setActiveEffect(effect);
		toast.message(`${EFFECTS.find((item) => item.id === effect)?.name ?? effect} aktif.`);
	}, []);

	const captureNow = useCallback(() => {
		const video = videoRef.current;
		const canvas = canvasRef.current;
		if (!video || !canvas) return;
		const url = composeCapture(video, canvas, settings.mirror);
		if (!url) return;
		const item = { id: crypto.randomUUID(), url, createdAt: new Date() };
		setGallery((items) => [item, ...items].slice(0, 8));
		toast.success("Foto berhasil ditangkap.");
	}, [settings.mirror, videoRef]);

	const captureWithCountdown = useCallback(async () => {
		if (countdown !== null || captureLockRef.current) return;
		captureLockRef.current = true;
		for (let value = settings.countdown; value > 0; value -= 1) {
			setCountdown(value);
			await wait(760);
		}
		setCountdown(null);
		captureNow();
		window.setTimeout(() => {
			captureLockRef.current = false;
		}, 1200);
	}, [captureNow, countdown, settings.countdown]);

	const updateSetting = <Key extends keyof PhotoboothSettings>(key: Key, value: PhotoboothSettings[Key]) => {
		setSettings((current) => ({ ...current, [key]: value }));
	};

	useEffect(() => {
		const canvas = canvasRef.current;
		const video = videoRef.current;
		if (!canvas || !video || !isReady) return undefined;

		const ctx = canvas.getContext("2d", { alpha: true });
		if (!ctx) return undefined;

		const render = (timestamp: number) => {
			const width = video.videoWidth || 1280;
			const height = video.videoHeight || 720;
			if (canvas.width !== width || canvas.height !== height) {
				canvas.width = width;
				canvas.height = height;
			}

			const interval = 1000 / settings.targetFps;
			const canInfer = isModelReady && timestamp - lastInferenceRef.current >= interval;
			if (canInfer && landmarkerRef.current && video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA) {
				const result = landmarkerRef.current.detectForVideo(video, timestamp);
				const frame = toGestureFrame(result, timestamp);
				latestFrameRef.current = frame;
				setGesture(frame.primaryGesture);
				setActiveEffect(frame.activeEffect);
				lastInferenceRef.current = timestamp;
				if (frame.events.includes("Thumbs Up")) void captureWithCountdown();
				if (frame.events.includes("Open Palm") && timestamp - lastResetToastRef.current > 1200) {
					toast.message("Effect reset.");
					lastResetToastRef.current = timestamp;
				}
			}

			if (latestFrameRef.current) {
				renderEffects(ctx, latestFrameRef.current, settings, canvas.width, canvas.height);
			}
			frameRef.current = window.requestAnimationFrame(render);
		};

		frameRef.current = window.requestAnimationFrame(render);
		return () => {
			if (frameRef.current) window.cancelAnimationFrame(frameRef.current);
		};
	}, [captureWithCountdown, isModelReady, isReady, settings, videoRef]);

	return (
		<main className="min-h-screen px-4 py-5 text-black md:px-6 lg:px-8">
			<Toaster richColors position="top-center" />
			<header className="mx-auto mb-5 flex max-w-7xl flex-col gap-4 md:flex-row md:items-center md:justify-between">
				<div>
					<p className="mb-2 inline-flex items-center gap-2 rounded-full border-4 border-black bg-[var(--sun)] px-4 py-1 text-sm font-black uppercase shadow-[4px_4px_0_#000]">
						<Sparkles size={18} /> AI Hand Gesture
					</p>
					<h1 className="max-w-3xl text-4xl font-black leading-none tracking-normal md:text-6xl">
						GesturePop Photobooth
					</h1>
				</div>
				<div className="flex flex-wrap items-center gap-3">
					<IconButton label="Clear canvas" onClick={clearEffects} tone="white">
						<Eraser />
					</IconButton>
					<IconButton label="Open settings" onClick={() => setSettingsOpen((open) => !open)} tone="blue">
						<Settings />
					</IconButton>
					<button
						className="brutal-sm inline-flex items-center gap-2 rounded-2xl bg-[var(--pop)] px-5 py-3 text-base font-black uppercase transition hover:-translate-y-0.5 active:translate-y-1"
						onClick={() => void captureWithCountdown()}
					>
						<Camera size={22} /> Capture
					</button>
				</div>
			</header>

			<section className="mx-auto grid max-w-7xl gap-5 lg:grid-cols-[minmax(0,1fr)_360px]">
				<div className="brutal relative overflow-hidden rounded-[28px] bg-black">
					<div className="relative aspect-[4/3] max-h-[76vh] w-full overflow-hidden bg-black md:aspect-video">
						<video
							ref={videoRef}
							className={`h-full w-full object-cover ${settings.mirror ? "-scale-x-100" : ""}`}
							playsInline
							muted
						/>
						<canvas
							ref={canvasRef}
							className={`pointer-events-none absolute inset-0 h-full w-full object-cover ${
								settings.mirror ? "-scale-x-100" : ""
							}`}
						/>
						<AnimatePresence>
							{(!isReady || !isModelReady) && (
								<motion.div
									initial={{ opacity: 0 }}
									animate={{ opacity: 1 }}
									exit={{ opacity: 0 }}
									className="absolute inset-0 grid place-items-center bg-[rgba(255,248,232,0.92)]"
								>
									<div className="brutal rounded-3xl bg-white p-5 text-center font-black">
										<Wand2 className="mx-auto mb-3 animate-pulse" size={42} />
										{cameraDenied ? "Izinkan kamera untuk mulai." : "Loading camera + AI..."}
									</div>
								</motion.div>
							)}
						</AnimatePresence>
						<AnimatePresence>
							{countdown !== null && (
								<motion.div
									key={countdown}
									initial={{ scale: 0.5, rotate: -8, opacity: 0 }}
									animate={{ scale: 1, rotate: 0, opacity: 1 }}
									exit={{ scale: 1.4, opacity: 0 }}
									className="absolute inset-0 grid place-items-center text-[min(28vw,220px)] font-black text-[var(--sun)]"
									style={{ WebkitTextStroke: "6px #000" }}
								>
									{countdown}
								</motion.div>
							)}
						</AnimatePresence>
					</div>
					<div className="flex flex-wrap items-center justify-between gap-3 border-t-5 border-black bg-white p-4">
						<div>
							<p className="text-xs font-black uppercase">Gesture</p>
							<p className="text-2xl font-black">{gesture}</p>
						</div>
						<div className="rounded-2xl border-4 border-black px-4 py-2 font-black" style={{ background: activeEffectMeta.accent }}>
							{activeEffectMeta.name}
						</div>
					</div>
				</div>

				<aside className="flex flex-col gap-5">
					<Panel title="Effects">
						<div className="grid grid-cols-2 gap-3">
							{EFFECTS.map((effect) => (
								<button
									key={effect.id}
									className={`rounded-2xl border-4 border-black p-3 text-left font-black shadow-[4px_4px_0_#000] transition active:translate-y-1 ${
										activeEffect === effect.id ? "translate-x-1 translate-y-1 shadow-none" : ""
									}`}
									style={{ background: effect.accent }}
									onClick={() => changeEffect(effect.id)}
									title={effect.description}
								>
									<span className="block text-sm leading-tight">{effect.name}</span>
								</button>
							))}
						</div>
					</Panel>

					<AnimatePresence>
						{settingsOpen && (
							<motion.div initial={{ opacity: 0, y: -8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }}>
								<Panel title="Settings">
									<div className="space-y-4">
										<Toggle
											label="Mirror"
											checked={settings.mirror}
											onChange={(value) => updateSetting("mirror", value)}
										/>
										<Toggle
											label="Glow"
											checked={settings.glow}
											onChange={(value) => updateSetting("glow", value)}
										/>
										<Toggle
											label="Rainbow"
											checked={settings.rainbow}
											onChange={(value) => updateSetting("rainbow", value)}
										/>
										<Toggle
											label="Sound"
											checked={settings.sound}
											onChange={(value) => updateSetting("sound", value)}
											icon={settings.sound ? <Volume2 size={18} /> : <VolumeX size={18} />}
										/>
										<Range
											label="FPS"
											min={15}
											max={60}
											value={settings.targetFps}
											onChange={(value) => updateSetting("targetFps", value)}
										/>
										<Range
											label="Brush"
											min={4}
											max={34}
											value={settings.brushSize}
											onChange={(value) => updateSetting("brushSize", value)}
										/>
										<Range
											label="Particles"
											min={8}
											max={90}
											value={settings.particleCount}
											onChange={(value) => updateSetting("particleCount", value)}
										/>
										<label className="block font-black">
											<span className="mb-2 block text-sm uppercase">Brush Color</span>
											<input
												className="h-12 w-full cursor-pointer rounded-xl border-4 border-black bg-white p-1"
												type="color"
												value={settings.brushColor}
												onChange={(event) => updateSetting("brushColor", event.currentTarget.value)}
											/>
										</label>
										<Select
											label="Resolution"
											value={settings.resolution}
											options={["640x480", "1280x720", "1920x1080"]}
											onChange={(value) => updateSetting("resolution", value)}
										/>
										<Select
											label="Countdown"
											value={String(settings.countdown)}
											options={["3", "5", "10"]}
											onChange={(value) => updateSetting("countdown", Number(value) as 3 | 5 | 10)}
										/>
									</div>
								</Panel>
							</motion.div>
						)}
					</AnimatePresence>

					<Panel title="Gallery">
						{gallery.length === 0 ? (
							<div className="rounded-2xl border-4 border-dashed border-black bg-[var(--sun)] p-4 text-center font-black">
								<ImageDown className="mx-auto mb-2" /> Belum ada foto.
							</div>
						) : (
							<div className="grid grid-cols-2 gap-3">
								{gallery.map((item) => (
									<div key={item.id} className="overflow-hidden rounded-2xl border-4 border-black bg-white">
										<img src={item.url} alt="Captured photobooth result" className="aspect-video w-full object-cover" />
										<div className="flex gap-2 p-2">
											<button
												className="grid h-10 flex-1 place-items-center rounded-xl border-3 border-black bg-[var(--leaf)]"
												aria-label="Download photo"
												onClick={() => downloadDataUrl(item.url, item.createdAt)}
											>
												<Download size={18} />
											</button>
											<button
												className="grid h-10 flex-1 place-items-center rounded-xl border-3 border-black bg-[var(--pop)]"
												aria-label="Delete photo"
												onClick={() => setGallery((items) => items.filter((photo) => photo.id !== item.id))}
											>
												<Trash2 size={18} />
											</button>
										</div>
									</div>
								))}
							</div>
						)}
					</Panel>

					<button
						className="brutal-sm inline-flex items-center justify-center gap-2 rounded-2xl bg-[var(--leaf)] px-5 py-3 font-black uppercase"
						onClick={() => void startCamera()}
					>
						<RefreshCcw size={20} /> Retake / Restart Camera
					</button>
				</aside>
			</section>
		</main>
	);
}

function toGestureFrame(result: HandLandmarkerResult, timestamp: number) {
	const handednesses = result.handednesses.map((set) => set[0]?.categoryName ?? "Unknown");
	return buildGestureFrame(result.landmarks, handednesses, timestamp);
}

function Panel({ title, children }: { title: string; children: React.ReactNode }) {
	return (
		<section className="brutal-sm rounded-3xl bg-white p-4">
			<h2 className="mb-4 text-2xl font-black">{title}</h2>
			{children}
		</section>
	);
}

function IconButton({
	label,
	children,
	onClick,
	tone,
}: {
	label: string;
	children: React.ReactNode;
	onClick: () => void;
	tone: "white" | "blue";
}) {
	return (
		<button
			className={`grid h-14 w-14 place-items-center rounded-2xl border-4 border-black shadow-[4px_4px_0_#000] transition active:translate-y-1 active:shadow-none ${
				tone === "blue" ? "bg-[var(--sky)]" : "bg-white"
			}`}
			aria-label={label}
			title={label}
			onClick={onClick}
		>
			{children}
		</button>
	);
}

function Toggle({
	label,
	checked,
	onChange,
	icon,
}: {
	label: string;
	checked: boolean;
	onChange: (checked: boolean) => void;
	icon?: React.ReactNode;
}) {
	return (
		<label className="flex items-center justify-between gap-3 font-black">
			<span className="inline-flex items-center gap-2">
				{icon}
				{label}
			</span>
			<button
				type="button"
				role="switch"
				aria-checked={checked}
				className={`flex h-10 w-20 items-center rounded-full border-4 border-black p-1 ${
					checked ? "justify-end bg-[var(--leaf)]" : "justify-start bg-white"
				}`}
				onClick={() => onChange(!checked)}
			>
				<span className="grid h-6 w-6 place-items-center rounded-full border-3 border-black bg-[var(--sun)]">
					{checked ? <Check size={14} /> : null}
				</span>
			</button>
		</label>
	);
}

function Range({
	label,
	min,
	max,
	value,
	onChange,
}: {
	label: string;
	min: number;
	max: number;
	value: number;
	onChange: (value: number) => void;
}) {
	return (
		<label className="block font-black">
			<span className="mb-2 flex justify-between text-sm uppercase">
				{label}
				<b>{value}</b>
			</span>
			<input
				className="w-full accent-black"
				type="range"
				min={min}
				max={max}
				value={value}
				onChange={(event) => onChange(Number(event.currentTarget.value))}
			/>
		</label>
	);
}

function Select<Value extends string>({
	label,
	value,
	options,
	onChange,
}: {
	label: string;
	value: Value;
	options: Value[];
	onChange: (value: Value) => void;
}) {
	return (
		<label className="block font-black">
			<span className="mb-2 block text-sm uppercase">{label}</span>
			<select
				className="w-full rounded-xl border-4 border-black bg-white px-3 py-2 font-black"
				value={value}
				onChange={(event) => onChange(event.currentTarget.value as Value)}
			>
				{options.map((option) => (
					<option key={option} value={option}>
						{option}
					</option>
				))}
			</select>
		</label>
	);
}

function wait(ms: number) {
	return new Promise((resolve) => {
		window.setTimeout(resolve, ms);
	});
}
