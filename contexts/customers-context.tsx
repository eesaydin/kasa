"use client";

import React, { createContext, useContext, useState, useEffect, useMemo } from "react";
import {
  collection,
  query,
  orderBy,
  onSnapshot,
} from "firebase/firestore";
import { db } from "@/lib/firebase/config";
import { Customer } from "@/types";
import { useAuth } from "@/contexts/auth-context";

interface CustomersContextValue {
  customers: Customer[]; // All customers
  customersWithDebt: Customer[]; // Customers with totalBalance > 0
  loading: boolean;
  error: Error | null;
  // Derived data
  totalCustomerDebt: number;
  customersWithDebtCount: number;
}

const CustomersContext = createContext<CustomersContextValue | undefined>(undefined);

export function CustomersProvider({ children }: { children: React.ReactNode }) {
  const { user } = useAuth();
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<Error | null>(null);

  useEffect(() => {
    // Only subscribe if user is authenticated
    if (!user) {
      setCustomers([]);
      setLoading(false);
      return;
    }

    setLoading(true);
    setError(null);

    // Fetch ALL customers - single listener
    const q = query(collection(db, "customers"), orderBy("name", "asc"));

    const unsubscribe = onSnapshot(
      q,
      (snapshot) => {
        const customersData: Customer[] = snapshot.docs
          .filter((doc) => doc.data().isDeleted !== true)
          .map((doc) => ({
            id: doc.id,
            ...doc.data(),
          })) as Customer[];

        setCustomers(customersData);
        setLoading(false);
      },
      (err) => {
        console.error("Error fetching customers:", err);
        setError(err as Error);
        setLoading(false);
      }
    );

    return () => unsubscribe();
  }, [user]);

  // Memoize derived data
  const value = useMemo(() => {
    // Customers with debt
    const customersWithDebt = customers.filter((c) => c.totalBalance > 0);

    // Sort by debt amount descending
    customersWithDebt.sort((a, b) => b.totalBalance - a.totalBalance);

    // Calculate total debt
    const totalCustomerDebt = customersWithDebt.reduce(
      (sum, customer) => sum + customer.totalBalance,
      0
    );

    return {
      customers,
      customersWithDebt,
      loading,
      error,
      totalCustomerDebt,
      customersWithDebtCount: customersWithDebt.length,
    };
  }, [customers, loading, error]);

  return (
    <CustomersContext.Provider value={value}>
      {children}
    </CustomersContext.Provider>
  );
}

/**
 * Hook to consume customers from global context
 * This replaces direct calls to useCustomers() hook
 */
export function useCustomersContext() {
  const context = useContext(CustomersContext);
  if (context === undefined) {
    throw new Error("useCustomersContext must be used within a CustomersProvider");
  }
  return context;
}
