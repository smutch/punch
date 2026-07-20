import "./ColorSwatches.css";

export const SWATCHES = [
  "#6FA97C",
  "#4C8A82",
  "#C79A44",
  "#BD5240",
  "#8A9490",
  "#7C8AC4",
  "#C47CB0",
  "#B5915A",
];

export function ColorSwatches({
  value,
  onChange,
  stopPropagation = false,
}: {
  value: string;
  onChange: (color: string) => void;
  stopPropagation?: boolean;
}) {
  return (
    <div className="swatches">
      {SWATCHES.map((s) => (
        <button
          key={s}
          type="button"
          className={`swatch${s === value ? " selected" : ""}`}
          style={{ background: s }}
          onClick={(e) => {
            if (stopPropagation) e.stopPropagation();
            onChange(s);
          }}
          aria-label={`color ${s}`}
        />
      ))}
    </div>
  );
}
