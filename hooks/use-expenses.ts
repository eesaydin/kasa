"use client";

import { useState, useEffect, useCallback } from "react";
import {
  collection,
  query,
  where,
  orderBy,
  onSnapshot,
  serverTimestamp,
  Timestamp,
  doc,
  getDoc,
  writeBatch,
} from "firebase/firestore";
import { db } from "@/lib/firebase/config";
import { getEndOfDay } from "@/lib/utils/date-helpers";
import { Expense, ExpenseCategory, PaymentSource, ExpenseType } from "@/types";
import { logExpenseDeletion } from "@/lib/firebase/logs";
import {
  addExpenseStatsChangeToWriter,
  addExpenseStatsToWriter,
} from "@/lib/firebase/daily-stats";

export const useExpenses = (startDate?: Date, endDate?: Date) => {
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<Error | null>(null);

  useEffect(() => {
    const constraints: any[] = [orderBy("timestamp", "desc")];

    if (startDate) {
      constraints.push(where("timestamp", ">=", Timestamp.fromDate(startDate)));
    }
    if (endDate) {
      constraints.push(where("timestamp", "<=", Timestamp.fromDate(getEndOfDay(endDate))));
    }

    const q = query(collection(db, "expenses"), ...constraints);

    const unsubscribe = onSnapshot(
      q,
      (snapshot) => {
        // Filter out soft-deleted expenses client-side to avoid complex index requirements
        const expensesData: Expense[] = snapshot.docs
          .filter((doc) => doc.data().isDeleted !== true)
          .map((doc) => ({
            id: doc.id,
            ...doc.data(),
          })) as Expense[];

        setExpenses(expensesData);
        setLoading(false);
      },
      (err) => {
        console.error("Error fetching expenses:", err);
        setError(err as Error);
        setLoading(false);
      }
    );

    return () => unsubscribe();
  }, [startDate, endDate]);

  return { expenses, loading, error };
};

/**
 * Expense actions hook with stable function references
 * @deprecated Direct export (addExpense) is maintained for backward compatibility
 * but it's recommended to use this hook instead to prevent infinite loops
 */
export function useExpenseActions() {
  const [isProcessing, setIsProcessing] = useState(false);

  const addExpense = useCallback(async (
    type: ExpenseType,
    category: ExpenseCategory,
    amount: number,
    paymentSource: PaymentSource,
    description: string,
    userId: string
  ) => {
    setIsProcessing(true);
    try {
      const statsDate = new Date();
      const batch = writeBatch(db);
      const docRef = doc(collection(db, "expenses"));
      const expenseData = {
        type,
        category,
        amount,
        paymentSource,
        description,
        timestamp: serverTimestamp(),
        userId,
      };

      batch.set(docRef, expenseData);
      addExpenseStatsToWriter(batch, { ...expenseData, timestamp: statsDate });
      await batch.commit();
      return docRef.id;
    } catch (error) {
      console.error("Error adding expense:", error);
      throw error;
    } finally {
      setIsProcessing(false);
    }
  }, []);

  const updateExpense = useCallback(async (
    expenseId: string,
    updates: {
      type?: ExpenseType;
      category: ExpenseCategory;
      amount: number;
      paymentSource: PaymentSource;
      description: string;
    }
  ) => {
    setIsProcessing(true);
    try {
      const expenseRef = doc(db, "expenses", expenseId);
      const expenseDoc = await getDoc(expenseRef);
      if (!expenseDoc.exists()) {
        throw new Error("Gider/gelir kaydı bulunamadı");
      }

      const oldExpense = { id: expenseDoc.id, ...expenseDoc.data() } as Expense;
      const newExpense = { ...oldExpense, ...updates };
      const batch = writeBatch(db);

      batch.update(expenseRef, updates);
      addExpenseStatsChangeToWriter(batch, oldExpense, newExpense);
      await batch.commit();
    } catch (error) {
      console.error("Error updating expense:", error);
      throw error;
    } finally {
      setIsProcessing(false);
    }
  }, []);

  const deleteExpense = useCallback(async (
    expenseId: string,
    userId: string,
    deletionReason?: string
  ) => {
    setIsProcessing(true);

    try {
      // Get expense
      const expenseRef = doc(db, "expenses", expenseId);
      const expenseDoc = await getDoc(expenseRef);

      if (!expenseDoc.exists()) {
        throw new Error("Gider kaydı bulunamadı");
      }

      const expense = {
        id: expenseDoc.id,
        ...expenseDoc.data(),
      } as Expense;

      if (expense.isDeleted) {
        throw new Error("Bu gider kaydı zaten silinmiş");
      }

      const batch = writeBatch(db);

      // Soft delete the expense
      batch.update(expenseRef, {
        isDeleted: true,
        deletedAt: serverTimestamp(),
        deletedBy: userId,
        deletionReason: deletionReason || null,
      });
      addExpenseStatsToWriter(batch, expense, { factor: -1 });
      await batch.commit();

      // Audit log
      await logExpenseDeletion(expense, userId, deletionReason);
    } catch (error) {
      console.error("Error deleting expense:", error);
      throw error;
    } finally {
      setIsProcessing(false);
    }
  }, []);

  return {
    addExpense,
    updateExpense,
    deleteExpense,
    isProcessing,
  };
}

// Add expense - Direct export (kept for backward compatibility)
// @deprecated Use useExpenseActions() hook instead to prevent infinite loops
export const addExpense = async (
  type: ExpenseType,
  category: ExpenseCategory,
  amount: number,
  paymentSource: PaymentSource,
  description: string,
  userId: string
) => {
  try {
    const statsDate = new Date();
    const batch = writeBatch(db);
    const docRef = doc(collection(db, "expenses"));
    const expenseData = {
      type,
      category,
      amount,
      paymentSource,
      description,
      timestamp: serverTimestamp(),
      userId,
    };

    batch.set(docRef, expenseData);
    addExpenseStatsToWriter(batch, { ...expenseData, timestamp: statsDate });
    await batch.commit();
    return docRef.id;
  } catch (error) {
    console.error("Error adding expense:", error);
    throw error;
  }
};

// Delete expense - Direct export (kept for backward compatibility)
// @deprecated Use useExpenseActions() hook instead to prevent infinite loops
export const deleteExpense = async (
  expenseId: string,
  userId: string,
  deletionReason?: string
) => {
  try {
    // Get expense
    const expenseRef = doc(db, "expenses", expenseId);
    const expenseDoc = await getDoc(expenseRef);

    if (!expenseDoc.exists()) {
      throw new Error("Gider kaydı bulunamadı");
    }

    const expense = {
      id: expenseDoc.id,
      ...expenseDoc.data(),
    } as Expense;

    if (expense.isDeleted) {
      throw new Error("Bu gider kaydı zaten silinmiş");
    }

    const batch = writeBatch(db);

    // Soft delete the expense
    batch.update(expenseRef, {
      isDeleted: true,
      deletedAt: serverTimestamp(),
      deletedBy: userId,
      deletionReason: deletionReason || null,
    });
    addExpenseStatsToWriter(batch, expense, { factor: -1 });
    await batch.commit();

    // Audit log
    await logExpenseDeletion(expense, userId, deletionReason);
  } catch (error) {
    console.error("Error deleting expense:", error);
    throw error;
  }
};
