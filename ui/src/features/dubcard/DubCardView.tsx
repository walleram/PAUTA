import { useEffect, useMemo, useRef, useState } from "react";
import { Icon } from "../../components/Icons";
import { useStudio } from "../../state/StudioContext";
import { downloadDataUrl, downloadText, slug, toCsv } from "../../lib/download";
import { exportSave, isTauri } from "../../lib/ipc";

export function DubCardView() {
  const { snapshot, dubCard, buildDubCard, buildExportRequest, notify } = useStudio();
  const [actorCount, setActorCount] = useState(() =>
    Math.min(10, Math.max(4, Math.round(snapshot.settings.dubcardActors))),
  );
  const [zoom, setZoom] = useState(1);
  const [light, setLight] = useState(false);
  const [logoUrl, setLogoUrl] = useState<string | null>(null);
  const logoInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    buildDubCard(actorCount);
  }, [actorCount, buildDubCard]);

  const actors = useMemo(() => {
    const source = dubCard?.actors.length ? dubCard.actors : snapshot.dubCardActors;
    return source.slice(0, actorCount);
  }, [dubCard, snapshot.dubCardActors, actorCount]);

  const canExport = actors.length >= 4;

  const exportCsv = () => {
    if (!canExport) {
      notify("La DubCard necesita al menos 4 actores para exportar");
      return;
    }
    const rows: Array<Array<string | number>> = [
      ["DUBCARD", snapshot.title],
      ["Subtítulo", snapshot.subtitle],
      ["Dirección", snapshot.director],
      ["Ayudante", snapshot.assistant],
      ["Traducción", snapshot.translator],
      ["Mezcla", snapshot.mixer],
      [],
      ["Personaje(s)", "Actor", "Takes"],
      ...actors.map((actor) => [actor.characters.join(" / "), actor.actor, actor.takes]),
    ];
    downloadText(
      `${slug(snapshot.title)} DUBCARD.csv`,
      toCsv(rows),
      "text/csv;charset=utf-8",
    );
    notify("DubCard exportada a CSV");
  };

  const exportXlsx = () => {
    if (!isTauri) {
      notify("La exportación XLSX está disponible en la app de escritorio");
      return;
    }
    void exportSave(buildExportRequest("xlsx")).then((dto) => {
      if (dto) notify(`DubCard / libro Excel exportado · ${dto.path}`);
    });
  };

  const exportPng = () => {
    if (!canExport) {
      notify("La DubCard necesita al menos 4 actores para exportar");
      return;
    }
    const canvas = document.createElement("canvas");
    canvas.width = 1920;
    canvas.height = 1080;
    const context = canvas.getContext("2d");
    if (!context) {
      notify("No se pudo crear el lienzo de exportación");
      return;
    }
    const background = light ? "#f8f3e7" : "#07080a";
    const foreground = light ? "#16181c" : "#ffffff";
    const muted = light ? "#6d6a61" : "rgba(255,255,255,0.55)";
    const accent = "#d9b56b";

    context.fillStyle = background;
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.fillStyle = accent;
    context.fillRect(84, 78, 4, 64);
    context.fillStyle = muted;
    context.font = "600 22px Inter, Arial, sans-serif";
    context.fillText("DOBLAJE · ESPAÑOL", 110, 104);
    context.fillStyle = foreground;
    context.font = "700 64px Inter, Arial, sans-serif";
    context.fillText(snapshot.title, 110, 180);
    context.fillStyle = accent;
    context.font = "500 22px Inter, Arial, sans-serif";
    context.fillText("PAU◉TA STUDIO · DUBCARD", 110, 224);

    context.fillStyle = muted;
    context.font = "400 20px Inter, Arial, sans-serif";
    context.fillText(snapshot.director || "Dirección", 1500, 120);
    context.fillText(snapshot.translator || "Traducción", 1500, 152);
    context.fillText(snapshot.mixer || "Mezcla", 1500, 184);

    const half = Math.ceil(actors.length / 2);
    const columns = [actors.slice(0, half), actors.slice(half)];
    columns.forEach((column, columnIndex) => {
      const x = 110 + columnIndex * 850;
      let y = 320;
      for (const actor of column) {
        context.strokeStyle = light ? "rgba(0,0,0,0.14)" : "rgba(255,255,255,0.14)";
        context.beginPath();
        context.moveTo(x, y + 52);
        context.lineTo(x + 720, y + 52);
        context.stroke();
        context.fillStyle = muted;
        context.font = "400 20px Inter, Arial, sans-serif";
        context.fillText(actor.characters.join(" / "), x, y + 34);
        context.fillStyle = foreground;
        context.font = "600 22px Inter, Arial, sans-serif";
        context.textAlign = "right";
        context.fillText(actor.actor, x + 720, y + 34);
        context.textAlign = "left";
        y += 72;
      }
    });

    context.fillStyle = muted;
    context.font = "400 18px Inter, Arial, sans-serif";
    context.fillText("PAU◉TA Studio · com.pauta.studio", 110, 1010);
    context.fillStyle = accent;
    context.fillRect(1740, 984, 18, 18);

    if (logoUrl) {
      const image = new Image();
      image.onload = () => {
        context.drawImage(image, 1390, 900, 420, 120);
        downloadDataUrl(`${snapshot.title.replace(/\s+/g, "-")}-DUBCARD.png`, canvas.toDataURL("image/png"));
        notify("DubCard PNG exportada");
      };
      image.src = logoUrl;
      return;
    }
    downloadDataUrl(`${snapshot.title.replace(/\s+/g, "-")}-DUBCARD.png`, canvas.toDataURL("image/png"));
    notify("DubCard PNG exportada");
  };

  return (
    <div className="flex min-h-0 flex-1">
      <section className="flex min-w-0 flex-1 flex-col bg-canvas">
        <div className="flex flex-wrap items-center gap-3 border-b border-line bg-surface-1 px-4 py-2.5">
          <div>
            <div className="pt-label">DubCard</div>
            <div className="mt-0.5 text-[12px] text-ink">Ficha para plataforma</div>
          </div>
          <div className="ml-auto flex items-center gap-1.5">
            <button type="button" className="pt-button h-7 px-2" onClick={() => notify("BMP legacy se genera en F6/F7")}>
              <Icon name="download" size={12} />
              BMP
            </button>
            <button type="button" className="pt-button h-7 px-2" onClick={exportPng}>
              <Icon name="download" size={12} />
              PNG
            </button>
            <button type="button" className="pt-button h-7 px-2" onClick={exportCsv}>
              <Icon name="download" size={12} />
              CSV
            </button>
            <button type="button" className="pt-button h-7 px-2" onClick={exportXlsx}>
              <Icon name="download" size={12} />
              XLSX
            </button>
            <button
              type="button"
              className="pt-button-primary h-7 px-2"
              onClick={() => {
                if (!canExport) {
                  notify("La DubCard necesita al menos 4 actores para exportar");
                  return;
                }
                window.print();
              }}
            >
              <Icon name="download" size={12} />
              PDF / Imprimir
            </button>
          </div>
        </div>

        <div className="flex flex-1 items-center justify-center overflow-auto p-6">
          <div
            className="aspect-video w-full max-w-[980px] origin-center overflow-hidden rounded-lg border border-line-strong shadow-dialog transition-transform"
            style={{ transform: `scale(${zoom})` }}
          >
            <div
              className="flex h-full flex-col p-[3.5%]"
              style={{
                background: light ? "#f8f3e7" : "#07080a",
                color: light ? "#16181c" : "#ffffff",
              }}
            >
              <div className="flex items-start justify-between">
                <div>
                  <div className="text-[8px] uppercase tracking-[0.28em] opacity-45">Doblaje · Español</div>
                  <div className="mt-1 font-sans text-[clamp(16px,2.4vw,30px)] font-semibold leading-tight tracking-tight">
                    {snapshot.title}
                  </div>
                  <div className="mt-1 text-[8px] uppercase tracking-[0.2em] text-[#d9b56b]">
                    PAU◉TA Studio · DubCard
                  </div>
                </div>
                <div className="text-right text-[8px] opacity-55">
                  <div>{snapshot.director || "Dirección"}</div>
                  <div>{snapshot.translator || "Traducción"}</div>
                  <div>{snapshot.mixer || "Mezcla"}</div>
                </div>
              </div>

              <div className="mt-[4%] grid flex-1 grid-cols-2 gap-x-[8%] gap-y-1">
                <div className="space-y-[1.4%]">
                  {actors.slice(0, Math.ceil(actors.length / 2)).map((item) => (
                    <div key={item.actor} className="flex items-baseline gap-2 border-b border-current/10 pb-[1%]">
                      <span className="min-w-0 flex-1 truncate text-[clamp(7px,0.95vw,12px)] opacity-60">
                        {item.characters.join(" / ")}
                      </span>
                      <span className="font-mono text-[clamp(7px,0.9vw,11px)] opacity-90">{item.actor}</span>
                    </div>
                  ))}
                </div>
                <div className="space-y-[1.4%]">
                  {actors.slice(Math.ceil(actors.length / 2)).map((item) => (
                    <div key={item.actor} className="flex items-baseline gap-2 border-b border-current/10 pb-[1%]">
                      <span className="min-w-0 flex-1 truncate text-[clamp(7px,0.95vw,12px)] opacity-60">
                        {item.characters.join(" / ")}
                      </span>
                      <span className="font-mono text-[clamp(7px,0.9vw,11px)] opacity-90">{item.actor}</span>
                    </div>
                  ))}
                  {logoUrl ? (
                    <img src={logoUrl} alt="Logo" className="mt-3 h-10 w-auto object-contain" />
                  ) : null}
                </div>
              </div>

              <div className="mt-auto flex items-end justify-between border-t border-current/10 pt-[2%]">
                <div className="text-[8px] opacity-35">PAU◉TA Studio · com.pauta.studio</div>
                <div className="flex items-center gap-1.5">
                  <div className="h-3 w-3 rounded-sm bg-[#d9b56b]" />
                  <span className="text-[8px] uppercase tracking-[0.22em] opacity-50">
                    {canExport ? "Doblaje" : "Faltan actores"}
                  </span>
                </div>
              </div>
            </div>
          </div>
        </div>

        {!canExport ? (
          <div className="mx-4 mb-4 rounded border border-warning/30 bg-warning/10 px-3 py-2 text-[10px] text-warning">
            La ficha necesita al menos 4 actores. Asigna actores en El Gráfico → Cast o en Convocatorias.
          </div>
        ) : null}
      </section>

      <aside className="flex w-[300px] shrink-0 flex-col border-l border-line bg-surface-1 p-3">
        <div className="pt-label">Ajustes de ficha</div>

        <label className="mt-3 block">
          <span className="mb-1 flex justify-between text-[10px] text-ink-3">
            <span>Número de actores</span>
            <span className="font-mono text-brass">{actorCount}</span>
          </span>
          <input
            type="range"
            min={4}
            max={10}
            value={actorCount}
            onChange={(event) => setActorCount(Number(event.target.value))}
            className="w-full accent-[var(--pt-accent)]"
          />
          <span className="mt-1 flex justify-between font-mono text-[9px] text-ink-3">
            <span>4</span>
            <span>{actors.length} seleccionados</span>
            <span>10</span>
          </span>
        </label>

        <label className="mt-3 block">
          <span className="mb-1 flex justify-between text-[10px] text-ink-3">
            <span>Zoom</span>
            <span className="font-mono text-brass">{Math.round(zoom * 100)}%</span>
          </span>
          <input
            type="range"
            min={0.5}
            max={1.2}
            step={0.05}
            value={zoom}
            onChange={(event) => setZoom(Number(event.target.value))}
            className="w-full accent-[var(--pt-accent)]"
          />
        </label>

        <button
          type="button"
          className="pt-button mt-3 w-full justify-between text-[10px]"
          onClick={() => setLight((value) => !value)}
        >
          <span>Tema de ficha</span>
          <span className="font-mono text-brass">{light ? "claro" : "oscuro"}</span>
        </button>

        <div className="mt-3 min-h-0 flex-1 overflow-y-auto">
          {actors.map((item, index) => (
            <div
              key={item.actor}
              className="mb-1.5 flex items-center gap-2 rounded border border-line bg-surface-2 px-2 py-1.5 text-[10px]"
            >
              <span className="w-4 font-mono text-[9px] text-ink-3">{String(index + 1).padStart(2, "0")}</span>
              <span className="min-w-0 flex-1 truncate text-ink-2">{item.actor}</span>
              <span className="font-mono text-[9px] text-brass">{item.takes}</span>
            </div>
          ))}
        </div>

        <div className="mt-2 rounded border border-line bg-surface-2 p-2.5 text-[10px] leading-relaxed text-ink-3">
          {dubCard?.message || "Los actores se ordenan por número de takes. La selección se guarda en el proyecto y no altera el reparto de Convocatorias."}
        </div>

        <input
          ref={logoInput}
          type="file"
          accept="image/png,image/svg+xml,image/jpeg"
          className="hidden"
          onChange={(event) => {
            const file = event.target.files?.[0];
            if (!file) return;
            setLogoUrl(URL.createObjectURL(file));
            notify(`Logo cargado: ${file.name}`);
          }}
        />
        <button
          type="button"
          className="pt-button mt-2 w-full justify-center text-[10px]"
          onClick={() => logoInput.current?.click()}
        >
          <Icon name="download" size={12} />
          Cambiar logo (560×160)
        </button>
        {logoUrl ? (
          <button
            type="button"
            className="pt-button mt-1 w-full justify-center text-[10px] text-danger"
            onClick={() => setLogoUrl(null)}
          >
            Quitar logo
          </button>
        ) : null}
      </aside>
    </div>
  );
}
