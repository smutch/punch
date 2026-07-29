// Custom task dropdown (not native <datalist>): under a dark Tauri window theme
// (needed for visible macOS traffic lights when unfocused) WKWebView renders the
// native datalist popup inconsistently — dark then light bg with unmoved text.
// See .pi/notes/macos-traffic-lights-datalist-investigation.md.
import { useEffect, useMemo, useRef, useState } from "react";
import "./TaskInput.css";

export function TaskInput({
  value,
  options,
  onChange,
  onSubmit,
  onBlur,
  placeholder,
}: {
  value: string;
  options: string[];
  onChange: (v: string) => void;
  onSubmit?: () => void;
  onBlur?: () => void;
  placeholder?: string;
}) {
  const [open, setOpen] = useState(false);
  const [highlight, setHighlight] = useState(-1);
  const wrapRef = useRef<HTMLDivElement>(null);

  const filtered = useMemo(() => {
    const q = value.trim().toLowerCase();
    if (!q) return options;
    return options.filter((o) => o.toLowerCase().includes(q));
  }, [options, value]);

  useEffect(() => {
    setHighlight(-1);
  }, [value, options]);

  useEffect(() => {
    function onDoc(e: MouseEvent) {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) {
        setOpen(false);
        onBlur?.();
      }
    }
    document.addEventListener("mousedown", onDoc);
    return () => document.removeEventListener("mousedown", onDoc);
  }, [onBlur]);

  function choose(name: string) {
    onChange(name);
    setOpen(false);
  }

  return (
    <div className="task-input-wrap" ref={wrapRef}>
      <input
        className="task-input"
        type="text"
        placeholder={placeholder}
        value={value}
        onChange={(e) => {
          onChange(e.currentTarget.value);
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown") {
            e.preventDefault();
            if (!open) setOpen(true);
            setHighlight((h) => Math.min(h + 1, filtered.length - 1));
          } else if (e.key === "ArrowUp") {
            e.preventDefault();
            setHighlight((h) => Math.max(h - 1, -1));
          } else if (e.key === "Enter") {
            if (open && highlight >= 0 && filtered[highlight]) {
              e.preventDefault();
              choose(filtered[highlight]);
            }
            onSubmit?.();
          } else if (e.key === "Escape") {
            setOpen(false);
          }
        }}
      />
      {open && filtered.length > 0 && (
        <ul className="task-dropdown">
          {filtered.map((t, i) => (
            <li
              key={t}
              className={highlight === i ? "highlighted" : ""}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => choose(t)}
            >
              {t}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
