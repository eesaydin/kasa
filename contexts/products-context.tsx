"use client";

import React, { createContext, useContext, useState, useEffect, useMemo } from "react";
import {
  collection,
  query,
  where,
  orderBy,
  onSnapshot,
} from "firebase/firestore";
import { db } from "@/lib/firebase/config";
import { Product } from "@/types";
import { useAuth } from "@/contexts/auth-context";

interface ProductsContextValue {
  products: Product[]; // Active products (isArchived = false)
  allProducts: Product[]; // Active products kept for backward compatibility with consumers
  loading: boolean;
  error: Error | null;
  // Derived data
  criticalStock: Product[];
}

const ProductsContext = createContext<ProductsContextValue | undefined>(undefined);

export function ProductsProvider({ children }: { children: React.ReactNode }) {
  const { user } = useAuth();
  const [allProducts, setAllProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<Error | null>(null);

  useEffect(() => {
    // Only subscribe if user is authenticated
    if (!user) {
      setAllProducts([]);
      setLoading(false);
      return;
    }

    setLoading(true);
    setError(null);

    // Global consumers only use active products. Archived records are fetched
    // explicitly by admin tools when needed.
    const q = query(
      collection(db, "products"),
      where("isArchived", "==", false),
      orderBy("name", "asc")
    );

    const unsubscribe = onSnapshot(
      q,
      (snapshot) => {
        const productsData: Product[] = snapshot.docs.map((doc) => ({
          id: doc.id,
          ...doc.data(),
        })) as Product[];

        setAllProducts(productsData);
        setLoading(false);
      },
      (err) => {
        console.error("Error fetching products:", err);
        setError(err as Error);
        setLoading(false);
      }
    );

    return () => unsubscribe();
  }, [user]);

  // Memoize derived data to prevent unnecessary recalculations
  const value = useMemo(() => {
    // Active products (not archived and not deleted)
    const products = allProducts.filter((p) => !p.isArchived && !p.isDeleted);

    // Critical stock products
    const criticalStock = products.filter(
      (product) =>
        product.minStockLevel !== null &&
        product.stock <= product.minStockLevel
    );

    return {
      products,
      allProducts,
      loading,
      error,
      criticalStock,
    };
  }, [allProducts, loading, error]);

  return (
    <ProductsContext.Provider value={value}>
      {children}
    </ProductsContext.Provider>
  );
}

/** Ürünler sayfada zaten yüklüyse onları kullanır, değilse yükler. */
export function EnsureProducts({ children }: { children: React.ReactNode }) {
  return useContext(ProductsContext) ? <>{children}</> : <ProductsProvider>{children}</ProductsProvider>;
}

/**
 * Hook to consume products from global context
 * This replaces direct calls to useProducts() hook
 */
export function useProductsContext() {
  const context = useContext(ProductsContext);
  if (context === undefined) {
    throw new Error("useProductsContext must be used within a ProductsProvider");
  }
  return context;
}
