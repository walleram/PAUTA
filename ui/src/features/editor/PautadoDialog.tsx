import { useEffect, useMemo, useState } from "react";
import { Icon } from "../../components/Icons";
import { breakdownPreview, isTauri, textTool } from "../../lib/ipc";
import { useStudio } from "../../state/StudioContext";
import type { BreakdownResultDto } from "../../lib/ipc";

interface PautadoDialogProps {
  open: boolean;
  initialMode?: Mode;
  onClose: () => void;
}

type Mode = "adaptive" | "smart" | "character";

export function PautadoDialog({ open, initialMode = "adaptive", onClose }: PautadoDialogProps) {
  const { scriptText, setScriptText, notify } = useStudio();
  const [mode, setMode] = useState<Mode>(initialMode);
  const [targetLines, setTargetLines] = useState(9);
  const [limitEnabled, setLimitEnabled] = useState(false);
  const [maxPerCharacter, setMaxPerCharacter] = useState(5);
  const [respectCharacters, setRespectCharacters] = useState(".,;()/\\?¿!¡…");
  const [tolerant, setTolerant] = useState(true);
  const [longThreshold, setLongThreshold] = useState(45);
  const [shortThreshold, setShortThreshold] = useState(20);
  const [result, setResult] = useState<BreakdownResultDto | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const request = useMemo(
    () => ({
      text: scriptText,
      targetLines,
      maxLinesPerCharacter: limitEnabled ? maxPerCharacter : null,
      respectCharacters,
      tolerant,
      longLineThreshold: longThreshold,
      shortLineThreshold: shortThreshold,
      mode,
    }),
    [
      scriptText,
      targetLines,
      limitEnabled,
      maxPerCharacter,
      respectCharacters,
      tolerant,
      longThreshold,
      shortThreshold,
      mode,
    ],
  );

  useEffect(() => {
    if (open) setMode(initialMode);
  }, [open, initialMode]);

  useEffect(() => {
    if (!open) return;
    if (!isTauri) {
      setError("El pautado automático se ejecuta en Rust dentro de la app de escritorio.");
      setResult(null);
      return;
    }
    let cancelled = false;
    const timer = window.setTimeout(() => {
      setBusy(true);
      setError("");
      void (async () => {
        const stripped = await textTool(scriptText, "strip-takes");
        const prepared = stripped?.text ?? scriptText;
        const preview = await breakdownPreview({ ...request, text: prepared });
        if (cancelled) return;
        setBusy(false);
        if (!preview) {
          setError("No se pudo calcular el pautado.");
          setResult(null);
          return;
        }
        setResult(preview);
      })();
    }, 260);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [open, request, scriptText]);

  if (!open) return null;

  const apply = () => {
    if (!result) return;
    setScriptText(result.text);
    notify(`Pautado aplicado · ${result.stats.takes} takes · ${result.stats.totalLines} líneas`);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-[95] flex items-center justify-center bg-black/60 px-4 backdrop-blur-[5px]">
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Pautado automático adaptativo"
        className="flex max-h-[92vh] w-full max-w-[860px] flex-col overflow-hidden rounded-xl border border-line-strong bg-surface-2 shadow-dialog"
      >
        <header className="flex items-center gap-3 border-b border-line px-4 py-3">
          <Icon name="editor" size={16} />
          <div className="min-w-0 flex-1">
            <div className="pt-label">Comandos especiales</div>
            <h2 className="text-[15px] font-semibold text-ink">Pautado automático adaptativo</h2>
          </div>
          <button type="button" className="pt-button h-7 px-2" onClick={onClose} aria-label="Cerrar">
            ✕
          </button>
        </header>

        <div className="grid min-h-0 flex-1 grid-cols-1 gap-4 overflow-y-auto p-4 lg:grid-cols-[320px_1fr]">
          <section className="space-y-3">
            <div className="flex rounded-md border border-line bg-surface-1 p-0.5">
              {(
                [
                  ["adaptive", "Adaptativo"],
                  ["smart", "Inteligente"],
                  ["character", "Por personaje"],
                ] as const
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setMode(id)}
                  className={[
                    "flex-1 rounded px-2 py-1 text-[10px] transition-colors",
                    mode === id ? "bg-surface-4 text-ink" : "text-ink-3 hover:text-ink-2",
                  ].join(" ")}
                >
                  {label}
                </button>
              ))}
            </div>

            <label className="block">
              <span className="pt-label">Longitud del take (cortar cada)</span>
              <input
                type="number"
                min={1}
                max={100}
                value={targetLines}
                onChange={(event) => setTargetLines(Math.max(1, Number(event.target.value) || 1))}
                disabled={mode === "character"}
                className="pt-field mt-1 h-8 w-full"
              />
            </label>

            <div>
              <label className="flex items-center gap-2 text-[11px] text-ink-2">
                <input
                  type="checkbox"
                  checked={limitEnabled}
                  onChange={(event) => setLimitEnabled(event.target.checked)}
                  disabled={mode === "character"}
                />
                Máximas líneas por personaje
              </label>
              <input
                type="number"
                min={1}
                max={100}
                value={maxPerCharacter}
                onChange={(event) => setMaxPerCharacter(Math.max(1, Number(event.target.value) || 1))}
                disabled={!limitEnabled || mode === "character"}
                className="pt-field mt-1 h-8 w-full"
              />
            </div>

            <label className="block">
              <span className="pt-label">Respetar caracteres antes de cortar</span>
              <input
                value={respectCharacters}
                onChange={(event) => setRespectCharacters(event.target.value)}
                disabled={mode === "character"}
                className="pt-field mt-1 h-8 w-full font-mono text-[11px]"
              />
            </label>

            <label className="flex items-center gap-2 text-[11px] text-ink-2">
              <input
                type="checkbox"
                checked={tolerant}
                onChange={(event) => setTolerant(event.target.checked)}
                disabled={mode === "character"}
              />
              Corte tolerante / generoso
            </label>

            <div className="grid grid-cols-2 gap-2">
              <label className="block">
                <span className="pt-label">Larga si &gt;</span>
                <input
                  type="number"
                  min={1}
                  value={longThreshold}
                  onChange={(event) => setLongThreshold(Math.max(1, Number(event.target.value) || 1))}
                  disabled={!tolerant || mode === "character"}
                  className="pt-field mt-1 h-8 w-full"
                />
              </label>
              <label className="block">
                <span className="pt-label">Corta si &lt;</span>
                <input
                  type="number"
                  min={1}
                  value={shortThreshold}
                  onChange={(event) => setShortThreshold(Math.max(1, Number(event.target.value) || 1))}
                  disabled={!tolerant || mode === "character"}
                  className="pt-field mt-1 h-8 w-full"
                />
              </label>
            </div>

            <p className="rounded-md border border-line bg-surface-1 px-2 py-1.5 text-[9px] leading-relaxed text-ink-3">
              El texto se repara automáticamente (asteriscos y tabuladores) y se retiran las cabeceras
              TAKE existentes. Puedes recuperar el texto original con «Comandos especiales → Quitar
              takes».
            </p>
          </section>

          <section className="flex min-h-0 min-w-0 flex-col">
            {error ? (
              <div className="rounded-md border border-warning/40 bg-warning/10 px-3 py-2 text-[11px] text-warning">
                {error}
              </div>
            ) : null}
            {result ? (
              <>
                <div className="mb-2 grid grid-cols-2 gap-2 text-[10px] sm:grid-cols-5">
                  {[
                    ["Takes", result.stats.takes],
                    ["Líneas", result.stats.totalLines],
                    ["Añadidas", result.stats.linesAdded],
                    ["Retiradas", result.stats.linesRemoved],
                    ["Personajes", result.stats.characters],
                  ].map(([label, value]) => (
                    <div key={String(label)} className="rounded-md border border-line bg-surface-1 px-2 py-1.5">
                      <div className="pt-label">{label}</div>
                      <div className="font-mono text-[14px] text-ink">{value}</div>
                    </div>
                  ))}
                </div>
                <pre className="min-h-[220px] flex-1 overflow-auto whitespace-pre-wrap rounded-md border border-line bg-canvas p-3 font-script text-[11px] leading-[1.7] text-ink-2">
                  {result.text}
                </pre>
              </>
            ) : (
              <div className="flex flex-1 items-center justify-center rounded-md border border-dashed border-line text-[11px] text-ink-3">
                {busy ? "Calculando pautado…" : "Sin previsualización"}
              </div>
            )}
          </section>
        </div>

        <footer className="flex items-center justify-between gap-2 border-t border-line px-4 py-3">
          <span className="text-[9px] text-ink-3">
            {busy ? "El motor Rust está calculando…" : "Previsualización sin modificar el guion"}
          </span>
          <div className="flex gap-2">
            <button type="button" className="pt-button h-8 px-3" onClick={onClose}>
              Cancelar
            </button>
            <button
              type="button"
              className="pt-button-primary h-8 px-4"
              onClick={apply}
              disabled={!result || busy}
            >
              Volver y trabajar con este texto
            </button>
          </div>
        </footer>
      </div>
    </div>
  );
}
