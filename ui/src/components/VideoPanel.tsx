import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from "react";
import { Icon } from "./Icons";
import { ClassicConsole } from "./ClassicConsole";
import { FpsSelector } from "./FpsSelector";
import { TimecodeCalibrationDialog } from "./TimecodeCalibrationDialog";
import { Waveform, type WaveformMarker } from "./Waveform";
import { useStudio } from "../state/StudioContext";
import { usePlayer } from "../state/PlayerContext";
import { clamp, cx } from "../lib/format";
import type { TakeMode } from "../lib/macros";
import type { ViewId } from "../types";
import {
  formatTimecode,
  fpsValue,
  parseTimecode,
  secondsToTimecode,
  timecodeToSeconds,
} from "../lib/timecode";
import {
  mediaAudioTracks,
  mediaFrame,
  mediaSetAudioTrack,
  mediaSetChannel,
  mediaSetChannelFlags,
  mediaSetMute,
  mediaSetRate,
  mediaSetVolume,
} from "../lib/ipc";

type VideoVariant = "studio" | "classic";

interface VideoPanelProps {
  onSelectTake: (key: string) => void;
  variant?: VideoVariant;
  className?: string;
  onWaveformVisibilityChange?: (visible: boolean) => void;
  takeMode?: TakeMode;
  shortTcMinutes?: boolean;
  onToggleShortTc?: () => void;
  onNavigate?: (view: ViewId) => void;
}

function initialWaveformVisible(): boolean {
  if (typeof localStorage === "undefined") return true;
  return localStorage.getItem("pauta.showWaveform") !== "false";
}

/** Altura de la onda en la vista clásica (solo la onda, sin cabecera). */
function initialClassicWaveformHeight(): number {
  if (typeof localStorage === "undefined") return 54;
  const raw = Number(localStorage.getItem("pauta.classicWaveformHeight"));
  return Number.isFinite(raw) && raw >= 40 && raw <= 480 ? raw : 54;
}

export function VideoPanel({
  onSelectTake,
  variant = "studio",
  className,
  onWaveformVisibilityChange,
  takeMode = "SOLO TC",
  shortTcMinutes = true,
  onToggleShortTc,
  onNavigate,
}: VideoPanelProps) {
  const classic = variant === "classic";
  const {
    snapshot,
    activeTake,
    notify,
    mediaStatus,
    refresh,
    scriptText,
    saveState,
    setFps,
  } = useStudio();
  const {
    fileName,
    url,
    nativeMode,
    duration,
    currentTime,
    currentTimecode: currentTc,
    currentFrame,
    videoFrame,
    tcOffsetFrames,
    tcOffsetSource,
    firstSeconds,
    playing,
    muted,
    volume,
    rate,
    loopIn,
    loopOut,
    peaks,
    decoding,
    nativeState,
    audioTracks,
    autoScroll,
    hasMedia,
    videoDetached,
    detachVideo,
    attachVideo,
    videoRef,
    openFile,
    openNative,
    seekSeconds,
    seekToTc,
    calibrateToTimecode,
    togglePlay,
    setCurrentTime,
    setDuration,
    setPlaying,
    setMuted,
    setVolume,
    setRate,
    setLoopIn,
    setLoopOut,
    setNativeState,
    setAudioTracks,
    setAutoScroll,
  } = usePlayer();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const [showWaveform, setShowWaveform] = useState(initialWaveformVisible);
  const [classicWaveformHeight, setClassicWaveformHeight] = useState(
    initialClassicWaveformHeight,
  );
  const classicVideoAreaRef = useRef<HTMLDivElement>(null);
  const classicWaveformDragRef = useRef<{
    startY: number;
    startHeight: number;
    max: number;
  } | null>(null);
  const [tcDraft, setTcDraft] = useState("00:00:00:00");
  const [calibrationOpen, setCalibrationOpen] = useState(false);
  const [audioMode, setAudioMode] = useState<"audio1" | "audio2" | "stereo">("stereo");

  const fps = fpsValue(snapshot.fps);
  const tcOptions = { fps, dropFrame: snapshot.dropFrame };
  const progress = duration > 0 ? currentTime / duration : 0;

  useEffect(() => {
    setTcDraft(currentTc);
  }, [currentTc]);

  useEffect(() => {
    localStorage.setItem("pauta.showWaveform", String(showWaveform));
    onWaveformVisibilityChange?.(showWaveform);
  }, [showWaveform, onWaveformVisibilityChange]);

  useEffect(() => {
    const toggle = () => setShowWaveform((value) => !value);
    window.addEventListener("pauta:toggle-waveform", toggle);
    return () => window.removeEventListener("pauta:toggle-waveform", toggle);
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      localStorage.setItem(
        "pauta.classicWaveformHeight",
        String(Math.round(classicWaveformHeight)),
      );
    }, 160);
    return () => window.clearTimeout(timer);
  }, [classicWaveformHeight]);

  /**
   * Divisor horizontal vídeo ↔ waveform.
   *
   * Arrastrar hacia arriba agranda la onda; el vídeo es `flex-1` y se queda
   * automáticamente con el espacio restante. El máximo se calcula dejando al
   * vídeo un mínimo de 140 px.
   */
  const startClassicWaveformResize = (event: ReactPointerEvent<HTMLDivElement>) => {
    event.preventDefault();
    const videoHeight = classicVideoAreaRef.current?.getBoundingClientRect().height ?? 0;
    classicWaveformDragRef.current = {
      startY: event.clientY,
      startHeight: classicWaveformHeight,
      max: Math.max(40, classicWaveformHeight + videoHeight - 140),
    };
    document.body.style.cursor = "row-resize";
    document.body.style.userSelect = "none";
    const onMove = (moveEvent: PointerEvent) => {
      const drag = classicWaveformDragRef.current;
      if (!drag) return;
      const next = clamp(drag.startHeight + (drag.startY - moveEvent.clientY), 40, drag.max);
      setClassicWaveformHeight(Math.round(next));
    };
    const onUp = () => {
      classicWaveformDragRef.current = null;
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      document.body.style.cursor = "";
      document.body.style.userSelect = "";
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
  };

  const seekToSeconds = useCallback(
    (seconds: number) => {
      seekSeconds(seconds);
    },
    [seekSeconds],
  );

  const commitTc = useCallback(() => {
    const value = tcDraft.trim();
    if (!/^\d{2}:\d{2}:\d{2}(?:[:;]\d{2})?$/.test(value)) {
      notify(`TC no válido: ${value || "vacío"}`);
      return;
    }
    if (!seekToTc(value)) {
      notify("Carga un vídeo para poder saltar al TC");
      return;
    }
    notify(`Vídeo ajustado a ${value}`);
  }, [notify, seekToTc, tcDraft]);

  const openCalibration = useCallback(() => {
    if (!hasMedia) {
      notify("Carga un vídeo para calibrar el TC");
      return;
    }
    setCalibrationOpen(true);
  }, [hasMedia, notify]);

  const applyAudioMode = useCallback(
    (mode: "audio1" | "audio2" | "stereo") => {
      setAudioMode(mode);
      if (nativeMode) {
        void mediaAudioTracks().then((tracks) => {
          const ids = (tracks ?? [])
            .map((track) => track.id)
            .filter((id) => id >= 0);
          if (ids.length >= 2 && mode !== "stereo") {
            // Pistas separadas (VO / Soundtrack).
            const trackId = ids[mode === "audio1" ? 0 : 1] ?? ids[0];
            if (trackId !== undefined) void mediaSetAudioTrack(trackId);
          } else {
            // Una sola pista: aislar canal izquierdo/derecho o estéreo.
            const channel = mode === "audio1" ? 3 : mode === "audio2" ? 4 : 1;
            void mediaSetChannel(channel);
            if (mode === "stereo" && ids[0] !== undefined) {
              void mediaSetAudioTrack(ids[0]);
            }
          }
        });
      }
      notify(mode === "stereo" ? "Audio estéreo" : `Audio ${mode === "audio1" ? "1" : "2"} aislado`);
    },
    [nativeMode, notify],
  );

  const confirmCalibration = useCallback(
    (targetTc: string) => {
      if (!calibrateToTimecode(targetTc)) {
        notify("No se pudo calibrar: carga un vídeo primero");
        return;
      }
      notify(`TC calibrado · ${targetTc} en el fotograma actual`);
    },
    [calibrateToTimecode, notify],
  );

  // Vue de frames nativos de libVLC. El estado del reproductor vive en Rust y
  // en PlayerContext; este efecto solo pinta la superficie visible.
  useEffect(() => {
    if (!nativeMode || videoDetached) return;
    let cancelled = false;
    let handle = 0;
    let last = 0;
    const canvas = canvasRef.current;
    const context = canvas?.getContext("2d");
    const tick = (time: number) => {
      if (cancelled) return;
      if (time - last >= 33) {
        last = time;
        void mediaFrame().then((buffer) => {
          if (cancelled || !buffer || buffer.byteLength === 0 || !context) return;
          const width = nativeState?.width ?? 640;
          const height = nativeState?.height ?? 360;
          if (canvas && (canvas.width !== width || canvas.height !== height)) {
            canvas.width = width;
            canvas.height = height;
          }
          const pixels = new Uint8ClampedArray(buffer);
          const expected = width * height * 4;
          if (pixels.length < expected) return;
          context.putImageData(new ImageData(pixels, width, height), 0, 0);
        });
      }
      handle = window.requestAnimationFrame(tick);
    };
    handle = window.requestAnimationFrame(tick);
    return () => {
      cancelled = true;
      window.cancelAnimationFrame(handle);
    };
  }, [nativeMode, nativeState?.width, nativeState?.height, videoDetached]);

  const captureTcIn = useCallback(() => {
    setLoopIn(progress);
    notify(`TC IN capturado · ${currentTc}`);
  }, [currentTc, notify, progress, setLoopIn]);

  const captureTcOut = useCallback(() => {
    setLoopOut(progress);
    notify(`TC OUT capturado · ${currentTc}`);
  }, [currentTc, notify, progress, setLoopOut]);

  const loopInTc = useMemo(
    () =>
      loopIn !== undefined && duration > 0
        ? secondsToTimecode(firstSeconds + loopIn * duration, tcOptions)
        : undefined,
    [duration, firstSeconds, loopIn, snapshot.dropFrame, snapshot.fps],
  );

  const loopOutTc = useMemo(
    () =>
      loopOut !== undefined && duration > 0
        ? secondsToTimecode(firstSeconds + loopOut * duration, tcOptions)
        : undefined,
    [duration, firstSeconds, loopOut, snapshot.dropFrame, snapshot.fps],
  );

  useEffect(() => {
    const transportKeys: Record<string, string> = {
      "1": "back-5",
      "2": "play",
      "3": "forward-5",
      "4": "back-5min",
      "5": "pause",
      "6": "forward-5min",
      "7": "speed-down",
      "8": "speed-normal",
      "9": "speed-up",
    };
    const numpadKeys: Record<string, string> = {
      Numpad1: "back-5",
      Numpad2: "play",
      Numpad3: "forward-5",
      Numpad4: "back-5min",
      Numpad5: "pause",
      Numpad6: "forward-5min",
      Numpad7: "speed-down",
      Numpad8: "speed-normal",
      Numpad9: "speed-up",
    };
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      const typing =
        target?.tagName === "INPUT" ||
        target?.tagName === "TEXTAREA" ||
        target?.isContentEditable;
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      // El teclado numérico actúa como mando remoto aunque el foco esté en el
      // editor de guion; las teclas de la fila superior siguen escribiendo.
      const action = numpadKeys[event.code] ?? (typing ? undefined : transportKeys[event.key]);
      if (action) {
        event.preventDefault();
        window.dispatchEvent(new CustomEvent<string>("pauta:mr2-transport", { detail: action }));
        return;
      }
      if (typing) return;
      if (event.key.toLowerCase() === "w") {
        event.preventDefault();
        setShowWaveform((value) => {
          notify(value ? "Waveform oculta · vídeo ampliado" : "Waveform visible");
          return !value;
        });
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [notify]);

  useEffect(() => {
    const onTransport = (event: Event) => {
      const action = (event as CustomEvent<string>).detail;
      switch (action) {
        case "tc-in":
          captureTcIn();
          break;
        case "tc-out":
          captureTcOut();
          break;
        case "tc-clear":
          setLoopIn(undefined);
          setLoopOut(undefined);
          notify("TC IN / TC OUT limpiados");
          break;
        case "toggle":
          togglePlay();
          break;
        case "play":
          if (!playing) togglePlay();
          break;
        case "back-5":
          seekToSeconds(currentTime - snapshot.settings.secondsStep);
          break;
        case "forward-5":
          seekToSeconds(currentTime + snapshot.settings.secondsStep);
          break;
        case "frame-back":
          seekToSeconds(currentTime - 1 / fps);
          break;
        case "frame-forward":
          seekToSeconds(currentTime + 1 / fps);
          break;
        case "back-5min":
          seekToSeconds(currentTime - snapshot.settings.minutesStep * 60);
          break;
        case "forward-5min":
          seekToSeconds(currentTime + snapshot.settings.minutesStep * 60);
          break;
        case "pause":
          if (playing) togglePlay();
          break;
        case "speed-down":
        case "speed-up": {
          const rates = [0.5, 0.75, 1, 1.25, 1.5, 2];
          const index = Math.max(0, rates.findIndex((value) => value >= rate));
          const nextRate =
            rates[
              action === "speed-down"
                ? Math.max(0, index - 1)
                : Math.min(rates.length - 1, index + 1)
            ] ?? 1;
          setRate(nextRate);
          if (nativeMode) void mediaSetRate(nextRate);
          else if (videoRef.current) videoRef.current.playbackRate = nextRate;
          notify(
            `${action === "speed-down" ? "Ralentizar" : "Acelerar"} · ${nextRate}×`,
          );
          break;
        }
        case "speed-normal": {
          setRate(1);
          if (nativeMode) void mediaSetRate(1);
          else if (videoRef.current) videoRef.current.playbackRate = 1;
          const hadLoop = loopIn !== undefined || loopOut !== undefined;
          setLoopIn(undefined);
          setLoopOut(undefined);
          notify(hadLoop ? "Velocidad normal · loop desactivado" : "Velocidad normal · 1×");
          break;
        }
        case "prev-take":
        case "next-take": {
          if (snapshot.takes.length === 0) return;
          const index = snapshot.takes.findIndex((take) => take.key === activeTake?.key);
          const delta = action === "prev-take" ? -1 : 1;
          const targetIndex =
            index < 0 ? 0 : Math.max(0, Math.min(snapshot.takes.length - 1, index + delta));
          const take = snapshot.takes[targetIndex];
          if (!take) return;
          onSelectTake(take.key);
          if (take.tc) seekToTc(take.tc);
          break;
        }
        case "waveform":
          setShowWaveform((value) => !value);
          break;
        case "follow-on":
          setAutoScroll(true);
          notify("Auto-scroll del guion activado");
          break;
        case "fullscreen": {
          const target = nativeMode ? canvasRef.current : videoRef.current;
          if (target?.requestFullscreen) void target.requestFullscreen();
          break;
        }
        case "source-propio":
          notify("Fuente de audio: propia");
          break;
        case "source-video":
          notify("Fuente de audio: vídeo");
          break;
        case "audio-left":
        case "audio-right":
        case "audio-left-mute":
        case "audio-right-mute":
        case "audio-left-solo":
        case "audio-right-solo": {
          if (!nativeMode) {
            notify("Solo / Mute por canal requiere el motor VLC nativo");
            break;
          }
          const wantsLeft = action.startsWith("audio-left");
          const isSolo = action.endsWith("-solo");
          const leftMute =
            wantsLeft && !isSolo
              ? !(nativeState?.leftMute ?? false)
              : nativeState?.leftMute ?? false;
          const rightMute =
            !wantsLeft && !isSolo
              ? !(nativeState?.rightMute ?? false)
              : nativeState?.rightMute ?? false;
          const leftSolo =
            wantsLeft && isSolo
              ? !(nativeState?.leftSolo ?? false)
              : nativeState?.leftSolo ?? false;
          const rightSolo =
            !wantsLeft && isSolo
              ? !(nativeState?.rightSolo ?? false)
              : nativeState?.rightSolo ?? false;
          void mediaSetChannelFlags(leftMute, rightMute, leftSolo, rightSolo).then((state) => {
            if (state) setNativeState(state);
          });
          break;
        }
        default:
          break;
      }
    };
    window.addEventListener("pauta:mr2-transport", onTransport);
    return () => window.removeEventListener("pauta:mr2-transport", onTransport);
  }, [
    activeTake?.key,
    captureTcIn,
    captureTcOut,
    currentTime,
    fps,
    loopIn,
    loopOut,
    muted,
    nativeMode,
    nativeState,
    notify,
    onSelectTake,
    playing,
    rate,
    seekToSeconds,
    seekToTc,
    setAutoScroll,
    setLoopIn,
    setLoopOut,
    setMuted,
    setNativeState,
    setRate,
    setVolume,
    snapshot.settings.minutesStep,
    snapshot.settings.secondsStep,
    snapshot.takes,
    togglePlay,
    videoRef,
    volume,
  ]);

  const markers = useMemo<WaveformMarker[]>(() => {
    const lastSeconds = Math.max(
      firstSeconds,
      ...snapshot.takes.map((take) => timecodeToSeconds(take.tc, tcOptions)),
    );
    const maxSeconds = duration || Math.max(1, lastSeconds - firstSeconds);
    return snapshot.takes.map((take) => {
      const seconds = Math.max(0, timecodeToSeconds(take.tc, tcOptions) - firstSeconds);
      const color = take.characters
        .map((character) => snapshot.characters.find((item) => item.character === character)?.color)
        .find(Boolean);
      return {
        key: take.key,
        position: Math.min(0.995, seconds / maxSeconds),
        color: color ?? "var(--pt-take)",
        label: `${take.key} · ${take.tc || "sin TC"} · ${take.characters.join(", ")}`,
        revision: take.state === "revision",
      };
    });
  }, [duration, firstSeconds, snapshot.characters, snapshot.takes, snapshot.dropFrame, snapshot.fps]);

  const handleTimeUpdate = () => {
    const video = videoRef.current;
    if (!video) return;
    setCurrentTime(video.currentTime);
    if (
      loopIn !== undefined &&
      loopOut !== undefined &&
      loopOut > loopIn &&
      duration > 0 &&
      video.currentTime / duration >= loopOut
    ) {
      video.currentTime = loopIn * duration;
    }
  };

  const handleLoadedMetadata = (video: HTMLVideoElement) => {
    const nextDuration = video.duration || 0;
    setDuration(nextDuration);
    video.volume = volume;
    video.muted = muted;
    video.playbackRate = rate;
    if (currentTime > 0) {
      video.currentTime = Math.min(currentTime, Math.max(0, nextDuration - 0.01));
    }
    if (playing) {
      void video.play().catch(() => undefined);
    }
  };

  const engine = nativeMode
    ? `VLC nativo${nativeState?.hasVideo ? " · vídeo" : " · audio"}`
    : mediaStatus?.available
      ? `${mediaStatus.engine} listo`
      : mediaStatus?.vlcRuntime
        ? "HTML5 · libVLC listo"
        : "HTML5 · WebAudio";

  const today = useMemo(() => new Date().toLocaleDateString("es-ES"), []);

  const rolls = useMemo(
    () => scriptText.split("\n").filter((line) => /^\s*ROLLO\s*#?\s*\d+/i.test(line)).length,
    [scriptText],
  );

  const mediaTime = useMemo(() => {
    const total = Math.max(0, currentTime);
    const hours = Math.floor(total / 3600);
    const minutes = Math.floor((total % 3600) / 60);
    const seconds = Math.floor(total % 60);
    const millis = Math.round((total - Math.floor(total)) * 1000);
    return `${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}:${String(seconds).padStart(
      2,
      "0",
    )}.${String(millis).padStart(3, "0")}`;
  }, [currentTime]);

  const missingTc = snapshot.counters.missingTc;

  const surface = (
    <div
      className={cx(
        "relative overflow-hidden bg-black",
        classic
          ? "h-full w-full"
          : cx(
              "rounded-md border border-line",
              showWaveform ? "aspect-video" : "min-h-[160px] flex-1",
            ),
      )}
    >
      {videoDetached ? (
        <div className="flex h-full w-full flex-col items-center justify-center gap-3 bg-[radial-gradient(circle_at_50%_40%,#1b2431,#05070a_70%)] text-center">
          <Icon name="panel" size={30} className="text-brass/80" />
          <div>
            <div className="font-mono text-[11px] uppercase tracking-[0.14em] text-ink-2">
              Vídeo en el segundo monitor
            </div>
            <div className="mt-1 text-[10px] text-ink-3">
              El control por teclado sigue activo en esta ventana.
            </div>
          </div>
          <button
            type="button"
            onClick={() => void attachVideo()}
            className="rounded border border-brass/50 bg-brass/10 px-2.5 py-1 font-mono text-[9px] uppercase tracking-[0.1em] text-brass hover:bg-brass/20"
          >
            Reacoplar vídeo
          </button>
        </div>
      ) : nativeMode ? (
        <canvas
          ref={canvasRef}
          width={nativeState?.width ?? 640}
          height={nativeState?.height ?? 360}
          className="h-full w-full bg-black object-contain"
          aria-label="Vídeo VLC"
        />
      ) : url ? (
        <video
          ref={videoRef}
          src={url}
          className="h-full w-full object-contain"
          onLoadedMetadata={(event) => handleLoadedMetadata(event.currentTarget)}
          onTimeUpdate={handleTimeUpdate}
          onPlay={() => setPlaying(true)}
          onPause={() => setPlaying(false)}
          onEnded={() => setPlaying(false)}
        />
      ) : (
        <button
          type="button"
          onClick={() => inputRef.current?.click()}
          className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-[radial-gradient(circle_at_50%_35%,#27303d_0%,#0b0d10_70%)] text-ink-3 transition-colors hover:text-ink-2"
        >
          <Icon name="film" size={classic ? 32 : 30} className="text-ink-3/70" />
          <span className="text-[10px] uppercase tracking-[0.18em]">
            Arrastra un vídeo o pulsa para cargar
          </span>
          <span className="font-mono text-[9px] text-ink-3/70">MP4 · MOV · MKV · WAV · AIFF</span>
          <span
            role="button"
            tabIndex={0}
            onClick={(event) => {
              event.stopPropagation();
              void openNative();
            }}
            onKeyDown={(event) => {
              if (event.key === "Enter") {
                event.stopPropagation();
                void openNative();
              }
            }}
            className="pointer-events-auto mt-1 rounded border border-brass/40 bg-brass/10 px-2 py-1 font-mono text-[9px] uppercase tracking-[0.12em] text-brass hover:bg-brass/20"
          >
            Abrir con VLC (todos los formatos)
          </span>
        </button>
      )}
      <input
        ref={inputRef}
        type="file"
        accept="video/*,audio/*"
        className="hidden"
        onChange={(event) => {
          const file = event.target.files?.[0];
          if (file) void openFile(file);
          event.target.value = "";
        }}
      />
      {classic && hasMedia ? (
        <div className="mr2-burn pointer-events-none absolute inset-0 select-none">
          <button
            type="button"
            onClick={openCalibration}
            title="Calibrar TC (Syncro / TC)"
            className="pointer-events-auto absolute left-[2.5%] top-[5%] cursor-pointer text-left text-[#f6e34b] hover:text-white focus-visible:outline-none"
          >
            <div className="font-mono text-[10px] font-bold">SMPTE</div>
            <div className="font-mono text-[clamp(12px,1.35vw,19px)] font-semibold">{currentTc}</div>
          </button>
          <div className="absolute left-1/2 top-[5%] w-[46%] -translate-x-1/2 text-center text-[#f6e34b]">
            <div className="truncate text-[clamp(13px,1.5vw,22px)] font-bold">{snapshot.title}</div>
            <div className="font-mono text-[9px] text-[#f6e34b]/85">{today}</div>
          </div>
          <div className="absolute right-[2.5%] top-[5%] text-right text-[#f6e34b]">
            <div className="font-mono text-[10px] font-bold">
              {activeTake ? `TAKE #${activeTake.key} · ${activeTake.tc || "sin TC"}` : "SIN TAKE"}
            </div>
            <div className="font-mono text-[clamp(10px,1.15vw,16px)] font-bold">MediaTime</div>
            <div className="font-mono text-[clamp(11px,1.2vw,17px)]">{mediaTime}</div>
          </div>
          <div className="absolute bottom-2 left-[2.5%] flex gap-1 font-mono text-[9px]">
            <span className="rounded-[2px] bg-black/70 px-1.5 py-0.5 text-[#f6e34b]">
              TC IN {loopInTc ?? "—"}
            </span>
            <span className="rounded-[2px] bg-black/70 px-1.5 py-0.5 text-[#8ec6ff]">
              TC OUT {loopOutTc ?? "—"}
            </span>
          </div>
        </div>
      ) : null}
      {!classic ? (
        <>
          <button
            type="button"
            onClick={openCalibration}
            title="Calibrar TC (Syncro / TC)"
            className="absolute left-2 top-2 rounded bg-black/65 px-1.5 py-0.5 font-mono text-[9px] text-white/85 hover:bg-black/85 hover:text-white"
          >
            {currentTc}
          </button>
          {activeTake ? (
            <div className="pointer-events-none absolute right-2 top-2 rounded bg-black/65 px-1.5 py-0.5 font-mono text-[9px] text-brass">
              TAKE #{activeTake.key}
            </div>
          ) : null}
        </>
      ) : null}
    </div>
  );

  return (
    <section
      className={cx(
        "flex h-full min-h-0 w-full flex-col overflow-hidden",
        classic ? "bg-black" : "bg-surface-1",
        className,
      )}
    >
      {classic ? (
        <div className="mr2-status relative flex h-12 shrink-0 items-center px-3">
          <div className="flex flex-col gap-1 text-[9px] font-semibold uppercase leading-none tracking-[0.08em]">
            <span
              className={
                saveState === "dirty"
                  ? "flex items-center gap-1.5 text-[#fb7185]"
                  : saveState === "saving"
                    ? "flex items-center gap-1.5 text-[#93c5fd]"
                    : "mr2-status-green flex items-center gap-1.5"
              }
            >
              <span className="h-1.5 w-1.5 rounded-full bg-current" />
              {saveState === "dirty" ? "NO GUARDADO" : saveState === "saving" ? "GUARDANDO" : "GUARDADO"}
            </span>
            <span
              className={
                missingTc > 0
                  ? "flex items-center gap-1.5 text-[#fbbf24]"
                  : "mr2-status-green flex items-center gap-1.5"
              }
            >
              <span className="h-1.5 w-1.5 rounded-full bg-current" />
              {missingTc > 0 ? `${missingTc} TC PENDIENTES` : "SINCRO OK"}
            </span>
          </div>
          <div className="pointer-events-none absolute left-1/2 top-1/2 flex -translate-x-1/2 -translate-y-1/2 flex-col items-center gap-0.5">
            <div className="flex items-baseline gap-2">
              <button
                type="button"
                onClick={openCalibration}
                title="Calibrar TC (Syncro / TC)"
                className="mr2-status-tc pointer-events-auto cursor-pointer text-[clamp(20px,2.1vw,32px)] font-bold tabular-nums transition-colors hover:text-[#bfdbfe] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3b82f6]"
              >
                {currentTc}
              </button>
              <FpsSelector
                fps={snapshot.fps}
                dropFrame={snapshot.dropFrame}
                onChange={setFps}
                variant="classic-chip"
                placement="down"
                className="pointer-events-auto"
              />
            </div>
            {hasMedia && tcOffsetSource === "none" ? (
              <span className="mr2-status-chip mr2-status-chip-accent">
                SIN TC EMBEBIDO · CALIBRAR
              </span>
            ) : tcOffsetSource === "embedded" ? (
              <span
                className="mr2-status-chip mr2-status-chip-auto"
                title={`Start TC embebido · offset ${tcOffsetFrames} frames`}
              >
                SINCRO AUTO (METADATOS) · {tcOffsetFrames >= 0 ? "+" : ""}
                {tcOffsetFrames} f
              </span>
            ) : tcOffsetSource === "manual" ? (
              <span className="mr2-status-chip">
                TC MANUAL · {tcOffsetFrames >= 0 ? "+" : ""}
                {tcOffsetFrames} f
              </span>
            ) : null}
          </div>
          <div className="ml-auto flex items-center gap-2">
            <button
              type="button"
              className={cx("mr2-status-wave", videoDetached && "is-on")}
              onClick={() => (videoDetached ? void attachVideo() : void detachVideo())}
              title={
                videoDetached
                  ? "Reacoplar el vídeo a la ventana principal"
                  : "Desacoplar el vídeo al segundo monitor"
              }
            >
              <Icon name="panel" size={11} />
              <span>{videoDetached ? "REACOPLAR" : "2.º MONITOR"}</span>
            </button>
            <button
              type="button"
              className={cx("mr2-status-wave", showWaveform && "is-on")}
              onClick={() => setShowWaveform((value) => !value)}
              title={showWaveform ? "Ocultar waveform (W)" : "Mostrar waveform (W)"}
              aria-pressed={showWaveform}
            >
              <Icon name="wave" size={11} />
              <span>WF</span>
            </button>
            <span className="mr2-status-chip">
              TAKE <b>{activeTake?.key ?? "—"}</b>
            </span>
            <span className="mr2-status-chip mr2-status-chip-accent">
              REST. <b>{snapshot.estadillo.totalPending}</b>
            </span>
            <span
              className={cx(
                "flex items-center gap-1.5 font-mono text-[9px] font-semibold uppercase tracking-[0.08em]",
                playing ? "text-[#4ade80]" : "text-[#718096]",
              )}
            >
              <Icon name={playing ? "play" : "pause"} size={10} />
              {playing ? "PLAY" : "PAUSA"}
            </span>
            <span className="flex items-end gap-[2px]" aria-hidden="true">
              {[6, 10, 8, 12, 7].map((height, index) => (
                <span
                  key={index}
                  className={playing ? "w-[2px] rounded-sm bg-[#4ade80]" : "w-[2px] rounded-sm bg-[#2b3442]"}
                  style={{ height }}
                />
              ))}
            </span>
          </div>
        </div>
      ) : (
        <div className="flex h-10 shrink-0 items-center gap-2 border-b border-line px-3">
          <Icon name="film" size={13} className="text-brass" />
          <span className="text-[11px] text-ink-2">Vídeo</span>
          <span className="min-w-0 truncate text-[10px] text-ink-3">
            {fileName || "Sin archivo"}
          </span>
          <FpsSelector
            fps={snapshot.fps}
            dropFrame={snapshot.dropFrame}
            onChange={setFps}
            variant="panel"
            placement="down"
            className="ml-auto"
          />
        </div>
      )}

      {classic ? (
        <div
          className="relative h-[14px] shrink-0 cursor-pointer bg-[#0d0d0d] px-[4px] py-[3px]"
          title="Clic para desplazar el vídeo"
          onClick={(event) => {
            const rect = event.currentTarget.getBoundingClientRect();
            if (duration > 0 && rect.width > 0) {
              seekToSeconds(((event.clientX - rect.left) / rect.width) * duration);
            }
          }}
        >
          <div className="mr2-meter relative h-[8px] w-full rounded-[1px]">
            <span className="mr2-meter-thumb" style={{ left: `${(progress * 100).toFixed(2)}%` }} />
          </div>
        </div>
      ) : null}

      <div
        ref={classicVideoAreaRef}
        className={cx(
          classic
            ? "relative min-h-0 flex-1 overflow-hidden bg-black"
            : cx("p-3 pb-2", !showWaveform ? "flex min-h-0 flex-1 flex-col" : ""),
        )}
        onDragOver={(event) => event.preventDefault()}
        onDrop={(event) => {
          event.preventDefault();
          const file = event.dataTransfer.files[0];
          if (file) void openFile(file);
        }}
      >
        {surface}
      </div>

      {classic ? (
        <>
          <div
            className={cx("mr2-wave-shell", showWaveform ? "is-open" : "is-closed")}
            aria-hidden={!showWaveform}
          >
            <div className="mr2-wave-inner">
              <div
                role="separator"
                aria-orientation="horizontal"
                aria-label="Ajustar altura de la waveform"
                aria-valuemin={40}
                aria-valuemax={480}
                aria-valuenow={Math.round(classicWaveformHeight)}
                tabIndex={showWaveform ? 0 : -1}
                title="Arrastra para ajustar la waveform · doble clic para 54 px"
                onPointerDown={startClassicWaveformResize}
                onDoubleClick={() => setClassicWaveformHeight(54)}
                onKeyDown={(event) => {
                  if (event.key === "ArrowUp") {
                    event.preventDefault();
                    setClassicWaveformHeight((value) => clamp(value + 12, 40, 480));
                  }
                  if (event.key === "ArrowDown") {
                    event.preventDefault();
                    setClassicWaveformHeight((value) => clamp(value - 12, 40, 480));
                  }
                }}
                className="group relative z-20 flex h-3 w-full shrink-0 cursor-row-resize items-center justify-center bg-[#0b0e14] focus-visible:outline-none"
              >
                <span className="h-px w-full bg-[#2a3240] transition-colors group-hover:bg-[#3b82f6] group-focus-visible:bg-[#3b82f6]" />
                <span className="absolute h-1 w-12 rounded-full bg-[#3a4352] opacity-70 transition-colors group-hover:bg-[#3b82f6] group-hover:opacity-100 group-focus-visible:bg-[#3b82f6] group-focus-visible:opacity-100" />
              </div>
              <div data-theme="dark" className="mr2-wave-panel shrink-0">
                <div className="mb-1 flex items-center justify-between">
                  <span className="font-mono text-[8px] font-semibold uppercase tracking-[0.14em] text-[#8b98ab]">
                    Waveform {decoding ? "· calculando…" : ""}
                  </span>
                  <span className="font-mono text-[8px] tabular-nums text-[#5f6c80]">
                    {peaks.length ? `${peaks.length} peaks` : nativeMode ? "sin peaks" : url ? "sin peaks" : "—"}
                  </span>
                </div>
                <Waveform
                  peaks={peaks}
                  progress={progress}
                  loopIn={loopIn}
                  loopOut={loopOut}
                  markers={markers}
                  height={classicWaveformHeight}
                  onSeek={(position) => {
                    seekToSeconds(position * duration);
                  }}
                  onSelectMarker={(key) => onSelectTake(key)}
                />
              </div>
            </div>
          </div>

          <ClassicConsole
            counters={snapshot.counters}
            rolls={rolls}
            fps={snapshot.fps}
            onFpsChange={setFps}
            rate={rate}
            onRateChange={(value) => {
              setRate(value);
              if (nativeMode) void mediaSetRate(value);
              else if (videoRef.current) videoRef.current.playbackRate = value;
              notify(`Velocidad ${value}×`);
            }}
            audioMode={audioMode}
            onAudioMode={applyAudioMode}
            takeMode={takeMode}
            shortTcMinutes={shortTcMinutes}
            onToggleShortTc={onToggleShortTc}
            secondsStep={snapshot.settings.secondsStep}
            slots={snapshot.settings.slots}
            tcOffsetFrames={tcOffsetFrames}
            tcOffsetSource={tcOffsetSource}
            hasMedia={hasMedia}
            audio={{
              leftMute: nativeState?.leftMute ?? false,
              rightMute: nativeState?.rightMute ?? false,
              leftSolo: nativeState?.leftSolo ?? false,
              rightSolo: nativeState?.rightSolo ?? false,
            }}
            onCalibrate={openCalibration}
            onMacro={(id) => window.dispatchEvent(new CustomEvent("pauta:macro", { detail: id }))}
            onNotify={notify}
            onRefresh={refresh}
            onSync={() => window.dispatchEvent(new Event("pauta:repautar"))}
            onNavigate={(view) => onNavigate?.(view)}
          />
        </>
      ) : (
        <>
          <div className="flex items-center gap-1 px-3 pb-2">
            <button
              type="button"
              className="pt-button px-1.5 py-1"
              title="−5 s"
              onClick={() => seekToSeconds(currentTime - 5)}
            >
              <Icon name="back" size={13} />
            </button>
            <button
              type="button"
              className="pt-button-primary px-2 py-1"
              title="Reproducir / pausa (2)"
              onClick={togglePlay}
            >
              <Icon name={playing ? "pause" : "play"} size={14} />
            </button>
            <button
              type="button"
              className="pt-button px-1.5 py-1"
              title="+5 s"
              onClick={() => seekToSeconds(currentTime + 5)}
            >
              <Icon name="forward" size={13} />
            </button>
            <input
              value={tcDraft}
              onChange={(event) => setTcDraft(event.target.value)}
              onBlur={commitTc}
              onKeyDown={(event) => {
                if (event.key === "Enter") {
                  event.preventDefault();
                  commitTc();
                  event.currentTarget.blur();
                }
                if (event.key === "Escape") {
                  setTcDraft(currentTc);
                  event.currentTarget.blur();
                }
              }}
              onFocus={(event) => event.currentTarget.select()}
              title="Escribe cualquier TC (HH:MM:SS:FF) y pulsa Enter"
              aria-label="Timecode de destino"
              className="ml-1 w-[104px] rounded border border-transparent bg-transparent px-1 py-0.5 font-mono text-[11px] tabular-nums text-ink hover:border-line focus:border-brass/60 focus:outline-none"
            />
            <span className="min-w-0 truncate text-[9px] text-ink-3">
              {nativeMode ? "VLC" : fileName ? "vídeo cargado" : "sin vídeo"}
            </span>
            <button
              type="button"
              className="rounded border border-line px-1.5 py-0.5 text-[9px] text-ink-3 hover:border-brass/50 hover:text-brass"
              onClick={() => void openNative()}
              title="Abrir vídeo con el motor nativo libVLC"
            >
              VLC
            </button>
            <button
              type="button"
              className={[
                "rounded border px-1.5 py-0.5 text-[9px]",
                videoDetached
                  ? "border-brass/50 bg-brass/10 text-brass"
                  : "border-line text-ink-3 hover:border-brass/50 hover:text-brass",
              ].join(" ")}
              onClick={() => (videoDetached ? void attachVideo() : void detachVideo())}
              title={
                videoDetached
                  ? "Reacoplar el vídeo a esta ventana"
                  : "Desacoplar el vídeo al segundo monitor"
              }
            >
              {videoDetached ? "Reacoplar" : "2.º monitor"}
            </button>
            <span className="ml-auto pt-kbd">2</span>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 px-3 pb-2 text-[10px] text-ink-3">
            <button
              type="button"
              className={[
                "rounded border px-1.5 py-0.5",
                loopIn !== undefined ? "border-brass/40 bg-brass/10 text-brass" : "border-line",
              ].join(" ")}
              onClick={() => setLoopIn(progress)}
              title="Marcar loop IN (7)"
            >
              7 IN
            </button>
            <button
              type="button"
              className={[
                "rounded border px-1.5 py-0.5",
                loopOut !== undefined ? "border-brass/40 bg-brass/10 text-brass" : "border-line",
              ].join(" ")}
              onClick={() => setLoopOut(progress)}
              title="Marcar loop OUT (9)"
            >
              9 OUT
            </button>
            <button
              type="button"
              className="rounded border border-line px-1.5 py-0.5"
              onClick={() => {
                setLoopIn(undefined);
                setLoopOut(undefined);
              }}
              title="Salir del loop (8)"
            >
              8 off
            </button>
            <button
              type="button"
              className={[
                "rounded border px-1.5 py-0.5",
                autoScroll ? "border-success/40 bg-success/10 text-success" : "border-line",
              ].join(" ")}
              onClick={() => setAutoScroll(!autoScroll)}
              title="El guion sigue al vídeo y resalta el take activo"
            >
              Auto-seguir TC
            </button>
            <button
              type="button"
              className={[
                "rounded border px-1.5 py-0.5",
                tcOffsetSource === "none"
                  ? "border-warning/50 bg-warning/10 text-warning"
                  : "border-brass/40 bg-brass/10 text-brass",
              ].join(" ")}
              onClick={openCalibration}
              title="Calibrar el TC mostrado al quemado en imagen (Syncro / TC)"
            >
              Syncro / TC
            </button>
            {hasMedia && tcOffsetSource === "none" ? (
              <span className="rounded border border-warning/40 px-1 py-0.5 font-mono text-[8px] uppercase tracking-[0.08em] text-warning">
                SIN TC EMBEBIDO · CALIBRAR
              </span>
            ) : tcOffsetSource === "embedded" ? (
              <span
                className="rounded border border-success/40 bg-success/10 px-1 py-0.5 font-mono text-[8px] uppercase tracking-[0.06em] text-success"
                title={`Start TC embebido · offset ${tcOffsetFrames} frames`}
              >
                SINCRO AUTO (METADATOS)
              </span>
            ) : tcOffsetSource === "manual" ? (
              <span
                className="rounded border border-line px-1 py-0.5 font-mono text-[8px] text-ink-3"
                title={`Offset ${tcOffsetFrames} frames · manual`}
              >
                TC MANUAL {tcOffsetFrames >= 0 ? "+" : ""}
                {tcOffsetFrames} f
              </span>
            ) : null}
            <button
              type="button"
              className={[
                "rounded border px-1.5 py-0.5",
                showWaveform ? "border-brass/40 bg-brass/10 text-brass" : "border-line text-ink-3",
              ].join(" ")}
              onClick={() => setShowWaveform((value) => !value)}
              title={showWaveform ? "Ocultar waveform y agrandar el vídeo (W)" : "Mostrar waveform (W)"}
              aria-pressed={showWaveform}
            >
              {showWaveform ? "Ocultar onda" : "Mostrar onda"}
            </button>
            <span className="ml-auto font-mono uppercase tracking-[0.12em]">{engine}</span>
          </div>

          {nativeMode ? (
            <div className="mx-3 mb-2 flex flex-wrap items-center gap-1.5 rounded-md border border-line bg-surface-2 px-2 py-1.5 text-[9px] text-ink-3">
              <span className="pt-label">VLC</span>
              <select
                className="pt-field h-6 text-[9px]"
                value={audioTracks.find((track) => track.selected)?.id ?? -1}
                onChange={(event) => {
                  const id = Number(event.target.value);
                  void mediaSetAudioTrack(id).then((state) => {
                    if (state) setNativeState(state);
                    void mediaAudioTracks().then((tracks) => setAudioTracks(tracks ?? []));
                  });
                }}
                aria-label="Pista de audio"
              >
                {audioTracks.length === 0 ? <option value={-1}>Sin pistas</option> : null}
                {audioTracks.map((track) => (
                  <option key={track.id} value={track.id}>
                    {track.name || `Pista ${track.id}`}
                  </option>
                ))}
              </select>
              {[
                ["A1", "left", nativeState?.leftMute ?? false, nativeState?.leftSolo ?? false],
                ["A2", "right", nativeState?.rightMute ?? false, nativeState?.rightSolo ?? false],
              ].map(([label, side, isMuted, solo]) => (
                <span
                  key={String(label)}
                  className="flex items-center gap-0.5 rounded border border-line px-1 py-0.5"
                >
                  <span className="font-mono text-[8px] text-ink-3">{label}</span>
                  <button
                    type="button"
                    title={`Mute ${label === "A1" ? "izquierdo" : "derecho"}`}
                    aria-pressed={Boolean(isMuted)}
                    onClick={() => {
                      const leftMute = side === "left" ? !isMuted : nativeState?.leftMute ?? false;
                      const rightMute = side === "right" ? !isMuted : nativeState?.rightMute ?? false;
                      void mediaSetChannelFlags(
                        leftMute,
                        rightMute,
                        nativeState?.leftSolo ?? false,
                        nativeState?.rightSolo ?? false,
                      ).then((state) => {
                        if (state) setNativeState(state);
                      });
                    }}
                    className={[
                      "rounded px-1 font-mono text-[8px]",
                      isMuted ? "bg-warning/20 text-warning" : "text-ink-3 hover:text-ink-2",
                    ].join(" ")}
                  >
                    M
                  </button>
                  <button
                    type="button"
                    title={`Solo ${label === "A1" ? "izquierdo" : "derecho"}`}
                    aria-pressed={Boolean(solo)}
                    onClick={() => {
                      const leftSolo = side === "left" ? !solo : nativeState?.leftSolo ?? false;
                      const rightSolo = side === "right" ? !solo : nativeState?.rightSolo ?? false;
                      void mediaSetChannelFlags(
                        nativeState?.leftMute ?? false,
                        nativeState?.rightMute ?? false,
                        leftSolo,
                        rightSolo,
                      ).then((state) => {
                        if (state) setNativeState(state);
                      });
                    }}
                    className={[
                      "rounded px-1 font-mono text-[8px]",
                      solo ? "bg-success/20 text-success" : "text-ink-3 hover:text-ink-2",
                    ].join(" ")}
                  >
                    S
                  </button>
                </span>
              ))}
              <span className="ml-auto font-mono text-[8px]">
                {nativeState?.width}×{nativeState?.height} · {nativeState?.frames ?? 0} frames
              </span>
            </div>
          ) : null}

          {showWaveform ? (
            <div className="mx-3 rounded-md border border-line bg-surface-2 p-2">
              <div className="mb-1.5 flex items-center justify-between">
                <span className="pt-label">Waveform {decoding ? "· calculando…" : ""}</span>
                <span className="font-mono text-[9px] text-ink-3">
                  {peaks.length
                    ? `${peaks.length} peaks`
                    : nativeMode
                      ? decoding
                        ? "calculando…"
                        : "sin peaks"
                      : url
                        ? "sin peaks"
                        : "—"}
                </span>
              </div>
              <Waveform
                peaks={peaks}
                progress={progress}
                loopIn={loopIn}
                loopOut={loopOut}
                markers={markers}
                height={92}
                onSeek={(position) => {
                  seekToSeconds(position * duration);
                }}
                onSelectMarker={(key) => onSelectTake(key)}
              />
              <div className="mt-1 flex justify-between font-mono text-[8px] text-ink-3">
                <span>{secondsToTimecode(firstSeconds, tcOptions)}</span>
                <span>{duration ? secondsToTimecode(firstSeconds + duration, tcOptions) : currentTc}</span>
              </div>
            </div>
          ) : null}

          <div className="mt-3 flex items-center gap-2 px-3">
            <select
              value={rate}
              onChange={(event) => {
                const value = Number(event.target.value);
                setRate(value);
                if (nativeMode) void mediaSetRate(value);
                else if (videoRef.current) videoRef.current.playbackRate = value;
              }}
              className="pt-field h-7 flex-1 text-[10px]"
              aria-label="Velocidad de reproducción"
            >
              {[0.5, 0.75, 1, 1.25, 1.5, 2].map((value) => (
                <option key={value} value={value}>
                  {value}×
                </option>
              ))}
            </select>
            <button
              type="button"
              className="pt-button h-7 px-2"
              onClick={() => {
                const next = !muted;
                setMuted(next);
                if (nativeMode) void mediaSetMute(next);
                else if (videoRef.current) videoRef.current.muted = next;
              }}
              title={muted ? "Activar audio" : "Silenciar"}
            >
              {muted ? "Mute" : "Audio"}
            </button>
            <input
              type="range"
              min={0}
              max={1}
              step={0.01}
              value={volume}
              className="w-16 accent-[var(--pt-accent)]"
              onChange={(event) => {
                const value = Number(event.target.value);
                setVolume(value);
                if (nativeMode) void mediaSetVolume(Math.round(value * 100));
                else if (videoRef.current) videoRef.current.volume = value;
              }}
              aria-label="Volumen"
            />
          </div>

          <div
            className={cx(
              "mt-3 space-y-1.5 overflow-y-auto px-3 pb-3 text-[10px]",
              showWaveform ? "flex-1" : "max-h-[220px] shrink-0",
            )}
          >
            <div className="flex justify-between border-b border-line/70 py-1">
              <span className="text-ink-3">Take activo</span>
              <span className="font-mono text-brass">
                {activeTake ? `${activeTake.key} · ${activeTake.state}` : "—"}
              </span>
            </div>
            <div className="flex justify-between border-b border-line/70 py-1">
              <span className="text-ink-3">Personajes</span>
              <span className="truncate pl-3 text-ink-2">
                {activeTake?.characters.join(" · ") || "—"}
              </span>
            </div>
            <div className="flex justify-between border-b border-line/70 py-1">
              <span className="text-ink-3">TC take</span>
              <span className="font-mono text-ink-2">{activeTake?.tc || "sin TC"}</span>
            </div>
            <div className="flex justify-between border-b border-line/70 py-1">
              <span className="text-ink-3">Frame actual</span>
              <span className="font-mono text-ink-2">{currentFrame.toLocaleString("es-ES")}</span>
            </div>
            <div className="flex justify-between border-b border-line/70 py-1">
              <span className="text-ink-3">Duración</span>
              <span className="font-mono text-ink-2">
                {duration ? secondsToTimecode(duration, { fps, dropFrame: false }).slice(3) : "—"}
              </span>
            </div>
            <div className="flex justify-between border-b border-line/70 py-1">
              <span className="text-ink-3">Loop</span>
              <span className="text-ink-3">
                {loopIn !== undefined && loopOut !== undefined
                  ? `${Math.round(loopIn * 100)}% → ${Math.round(loopOut * 100)}%`
                  : "libre"}
              </span>
            </div>
            <div className="flex justify-between py-1">
              <span className="text-ink-3">TC actual</span>
              <span className="font-mono text-ink-2">{currentTc}</span>
            </div>
            <div className="rounded border border-line bg-surface-2 px-2 py-1.5 leading-relaxed text-ink-3">
              Clic en el guion o en la waveform para hacer seek. <span className="text-ink-2">7 / 9 / 8</span>{" "}
              marcan loop; <span className="text-ink-2">F11</span> lleva el vídeo al TC del guion.
            </div>
            <div className="flex justify-between border-t border-line pt-2">
              <span className="text-ink-3">Motor</span>
              <span className="font-mono text-ink-3">{engine}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-ink-3">TC proyecto</span>
              <span className="font-mono text-ink-2">
                {formatTimecode(parseTimecode(currentTc, tcOptions), tcOptions)}
              </span>
            </div>
            <button
              type="button"
              className="pt-button mt-2 w-full justify-center"
              onClick={() => {
                const target = nativeMode ? canvasRef.current : videoRef.current;
                if (target?.requestFullscreen) void target.requestFullscreen();
              }}
            >
              Pantalla completa
            </button>
            <input
              type="range"
              min={0}
              max={Math.max(1, duration || 1)}
              step={0.01}
              value={currentTime}
              className="w-full accent-[var(--pt-accent)]"
              onChange={(event) => seekToSeconds(Number(event.target.value))}
              aria-label="Posición del vídeo"
            />
            <div className="text-center font-mono text-[9px] text-ink-3">
              {activeTake?.tc ? `TAKE ${activeTake.key} · ${activeTake.tc}` : currentTc}
            </div>
          </div>
        </>
      )}

      <TimecodeCalibrationDialog
        open={calibrationOpen}
        currentTc={currentTc}
        videoFrame={videoFrame}
        fps={snapshot.fps}
        dropFrame={snapshot.dropFrame}
        offsetFrames={tcOffsetFrames}
        source={tcOffsetSource}
        onConfirm={confirmCalibration}
        onClose={() => setCalibrationOpen(false)}
      />
    </section>
  );
}
