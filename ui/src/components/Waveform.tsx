import { useRef, useState } from "react";

export interface WaveformMarker {
  key: string;
  position: number;
  color: string;
  label: string;
  revision?: boolean;
}

interface WaveformProps {
  peaks: number[];
  progress: number;
  loopIn?: number;
  loopOut?: number;
  markers: WaveformMarker[];
  onSeek: (position: number) => void;
  onSelectMarker?: (key: string) => void;
  height?: number;
}

export function Waveform({
  peaks,
  progress,
  loopIn,
  loopOut,
  markers,
  onSeek,
  onSelectMarker,
  height = 92,
}: WaveformProps) {
  const ref = useRef<HTMLDivElement>(null);
  const [hover, setHover] = useState<number | null>(null);

  const positionFromEvent = (clientX: number): number => {
    const rect = ref.current?.getBoundingClientRect();
    if (!rect || rect.width === 0) return 0;
    return Math.min(1, Math.max(0, (clientX - rect.left) / rect.width));
  };

  const bars = peaks.length ? peaks : Array.from({ length: 140 }, (_, index) => 0.08 + Math.abs(Math.sin(index * 0.31)) * 0.16);

  return (
    <div className="select-none">
      <div
        ref={ref}
        role="slider"
        aria-label="Waveform del vídeo"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(progress * 100)}
        tabIndex={0}
        className="relative cursor-crosshair overflow-hidden rounded-md border border-line bg-surface-1"
        style={{ height }}
        onPointerDown={(event) => {
          event.currentTarget.setPointerCapture(event.pointerId);
          onSeek(positionFromEvent(event.clientX));
        }}
        onPointerMove={(event) => {
          const position = positionFromEvent(event.clientX);
          setHover(position);
          if (event.currentTarget.hasPointerCapture(event.pointerId)) {
            onSeek(position);
          }
        }}
        onPointerLeave={() => setHover(null)}
        onKeyDown={(event) => {
          if (event.key === "ArrowRight") onSeek(Math.min(1, progress + 0.01));
          if (event.key === "ArrowLeft") onSeek(Math.max(0, progress - 0.01));
        }}
      >
        <div className="absolute inset-x-1 inset-y-2 flex items-center gap-[1px]">
          {bars.map((value, index) => {
            const played = index / bars.length <= progress;
            return (
              <span
                key={index}
                className={[
                  "min-w-[1px] flex-1 rounded-[1px] transition-colors",
                  played ? "bg-take/75" : "bg-take/40",
                ].join(" ")}
                style={{ height: `${Math.max(8, Math.min(100, value * 100))}%` }}
              />
            );
          })}
        </div>

        {loopIn !== undefined && loopOut !== undefined && loopOut > loopIn ? (
          <div
            className="pointer-events-none absolute inset-y-0 border-x border-brass/70 bg-brass/10"
            style={{ left: `${loopIn * 100}%`, width: `${Math.max(0.4, (loopOut - loopIn) * 100)}%` }}
          >
            <span className="absolute -top-px left-0 h-full w-px bg-brass" />
            <span className="absolute -top-px right-0 h-full w-px bg-brass" />
          </div>
        ) : null}

        {markers.map((marker) => (
          <button
            key={marker.key}
            type="button"
            title={marker.label}
            aria-label={marker.label}
            onPointerDown={(event) => event.stopPropagation()}
            onClick={(event) => {
              event.stopPropagation();
              onSeek(marker.position);
              onSelectMarker?.(marker.key);
            }}
            className="pt-waveform-marker absolute top-0 z-10 h-2.5 w-2.5 -translate-x-1/2 rounded-full border border-black/30 shadow-sm transition-transform hover:scale-125"
            style={{ left: `${marker.position * 100}%`, background: marker.color }}
            data-revision={marker.revision ? "true" : undefined}
          />
        ))}

        <div
          className="pointer-events-none absolute inset-y-0 z-20 w-px bg-record"
          style={{ left: `${progress * 100}%` }}
        >
          <span className="absolute -left-1 top-0 h-2 w-2 rotate-45 bg-record" />
        </div>

        {hover !== null ? (
          <span
            className="pointer-events-none absolute inset-y-0 w-px bg-ink-3/60"
            style={{ left: `${hover * 100}%` }}
          />
        ) : null}
      </div>
    </div>
  );
}
