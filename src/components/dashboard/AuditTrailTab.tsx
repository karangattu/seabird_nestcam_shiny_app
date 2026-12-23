"use client";

import { X } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import type { AuditLogRecord } from "@/lib/audit-logger";

interface AuditTrailTabProps {
  auditLogs: AuditLogRecord[];
}

export function AuditTrailTab({ auditLogs }: AuditTrailTabProps) {
  const [auditSearch, setAuditSearch] = useState("");
  const [auditActionFilter, setAuditActionFilter] = useState("");
  const [auditTableFilter, setAuditTableFilter] = useState("");
  const [auditUserFilter, setAuditUserFilter] = useState("");
  const [viewingLogDetails, setViewingLogDetails] = useState<AuditLogRecord | null>(null);
  const modalRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!viewingLogDetails) return;
    modalRef.current?.focus();
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setViewingLogDetails(null);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [viewingLogDetails]);

  const uniqueAuditUsers = useMemo(() => {
    return Array.from(new Set(auditLogs.map((l) => l.user_name).filter(Boolean))).sort();
  }, [auditLogs]);

  const filteredAuditLogs = useMemo(() => {
    const query = auditSearch.trim().toLowerCase();
    return auditLogs.filter((log) => {
      if (auditActionFilter && log.action !== auditActionFilter) return false;
      if (auditTableFilter && log.table_name !== auditTableFilter) return false;
      if (auditUserFilter && log.user_name !== auditUserFilter) return false;
      if (query) {
        const matches =
          log.summary?.toLowerCase().includes(query) ||
          log.user_name?.toLowerCase().includes(query) ||
          log.table_name?.toLowerCase().includes(query) ||
          log.action?.toLowerCase().includes(query);
        if (!matches) return false;
      }
      return true;
    });
  }, [auditActionFilter, auditLogs, auditSearch, auditTableFilter, auditUserFilter]);

  function handleExportAuditCsv() {
    if (!filteredAuditLogs.length) return;
    const columns = ["Timestamp", "User", "Action", "Target Table", "Summary", "Previous Data", "New Data"];
    const header = columns.join(",");
    const rows = filteredAuditLogs.map((log) =>
      [
        log.created_at,
        log.user_name,
        log.action,
        log.table_name,
        log.summary,
        log.old_data ? JSON.stringify(log.old_data) : "",
        log.new_data ? JSON.stringify(log.new_data) : "",
      ]
        .map((val) => `"${String(val).replace(/"/g, '""')}"`)
        .join(","),
    );
    const blob = new Blob([[header, ...rows].join("\n")], { type: "text/csv;charset=utf-8" });
    const objectUrl = URL.createObjectURL(blob);
    const downloadLink = document.createElement("a");
    downloadLink.href = objectUrl;
    downloadLink.download = `supabase-audit-logs-${new Date().toISOString().slice(0, 10)}.csv`;
    downloadLink.click();
    window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
  }

  return (
    <>
      <div className="admin-card">
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "14px", marginBottom: "16px" }}>
          <div>
            <h3 style={{ margin: 0 }}>Activity & Audit Trail ({filteredAuditLogs.length})</h3>
            <p style={{ margin: "4px 0 0", color: "var(--muted)", fontSize: "0.85rem" }}>
              Full history of who created, modified, or deleted records in the database.
            </p>
          </div>
          <button
            className="button"
            onClick={handleExportAuditCsv}
            disabled={filteredAuditLogs.length === 0}
            type="button"
          >
            Export Audit CSV
          </button>
        </div>

        <div className="audit-filter-bar">
          <input
            type="search"
            placeholder="Search user, action, summary..."
            value={auditSearch}
            onChange={(e) => setAuditSearch(e.target.value)}
          />
          <select
            value={auditActionFilter}
            onChange={(e) => setAuditActionFilter(e.target.value)}
          >
            <option value="">All Actions</option>
            <option value="CREATE">CREATE</option>
            <option value="UPDATE">UPDATE</option>
            <option value="DELETE">DELETE</option>
          </select>
          <select
            value={auditTableFilter}
            onChange={(e) => setAuditTableFilter(e.target.value)}
          >
            <option value="">All Categories / Tables</option>
            <option value="annotations">Annotations</option>
            <option value="cameras">Camera Units</option>
            <option value="site_locations">Camera Locations</option>
            <option value="species">Species</option>
            <option value="behaviors">Behaviors</option>
            <option value="age">Age</option>
            <option value="banded">Banded</option>
            <option value="quality">Quality</option>
            <option value="team_members">Team Members</option>
            <option value="templates">Templates</option>
          </select>
          <select
            value={auditUserFilter}
            onChange={(e) => setAuditUserFilter(e.target.value)}
          >
            <option value="">All Users</option>
            {uniqueAuditUsers.map((u) => (
              <option key={u} value={u}>{u}</option>
            ))}
          </select>
        </div>

        <div className="table-wrap" style={{ maxHeight: "550px", overflowY: "auto" }}>
          <table className="admin-table">
            <thead>
              <tr>
                <th style={{ width: "160px" }}>Timestamp</th>
                <th style={{ width: "130px" }}>User</th>
                <th style={{ width: "90px" }}>Action</th>
                <th style={{ width: "130px" }}>Target</th>
                <th>Summary</th>
                <th style={{ width: "80px", textAlign: "right" }}>Data</th>
              </tr>
            </thead>
            <tbody>
              {filteredAuditLogs.map((log) => (
                <tr key={log.id}>
                  <td style={{ fontSize: "0.82rem", whiteSpace: "nowrap" }}>
                    {log.created_at ? new Date(log.created_at).toLocaleString() : "—"}
                  </td>
                  <td>
                    <span className="pill-badge user">
                      {log.user_name}
                    </span>
                  </td>
                  <td>
                    <span className={`pill-badge ${log.action.toLowerCase()}`}>
                      {log.action}
                    </span>
                  </td>
                  <td><strong>{log.table_name}</strong></td>
                  <td>{log.summary}</td>
                  <td style={{ textAlign: "right" }}>
                    {(log.old_data || log.new_data) && (
                      <button
                        className="button"
                        style={{ padding: "3px 8px", fontSize: "0.8rem", minHeight: "unset" }}
                        onClick={() => setViewingLogDetails(log)}
                        type="button"
                      >
                        View
                      </button>
                    )}
                  </td>
                </tr>
              ))}
              {filteredAuditLogs.length === 0 && (
                <tr>
                  <td colSpan={6} style={{ textAlign: "center", color: "var(--muted)", padding: "24px" }}>
                    {auditLogs.length === 0
                      ? "No audit records logged yet. Operations will be recorded here automatically."
                      : "No activity logs match the selected filters."}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {viewingLogDetails && (
        <div className="modal-backdrop" onClick={() => setViewingLogDetails(null)}>
          <div
            ref={modalRef}
            className="modal-card"
            role="dialog"
            aria-modal="true"
            aria-labelledby="audit-detail-modal-title"
            tabIndex={-1}
            onClick={(e) => e.stopPropagation()}
            style={{ maxWidth: "600px", width: "90%" }}
          >
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "16px" }}>
              <h3 id="audit-detail-modal-title" style={{ margin: 0 }}>Audit Entry Details</h3>
              <button
                className="icon-button"
                onClick={() => setViewingLogDetails(null)}
                type="button"
                aria-label="Close audit entry details"
              >
                <X size={20} aria-hidden="true" />
              </button>
            </div>
            <p><strong>Action:</strong> {viewingLogDetails.action} on <code>{viewingLogDetails.table_name}</code> by <strong>{viewingLogDetails.user_name}</strong></p>
            <p style={{ color: "var(--muted)", fontSize: "0.85rem" }}>
              {viewingLogDetails.created_at ? new Date(viewingLogDetails.created_at).toLocaleString() : "—"}
            </p>
            <p>{viewingLogDetails.summary}</p>
            {viewingLogDetails.old_data && (
              <div style={{ marginTop: "12px" }}>
                <strong>Previous Data:</strong>
                <pre className="audit-json-pre">
                  {JSON.stringify(viewingLogDetails.old_data, null, 2)}
                </pre>
              </div>
            )}
            {viewingLogDetails.new_data && (
              <div style={{ marginTop: "12px" }}>
                <strong>New Data:</strong>
                <pre className="audit-json-pre">
                  {JSON.stringify(viewingLogDetails.new_data, null, 2)}
                </pre>
              </div>
            )}
          </div>
        </div>
      )}
    </>
  );
}
