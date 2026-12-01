"use client";

import { useState, useEffect, useCallback } from "react";
import {
  collection,
  query,
  where,
  orderBy,
  onSnapshot,
  addDoc,
  updateDoc,
  doc,
  getDoc,
  getDocs,
  writeBatch,
  serverTimestamp,
} from "firebase/firestore";
import { db } from "@/lib/firebase/config";
import { Product } from "@/types";
import { logProductDeletion } from "@/lib/firebase/logs";
import { REORDER_STATS_SCHEMA_VERSION } from "@/lib/reorder/core";

// Helper function to update child product costs
const updateChildProductCosts = async (
  parentId: string,
  newParentCost: number,
  parentWeight: number
) => {
  try {
    // Find all child products
    const q = query(
      collection(db, "products"),
      where("parentProductId", "==", parentId),
      where("isArchived", "==", false)
    );

    const snapshot = await getDocs(q);

    if (snapshot.empty) return;

    const batch = writeBatch(db);
    let updateCount = 0;

    snapshot.docs.forEach((doc) => {
      const childProduct = doc.data() as Product;

      // Calculate new cost based on weight ratio
      // If weights are missing, we can't calculate accurate cost
      if (childProduct.weight && parentWeight > 0) {
        const ratio = childProduct.weight / parentWeight;
        const newChildCost = newParentCost * ratio;

        // Only update if cost has changed significantly
        if (Math.abs(childProduct.averageCost - newChildCost) > 0.01) {
          batch.update(doc.ref, {
            averageCost: newChildCost,
            updatedAt: serverTimestamp(),
          });
          updateCount++;
        }
      }
    });

    if (updateCount > 0) {
      await batch.commit();
    }
  } catch (error) {
    console.error("Error updating child product costs:", error);
    // Don't throw here to avoid failing the main update if child update fails
  }
};

export const useProducts = (includeArchived: boolean = false) => {
  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<Error | null>(null);

  useEffect(() => {
    const constraints = includeArchived
      ? [orderBy("name", "asc")]
      : [where("isArchived", "==", false), orderBy("name", "asc")];

    const q = query(collection(db, "products"), ...constraints);

    const unsubscribe = onSnapshot(
      q,
      (snapshot) => {
        const productsData: Product[] = snapshot.docs.map((doc) => ({
          id: doc.id,
          ...doc.data(),
        })) as Product[];

        setProducts(productsData);
        setLoading(false);
      },
      (err) => {
        console.error("Error fetching products:", err);
        setError(err as Error);
        setLoading(false);
      }
    );

    return () => unsubscribe();
  }, [includeArchived]);

  return { products, loading, error };
};

/**
 * Product actions hook with stable function references
 * @deprecated Direct exports (addProduct, updateProduct, deleteProduct) are maintained for backward compatibility
 * but it's recommended to use this hook instead to prevent infinite loops
 */
export function useProductActions() {
  const [isProcessing, setIsProcessing] = useState(false);

  const addProduct = useCallback(async (productData: Omit<Product, "id">) => {
    setIsProcessing(true);
    try {
      const docRef = await addDoc(collection(db, "products"), {
        ...productData,
        reorderStats: productData.reorderStats || {
          schemaVersion: REORDER_STATS_SCHEMA_VERSION,
          days: {},
          stockoutAt: productData.stock <= 0 ? serverTimestamp() : null,
        },
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      return docRef.id;
    } catch (error) {
      console.error("Error adding product:", error);
      throw error;
    } finally {
      setIsProcessing(false);
    }
  }, []);

  const updateProduct = useCallback(async (
    productId: string,
    productData: Partial<Product>
  ) => {
    setIsProcessing(true);
    try {
      const productRef = doc(db, "products", productId);

      // If averageCost is changing, we might need to update child products
      if (productData.averageCost !== undefined) {
        // Get current product data to check weight
        const currentDoc = await getDoc(productRef);
        if (currentDoc.exists()) {
          const currentData = currentDoc.data() as Product;
          const weight = productData.weight ?? currentData.weight;

          // Only proceed if we have a valid weight
          if (weight && weight > 0) {
            await updateChildProductCosts(productId, productData.averageCost, weight);
          }
        }
      }

      await updateDoc(productRef, {
        ...productData,
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      console.error("Error updating product:", error);
      throw error;
    } finally {
      setIsProcessing(false);
    }
  }, []);

  const deleteProduct = useCallback(async (
    productId: string,
    userId: string,
    deletionReason?: string
  ) => {
    setIsProcessing(true);
    try {
      // Önce ürünü getir
      const productDoc = await getDoc(doc(db, "products", productId));

      if (!productDoc.exists()) {
        throw new Error("Ürün bulunamadı");
      }

      const productData = {
        id: productDoc.id,
        ...productDoc.data(),
      } as Product;

      if (productData.isDeleted || productData.isArchived) {
        throw new Error("Bu ürün zaten silinmiş veya arşivlenmiş");
      }

      // Soft delete with new fields (instead of just isArchived)
      await updateDoc(doc(db, "products", productId), {
        isArchived: true, // Keep for backward compatibility
        isDeleted: true,
        deletedAt: serverTimestamp(),
        deletedBy: userId,
        deletionReason: deletionReason || null,
      });

      // Audit log
      await logProductDeletion(productData, userId, deletionReason);
    } catch (error) {
      console.error("Error deleting product:", error);
      throw error;
    } finally {
      setIsProcessing(false);
    }
  }, []);

  return {
    addProduct,
    updateProduct,
    deleteProduct,
    isProcessing,
  };
}

// Product CRUD operations - Direct exports (kept for backward compatibility)
// @deprecated Use useProductActions() hook instead to prevent infinite loops
export const addProduct = async (productData: Omit<Product, "id">) => {
  try {
    const docRef = await addDoc(collection(db, "products"), {
      ...productData,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return docRef.id;
  } catch (error) {
    console.error("Error adding product:", error);
    throw error;
  }
};

export const updateProduct = async (
  productId: string,
  productData: Partial<Product>
) => {
  try {
    const productRef = doc(db, "products", productId);

    // If averageCost is changing, we might need to update child products
    if (productData.averageCost !== undefined) {
      // Get current product data to check weight
      const currentDoc = await getDoc(productRef);
      if (currentDoc.exists()) {
        const currentData = currentDoc.data() as Product;
        const weight = productData.weight ?? currentData.weight;

        // Only proceed if we have a valid weight
        if (weight && weight > 0) {
          await updateChildProductCosts(productId, productData.averageCost, weight);
        }
      }
    }

    await updateDoc(productRef, {
      ...productData,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    console.error("Error updating product:", error);
    throw error;
  }
};

export const deleteProduct = async (
  productId: string,
  userId: string,
  deletionReason?: string
) => {
  try {
    // Önce ürünü getir
    const productDoc = await getDoc(doc(db, "products", productId));

    if (!productDoc.exists()) {
      throw new Error("Ürün bulunamadı");
    }

    const productData = {
      id: productDoc.id,
      ...productDoc.data(),
    } as Product;

    if (productData.isDeleted || productData.isArchived) {
      throw new Error("Bu ürün zaten silinmiş veya arşivlenmiş");
    }

    // Soft delete with new fields (instead of just isArchived)
    await updateDoc(doc(db, "products", productId), {
      isArchived: true, // Keep for backward compatibility
      isDeleted: true,
      deletedAt: serverTimestamp(),
      deletedBy: userId,
      deletionReason: deletionReason || null,
    });

    // Audit log
    await logProductDeletion(productData, userId, deletionReason);
  } catch (error) {
    console.error("Error deleting product:", error);
    throw error;
  }
};
