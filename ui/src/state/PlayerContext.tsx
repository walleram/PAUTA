import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type MutableRefObject,
  type ReactNode,
} from "react";
import { clamp } from "../lib/format";
import {
  isTauri,
  mediaAudioTracks,
  mediaClose,
  mediaOpen,
  mediaPeaks,
  mediaPickFile,
  mediaPlayPause,
  mediaProbeTimecode,
  mediaSeekTime,
  mediaState,
  type AudioTrackDto,
  type MediaStateDto,
} from "../lib/ipc";
import {
  framesToSeconds,
  framesToTimecode,
  fpsValue,
  secondsToFrames,
  timecodeToFrames,
} from "../lib/timecode";
import { useStudio } from "./StudioContext";

/**
 * Tauri expone la ruta del archivo en algunas versiones/plataformas a través
 * de `File.path`. Si no está disponible (navegador o webview estándar), la
 * detección de Start TC se resuelve con la calibración manual.
 */
function resolveFilePath(file: File): string {
  const legacy = (file as File & { path?: string }).path;
  return typeof legacy === "string" ? legacy : "";
}

async function computePeaks(file: File, bars = 220): Promise<number[] | null> {
  try {
    // Evita decodificar en memoria archivos de varios GB: en ese caso el
    // sidecar FFmpeg de F4 será el encargado de calcular los peaks.
    if (file.size > 650 * 1024 * 1024) return null;
    const AudioCtor = window.AudioContext;
    if (!AudioCtor) return null;
    const context = new AudioCtor();
    const buffer = await file.arrayBuffer();
    const decoded = await context.decodeAudioData(buffer.slice(0));
    const channel = decoded.getChannelData(0);
    const bucket = Math.max(1, Math.floor(channel.length / bars));
    const peaks: number[] = [];
    for (let index = 0; index < bars; index += 1) {
      let max = 0;
      const start = index * bucket;
      for (let cursor = start; cursor < Math.min(channel.length, start + bucket); cursor += 1) {
        const value = Math.abs(channel[cursor] ?? 0);
        if (value > max) max = value;
      }
      peaks.push(Math.max(0.04, Math.min(1, max * 1.8)));
    }
    await context.close();
    return peaks;
  } catch (error) {
    console.warn("[PAU◉TA] no se pudo calcular la waveform", error);
    return null;
  }
}

export interface PlayerContextValue {
  /** Archivo de vídeo cargado (nombre visible o ruta del motor nativo). */
  videoPath: string;
  fileName: string;
  url: string | null;
  nativeMode: boolean;
  nativePath: string;
  duration: number;
  currentTime: number;
  currentTimecode: string;
  /** Frame absoluto de película: `tcOffsetFrames + frame del archivo`. */
  currentFrame: number;
  /** Frame relativo al inicio del archivo (MediaTime), sin offset. */
  videoFrame: number;
  /** Offset de TC aplicado (Start TC embebido o calibración manual). */
  tcOffsetFrames: number;
  tcOffsetSource: "none" | "embedded" | "manual";
  /** Offset de TC expresado en segundos reales (base de la waveform). */
  firstSeconds: number;
  playing: boolean;
  muted: boolean;
  volume: number;
  rate: number;
  loopIn: number | undefined;
  loopOut: number | undefined;
  peaks: number[];
  decoding: boolean;
  nativeState: MediaStateDto | null;
  audioTracks: AudioTrackDto[];
  followCursor: boolean;
  autoScroll: boolean;
  hasMedia: boolean;
  videoRef: MutableRefObject<HTMLVideoElement | null>;
  openFile: (file: File) => Promise<void>;
  openNative: (path?: string) => Promise<boolean>;
  close: () => Promise<void>;
  seekSeconds: (seconds: number) => boolean;
  seekToTc: (tc: string) => boolean;
  /** Calibra el TC mostrado al `targetTc` sin mover el fotograma del vídeo. */
  calibrateToTimecode: (targetTc: string) => boolean;
  togglePlay: () => void;
  setCurrentTime: (seconds: number) => void;
  setDuration: (seconds: number) => void;
  setPlaying: (playing: boolean) => void;
  setMuted: (muted: boolean) => void;
  setVolume: (volume: number) => void;
  setRate: (rate: number) => void;
  setLoopIn: (position: number | undefined) => void;
  setLoopOut: (position: number | undefined) => void;
  setPeaks: (peaks: number[]) => void;
  setDecoding: (decoding: boolean) => void;
  setNativeState: (state: MediaStateDto | null) => void;
  setAudioTracks: (tracks: AudioTrackDto[]) => void;
  setFollowCursor: (value: boolean) => void;
  setAutoScroll: (value: boolean) => void;
}

const PlayerContext = createContext<PlayerContextValue | null>(null);

function initialFollowCursor(): boolean {
  if (typeof localStorage === "undefined") return true;
  return localStorage.getItem("pauta.followCursor.v2") !== "false";
}

function initialAutoScroll(): boolean {
  if (typeof localStorage === "undefined") return true;
  return localStorage.getItem("pauta.autoScroll.v2") !== "false";
}

export function PlayerProvider({ children }: { children: ReactNode }) {
  const {
    snapshot,
    notify,
    tcOffsetFrames,
    tcOffsetSource,
    applyDetectedTimecode,
    setTimecodeOffset,
  } = useStudio();
  const [fileName, setFileName] = useState("");
  const [url, setUrlState] = useState<string | null>(null);
  const [nativeMode, setNativeModeState] = useState(false);
  const [nativePath, setNativePath] = useState("");
  const [duration, setDuration] = useState(0);
  const [currentTime, setCurrentTime] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [muted, setMuted] = useState(false);
  const [volume, setVolume] = useState(0.85);
  const [rate, setRate] = useState(1);
  const [loopIn, setLoopIn] = useState<number | undefined>();
  const [loopOut, setLoopOut] = useState<number | undefined>();
  const [peaks, setPeaks] = useState<number[]>([]);
  const [decoding, setDecoding] = useState(false);
  const [nativeState, setNativeState] = useState<MediaStateDto | null>(null);
  const [audioTracks, setAudioTracks] = useState<AudioTrackDto[]>([]);
  const [followCursor, setFollowCursorState] = useState(initialFollowCursor);
  const [autoScroll, setAutoScrollState] = useState(initialAutoScroll);
  const videoRef = useRef<HTMLVideoElement | null>(null);

  const tcOptions = useMemo(
    () => ({ fps: fpsValue(snapshot.fps), dropFrame: snapshot.dropFrame }),
    [snapshot.fps, snapshot.dropFrame],
  );

  // Refs sincronizadas: las acciones del reproductor sobreviven al cambio de
  // vista/layout sin depender del render actual.
  const urlRef = useRef<string | null>(null);
  const nativeRef = useRef(false);
  const durationRef = useRef(0);
  const loopRef = useRef<{ in: number | undefined; out: number | undefined }>({
    in: undefined,
    out: undefined,
  });
  const snapshotRef = useRef(snapshot);
  snapshotRef.current = snapshot;

  const setNativeMode = useCallback((value: boolean) => {
    nativeRef.current = value;
    setNativeModeState(value);
  }, []);

  const installUrl = useCallback((next: string | null) => {
    if (urlRef.current && urlRef.current !== next) {
      URL.revokeObjectURL(urlRef.current);
    }
    urlRef.current = next;
    setUrlState(next);
  }, []);

  useEffect(() => {
    durationRef.current = duration;
  }, [duration]);

  useEffect(() => {
    loopRef.current = { in: loopIn, out: loopOut };
  }, [loopIn, loopOut]);

  useEffect(() => {
    localStorage.setItem("pauta.followCursor.v2", String(followCursor));
  }, [followCursor]);

  useEffect(() => {
    localStorage.setItem("pauta.autoScroll.v2", String(autoScroll));
  }, [autoScroll]);

  useEffect(
    () => () => {
      if (urlRef.current) URL.revokeObjectURL(urlRef.current);
    },
    [],
  );

  /**
   * Pregunta a Rust por el Start TC del contenedor y lo aplica al proyecto.
   * `ffprobe` cubre MOV/MP4/MXF; la pista `tmcd` se lee nativamente como
   * respaldo. Sin metadato se deja el offset a 0 y la UI muestra «CALIBRAR».
   */
  const detectStartTc = useCallback(
    async (path: string) => {
      if (!path) {
        applyDetectedTimecode("", null);
        return;
      }
      const probe = await mediaProbeTimecode(path);
      if (!probe || (probe.timecode === null && probe.frames === null)) {
        applyDetectedTimecode(path, null);
        notify("SIN TC EMBEBIDO · CALIBRAR con Syncro / TC");
        return;
      }
      const options = {
        fps: fpsValue(snapshotRef.current.fps),
        dropFrame: probe.dropFrame || snapshotRef.current.dropFrame,
      };
      let frames =
        probe.frames !== null
          ? probe.frames
          : timecodeToFrames(probe.timecode ?? undefined, options);
      // La pista `tmcd` guarda frames en su propio framerate. Si el proyecto
      // trabaja a otro nominal, se conserva el tiempo real del Start TC.
      const sourceFps = probe.frameRate ?? options.fps;
      if (
        probe.frames !== null &&
        sourceFps > 0 &&
        Math.abs(sourceFps - options.fps) > 0.01
      ) {
        frames = Math.round((frames / sourceFps) * options.fps);
      }
      applyDetectedTimecode(path, frames);
      notify(
        `Start TC detectado: ${probe.timecode ?? framesToTimecode(frames, options)} · offset aplicado`,
      );
    },
    [applyDetectedTimecode, notify],
  );

  const openFile = useCallback(
    async (file: File) => {
      if (nativeRef.current) {
        await mediaClose();
        setNativeMode(false);
        setNativeState(null);
        setNativePath("");
      }
      const nextUrl = URL.createObjectURL(file);
      installUrl(nextUrl);
      setFileName(file.name);
      setNativePath("");
      setDuration(0);
      setCurrentTime(0);
      setPlaying(false);
      setLoopIn(undefined);
      setLoopOut(undefined);
      setPeaks([]);
      setDecoding(true);
      const path = resolveFilePath(file);
      if (path) {
        void detectStartTc(path);
      } else {
        applyDetectedTimecode("", null);
      }
      const nextPeaks = await computePeaks(file);
      setPeaks(nextPeaks ?? []);
      setDecoding(false);
      notify(
        nextPeaks
          ? `Vídeo cargado: ${file.name} · waveform calculada`
          : `Vídeo cargado: ${file.name} · peaks no disponibles`,
      );
    },
    [applyDetectedTimecode, detectStartTc, installUrl, notify, setNativeMode],
  );

  const applyNativeState = useCallback((state: MediaStateDto) => {
    setNativeState(state);
    setDuration(state.lengthMs / 1000);
    setCurrentTime(Math.max(0, state.timeMs) / 1000);
    setPlaying(state.playing);
    setMuted(state.muted);
    setVolume(clamp(state.volume / 100, 0, 1));
    if (state.rate > 0) setRate(state.rate);
  }, []);

  const openNative = useCallback(
    async (explicitPath?: string) => {
      if (!isTauri) {
        notify("El motor VLC se ejecuta en la app de escritorio");
        return false;
      }
      const path = explicitPath ?? (await mediaPickFile());
      if (!path) return false;
      const state = await mediaOpen(path);
      if (!state || !state.open) {
        notify("No se pudo abrir el vídeo con libVLC; revisa la instalación de VLC");
        return false;
      }
      installUrl(null);
      setNativeMode(true);
      setNativePath(path);
      setFileName(path.split(/[\\/]/).pop() || path);
      applyNativeState(state);
      setLoopIn(undefined);
      setLoopOut(undefined);
      setPeaks([]);
      setDecoding(true);
      void mediaPeaks(path).then((result) => {
        setDecoding(false);
        if (result?.peaks.length) {
          setPeaks(result.peaks);
        } else {
          notify("Waveform no disponible para este archivo");
        }
      });
      void mediaAudioTracks().then((tracks) => setAudioTracks(tracks ?? []));
      void detectStartTc(path);
      notify(`Vídeo abierto con VLC: ${path.split(/[\\/]/).pop() || path}`);
      return true;
    },
    [applyNativeState, detectStartTc, installUrl, notify, setNativeMode],
  );

  const close = useCallback(async () => {
    if (nativeRef.current) {
      await mediaClose();
    }
    installUrl(null);
    setNativeMode(false);
    setNativeState(null);
    setNativePath("");
    setFileName("");
    setDuration(0);
    setCurrentTime(0);
    setPlaying(false);
    setLoopIn(undefined);
    setLoopOut(undefined);
    setPeaks([]);
    setAudioTracks([]);
    setDecoding(false);
  }, [installUrl, setNativeMode]);

  // El motor libVLC vive en Rust: aunque se desmonte la vista, el vídeo sigue
  // abierto y este sondeo mantiene el estado raíz actualizado al volver.
  useEffect(() => {
    if (!nativeMode) return;
    let cancelled = false;
    const tick = () => {
      void mediaState().then((state) => {
        if (cancelled) return;
        if (!state?.open) {
          setNativeMode(false);
          setNativeState(null);
          setPlaying(false);
          return;
        }
        applyNativeState(state);
        const loop = loopRef.current;
        if (
          loop.in !== undefined &&
          loop.out !== undefined &&
          loop.out > loop.in &&
          state.lengthMs > 0 &&
          state.position >= loop.out
        ) {
          void mediaSeekTime(Math.round(loop.in * state.lengthMs));
        }
      });
    };
    tick();
    const timer = window.setInterval(tick, 100);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [applyNativeState, nativeMode, setNativeMode]);

  useEffect(() => {
    if (!nativeMode) return;
    let cancelled = false;
    const tick = () => {
      void mediaAudioTracks().then((tracks) => {
        if (!cancelled && tracks) setAudioTracks(tracks);
      });
    };
    tick();
    const timer = window.setInterval(tick, 1_500);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [nativeMode]);

  const seekSeconds = useCallback((seconds: number) => {
    const hasUrl = Boolean(urlRef.current);
    if (!nativeRef.current && !hasUrl) return false;
    const limit = durationRef.current > 0 ? durationRef.current : Number.POSITIVE_INFINITY;
    const target = clamp(seconds, 0, limit);
    if (nativeRef.current) {
      void mediaSeekTime(Math.round(target * 1000));
    } else if (videoRef.current) {
      videoRef.current.currentTime = target;
    }
    setCurrentTime(target);
    // Cualquier seek (timeline, take, macro) reactiva el autoscroll del guion.
    window.dispatchEvent(new Event("pauta:video-seek"));
    return true;
  }, []);

  const seekToTc = useCallback(
    (tc: string) => {
      const current = snapshotRef.current;
      const options = { fps: fpsValue(current.fps), dropFrame: current.dropFrame };
      const targetFrame = timecodeToFrames(tc, options);
      const targetVideoFrame = targetFrame - tcOffsetFrames;
      return seekSeconds(framesToSeconds(Math.max(0, targetVideoFrame), options));
    },
    [seekSeconds, tcOffsetFrames],
  );

  /**
   * Calibración MR2: el TC objetivo se asigna al fotograma actual sin mover el
   * vídeo. `tcOffsetFrames = targetFrames - currentVideoFrame`.
   */
  const calibrateToTimecode = useCallback(
    (targetTc: string) => {
      const options = { fps: fpsValue(snapshotRef.current.fps), dropFrame: snapshotRef.current.dropFrame };
      const targetFrame = timecodeToFrames(targetTc, options);
      if (!Number.isFinite(targetFrame) || targetFrame < 0) return false;
      if (!nativeRef.current && !urlRef.current) return false;
      // En HTML5 se lee el tiempo real del elemento; en nativo el estado del
      // último sondeo de libVLC ya está en `currentTime`.
      const exactTime = nativeRef.current
        ? currentTime
        : videoRef.current?.currentTime ?? currentTime;
      const frame = secondsToFrames(exactTime, options);
      const offset = targetFrame - frame;
      // Mantener el vídeo pausado en el mismo fotograma.
      if (nativeRef.current) {
        if (playing) void mediaPlayPause();
        void mediaSeekTime(Math.round(exactTime * 1000));
      } else if (videoRef.current) {
        videoRef.current.pause();
        videoRef.current.currentTime = exactTime;
      }
      setPlaying(false);
      setCurrentTime(exactTime);
      setTimecodeOffset(offset, "manual", nativeRef.current ? nativePath : "");
      return true;
    },
    [currentTime, nativePath, playing, setCurrentTime, setPlaying, setTimecodeOffset],
  );

  const togglePlay = useCallback(() => {
    if (nativeRef.current) {
      void mediaPlayPause().then((state) => {
        if (state) applyNativeState(state);
      });
      return;
    }
    const video = videoRef.current;
    if (!video || !urlRef.current) {
      notify("Carga un vídeo para reproducir");
      return;
    }
    if (video.paused) {
      void video.play().catch(() => undefined);
    } else {
      video.pause();
    }
  }, [applyNativeState, notify]);

  const setFollowCursor = useCallback((value: boolean) => {
    setFollowCursorState(value);
    localStorage.setItem("pauta.followCursor.v2", String(value));
  }, []);

  const setAutoScroll = useCallback((value: boolean) => {
    setAutoScrollState(value);
    localStorage.setItem("pauta.autoScroll.v2", String(value));
  }, []);

  const videoFrame = useMemo(
    () => secondsToFrames(currentTime, tcOptions),
    [currentTime, tcOptions],
  );
  const currentFrame = useMemo(
    () => videoFrame + tcOffsetFrames,
    [videoFrame, tcOffsetFrames],
  );
  const currentTimecode = useMemo(
    () => framesToTimecode(currentFrame, tcOptions),
    [currentFrame, tcOptions],
  );
  const firstSeconds = useMemo(
    () => framesToSeconds(tcOffsetFrames, tcOptions),
    [tcOffsetFrames, tcOptions],
  );

  const value: PlayerContextValue = {
    videoPath: nativePath || fileName,
    fileName,
    url,
    nativeMode,
    nativePath,
    duration,
    currentTime,
    currentTimecode,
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
    followCursor,
    autoScroll,
    hasMedia: nativeMode || Boolean(url),
    videoRef,
    openFile,
    openNative,
    close,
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
    setPeaks,
    setDecoding,
    setNativeState,
    setAudioTracks,
    setFollowCursor,
    setAutoScroll,
  };

  return <PlayerContext.Provider value={value}>{children}</PlayerContext.Provider>;
}

export function usePlayer(): PlayerContextValue {
  const value = useContext(PlayerContext);
  if (!value) {
    throw new Error("usePlayer debe usarse dentro de PlayerProvider");
  }
  return value;
}
