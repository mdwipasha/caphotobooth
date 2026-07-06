import {
	Camera,
	Check,
	ChevronDown,
	ChevronUp,
	Download,
	Eraser,
	Grid2x2,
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
import { clearEffects, composeCapture, composeCloneCapture, renderEffects } from "../effects/effectEngine";
import { buildGestureFrame, setCurrentEffect } from "../gesture/gestureEngine";
import { useCamera } from "../hooks/useCamera";
import { downloadDataUrl } from "../utils/download";
import type { EffectId, GalleryItem, GestureFrame, PhotoboothSettings } from "../types/photobooth";
import { CUSTOM_FRAMES, DEFAULT_FRAME_OPTIONS } from "../frames/frameCatalog";
import type { CustomFrame } from "../frames/frameCatalog";

const defaultEnabledEffects = EFFECTS.reduce<Record<EffectId, boolean>>((enabled, effect) => {
	enabled[effect.id] = true;
	return enabled;
}, {} as Record<EffectId, boolean>);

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
	cloneShots: 4,
	cloneDelayMs: 900,
	enabledEffects: defaultEnabledEffects,
	sound: false,
	gridFrameType: "default",
	customFrameId: null,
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
	const [gridProgress, setGridProgress] = useState<{ current: number; total: number } | null>(null);
	const [gridPreviewFrames, setGridPreviewFrames] = useState<string[]>([]);
	const [isGridMode, setIsGridMode] = useState(false);
	const [gridTimerEnabled, setGridTimerEnabled] = useState(true);
	const [isCompilingGrid, setIsCompilingGrid] = useState(false);
	const [freezeFlash, setFreezeFlash] = useState(false);
	const [settingsOpen, setSettingsOpen] = useState(false);
	const [cameraDenied, setCameraDenied] = useState(false);

	// Grid frame selection state (shown before session starts)
	const [gridFrameType, setGridFrameType] = useState<"default" | "custom">("default");
	const [selectedDefaultShots, setSelectedDefaultShots] = useState<4 | 6>(4);
	const [selectedCustomFrameId, setSelectedCustomFrameId] = useState<string | null>(null);
	const [showFramePicker, setShowFramePicker] = useState(false);

	// Effects panel collapsible
	const [effectsPanelOpen, setEffectsPanelOpen] = useState(false);

	const isGridModeRef = useRef(isGridMode);
	const gridTimerEnabledRef = useRef(gridTimerEnabled);
	const captureGridFrameRef = useRef<(() => Promise<void>) | null>(null);
	const captureWithCountdownRef = useRef<(() => Promise<void>) | null>(null);

	useEffect(() => {
		isGridModeRef.current = isGridMode;
	}, [isGridMode]);

	useEffect(() => {
		gridTimerEnabledRef.current = gridTimerEnabled;
	}, [gridTimerEnabled]);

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
		if (!settings.enabledEffects[effect]) {
			toast.message("Effect ini sedang off. Nyalakan dulu toggle-nya.");
			return;
		}
		setCurrentEffect(effect);
		setActiveEffect(effect);
		toast.message(`${EFFECTS.find((item) => item.id === effect)?.name ?? effect} aktif.`);
	}, [settings.enabledEffects]);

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

	// Derive total shots from current frame selection
	const resolvedTotalShots = useMemo<2 | 3 | 4 | 6>(() => {
		if (gridFrameType === "custom" && selectedCustomFrameId) {
			const frame = CUSTOM_FRAMES.find((f) => f.id === selectedCustomFrameId);
			return (frame?.slots ?? 4) as 2 | 3 | 4 | 6;
		}
		return selectedDefaultShots;
	}, [gridFrameType, selectedCustomFrameId, selectedDefaultShots]);

	// Derive current layout type for visual preview
	const currentLayout = useMemo(() => {
		if (gridFrameType === "default") {
			return selectedDefaultShots === 4 ? "grid-4" : "grid-6";
		}
		if (gridFrameType === "custom" && selectedCustomFrameId) {
			const frame = CUSTOM_FRAMES.find((f) => f.id === selectedCustomFrameId);
			return frame?.layout ?? "grid-4";
		}
		return null;
	}, [gridFrameType, selectedDefaultShots, selectedCustomFrameId]);

	const startGridSession = useCallback(() => {
		if (captureLockRef.current || isCompilingGrid) return;
		if (gridFrameType === "custom" && !selectedCustomFrameId) {
			toast.error("Pilih custom frame terlebih dahulu.");
			return;
		}
		setIsGridMode(true);
		setGridPreviewFrames([]);
		setGridProgress({ current: 1, total: resolvedTotalShots });
		setShowFramePicker(false);
		toast.message(`Sesi Grid Photo dimulai — ${resolvedTotalShots} foto. Klik "Ambil Foto" atau gunakan gesture Jempol.`);
	}, [isCompilingGrid, gridFrameType, selectedCustomFrameId, resolvedTotalShots]);

	const cancelGridSession = useCallback(() => {
		setIsGridMode(false);
		setGridPreviewFrames([]);
		setGridProgress(null);
		setCountdown(null);
		setFreezeFlash(false);
		setShowFramePicker(false);
		captureLockRef.current = false;
		toast.message("Sesi Grid Photo dibatalkan.");
	}, []);

	const captureGridFrame = useCallback(async () => {
		const video = videoRef.current;
		const canvas = canvasRef.current;
		if (!video || !canvas || captureLockRef.current || isCompilingGrid) return;
		captureLockRef.current = true;

		try {
			if (gridTimerEnabled) {
				for (let value = 3; value > 0; value -= 1) {
					setCountdown(value);
					await wait(760);
				}
				setCountdown(null);
			}

			setFreezeFlash(true);
			await wait(120);
			const url = composeCapture(video, canvas, settings.mirror);
			setFreezeFlash(false);

			if (url) {
				const nextFrames = [...gridPreviewFrames, url];
				setGridPreviewFrames(nextFrames);

				const shotNumber = nextFrames.length;
				const total = resolvedTotalShots;
				if (shotNumber >= total) {
					setIsCompilingGrid(true);
					toast.message("Sedang memproses foto grid...");
					const compiledUrl = await composeCloneCapture(nextFrames, gridFrameType, selectedCustomFrameId);
					if (compiledUrl) {
						const item = { id: crypto.randomUUID(), url: compiledUrl, createdAt: new Date() };
						setGallery((items) => [item, ...items].slice(0, 8));
						toast.success("Grid Photo berhasil dibuat.");
					} else {
						toast.error("Gagal membuat Grid Photo.");
					}
					setIsGridMode(false);
					setGridPreviewFrames([]);
					setGridProgress(null);
					setIsCompilingGrid(false);
				} else {
					setGridProgress({ current: shotNumber + 1, total });
					toast.success(`Foto ${shotNumber}/${total} diambil.`);
				}
			}
		} catch {
			toast.error("Gagal mengambil foto.");
			setFreezeFlash(false);
		} finally {
			window.setTimeout(() => {
				captureLockRef.current = false;
			}, 600);
		}
	}, [settings.mirror, resolvedTotalShots, gridPreviewFrames, gridTimerEnabled, videoRef, isCompilingGrid, gridFrameType, selectedCustomFrameId]);

	useEffect(() => {
		captureGridFrameRef.current = captureGridFrame;
	}, [captureGridFrame]);

	useEffect(() => {
		captureWithCountdownRef.current = captureWithCountdown;
	}, [captureWithCountdown]);

	const updateSetting = <Key extends keyof PhotoboothSettings>(key: Key, value: PhotoboothSettings[Key]) => {
		setSettings((current) => ({ ...current, [key]: value }));
	};

	const toggleEffect = (effect: EffectId) => {
		setSettings((current) => {
			const enabled = !current.enabledEffects[effect];
			return {
				...current,
				enabledEffects: {
					...current.enabledEffects,
					[effect]: enabled,
				},
			};
		});
		clearEffects();
	};

	const toggleAllEffects = (enable: boolean) => {
		setSettings((current) => {
			const nextEnabled = { ...current.enabledEffects };
			EFFECTS.forEach((effect) => {
				nextEnabled[effect.id] = enable;
			});
			return {
				...current,
				enabledEffects: nextEnabled,
			};
		});
		clearEffects();
		toast.message(enable ? "Semua effect diaktifkan." : "Semua effect dinonaktifkan.");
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
				if (frame.events.includes("Thumbs Up")) {
					if (isGridModeRef.current) {
						if (captureGridFrameRef.current) void captureGridFrameRef.current();
					} else {
						if (captureWithCountdownRef.current) void captureWithCountdownRef.current();
					}
				}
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
	}, [isModelReady, isReady, settings, videoRef]);

	// Grid slots preview — driven by resolvedTotalShots
	const gridSlots = Array.from({ length: resolvedTotalShots }, (_, i) => i) as number[];

	// Selected custom frame meta
	const selectedFrameMeta: CustomFrame | undefined = CUSTOM_FRAMES.find((f) => f.id === selectedCustomFrameId);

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
					<button
						className={`brutal-sm inline-flex items-center gap-2 rounded-2xl bg-[var(--sun)] px-5 py-3 text-base font-black uppercase transition hover:-translate-y-0.5 active:translate-y-1 ${isGridMode ? "opacity-50 cursor-not-allowed pointer-events-none" : ""
							}`}
						onClick={() => setShowFramePicker(true)}
						disabled={isGridMode}
					>
						<Grid2x2 size={22} /> Grid Photo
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
							className={`pointer-events-none absolute inset-0 h-full w-full object-cover ${settings.mirror ? "-scale-x-100" : ""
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
						{isGridMode && gridProgress && (
							<div className="absolute left-4 top-4 z-10 rounded-xl border-3 border-black bg-[var(--sun)] px-3 py-1.5 text-sm font-black shadow-[4px_4px_0_#000] uppercase">
								Grid Mode • Foto {gridProgress.current}/{gridProgress.total}
							</div>
						)}
						<AnimatePresence>
							{isCompilingGrid && (
								<motion.div
									initial={{ opacity: 0 }}
									animate={{ opacity: 1 }}
									exit={{ opacity: 0 }}
									className="absolute inset-0 z-20 flex flex-col items-center justify-center bg-[rgba(255,248,232,0.92)] text-center font-black"
								>
									<Wand2 className="mx-auto mb-3 animate-spin text-[var(--pop)]" size={48} />
									<div className="text-2xl">Memproses Foto Grid...</div>
								</motion.div>
							)}
						</AnimatePresence>
						<AnimatePresence>
							{freezeFlash && (
								<motion.div
									initial={{ opacity: 0 }}
									animate={{ opacity: 0.78 }}
									exit={{ opacity: 0 }}
									className="pointer-events-none absolute inset-0 bg-white"
								/>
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
					{/* ── Frame Picker Modal ── */}
					<AnimatePresence>
						{showFramePicker && !isGridMode && (
							<motion.div
								initial={{ opacity: 0, y: -10 }}
								animate={{ opacity: 1, y: 0 }}
								exit={{ opacity: 0, y: -10 }}
							>
								<Panel title="Pilih Frame Grid">
									{/* Tab: Default / Custom */}
									<div className="mb-4 flex rounded-2xl border-4 border-black overflow-hidden">
										<button
											className={`flex-1 py-2 font-black text-sm uppercase transition ${gridFrameType === "default"
													? "bg-[var(--sun)]"
													: "bg-white hover:bg-[var(--paper)]"
												}`}
											onClick={() => setGridFrameType("default")}
										>
											Default Frame
										</button>
										<button
											className={`flex-1 py-2 font-black text-sm uppercase transition border-l-4 border-black ${gridFrameType === "custom"
													? "bg-[var(--pop)]"
													: "bg-white hover:bg-[var(--paper)]"
												}`}
											onClick={() => setGridFrameType("custom")}
										>
											Custom Frame
										</button>
									</div>

									{/* Layout selector */}
									<div className="mb-4">
										{gridFrameType === "default" ? (
											<div className="grid grid-cols-2 gap-3">
												{DEFAULT_FRAME_OPTIONS.map((opt) => (
													<button
														key={opt.shots}
														className={`flex flex-col items-center gap-2 rounded-2xl border-4 border-black p-3 font-black transition ${selectedDefaultShots === opt.shots
																? "bg-[var(--sun)] shadow-[2px_2px_0_#000]"
																: "bg-white hover:bg-[var(--paper)]"
															}`}
														onClick={() => setSelectedDefaultShots(opt.shots)}
													>
														{getFrameMiniIcon(opt.shots === 4 ? "grid-4" : "grid-6")}
														<span className="text-base mt-1">{opt.label}</span>
														<span className="text-xs font-normal opacity-60 text-center">{opt.description}</span>
													</button>
												))}
											</div>
										) : (
											<div className="grid grid-cols-1 gap-2 max-h-[220px] overflow-y-auto pr-1">
												{CUSTOM_FRAMES.map((frame) => (
													<button
														key={frame.id}
														className={`flex items-center gap-3 rounded-2xl border-4 border-black p-3 font-black transition text-left ${selectedCustomFrameId === frame.id
																? "shadow-[2px_2px_0_#000]"
																: "bg-white hover:bg-[var(--paper)]"
															}`}
														style={
															selectedCustomFrameId === frame.id
																? { background: frame.accent }
																: {}
														}
														onClick={() => setSelectedCustomFrameId(frame.id)}
													>
														{getFrameMiniIcon(frame.layout)}
														<div className="flex-1 min-w-0">
															<div className="text-sm leading-tight">{frame.name}</div>
															<div className="text-xs font-normal opacity-60 leading-tight mt-0.5">{frame.description}</div>
														</div>
														<div
															className="rounded-lg border-2 border-black px-2 py-0.5 text-xs font-black bg-white"
														>
															{frame.slots} foto
														</div>
													</button>
												))}
											</div>
										)}
									</div>

									{/* Visual Layout Preview (rendered underneath selector) */}
									<div className="mb-4 flex flex-col items-center justify-center p-3 rounded-2xl border-4 border-black bg-[var(--paper)]">
										<div className="text-xs uppercase font-black mb-3 tracking-wide text-neutral-500">Pratinjau Hasil Frame</div>
										<FramePreview layout={currentLayout} />
									</div>

									{/* Summary + Start button */}
									<div className="rounded-2xl border-4 border-black bg-[var(--paper)] p-3 mb-4 text-sm font-black">
										{gridFrameType === "default" ? (
											<span>Default Grid — {selectedDefaultShots} foto</span>
										) : selectedFrameMeta ? (
											<span>
												{selectedFrameMeta.name} — {selectedFrameMeta.slots} foto otomatis
											</span>
										) : (
											<span className="opacity-50">Belum ada frame dipilih</span>
										)}
									</div>

									<div className="flex gap-3">
										<button
											className={`flex-1 brutal-sm py-3 font-black uppercase transition ${gridFrameType === "custom" && !selectedCustomFrameId
													? "bg-gray-200 opacity-50 cursor-not-allowed"
													: "bg-[var(--sun)] hover:-translate-y-0.5 active:translate-y-1"
												}`}
											onClick={startGridSession}
											disabled={gridFrameType === "custom" && !selectedCustomFrameId}
										>
											<Camera className="inline mr-2" size={18} />
											Mulai Sesi
										</button>
										<button
											className="rounded-2xl border-4 border-black bg-white px-4 py-3 font-black uppercase hover:bg-gray-100 transition"
											onClick={() => setShowFramePicker(false)}
										>
											Batal
										</button>
									</div>
								</Panel>
							</motion.div>
						)}
					</AnimatePresence>

					{/* ── Active Grid Session ── */}
					{isGridMode && (
						<Panel title="Grid Session">
							<div className="mb-3 text-sm font-black text-black/70">
								{gridFrameType === "custom" && selectedFrameMeta
									? `${selectedFrameMeta.name} — Ambil ${resolvedTotalShots} foto`
									: `Ambil ${resolvedTotalShots} foto untuk grid.`}
							</div>
							<div
								className={`mb-4 grid gap-3 ${resolvedTotalShots <= 2 ? "grid-cols-1" : resolvedTotalShots === 3 ? "grid-cols-3" : "grid-cols-2"
									}`}
							>
								{gridSlots.map((slot) => (
									<div
										key={slot}
										className={`relative overflow-hidden rounded-xl border-3 border-black bg-white ${gridProgress?.current === slot + 1 && !gridPreviewFrames[slot]
												? "shadow-[0_0_0_4px_#FFD93D]"
												: ""
											}`}
										style={{ aspectRatio: resolvedTotalShots === 3 && gridFrameType === "custom" && selectedCustomFrameId === "film-strip" ? "9/16" : "16/9" }}
									>
										{gridPreviewFrames[slot] ? (
											<img
												src={gridPreviewFrames[slot]}
												alt={`Slot ${slot + 1}`}
												className="h-full w-full object-cover"
											/>
										) : (
											<div className="grid h-full place-items-center bg-[var(--paper)] text-xl font-black text-black/25">
												{slot + 1}
											</div>
										)}
										<div className="absolute left-1.5 top-1.5 rounded-lg border-2 border-black bg-[var(--sun)] px-1.5 py-0.5 text-xs font-black leading-none">
											{String(slot + 1).padStart(2, "0")}
										</div>
									</div>
								))}
							</div>
							<div className="flex flex-col gap-3">
								<button
									className="brutal-sm w-full bg-[var(--sun)] py-3 font-black uppercase text-black transition hover:-translate-y-0.5 active:translate-y-1"
									onClick={() => void captureGridFrame()}
									disabled={isCompilingGrid}
								>
									<Camera className="inline mr-2" size={18} />
									Ambil Foto {gridProgress ? `(${gridProgress.current}/${gridProgress.total})` : ""}
								</button>
								<div className="flex items-center justify-between gap-3 rounded-2xl border-4 border-black bg-white px-4 py-2 font-black">
									<span className="text-sm">Gunakan Timer</span>
									<button
										type="button"
										role="switch"
										aria-checked={gridTimerEnabled}
										className={`flex h-8 w-16 items-center rounded-full border-3 border-black p-1 transition-colors ${gridTimerEnabled ? "justify-end bg-[var(--leaf)]" : "justify-start bg-white"
											}`}
										onClick={() => setGridTimerEnabled(!gridTimerEnabled)}
									>
										<span className="grid h-5 w-5 place-items-center rounded-full border-2 border-black bg-[var(--sun)]">
											{gridTimerEnabled ? <Check size={10} /> : null}
										</span>
									</button>
								</div>
								<button
									className="w-full rounded-2xl border-4 border-black bg-white py-2 font-black uppercase text-black hover:bg-gray-100 transition"
									onClick={cancelGridSession}
								>
									Batal Sesi
								</button>
							</div>
						</Panel>
					)}

					{/* ── Effects Panel (collapsible) ── */}
					<section className="brutal-sm rounded-3xl bg-white">
						<button
							className="flex w-full items-center justify-between p-4 font-black"
							onClick={() => setEffectsPanelOpen((o) => !o)}
							aria-expanded={effectsPanelOpen}
						>
							<h2 className="text-2xl font-black">Effects</h2>
							<span className="rounded-xl border-3 border-black bg-[var(--paper)] p-1 transition">
								{effectsPanelOpen ? <ChevronUp size={20} /> : <ChevronDown size={20} />}
							</span>
						</button>
						<AnimatePresence initial={false}>
							{effectsPanelOpen && (
								<motion.div
									key="effects-body"
									initial={{ height: 0, opacity: 0 }}
									animate={{ height: "auto", opacity: 1 }}
									exit={{ height: 0, opacity: 0 }}
									transition={{ duration: 0.22, ease: "easeInOut" }}
									className="overflow-hidden"
								>
									{/* Master Toggle Buttons */}
									<div className="flex gap-2 px-4 pb-3">
										<button
											className="flex-1 py-1.5 rounded-xl border-3 border-black font-black text-xs uppercase bg-[var(--leaf)] transition hover:-translate-y-0.5 active:translate-y-0.5"
											onClick={() => toggleAllEffects(true)}
										>
											ON Semua
										</button>
										<button
											className="flex-1 py-1.5 rounded-xl border-3 border-black font-black text-xs uppercase bg-[var(--pop)] transition hover:-translate-y-0.5 active:translate-y-0.5"
											onClick={() => toggleAllEffects(false)}
										>
											OFF Semua
										</button>
									</div>

									<div className="grid grid-cols-2 gap-3 px-4 pb-4">
										{EFFECTS.map((effect) => (
											<div
												key={effect.id}
												className={`rounded-2xl border-4 border-black p-2 shadow-[4px_4px_0_#000] transition ${activeEffect === effect.id && settings.enabledEffects[effect.id]
														? "translate-x-1 translate-y-1 shadow-none"
														: ""
													}`}
												style={{ background: settings.enabledEffects[effect.id] ? effect.accent : "#ffffff" }}
											>
												<button
													className="min-h-12 w-full text-left text-sm font-black leading-tight disabled:opacity-45"
													onClick={() => changeEffect(effect.id)}
													disabled={!settings.enabledEffects[effect.id]}
													title={effect.description}
												>
													{effect.name}
												</button>
												<button
													className={`mt-2 w-full rounded-xl border-3 border-black px-2 py-1 text-xs font-black ${settings.enabledEffects[effect.id] ? "bg-[var(--leaf)]" : "bg-[var(--pop)]"
														}`}
													onClick={() => toggleEffect(effect.id)}
													aria-label={`${settings.enabledEffects[effect.id] ? "Disable" : "Enable"} ${effect.name}`}
												>
													{settings.enabledEffects[effect.id] ? "ON" : "OFF"}
												</button>
											</div>
										))}
									</div>
								</motion.div>
							)}
						</AnimatePresence>
					</section>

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
										<Range
											label="Clone Delay"
											min={500}
											max={1600}
											value={settings.cloneDelayMs}
											onChange={(value) => updateSetting("cloneDelayMs", value)}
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
											options={["3", "5", "10", "15"]}
											onChange={(value) => updateSetting("countdown", Number(value) as 3 | 5 | 10 | 15)}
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

			{/* ── Credit Footer ── */}
			<footer className="mx-auto mt-6 max-w-7xl px-1 pb-6">
				<div className="flex items-center justify-center gap-4 rounded-2xl border-4 border-black bg-white px-6 py-3 text-sm font-black">

					<a
						href="https://github.com/mdwipasha"
						target="_blank"
						rel="noopener noreferrer"
						className="inline-flex items-center gap-1.5 rounded-xl border-3 border-black bg-[var(--paper)] px-3 py-1 transition hover:-translate-y-0.5 hover:bg-[var(--sun)] active:translate-y-0.5"
					>
						{/* GitHub icon */}
						<svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
							<path d="M12 0C5.37 0 0 5.37 0 12c0 5.3 3.438 9.8 8.207 11.387.6.113.793-.26.793-.577v-2.234c-3.338.726-4.033-1.416-4.033-1.416-.546-1.387-1.333-1.756-1.333-1.756-1.089-.745.083-.729.083-.729 1.205.084 1.839 1.237 1.839 1.237 1.07 1.834 2.807 1.304 3.492.997.107-.775.418-1.305.762-1.604-2.665-.305-5.467-1.334-5.467-5.931 0-1.311.469-2.381 1.236-3.221-.124-.303-.535-1.524.117-3.176 0 0 1.008-.322 3.301 1.23A11.509 11.509 0 0 1 12 5.803c1.02.005 2.047.138 3.006.404 2.291-1.552 3.297-1.23 3.297-1.23.653 1.653.242 2.874.118 3.176.77.84 1.235 1.911 1.235 3.221 0 4.609-2.807 5.624-5.479 5.921.43.372.823 1.102.823 2.222v3.293c0 .319.192.694.801.576C20.566 21.797 24 17.3 24 12c0-6.63-5.37-12-12-12z" />
						</svg>
						mdwipasha
					</a>
					<a
						href="https://www.instagram.com/mdpashaaa"
						target="_blank"
						rel="noopener noreferrer"
						className="inline-flex items-center gap-1.5 rounded-xl border-3 border-black bg-[var(--paper)] px-3 py-1 transition hover:-translate-y-0.5 hover:bg-[var(--pop)] active:translate-y-0.5"
					>
						{/* Instagram icon */}
						<svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
							<path d="M12 2.163c3.204 0 3.584.012 4.85.07 3.252.148 4.771 1.691 4.919 4.919.058 1.265.069 1.645.069 4.849 0 3.205-.012 3.584-.069 4.849-.149 3.225-1.664 4.771-4.919 4.919-1.266.058-1.644.07-4.85.07-3.204 0-3.584-.012-4.849-.07-3.26-.149-4.771-1.699-4.919-4.92-.058-1.265-.07-1.644-.07-4.849 0-3.204.013-3.583.07-4.849.149-3.227 1.664-4.771 4.919-4.919 1.266-.057 1.645-.069 4.849-.069zM12 0C8.741 0 8.333.014 7.053.072 2.695.272.273 2.69.073 7.052.014 8.333 0 8.741 0 12c0 3.259.014 3.668.072 4.948.2 4.358 2.618 6.78 6.98 6.98C8.333 23.986 8.741 24 12 24c3.259 0 3.668-.014 4.948-.072 4.354-.2 6.782-2.618 6.979-6.98.059-1.28.073-1.689.073-4.948 0-3.259-.014-3.667-.072-4.947-.196-4.354-2.617-6.78-6.979-6.98C15.668.014 15.259 0 12 0zm0 5.838a6.162 6.162 0 1 0 0 12.324 6.162 6.162 0 0 0 0-12.324zM12 16a4 4 0 1 1 0-8 4 4 0 0 1 0 8zm6.406-11.845a1.44 1.44 0 1 0 0 2.881 1.44 1.44 0 0 0 0-2.881z" />
						</svg>
						mdpashaaa
					</a>
				</div>
			</footer>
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
			className={`grid h-14 w-14 place-items-center rounded-2xl border-4 border-black shadow-[4px_4px_0_#000] transition active:translate-y-1 active:shadow-none ${tone === "blue" ? "bg-[var(--sky)]" : "bg-white"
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
				className={`flex h-10 w-20 items-center rounded-full border-4 border-black p-1 ${checked ? "justify-end bg-[var(--leaf)]" : "justify-start bg-white"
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

function getFrameMiniIcon(layout: string) {
	switch (layout) {
		case "polaroid-2":
			return (
				<div className="flex flex-col gap-0.5 w-6 h-6 border-2 border-black bg-white p-0.5 justify-center rounded-sm">
					<div className="w-full h-2 bg-neutral-300 border border-black rounded-xs" />
					<div className="w-full h-2 bg-neutral-300 border border-black rounded-xs" />
				</div>
			);
		case "strip-3":
			return (
				<div className="flex flex-col gap-0.5 w-5 h-7 border-2 border-black bg-neutral-800 p-0.5 justify-center rounded-sm">
					<div className="w-full h-1.5 bg-neutral-400 rounded-xs" />
					<div className="w-full h-1.5 bg-neutral-400 rounded-xs" />
					<div className="w-full h-1.5 bg-neutral-400 rounded-xs" />
				</div>
			);
		case "magazine-3":
			return (
				<div className="flex flex-col gap-0.5 w-6 h-6 border-2 border-black bg-white p-0.5 justify-center rounded-sm">
					<div className="w-full h-2.5 bg-neutral-300 border border-black rounded-xs" />
					<div className="flex gap-0.5">
						<div className="flex-1 h-1.5 bg-neutral-300 border border-black rounded-xs" />
						<div className="flex-1 h-1.5 bg-neutral-300 border border-black rounded-xs" />
					</div>
				</div>
			);
		case "grid-4":
			return (
				<div className="grid grid-cols-2 gap-0.5 w-6 h-6 border-2 border-black bg-white p-0.5 justify-center rounded-sm">
					<div className="bg-neutral-300 border border-black rounded-xs" />
					<div className="bg-neutral-300 border border-black rounded-xs" />
					<div className="bg-neutral-300 border border-black rounded-xs" />
					<div className="bg-neutral-300 border border-black rounded-xs" />
				</div>
			);
		case "grid-6":
			return (
				<div className="grid grid-cols-2 grid-rows-3 gap-0.5 w-6 h-7 border-2 border-black bg-white p-0.5 justify-center rounded-sm">
					<div className="bg-neutral-300 border border-black rounded-xs h-1" />
					<div className="bg-neutral-300 border border-black rounded-xs h-1" />
					<div className="bg-neutral-300 border border-black rounded-xs h-1" />
					<div className="bg-neutral-300 border border-black rounded-xs h-1" />
					<div className="bg-neutral-300 border border-black rounded-xs h-1" />
					<div className="bg-neutral-300 border border-black rounded-xs h-1" />
				</div>
			);
		default:
			return <div className="w-6 h-6 border-2 border-black bg-neutral-200" />;
	}
}

function FramePreview({ layout }: { layout: string | null }) {
	if (!layout) {
		return (
			<div className="flex h-36 w-full items-center justify-center rounded-2xl border-4 border-black border-dashed bg-[var(--paper)] text-sm font-black text-black/40 px-4 text-center">
				Pilih frame untuk melihat layout
			</div>
		);
	}

	// 1. Classic Grid / Default 4 shots
	if (layout === "grid-4") {
		return (
			<div className="mx-auto flex flex-col items-center justify-center p-2 rounded-2xl border-4 border-black bg-white shadow-[4px_4px_0_#000] w-full max-w-[240px]">
				<div className="text-xs uppercase font-black mb-2 tracking-wide text-neutral-400">Classic Grid (4 Foto)</div>
				<div className="aspect-[1600/1150] w-full rounded-xl border-4 border-black bg-[#FFF8E8] p-3 flex flex-col justify-between">
					<div className="grid grid-cols-2 gap-2 flex-1">
						{Array.from({ length: 4 }).map((_, i) => (
							<div key={i} className="rounded-lg border-2 border-black bg-neutral-200/80 aspect-video flex items-center justify-center text-[10px] font-black text-black/30">
								{String(i + 1).padStart(2, "0")}
							</div>
						))}
					</div>
					<div className="mt-2 flex justify-between items-center text-[8px] font-black text-black leading-none pt-1">
						<span className="bg-[var(--sun)] border-2 border-black px-1.5 py-0.5 rounded-md">FREEZE x4</span>
						<span className="bg-[var(--pop)] border-2 border-black px-1.5 py-0.5 rounded-md">PHOTOBOOTH</span>
					</div>
				</div>
			</div>
		);
	}

	// 2. Collage 6 / Default 6 shots
	if (layout === "grid-6") {
		return (
			<div className="mx-auto flex flex-col items-center justify-center p-2 rounded-2xl border-4 border-black bg-white shadow-[4px_4px_0_#000] w-full max-w-[240px]">
				<div className="text-xs uppercase font-black mb-2 tracking-wide text-neutral-400">Collage (6 Foto)</div>
				<div className="aspect-square w-full rounded-xl border-4 border-black bg-[#F0FFF4] p-3 flex flex-col justify-between">
					<div className="grid grid-cols-2 gap-2 flex-1">
						{Array.from({ length: 6 }).map((_, i) => (
							<div key={i} className="rounded-lg border-2 border-black bg-neutral-200/80 aspect-video flex items-center justify-center text-[10px] font-black text-black/30">
								{String(i + 1).padStart(2, "0")}
							</div>
						))}
					</div>
					<div className="mt-2 flex justify-between items-center text-[8px] font-black text-black leading-none pt-1">
						<span className="bg-[var(--sun)] border-2 border-black px-1.5 py-0.5 rounded-md">FREEZE x6</span>
						<span className="bg-[var(--leaf)] border-2 border-black px-1.5 py-0.5 rounded-md">PHOTOBOOTH</span>
					</div>
				</div>
			</div>
		);
	}

	// 3. Polaroid Duo (2 slots stacked vertically)
	if (layout === "polaroid-2") {
		return (
			<div className="mx-auto flex flex-col items-center justify-center p-2 rounded-2xl border-4 border-black bg-white shadow-[4px_4px_0_#000] w-full max-w-[240px]">
				<div className="text-xs uppercase font-black mb-2 tracking-wide text-neutral-400">Polaroid Duo (2 Foto)</div>
				<div className="aspect-[900/1300] w-full rounded-xl border-4 border-black bg-[#FFFDF0] p-4 flex flex-col gap-3 justify-center">
					{Array.from({ length: 2 }).map((_, i) => (
						<div key={i} className="rounded-lg border-2 border-black bg-white p-2 flex flex-col gap-1.5 shadow-[2px_2px_0_#000]">
							<div className="rounded-md border border-black bg-neutral-200/80 aspect-video flex items-center justify-center text-[10px] font-black text-black/30">
								{String(i + 1).padStart(2, "0")}
							</div>
							<div className="text-[7px] font-black text-center py-0.5 rounded bg-[var(--sun)] border border-black">
								PHOTOBOOTH — {String(i + 1).padStart(2, "0")}
							</div>
						</div>
					))}
				</div>
			</div>
		);
	}

	// 4. Film Strip (3 photos stacked vertically in a film-like border)
	if (layout === "strip-3") {
		return (
			<div className="mx-auto flex flex-col items-center justify-center p-2 rounded-2xl border-4 border-black bg-white shadow-[4px_4px_0_#000] w-full max-w-[240px]">
				<div className="text-xs uppercase font-black mb-2 tracking-wide text-neutral-400">Film Strip (3 Foto)</div>
				<div className="aspect-[560/1600] w-full max-w-[120px] rounded-xl border-4 border-black bg-[#1a1a1a] p-3 flex flex-col justify-between gap-2 relative">
					{/* Sprocket holes on left/right edges */}
					<div className="absolute left-1 top-2 bottom-2 flex flex-col justify-between">
						{Array.from({ length: 8 }).map((_, idx) => (
							<div key={idx} className="w-1 h-1.5 rounded-sm border border-neutral-700 bg-black" />
						))}
					</div>
					<div className="absolute right-1 top-2 bottom-2 flex flex-col justify-between">
						{Array.from({ length: 8 }).map((_, idx) => (
							<div key={idx} className="w-1 h-1.5 rounded-sm border border-neutral-700 bg-black" />
						))}
					</div>
					
					{/* Slots */}
					<div className="flex flex-col gap-2 flex-1 px-1.5 justify-center">
						{Array.from({ length: 3 }).map((_, i) => (
							<div key={i} className="rounded-lg border border-[var(--sun)] bg-neutral-800 aspect-video flex items-center justify-center text-[10px] font-black text-white/30">
								{String(i + 1).padStart(2, "0")}
							</div>
						))}
					</div>
					<div className="text-[7px] font-black text-[var(--sun)] text-center tracking-wider mt-1">
						◆ PHOTOBOOTH ◆
					</div>
				</div>
			</div>
		);
	}

	// 5. Magazine Split (1 large photo top, 2 smaller photos below)
	if (layout === "magazine-3") {
		return (
			<div className="mx-auto flex flex-col items-center justify-center p-2 rounded-2xl border-4 border-black bg-white shadow-[4px_4px_0_#000] w-full max-w-[240px]">
				<div className="text-xs uppercase font-black mb-2 tracking-wide text-neutral-400">Magazine (3 Foto)</div>
				<div className="aspect-[1200/1400] w-full rounded-xl border-4 border-black bg-[#FFF8E8] p-3 flex flex-col gap-2 justify-between">
					{/* Header bar */}
					<div className="rounded-lg border-2 border-black bg-[#FF5D5D] py-1 text-center text-[7px] font-black text-white">
						◆ PHOTOBOOTH ◆
					</div>
					{/* Big Slot */}
					<div className="rounded-lg border-2 border-black bg-neutral-200/80 aspect-video flex items-center justify-center text-[10px] font-black text-black/30 flex-1">
						01
					</div>
					{/* Bottom two slots */}
					<div className="grid grid-cols-2 gap-2">
						{Array.from({ length: 2 }).map((_, i) => (
							<div key={i} className="rounded-lg border-2 border-black bg-neutral-200/80 aspect-video flex items-center justify-center text-[8px] font-black text-black/30 relative">
								{String(i + 2).padStart(2, "0")}
								<div className="absolute top-1 left-1 bg-[var(--sun)] border border-black rounded px-0.5 py-0.2 text-[5px] scale-90 leading-none">
									{String(i + 2).padStart(2, "0")}
								</div>
							</div>
						))}
					</div>
					{/* Footer */}
					<div className="rounded-lg border-2 border-black bg-[var(--sun)] py-1 text-center text-[7px] font-black">
						GesturePop • {new Date().getFullYear()}
					</div>
				</div>
			</div>
		);
	}

	return null;
}
