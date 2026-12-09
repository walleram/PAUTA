import { useRef } from "react";
import { BrandMark, BrandTracked, BrandWordmark } from "./Brand";
import { Icon } from "./Icons";

interface WelcomeScreenProps {
  onNewProject: () => void;
  onLoadScript: () => void;
  onOpenProject: () => void;
  onLoadVideo: (file: File) => void;
  onOpenVlc: () => void;
  onLoadDemo: () => void;
  vlcAvailable: boolean;
}

export function WelcomeScreen({
  onNewProject,
  onLoadScript,
  onOpenProject,
  onLoadVideo,
  onOpenVlc,
  onLoadDemo,
  vlcAvailable,
}: WelcomeScreenProps) {
  const videoInputRef = useRef<HTMLInputElement>(null);

  return (
    <div className="relative flex min-h-0 flex-1 items-center justify-center overflow-y-auto px-6 py-8">
      <div className="pointer-events-none absolute inset-0 pt-grid-bg opacity-[0.18]" aria-hidden="true" />
      <div className="relative z-10 w-full max-w-[760px]">
        <div className="flex items-center gap-3">
          <BrandMark size={40} />
          <div>
            <BrandWordmark size={30} className="text-ink" />
            <BrandTracked size={9} tracking={0.4} className="mt-1.5" />
          </div>
        </div>

        <p className="mt-6 max-w-[560px] text-[13px] leading-relaxed text-ink-2">
          Pautado y ajuste de guiones de doblaje. El espacio de trabajo está vacío: empieza un
          proyecto nuevo, carga un guion o abre un vídeo para sincronizar los takes.
        </p>

        <div className="mt-7 grid gap-3 sm:grid-cols-3">
          <button
            type="button"
            onClick={onNewProject}
            className="group flex flex-col items-start gap-3 rounded-xl border border-line bg-surface-2 p-4 text-left transition-colors hover:border-brass/50 hover:bg-surface-3"
          >
            <span className="flex h-8 w-8 items-center justify-center rounded-md bg-brass/15 text-brass">
              <Icon name="plus" size={16} />
            </span>
            <span>
              <span className="block text-[13px] font-semibold text-ink">Nuevo proyecto</span>
              <span className="mt-1 block text-[10px] leading-relaxed text-ink-3">
                Guion vacío, listo para pautar desde cero.
              </span>
            </span>
          </button>

          <button
            type="button"
            onClick={onLoadScript}
            className="group flex flex-col items-start gap-3 rounded-xl border border-line bg-surface-2 p-4 text-left transition-colors hover:border-info/50 hover:bg-surface-3"
          >
            <span className="flex h-8 w-8 items-center justify-center rounded-md bg-info/15 text-info">
              <Icon name="editor" size={16} />
            </span>
            <span>
              <span className="block text-[13px] font-semibold text-ink">Cargar guion</span>
              <span className="mt-1 block text-[10px] leading-relaxed text-ink-3">
                MR2, RTF, TXT o SRT con detección de personajes.
              </span>
            </span>
          </button>

          <button
            type="button"
            onClick={() => videoInputRef.current?.click()}
            className="group flex flex-col items-start gap-3 rounded-xl border border-line bg-surface-2 p-4 text-left transition-colors hover:border-success/50 hover:bg-surface-3"
          >
            <span className="flex h-8 w-8 items-center justify-center rounded-md bg-success/15 text-success">
              <Icon name="film" size={16} />
            </span>
            <span>
              <span className="block text-[13px] font-semibold text-ink">Cargar vídeo</span>
              <span className="mt-1 block text-[10px] leading-relaxed text-ink-3">
                MP4, MOV, MKV, WAV o AIFF para revisar el doblaje.
              </span>
            </span>
          </button>
        </div>

        <div className="mt-5 flex flex-wrap items-center gap-3 text-[10px] text-ink-3">
          <button
            type="button"
            onClick={onOpenProject}
            className="rounded border border-line px-2 py-1 transition-colors hover:border-line-strong hover:text-ink-2"
          >
            Abrir proyecto existente…
          </button>
          {vlcAvailable ? (
            <button
              type="button"
              onClick={onOpenVlc}
              className="rounded border border-line px-2 py-1 transition-colors hover:border-line-strong hover:text-ink-2"
            >
              Abrir vídeo con VLC…
            </button>
          ) : null}
        </div>

        <div className="mt-8 border-t border-line pt-4">
          <button
            type="button"
            onClick={onLoadDemo}
            className="text-[10px] text-ink-3 underline decoration-line-strong underline-offset-4 transition-colors hover:text-brass"
          >
            Cargar proyecto de ejemplo (opcional)
          </button>
          <p className="mt-1 text-[9px] text-ink-3/80">
            Abre un guion de demostración con takes, personajes y convocatorias para probar la app
            sin tocar tus proyectos.
          </p>
        </div>
      </div>

      <input
        ref={videoInputRef}
        type="file"
        accept="video/*,audio/*"
        className="hidden"
        onChange={(event) => {
          const file = event.target.files?.[0];
          if (file) onLoadVideo(file);
          event.target.value = "";
        }}
      />
    </div>
  );
}
