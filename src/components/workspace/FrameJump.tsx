import { useState } from "react";
import { projectTime } from "@/lib/capture-time";
import type { LocalImage } from "./types";

export function findFrame(images: LocalImage[], query: string, zone: string) {
  const term = query.trim().toLowerCase();
  if (!term) return -1;
  if (/^#?\d+$/.test(term)) {
    const index = Number(term.replace("#", "")) - 1;
    return images[index] ? index : -1;
  }
  if (/^\d{4}-\d{2}-\d{2}$/.test(term)) {
    return images.findIndex((image) => projectTime(image.lastModified, zone).startsWith(term));
  }
  const exact = images.findIndex((image) => image.name.toLowerCase() === term);
  return exact >= 0 ? exact : images.findIndex((image) => image.name.toLowerCase().includes(term));
}

export function FrameJump({
  images,
  zone,
  onSelect,
}: {
  images: LocalImage[];
  zone: string;
  onSelect: (index: number) => void;
}) {
  const [miss, setMiss] = useState(false);
  return (
    <form
      className="frame-jump"
      onSubmit={(event) => {
        event.preventDefault();
        const index = findFrame(images, String(new FormData(event.currentTarget).get("frame")), zone);
        setMiss(index < 0);
        if (index >= 0) onSelect(index);
      }}
    >
      <input
        aria-label="Jump to frame"
        name="frame"
        placeholder="Frame #, filename or file date"
        title="File modification date in camera timezone (YYYY-MM-DD)"
        onChange={() => setMiss(false)}
      />
      <button className="button" type="submit">
        Go
      </button>
      {miss && <small className="inline-error" role="alert">No match in loaded frames.</small>}
    </form>
  );
}
