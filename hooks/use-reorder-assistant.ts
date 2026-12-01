"use client";

import { useEffect, useState } from "react";
import type { SupplierCatalog } from "@/types";
import { getSupplierCatalog } from "@/lib/firebase/reorder-stats";

export function useSupplierCatalog(supplierId: string | null, enabled = true) {
  const [catalog, setCatalog] = useState<SupplierCatalog | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    if (!supplierId || !enabled) {
      setCatalog(null);
      setLoading(false);
      return;
    }

    setLoading(true);
    setError(null);
    getSupplierCatalog(supplierId)
      .then((value) => {
        if (!cancelled) setCatalog(value);
      })
      .catch((cause) => {
        if (cancelled) return;
        const code = typeof cause === "object" && cause && "code" in cause
          ? String((cause as { code?: unknown }).code || "")
          : "";
        if (code.includes("permission-denied")) {
          setError("permission-denied");
          return;
        }
        setError(cause instanceof Error ? cause.message : "Katalog yüklenemedi");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [supplierId, enabled]);

  return { catalog, loading, error };
}
