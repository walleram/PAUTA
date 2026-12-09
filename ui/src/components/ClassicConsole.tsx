import { useState } from "react";
import { BrandMark, BrandWordmark } from "./Brand";
import { Icon } from "./Icons";
import { macroBank } from "../data/demo";
import { cx } from "../lib/format";
import type { TakeMode } from "../lib/macros";
import type { ProjectCounters, ViewId } from "../types";

/**
 * Consola física de la Vista Clásica MR2.
 *
 * Reproduce el teclado numérico y la botonera azul del MR2 Dubbing v3.3.
 * Los controles que actúan sobre el reproductor se envían a `VideoPanel`
 * mediante el evento `pauta:mr2-transport`; el resto reutiliza las macros y
 * las acciones del editor que ya existen en la aplicación.
 */
interface ClassicConsoleProps {
  counters: ProjectCounters;
  rolls: number;
  fps: string;
  takeMode: TakeMode;
  shortTcMinutes: boolean;
  onToggleShortTc?: () => void;
  secondsStep: number;
  slots: number;
  onMacro: (id: string) => void;
  onNotify: (message: string) => void;
  onRefresh: () => void;
  onSync: () => void;
  onNavigate: (view: ViewId) => void;
}

function transport(action: string) {
  window.dispatchEvent(new CustomEvent<string>("pauta:mr2-transport", { detail: action }));
}

function MiniBars({ heights, colors }: { heights: number[]; colors: string[] }) {
  return (
    <span className="flex items-end gap-[2px]" aria-hidden="true">
      {heights.map((height, index) => (
        <span
          key={index}
          className="w-[5px] rounded-[1px] shadow-[0_1px_1px_rgba(0,0,0,0.5)]"
          style={{ height: `${height}px`, background: colors[index] ?? colors[0] ?? "#fff" }}
        />
      ))}
    </span>
  );
}

function LedRail({ fill, on, label }: { fill: number; on: boolean; label: string }) {
  return (
    <span className="mr2-led-rail flex flex-col justify-end" title={label} aria-label={label}>
      <span
        className={on ? "mr2-led-on" : "mr2-led-dim"}
        style={{ height: `${Math.max(6, Math.min(100, fill))}%` }}
      />
    </span>
  );
}

export function ClassicConsole({
  counters,
  rolls,
  fps,
  takeMode,
  shortTcMinutes,
  onToggleShortTc,
  secondsStep,
  slots,
  onMacro,
  onNotify,
  onRefresh,
  onSync,
  onNavigate,
}: ClassicConsoleProps) {
  const [menu, setMenu] = useState<"comandos" | "opciones" | "sync" | null>(null);
  const [source, setSource] = useState<"propio" | "video">("propio");
  const [audio, setAudio] = useState({ a1: true, a2: true });

  const fpsNumber = Math.round(Number.parseFloat(fps) || 25);
  const zeroLabel =
    takeMode === "SOLO TC" ? "SOLO TC" : takeMode === "REPLACE TC" ? "REPLACE TC" : "PEGAR TAKE";

  const runMacroAndClose = (id: string) => {
    setMenu(null);
    onMacro(id);
  };

  const countTakes = () => {
    onRefresh();
    onNotify(`Conteo recalculado · ${counters.takes} takes · ${rolls} rollos`);
  };

  return (
    <div className="mr2-console relative h-[clamp(210px,29%,286px)] shrink-0 px-2 py-2">
      {menu ? (
        <button
          type="button"
          aria-label="Cerrar menú de la consola"
          className="fixed inset-0 z-40 cursor-default"
          onClick={() => setMenu(null)}
        />
      ) : null}

      <div className="flex h-full items-stretch gap-2">
        <div className="mr2-console-frame w-[clamp(300px,27%,352px)] shrink-0 p-1.5">
          <div
            className="grid h-full gap-1"
            style={{
              gridTemplateColumns: "1fr 1fr 1fr 1.7fr 0.78fr",
              gridTemplateRows: "1fr 1fr 1fr 1.16fr",
            }}
          >
            <button
              type="button"
              className="mr2-key"
              style={{ gridColumn: 1, gridRow: 1 }}
              title="Ralentizar y bajar volumen (7)"
              onClick={() => transport("speed-down")}
            >
              <span className="mr2-key-legend">7</span>
              <span className="mr2-key-body">
                <MiniBars
                  heights={[18, 12, 8, 5]}
                  colors={["#e8452e", "#f0a02a", "#e9dd31", "#3ddc4a"]}
                />
              </span>
            </button>
            <button
              type="button"
              className="mr2-key"
              style={{ gridColumn: 2, gridRow: 1 }}
              title="Velocidad normal y salir del loop (8)"
              onClick={() => transport("speed-normal")}
            >
              <span className="mr2-key-legend">8</span>
              <span className="mr2-key-body">
                <MiniBars
                  heights={[7, 13, 9, 16, 11]}
                  colors={["#e9e7e3", "#e9e7e3", "#e9e7e3", "#e9e7e3", "#e9e7e3"]}
                />
              </span>
            </button>
            <button
              type="button"
              className="mr2-key"
              style={{ gridColumn: 3, gridRow: 1 }}
              title="Acelerar y subir volumen (9)"
              onClick={() => transport("speed-up")}
            >
              <span className="mr2-key-legend">9</span>
              <span className="mr2-key-body">
                <MiniBars
                  heights={[5, 9, 13, 18]}
                  colors={["#3ddc4a", "#e9dd31", "#f0a02a", "#e8452e"]}
                />
              </span>
            </button>

            <div className="relative" style={{ gridColumn: 4, gridRow: 1 }}>
              <button
                type="button"
                className="mr2-key mr2-cmd h-full w-full"
                aria-haspopup="menu"
                aria-expanded={menu === "comandos"}
                title="Comandos y macros F1–F12"
                onClick={() => setMenu(menu === "comandos" ? null : "comandos")}
              >
                <span className="mr2-cmd-bar" style={{ background: "linear-gradient(180deg,#7ee7ff,#1aa6d8)" }} />
                <span className="mr2-cmd-label">Comandos</span>
              </button>
              {menu === "comandos" ? (
                <div className="absolute bottom-full left-0 z-50 mb-2 w-[360px] max-w-[70vw] border border-[#6f6c68] bg-[#dedcd8] p-2 shadow-[0_10px_30px_rgba(0,0,0,0.55)]">
                  <div className="mr2-font mb-1.5 flex items-center justify-between gap-2 text-[9px] uppercase tracking-[0.12em] text-[#3d3a37]">
                    <span>Comandos F1–F12</span>
                    <span className="rounded border border-[#8c8985] bg-[#f1efeb] px-1 py-0.5 font-mono">
                      {takeMode}
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-1">
                    {macroBank.map((macro) => (
                      <button
                        key={macro.id}
                        type="button"
                        className="flex items-center gap-1.5 border border-[#8c8985] bg-gradient-to-b from-[#fbfaf7] to-[#d6d4cf] px-1.5 py-1 text-left text-[9px] text-[#1d1b19] shadow-[inset_0_1px_0_#fff] hover:brightness-105"
                        onClick={() => runMacroAndClose(macro.id)}
                        title={macro.hint}
                      >
                        <span className="min-w-[26px] rounded bg-[#2f2d2b] px-1 py-0.5 text-center font-mono text-[8px] text-[#f4e7c7]">
                          {macro.key}
                        </span>
                        <span className="truncate">{macro.label}</span>
                      </button>
                    ))}
                  </div>
                </div>
              ) : null}
            </div>
            <div className="mr2-readout" style={{ gridColumn: 5, gridRow: 1 }} title="Slots de sincronía">
              <span>{Math.round(slots)}</span>
              <LedRail fill={100} on label={`${Math.round(slots)} slots`} />
            </div>

            <button
              type="button"
              className="mr2-key"
              style={{ gridColumn: 1, gridRow: 2 }}
              title="Retroceder 5 minutos (4)"
              onClick={() => transport("back-5min")}
            >
              <span className="mr2-key-legend">4</span>
              <span className="mr2-key-body text-white">
                <Icon name="skip-back" size={20} />
              </span>
            </button>
            <button
              type="button"
              className="mr2-key"
              style={{ gridColumn: 2, gridRow: 2 }}
              title="Pausa (5)"
              onClick={() => transport("pause")}
            >
              <span className="mr2-key-legend">5</span>
              <span className="mr2-key-body text-white">
                <Icon name="pause" size={18} />
              </span>
            </button>
            <button
              type="button"
              className="mr2-key"
              style={{ gridColumn: 3, gridRow: 2 }}
              title="Avanzar 5 minutos (6)"
              onClick={() => transport("forward-5min")}
            >
              <span className="mr2-key-legend">6</span>
              <span className="mr2-key-body text-white">
                <Icon name="skip-forward" size={20} />
              </span>
            </button>

            <div className="relative" style={{ gridColumn: 4, gridRow: 2 }}>
              <button
                type="button"
                className="mr2-key mr2-cmd h-full w-full"
                aria-haspopup="menu"
                aria-expanded={menu === "opciones"}
                title="Opciones del editor"
                onClick={() => setMenu(menu === "opciones" ? null : "opciones")}
              >
                <span className="mr2-cmd-bar" style={{ background: "linear-gradient(180deg,#2a3f8f,#0c1a52)" }} />
                <span className="mr2-cmd-label">Opciones</span>
              </button>
              {menu === "opciones" ? (
                <div className="absolute bottom-full left-0 z-50 mb-2 w-[250px] max-w-[70vw] border border-[#6f6c68] bg-[#dedcd8] p-2 shadow-[0_10px_30px_rgba(0,0,0,0.55)]">
                  <div className="mr2-font mb-1.5 text-[9px] uppercase tracking-[0.12em] text-[#3d3a37]">
                    Opciones
                  </div>
                  <div className="grid gap-1">
                    {[
                      {
                        label: "Onda de audio",
                        run: () => {
                          setMenu(null);
                          transport("waveform");
                        },
                      },
                      {
                        label: "Marcar TC IN del loop",
                        run: () => {
                          setMenu(null);
                          transport("tc-in");
                        },
                      },
                      {
                        label: "Marcar TC OUT del loop",
                        run: () => {
                          setMenu(null);
                          transport("tc-out");
                        },
                      },
                      {
                        label: "Limpiar loop (TC IN/OUT)",
                        run: () => {
                          setMenu(null);
                          transport("tc-clear");
                        },
                      },
                      {
                        label: "Seguir guion",
                        run: () => {
                          setMenu(null);
                          transport("follow-on");
                        },
                      },
                      {
                        label: "Re-pautar desde el cursor",
                        run: () => {
                          setMenu(null);
                          onSync();
                        },
                      },
                      {
                        label: "Guardar proyecto",
                        run: () => {
                          setMenu(null);
                          window.dispatchEvent(new Event("pauta:save-project"));
                        },
                      },
                      {
                        label: "Pantalla completa",
                        run: () => {
                          setMenu(null);
                          transport("fullscreen");
                        },
                      },
                    ].map((item) => (
                      <button
                        key={item.label}
                        type="button"
                        className="border border-[#8c8985] bg-gradient-to-b from-[#fbfaf7] to-[#d6d4cf] px-2 py-1 text-left text-[10px] text-[#1d1b19] shadow-[inset_0_1px_0_#fff] hover:brightness-105"
                        onClick={item.run}
                      >
                        {item.label}
                      </button>
                    ))}
                  </div>
                </div>
              ) : null}
            </div>
            <div className="mr2-readout" style={{ gridColumn: 5, gridRow: 2 }} title="Paso de ± segundos">
              <span>{Math.round(secondsStep)}</span>
              <LedRail fill={34} on label={`Paso ${Math.round(secondsStep)} s`} />
            </div>

            <button
              type="button"
              className="mr2-key"
              style={{ gridColumn: 1, gridRow: 3 }}
              title={`Retroceder ${secondsStep} segundos (1)`}
              onClick={() => transport("back-5")}
            >
              <span className="mr2-key-legend">1</span>
              <span className="mr2-key-body font-semibold">-{secondsStep}"</span>
            </button>
            <button
              type="button"
              className="mr2-key"
              style={{ gridColumn: 2, gridRow: 3 }}
              title="Play (2)"
              onClick={() => transport("play")}
            >
              <span className="mr2-key-legend">2</span>
              <span className="mr2-key-body text-white">
                <Icon name="play" size={18} />
              </span>
            </button>
            <button
              type="button"
              className="mr2-key"
              style={{ gridColumn: 3, gridRow: 3 }}
              title={`Avanzar ${secondsStep} segundos (3)`}
              onClick={() => transport("forward-5")}
            >
              <span className="mr2-key-legend">3</span>
              <span className="mr2-key-body font-semibold">+{secondsStep}"</span>
            </button>

            <div className="relative" style={{ gridColumn: 4, gridRow: 3 }}>
              <button
                type="button"
                className="mr2-key mr2-cmd h-full w-full"
                aria-haspopup="menu"
                aria-expanded={menu === "sync"}
                title="Sincronizar TC / offset y re-pautar"
                onClick={() => setMenu(menu === "sync" ? null : "sync")}
              >
                <span className="mr2-cmd-bar" style={{ background: "linear-gradient(180deg,#2a3f8f,#0c1a52)" }} />
                <span className="mr2-cmd-label">
                  <span className="flex items-center gap-1">
                    <Icon name="refresh" size={10} />
                    Syncro / TC
                  </span>
                </span>
              </button>
              {menu === "sync" ? (
                <div className="absolute bottom-full left-0 z-50 mb-2 w-[280px] max-w-[70vw] border border-[#6f6c68] bg-[#dedcd8] p-2 shadow-[0_10px_30px_rgba(0,0,0,0.55)]">
                  <div className="mr2-font mb-1.5 flex items-center justify-between text-[9px] uppercase tracking-[0.12em] text-[#3d3a37]">
                    <span>Sincro / TC · Offset</span>
                    <span className="rounded border border-[#8c8985] bg-[#f1efeb] px-1 py-0.5 font-mono">
                      {fps} fps
                    </span>
                  </div>
                  <div className="grid gap-1">
                    {[
                      {
                        label: "Re-sincronizar guion desde el cursor",
                        run: () => {
                          setMenu(null);
                          onSync();
                        },
                      },
                      {
                        label: "Marcar TC IN del loop",
                        run: () => {
                          setMenu(null);
                          transport("tc-in");
                        },
                      },
                      {
                        label: "Marcar TC OUT del loop",
                        run: () => {
                          setMenu(null);
                          transport("tc-out");
                        },
                      },
                      {
                        label: "Limpiar TC IN / TC OUT",
                        run: () => {
                          setMenu(null);
                          transport("tc-clear");
                        },
                      },
                    ].map((item) => (
                      <button
                        key={item.label}
                        type="button"
                        className="border border-[#8c8985] bg-gradient-to-b from-[#fbfaf7] to-[#d6d4cf] px-2 py-1 text-left text-[10px] text-[#1d1b19] shadow-[inset_0_1px_0_#fff] hover:brightness-105"
                        onClick={item.run}
                      >
                        {item.label}
                      </button>
                    ))}
                  </div>
                </div>
              ) : null}
            </div>
            <div className="mr2-readout" style={{ gridColumn: 5, gridRow: 3 }} title="Fotogramas por segundo">
              <span>{fpsNumber}</span>
              <LedRail fill={18} on={false} label={`${fps} fps`} />
            </div>

            <button
              type="button"
              className="mr2-key"
              style={{ gridColumn: "1 / span 2", gridRow: 4 }}
              title={`Botón 0 · ${zeroLabel} (F2 cambia el modo)`}
              onClick={() => onMacro("0")}
            >
              <span className="mr2-key-legend">0</span>
              <span
                className={
                  zeroLabel === "REPLACE TC"
                    ? "mr2-key-body text-[12px] font-semibold tracking-tight text-white"
                    : "mr2-key-body text-[15px] font-semibold tracking-tight text-white"
                }
              >
                {zeroLabel}
              </span>
            </button>
            <button
              type="button"
              className="mr2-key"
              style={{ gridColumn: 3, gridRow: 4 }}
              title="Insertar TC corto (.)"
              onClick={() => onMacro("numpad-decimal")}
            >
              <span className="mr2-key-legend">.</span>
              <span className="mr2-key-body text-[15px] font-semibold text-white">segs</span>
            </button>

            <div
              className="mr2-console-frame flex flex-col gap-1 p-1"
              style={{ gridColumn: "4 / span 2", gridRow: 4 }}
            >
              <div className="mr2-split-pill">
                <button
                  type="button"
                  data-active={source === "propio"}
                  onClick={() => {
                    setSource("propio");
                    transport("source-propio");
                  }}
                  title="Fuente de audio propia"
                >
                  Propio
                </button>
                <button
                  type="button"
                  data-active={source === "video"}
                  onClick={() => {
                    setSource("video");
                    transport("source-video");
                  }}
                  title="Audio del vídeo"
                >
                  VIDEO
                </button>
              </div>
              <div className="mr2-split-pill" data-tone="green">
                <button
                  type="button"
                  data-active={audio.a1}
                  onClick={() => {
                    const next = !audio.a1;
                    setAudio((value) => ({ ...value, a1: next }));
                    transport("audio-left");
                  }}
                  title="Canal de audio 1"
                >
                  Audio1
                </button>
                <button
                  type="button"
                  data-active={audio.a2}
                  onClick={() => {
                    const next = !audio.a2;
                    setAudio((value) => ({ ...value, a2: next }));
                    transport("audio-right");
                  }}
                  title="Canal de audio 2"
                >
                  Audio2
                </button>
              </div>
            </div>
          </div>
        </div>

        <div className="flex min-w-0 flex-1 flex-col items-center justify-center px-2">
          <div className="mr2-logo-plate flex items-center gap-2.5 px-4 py-2">
            <BrandMark size={26} color="#9fd0ff" />
            <div className="leading-none">
              <BrandWordmark
                size={24}
                textColor="#f3f1ed"
                markColor="#9fd0ff"
                className="mr2-burn"
              />
              <div className="mr2-font mt-1 text-[8px] uppercase tracking-[0.22em] text-[#cfcbc6]">
                Studio · Vista clásica
              </div>
            </div>
          </div>
          <div className="mr2-font mt-1.5 text-[8px] uppercase tracking-[0.18em] text-[#272523]">
            MR2 Dubbing v3.3 · compatibilidad clásica
          </div>
        </div>

        <div className="flex w-[clamp(128px,12%,150px)] shrink-0 flex-col gap-1">
          <button type="button" className="mr2-blue" onClick={countTakes} title="Recalcular y contar takes">
            CONTAR TAKES
          </button>
          <div className="mr2-font flex items-center justify-center gap-1 text-[9px] text-[#232120]">
            <span>Rlls:</span>
            <span className="mr2-counter">{rolls}</span>
            <span className="ml-1">Tks:</span>
            <span className="mr2-counter">{counters.effective}</span>
          </div>
          <button
            type="button"
            className="mr2-blue mt-1"
            onClick={() => onMacro("insert-take")}
            title="Insertar take en el cursor (siempre corta take)"
          >
            INSERTA TAKE
          </button>
          <button
            type="button"
            className="mr2-blue"
            onClick={() => onMacro("rollo")}
            title="Insertar cabecera de rollo"
          >
            INSERTA ROLLO
          </button>
          <div className="mt-auto flex flex-col gap-1">
            <button
              type="button"
              className="mr2-blue"
              onClick={() => {
                onRefresh();
                onNotify("El Gráfico se ha recalculado con el guion actual");
              }}
              title="Recalcular El Gráfico"
            >
              CREAR GRÁFICO
            </button>
            <button
              type="button"
              className="mr2-blue"
              onClick={() => onNavigate("graph")}
              title="Abrir El Gráfico"
            >
              VER GRÁFICO
            </button>
          </div>
          <button
            type="button"
            aria-pressed={shortTcMinutes}
            className={cx("mr2-blue", shortTcMinutes && "ring-2 ring-[#f2cf4a] ring-offset-1 ring-offset-[#6f6c6a]")}
            onClick={() => {
              if (onToggleShortTc) onToggleShortTc();
              else onNotify("TC corto: alterna (MM:SS) / (SS)");
            }}
            title={
              shortTcMinutes
                ? "Tecla . inserta (MM:SS) · pulsa para sólo segundos"
                : "Tecla . inserta (SS) · pulsa para minutos y segundos"
            }
          >
            AÑADIR minuto
          </button>
        </div>
      </div>
    </div>
  );
}
