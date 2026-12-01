"use client";

import React, { createContext, useContext, useState, useEffect, useMemo } from "react";
import { Supplier } from "@/types";
import { subscribeToSuppliers } from "@/lib/firebase/suppliers";
import { useAuth } from "@/contexts/auth-context";

interface SuppliersContextValue {
  suppliers: Supplier[]; // All suppliers
  suppliersWithDebt: Supplier[]; // Suppliers with totalBalance > 0
  loading: boolean;
  error: Error | null;
  // Derived data
  totalSupplierDebt: number;
  suppliersWithDebtCount: number;
}

const SuppliersContext = createContext<SuppliersContextValue | undefined>(undefined);

export function SuppliersProvider({ children }: { children: React.ReactNode }) {
  const { user } = useAuth();
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<Error | null>(null);

  useEffect(() => {
    // Only subscribe if user is authenticated
    if (!user) {
      setSuppliers([]);
      setLoading(false);
      return;
    }

    setLoading(true);
    setError(null);

    // Subscribe to suppliers using existing library function
    const unsubscribe = subscribeToSuppliers((suppliersData) => {
      setSuppliers(suppliersData);
      setLoading(false);
    });

    return () => unsubscribe();
  }, [user]);

  // Memoize derived data
  const value = useMemo(() => {
    // Suppliers with debt
    const suppliersWithDebt = suppliers.filter((s) => s.totalBalance > 0);

    // Calculate total debt
    const totalSupplierDebt = suppliers.reduce(
      (sum, supplier) => sum + supplier.totalBalance,
      0
    );

    return {
      suppliers,
      suppliersWithDebt,
      loading,
      error,
      totalSupplierDebt,
      suppliersWithDebtCount: suppliersWithDebt.length,
    };
  }, [suppliers, loading, error]);

  return (
    <SuppliersContext.Provider value={value}>
      {children}
    </SuppliersContext.Provider>
  );
}

/**
 * Hook to consume suppliers from global context
 * This replaces direct calls to useSuppliers() hook
 */
export function useSuppliersContext() {
  const context = useContext(SuppliersContext);
  if (context === undefined) {
    throw new Error("useSuppliersContext must be used within a SuppliersProvider");
  }
  return context;
}
