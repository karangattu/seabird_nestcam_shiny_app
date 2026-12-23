"use client";

import {
  ChevronLeft,
  ChevronRight,
  CirclePlay,
  CircleStop,
  ExternalLink,
  ImageIcon,
  Maximize,
  Minimize2,
  Minus,
  Pause,
  Play,
  Plus,
  RotateCcw,
  SlidersHorizontal,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { usePulse } from "@/lib/use-pulse";
import { readPreference } from "./session";
import { AppLogo } from "@/components/AppLogo";
import { GlidingSeabird } from "./GlidingSeabird";
import { PopoutViewerWindow } from "./PopoutViewerWindow";
import { compactFileName, isTypingTarget, type ImageAdjustments, type ImportProgress, type LocalImage } from "./types";

interface ImageViewerProps {
  images: LocalImage[];
  currentIndex: number;
  currentImage: LocalImage | null;
  timeLabel: string;
  markedStartIndex: number | null;
  markedEndIndex: number | null;
  isSingleImage: boolean;
  hasMarkedRange: boolean;
  selectedRangeLabel: string;
  isPlaying: boolean;
  shortcutsDisabled?: boolean;
  canGoPrevious?: boolean;
  canGoNext?: boolean;
  importProgress?: ImportProgress | null;
  celebrate?: boolean;
  canSubmitAnnotation?: boolean;
  onSaveAnnotation?: () => void;
  onPlayingChange: (playing: boolean) => void;
  onPreviousImage: () => void;
  onNextImage: () => void;
  onMarkStart: () => void;
  onMarkEnd: () => void;
  onToggleSingleImage: () => void;
  onResetMarks: () => void;
}

const MIN_ZOOM = 1;
const MAX_ZOOM = 6;
const ZOOM_BUTTON_STEP = 0.5;
const DEFAULT_ADJUSTMENTS: ImageAdjustments = { brightness: 100, contrast: 100 };

export function ImageViewer({
  images,
  currentIndex,
  currentImage,
  timeLabel,
  markedStartIndex,
  markedEndIndex,
  isSingleImage,
  hasMarkedRange,
  selectedRangeLabel,
  isPlaying,
  shortcutsDisabled = false,
  canGoPrevious,
  canGoNext,
  importProgress = null,
  celebrate = false,
  canSubmitAnnotation = false,
  onSaveAnnotation,
  onPlayingChange,
  onPreviousImage,
  onNextImage,
  onMarkStart,
  onMarkEnd,
  onToggleSingleImage,
  onResetMarks,
}: ImageViewerProps) {
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [isDragging, setIsDragging] = useState(false);
  const [playbackFps, setPlaybackFps] = useState(() => readPreference("nest-fps", 2));
  const [showAdjustments, setShowAdjustments] = useState(false);
  const openingAdjustments = usePulse(showAdjustments, 200);
  const [zoomButtonSeq, setZoomButtonSeq] = useState(0);
  const smoothZoom = usePulse(zoomButtonSeq, 200);
  const [adjustments, setAdjustments] = useState<ImageAdjustments>(() => readPreference("nest-adjustments", DEFAULT_ADJUSTMENTS));
  const [isPoppedOut, setIsPoppedOut] = useState(false);
  const [popoutBlocked, setPopoutBlocked] = useState(false);
  const [popoutFocusRequest, setPopoutFocusRequest] = useState(0);
  useEffect(() => {
    try {
      localStorage.setItem("nest-fps", JSON.stringify(playbackFps));
      localStorage.setItem("nest-adjustments", JSON.stringify(adjustments));
    } catch {
    }
  }, [playbackFps, adjustments]);
  const [isFullscreen, setIsFullscreen] = useState(false);

  const stageRef = useRef<HTMLDivElement>(null);
  const fullscreenStageRef = useRef<HTMLDivElement>(null);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const dragOriginRef = useRef<{ startX: number; startY: number; panX: number; panY: number } | null>(null);
  const didDragRef = useRef(false);
  const preloadedUrlsRef = useRef<Set<string>>(new Set());

  const resolvedCanGoPrevious = canGoPrevious ?? currentIndex > 0;
  const resolvedCanGoNext = canGoNext ?? (images.length > 0 && currentIndex < images.length - 1);

  const resetZoomAndPan = useCallback(() => {
    setZoom(1);
    setPan({ x: 0, y: 0 });
    setIsDragging(false);
    dragOriginRef.current = null;
    didDragRef.current = false;
  }, []);

  useEffect(() => {
    resetZoomAndPan();
    if (!currentImage) setIsFullscreen(false);
  }, [currentImage?.id, resetZoomAndPan]);

  useEffect(() => {
    preloadedUrlsRef.current.clear();
  }, [images]);

  useEffect(() => {
    const candidates = [images[currentIndex + 1], images[currentIndex + 2], images[currentIndex - 1]];
    for (const candidate of candidates) {
      if (!candidate?.url || preloadedUrlsRef.current.has(candidate.url)) continue;
      preloadedUrlsRef.current.add(candidate.url);
      const preload = new Image();
      preload.src = candidate.url;
    }
  }, [images, currentIndex]);

  useEffect(() => {
    if (!isPlaying) return;
    if (images.length <= 1 || !resolvedCanGoNext) {
      onPlayingChange(false);
      return;
    }

    const intervalMs = Math.max(80, Math.round(1000 / playbackFps));
    const timer = window.setInterval(() => {
      onNextImage();
    }, intervalMs);
    return () => window.clearInterval(timer);
  }, [isPlaying, playbackFps, images.length, resolvedCanGoNext, onNextImage, onPlayingChange]);

  const applyZoomDelta = useCallback((delta: number) => {
    setZoom((prev) => {
      const next = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, Number((prev + delta).toFixed(2))));
      if (next <= MIN_ZOOM) {
        setPan({ x: 0, y: 0 });
      }
      return next;
    });
  }, []);

  const handleZoomButton = useCallback((delta: number) => {
    setZoomButtonSeq((seq) => seq + 1);
    applyZoomDelta(delta);
  }, [applyZoomDelta]);

  const handleResetZoomButton = useCallback(() => {
    setZoomButtonSeq((seq) => seq + 1);
    resetZoomAndPan();
  }, [resetZoomAndPan]);

  useEffect(() => {
    const stage = stageRef.current;
    if (!stage) return;

    const handleWheel = (event: WheelEvent) => {
      if (!currentImage || isPoppedOut) return;
      if (event.ctrlKey || event.metaKey || zoom > MIN_ZOOM) {
        event.preventDefault();
        const step = event.deltaY < 0 ? 0.25 : -0.25;
        applyZoomDelta(step);
      }
    };

    stage.addEventListener("wheel", handleWheel, { passive: false });
    return () => stage.removeEventListener("wheel", handleWheel);
  }, [applyZoomDelta, currentImage, isPoppedOut, zoom]);

  useEffect(() => {
    const stage = fullscreenStageRef.current;
    if (!isFullscreen || !stage) return;

    const handleWheel = (event: WheelEvent) => {
      event.preventDefault();
      const step = event.deltaY < 0 ? 0.25 : -0.25;
      applyZoomDelta(step);
    };

    stage.addEventListener("wheel", handleWheel, { passive: false });
    return () => stage.removeEventListener("wheel", handleWheel);
  }, [isFullscreen, applyZoomDelta]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (isFullscreen) {
      if (!dialog.open) {
        if (typeof dialog.showModal === "function") {
          try {
            dialog.showModal();
          } catch {
            dialog.setAttribute("open", "");
          }
        } else {
          dialog.setAttribute("open", "");
        }
      }
    } else if (dialog.open || dialog.hasAttribute("open")) {
      if (typeof dialog.close === "function") {
        try {
          dialog.close();
        } catch {
          dialog.removeAttribute("open");
        }
      } else {
        dialog.removeAttribute("open");
      }
    }
  }, [isFullscreen]);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (shortcutsDisabled || event.defaultPrevented || event.isComposing) {
        return;
      }

      if (document.querySelector("dialog[open]:not(.fullscreen-dialog)")) {
        return;
      }

      if (event.ctrlKey || event.metaKey || event.altKey) {
        return;
      }

      if (event.key === "Escape") {
        if (isFullscreen) {
          event.preventDefault();
          setIsFullscreen(false);
        } else if (zoom > MIN_ZOOM) {
          event.preventDefault();
          resetZoomAndPan();
        }
        return;
      }

      if (isTypingTarget(event.target)) {
        return;
      }

      if (event.key === "0" && zoom > MIN_ZOOM) {
        event.preventDefault();
        resetZoomAndPan();
      } else if (event.key === " " && images.length > 1) {
        if (event.target instanceof HTMLElement && event.target.closest("button, a, label, summary, [role='button']")) {
          return;
        }
        event.preventDefault();
        onPlayingChange(!isPlaying);
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [images.length, isFullscreen, isPlaying, onPlayingChange, resetZoomAndPan, shortcutsDisabled, zoom]);

  const handlePointerDown = useCallback((event: React.PointerEvent<HTMLDivElement>) => {
    if (!currentImage || zoom <= MIN_ZOOM) return;
    if (event.button !== 0) return;
    if ((event.target as HTMLElement)?.closest("button")) return;
    event.currentTarget.setPointerCapture?.(event.pointerId);
    didDragRef.current = false;
    setIsDragging(true);
    dragOriginRef.current = {
      startX: event.clientX,
      startY: event.clientY,
      panX: pan.x,
      panY: pan.y,
    };
  }, [currentImage, pan.x, pan.y, zoom]);

  const handlePointerMove = useCallback((event: React.PointerEvent<HTMLDivElement>) => {
    if (!dragOriginRef.current) return;
    const dx = event.clientX - dragOriginRef.current.startX;
    const dy = event.clientY - dragOriginRef.current.startY;
    if (Math.hypot(dx, dy) > 4) {
      didDragRef.current = true;
    }
    setPan({
      x: dragOriginRef.current.panX + dx,
      y: dragOriginRef.current.panY + dy,
    });
  }, []);

  const handlePointerEnd = useCallback((event: React.PointerEvent<HTMLDivElement>) => {
    if (!dragOriginRef.current) return;
    event.currentTarget.releasePointerCapture?.(event.pointerId);
    setIsDragging(false);
    dragOriginRef.current = null;
    if (didDragRef.current) {
      window.setTimeout(() => {
        didDragRef.current = false;
      }, 0);
    }
  }, []);

  const hasAdjustments = adjustments.brightness !== 100 || adjustments.contrast !== 100;
  const imageFilter = useMemo(
    () =>
      hasAdjustments
        ? `brightness(${adjustments.brightness}%) contrast(${adjustments.contrast}%)`
        : undefined,
    [adjustments.brightness, adjustments.contrast, hasAdjustments],
  );

  const imageTransform =
    zoom !== 1 || pan.x !== 0 || pan.y !== 0
      ? `translate3d(${pan.x}px, ${pan.y}px, 0) scale(${zoom})`
      : undefined;

  const imageStyle: React.CSSProperties | undefined =
    imageTransform || imageFilter
      ? {
          ...(imageTransform ? { transform: imageTransform } : {}),
          ...(imageFilter ? { filter: imageFilter } : {}),
        }
      : undefined;

  const handlePopoutBlocked = useCallback(() => {
    setIsPoppedOut(false);
    setPopoutBlocked(true);
  }, []);

  const handlePopoutClose = useCallback(() => {
    setIsPoppedOut(false);
  }, []);

  return (
    <>
      <div className="viewer-panel">
        <div className="viewer-toolbar">
          <button
            className="icon-button"
            type="button"
            onClick={() => {
              onPlayingChange(false);
              onPreviousImage();
            }}
            disabled={!resolvedCanGoPrevious}
            title="Previous image"
            aria-label="Previous image"
          >
            <ChevronLeft size={20} aria-hidden="true" />
          </button>
          <div className="file-readout">
            <strong className="ident">{currentImage ? compactFileName(currentImage.name, 54) : "No image selected"}</strong>
            <span>{currentImage ? timeLabel : importProgress ? importProgress.label : "Load images to begin"}</span>
          </div>
          <button
            className="icon-button"
            type="button"
            onClick={() => {
              onPlayingChange(false);
              onNextImage();
            }}
            disabled={!resolvedCanGoNext}
            title="Next image"
            aria-label="Next image"
          >
            <ChevronRight size={20} aria-hidden="true" />
          </button>
        </div>

        <div
          ref={stageRef}
          className={`image-stage${zoom > MIN_ZOOM && !isPoppedOut ? " image-stage--zoomed" : ""}${isDragging && !isPoppedOut ? " image-stage--dragging" : ""}`}
          onPointerDown={!isPoppedOut ? handlePointerDown : undefined}
          onPointerMove={!isPoppedOut ? handlePointerMove : undefined}
          onPointerUp={!isPoppedOut ? handlePointerEnd : undefined}
          onPointerCancel={!isPoppedOut ? handlePointerEnd : undefined}
        >
          {isPoppedOut ? (
            <div className="popout-placeholder" role="status">
              <ExternalLink size={32} aria-hidden="true" />
              <strong>Viewer is popped out</strong>
              <span>Images are displayed in the separate viewer window for your second monitor.</span>
              <div className="popout-placeholder-actions">
                <button
                  className="button button-secondary"
                  type="button"
                  onClick={() => setPopoutFocusRequest((value) => value + 1)}
                >
                  Focus viewer
                </button>
                <button
                  className="button"
                  type="button"
                  onClick={() => setIsPoppedOut(false)}
                >
                  <Minimize2 size={15} aria-hidden="true" />
                  Dock back
                </button>
              </div>
            </div>
          ) : currentImage ? (
            <img
              className={`viewer-image viewer-image--contain${smoothZoom && !isDragging ? " viewer-image--smooth-zoom" : ""}`}
              src={currentImage.url}
              alt={currentImage.name}
              decoding="async"
              style={imageStyle}
              onDoubleClick={() => setIsFullscreen(true)}
            />
          ) : images.length ? (
            <>
              <div className="empty-state" role="status">
                <strong>No unreviewed images remaining.</strong>
                <span>Choose All to revisit a reviewed frame.</span>
              </div>
              {celebrate && <GlidingSeabird />}
            </>
          ) : importProgress ? (
            <div className="empty-state" role="status">
              <progress aria-label={importProgress.label} className="loading-spinner" />
              <strong>{importProgress.label}</strong>
              <span>
                {importProgress.total > 0
                  ? `${importProgress.loaded.toLocaleString()} of ${importProgress.total.toLocaleString()} images`
                  : "Contacting Synology NAS…"}
              </span>
            </div>
          ) : (
            <div className="empty-state">
              <AppLogo size={160} />
              <strong>Ready for review</strong>
              <span>Local files stay in the browser until synced.</span>
            </div>
          )}
        </div>

        {popoutBlocked && (
          <div className="form-alert form-alert--error popout-blocked-alert" role="alert">
            <span>Pop-out window was blocked. Allow pop-ups for this app and try again.</span>
          </div>
        )}

        {images.length > 0 && (
          <div className="viewer-controls-bar" aria-label="Playback and display controls">
            <div className="viewer-playback-group">
              <button
                className={`button viewer-control-btn${isPlaying ? " active" : ""}`}
                type="button"
                onClick={() => onPlayingChange(!isPlaying)}
                disabled={images.length <= 1 || (!isPlaying && !resolvedCanGoNext)}
                aria-label={isPlaying ? "Pause playback" : "Play sequence"}
                title={isPlaying ? "Pause playback (Space)" : "Play sequence (Space)"}
              >
                {isPlaying ? <Pause size={15} aria-hidden="true" /> : <Play size={15} aria-hidden="true" />}
                {isPlaying ? "Pause" : "Play"}
              </button>
              <select
                aria-label="Playback speed"
                value={playbackFps}
                onChange={(event) => setPlaybackFps(Number(event.currentTarget.value))}
              >
                <option value={1}>1 fps</option>
                <option value={2}>2 fps</option>
                <option value={4}>4 fps</option>
                <option value={8}>8 fps</option>
              </select>
            </div>

            <div className="viewer-zoom-group" role="group" aria-label="Image zoom controls">
              <button
                className="button viewer-control-btn"
                type="button"
                onClick={() => handleZoomButton(-ZOOM_BUTTON_STEP)}
                disabled={!currentImage || zoom <= MIN_ZOOM}
                aria-label="Zoom out"
                title="Zoom out (Ctrl/Cmd+Scroll or Pinch)"
              >
                <Minus size={14} aria-hidden="true" />
              </button>
              <button
                className="button viewer-control-btn"
                type="button"
                onClick={handleResetZoomButton}
                disabled={!currentImage || zoom === MIN_ZOOM}
                aria-label="Reset zoom"
                title="Reset zoom (0 or Esc)"
              >
                {Math.round(zoom * 100)}%
              </button>
              <button
                className="button viewer-control-btn"
                type="button"
                onClick={() => handleZoomButton(ZOOM_BUTTON_STEP)}
                disabled={!currentImage || zoom >= MAX_ZOOM}
                aria-label="Zoom in"
                title="Zoom in (Ctrl/Cmd+Scroll or Pinch)"
              >
                <Plus size={14} aria-hidden="true" />
              </button>
            </div>

            <div className="viewer-adjust-group">
              <button
                className={`button viewer-control-btn${showAdjustments ? " active" : ""}`}
                type="button"
                onClick={() => setShowAdjustments((prev) => !prev)}
                aria-label="Image adjustments"
                aria-expanded={showAdjustments}
              >
                <SlidersHorizontal size={15} aria-hidden="true" />
                Adjust
                {hasAdjustments ? <span className="adjustments-dot" aria-hidden="true" /> : null}
              </button>
              <button
                className={`button viewer-control-btn${isPoppedOut ? " active" : ""}`}
                type="button"
                onClick={() => {
                  setPopoutBlocked(false);
                  if (isPoppedOut) {
                    setIsPoppedOut(false);
                  } else {
                    setIsFullscreen(false);
                    setIsPoppedOut(true);
                  }
                }}
                aria-label="Pop out image viewer"
                aria-pressed={isPoppedOut}
                title="Detach image viewer into a separate window for dual monitors"
              >
                {isPoppedOut ? <Minimize2 size={15} aria-hidden="true" /> : <ExternalLink size={15} aria-hidden="true" />}
                {isPoppedOut ? "Dock" : "Pop out"}
              </button>
              <button
                className="button viewer-control-btn"
                type="button"
                onClick={() => setIsFullscreen(true)}
                disabled={!currentImage || isPoppedOut}
                title="Expand image"
                aria-label="Expand image"
              >
                <Maximize size={15} aria-hidden="true" />
                Expand
              </button>
            </div>
          </div>
        )}

        {showAdjustments && images.length > 0 && (
          <div className={`adjustments-popover-bar${openingAdjustments ? " opening" : ""}`} role="region" aria-label="Image brightness and contrast">
            <label>
              Brightness ({adjustments.brightness}%)
              <input
                type="range"
                min={50}
                max={200}
                step={5}
                value={adjustments.brightness}
                aria-label="Brightness"
                onChange={(event) => {
                  const brightness = Number(event.currentTarget.value);
                  setAdjustments((prev) => ({ ...prev, brightness }));
                }}
              />
            </label>
            <label>
              Contrast ({adjustments.contrast}%)
              <input
                type="range"
                min={50}
                max={200}
                step={5}
                value={adjustments.contrast}
                aria-label="Contrast"
                onChange={(event) => {
                  const contrast = Number(event.currentTarget.value);
                  setAdjustments((prev) => ({ ...prev, contrast }));
                }}
              />
            </label>
            <button
              className="button viewer-control-btn"
              type="button"
              disabled={!hasAdjustments}
              onClick={() => setAdjustments(DEFAULT_ADJUSTMENTS)}
            >
              <RotateCcw size={14} aria-hidden="true" />
              Reset
            </button>
          </div>
        )}

        <div className="marking-bar" aria-label="Sequence markings">
          <button
            className={`mark-button ${markedStartIndex === currentIndex ? "active start" : ""}`}
            type="button"
            onClick={onMarkStart}
            disabled={!currentImage || isSingleImage}
            aria-pressed={markedStartIndex === currentIndex}
            title="Mark sequence start (S)"
          >
            <CirclePlay size={20} aria-hidden="true" />
            Start
          </button>
          <button
            className={`mark-button ${markedEndIndex === currentIndex ? "active end" : ""}`}
            type="button"
            onClick={onMarkEnd}
            disabled={!currentImage || isSingleImage}
            aria-pressed={markedEndIndex === currentIndex}
            title="Mark sequence end (E)"
          >
            <CircleStop size={20} aria-hidden="true" />
            End
          </button>
          <button
            className={`mark-button ${isSingleImage ? "active single" : ""}`}
            type="button"
            onClick={onToggleSingleImage}
            disabled={!currentImage}
            aria-pressed={isSingleImage}
            title="Mark single image observation (I)"
          >
            <ImageIcon size={20} aria-hidden="true" />
            Single
          </button>
        </div>

        <div className="range-strip">
          <span>{selectedRangeLabel}</span>
          <button type="button" onClick={onResetMarks} disabled={!hasMarkedRange}>
            Reset marks
          </button>
        </div>
      </div>

      <PopoutViewerWindow
        open={isPoppedOut}
        focusRequest={popoutFocusRequest}
        currentImage={currentImage}
        currentIndex={currentIndex}
        totalImages={images.length}
        timeLabel={timeLabel}
        zoom={zoom}
        minZoom={MIN_ZOOM}
        maxZoom={MAX_ZOOM}
        imageStyle={imageStyle}
        isDragging={isDragging}
        canGoPrevious={resolvedCanGoPrevious}
        canGoNext={resolvedCanGoNext}
        isPlaying={isPlaying}
        markedStartIndex={markedStartIndex}
        markedEndIndex={markedEndIndex}
        isSingleImage={isSingleImage}
        canSubmitAnnotation={canSubmitAnnotation}
        shortcutsDisabled={shortcutsDisabled}
        onZoomDelta={applyZoomDelta}
        onResetZoom={resetZoomAndPan}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerEnd={handlePointerEnd}
        onPlayingChange={onPlayingChange}
        onPreviousImage={onPreviousImage}
        onNextImage={onNextImage}
        onMarkStart={onMarkStart}
        onMarkEnd={onMarkEnd}
        onToggleSingleImage={onToggleSingleImage}
        onSaveAnnotation={onSaveAnnotation}
        onBlocked={handlePopoutBlocked}
        onClose={handlePopoutClose}
      />

      <dialog
        ref={dialogRef}
        className="fullscreen-dialog"
        aria-label={currentImage ? `Fullscreen preview of ${currentImage.name}` : "Fullscreen image preview"}
        onCancel={(event) => {
          event.preventDefault();
          setIsFullscreen(false);
        }}
        onClose={() => setIsFullscreen(false)}
        onClick={(event) => {
          if (event.target === event.currentTarget) {
            setIsFullscreen(false);
          }
        }}
      >
        {isFullscreen && currentImage ? (
          <>
            <div className="fullscreen-toolbar">
              <div className="fullscreen-title">
                {currentImage.name} ({currentIndex + 1}/{images.length})
              </div>
              <div className="fullscreen-actions">
                <button
                  className="button viewer-control-btn"
                  type="button"
                  onClick={() => {
                    onPlayingChange(false);
                    onPreviousImage();
                  }}
                  disabled={!resolvedCanGoPrevious}
                  aria-label="Previous image in fullscreen"
                >
                  <ChevronLeft size={16} aria-hidden="true" />
                </button>
                <button
                  className="button viewer-control-btn"
                  type="button"
                  onClick={() => {
                    onPlayingChange(false);
                    onNextImage();
                  }}
                  disabled={!resolvedCanGoNext}
                  aria-label="Next image in fullscreen"
                >
                  <ChevronRight size={16} aria-hidden="true" />
                </button>
                <button
                  className="button viewer-control-btn"
                  type="button"
                  onClick={() => handleZoomButton(-ZOOM_BUTTON_STEP)}
                  disabled={zoom <= MIN_ZOOM}
                  aria-label="Zoom out fullscreen"
                >
                  <Minus size={14} aria-hidden="true" />
                </button>
                <button
                  className="button viewer-control-btn"
                  type="button"
                  onClick={handleResetZoomButton}
                  disabled={zoom === MIN_ZOOM}
                  aria-label="Reset zoom in fullscreen"
                >
                  {Math.round(zoom * 100)}%
                </button>
                <button
                  className="button viewer-control-btn"
                  type="button"
                  onClick={() => handleZoomButton(ZOOM_BUTTON_STEP)}
                  disabled={zoom >= MAX_ZOOM}
                  aria-label="Zoom in fullscreen"
                >
                  <Plus size={14} aria-hidden="true" />
                </button>
                <button className="button viewer-control-btn" type="button" onClick={() => setIsFullscreen(false)}>
                  Close
                </button>
              </div>
            </div>
            <div
              ref={fullscreenStageRef}
              className={`fullscreen-stage${zoom > MIN_ZOOM ? " image-stage--zoomed" : ""}${isDragging ? " image-stage--dragging" : ""}`}
              onPointerDown={handlePointerDown}
              onPointerMove={handlePointerMove}
              onPointerUp={handlePointerEnd}
              onPointerCancel={handlePointerEnd}
              onClick={(event) => {
                if (didDragRef.current) {
                  didDragRef.current = false;
                  return;
                }
                if (event.target === event.currentTarget) {
                  setIsFullscreen(false);
                }
              }}
            >
              <img
                className={smoothZoom && !isDragging ? "viewer-image--smooth-zoom" : undefined}
                src={currentImage.url}
                alt={currentImage.name}
                style={imageStyle}
              />
            </div>
          </>
        ) : null}
      </dialog>
    </>
  );
}
