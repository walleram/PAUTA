import { useEffect, useState } from "react";

/**
 * Splash de arranque con la identidad v2. Permanece el tiempo justo para que
 * el WebView pinte el primer frame y se desvanece; no bloquea la carga del
 * motor ni de los comandos IPC.
 */
export function SplashScreen() {
  const [phase, setPhase] = useState<"visible" | "leaving" | "done">("visible");

  useEffect(() => {
    const leave = window.setTimeout(() => setPhase("leaving"), 950);
    const done = window.setTimeout(() => setPhase("done"), 1380);
    return () => {
      window.clearTimeout(leave);
      window.clearTimeout(done);
    };
  }, []);

  if (phase === "done") {
    return null;
  }

  return (
    <div
      className={[
        "fixed inset-0 z-[100] flex items-center justify-center overflow-hidden bg-[#121214] transition-opacity duration-400",
        phase === "leaving" ? "pointer-events-none opacity-0" : "opacity-100",
      ].join(" ")}
      aria-label="Iniciando PAU◉TA Studio"
      role="status"
    >
      <img
        src="/pauta-1.0.0-splash.png"
        alt=""
        className="absolute inset-0 h-full w-full object-cover"
        draggable={false}
      />
      <div className="absolute inset-x-0 bottom-8 flex flex-col items-center gap-3">
        <div className="h-[2px] w-36 overflow-hidden rounded-full bg-white/12">
          <span className="pt-splash-bar block h-full w-1/3 rounded-full bg-[#0a84ff]" />
        </div>
        <span className="font-mono text-[9px] uppercase tracking-[0.32em] text-white/35">
          Cargando estudio
        </span>
      </div>
    </div>
  );
}
