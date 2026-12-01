"use client";

import { useState, useCallback, useRef } from "react";
import {
  collection,
  query,
  where,
  orderBy,
  limit,
  startAfter,
  getDocs,
} from "firebase/firestore";
import { db } from "@/lib/firebase/config";
import { Product } from "@/types";

interface PaginatedProductsFilters {
  category?: string;
  sortField?: string;
  sortDirection?: "asc" | "desc";
}

export const usePaginatedProducts = (initialLimit = 50) => {
  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<Error | null>(null);
  const lastDocRef = useRef<any>(null);
  const [hasMore, setHasMore] = useState(true);
  const loadingMoreRef = useRef(false);

  const fetchProducts = useCallback(
    async (
      isLoadMore = false,
      filters: PaginatedProductsFilters = {}
    ) => {
      if (loadingMoreRef.current || (isLoadMore && !lastDocRef.current)) return;

      if (!isLoadMore) {
        setLoading(true);
      } else {
        setLoadingMore(true);
        loadingMoreRef.current = true;
      }
      setError(null);

      try {
        const constraints: any[] = [
          where("isArchived", "==", false),
        ];

        // Category filter at DB level
        if (filters.category && filters.category !== "all") {
          constraints.push(where("category", "==", filters.category));
        }

        // Sort - Firestore requires the orderBy field to be consistent with where clauses
        const sortField = filters.sortField || "name";
        const sortDir = filters.sortDirection || "asc";

        // Map sort fields to Firestore field names
        const firestoreFieldMap: Record<string, string> = {
          name: "name",
          stock: "stock",
          cost: "averageCost",
          price: "salePrice",
          category: "category",
        };

        const firestoreField = firestoreFieldMap[sortField] || "name";
        constraints.push(orderBy(firestoreField, sortDir));

        // Pagination cursor
        if (isLoadMore && lastDocRef.current) {
          constraints.push(startAfter(lastDocRef.current));
        }

        constraints.push(limit(initialLimit));

        const q = query(collection(db, "products"), ...constraints);
        const snapshot = await getDocs(q);

        const newProducts = snapshot.docs.map((doc) => ({
          id: doc.id,
          ...doc.data(),
        })) as Product[];

        // Filter out deleted products
        const validProducts = newProducts.filter((p) => p.isDeleted !== true);

        if (isLoadMore) {
          setProducts((prev) => [...prev, ...validProducts]);
        } else {
          setProducts(validProducts);
        }

        // Update cursor
        const lastVisible = snapshot.docs[snapshot.docs.length - 1];
        lastDocRef.current = lastVisible || null;
        setHasMore(snapshot.docs.length === initialLimit);
      } catch (err) {
        console.error("Error fetching paginated products:", err);
        setError(err as Error);
      } finally {
        setLoading(false);
        setLoadingMore(false);
        loadingMoreRef.current = false;
      }
    },
    [initialLimit]
  );

  // Reset and fetch initial batch
  const refresh = useCallback(
    (filters: PaginatedProductsFilters = {}) => {
      lastDocRef.current = null;
      setHasMore(true);
      return fetchProducts(false, filters);
    },
    [fetchProducts]
  );

  // Load next batch
  const loadMore = useCallback(
    (filters: PaginatedProductsFilters = {}) => {
      if (hasMore && !loadingMore) {
        fetchProducts(true, filters);
      }
    },
    [fetchProducts, hasMore, loadingMore]
  );

  return {
    products,
    loading,
    loadingMore,
    error,
    hasMore,
    refresh,
    loadMore,
  };
};
