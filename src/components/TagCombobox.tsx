import { type CSSProperties, useEffect, useMemo, useState } from "react";
import { pillTextColor } from "../lib/color";
import "./TagCombobox.css";

export function TagCombobox({
  value,
  availableTags,
  onChange,
  placeholder = "+ add tag, press Enter",
  stopPropagation = false,
  variant = "segment",
  color,
}: {
  value: string[];
  availableTags: string[];
  onChange: (next: string[]) => void;
  placeholder?: string;
  stopPropagation?: boolean;
  variant?: "segment" | "project";
  color?: string;
}) {
  const [draft, setDraft] = useState("");
  const [open, setOpen] = useState(false);
  const [highlight, setHighlight] = useState(-1);

  const projectStyle = color
    ? ({ "--proj-color": color, color: pillTextColor(color) } as CSSProperties)
    : undefined;

  const filtered = useMemo(() => {
    const q = draft.trim().toLowerCase();
    const unused = availableTags.filter((t) => !value.includes(t));
    if (!q) return unused;
    return unused.filter((t) => t.toLowerCase().includes(q));
  }, [availableTags, value, draft]);

  useEffect(() => {
    setHighlight(-1);
  }, [draft, availableTags, value]);

  function add(name: string) {
    const norm = name.trim().toLowerCase();
    if (!norm || value.includes(norm)) {
      setDraft("");
      setOpen(false);
      return;
    }
    onChange([...value, norm]);
    setDraft("");
    setOpen(false);
  }

  function remove(i: number) {
    onChange(value.filter((_, idx) => idx !== i));
  }

  function wrapClick<T extends { stopPropagation: () => void }>(
    fn: () => void,
  ) {
    return (e: T) => {
      if (stopPropagation) e.stopPropagation();
      fn();
    };
  }

  return (
    <div className="tag-row">
      {value.map((t, i) => (
        <span
          className={
            variant === "project" ? "pill pill--proj" : "pill pill--seg"
          }
          style={variant === "project" ? projectStyle : undefined}
          key={`${t}-${i}`}
        >
          {t}
          <button type="button" onClick={wrapClick(() => remove(i))}>
            ×
          </button>
        </span>
      ))}
      <div className="tag-input-wrap">
        <input
          className="tag-input"
          type="text"
          placeholder={placeholder}
          value={draft}
          onChange={(e) => {
            setDraft(e.currentTarget.value);
            setOpen(true);
          }}
          onFocus={() => setOpen(true)}
          onBlur={() => setOpen(false)}
          onClick={stopPropagation ? (e) => e.stopPropagation() : undefined}
          onKeyDown={(e) => {
            if (stopPropagation) e.stopPropagation();
            if (e.key === "Enter") {
              e.preventDefault();
              if (open && highlight >= 0 && filtered[highlight]) {
                add(filtered[highlight]);
              } else {
                add(draft);
              }
            } else if (e.key === "ArrowDown") {
              e.preventDefault();
              if (!open) setOpen(true);
              setHighlight((h) => Math.min(h + 1, filtered.length - 1));
            } else if (e.key === "ArrowUp") {
              e.preventDefault();
              setHighlight((h) => Math.max(h - 1, -1));
            } else if (e.key === "Escape") {
              setOpen(false);
            }
          }}
        />
        {open && filtered.length > 0 && (
          <ul className="tag-dropdown">
            {filtered.map((t, i) => (
              <li
                key={t}
                className={highlight === i ? "highlighted" : ""}
                onMouseDown={(e) => e.preventDefault()}
                onClick={wrapClick(() => add(t))}
              >
                {variant === "segment" ? `#${t}` : t}
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
