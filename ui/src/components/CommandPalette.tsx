import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { Icon } from "./Icons";

export interface PaletteCommand {
  id: string;
  label: string;
  group: string;
  hint?: string;
  shortcut?: string;
  keywords?: string[];
  run: () => void;
}

interface CommandPaletteProps {
  open: boolean;
  commands: PaletteCommand[];
  onClose: () => void;
}

function normalize(value: string): string {
  return value
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
}

export function CommandPalette({ open, commands, onClose }: CommandPaletteProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState(0);

  useEffect(() => {
    if (!open) {
      return;
    }
    setQuery("");
    setSelected(0);
    const frame = requestAnimationFrame(() => inputRef.current?.focus());
    return () => cancelAnimationFrame(frame);
  }, [open]);

  const filtered = useMemo(() => {
    const needle = normalize(query.trim());
    if (!needle) {
      return commands;
    }
    return commands.filter((command) => {
      const haystack = normalize(
        [command.label, command.group, command.hint ?? "", ...(command.keywords ?? [])].join(" "),
      );
      return needle.split(/\s+/).every((part) => haystack.includes(part));
    });
  }, [commands, query]);

  const groups = useMemo(() => {
    const map = new Map<string, PaletteCommand[]>();
    for (const command of filtered) {
      const list = map.get(command.group) ?? [];
      list.push(command);
      map.set(command.group, list);
    }
    return [...map.entries()];
  }, [filtered]);

  useEffect(() => {
    setSelected((current) => Math.min(current, Math.max(filtered.length - 1, 0)));
  }, [filtered.length]);

  if (!open) {
    return null;
  }

  const run = (command: PaletteCommand | undefined) => {
    if (!command) {
      return;
    }
    command.run();
    onClose();
  };

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "Escape") {
      event.preventDefault();
      onClose();
      return;
    }
    if (event.key === "ArrowDown") {
      event.preventDefault();
      setSelected((current) => Math.min(current + 1, filtered.length - 1));
      return;
    }
    if (event.key === "ArrowUp") {
      event.preventDefault();
      setSelected((current) => Math.max(current - 1, 0));
      return;
    }
    if (event.key === "Enter") {
      event.preventDefault();
      run(filtered[selected]);
    }
  };

  let index = -1;

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-black/55 px-4 pt-[12vh] backdrop-blur-[6px]"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) {
          onClose();
        }
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Paleta de comandos"
        className="w-full max-w-[640px] overflow-hidden rounded-xl border border-line-strong bg-surface-2 shadow-dialog"
      >
        <div className="flex items-center gap-2.5 border-b border-line px-4 py-3">
          <Icon name="search" size={17} className="text-brass" />
          <input
            ref={inputRef}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={onKeyDown}
            placeholder="Busca un comando, take, personaje o ajuste…"
            aria-controls="palette-results"
            aria-activedescendant={filtered[selected] ? `palette-${filtered[selected].id}` : undefined}
            className="min-w-0 flex-1 bg-transparent text-[13px] text-ink outline-none placeholder:text-ink-3"
          />
          <span className="pt-kbd">Esc</span>
        </div>

        <div id="palette-results" className="max-h-[58vh] overflow-y-auto px-2 py-2" role="listbox">
          {groups.length === 0 ? (
            <div className="px-3 py-8 text-center text-[12px] text-ink-3">
              Sin resultados para “{query}”.
            </div>
          ) : (
            groups.map(([group, items]) => (
              <div key={group} className="mb-1.5">
                <div className="px-2 pb-1 pt-2 text-[9px] font-semibold uppercase tracking-[0.16em] text-ink-3">
                  {group}
                </div>
                {items.map((command) => {
                  index += 1;
                  const active = index === selected;
                  return (
                    <button
                      key={command.id}
                      id={`palette-${command.id}`}
                      type="button"
                      role="option"
                      aria-selected={active}
                      onMouseEnter={() => setSelected(index)}
                      onClick={() => run(command)}
                      className={[
                        "flex w-full items-center gap-2.5 rounded-md px-2.5 py-2 text-left transition-colors",
                        active ? "bg-surface-4 text-ink" : "text-ink-2 hover:bg-surface-3 hover:text-ink",
                      ].join(" ")}
                    >
                      <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded border border-line bg-surface-1">
                        <Icon name="command" size={12} className={active ? "text-brass" : "text-ink-3"} />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[12px]">{command.label}</span>
                        {command.hint ? (
                          <span className="block truncate text-[10px] text-ink-3">{command.hint}</span>
                        ) : null}
                      </span>
                      {command.shortcut ? <span className="pt-kbd shrink-0">{command.shortcut}</span> : null}
                    </button>
                  );
                })}
              </div>
            ))
          )}
        </div>

        <div className="flex items-center gap-3 border-t border-line px-4 py-2 text-[9px] text-ink-3">
          <span>
            <kbd className="pt-kbd">↑</kbd> <kbd className="pt-kbd">↓</kbd> navegar
          </span>
          <span>
            <kbd className="pt-kbd">↵</kbd> ejecutar
          </span>
          <span className="ml-auto font-mono uppercase tracking-[0.14em]">PAU◉TA Studio</span>
        </div>
      </div>
    </div>
  );
}
