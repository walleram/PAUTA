import { useState } from "react";
import { Icon } from "./Icons";
import { useStudio } from "../state/StudioContext";

interface BackupDialogProps {
  open: boolean;
  onClose: () => void;
}

export function BackupDialog({ open, onClose }: BackupDialogProps) {
  const { backups, restoreBackup } = useStudio();
  const [selected, setSelected] = useState<string | null>(null);
  if (!open) return null;

  const active = backups.find((backup) => backup.id === selected) ?? backups[0];

  return (
    <div className="fixed inset-0 z-[95] flex items-center justify-center bg-black/60 px-4 backdrop-blur-[5px]">
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Recuperar texto auto-guardado"
        className="flex max-h-[88vh] w-full max-w-[760px] flex-col overflow-hidden rounded-xl border border-line-strong bg-surface-2 shadow-dialog"
      >
        <header className="flex items-center gap-3 border-b border-line px-4 py-3">
          <Icon name="refresh" size={15} />
          <div className="min-w-0 flex-1">
            <div className="pt-label">Comandos especiales</div>
            <h2 className="text-[15px] font-semibold text-ink">Recuperar texto auto-guardado</h2>
          </div>
          <button type="button" className="pt-button h-7 px-2" onClick={onClose} aria-label="Cerrar">
            ✕
          </button>
        </header>

        <div className="grid min-h-0 flex-1 grid-cols-1 gap-3 overflow-hidden p-3 md:grid-cols-[240px_1fr]">
          <div className="min-h-0 overflow-y-auto rounded-md border border-line bg-surface-1 p-1">
            {backups.length === 0 ? (
              <div className="px-3 py-8 text-center text-[10px] text-ink-3">
                Todavía no hay backups. Se crean al guardar y cada pocos minutos si hay cambios.
              </div>
            ) : (
              backups.map((backup) => (
                <button
                  key={backup.id}
                  type="button"
                  onClick={() => setSelected(backup.id)}
                  className={[
                    "mb-1 block w-full rounded px-2 py-1.5 text-left transition-colors",
                    active?.id === backup.id ? "bg-brass/12 text-ink" : "text-ink-3 hover:bg-surface-2",
                  ].join(" ")}
                >
                  <div className="font-mono text-[9px] text-ink-2">
                    {new Date(backup.savedAt).toLocaleString()}
                  </div>
                  <div className="truncate text-[10px]">{backup.title || "Sin título"}</div>
                  <div className="font-mono text-[8px] text-ink-3">
                    {backup.script.split("\n").length} líneas · {backup.cast.length} personajes
                  </div>
                </button>
              ))
            )}
          </div>

          <div className="flex min-h-0 flex-col">
            {active ? (
              <>
                <div className="mb-2 flex items-center gap-2 text-[10px] text-ink-3">
                  <span className="font-mono">{new Date(active.savedAt).toLocaleString()}</span>
                  <span>·</span>
                  <span className="truncate">{active.title}</span>
                  <span className="ml-auto font-mono">
                    {active.fps} fps · {active.dropFrame ? "DF" : "NDF"}
                  </span>
                </div>
                <pre className="min-h-[240px] flex-1 overflow-auto whitespace-pre-wrap rounded-md border border-line bg-canvas p-3 font-script text-[10px] leading-[1.7] text-ink-2">
                  {active.script.slice(0, 12_000)}
                  {active.script.length > 12_000 ? "\n…" : ""}
                </pre>
                <div className="mt-2 flex justify-end gap-2">
                  <button type="button" className="pt-button h-8 px-3" onClick={onClose}>
                    Cancelar
                  </button>
                  <button
                    type="button"
                    className="pt-button-primary h-8 px-4"
                    onClick={() => {
                      restoreBackup(active.id);
                      onClose();
                    }}
                  >
                    Recuperar este texto
                  </button>
                </div>
              </>
            ) : (
              <div className="flex flex-1 items-center justify-center rounded-md border border-dashed border-line text-[11px] text-ink-3">
                Selecciona un backup
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
