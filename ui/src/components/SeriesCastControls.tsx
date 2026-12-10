import { useEffect, useState } from "react";
import { useStudio } from "../state/StudioContext";
import { isTauri, seriesCastLoad, seriesCastRemember } from "../lib/ipc";
import { cx } from "../lib/format";

interface SeriesCastControlsProps {
  variant?: "studio" | "classic";
}

/**
 * Reparto automático desde la base persistente `series_cast_db.json`.
 *
 * La serie se guarda en `localStorage` para que el operador no tenga que
 * repetirla en cada capítulo.
 */
export function SeriesCastControls({ variant = "studio" }: SeriesCastControlsProps) {
  const { snapshot, cast, setCastMember, notify } = useStudio();
  const classic = variant === "classic";
  const [series, setSeries] = useState(() => {
    if (typeof localStorage === "undefined") return snapshot.title;
    return localStorage.getItem("pauta.seriesName") || snapshot.title;
  });
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (typeof localStorage !== "undefined") {
      localStorage.setItem("pauta.seriesName", series);
    }
  }, [series]);

  const autoCast = async () => {
    if (!isTauri) {
      notify("El reparto automático requiere la app de escritorio");
      return;
    }
    setBusy(true);
    try {
      const db = await seriesCastLoad(series);
      const entries = Object.entries(db ?? {});
      let applied = 0;
      for (const [character, actor] of entries) {
        if (!actor.trim()) continue;
        if (!snapshot.characters.some((item) => item.character === character)) continue;
        setCastMember(character, actor);
        applied += 1;
      }
      notify(
        entries.length === 0
          ? `Sin reparto guardado para «${series}»`
          : `Reparto automático · ${applied} personajes asignados desde «${series}»`,
      );
    } finally {
      setBusy(false);
    }
  };

  const remember = async () => {
    if (!isTauri) {
      notify("La base de series requiere la app de escritorio");
      return;
    }
    const entries = cast
      .filter((member) => member.actor.trim())
      .map((member) => ({ character: member.character, actor: member.actor }));
    if (entries.length === 0) {
      notify("No hay actores asignados que guardar");
      return;
    }
    setBusy(true);
    try {
      const dto = await seriesCastRemember(series, snapshot.title, entries);
      if (dto) {
        notify(
          `Reparto guardado · «${dto.series}» · ${dto.characters} personajes · ${dto.episodes} episodios`,
        );
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className={cx("space-y-1.5", classic ? "text-[10px] text-[#333]" : "text-[10px] text-ink-3")}>
      <div className={cx("pt-label", classic && "text-[9px] text-[#555]")}>Serie / Reparto</div>
      <input
        value={series}
        onChange={(event) => setSeries(event.target.value)}
        placeholder="Nombre de la serie"
        className={cx(
          "h-6 w-full rounded border px-1.5 text-[10px] focus:outline-none",
          classic
            ? "border-[#a8a49c] bg-white text-[#111] focus:border-[#2f6fc4]"
            : "border-line bg-surface-2 text-ink focus:border-brass",
        )}
      />
      <div className="flex gap-1">
        <button
          type="button"
          disabled={busy}
          onClick={() => void autoCast()}
          className={cx(
            "flex-1 rounded border px-1.5 py-1 text-[9px] font-semibold disabled:opacity-40",
            classic
              ? "border-[#777] bg-[#e3e0da] text-[#222] hover:bg-white"
              : "border-brass/50 bg-brass/10 text-brass hover:bg-brass/20",
          )}
          title="Asignar actores registrados para los personajes de este capítulo"
        >
          Reparto automático
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={() => void remember()}
          className={cx(
            "flex-1 rounded border px-1.5 py-1 text-[9px] disabled:opacity-40",
            classic
              ? "border-[#777] bg-[#e3e0da] text-[#222] hover:bg-white"
              : "border-line bg-surface-2 text-ink-2 hover:border-line-strong",
          )}
          title="Guardar el reparto actual en la base de la serie"
        >
          Guardar en BD
        </button>
      </div>
    </div>
  );
}
