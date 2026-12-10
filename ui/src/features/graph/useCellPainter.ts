import { useCallback, useEffect, useRef, type KeyboardEvent, type PointerEvent } from "react";
import type { GraphMark } from "../../types";

interface CellPainterConfig {
  paintMode: "mark" | "color";
  selectedMark: GraphMark;
  selectedColorHex: string;
  eraseMode: boolean;
  applyMark: (character: string, take: string, mark: GraphMark | null) => void;
  setCellColor: (character: string, take: string, color: string | null) => void;
}

interface ActiveStroke {
  erase: boolean;
  visited: Set<string>;
}

/**
 * Pintura por arrastre sobre las celdas de El Gráfico.
 *
 * Un `pointerdown` inicia el trazo y cada `pointerenter` pinta celdas nuevas
 * hasta que se suelta el botón. También expone un manejador de teclado para
 * conservar la accesibilidad de los botones.
 */
export function useCellPainter(config: CellPainterConfig) {
  const active = useRef<ActiveStroke | null>(null);

  useEffect(() => {
    const stop = () => {
      active.current = null;
    };
    window.addEventListener("pointerup", stop);
    window.addEventListener("pointercancel", stop);
    return () => {
      window.removeEventListener("pointerup", stop);
      window.removeEventListener("pointercancel", stop);
    };
  }, []);

  const apply = useCallback(
    (character: string, take: string, erase: boolean) => {
      if (config.paintMode === "color") {
        config.setCellColor(character, take, erase ? null : config.selectedColorHex || null);
      } else {
        config.applyMark(character, take, erase ? null : config.selectedMark);
      }
    },
    [config.applyMark, config.paintMode, config.selectedColorHex, config.selectedMark, config.setCellColor],
  );

  const eraseForClick = config.paintMode === "color" && (config.eraseMode || !config.selectedColorHex);

  const onPointerDown = useCallback(
    (character: string, take: string, event: PointerEvent<HTMLButtonElement>) => {
      if (event.button !== 0) return;
      event.preventDefault();
      const erase =
        config.paintMode === "color" ? config.eraseMode || !config.selectedColorHex : false;
      active.current = { erase, visited: new Set([`${character}\u0000${take}`]) };
      apply(character, take, erase);
    },
    [apply, config.eraseMode, config.paintMode, config.selectedColorHex],
  );

  const onPointerEnter = useCallback(
    (character: string, take: string) => {
      const stroke = active.current;
      if (!stroke) return;
      const key = `${character}\u0000${take}`;
      if (stroke.visited.has(key)) return;
      stroke.visited.add(key);
      apply(character, take, stroke.erase);
    },
    [apply],
  );

  const onKeyDown = useCallback(
    (character: string, take: string, event: KeyboardEvent<HTMLButtonElement>) => {
      if (event.key !== "Enter" && event.key !== " ") return;
      event.preventDefault();
      apply(character, take, eraseForClick);
    },
    [apply, eraseForClick],
  );

  return { onPointerDown, onPointerEnter, onKeyDown };
}
