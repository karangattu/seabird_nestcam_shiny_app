"use client";

import { Camera, ChevronDown, ChevronUp, Server } from "lucide-react";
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
  const showFull = imageCount === 0 || isExpanded;
  const isLocalImporting = importProgress?.source === "local";
  const isBusy = isLoadingSynology || Boolean(importProgress);

  if (!showFull) {
    return (
      <div
        className="source-collapsed-bar"
        aria-label="Image source summary"
        onDragOver={(event) => event.preventDefault()}
        onDrop={(event) => {
          event.preventDefault();
          onFilesSelected(event.dataTransfer.files);
        }}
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
    <div>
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
        className={`file-drop${isLocalImporting ? " file-drop--loading" : ""}`}
        onDragOver={(event) => event.preventDefault()}
        onDrop={(event) => {
          event.preventDefault();
          onFilesSelected(event.dataTransfer.files);
        }}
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
              : "JPG, PNG, or WebP"}
        </span>
      </label>

      <div className="source-panel" aria-label="Synology NAS image source">
        <div className="source-panel-title">
          <Server size={20} aria-hidden="true" />
          <span>Synology NAS</span>
        </div>
        <div className="nas-folder-source">
          <label>
            Folder path
            <input
              value={synologyFolder}
              onChange={(event) => onSynologyFolderChange(event.currentTarget.value)}
              placeholder="Use the saved starting folder"
            />
          </label>
          <NasFolderPicker value={synologyFolder} onChange={onSynologyFolderChange} disabled={isBusy} />
        </div>
        <label>
          Page size
          <input
            min={1}
            max={2000}
            type="number"
            value={synologyLimit}
            onChange={(event) => onSynologyLimitChange(Number(event.currentTarget.value) || 300)}
          />
        </label>
        <button
          className="button button-ghost"
          type="button"
          onClick={onLoadSynologyImages}
          disabled={isLoadingSynology}
        >
          {isLoadingSynology ? (
            <progress aria-label="Loading NAS images" className="loading-spinner loading-spinner--sm" />
          ) : (
            <Server size={20} aria-hidden="true" />
          )}
          {isLoadingSynology ? "Loading…" : "Load NAS images"}
        </button>
      </div>
    </div>
  );
}
