"use client";

import { useMemo, useState } from "react";

export interface EditableListItem {
  id?: string;
  value: string;
}

interface EditableListCardProps {
  title: string;
  columnHeader: string;
  items: EditableListItem[];
  emptyMessage: string;
  searchPlaceholder?: string;
  maxHeight?: string;
  onSaveEdit: (item: EditableListItem, nextValue: string) => Promise<boolean>;
  onDelete: (item: EditableListItem) => Promise<void>;
}

export function EditableListCard({
  title,
  columnHeader,
  items,
  emptyMessage,
  searchPlaceholder,
  maxHeight = "260px",
  onSaveEdit,
  onDelete,
}: EditableListCardProps) {
  const [search, setSearch] = useState("");
  const [editingKey, setEditingKey] = useState<string | null>(null);
  const [editValue, setEditValue] = useState("");
  const [saving, setSaving] = useState(false);

  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return items;
    return items.filter((item) => item.value.toLowerCase().includes(q));
  }, [items, search]);

  function itemKey(item: EditableListItem) {
    return item.id ?? item.value;
  }

  async function submitEdit(item: EditableListItem) {
    const trimmed = editValue.trim();
    if (!trimmed) return;
    if (trimmed === item.value) {
      setEditingKey(null);
      return;
    }
    setSaving(true);
    const ok = await onSaveEdit(item, trimmed);
    setSaving(false);
    if (ok) {
      setEditingKey(null);
    }
  }

  return (
    <div className="admin-card">
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "10px", flexWrap: "wrap", marginBottom: "12px" }}>
        <h3 style={{ margin: 0 }}>{title}</h3>
        {(searchPlaceholder || items.length > 10) && (
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={searchPlaceholder || `Filter ${columnHeader.toLowerCase()}...`}
            style={{ padding: "5px 9px", fontSize: "0.82rem", borderRadius: "6px", border: "1px solid var(--line)", minWidth: "170px", background: "var(--surface)", color: "var(--ink)" }}
          />
        )}
      </div>
      <div className="table-wrap" style={{ maxHeight }}>
        <table className="admin-table">
          <thead>
            <tr>
              <th>{columnHeader}</th>
              <th style={{ width: "145px", textAlign: "right" }}>Action</th>
            </tr>
          </thead>
          <tbody>
            {filteredItems.map((item) => {
              const key = itemKey(item);
              const isEditing = editingKey === key;
              return (
                <tr key={key}>
                  <td className="ident">
                    {isEditing ? (
                      <input
                        className="table-inline-input"
                        type="text"
                        autoFocus
                        value={editValue}
                        aria-label={`Edit ${columnHeader}`}
                        onChange={(e) => setEditValue(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") {
                            e.preventDefault();
                            void submitEdit(item);
                          } else if (e.key === "Escape") {
                            e.preventDefault();
                            setEditingKey(null);
                          }
                        }}
                      />
                    ) : (
                      <strong>{item.value}</strong>
                    )}
                  </td>
                  <td style={{ textAlign: "right" }}>
                    <div className="row-action-links">
                      {isEditing ? (
                        <>
                          <button
                            type="button"
                            className="edit-text-button"
                            disabled={saving || !editValue.trim()}
                            onClick={() => void submitEdit(item)}
                          >
                            Save
                          </button>
                          <button
                            type="button"
                            className="danger-text-button"
                            disabled={saving}
                            onClick={() => setEditingKey(null)}
                          >
                            Cancel
                          </button>
                        </>
                      ) : (
                        <>
                          <button
                            type="button"
                            className="edit-text-button"
                            onClick={() => {
                              setEditingKey(key);
                              setEditValue(item.value);
                            }}
                          >
                            Edit
                          </button>
                          <button
                            type="button"
                            className="danger-text-button"
                            onClick={() => void onDelete(item)}
                          >
                            Delete
                          </button>
                        </>
                      )}
                    </div>
                  </td>
                </tr>
              );
            })}
            {filteredItems.length === 0 && (
              <tr>
                <td colSpan={2} style={{ color: "var(--muted)" }}>
                  {items.length === 0 ? emptyMessage : "No matching entries."}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
