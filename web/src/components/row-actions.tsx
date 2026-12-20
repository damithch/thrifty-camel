"use client";

import { useState } from "react";

/** Edit and Delete buttons for a table row; Delete asks once inline before it runs. */
export function RowActions({ onEdit, onDelete }: { onEdit: () => void; onDelete: () => Promise<void> }) {
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  if (confirm)
    return (
      <span className="flex justify-end gap-1.5">
        <button
          className="btn btn-sm btn-danger"
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            try {
              await onDelete();
            } finally {
              setBusy(false);
              setConfirm(false);
            }
          }}
        >
          {busy ? "Deleting…" : "Delete"}
        </button>
        <button className="btn btn-sm" onClick={() => setConfirm(false)}>Keep</button>
      </span>
    );
  return (
    <span className="flex justify-end gap-1.5">
      <button className="btn btn-sm" onClick={onEdit}>Edit</button>
      <button className="btn btn-sm btn-danger" onClick={() => setConfirm(true)}>Delete</button>
    </span>
  );
}
