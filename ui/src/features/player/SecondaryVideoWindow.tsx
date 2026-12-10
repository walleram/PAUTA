import { useEffect, useRef, useState } from "react";
import { mediaFrame, mediaState, type MediaStateDto } from "../../lib/ipc";

/**
 * Ventana secundaria de vídeo (segundo monitor).
 *
 * No comparte estado React con la ventana principal: libVLC vive en Rust y
 * entrega los frames/estado a cualquier webview. La ventana principal conserva
 * el foco y el control por teclado.
 */
export function SecondaryVideoWindow() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [state, setState] = useState<MediaStateDto | null>(null);

  useEffect(() => {
    let cancelled = false;
    let handle = 0;
    let last = 0;
    const canvas = canvasRef.current;
    const context = canvas?.getContext("2d");
    let width = 0;
    let height = 0;

    const tick = (time: number) => {
      if (cancelled) return;
      if (time - last >= 33 && context) {
        last = time;
        void mediaFrame().then((buffer) => {
          if (cancelled || !buffer || buffer.byteLength === 0 || !canvas || !context) return;
          if (width > 0 && height > 0 && (canvas.width !== width || canvas.height !== height)) {
            canvas.width = width;
            canvas.height = height;
          }
          const expected = width * height * 4;
          if (expected <= 0 || buffer.byteLength < expected) return;
          context.putImageData(
            new ImageData(new Uint8ClampedArray(buffer, 0, expected), width, height),
            0,
            0,
          );
        });
      }
      handle = window.requestAnimationFrame(tick);
    };

    const pollState = () => {
      if (cancelled) return;
      void mediaState().then((next) => {
        if (cancelled) return;
        setState(next);
        if (next && next.open) {
          width = next.width || 640;
          height = next.height || 360;
          if (canvas && (canvas.width !== width || canvas.height !== height)) {
            canvas.width = width;
            canvas.height = height;
          }
        }
      });
    };

    pollState();
    const stateTimer = window.setInterval(pollState, 250);
    handle = window.requestAnimationFrame(tick);
    return () => {
      cancelled = true;
      window.clearInterval(stateTimer);
      window.cancelAnimationFrame(handle);
    };
  }, []);

  const open = Boolean(state?.open);

  return (
    <div className="flex h-screen w-screen flex-col overflow-hidden bg-black text-white">
      <div className="flex h-8 shrink-0 items-center gap-2 border-b border-[#252c38] bg-[#0d1016] px-3 font-mono text-[10px] uppercase tracking-[0.14em] text-[#94a3b8]">
        <span className="h-1.5 w-1.5 rounded-full bg-[#4ade80]" />
        PAU·TA · Segundo monitor
        <span className="ml-auto normal-case tracking-normal text-[#64748b]">
          {state?.path ? state.path.split(/[\\/]/).pop() : "sin vídeo"}
        </span>
      </div>
      <div className="relative flex min-h-0 flex-1 items-center justify-center">
        <canvas
          ref={canvasRef}
          className="max-h-full max-w-full object-contain"
          aria-label="Vídeo de PAU·TA en segundo monitor"
        />
        {!open ? (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-[radial-gradient(circle_at_50%_40%,#1b2431,#05070a_70%)] text-[#64748b]">
            <span className="font-mono text-[12px] uppercase tracking-[0.18em]">Sin vídeo abierto</span>
            <span className="text-[10px]">Abre un vídeo en la ventana principal de PAU·TA</span>
          </div>
        ) : null}
      </div>
    </div>
  );
}
