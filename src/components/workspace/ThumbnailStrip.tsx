"use client";

import { Check, CirclePlay, CircleStop, SkipForward } from "lucide-react";
import { useMemo } from "react";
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

  function handleJumpNextUnreviewed() {
    if (!images.length || unreviewedCount === 0) return;
    for (let offset = 1; offset <= images.length; offset++) {
      const candidate = (currentIndex + offset) % images.length;
      if (!reviewedNames.has(images[candidate].name)) {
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
                className={`thumbnail${isCurrent ? " current" : ""}${isInRange ? " in-range" : ""}`}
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
                  <span className={`thumbnail-badge ${isStart ? "start" : isEnd ? "end" : "reviewed"}`}>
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
