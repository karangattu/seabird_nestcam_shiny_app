"use client";

import { usePulse } from "@/lib/use-pulse";
import { formatQualityLabel, type QualityItem } from "@/lib/annotation-data";

interface QualityControlProps {
  options: readonly QualityItem[];
  value: string;
  onChange: (value: string) => void;
}

// Placement and a more specific issue share one quality column. Preserve
// legacy start/end codes when reopening an existing draft or annotation.
export function QualityControl({ options, value, onChange }: QualityControlProps) {
  const good = value === "good_placement" || value === "start_good" || value === "end_good";
  const bad = !!value && !good;
  const issues = options.filter(({quality}) =>
    quality !== "good_placement" && quality !== "bad_placement" && !/^(start|end)_(good|bad)$/.test(quality),
  );
  const changes = options.filter(({quality}) => /^(start|end)_(good|bad)$/.test(quality));
  const legacyValue = /^(start|end)_(good|bad)$/.test(value);
  const unknown = value && !options.some(item => item.quality === value);

  const opening = usePulse(bad, 260);

  function issueButton({ quality }: QualityItem) {
    const selected = value === quality;
    return (
      <button
        key={quality}
        type="button"
        className={`filter-pill${selected ? " active" : ""}`}
        aria-pressed={selected}
        onClick={() => onChange(selected ? (good ? "good_placement" : "bad_placement") : quality)}
      >
        {formatQualityLabel(quality)}
      </button>
    );
  }

  return (
    <fieldset className="quality-control">
      <legend>Data quality</legend>
      <div className="placement-toggles">
        <button
          type="button"
          className={`placement-btn placement-btn--good${good ? " selected" : ""}`}
          aria-pressed={good}
          onClick={() => onChange(good ? "" : "good_placement")}
        >
          Good Placement
        </button>
        <button
          type="button"
          className={`placement-btn placement-btn--bad${bad ? " selected" : ""}`}
          aria-pressed={bad}
          aria-expanded={bad}
          onClick={() => onChange(bad ? "" : "bad_placement")}
        >
          Bad Placement
        </button>
      </div>
      {(bad || legacyValue) && (
        <div className={`quality-extra${opening ? " opening" : ""}`}>
          <div>
            {bad && issues.length > 0 && (
              <div className="quality-pills" role="group" aria-label="Camera issues">
                {issues.map(issueButton)}
              </div>
            )}
            {(bad || legacyValue) && changes.length > 0 && (
              <details open={legacyValue}>
                <summary>Placement changes</summary>
                <div className="quality-pills">{changes.map(issueButton)}</div>
              </details>
            )}
          </div>
        </div>
      )}
      {unknown && issueButton({ quality: value })}
    </fieldset>
  );
}
