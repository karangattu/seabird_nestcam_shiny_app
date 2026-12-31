"use client";

import { AppLogo } from "@/components/AppLogo";
import { Camera, ChevronDown, ChevronUp, Server } from "lucide-react";
import { useState } from "react";
import { NasFolderPicker } from "@/components/NasFolderPicker";
import type { ImportProgress } from "./types";

interface ImageSourcePanelProps {
  imageCount: number;
  sourceLabel: string;
  isExpanded: boolean;
  onToggleExpanded: () => void;
  onFilesSelected: (files: FileList | File[]) => void;
  synologyFolder: string;
  onSynologyFolderChange: (folder: string) => void;
  synologyLimit: number;
  onSynologyLimitChange: (limit: number) => void;
  isLoadingSynology: boolean;
  onLoadSynologyImages: () => void;
  importProgress?: ImportProgress | null;
}

export function ImageSourcePanel({
  imageCount,
  sourceLabel,
  isExpanded,
  onToggleExpanded,
  onFilesSelected,
  synologyFolder,
  onSynologyFolderChange,
  synologyLimit,
  onSynologyLimitChange,
  isLoadingSynology,
  onLoadSynologyImages,
  importProgress = null,
}: ImageSourcePanelProps) {
  const [isDragOver, setIsDragOver] = useState(false);
  const showFull = imageCount === 0 || isExpanded;
  const isLocalImporting = importProgress?.source === "local";
  const isBusy = isLoadingSynology || Boolean(importProgress);

  const dragHandlers = {
    onDragEnter: (event: React.DragEvent) => {
      event.preventDefault();
      setIsDragOver(true);
    },
    onDragOver: (event: React.DragEvent) => {
      event.preventDefault();
      if (!isDragOver) setIsDragOver(true);
    },
    onDragLeave: (event: React.DragEvent) => {
      if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
        setIsDragOver(false);
      }
    },
    onDrop: (event: React.DragEvent) => {
      event.preventDefault();
      setIsDragOver(false);
      onFilesSelected(event.dataTransfer.files);
    },
  };

  if (!showFull) {
    return (
      <div
        className={`source-collapsed-bar${isDragOver ? " source-collapsed-bar--dragover" : ""}`}
        aria-label="Image source summary"
        {...dragHandlers}
      >
        <div className="source-collapsed-summary">
          <Camera size={18} aria-hidden="true" />
          <strong>
            {imageCount} {imageCount === 1 ? "image" : "images"} loaded
          </strong>
          <span>· {sourceLabel} (drop files here to replace)</span>
        </div>
        <button
          className="button button-secondary"
          type="button"
          onClick={onToggleExpanded}
          aria-expanded="false"
          style={{ minHeight: "34px", padding: "0 12px", fontSize: "0.84rem" }}
        >
          <ChevronDown size={16} aria-hidden="true" />
          Change source
        </button>
      </div>
    );
  }

  return (
    <div className={imageCount ? "source-options" : "source-options source-start"}>
      {!imageCount && (
        <div className="source-intro">
          <AppLogo size={100} />
          <h2>Start a review</h2>
        </div>
      )}
      {imageCount > 0 && (
        <div className="source-expanded-header">
          <span>Image source ({sourceLabel})</span>
          <button
            className="button"
            type="button"
            onClick={onToggleExpanded}
            aria-expanded="true"
            style={{ minHeight: "30px", padding: "0 10px", fontSize: "0.8rem" }}
          >
            <ChevronUp size={15} aria-hidden="true" />
            Hide source
          </button>
        </div>
      )}

      <label
        className={`file-drop${isLocalImporting ? " file-drop--loading" : ""}${isDragOver ? " file-drop--dragover" : ""}`}
        {...dragHandlers}
      >
        <input
          className="file-input"
          type="file"
          accept="image/*"
          multiple
          onChange={(event) => {
            if (event.currentTarget.files) {
              onFilesSelected(event.currentTarget.files);
              event.currentTarget.value = "";
            }
          }}
        />
        {isLocalImporting ? (
          <progress aria-label="Loading local images" className="loading-spinner loading-spinner--sm" />
        ) : (
          <Camera size={26} aria-hidden="true" />
        )}
        <span className="file-drop-title">
          {isLocalImporting ? "Loading nest camera images…" : "Add nest camera images"}
        </span>
        <span className="file-drop-meta">
          {isLocalImporting
            ? `${importProgress.loaded.toLocaleString()} / ${importProgress.total.toLocaleString()} files`
            : imageCount
              ? `${imageCount} files loaded`
              : "Drop or select JPG, PNG, or WebP"}
        </span>
      </label>

      <div className="source-panel" aria-label="Synology NAS image source">
        <div className="source-panel-title">
          <Server size={20} aria-hidden="true" />
          <span>Synology NAS</span>
        </div>
        <label>
          Folder path
          <input
            value={synologyFolder}
            onChange={(event) => onSynologyFolderChange(event.currentTarget.value)}
            placeholder="Use the saved starting folder"
          />
        </label>
        <label>
          Page size
          <input
            min={1}
            max={2000}
            type="number"
            value={synologyLimit}
            onChange={(event) => {
              const parsed = Number(event.currentTarget.value);
              const next = Number.isFinite(parsed) && parsed > 0 ? Math.min(2000, Math.max(1, Math.trunc(parsed))) : 300;
              onSynologyLimitChange(next);
            }}
          />
        </label>
        <button
          className="button button-primary"
          type="button"
          onClick={onLoadSynologyImages}
          disabled={isLoadingSynology}
        >
          {isLoadingSynology ? (
            <progress aria-label="Loading NAS images" className="loading-spinner loading-spinner--sm" />
          ) : null}
          {isLoadingSynology ? "Loading…" : "Load NAS images"}
        </button>
        <div className="nas-folder-source">
          <NasFolderPicker value={synologyFolder} onChange={onSynologyFolderChange} disabled={isBusy} />
        </div>
      </div>
    </div>
  );
}
