"use client";

import {
  ChevronLeft,
  ChevronRight,
  CirclePlay,
  CircleStop,
  ImageIcon,
  Maximize,
  Minimize2,
  Minus,
  Pause,
  Play,
  Plus,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { compactFileName, isTypingTarget, type LocalImage } from "./types";

export const POPOUT_WINDOW_NAME = "seabird-popout-viewer";
const POPOUT_WINDOW_FEATURES = "popup=yes,width=1200,height=860,resizable=yes";

interface PopoutViewerWindowProps {
  open: boolean;
  focusRequest: number;
  currentImage: LocalImage | null;
  currentIndex: number;
  totalImages: number;
  timeLabel: string;
  zoom: number;
  minZoom: number;
  maxZoom: number;
  imageStyle?: React.CSSProperties;
  isDragging: boolean;
  canGoPrevious: boolean;
  canGoNext: boolean;
  isPlaying: boolean;
  markedStartIndex: number | null;
  markedEndIndex: number | null;
  isSingleImage: boolean;
  canSubmitAnnotation: boolean;
  shortcutsDisabled: boolean;
  onZoomDelta: (delta: number) => void;
  onResetZoom: () => void;
  onPointerDown: (event: React.PointerEvent<HTMLDivElement>) => void;
  onPointerMove: (event: React.PointerEvent<HTMLDivElement>) => void;
  onPointerEnd: (event: React.PointerEvent<HTMLDivElement>) => void;
  onPlayingChange: (playing: boolean) => void;
  onPreviousImage: () => void;
  onNextImage: () => void;
  onMarkStart: () => void;
  onMarkEnd: () => void;
  onToggleSingleImage: () => void;
  onSaveAnnotation?: () => void;
  onBlocked: () => void;
  onClose: () => void;
}

function copyStyles(sourceDoc: Document, targetDoc: Document) {
  for (const sheet of Array.from(sourceDoc.styleSheets)) {
    if (sheet.disabled) continue;
    try {
      const cssText = Array.from(sheet.cssRules, (rule) => rule.cssText).join("\n");
      if (sheet.href && /url\(\s*["']?(?!data:|https?:|\/\/|\/)/.test(cssText)) {
        const link = targetDoc.createElement("link");
        link.rel = "stylesheet";
        link.href = sheet.href;
        targetDoc.head.appendChild(link);
      } else {
        const style = targetDoc.createElement("style");
        style.textContent = cssText;
        targetDoc.head.appendChild(style);
      }
    } catch {
      if (!sheet.href) continue;
      const link = targetDoc.createElement("link");
      link.rel = "stylesheet";
      link.href = sheet.href;
      targetDoc.head.appendChild(link);
    }
  }
}

function syncColorScheme(sourceDoc: Document, targetDoc: Document) {
  const sourceMeta = sourceDoc.head.querySelector<HTMLMetaElement>('meta[name="color-scheme"]');
  let targetMeta = targetDoc.head.querySelector<HTMLMetaElement>('meta[name="color-scheme"]');
  if (!targetMeta) {
    targetMeta = targetDoc.createElement("meta");
    targetMeta.name = "color-scheme";
    targetDoc.head.appendChild(targetMeta);
  }
  targetMeta.setAttribute("content", sourceMeta?.getAttribute("content") ?? "light dark");
}

export function PopoutViewerWindow({
  open,
  focusRequest,
  currentImage,
  currentIndex,
  totalImages,
  timeLabel,
  zoom,
  minZoom,
  maxZoom,
  imageStyle,
  isDragging,
  canGoPrevious,
  canGoNext,
  isPlaying,
  markedStartIndex,
  markedEndIndex,
  isSingleImage,
  canSubmitAnnotation,
  shortcutsDisabled,
  onZoomDelta,
  onResetZoom,
  onPointerDown,
  onPointerMove,
  onPointerEnd,
  onPlayingChange,
  onPreviousImage,
  onNextImage,
  onMarkStart,
  onMarkEnd,
  onToggleSingleImage,
  onSaveAnnotation,
  onBlocked,
  onClose,
}: PopoutViewerWindowProps) {
  const popupRef = useRef<Window | null>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const [container, setContainer] = useState<HTMLElement | null>(null);

  const callbacksRef = useRef({
    onPlayingChange,
    onPreviousImage,
    onNextImage,
    onMarkStart,
    onMarkEnd,
    onToggleSingleImage,
    onResetZoom,
    onSaveAnnotation,
    onBlocked,
    onClose,
    zoom,
    minZoom,
    isPlaying,
    totalImages,
    canSubmitAnnotation,
    shortcutsDisabled,
  });
  callbacksRef.current = {
    onPlayingChange,
    onPreviousImage,
    onNextImage,
    onMarkStart,
    onMarkEnd,
    onToggleSingleImage,
    onResetZoom,
    onSaveAnnotation,
    onBlocked,
    onClose,
    zoom,
    minZoom,
    isPlaying,
    totalImages,
    canSubmitAnnotation,
    shortcutsDisabled,
  };

  useEffect(() => {
    if (!open) {
      if (popupRef.current && !popupRef.current.closed) {
        popupRef.current.close();
      }
      popupRef.current = null;
      setContainer(null);
      return;
    }

    const popup = window.open("", POPOUT_WINDOW_NAME, POPOUT_WINDOW_FEATURES);
    if (!popup) {
      callbacksRef.current.onBlocked();
      return;
    }
    popupRef.current = popup;

    const popupDoc = popup.document;
    popupDoc.title = "Seabird NestCam — Image Viewer";
    popupDoc.documentElement.lang = document.documentElement.lang || "en";
    if (document.baseURI) {
      let base = popupDoc.head.querySelector("base");
      if (!base) {
        base = popupDoc.createElement("base");
        popupDoc.head.appendChild(base);
      }
      base.href = document.baseURI;
    }
    copyStyles(document, popupDoc);
    syncColorScheme(document, popupDoc);
    popupDoc.body.className = "popout-viewer-body";
    popupDoc.body.innerHTML = "";
    const mount = popupDoc.createElement("div");
    mount.id = "popout-viewer-root";
    mount.className = "popout-viewer-shell";
    popupDoc.body.appendChild(mount);
    setContainer(mount);

    const observer = new MutationObserver(() => syncColorScheme(document, popupDoc));
    observer.observe(document.head, { childList: true, subtree: true, attributes: true, attributeFilter: ["content"] });

    let cleaned = false;
    const notifyClosed = () => {
      if (cleaned) return;
      cleaned = true;
      observer.disconnect();
      popupRef.current = null;
      setContainer(null);
      callbacksRef.current.onClose();
    };

    const handlePopupKeyDown = (event: KeyboardEvent) => {
      const cb = callbacksRef.current;
      if (cb.shortcutsDisabled || event.defaultPrevented || event.isComposing) return;
      if (event.key === "Enter" && (event.ctrlKey || event.metaKey) && !event.altKey) {
        event.preventDefault();
        if (!event.repeat && cb.canSubmitAnnotation) cb.onSaveAnnotation?.();
        return;
      }
      if (isTypingTarget(event.target)) return;
      if (event.ctrlKey || event.metaKey || event.altKey) return;

      if (event.key === "ArrowLeft") {
        event.preventDefault();
        cb.onPlayingChange(false);
        cb.onPreviousImage();
      } else if (event.key === "ArrowRight") {
        event.preventDefault();
        cb.onPlayingChange(false);
        cb.onNextImage();
      } else if (event.key.toLowerCase() === "s") {
        event.preventDefault();
        cb.onMarkStart();
      } else if (event.key.toLowerCase() === "e") {
        event.preventDefault();
        cb.onMarkEnd();
      } else if (event.key.toLowerCase() === "i") {
        event.preventDefault();
        cb.onToggleSingleImage();
      } else if (event.key === " " && cb.totalImages > 1 && !(event.target as HTMLElement)?.closest?.("button")) {
        event.preventDefault();
        cb.onPlayingChange(!cb.isPlaying);
      } else if ((event.key === "0" || event.key === "Escape") && cb.zoom > cb.minZoom) {
        event.preventDefault();
        cb.onResetZoom();
      }
    };

    const handleParentUnload = () => {
      if (!popup.closed) popup.close();
    };

    popup.addEventListener("beforeunload", notifyClosed);
    popup.addEventListener("pagehide", notifyClosed);
    popup.addEventListener("keydown", handlePopupKeyDown);
    window.addEventListener("beforeunload", handleParentUnload);

    const closedTimer = window.setInterval(() => {
      if (popup.closed) notifyClosed();
    }, 500);

    return () => {
      cleaned = true;
      window.clearInterval(closedTimer);
      observer.disconnect();
      popup.removeEventListener("beforeunload", notifyClosed);
      popup.removeEventListener("pagehide", notifyClosed);
      popup.removeEventListener("keydown", handlePopupKeyDown);
      window.removeEventListener("beforeunload", handleParentUnload);
      if (!popup.closed) popup.close();
      popupRef.current = null;
      setContainer(null);
    };
  }, [open]);

  useEffect(() => {
    if (open && focusRequest > 0 && popupRef.current && !popupRef.current.closed) {
      popupRef.current.focus();
    }
  }, [focusRequest, open]);

  useEffect(() => {
    const stage = stageRef.current;
    if (!container || !stage) return;
    const handleWheel = (event: WheelEvent) => {
      event.preventDefault();
      onZoomDelta(event.deltaY < 0 ? 0.25 : -0.25);
    };
    stage.addEventListener("wheel", handleWheel, { passive: false });
    return () => stage.removeEventListener("wheel", handleWheel);
  }, [container, onZoomDelta]);

  if (!open || !container) {
    return null;
  }

  return createPortal(
    <>
      <div className="popout-viewer-toolbar" role="toolbar" aria-label="Pop-out image controls">
        <div className="popout-viewer-meta">
          <strong className="ident">{currentImage ? compactFileName(currentImage.name, 60) : "No image selected"}</strong>
          <span>
            {totalImages ? `${currentIndex + 1} / ${totalImages}` : "0 / 0"}
            {timeLabel ? ` · ${timeLabel}` : ""}
          </span>
        </div>
        <div className="popout-viewer-actions">
          <button
            className="button viewer-control-btn"
            type="button"
            onClick={() => {
              onPlayingChange(false);
              onPreviousImage();
            }}
            disabled={!canGoPrevious}
            aria-label="Previous image in pop-out"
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
            disabled={!canGoNext}
            aria-label="Next image in pop-out"
          >
            <ChevronRight size={16} aria-hidden="true" />
          </button>
          <button
            className={`button viewer-control-btn${isPlaying ? " active" : ""}`}
            type="button"
            onClick={() => onPlayingChange(!isPlaying)}
            disabled={totalImages <= 1 || (!isPlaying && !canGoNext)}
            aria-label={isPlaying ? "Pause playback in pop-out" : "Play sequence in pop-out"}
          >
            {isPlaying ? <Pause size={15} aria-hidden="true" /> : <Play size={15} aria-hidden="true" />}
          </button>
          <button
            className="button viewer-control-btn"
            type="button"
            onClick={() => onZoomDelta(-0.5)}
            disabled={zoom <= minZoom}
            aria-label="Zoom out pop-out"
          >
            <Minus size={14} aria-hidden="true" />
          </button>
          <button
            className="button viewer-control-btn"
            type="button"
            onClick={onResetZoom}
            disabled={zoom === minZoom}
            aria-label="Reset pop-out zoom"
          >
            {Math.round(zoom * 100)}%
          </button>
          <button
            className="button viewer-control-btn"
            type="button"
            onClick={() => onZoomDelta(0.5)}
            disabled={zoom >= maxZoom}
            aria-label="Zoom in pop-out"
          >
            <Plus size={14} aria-hidden="true" />
          </button>
          <button
            className={`button viewer-control-btn${markedStartIndex === currentIndex ? " active start" : ""}`}
            type="button"
            onClick={onMarkStart}
            disabled={!currentImage || isSingleImage}
            aria-pressed={markedStartIndex === currentIndex}
          >
            <CirclePlay size={14} aria-hidden="true" />
            Start
          </button>
          <button
            className={`button viewer-control-btn${markedEndIndex === currentIndex ? " active end" : ""}`}
            type="button"
            onClick={onMarkEnd}
            disabled={!currentImage || isSingleImage}
            aria-pressed={markedEndIndex === currentIndex}
          >
            <CircleStop size={14} aria-hidden="true" />
            End
          </button>
          <button
            className={`button viewer-control-btn${isSingleImage ? " active single" : ""}`}
            type="button"
            onClick={onToggleSingleImage}
            disabled={!currentImage}
            aria-pressed={isSingleImage}
          >
            <ImageIcon size={14} aria-hidden="true" />
            Single
          </button>
          {container.ownerDocument.fullscreenEnabled && (
            <button
              type="button"
              className="button viewer-control-btn"
              aria-label="Fullscreen pop-out image"
              onClick={() => void stageRef.current?.requestFullscreen().catch(() => popupRef.current?.focus())}
            >
              <Maximize size={15} aria-hidden="true" />
              Fullscreen
            </button>
          )}
          <button
            className="button viewer-control-btn"
            type="button"
            onClick={() => {
              if (popupRef.current && !popupRef.current.closed) {
                popupRef.current.close();
              }
              onClose();
            }}
            aria-label="Dock viewer back to main window"
          >
            <Minimize2 size={14} aria-hidden="true" />
            Dock
          </button>
        </div>
      </div>
      <div
        ref={stageRef}
        className={`popout-viewer-stage${zoom > minZoom ? " image-stage--zoomed" : ""}${isDragging ? " image-stage--dragging" : ""}`}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerEnd}
        onPointerCancel={onPointerEnd}
      >
        {currentImage ? (
          <img
            className="popout-viewer-image"
            src={currentImage.url}
            alt={currentImage.name}
            style={imageStyle}
          />
        ) : (
          <p className="popout-viewer-empty">{totalImages ? "No unreviewed images remaining." : "Load images in the main window to view them here."}</p>
        )}
      </div>
    </>,
    container,
  );
}
