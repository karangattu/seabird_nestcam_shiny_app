"use client";

import { Check, CirclePlay, CircleStop, SkipForward } from "lucide-react";
import { useEffect, useMemo, useState, type CSSProperties } from "react";
import { usePulse } from "@/lib/use-pulse";
import { THUMBNAIL_WINDOW_SIZE, type LocalImage, type ThumbnailFilter } from "./types";

interface ThumbnailStripProps {
  filter: ThumbnailFilter;
  setFilter: (filter: ThumbnailFilter) => void;
  images: LocalImage[];
  currentIndex: number;
  markedStartIndex: number | null;
  markedEndIndex: number | null;
  reviewedNames: Set<string>;
  onSelectIndex: (index: number) => void;
}

const SWEEP_MS = 300;
const NO_NAMES: ReadonlySet<string> = new Set();

/** Names reviewed in the last moment. Loading or switching folders does not count. */
function useNewlyReviewed(images: LocalImage[], reviewedNames: Set<string>): ReadonlySet<string> {
  const [previous, setPrevious] = useState({ images, reviewedNames });
  const [fresh, setFresh] = useState(NO_NAMES);

  if (previous.images !== images || previous.reviewedNames !== reviewedNames) {
    setPrevious({ images, reviewedNames });
    if (previous.images !== images) {
      setFresh(NO_NAMES);
    } else {
      const added = [...reviewedNames].filter((name) => !previous.reviewedNames.has(name));
      if (added.length) setFresh(new Set(added));
    }
  }

  useEffect(() => {
    if (!fresh.size) return;
    const timer = setTimeout(() => setFresh(NO_NAMES), 500);
    return () => clearTimeout(timer);
  }, [fresh]);

  return fresh;
}

function windowEntries<T extends { imageIndex: number }>(items: T[], currentIndex: number): T[] {
  if (items.length <= THUMBNAIL_WINDOW_SIZE) return items;

  let lo = 0;
  let hi = items.length - 1;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (items[mid].imageIndex < currentIndex) lo = mid + 1;
    else hi = mid;
  }
  let closestPos = lo;
  if (lo > 0 && Math.abs(items[lo - 1].imageIndex - currentIndex) <= Math.abs(items[lo].imageIndex - currentIndex)) {
    closestPos = lo - 1;
  }

  const halfWindow = Math.floor(THUMBNAIL_WINDOW_SIZE / 2);
  const firstPos = Math.max(0, closestPos - halfWindow);
  const lastPos = Math.min(items.length, firstPos + THUMBNAIL_WINDOW_SIZE);
  const adjustedFirst = Math.max(0, lastPos - THUMBNAIL_WINDOW_SIZE);
  return items.slice(adjustedFirst, lastPos);
}

export function ThumbnailStrip({
  filter, setFilter,
  images,
  currentIndex,
  markedStartIndex,
  markedEndIndex,
  reviewedNames,
  onSelectIndex,
}: ThumbnailStripProps) {
  const hasBothBounds = markedStartIndex !== null && markedEndIndex !== null;
  const rangeMin = hasBothBounds ? Math.min(markedStartIndex, markedEndIndex) : null;
  const rangeMax = hasBothBounds ? Math.max(markedStartIndex, markedEndIndex) : null;

  const { unreviewedCount, markedCount, filteredItems } = useMemo(() => {
    let unreviewed = 0;
    let marked = 0;
    const allItems: Array<{ image: LocalImage; imageIndex: number }> = [];

    for (let i = 0; i < images.length; i++) {
      const image = images[i];
      const isUnreviewed = !reviewedNames.has(image.name);
      const isMarked =
        rangeMin !== null && rangeMax !== null
          ? i >= rangeMin && i <= rangeMax
          : i === markedStartIndex || i === markedEndIndex;

      if (isUnreviewed) unreviewed++;
      if (isMarked) marked++;

      if (filter === "all" || (filter === "unreviewed" && isUnreviewed) || (filter === "marked" && isMarked)) {
        allItems.push({ image, imageIndex: i });
      }
    }

    return {
      unreviewedCount: unreviewed,
      markedCount: marked,
      filteredItems: allItems,
    };
  }, [filter, images, markedEndIndex, markedStartIndex, rangeMax, rangeMin, reviewedNames]);

  const visibleImages = useMemo(
    () => windowEntries(filteredItems, currentIndex),
    [currentIndex, filteredItems],
  );

  const newlyReviewed = useNewlyReviewed(images, reviewedNames);
  const sweeping = usePulse(rangeMin !== null && rangeMin !== rangeMax ? `${rangeMin}-${rangeMax}` : null, 800);
  const [jumpPulse, setJumpPulse] = useState<{ index: number; seq: number } | null>(null);
  const showJumpPulse = usePulse(jumpPulse ? `${jumpPulse.index}:${jumpPulse.seq}` : null, 450);
  // Time the sweep over the thumbnails on screen, not the whole range.
  const sweepFrom = Math.max(rangeMin ?? 0, visibleImages[0]?.imageIndex ?? 0);
  const sweepSpan = Math.max(1, Math.min(rangeMax ?? 0, visibleImages.at(-1)?.imageIndex ?? 0) - sweepFrom);

  function handleJumpNextUnreviewed() {
    if (!images.length || unreviewedCount === 0) return;
    for (let offset = 1; offset <= images.length; offset++) {
      const candidate = (currentIndex + offset) % images.length;
      if (!reviewedNames.has(images[candidate].name)) {
        setJumpPulse((prev) => ({ index: candidate, seq: (prev?.seq ?? 0) + 1 }));
        onSelectIndex(candidate);
        return;
      }
    }
  }

  return (
    <div className="thumbnail-section">
      {images.length > 0 && (
        <div className="thumbnail-toolbar">
          <div className="filter-pills" role="group" aria-label="Filter thumbnails">
            <button
              className={`filter-pill${filter === "all" ? " active" : ""}`}
              type="button"
              aria-pressed={filter === "all"}
              onClick={() => setFilter("all")}
            >
              All ({images.length})
            </button>
            <button
              className={`filter-pill${filter === "unreviewed" ? " active" : ""}`}
              type="button"
              aria-pressed={filter === "unreviewed"}
              onClick={() => setFilter("unreviewed")}
            >
              Unreviewed ({unreviewedCount})
            </button>
            <button
              className={`filter-pill${filter === "marked" ? " active" : ""}`}
              type="button"
              aria-pressed={filter === "marked"}
              onClick={() => setFilter("marked")}
            >
              Marked ({markedCount})
            </button>
          </div>

          <button
            className="button viewer-control-btn"
            type="button"
            onClick={handleJumpNextUnreviewed}
            disabled={unreviewedCount === 0}
            title="Jump to next unreviewed image"
          >
            <SkipForward size={14} aria-hidden="true" />
            Next unreviewed
          </button>
        </div>
      )}

      {images.length > 0 && visibleImages.length === 0 ? (
        <div className="thumbnail-empty">
          {filter === "unreviewed"
            ? "All loaded images have been reviewed."
            : "No images marked yet."}
        </div>
      ) : (
        <div className="thumbnail-grid" aria-label="Loaded image thumbnails">
          {visibleImages.map(({ image, imageIndex }) => {
            const isCurrent = imageIndex === currentIndex;
            const isStart = imageIndex === markedStartIndex;
            const isEnd = imageIndex === markedEndIndex;
            const isInRange =
              rangeMin !== null && rangeMax !== null && imageIndex >= rangeMin && imageIndex <= rangeMax;
            const isReviewed = reviewedNames.has(image.name);

            return (
              <button
                className={`thumbnail${isCurrent ? " current" : ""}${isInRange ? " in-range" : ""}${isInRange && sweeping ? " sweep" : ""}${showJumpPulse && jumpPulse?.index === imageIndex ? " jump-focus" : ""}`}
                style={
                  isInRange && sweeping
                    ? ({ "--sweep-delay": `${((imageIndex - sweepFrom) / sweepSpan) * SWEEP_MS}ms` } as CSSProperties)
                    : undefined
                }
                key={image.id}
                type="button"
                onClick={() => onSelectIndex(imageIndex)}
                title={image.name}
                aria-label={`Open ${image.name}`}
              >
                <img
                  src={image.thumbnailUrl ?? image.url}
                  alt=""
                  loading="lazy"
                  decoding="async"
                  onError={(event) => {
                    if (event.currentTarget.getAttribute("src") !== image.url) event.currentTarget.src = image.url;
                  }}
                />
                <span className="thumbnail-index">{imageIndex + 1}</span>
                {isStart || isEnd || isReviewed ? (
                  <span className={`thumbnail-badge ${isStart ? "start" : isEnd ? "end" : "reviewed"}${newlyReviewed.has(image.name) ? " fresh" : ""}`}>
                    {isStart ? (
                      <CirclePlay size={14} aria-hidden="true" />
                    ) : isEnd ? (
                      <CircleStop size={14} aria-hidden="true" />
                    ) : (
                      <Check size={14} aria-hidden="true" />
                    )}
                  </span>
                ) : null}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
