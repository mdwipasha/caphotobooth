import { useCallback, useEffect, useRef, useState } from "react";
import type { CameraResolution } from "../types/photobooth";

const resolutionMap: Record<CameraResolution, { width: number; height: number }> = {
	"640x480": { width: 640, height: 480 },
	"1280x720": { width: 1280, height: 720 },
	"1920x1080": { width: 1920, height: 1080 },
};

export function useCamera(resolution: CameraResolution) {
	const videoRef = useRef<HTMLVideoElement | null>(null);
	const streamRef = useRef<MediaStream | null>(null);
	const [isReady, setIsReady] = useState(false);
	const [error, setError] = useState<string | null>(null);

	const stopCamera = useCallback(() => {
		streamRef.current?.getTracks().forEach((track) => track.stop());
		streamRef.current = null;
		setIsReady(false);
	}, []);

	const startCamera = useCallback(async () => {
		if (!navigator.mediaDevices?.getUserMedia) {
			setError("Browser ini belum mendukung kamera realtime.");
			return;
		}
		stopCamera();
		try {
			const size = resolutionMap[resolution];
			const stream = await navigator.mediaDevices.getUserMedia({
				audio: false,
				video: {
					width: { ideal: size.width },
					height: { ideal: size.height },
					facingMode: "user",
				},
			});
			streamRef.current = stream;
			if (videoRef.current) {
				videoRef.current.srcObject = stream;
				await videoRef.current.play();
			}
			setError(null);
			setIsReady(true);
		} catch (cameraError) {
			setError(cameraError instanceof Error ? cameraError.message : "Kamera gagal dibuka.");
		}
	}, [resolution, stopCamera]);

	useEffect(() => {
		void startCamera();
		return stopCamera;
	}, [startCamera, stopCamera]);

	return {
		videoRef,
		isReady,
		error,
		startCamera,
		stopCamera,
	};
}
