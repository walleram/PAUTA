import { useState, type ReactNode } from "react";
import { Icon } from "../../components/Icons";
import { useStudio } from "../../state/StudioContext";
import { isTauri, legacyOpenDialog, legacySaveDialog, legacySavePath } from "../../lib/ipc";
import type { Theme } from "../../types";

const categories = [
  "General",
  "Editor",
  "Reproducción",
  "El Gráfico",
  "Convocatorias",
  "DubCard",
  "Legacy",
  "Atajos",
  "Apariencia",
  "Backups",
  "Avanzado",
] as const;

type Category = (typeof categories)[number];

interface SettingsViewProps {
  theme: Theme;
  onToggleTheme: () => void;
}

export function SettingsView({ theme, onToggleTheme }: SettingsViewProps) {
  const {
    snapshot,
    settings,
    revisionPolicy,
    setRevisionPolicy,
    notify,
    refresh,
    fps,
    setFps,
    dropFrame,
    setDropFrame,
    team,
    setTeam,
    projectTitle,
    setProjectTitle,
    projectSubtitle,
    setProjectSubtitle,
    setSettingsContent,
  } = useStudio();
  const [category, setCategory] = useState<Category>("General");
  const [density, setDensity] = useState("Cómoda");
  const [autoSave, setAutoSave] = useState(true);
  const [legacyKind, setLegacyKind] = useState("settings");
  const [legacyContent, setLegacyContent] = useState("");
  const [legacyPath, setLegacyPath] = useState("");
  const [legacyStatus, setLegacyStatus] = useState("");

  return (
    <div className="flex min-h-0 flex-1">
      <aside className="w-[210px] shrink-0 border-r border-line bg-surface-1 p-2">
        <div className="px-2 py-2">
          <div className="pt-label">Ajustes</div>
          <div className="mt-0.5 text-[12px] text-ink">Preferencias de PAU◉TA</div>
        </div>
        <nav className="mt-1 space-y-0.5">
          {categories.map((item) => (
            <button
              key={item}
              type="button"
              onClick={() => setCategory(item)}
              className={[
                "flex w-full items-center gap-2 rounded-md px-2.5 py-1.5 text-left text-[11px] transition-colors",
                category === item ? "bg-surface-3 text-ink" : "text-ink-3 hover:bg-surface-2 hover:text-ink-2",
              ].join(" ")}
            >
              <span className="h-1 w-1 rounded-full bg-current opacity-60" />
              {item}
            </button>
          ))}
        </nav>
      </aside>

      <section className="min-w-0 flex-1 overflow-y-auto bg-canvas">
        <div className="mx-auto max-w-[760px] px-5 py-4">
          <div className="flex items-start justify-between border-b border-line pb-3">
            <div>
              <div className="pt-label">Ajustes / {category}</div>
              <h2 className="mt-1 text-[17px] font-semibold text-ink">
                {category === "Legacy" ? "Compatibilidad con MR2" : category}
              </h2>
              <p className="mt-1 max-w-[540px] text-[11px] leading-relaxed text-ink-3">
                {category === "Legacy"
                  ? "Los 59 slots de settings, bancos 1/2, macros y Actores.txt se conservan sin reinterpretar. Los campos desconocidos se muestran en avanzado."
                  : "Configuración local del estudio. Los cambios se aplican al instante salvo los que requieren reinicio."}
              </p>
            </div>
            <button
              type="button"
              className="pt-button-primary h-7 px-3 text-[10px]"
              onClick={() => {
                refresh();
                window.dispatchEvent(new Event("pauta:save-project"));
                notify("Configuración aplicada y contadores recalculados");
              }}
            >
              <Icon name="save" size={12} />
              Guardar
            </button>
          </div>

          {category === "Apariencia" ? (
            <div className="mt-4 space-y-3">
              <SettingRow title="Tema" hint="Oscuro de estudio o claro de papel.">
                <div className="flex rounded-md border border-line bg-surface-2 p-0.5">
                  {(["dark", "light"] as const).map((value) => (
                    <button
                      key={value}
                      type="button"
                      onClick={() => {
                        if (theme !== value) {
                          onToggleTheme();
                        }
                      }}
                      className={[
                        "flex items-center gap-1.5 rounded px-2 py-1 text-[10px]",
                        theme === value ? "bg-surface-4 text-brass" : "text-ink-3",
                      ].join(" ")}
                    >
                      <Icon name={value === "dark" ? "moon" : "sun"} size={11} />
                      {value === "dark" ? "Oscuro" : "Claro"}
                    </button>
                  ))}
                </div>
              </SettingRow>
              <SettingRow title="Densidad" hint="Compacta para atril; Presentación para demos.">
                <select
                  value={density}
                  onChange={(event) => setDensity(event.target.value)}
                  className="pt-field h-7"
                >
                  {["Compacta", "Cómoda", "Presentación"].map((value) => (
                    <option key={value}>{value}</option>
                  ))}
                </select>
              </SettingRow>
              <SettingRow title="Movimiento reducido" hint="Respeta prefers-reduced-motion.">
                <Toggle defaultChecked={false} />
              </SettingRow>
            </div>
          ) : category === "Legacy" ? (
            <div className="mt-4 space-y-3">
              <div className="rounded-md border border-line bg-surface-2">
                <div className="flex items-center gap-2 border-b border-line px-3 py-2">
                  <Icon name="layers" size={13} className="text-brass" />
                  <span className="text-[11px] font-medium text-ink">settings · {settings.slots} slots</span>
                  <span
                    className={`ml-auto rounded px-1.5 py-0.5 text-[9px] ${
                      settings.canonical ? "bg-success/10 text-success" : "bg-warning/10 text-warning"
                    }`}
                  >
                    {settings.canonical ? "canónico" : "adaptado"}
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-x-6 gap-y-1 p-3 font-mono text-[9px] text-ink-2 sm:grid-cols-3">
                  {[
                    ["2", `${settings.secondsStep} s`],
                    ["3", `${settings.minutesStep} min`],
                    ["4", `${settings.backupIntervalSeconds} s`],
                    ["34", `${settings.subtitles.length} subtítulos`],
                    ["36", `${settings.graphLines} líneas`],
                    ["38", `${settings.takesPerHour} tk/h`],
                    ["39", `${settings.takesPerHourBandaAparte} tk/h`],
                    ["43", `${settings.dubcardActors} actores`],
                    ["52", settings.officeHeader],
                    ["57", `${settings.maxCharacterLength} chars`],
                  ].map(([slot, value]) => (
                    <div key={slot} className="flex justify-between border-b border-line/50 py-0.5">
                      <span className="text-ink-3">#{slot}</span>
                      <span className="text-ink-2">{value}</span>
                    </div>
                  ))}
                </div>
              </div>
              <div className="rounded-md border border-line bg-surface-2 p-3">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="pt-label">Archivos legacy</span>
                  <select
                    value={legacyKind}
                    onChange={(event) => {
                      setLegacyKind(event.target.value);
                      setLegacyContent("");
                      setLegacyPath("");
                      setLegacyStatus("");
                    }}
                    className="pt-field h-7 text-[10px]"
                  >
                    <option value="settings">settings</option>
                    <option value="bank1">Banco 1</option>
                    <option value="bank2">Banco 2</option>
                    <option value="macros">macros</option>
                    <option value="actors">Actores.txt</option>
                  </select>
                  <button
                    type="button"
                    className="pt-button h-7 px-2 text-[10px]"
                    onClick={async () => {
                      if (!isTauri) {
                        setLegacyStatus("Disponible en la app de escritorio");
                        return;
                      }
                      const file = await legacyOpenDialog(legacyKind);
                      if (!file) return;
                      setLegacyContent(file.content);
                      setLegacyPath(file.path);
                      if (legacyKind === "settings") {
                        setSettingsContent(file.content);
                        refresh();
                      }
                      setLegacyStatus(
                        `${file.slots} valores · ${file.canonical ? "canónico" : "adaptado"} · ${file.path}`,
                      );
                    }}
                  >
                    Abrir…
                  </button>
                  <button
                    type="button"
                    className="pt-button h-7 px-2 text-[10px]"
                    onClick={async () => {
                      if (!isTauri) {
                        setLegacyStatus("Disponible en la app de escritorio");
                        return;
                      }
                      const path = await legacySaveDialog(legacyKind, legacyContent);
                      if (!path) return;
                      setLegacyPath(path);
                      if (legacyKind === "settings") {
                        setSettingsContent(legacyContent);
                        refresh();
                      }
                      setLegacyStatus(`Guardado con backup .bak · ${path}`);
                      notify("Archivo legacy guardado en ISO-8859-1");
                    }}
                  >
                    Guardar como…
                  </button>
                  {legacyPath ? (
                    <button
                      type="button"
                      className="pt-button h-7 px-2 text-[10px]"
                      onClick={async () => {
                        if (!isTauri || !legacyPath) return;
                        const path = await legacySavePath(legacyKind, legacyPath, legacyContent);
                        if (path) {
                          setLegacyStatus(`Guardado con backup .bak · ${path}`);
                          notify("Archivo legacy guardado en ISO-8859-1");
                        }
                      }}
                    >
                      Guardar
                    </button>
                  ) : null}
                  <span className="ml-auto font-mono text-[9px] text-ink-3">
                    {legacyStatus || "ISO-8859-1 / CP1252"}
                  </span>
                </div>
                <textarea
                  value={legacyContent}
                  onChange={(event) => setLegacyContent(event.target.value)}
                  spellCheck={false}
                  placeholder="Abre un archivo legacy para editarlo o pega su contenido…"
                  className="mt-2 h-40 w-full resize-y rounded-md border border-line bg-canvas p-2 font-mono text-[10px] leading-relaxed text-ink-2 outline-none focus:border-line-strong"
                />
                <p className="mt-1 text-[9px] text-ink-3">
                  Se conservan los slots desconocidos y se escribe en ISO-8859-1. Antes de sobrescribir se
                  crea un .bak junto al original.
                </p>
              </div>
              <SettingRow title="Bancos de ajuste" hint="22 atajos por banco, 44 en total.">
                <span className="font-mono text-[10px] text-ink-2">1 · 2</span>
              </SettingRow>
              <SettingRow title="Actores.txt" hint="ISO-8859-1 · una línea por actor.">
                <span className="font-mono text-[10px] text-brass">{snapshot.dubCardActors.length} actores</span>
              </SettingRow>
              <div className="rounded-md border border-line bg-surface-2">
                <div className="flex items-center gap-2 border-b border-line px-3 py-2">
                  <Icon name="command" size={12} className="text-brass" />
                  <span className="text-[11px] font-medium text-ink">macros · Ctrl+F1…Ctrl+F4</span>
                </div>
                <div className="grid grid-cols-2 gap-1 p-2">
                  {[
                    ["Ctrl F1", "*AMBIENTE*"],
                    ["Ctrl F2", "*VO*"],
                    ["Ctrl F3", "**"],
                    ["Ctrl F4", "**"],
                  ].map(([key, text]) => (
                    <div key={key} className="flex items-center gap-2 rounded bg-surface-1 px-2 py-1 text-[9px]">
                      <span className="font-mono text-brass">{key}</span>
                      <span className="truncate font-mono text-ink-2">{text}</span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          ) : category === "Atajos" ? (
            <div className="mt-4 rounded-md border border-line bg-surface-2">
              {[
                ["Insertar take", "0"],
                ["Ciclo SOLO TC / REPLACE / OFF", "F2"],
                ["Subtítulo TC IN/OUT", "F3"],
                ["Cortar take + CA-SE", "F4"],
                ["Copiar personaje", "F7"],
                ["Arreglar asteriscos", "F9"],
                ["Ir a TC seleccionado", "F11"],
                ["Cambio de secuencia", "F12"],
                ["Alternar Clásica / Estudio", "⌘⇧M"],
                ["Ocultar / mostrar menú lateral", "⌘⇧B"],
                ["Paleta de comandos", "⌘K"],
                ["Macros de ajuste", "Ctrl F1–F4"],
              ].map(([label, keys]) => (
                <div
                  key={label}
                  className="flex items-center justify-between border-b border-line/60 px-3 py-2 text-[11px] last:border-0"
                >
                  <span className="text-ink-2">{label}</span>
                  <span className="pt-kbd">{keys}</span>
                </div>
              ))}
            </div>
          ) : (
            <div className="mt-4 space-y-3">
              <SettingRow title="Guardado automático" hint="Snapshots locales cada 60 segundos.">
                <Toggle checked={autoSave} onChange={setAutoSave} />
              </SettingRow>
              <SettingRow title="Backups legacy" hint="Carpeta Backups cada 300 s.">
                <span className="font-mono text-[10px] text-ink-2">300 s</span>
              </SettingRow>
              <SettingRow title="Framerate del proyecto" hint="Afecta a TC, offset y exportación SRT.">
                <select
                  className="pt-field h-7"
                  value={fps}
                  onChange={(event) => {
                    setFps(event.target.value);
                    notify(`Framerate del proyecto: ${event.target.value} fps`);
                  }}
                >
                  {["23.976", "24", "25", "29.97", "30", "50", "59.94", "60"].map((value) => (
                    <option key={value}>{value}</option>
                  ))}
                </select>
              </SettingRow>
              <SettingRow title="Drop-frame" hint="TC con punto y coma (29.97 / 59.94).">
                <Toggle checked={dropFrame} onChange={(value) => setDropFrame(value)} />
              </SettingRow>
              <SettingRow title="Título del proyecto" hint="Se usa en cabeceras, PDF y DubCard.">
                <input
                  className="pt-field h-7 w-64"
                  value={projectTitle}
                  onChange={(event) => setProjectTitle(event.target.value)}
                />
              </SettingRow>
              <SettingRow title="Subtítulo" hint="Episodio, temporada o descripción.">
                <input
                  className="pt-field h-7 w-64"
                  value={projectSubtitle}
                  onChange={(event) => setProjectSubtitle(event.target.value)}
                />
              </SettingRow>
              <SettingRow title="Director de doblaje" hint="Equipo técnico del proyecto.">
                <input
                  className="pt-field h-7 w-64"
                  value={team.director}
                  onChange={(event) => setTeam({ ...team, director: event.target.value })}
                />
              </SettingRow>
              <SettingRow title="Ayudante de dirección" hint="Equipo técnico del proyecto.">
                <input
                  className="pt-field h-7 w-64"
                  value={team.assistant}
                  onChange={(event) => setTeam({ ...team, assistant: event.target.value })}
                />
              </SettingRow>
              <SettingRow title="Traductor" hint="Equipo técnico del proyecto.">
                <input
                  className="pt-field h-7 w-64"
                  value={team.translator}
                  onChange={(event) => setTeam({ ...team, translator: event.target.value })}
                />
              </SettingRow>
              <SettingRow title="Mezclador" hint="Equipo técnico del proyecto.">
                <input
                  className="pt-field h-7 w-64"
                  value={team.mixer}
                  onChange={(event) => setTeam({ ...team, mixer: event.target.value })}
                />
              </SettingRow>
              <SettingRow title="Carpeta de convocatorias" hint="Por defecto, CONVOCATORIAS dentro del proyecto.">
                <span className="font-mono text-[10px] text-ink-3">…/CONVOCATORIAS</span>
              </SettingRow>
              <SettingRow title="Política de revisión" hint="latest cuenta solo la revisión vigente.">
                <select
                  className="pt-field h-7"
                  value={revisionPolicy}
                  onChange={(event) =>
                    setRevisionPolicy(event.target.value as "latest" | "all" | "base")
                  }
                >
                  <option value="latest">latest</option>
                  <option value="all">all</option>
                  <option value="base">base</option>
                </select>
              </SettingRow>
            </div>
          )}

          <div className="mt-6 border-t border-line pt-3 text-[9px] text-ink-3">
            PAU◉TA Studio · com.pauta.studio · configuración local, sin telemetría
          </div>
        </div>
      </section>
    </div>
  );
}

function SettingRow({
  title,
  hint,
  children,
}: {
  title: string;
  hint: string;
  children: ReactNode;
}) {
  return (
    <div className="flex items-center gap-4 rounded-md border border-line bg-surface-2 px-3 py-2.5">
      <div className="min-w-0 flex-1">
        <div className="text-[11px] font-medium text-ink">{title}</div>
        <div className="mt-0.5 text-[10px] text-ink-3">{hint}</div>
      </div>
      <div className="shrink-0">{children}</div>
    </div>
  );
}

function Toggle({
  checked = false,
  onChange,
  defaultChecked,
}: {
  checked?: boolean;
  onChange?: (value: boolean) => void;
  defaultChecked?: boolean;
}) {
  const [internal, setInternal] = useState(defaultChecked ?? checked);
  const value = onChange ? checked : internal;
  return (
    <button
      type="button"
      role="switch"
      aria-checked={value}
      onClick={() => {
        const next = !value;
        setInternal(next);
        onChange?.(next);
      }}
      className={[
        "relative h-5 w-9 rounded-full border transition-colors",
        value ? "border-brass/50 bg-brass/30" : "border-line bg-surface-3",
      ].join(" ")}
    >
      <span
        className={[
          "absolute top-0.5 h-3.5 w-3.5 rounded-full transition-transform",
          value ? "translate-x-[18px] bg-brass" : "translate-x-0.5 bg-ink-3",
        ].join(" ")}
      />
    </button>
  );
}
