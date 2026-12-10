import { useEffect, useState } from "react";
import { BrandMark } from "./Brand";
import { FpsSelector } from "./FpsSelector";
import { Icon } from "./Icons";
import { macroBank } from "../data/demo";
import { cx } from "../lib/format";
import type { TakeMode } from "../lib/macros";
import type { ProjectCounters, TcOffsetSource, ViewId } from "../types";

/**
 * Consola de la Vista Clásica MR2, con lenguaje visual de estudio moderno.
 *
 * Se conservan las posiciones y atajos originales del keypad (1–9, 0, «.»).
 * Los controles nuevos del módulo central solo añaden Frame ±1, loop IN/OUT y
 * canales de audio al mismo flujo de transporte.
 */
interface ClassicConsoleProps {
  counters: ProjectCounters;
  rolls: number;
  fps: string;
  onFpsChange: (fps: string) => void;
  rate: number;
  onRateChange: (rate: number) => void;
  audioMode: "audio1" | "audio2" | "stereo";
  onAudioMode: (mode: "audio1" | "audio2" | "stereo") => void;
  takeMode: TakeMode;
  shortTcMinutes: boolean;
  onToggleShortTc?: () => void;
  secondsStep: number;
  slots: number;
  tcOffsetFrames: number;
  tcOffsetSource: TcOffsetSource;
  hasMedia: boolean;
  audio: {
    leftMute: boolean;
    rightMute: boolean;
    leftSolo: boolean;
    rightSolo: boolean;
  };
  onCalibrate: () => void;
  onMacro: (id: string) => void;
  onNotify: (message: string) => void;
  onRefresh: () => void;
  onSync: () => void;
  onNavigate: (view: ViewId) => void;
}

function transport(action: string) {
  window.dispatchEvent(new CustomEvent<string>("pauta:mr2-transport", { detail: action }));
}

const physicalKeyMap: Record<string, string> = {
  "1": "1",
  "2": "2",
  "3": "3",
  "4": "4",
  "5": "5",
  "6": "6",
  "7": "7",
  "8": "8",
  "9": "9",
  "0": "0",
  ".": ".",
  Decimal: ".",
};

function TechReadout({
  value,
  label,
  fill,
  title,
  gridColumn,
  gridRow,
}: {
  value: string | number;
  label: string;
  fill: number;
  title: string;
  gridColumn: number;
  gridRow: number;
}) {
  return (
    <div className="mr2-tech-readout" style={{ gridColumn, gridRow }} title={title}>
      <span className="mr2-tech-value">{value}</span>
      <span className="mr2-tech-meter">
        <span style={{ width: `${Math.max(4, Math.min(100, fill))}%` }} />
      </span>
      <span className="mr2-tech-label">{label}</span>
    </div>
  );
}

function ChannelControl({
  label,
  mute,
  solo,
  onMute,
  onSolo,
}: {
  label: string;
  mute: boolean;
  solo: boolean;
  onMute: () => void;
  onSolo: () => void;
}) {
  return (
    <div className="mr2-channel">
      <span className="mr2-channel-name">{label}</span>
      <button
        type="button"
        className="mr2-channel-btn"
        data-kind="solo"
        data-on={solo}
        aria-pressed={solo}
        title={`${label} · Solo`}
        onClick={onSolo}
      >
        S
      </button>
      <button
        type="button"
        className="mr2-channel-btn"
        data-kind="mute"
        data-on={mute}
        aria-pressed={mute}
        title={`${label} · Mute`}
        onClick={onMute}
      >
        M
      </button>
    </div>
  );
}

export function ClassicConsole({
  counters,
  rolls,
  fps,
  onFpsChange,
  rate,
  onRateChange,
  audioMode,
  onAudioMode,
  takeMode,
  shortTcMinutes,
  onToggleShortTc,
  secondsStep,
  slots,
  tcOffsetFrames,
  tcOffsetSource,
  hasMedia,
  audio,
  onCalibrate,
  onMacro,
  onNotify,
  onRefresh,
  onSync,
  onNavigate,
}: ClassicConsoleProps) {
  const [menu, setMenu] = useState<"comandos" | "opciones" | null>(null);
  const [source, setSource] = useState<"propio" | "video">("propio");
  const [pressedKey, setPressedKey] = useState<string | null>(null);

  useEffect(() => {
    const isTyping = (target: EventTarget | null) => {
      const element = target as HTMLElement | null;
      return (
        element?.tagName === "INPUT" ||
        element?.tagName === "TEXTAREA" ||
        Boolean(element?.isContentEditable)
      );
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.metaKey || event.ctrlKey || event.altKey || isTyping(event.target)) return;
      const key = physicalKeyMap[event.key];
      if (key) setPressedKey(key);
    };
    const onKeyUp = (event: KeyboardEvent) => {
      const key = physicalKeyMap[event.key];
      if (key) setPressedKey((current) => (current === key ? null : current));
    };
    const clear = () => setPressedKey(null);
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    window.addEventListener("blur", clear);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
      window.removeEventListener("blur", clear);
    };
  }, []);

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

  const press = (key: string) => (pressedKey === key ? "true" : "false");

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
        <div className="mr2-console-frame w-[clamp(300px,27%,352px)] shrink-0 p-2">
          <div
            className="grid h-full gap-1.5"
            style={{
              gridTemplateColumns: "1fr 1fr 1fr 1.7fr 0.78fr",
              gridTemplateRows: "1fr 1fr 1fr 1.16fr",
            }}
          >
            <button
              type="button"
              className="mr2-key"
              data-pressed={press("7")}
              style={{ gridColumn: 1, gridRow: 1 }}
              title="Ralentizar y bajar volumen (7)"
              onClick={() => transport("speed-down")}
            >
              <span className="mr2-key-legend">7</span>
              <span className="mr2-key-body">
                <Icon name="speed-down" size={18} />
              </span>
            </button>
            <button
              type="button"
              className="mr2-key"
              data-pressed={press("8")}
              style={{ gridColumn: 2, gridRow: 1 }}
              title="Velocidad normal y salir del loop (8)"
              onClick={() => transport("speed-normal")}
            >
              <span className="mr2-key-legend">8</span>
              <span className="mr2-key-body">
                <Icon name="speed-normal" size={17} />
              </span>
            </button>
            <button
              type="button"
              className="mr2-key"
              data-pressed={press("9")}
              style={{ gridColumn: 3, gridRow: 1 }}
              title="Acelerar y subir volumen (9)"
              onClick={() => transport("speed-up")}
            >
              <span className="mr2-key-legend">9</span>
              <span className="mr2-key-body">
                <Icon name="speed-up" size={18} />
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
                <span className="mr2-cmd-bar" />
                <span className="mr2-cmd-label">Comandos</span>
              </button>
              {menu === "comandos" ? (
                <div className="mr2-menu absolute bottom-full left-0 z-50 mb-2 w-[360px] max-w-[70vw]">
                  <div className="mr2-menu-head">
                    <span>Comandos F1–F12</span>
                    <span className="mr2-menu-chip">{takeMode}</span>
                  </div>
                  <div className="grid grid-cols-2 gap-1">
                    {macroBank.map((macro) => (
                      <button
                        key={macro.id}
                        type="button"
                        className="mr2-menu-item"
                        onClick={() => runMacroAndClose(macro.id)}
                        title={macro.hint}
                      >
                        <span className="mr2-menu-key">{macro.key}</span>
                        <span className="truncate">{macro.label}</span>
                      </button>
                    ))}
                  </div>
                </div>
              ) : null}
            </div>
            <TechReadout
              value={Math.round(slots)}
              label="SLOTS"
              fill={100}
              title="Slots de sincronía"
              gridColumn={5}
              gridRow={1}
            />

            <button
              type="button"
              className="mr2-key"
              data-pressed={press("4")}
              style={{ gridColumn: 1, gridRow: 2 }}
              title="Retroceder 5 minutos (4)"
              onClick={() => transport("back-5min")}
            >
              <span className="mr2-key-legend">4</span>
              <span className="mr2-key-body">
                <Icon name="skip-back" size={20} />
              </span>
            </button>
            <button
              type="button"
              className="mr2-key"
              data-pressed={press("5")}
              style={{ gridColumn: 2, gridRow: 2 }}
              title="Pausa (5)"
              onClick={() => transport("pause")}
            >
              <span className="mr2-key-legend">5</span>
              <span className="mr2-key-body">
                <Icon name="pause" size={18} />
              </span>
            </button>
            <button
              type="button"
              className="mr2-key"
              data-pressed={press("6")}
              style={{ gridColumn: 3, gridRow: 2 }}
              title="Avanzar 5 minutos (6)"
              onClick={() => transport("forward-5min")}
            >
              <span className="mr2-key-legend">6</span>
              <span className="mr2-key-body">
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
                <span className="mr2-cmd-bar" />
                <span className="mr2-cmd-label">Opciones</span>
              </button>
              {menu === "opciones" ? (
                <div className="mr2-menu absolute bottom-full left-0 z-50 mb-2 w-[250px] max-w-[70vw]">
                  <div className="mr2-menu-head">
                    <span>Opciones</span>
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
                        className="mr2-menu-item"
                        onClick={item.run}
                      >
                        {item.label}
                      </button>
                    ))}
                  </div>
                </div>
              ) : null}
            </div>
            <TechReadout
              value={Math.round(secondsStep)}
              label="PASO"
              fill={34}
              title={`Paso de ±${Math.round(secondsStep)} segundos`}
              gridColumn={5}
              gridRow={2}
            />

            <button
              type="button"
              className="mr2-key"
              data-pressed={press("1")}
              style={{ gridColumn: 1, gridRow: 3 }}
              title={`Retroceder ${secondsStep} segundos (1)`}
              onClick={() => transport("back-5")}
            >
              <span className="mr2-key-legend">1</span>
              <span className="mr2-key-body mr2-key-inline">
                <Icon name="back" size={13} />
                <span className="mr2-key-sub">-{secondsStep}"</span>
              </span>
            </button>
            <button
              type="button"
              className="mr2-key"
              data-pressed={press("2")}
              style={{ gridColumn: 2, gridRow: 3 }}
              title="Play (2)"
              onClick={() => transport("play")}
            >
              <span className="mr2-key-legend">2</span>
              <span className="mr2-key-body">
                <Icon name="play" size={18} />
              </span>
            </button>
            <button
              type="button"
              className="mr2-key"
              data-pressed={press("3")}
              style={{ gridColumn: 3, gridRow: 3 }}
              title={`Avanzar ${secondsStep} segundos (3)`}
              onClick={() => transport("forward-5")}
            >
              <span className="mr2-key-legend">3</span>
              <span className="mr2-key-body mr2-key-inline">
                <Icon name="forward" size={13} />
                <span className="mr2-key-sub">+{secondsStep}"</span>
              </span>
            </button>

            <div className="relative flex flex-col gap-0.5" style={{ gridColumn: 4, gridRow: 3 }}>
              <button
                type="button"
                className="mr2-key mr2-cmd min-h-0 w-full flex-1"
                title={
                  tcOffsetSource === "none"
                    ? "Calibrar TC: no hay Start TC embebido · pulsa para escribir el TC quemado"
                    : `Calibrar TC · offset ${tcOffsetFrames} f (${tcOffsetSource})`
                }
                onClick={onCalibrate}
              >
                <span className="mr2-cmd-bar" />
                <span className="mr2-cmd-label">
                  <span className="flex items-center gap-1">
                    <Icon name="refresh" size={10} />
                    Syncro / TC
                  </span>
                </span>
              </button>
              {tcOffsetSource === "none" && hasMedia ? (
                <span className="mr2-sync-badge mr2-sync-badge-warn" title="Calibra con Syncro / TC">
                  SIN TC EMBEBIDO · CALIBRAR
                </span>
              ) : tcOffsetSource === "embedded" ? (
                <span
                  className="mr2-sync-badge mr2-sync-badge-auto"
                  title={`Start TC embebido · offset ${tcOffsetFrames} frames`}
                >
                  SINCRO AUTO (METADATOS)
                </span>
              ) : tcOffsetSource === "manual" ? (
                <span className="mr2-sync-badge" title={`Offset ${tcOffsetFrames} frames`}>
                  TC MANUAL {tcOffsetFrames >= 0 ? "+" : ""}
                  {tcOffsetFrames} f
                </span>
              ) : null}
            </div>
            <div style={{ gridColumn: 5, gridRow: 3 }} className="min-h-0">
              <FpsSelector
                fps={fps}
                onChange={onFpsChange}
                variant="classic"
                placement="up"
                align="right"
                className="h-full"
              />
            </div>

            <button
              type="button"
              className="mr2-key"
              data-pressed={press("0")}
              style={{ gridColumn: "1 / span 2", gridRow: 4 }}
              title={`Botón 0 · ${zeroLabel} (F2 cambia el modo)`}
              onClick={() => onMacro("0")}
            >
              <span className="mr2-key-legend">0</span>
              <span
                className={
                  zeroLabel === "REPLACE TC"
                    ? "mr2-key-body mr2-key-main text-[11px] font-semibold tracking-tight"
                    : "mr2-key-body mr2-key-main text-[13px] font-semibold tracking-tight"
                }
              >
                {zeroLabel}
              </span>
            </button>
            <button
              type="button"
              className="mr2-key"
              data-pressed={press(".")}
              style={{ gridColumn: 3, gridRow: 4 }}
              title="Insertar TC corto (.)"
              onClick={() => onMacro("numpad-decimal")}
            >
              <span className="mr2-key-legend">.</span>
              <span className="mr2-key-body mr2-key-main text-[12px] font-semibold">SEGS</span>
            </button>

            <div
              className="mr2-source-cell"
              style={{ gridColumn: "4 / span 2", gridRow: 4 }}
            >
              <span className="mr2-source-label">FUENTE</span>
              <div className="mr2-source-toggle">
                <button
                  type="button"
                  data-active={source === "propio"}
                  onClick={() => {
                    setSource("propio");
                    transport("source-propio");
                  }}
                  title="Fuente de audio propia"
                >
                  PROPIO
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
            </div>
          </div>
        </div>

        <div className="mr2-console-center flex min-w-0 flex-1 flex-col gap-1.5 px-2.5 py-2">
          <div className="mr2-center-top">
            <div className="mr2-count-group">
              <span className="mr2-count-label">ROLLOS</span>
              <span className="mr2-counter">{rolls}</span>
              <span className="mr2-count-sep" />
              <span className="mr2-count-label">TAKES</span>
              <span className="mr2-counter">{counters.effective}</span>
            </div>
            <div className="flex items-center gap-1.5">
              <select
                value={rate}
                onChange={(event) => onRateChange(Number(event.target.value))}
                className="mr2-fps-chip cursor-pointer bg-[#1e2430] text-[#f1f5f9]"
                title="Velocidad de reproducción · atajos 4/5/6"
              >
                {[0.5, 0.75, 1, 1.25, 1.5, 2].map((value) => (
                  <option key={value} value={value}>
                    {value}×
                  </option>
                ))}
              </select>
              <FpsSelector
                fps={fps}
                onChange={onFpsChange}
                variant="classic-chip"
                placement="up"
                align="right"
              />
            </div>
          </div>

          <div className="mr2-transport-row">
            <button
              type="button"
              className="mr2-mini-btn"
              onClick={() => transport("frame-back")}
              title="Retroceder un fotograma"
            >
              <Icon name="frame-back" size={11} />
              <span>FRAME −1</span>
            </button>
            <button
              type="button"
              className="mr2-mini-btn"
              onClick={() => transport("frame-forward")}
              title="Avanzar un fotograma"
            >
              <Icon name="frame-forward" size={11} />
              <span>FRAME +1</span>
            </button>
            <span className="mr2-mini-sep" aria-hidden="true" />
            <button
              type="button"
              className="mr2-mini-btn mr2-mini-btn-accent"
              onClick={() => transport("tc-in")}
              title="Marcar bucle IN en el fotograma actual"
            >
              <Icon name="loop-in" size={11} />
              <span>IN</span>
            </button>
            <button
              type="button"
              className="mr2-mini-btn mr2-mini-btn-accent"
              onClick={() => transport("tc-out")}
              title="Marcar bucle OUT en el fotograma actual"
            >
              <Icon name="loop-out" size={11} />
              <span>OUT</span>
            </button>
          </div>

          <div className="mr2-source-toggle" title="Aislar pista/canal de audio">
            {(
              [
                ["audio1", "Audio1"],
                ["audio2", "Audio2"],
                ["stereo", "Estéreo"],
              ] as const
            ).map(([mode, label]) => (
              <button
                key={mode}
                type="button"
                data-active={audioMode === mode}
                onClick={() => onAudioMode(mode)}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="mr2-channel-row">
            <ChannelControl
              label="CH1"
              mute={audio.leftMute}
              solo={audio.leftSolo}
              onMute={() => transport("audio-left-mute")}
              onSolo={() => transport("audio-left-solo")}
            />
            <ChannelControl
              label="CH2"
              mute={audio.rightMute}
              solo={audio.rightSolo}
              onMute={() => transport("audio-right-mute")}
              onSolo={() => transport("audio-right-solo")}
            />
          </div>

          <div className="mr2-signature">
            <BrandMark size={13} color="#6f9bff" />
            <span>PAU·TA</span>
            <small>STUDIO</small>
          </div>
        </div>

        <div className="mr2-action-column w-[clamp(128px,12%,150px)] shrink-0">
          <button type="button" className="mr2-action" onClick={countTakes} title="Recalcular y contar takes">
            <Icon name="list" size={11} />
            <span>CONTAR TAKES</span>
          </button>
          <button
            type="button"
            className="mr2-action mr2-action-primary"
            onClick={() => onMacro("insert-take")}
            title="Insertar take en el cursor (siempre corta take)"
          >
            <Icon name="plus" size={11} />
            <span>INSERTA TAKE</span>
          </button>
          <button
            type="button"
            className="mr2-action"
            onClick={() => onMacro("rollo")}
            title="Insertar cabecera de rollo"
          >
            <Icon name="layers" size={11} />
            <span>INSERTA ROLLO</span>
          </button>
          <div className="mt-auto flex flex-col gap-1.5">
            <button
              type="button"
              className="mr2-action"
              onClick={() => {
                onRefresh();
                onNotify("El Gráfico se ha recalculado con el guion actual");
              }}
              title="Recalcular El Gráfico"
            >
              <Icon name="graph" size={11} />
              <span>CREAR GRÁFICO</span>
            </button>
            <button type="button" className="mr2-action" onClick={() => onNavigate("graph")} title="Abrir El Gráfico">
              <Icon name="table" size={11} />
              <span>VER GRÁFICO</span>
            </button>
          </div>
          <button
            type="button"
            aria-pressed={shortTcMinutes}
            className={cx("mr2-action", shortTcMinutes && "mr2-action-toggle")}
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
            <Icon name="clock" size={11} />
            <span>AÑADIR MINUTO</span>
          </button>
        </div>
      </div>
    </div>
  );
}
