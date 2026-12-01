"use client";

import { useState, useEffect, useCallback, useRef } from "react";
import {
  collection,
  query,
  where,
  orderBy,
  onSnapshot,
  serverTimestamp,
  Timestamp,
  writeBatch,
  doc,
  increment,
  limit,
  startAfter,
  getDocs,
} from "firebase/firestore";
import { db } from "@/lib/firebase/config";
import { Sale, SaleItem, SaleChannel } from "@/types";
import { updateSale as updateSaleFirebase, UpdateSaleData } from "@/lib/firebase/sales";
import { COLLECTIONS } from "@/lib/constants";
import { runTransaction, type Transaction } from "firebase/firestore";
import { addSaleStatsToWriter } from "@/lib/firebase/daily-stats";
import { buildProductReorderUpdate } from "@/lib/firebase/reorder-stats";

const matchesChannelFilter = (sale: Sale, channel?: SaleChannel | "all") => {
  if (!channel || channel === "all") return true;
  if (channel === "pos") return !sale.channel || sale.channel === "pos";
  return sale.channel === channel;
};

type SaleWriteOptions = {
  allowOffline?: boolean;
  currentStockByProduct?: Record<string, number>;
};

async function getValidatedStockUpdates(transaction: Transaction, items: SaleItem[]) {
  const quantitiesByProduct = new Map<string, { quantity: number; productName: string }>();

  items.forEach((item) => {
    const current = quantitiesByProduct.get(item.productId);
    quantitiesByProduct.set(item.productId, {
      quantity: (current?.quantity || 0) + item.quantity,
      productName: item.productName,
    });
  });

  const stockUpdates = await Promise.all(
    Array.from(quantitiesByProduct.entries()).map(async ([productId, item]) => {
      const productRef = doc(db, COLLECTIONS.PRODUCTS, productId);
      const productDoc = await transaction.get(productRef);

      if (!productDoc.exists()) {
        throw new Error(`Ürün bulunamadı: ${item.productName}`);
      }

      const currentStock = Number(productDoc.data().stock || 0);
      if (item.quantity > currentStock) {
        throw new Error(
          `Yetersiz stok: ${item.productName} (Mevcut: ${currentStock}, istenen: ${item.quantity})`
        );
      }

      return {
        productRef,
        quantity: item.quantity,
        currentStock,
        reorderStats: productDoc.data().reorderStats,
      };
    })
  );

  return stockUpdates;
}

function getStockChanges(items: SaleItem[]) {
  const quantitiesByProduct = new Map<string, number>();

  items.forEach((item) => {
    quantitiesByProduct.set(
      item.productId,
      (quantitiesByProduct.get(item.productId) || 0) + item.quantity
    );
  });

  return Array.from(quantitiesByProduct.entries());
}

/**
 * Sale actions hook with stable function references
 * @deprecated Direct exports (createSale, createInternetSale) are maintained for backward compatibility
 * but it's recommended to use this hook instead to prevent infinite loops
 */
export function useSaleActions() {
  const [isProcessing, setIsProcessing] = useState(false);

  const createSale = useCallback(async (
    items: SaleItem[],
    paymentType: "cash" | "card" | "credit",
    customerId: string | null,
    userId: string,
    discount: number = 0,
    customerName?: string | null
  ) => {
    setIsProcessing(true);

    try {
      const statsDate = new Date();
      const saleId = await runTransaction(db, async (transaction) => {
        const stockUpdates = await getValidatedStockUpdates(transaction, items);

        // Create sale document
        const saleRef = doc(collection(db, COLLECTIONS.SALES));
        const subtotal = items.reduce((sum, item) => sum + item.subtotal, 0);
        const totalAmount = Math.max(0, subtotal - discount);

        const saleData: any = {
          items,
          totalAmount,
          discount,
          paymentType,
          customerId,
          customerName: customerName || null,
          status: "completed",
          timestamp: serverTimestamp(),
          userId,
          productIds: items.map(item => item.productId),
          isDeleted: false,
        };

        // Veresiye satışlarda paidAmount: 0 olarak başlat
        if (paymentType === "credit") {
          saleData.paidAmount = 0;
        }

        transaction.set(saleRef, saleData);
        addSaleStatsToWriter(transaction, { ...saleData, timestamp: statsDate });

        // Update product stock
        stockUpdates.forEach(({ productRef, quantity, currentStock, reorderStats }) => {
          transaction.update(productRef, {
            stock: increment(-quantity),
            updatedAt: serverTimestamp(),
            ...buildProductReorderUpdate({
              date: statsDate,
              quantityDelta: quantity,
              transactionDelta: 1,
              currentStock,
              stockDelta: -quantity,
              existingStats: reorderStats,
            }),
          });
        });

        // Update customer balance if credit sale
        if (paymentType === "credit" && customerId) {
          const customerRef = doc(db, COLLECTIONS.CUSTOMERS, customerId);
          transaction.update(customerRef, {
            totalBalance: increment(totalAmount),
          });
        }

        return saleRef.id;
      });

      return saleId;
    } catch (error) {
      console.error("Error creating sale:", error);
      throw error;
    } finally {
      setIsProcessing(false);
    }
  }, []);

  const createInternetSale = useCallback(async (
    items: SaleItem[],
    customPrice: number,
    channel: SaleChannel,
    channelNote: string | null,
    userId: string
  ) => {
    setIsProcessing(true);

    try {
      const statsDate = new Date();
      const saleRef = doc(collection(db, "sales"));

      // Distribute custom price across items to ensure consistency
      const originalTotal = items.reduce((sum, item) => sum + item.subtotal, 0);
      const ratio = originalTotal > 0 ? customPrice / originalTotal : 1;

      const adjustedItems = items.map(item => {
        const newUnitPrice = item.unitPrice * ratio;
        return {
          ...item,
          unitPrice: newUnitPrice,
          subtotal: newUnitPrice * item.quantity
        };
      });

      // Fix rounding errors by adding difference to the first item
      const adjustedTotal = adjustedItems.reduce((sum, item) => sum + item.subtotal, 0);
      const difference = customPrice - adjustedTotal;

      if (Math.abs(difference) > 0.001 && adjustedItems.length > 0) {
        adjustedItems[0].subtotal += difference;
        // We don't adjust unitPrice here to keep it simple, subtotal is what matters for accounting usually
      }

      await runTransaction(db, async (transaction) => {
        const stockUpdates = await getValidatedStockUpdates(transaction, items);

        const saleData = {
          items: adjustedItems,
          totalAmount: customPrice,
          paymentType: "card",
          customerId: null,
          status: "completed",
          timestamp: serverTimestamp(),
          userId,
          channel,
          channelNote,
          productIds: adjustedItems.map(item => item.productId),
          isDeleted: false,
        };

        transaction.set(saleRef, saleData);
        addSaleStatsToWriter(transaction, { ...saleData, timestamp: statsDate });

        stockUpdates.forEach(({ productRef, quantity, currentStock, reorderStats }) => {
          transaction.update(productRef, {
            stock: increment(-quantity),
            updatedAt: serverTimestamp(),
            ...buildProductReorderUpdate({
              date: statsDate,
              quantityDelta: quantity,
              transactionDelta: 1,
              currentStock,
              stockDelta: -quantity,
              existingStats: reorderStats,
            }),
          });
        });
      });

      return saleRef.id;
    } catch (error) {
      console.error("Error creating internet sale:", error);
      throw error;
    } finally {
      setIsProcessing(false);
    }
  }, []);

  const updateSale = useCallback(async (
    saleId: string,
    updates: UpdateSaleData
  ) => {
    setIsProcessing(true);
    try {
      await updateSaleFirebase(saleId, updates);
    } catch (error) {
      console.error("Error updating sale:", error);
      throw error;
    } finally {
      setIsProcessing(false);
    }
  }, []);

  return {
    createSale,
    createInternetSale,
    updateSale,
    isProcessing,
  };
}

// Sale operations - Direct exports (kept for backward compatibility)
// @deprecated Use useSaleActions() hook instead to prevent infinite loops
export const createSale = async (
  items: SaleItem[],
  paymentType: "cash" | "card" | "credit",
  customerId: string | null,
  userId: string,
  discount: number = 0,
  customerName?: string | null,
  options: SaleWriteOptions = {}
) => {
  try {
    const statsDate = new Date();
    const saleRef = doc(collection(db, "sales"));
    const subtotal = items.reduce((sum, item) => sum + item.subtotal, 0);
    const totalAmount = Math.max(0, subtotal - discount);

    const saleData: any = {
      items,
      totalAmount,
      discount,
      paymentType,
      customerId,
      customerName: customerName || null,
      status: "completed",
      timestamp: serverTimestamp(),
      userId,
      productIds: items.map(item => item.productId),
      isDeleted: false,
    };

    // Veresiye satışlarda paidAmount: 0 olarak başlat
    if (paymentType === "credit") {
      saleData.paidAmount = 0;
    }

    if (options.allowOffline) {
      const batch = writeBatch(db);
      batch.set(saleRef, saleData);
      addSaleStatsToWriter(batch, { ...saleData, timestamp: statsDate });

      getStockChanges(items).forEach(([productId, quantity]) => {
        batch.update(doc(db, COLLECTIONS.PRODUCTS, productId), {
          stock: increment(-quantity),
          updatedAt: serverTimestamp(),
          ...buildProductReorderUpdate({
            date: statsDate,
            quantityDelta: quantity,
            transactionDelta: 1,
            currentStock: options.currentStockByProduct?.[productId],
            stockDelta: -quantity,
          }),
        });
      });

      if (paymentType === "credit" && customerId) {
        batch.update(doc(db, COLLECTIONS.CUSTOMERS, customerId), {
          totalBalance: increment(totalAmount),
        });
      }

      await batch.commit();
    } else {
      await runTransaction(db, async (transaction) => {
        const stockUpdates = await getValidatedStockUpdates(transaction, items);
        transaction.set(saleRef, saleData);
        addSaleStatsToWriter(transaction, { ...saleData, timestamp: statsDate });

        stockUpdates.forEach(({ productRef, quantity, currentStock, reorderStats }) => {
          transaction.update(productRef, {
            stock: increment(-quantity),
            updatedAt: serverTimestamp(),
            ...buildProductReorderUpdate({
              date: statsDate,
              quantityDelta: quantity,
              transactionDelta: 1,
              currentStock,
              stockDelta: -quantity,
              existingStats: reorderStats,
            }),
          });
        });

        if (paymentType === "credit" && customerId) {
          transaction.update(doc(db, COLLECTIONS.CUSTOMERS, customerId), {
            totalBalance: increment(totalAmount),
          });
        }
      });
    }

    return saleRef.id;
  } catch (error) {
    console.error("Error creating sale:", error);
    throw error;
  }
};

// Create internet sale (online platforms)
export const createInternetSale = async (
  items: SaleItem[],
  customPrice: number,
  channel: SaleChannel,
  channelNote: string | null,
  userId: string,
  options: SaleWriteOptions = {}
) => {
  try {
    const statsDate = new Date();
    const saleRef = doc(collection(db, "sales"));

    // Distribute custom price across items to ensure consistency
    const originalTotal = items.reduce((sum, item) => sum + item.subtotal, 0);
    const ratio = originalTotal > 0 ? customPrice / originalTotal : 1;

    const adjustedItems = items.map(item => {
      const newUnitPrice = item.unitPrice * ratio;
      return {
        ...item,
        unitPrice: newUnitPrice,
        subtotal: newUnitPrice * item.quantity
      };
    });

    // Fix rounding errors by adding difference to the first item
    const adjustedTotal = adjustedItems.reduce((sum, item) => sum + item.subtotal, 0);
    const difference = customPrice - adjustedTotal;

    if (Math.abs(difference) > 0.001 && adjustedItems.length > 0) {
      adjustedItems[0].subtotal += difference;
    }

    const saleData = {
      items: adjustedItems,
      totalAmount: customPrice,
      paymentType: "card",
      customerId: null,
      status: "completed",
      timestamp: serverTimestamp(),
      userId,
      channel,
      channelNote,
      productIds: adjustedItems.map(item => item.productId),
      isDeleted: false,
    };

    if (options.allowOffline) {
      const batch = writeBatch(db);
      batch.set(saleRef, saleData);
      addSaleStatsToWriter(batch, { ...saleData, timestamp: statsDate });

      getStockChanges(items).forEach(([productId, quantity]) => {
        batch.update(doc(db, COLLECTIONS.PRODUCTS, productId), {
          stock: increment(-quantity),
          updatedAt: serverTimestamp(),
          ...buildProductReorderUpdate({
            date: statsDate,
            quantityDelta: quantity,
            transactionDelta: 1,
            currentStock: options.currentStockByProduct?.[productId],
            stockDelta: -quantity,
          }),
        });
      });

      await batch.commit();
    } else {
      await runTransaction(db, async (transaction) => {
        const stockUpdates = await getValidatedStockUpdates(transaction, items);
        transaction.set(saleRef, saleData);
        addSaleStatsToWriter(transaction, { ...saleData, timestamp: statsDate });

        stockUpdates.forEach(({ productRef, quantity, currentStock, reorderStats }) => {
          transaction.update(productRef, {
            stock: increment(-quantity),
            updatedAt: serverTimestamp(),
            ...buildProductReorderUpdate({
              date: statsDate,
              quantityDelta: quantity,
              transactionDelta: 1,
              currentStock,
              stockDelta: -quantity,
              existingStats: reorderStats,
            }),
          });
        });
      });
    }

    return saleRef.id;
  } catch (error) {
    console.error("Error creating internet sale:", error);
    throw error;
  }
};

/**
 * Belirli bir ürünün satış geçmişini getiren hook
 * Efficiently queries sales containing a specific product using array-contains
 */
export const useProductSales = (productId: string, limitCount = 50) => {
  const [sales, setSales] = useState<Sale[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<Error | null>(null);

  useEffect(() => {
    if (!productId) {
      setSales([]);
      setLoading(false);
      return;
    }

    setLoading(true);

    // Query sales where productIds array contains the productId
    const q = query(
      collection(db, "sales"),
      where("productIds", "array-contains", productId),
      orderBy("timestamp", "desc"),
      limit(limitCount)
    );

    const unsubscribe = onSnapshot(
      q,
      (snapshot) => {
        const salesData = snapshot.docs.map((doc) => ({
          id: doc.id,
          ...doc.data(),
        })) as Sale[];

        setSales(salesData);
        setLoading(false);
      },
      (err) => {
        console.error("Error fetching product sales:", err);
        setError(err as Error);
        setLoading(false);
      }
    );

    return () => unsubscribe();
  }, [productId, limitCount]);

  return { sales, loading, error };
};

export const usePaginatedSales = (initialLimit = 20) => {
  const [sales, setSales] = useState<Sale[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<Error | null>(null);
  const lastDocRef = useRef<any>(null); // Use ref to avoid re-renders and dependency changes
  const [hasMore, setHasMore] = useState(true);

  const loadingMoreRef = useRef(false);
  const requestIdRef = useRef(0);

  const fetchSales = useCallback(async (
    isLoadMore = false,
    filters: {
      startDate?: Date,
      endDate?: Date,
      channel?: SaleChannel | "all",
    } = {}
  ) => {
    // Check ref for current loading state
    if (isLoadMore && (loadingMoreRef.current || !lastDocRef.current)) return;

    const requestId = isLoadMore ? requestIdRef.current : requestIdRef.current + 1;
    if (!isLoadMore) {
      requestIdRef.current = requestId;
    }

    // Set loading states
    if (!isLoadMore) {
      setLoading(true);
    } else {
      setLoadingMore(true);
      loadingMoreRef.current = true;
    }
    setError(null);

    try {
      const validSales: Sale[] = [];
      let hasMoreDocs = true;
      let cursor = isLoadMore ? lastDocRef.current : null;
      let lastVisible = cursor;
      const hasChannelFilter = !!filters.channel && filters.channel !== "all";

      while (hasMoreDocs && (!hasChannelFilter || validSales.length < initialLimit)) {
        const constraints: any[] = [
          orderBy("timestamp", "desc"),
        ];

        // Date Filters
        if (filters.startDate) {
          constraints.push(where("timestamp", ">=", Timestamp.fromDate(filters.startDate)));
        }
        if (filters.endDate) {
          const adjustedEndDate = new Date(filters.endDate);
          if (adjustedEndDate.getHours() === 0 && adjustedEndDate.getMinutes() === 0) {
            adjustedEndDate.setHours(23, 59, 59, 999);
          }
          constraints.push(where("timestamp", "<=", Timestamp.fromDate(adjustedEndDate)));
        }

        // Pagination
        if (cursor) {
          constraints.push(startAfter(cursor));
        }

        // Limit
        constraints.push(limit(initialLimit));

        const q = query(collection(db, "sales"), ...constraints);
        const snapshot = await getDocs(q);

        const newSales = snapshot.docs.map((doc) => ({
          id: doc.id,
          ...doc.data(),
        })) as Sale[];

        validSales.push(
          ...newSales.filter((sale) => (
            sale.isDeleted !== true && matchesChannelFilter(sale, filters.channel)
          ))
        );

        lastVisible = snapshot.docs[snapshot.docs.length - 1] || lastVisible;
        cursor = lastVisible;
        hasMoreDocs = snapshot.docs.length === initialLimit;

        if (!hasChannelFilter) break;
      }

      if (requestId !== requestIdRef.current) return;

      if (isLoadMore) {
        setSales(prev => [...prev, ...validSales]);
      } else {
        setSales(validSales);
      }

      // Update cursor
      lastDocRef.current = lastVisible;
      setHasMore(hasMoreDocs);

    } catch (err) {
      console.error("Error fetching paginated sales:", err);
      if (requestId !== requestIdRef.current) return;
      if (!isLoadMore) {
        setSales([]);
        lastDocRef.current = null;
        setHasMore(false);
      }
      setError(err as Error);
    } finally {
      if (requestId === requestIdRef.current) {
        setLoading(false);
        setLoadingMore(false);
      }
      if (isLoadMore) {
        loadingMoreRef.current = false;
      }
    }
  }, [initialLimit]);

  // Wrapper to reset and fetch initial
  const refresh = useCallback((filters: any) => {
    lastDocRef.current = null;
    setHasMore(true);
    // Don't clear sales here to avoid flash, let fetchSales handle replacement
    return fetchSales(false, filters);
  }, [fetchSales]);

  // Wrapper for load more
  const loadMore = useCallback((filters: any) => {
    if (hasMore && !loadingMore) {
      fetchSales(true, filters);
    }
  }, [fetchSales, hasMore, loadingMore]);

  return {
    sales,
    loading,
    loadingMore,
    error,
    hasMore,
    refresh,
    loadMore
  };
};
