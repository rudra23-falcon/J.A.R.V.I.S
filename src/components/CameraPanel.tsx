import { useEffect, useRef, useState } from 'react';
import { CameraOff, X } from 'lucide-react';
import { isEmbeddedPreviewFrame, isSecureForPermissions } from '../modules/gestureControl';

interface CameraPanelProps {
  onClose: () => void;
  onError?: (reason: string) => void;
}

/**
 * Section 6 — Real Browser Camera Panel
 * Requests real front-facing getUserMedia stream in a compact thin-outlined frame.
 * Never fakes video feed; surfaces honest errors including HTTPS and embedded-preview restrictions.
 */
export function CameraPanel({ onClose, onError }: CameraPanelProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [status, setStatus] = useState<'requesting' | 'live' | 'error'>('requesting');
  const [errorText, setErrorText] = useState<string | null>(null);
  const onErrorRef = useRef(onError);
  onErrorRef.current = onError;

  useEffect(() => {
    let stream: MediaStream | null = null;
    let cancelled = false;

    const fail = (msg: string) => {
      if (cancelled) return;
      setStatus('error');
      setErrorText(msg);
      onErrorRef.current?.(msg);
    };

    if (!isSecureForPermissions()) {
      fail('Camera access requires a secure HTTPS connection (or localhost).');
      return;
    }

    if (!navigator.mediaDevices?.getUserMedia) {
      fail(
        isEmbeddedPreviewFrame()
          ? 'Camera API is unavailable inside this embedded preview. Open the app URL directly in Safari or Chrome.'
          : 'Camera access is not supported in this browser.'
      );
      return;
    }

    const openStream = async (): Promise<MediaStream> => {
      try {
        return await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: 'user' } },
          audio: false,
        });
      } catch (err) {
        const name = (err as { name?: string })?.name;
        if (name === 'OverconstrainedError' || name === 'ConstraintNotSatisfiedError') {
          return navigator.mediaDevices.getUserMedia({ video: true, audio: false });
        }
        throw err;
      }
    };

    openStream()
      .then(async (acquired) => {
        if (cancelled) {
          acquired.getTracks().forEach((t) => t.stop());
          return;
        }
        stream = acquired;
        if (videoRef.current) {
          videoRef.current.setAttribute('playsinline', '');
          videoRef.current.setAttribute('muted', '');
          videoRef.current.playsInline = true;
          videoRef.current.muted = true;
          videoRef.current.srcObject = acquired;
          await videoRef.current.play().catch(() => {});
        }
        if (!cancelled) setStatus('live');
      })
      .catch((err: { name?: string }) => {
        const name = err?.name || '';
        const msg =
          name === 'NotAllowedError' || name === 'PermissionDeniedError' || name === 'SecurityError'
            ? isEmbeddedPreviewFrame()
              ? 'Camera was blocked or denied. If no prompt appeared inside the embedded preview, open the app directly over HTTPS in Safari/Chrome and allow Camera.'
              : 'Camera permission was denied. Check browser site settings (on iPhone: Settings → Safari → Camera).'
            : name === 'NotFoundError' || name === 'DevicesNotFoundError'
              ? 'No camera was found on this device.'
              : name === 'NotReadableError' || name === 'TrackStartError'
                ? 'Camera is already in use by another app.'
                : 'Could not open the camera stream.';
        fail(msg);
      });

    return () => {
      cancelled = true;
      if (stream) {
        stream.getTracks().forEach((t) => t.stop());
      }
    };
  }, []);

  return (
    <div
      role="region"
      aria-label="Live camera feed"
      className="fixed top-14 right-4 sm:right-6 z-30 w-[min(86vw,290px)] bg-[#010409]/94 border border-[#00d4ff]/30 overflow-hidden"
    >
      <div className="px-3 py-1.5 border-b border-[#00d4ff]/20 flex items-center justify-between">
        <span className="text-[10px] font-mono uppercase tracking-[0.2em] text-[#7ce8ff]">
          Camera
        </span>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close camera"
          className="p-0.5 text-[#74b9d9] hover:text-white cursor-pointer"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>

      {status === 'error' ? (
        <div className="p-4 flex flex-col items-center text-center gap-2 text-xs text-[#e3a8a3]">
          <CameraOff className="w-4 h-4 text-[#c95c54]" />
          <p className="leading-snug">{errorText || 'Camera unavailable.'}</p>
        </div>
      ) : (
        <div className="relative aspect-[4/3] bg-black flex items-center justify-center">
          <video
            ref={videoRef}
            autoPlay
            playsInline
            muted
            className={`w-full h-full object-cover scale-x-[-1] ${
              status === 'live' ? 'opacity-100' : 'opacity-0'
            }`}
          />
          {status === 'requesting' && (
            <span className="absolute text-[10px] font-mono uppercase tracking-[0.18em] text-[#74b9d9]">
              Requesting permission…
            </span>
          )}
        </div>
      )}
    </div>
  );
}
