"use client";

import { useState, useEffect, useCallback } from "react";
import {
  collection,
  query,
  orderBy,
  onSnapshot,
  addDoc,
  updateDoc,
  doc,
  serverTimestamp,
  writeBatch,
  increment,
  getDoc,
} from "firebase/firestore";
import { db } from "@/lib/firebase/config";
import { Customer, CustomerPaymentMethod } from "@/types";
import { logCustomerDeletion } from "@/lib/firebase/logs";
import { addCustomerPaymentStatsToWriter } from "@/lib/firebase/daily-stats";

export const useCustomers = () => {
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<Error | null>(null);

  useEffect(() => {
    // NOTE: Client-side filtering kullanılıyor (index gerektirmez)
    const q = query(
      collection(db, "customers"),
      orderBy("name", "asc")
    );

    const unsubscribe = onSnapshot(
      q,
      (snapshot) => {
        // Client-side filtering for soft-deleted customers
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
  }, []);

  return { customers, loading, error };
};

/**
 * Customer actions hook with stable function references
 * @deprecated Direct exports (addCustomer, updateCustomer, etc.) are maintained for backward compatibility
 * but it's recommended to use this hook instead to prevent infinite loops
 */
export function useCustomerActions() {
  const [isProcessing, setIsProcessing] = useState(false);

  const addCustomer = useCallback(async (customerData: Omit<Customer, "id">) => {
    setIsProcessing(true);
    try {
      const docRef = await addDoc(collection(db, "customers"), {
        ...customerData,
        createdAt: serverTimestamp(),
      });
      return docRef.id;
    } catch (error) {
      console.error("Error adding customer:", error);
      throw error;
    } finally {
      setIsProcessing(false);
    }
  }, []);

  const updateCustomer = useCallback(async (
    customerId: string,
    customerData: Partial<Customer>
  ) => {
    setIsProcessing(true);
    try {
      await updateDoc(doc(db, "customers", customerId), customerData);
    } catch (error) {
      console.error("Error updating customer:", error);
      throw error;
    } finally {
      setIsProcessing(false);
    }
  }, []);

  const addCustomerPayment = useCallback(async (
    customerId: string,
    amount: number,
    paymentMethod: CustomerPaymentMethod,
    userId: string,
    saleId?: string,
    description?: string
  ) => {
    setIsProcessing(true);
    const batch = writeBatch(db);
    const statsDate = new Date();

    try {
      // Create payment record
      const paymentRef = doc(collection(db, "customer_payments"));
      const paymentData: any = {
        customerId,
        amount,
        paymentMethod,
        timestamp: serverTimestamp(),
        userId,
      };
      if (saleId) {
        paymentData.saleId = saleId;
      }
      if (description) {
        paymentData.description = description;
      }
      batch.set(paymentRef, paymentData);
      addCustomerPaymentStatsToWriter(batch, { ...paymentData, timestamp: statsDate });

      // Update customer balance
      const customerRef = doc(db, "customers", customerId);
      batch.update(customerRef, {
        totalBalance: increment(-amount),
      });

      // Update sale paidAmount if saleId is provided
      if (saleId) {
        const saleRef = doc(db, "sales", saleId);
        batch.update(saleRef, {
          paidAmount: increment(amount),
        });
      }

      await batch.commit();
      return paymentRef.id;
    } catch (error) {
      console.error("Error adding customer payment:", error);
      throw error;
    } finally {
      setIsProcessing(false);
    }
  }, []);

  const addManualCustomerDebt = useCallback(async (
    customerId: string,
    amount: number,
    type: "add" | "subtract",
    description: string,
    userId: string
  ) => {
    setIsProcessing(true);
    const batch = writeBatch(db);

    try {
      // Create manual debt entry log
      const manualDebtRef = doc(collection(db, "customer_manual_debts"));
      batch.set(manualDebtRef, {
        customerId,
        amount,
        type, // "add" or "subtract"
        description,
        timestamp: serverTimestamp(),
        userId,
      });

      // Update customer balance
      const customerRef = doc(db, "customers", customerId);
      const balanceChange = type === "add" ? amount : -amount;
      batch.update(customerRef, {
        totalBalance: increment(balanceChange),
      });

      await batch.commit();
      return manualDebtRef.id;
    } catch (error) {
      console.error("Error adding manual customer debt:", error);
      throw error;
    } finally {
      setIsProcessing(false);
    }
  }, []);

  const deleteCustomer = useCallback(async (
    customerId: string,
    userId: string,
    deletionReason?: string
  ) => {
    setIsProcessing(true);

    try {
      // Get customer
      const customerRef = doc(db, "customers", customerId);
      const customerDoc = await getDoc(customerRef);

      if (!customerDoc.exists()) {
        throw new Error("Müşteri bulunamadı");
      }

      const customer = {
        id: customerDoc.id,
        ...customerDoc.data(),
      } as Customer;

      if (customer.isDeleted) {
        throw new Error("Bu müşteri zaten silinmiş");
      }

      // Only allow deletion if balance is 0
      if (customer.totalBalance !== 0) {
        throw new Error("Borcu olan müşteri silinemez. Önce borç kapatılmalı.");
      }

      // Soft delete the customer
      await updateDoc(customerRef, {
        isDeleted: true,
        deletedAt: serverTimestamp(),
        deletedBy: userId,
        deletionReason: deletionReason || null,
      });

      // Audit log
      await logCustomerDeletion(customer, userId, deletionReason);
    } catch (error) {
      console.error("Error deleting customer:", error);
      throw error;
    } finally {
      setIsProcessing(false);
    }
  }, []);

  return {
    addCustomer,
    updateCustomer,
    addCustomerPayment,
    addManualCustomerDebt,
    deleteCustomer,
    isProcessing,
  };
}

// Customer CRUD operations - Direct exports (kept for backward compatibility)
// @deprecated Use useCustomerActions() hook instead to prevent infinite loops
export const addCustomer = async (customerData: Omit<Customer, "id">) => {
  try {
    const docRef = await addDoc(collection(db, "customers"), {
      ...customerData,
      createdAt: serverTimestamp(),
    });
    return docRef.id;
  } catch (error) {
    console.error("Error adding customer:", error);
    throw error;
  }
};

export const updateCustomer = async (
  customerId: string,
  customerData: Partial<Customer>
) => {
  try {
    await updateDoc(doc(db, "customers", customerId), customerData);
  } catch (error) {
    console.error("Error updating customer:", error);
    throw error;
  }
};

// Customer payment (tahsilat)
export const addCustomerPayment = async (
  customerId: string,
  amount: number,
  paymentMethod: CustomerPaymentMethod,
  userId: string,
  saleId?: string,
  description?: string
) => {
  const batch = writeBatch(db);
  const statsDate = new Date();

  try {
    // Create payment record
    const paymentRef = doc(collection(db, "customer_payments"));
    const paymentData: any = {
      customerId,
      amount,
      paymentMethod,
      timestamp: serverTimestamp(),
      userId,
    };
    if (saleId) {
      paymentData.saleId = saleId;
    }
    if (description) {
      paymentData.description = description;
    }
    batch.set(paymentRef, paymentData);
    addCustomerPaymentStatsToWriter(batch, { ...paymentData, timestamp: statsDate });

    // Update customer balance
    const customerRef = doc(db, "customers", customerId);
    batch.update(customerRef, {
      totalBalance: increment(-amount),
    });

    // Update sale paidAmount if saleId is provided
    if (saleId) {
      const saleRef = doc(db, "sales", saleId);
      batch.update(saleRef, {
        paidAmount: increment(amount),
      });
    }

    await batch.commit();
    return paymentRef.id;
  } catch (error) {
    console.error("Error adding customer payment:", error);
    throw error;
  }
};

// Manual debt adjustment (borç ekleme/çıkarma)
export const addManualCustomerDebt = async (
  customerId: string,
  amount: number,
  type: "add" | "subtract",
  description: string,
  userId: string
) => {
  const batch = writeBatch(db);

  try {
    // Create manual debt entry log
    const manualDebtRef = doc(collection(db, "customer_manual_debts"));
    batch.set(manualDebtRef, {
      customerId,
      amount,
      type, // "add" or "subtract"
      description,
      timestamp: serverTimestamp(),
      userId,
    });

    // Update customer balance
    const customerRef = doc(db, "customers", customerId);
    const balanceChange = type === "add" ? amount : -amount;
    batch.update(customerRef, {
      totalBalance: increment(balanceChange),
    });

    await batch.commit();
    return manualDebtRef.id;
  } catch (error) {
    console.error("Error adding manual customer debt:", error);
    throw error;
  }
};

// Delete customer (soft delete)
export const deleteCustomer = async (
  customerId: string,
  userId: string,
  deletionReason?: string
) => {
  try {
    // Get customer
    const customerRef = doc(db, "customers", customerId);
    const customerDoc = await getDoc(customerRef);

    if (!customerDoc.exists()) {
      throw new Error("Müşteri bulunamadı");
    }

    const customer = {
      id: customerDoc.id,
      ...customerDoc.data(),
    } as Customer;

    if (customer.isDeleted) {
      throw new Error("Bu müşteri zaten silinmiş");
    }

    // Only allow deletion if balance is 0
    if (customer.totalBalance !== 0) {
      throw new Error("Borcu olan müşteri silinemez. Önce borç kapatılmalı.");
    }

    // Soft delete the customer
    await updateDoc(customerRef, {
      isDeleted: true,
      deletedAt: serverTimestamp(),
      deletedBy: userId,
      deletionReason: deletionReason || null,
    });

    // Audit log
    await logCustomerDeletion(customer, userId, deletionReason);
  } catch (error) {
    console.error("Error deleting customer:", error);
    throw error;
  }
};
