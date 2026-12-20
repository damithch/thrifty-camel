"use client";

import { useCallback, useEffect, useState } from "react";
import { api } from "./api";

type Result<T> = { key: string | null; path: string | null; data?: T; error: string | null };

/** Loads a backend path and loads it again when the path or `version` changes. Pass null to skip. */
export function useApi<T>(path: string | null, version = 0) {
  const [tick, setTick] = useState(0);
  const key = path === null ? null : `${path}#${version}#${tick}`;
  const [res, setRes] = useState<Result<T>>({ key: null, path: null, error: null });

  useEffect(() => {
    if (key === null || path === null) return;
    let live = true;
    api<T>(path)
      .then((data) => live && setRes({ key, path, data, error: null }))
      .catch((e: Error) => live && setRes((r) => ({ key, path, data: r.path === path ? r.data : undefined, error: e.message })));
    return () => {
      live = false;
    };
  }, [key, path]);

  const reload = useCallback(() => setTick((t) => t + 1), []);
  const samePath = path !== null && res.path === path;
  return {
    // Keeps showing the last result for this path while it reloads; never shows another path's data.
    data: samePath ? res.data : undefined,
    error: samePath ? res.error : null,
    loading: path !== null && res.key !== key,
    reload,
  };
}
