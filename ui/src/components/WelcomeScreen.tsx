import { useRef } from "react";
import { BrandMark, BrandTracked, BrandWordmark } from "./Brand";
import { Icon } from "./Icons";
import type { RecentProject } from "../types";

interface WelcomeScreenProps {
  onNewProject: () => void;
  onLoadScript: () => void;
  onOpenProject: () => void;
  onLoadVideo: (file: File) => void;
  onOpenVlc: () => void;
  onLoadDemo: () => void;
  vlcAvailable: boolean;
  recentProjects: RecentProject[];
  onOpenRecent: (path: string) => void;
  onForgetRecent: (path: string) => void;
  onClearRecent: () => void;
}

/** Fecha breve y legible para el historial de proyectos recientes. */
function formatRecentDate(timestamp: number): string {
  if (!timestamp) return "";
  const diff = Date.now() - timestamp;
  const minute = 60_000;
  const hour = 60 * minute;
  const day = 24 * hour;
  if (diff < minute) return "hace un momento";
  if (diff < hour) {
    const minutes = Math.floor(diff / minute);
    return `hace ${minutes} min`;
  }
  if (diff < day) {
    const hours = Math.floor(diff / hour);
    return `hace ${hours} h`;
  }
  if (diff < 2 * day) return "ayer";
  if (diff < 7 * day) return `hace ${Math.floor(diff / day)} días`;
  return new Date(timestamp).toLocaleDateString("es-ES", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

export function WelcomeScreen({
  onNewProject,
  onLoadScript,
  onOpenProject,
  onLoadVideo,
  onOpenVlc,
  onLoadDemo,
  vlcAvailable,
  recentProjects,
  onOpenRecent,
  onForgetRecent,
  onClearRecent,
}: WelcomeScreenProps) {
  const videoInputRef = useRef<HTMLInputElement>(null);

  return (
    <div className="relative flex min-h-0 flex-1 items-center justify-center overflow-y-auto px-6 py-8">
      <div className="pointer-events-none absolute inset-0 pt-grid-bg opacity-[0.18]" aria-hidden="true" />
      <div className="relative z-10 w-full max-w-[820px]">
        <div className="flex items-center gap-4">
          <BrandMark size={46} />
          <div>
            <BrandWordmark size={34} className="text-ink" />
            <BrandTracked size={10} tracking={0.4} className="mt-1.5" />
          </div>
        </div>

        <p className="mt-6 max-w-[640px] text-[15px] leading-relaxed text-ink-2">
          Pautado y ajuste de guiones de doblaje. El espacio de trabajo está vacío: empieza un
          proyecto nuevo, carga un guion o abre un vídeo para sincronizar los takes.
        </p>

        <div className="mt-7 grid gap-4 sm:grid-cols-3">
          <button
            type="button"
            onClick={onNewProject}
            className="group flex flex-col items-start gap-3 rounded-xl border border-line bg-surface-2 p-5 text-left transition-colors hover:border-brass/50 hover:bg-surface-3"
          >
            <span className="flex h-10 w-10 items-center justify-center rounded-md bg-brass/15 text-brass">
              <Icon name="plus" size={18} />
            </span>
            <span>
              <span className="block text-[15px] font-semibold text-ink">Nuevo proyecto</span>
              <span className="mt-1 block text-[12px] leading-relaxed text-ink-3">
                Guion vacío, listo para pautar desde cero.
              </span>
            </span>
          </button>

          <button
            type="button"
            onClick={onLoadScript}
            className="group flex flex-col items-start gap-3 rounded-xl border border-line bg-surface-2 p-5 text-left transition-colors hover:border-info/50 hover:bg-surface-3"
          >
            <span className="flex h-10 w-10 items-center justify-center rounded-md bg-info/15 text-info">
              <Icon name="editor" size={18} />
            </span>
            <span>
              <span className="block text-[15px] font-semibold text-ink">Cargar guion</span>
              <span className="mt-1 block text-[12px] leading-relaxed text-ink-3">
                MR2, RTF, TXT o SRT con detección de personajes.
              </span>
            </span>
          </button>

          <button
            type="button"
            onClick={() => videoInputRef.current?.click()}
            className="group flex flex-col items-start gap-3 rounded-xl border border-line bg-surface-2 p-5 text-left transition-colors hover:border-success/50 hover:bg-surface-3"
          >
            <span className="flex h-10 w-10 items-center justify-center rounded-md bg-success/15 text-success">
              <Icon name="film" size={18} />
            </span>
            <span>
              <span className="block text-[15px] font-semibold text-ink">Cargar vídeo</span>
              <span className="mt-1 block text-[12px] leading-relaxed text-ink-3">
                MP4, MOV, MKV, WAV o AIFF para revisar el doblaje.
              </span>
            </span>
          </button>
        </div>

        <div className="mt-5 flex flex-wrap items-center gap-3 text-[12px] text-ink-3">
          <button
            type="button"
            onClick={onOpenProject}
            className="rounded border border-line px-3 py-1.5 transition-colors hover:border-line-strong hover:text-ink-2"
          >
            Abrir proyecto existente…
          </button>
          {vlcAvailable ? (
            <button
              type="button"
              onClick={onOpenVlc}
              className="rounded border border-line px-3 py-1.5 transition-colors hover:border-line-strong hover:text-ink-2"
            >
              Abrir vídeo con VLC…
            </button>
          ) : null}
        </div>

        <div className="mt-7 border-t border-line pt-5">
          <div className="flex items-center justify-between gap-3">
            <h2 className="flex items-center gap-2 text-[12px] font-semibold uppercase tracking-[0.16em] text-ink-3">
              <Icon name="clock" size={14} />
              Últimos proyectos
            </h2>
            {recentProjects.length > 0 ? (
              <button
                type="button"
                onClick={onClearRecent}
                className="text-[12px] text-ink-3 transition-colors hover:text-danger"
              >
                Limpiar historial
              </button>
            ) : null}
          </div>

          {recentProjects.length === 0 ? (
            <p className="mt-3 text-[13px] leading-relaxed text-ink-3/80">
              Aún no hay proyectos abiertos. Los últimos proyectos que abras o guardes aparecerán
              aquí para retomarlos con un clic.
            </p>
          ) : (
            <ul className="mt-3 max-h-[280px] space-y-2 overflow-y-auto pr-1">
              {recentProjects.map((project) => (
                <li key={project.path}>
                  <div className="group flex items-stretch gap-1 rounded-lg border border-line bg-surface-2/60 transition-colors hover:border-line-strong hover:bg-surface-3">
                    <button
                      type="button"
                      onClick={() => onOpenRecent(project.path)}
                      title={`Abrir ${project.path}`}
                      className="flex min-w-0 flex-1 items-center gap-3 rounded-lg px-3 py-2.5 text-left"
                    >
                      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-brass/10 text-brass">
                        <Icon name="editor" size={16} />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[14px] font-medium text-ink">
                          {project.title}
                        </span>
                        <span className="mt-0.5 block truncate text-[11.5px] text-ink-3" title={project.path}>
                          {project.path}
                        </span>
                      </span>
                      <span className="shrink-0 font-mono text-[11px] text-ink-3">
                        {formatRecentDate(project.openedAt)}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onForgetRecent(project.path)}
                      title="Quitar del historial"
                      aria-label={`Quitar ${project.title} del historial`}
                      className="mr-1 flex w-8 shrink-0 items-center justify-center rounded-md text-ink-3 opacity-60 transition-colors hover:bg-surface-3 hover:text-danger group-hover:opacity-100"
                    >
                      <Icon name="close" size={12} />
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="mt-6 border-t border-line pt-4">
          <button
            type="button"
            onClick={onLoadDemo}
            className="text-[12px] text-ink-3 underline decoration-line-strong underline-offset-4 transition-colors hover:text-brass"
          >
            Cargar proyecto de ejemplo (opcional)
          </button>
          <p className="mt-1 text-[11px] text-ink-3/80">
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
