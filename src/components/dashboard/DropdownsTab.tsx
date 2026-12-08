"use client";

import { useState } from "react";
import { supabase } from "@/lib/supabase";
import { logAuditEvent } from "@/lib/audit-logger";
import type { ChoiceTable } from "@/lib/choices";
import type { DynamicChoices } from "@/lib/annotation-data";
import { EditableListCard, type EditableListItem } from "@/components/EditableListCard";

interface DropdownsTabProps {
  choices: DynamicChoices;
  adminUser: string;
  onUpdateLookupItem: (table: ChoiceTable, column: string, item: EditableListItem, nextValue: string, label: string) => Promise<boolean>;
  onDeleteLookupItem: (table: ChoiceTable, column: string, item: EditableListItem, label: string) => Promise<void>;
  onRefreshTables: (tables: readonly string[]) => void;
  onFeedback: (msg: string) => void;
  onError: (err: unknown, fallback: string) => void;
  onClearError: () => void;
  onSetErrorMessage: (msg: string) => void;
}

export function DropdownsTab({
  choices,
  adminUser,
  onUpdateLookupItem,
  onDeleteLookupItem,
  onRefreshTables,
  onFeedback,
  onError,
  onClearError,
  onSetErrorMessage,
}: DropdownsTabProps) {
  const [newCamera, setNewCamera] = useState("");
  const [newLocation, setNewLocation] = useState("");
  const [newReviewer, setNewReviewer] = useState("");
  const [bulkLocationsText, setBulkLocationsText] = useState("");
  const [bulkCamerasText, setBulkCamerasText] = useState("");
  const [bulkLocationsImporting, setBulkLocationsImporting] = useState(false);
  const [bulkCamerasImporting, setBulkCamerasImporting] = useState(false);

  async function handleAddCamera(e: React.FormEvent) {
    e.preventDefault();
    const name = newCamera.trim();
    if (!name) return;
    try {
      onClearError();
      const { error } = await supabase.from("cameras").insert({ name });
      if (error) throw error;
      await logAuditEvent({
        table_name: "cameras",
        action: "CREATE",
        user_name: adminUser || "Admin",
        summary: `Added Camera Unit "${name}"`,
        new_data: { name },
      });
      setNewCamera("");
      onFeedback(`Camera Unit "${name}" added.`);
      onRefreshTables(["cameras", "audit_logs"]);
    } catch (err) {
      onError(err, "Error adding camera unit.");
    }
  }

  async function handleAddLocation(e: React.FormEvent) {
    e.preventDefault();
    const name = newLocation.trim();
    if (!name) return;
    try {
      onClearError();
      const { error } = await supabase.from("site_locations").insert({ name });
      if (error) throw error;
      await logAuditEvent({
        table_name: "site_locations",
        action: "CREATE",
        user_name: adminUser || "Admin",
        summary: `Added Camera Location "${name}"`,
        new_data: { name },
      });
      setNewLocation("");
      onFeedback(`Camera Location "${name}" added.`);
      onRefreshTables(["site_locations", "audit_logs"]);
    } catch (err) {
      onError(err, "Error adding camera location.");
    }
  }

  async function handleAddReviewer(e: React.FormEvent) {
    e.preventDefault();
    const name = newReviewer.trim();
    if (!name) return;
    try {
      onClearError();
      const { error } = await supabase.from("team_members").insert({ name });
      if (error) throw error;
      await logAuditEvent({
        table_name: "team_members",
        action: "CREATE",
        user_name: adminUser || "Admin",
        summary: `Added Reviewer "${name}"`,
        new_data: { name },
      });
      setNewReviewer("");
      onFeedback(`Reviewer "${name}" added.`);
      onRefreshTables(["team_members", "audit_logs"]);
    } catch (err) {
      onError(err, "Error adding reviewer.");
    }
  }

  async function handleBulkImportLocations() {
    if (!bulkLocationsText.trim()) return;
    setBulkLocationsImporting(true);
    try {
      onClearError();
      const items = bulkLocationsText
        .split(/\r?\n/)
        .map((line) => line.trim())
        .filter((line) => line.length > 0);
      const uniqueItems = Array.from(new Set(items));
      const existingLocations = new Set(choices.locations.map((l) => l.name));
      const newItems = uniqueItems.filter((item) => !existingLocations.has(item));

      if (newItems.length === 0) {
        onSetErrorMessage("All entered Camera Locations are already present in the database.");
        return;
      }

      const { error } = await supabase.from("site_locations").insert(newItems.map((name) => ({ name })));
      if (error) throw error;

      await logAuditEvent({
        table_name: "site_locations",
        action: "CREATE",
        user_name: adminUser || "Admin",
        summary: `Bulk imported ${newItems.length} Camera Location(s)`,
        new_data: { count: newItems.length, items: newItems },
      });

      setBulkLocationsText("");
      onFeedback(`Successfully imported ${newItems.length} new Camera Location(s).`);
      onRefreshTables(["site_locations", "audit_logs"]);
    } catch (err) {
      onError(err, "Error performing bulk import.");
    } finally {
      setBulkLocationsImporting(false);
    }
  }

  async function handleBulkImportCameras() {
    if (!bulkCamerasText.trim()) return;
    setBulkCamerasImporting(true);
    try {
      onClearError();
      const items = bulkCamerasText
        .split(/\r?\n/)
        .map((line) => line.trim())
        .filter((line) => line.length > 0);
      const uniqueItems = Array.from(new Set(items));
      const existingCameras = new Set(choices.cameras.map((c) => c.name));
      const newItems = uniqueItems.filter((item) => !existingCameras.has(item));

      if (newItems.length === 0) {
        onSetErrorMessage("All entered Camera Units are already present in the database.");
        return;
      }

      const { error } = await supabase.from("cameras").insert(newItems.map((name) => ({ name })));
      if (error) throw error;

      await logAuditEvent({
        table_name: "cameras",
        action: "CREATE",
        user_name: adminUser || "Admin",
        summary: `Bulk imported ${newItems.length} Camera Unit(s)`,
        new_data: { count: newItems.length, items: newItems },
      });

      setBulkCamerasText("");
      onFeedback(`Successfully imported ${newItems.length} new Camera Unit(s).`);
      onRefreshTables(["cameras", "audit_logs"]);
    } catch (err) {
      onError(err, "Error performing bulk import.");
    } finally {
      setBulkCamerasImporting(false);
    }
  }

  return (
    <>
      <div className="dashboard-panel">
        <div className="form-grid" style={{ gap: "20px" }}>
          <EditableListCard
            title={`Active Camera Units (${choices.cameras.length})`}
            columnHeader="Camera Unit"
            items={choices.cameras.map((c) => ({ id: c.id, value: c.name }))}
            emptyMessage="No camera units configured."
            searchPlaceholder="Filter camera units..."
            onSaveEdit={(item, nextValue) => onUpdateLookupItem("cameras", "name", item, nextValue, "Camera Unit")}
            onDelete={(item) => onDeleteLookupItem("cameras", "name", item, "Camera Unit")}
          />

          <EditableListCard
            title={`Camera Locations (${choices.locations.length})`}
            columnHeader="Camera Location"
            items={choices.locations.map((l) => ({ id: l.id, value: l.name }))}
            emptyMessage="No camera locations configured."
            searchPlaceholder="Filter locations..."
            onSaveEdit={(item, nextValue) => onUpdateLookupItem("site_locations", "name", item, nextValue, "Camera Location")}
            onDelete={(item) => onDeleteLookupItem("site_locations", "name", item, "Camera Location")}
          />

          <EditableListCard
            title={`Team Members / Reviewers (${choices.teamMembers.length})`}
            columnHeader="Reviewer Name"
            items={choices.teamMembers.map((m) => ({ id: m.id, value: m.name }))}
            emptyMessage="No team members configured."
            onSaveEdit={(item, nextValue) => onUpdateLookupItem("team_members", "name", item, nextValue, "Reviewer")}
            onDelete={(item) => onDeleteLookupItem("team_members", "name", item, "Reviewer")}
          />
        </div>

        <div className="form-grid" style={{ gap: "20px" }}>
          <div className="admin-card">
            <h3>Add New Camera Unit</h3>
            <form onSubmit={handleAddCamera} className="form-grid">
              <label>
                Camera Unit
                <input
                  type="text"
                  placeholder="e.g. KDOFAW015"
                  value={newCamera}
                  onChange={(e) => setNewCamera(e.target.value)}
                  required
                />
              </label>
              <button type="submit" className="button button-primary">
                Add Camera Unit
              </button>
            </form>
          </div>

          <div className="admin-card">
            <h3>Add New Camera Location</h3>
            <form onSubmit={handleAddLocation} className="form-grid">
              <label>
                Camera Location
                <input
                  type="text"
                  placeholder="e.g. WAIA_TC_RED1884"
                  value={newLocation}
                  onChange={(e) => setNewLocation(e.target.value)}
                  required
                />
              </label>
              <button type="submit" className="button button-primary">
                Add Camera Location
              </button>
            </form>
          </div>

          <div className="admin-card">
            <h3>Add Team Member</h3>
            <form onSubmit={handleAddReviewer} className="form-grid">
              <label>
                Reviewer Name
                <input
                  type="text"
                  placeholder="e.g. maddy_hartshorn"
                  value={newReviewer}
                  onChange={(e) => setNewReviewer(e.target.value)}
                  required
                />
              </label>
              <button type="submit" className="button button-primary">
                Add Member
              </button>
            </form>
          </div>
        </div>
      </div>

      <div className="admin-card" style={{ marginTop: "24px" }}>
        <h3>Bulk Import / Batch Upload</h3>
        <p style={{ color: "var(--muted)", fontSize: "0.86rem", marginBottom: "16px", lineHeight: "1.4" }}>
          Paste a list copied from Excel, Google Sheets, or a text file (one name per line). Duplicates and existing entries are filtered out automatically.
        </p>
        <div className="form-grid" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(320px, 1fr))", gap: "24px" }}>
          <div style={{ display: "grid", gap: "10px", contentVisibility: "auto" }}>
            <label style={{ fontWeight: 800, color: "var(--muted)", display: "grid", gap: "6px" }}>
              Batch Add Camera Locations
              <textarea
                rows={6}
                placeholder={"Paste camera locations here (one per line)\ne.g.\nWAIA_TC_RED1884\nSHIP_TC_CAT01"}
                value={bulkLocationsText}
                onChange={(e) => setBulkLocationsText(e.target.value)}
                style={{ marginTop: "6px", fontFamily: "monospace", minHeight: "130px" }}
              />
            </label>
            <button
              type="button"
              className="button button-primary"
              onClick={handleBulkImportLocations}
              disabled={bulkLocationsImporting || !bulkLocationsText.trim()}
            >
              {bulkLocationsImporting ? "Importing..." : "Import Locations"}
            </button>
          </div>

          <div style={{ display: "grid", gap: "10px", contentVisibility: "auto" }}>
            <label style={{ fontWeight: 800, color: "var(--muted)", display: "grid", gap: "6px" }}>
              Batch Add Camera Units
              <textarea
                rows={6}
                placeholder={"Paste camera units here (one per line)\ne.g.\nKDOFAW015\nKESRP001"}
                value={bulkCamerasText}
                onChange={(e) => setBulkCamerasText(e.target.value)}
                style={{ marginTop: "6px", fontFamily: "monospace", minHeight: "130px" }}
              />
            </label>
            <button
              type="button"
              className="button button-primary"
              onClick={handleBulkImportCameras}
              disabled={bulkCamerasImporting || !bulkCamerasText.trim()}
            >
              {bulkCamerasImporting ? "Importing..." : "Import Camera Units"}
            </button>
          </div>
        </div>
      </div>
    </>
  );
}
