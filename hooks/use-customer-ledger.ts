"use client";

import { useState, useEffect } from "react";
import { collection, query, where, onSnapshot } from "firebase/firestore";
import { db } from "@/lib/firebase/config";
import { COLLECTIONS } from "@/lib/constants";
import { CustomerPaymentMethod } from "@/types";

export type LedgerEntryType = "credit_sale" | "payment" | "manual_debt" | "refund";

export interface LedgerEntry {
  id: string;
  type: LedgerEntryType;
  amount: number;
  timestamp: Date;
  description: string;
  balanceChange: number; // Positive increases debt, negative decreases debt
  saleId?: string;
  paymentMethod?: CustomerPaymentMethod | null;
  rawData: any; // Original document data
}

function getPaymentMethodLabel(method?: CustomerPaymentMethod | null) {
  if (method === "cash") return "Nakit";
  if (method === "card") return "Kart";
  if (method === "eft") return "Havale / EFT";
  return "Bilinmeyen";
}

export const useCustomerLedger = (customerId: string | null) => {
  const [ledger, setLedger] = useState<LedgerEntry[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!customerId) {
      setLedger([]);
      setLoading(false);
      return;
    }

    setLoading(true);

    // Arrays to hold data before merging
    let salesData: LedgerEntry[] = [];
    let paymentsData: LedgerEntry[] = [];
    let manualDebtsData: LedgerEntry[] = [];
    let refundsData: LedgerEntry[] = [];

    // Track initialization state
    let salesReady = false;
    let paymentsReady = false;
    let manualDebtsReady = false;
    let refundsReady = false;

    const mergeAndSet = () => {
      // Only merge once all initial snapshots are ready
      if (!salesReady || !paymentsReady || !manualDebtsReady || !refundsReady) return;

      const merged = [...salesData, ...paymentsData, ...manualDebtsData, ...refundsData]
        .sort((a, b) => b.timestamp.getTime() - a.timestamp.getTime()); // Descending (newest first)
      setLedger(merged);
      setLoading(false);
    };

    // Credit Sales
    const salesQ = query(
      collection(db, COLLECTIONS.SALES),
      where("customerId", "==", customerId),
      where("paymentType", "==", "credit")
    );

    const unsubSales = onSnapshot(salesQ, (snapshot) => {
      salesData = snapshot.docs.map(doc => {
        const data = doc.data();
        return {
          id: doc.id,
          type: "credit_sale",
          amount: data.totalAmount, // Customer balance is increased by the full sale amount
          balanceChange: data.totalAmount, // Increases debt
          timestamp: data.timestamp?.toDate() || new Date(),
          description: data.items && data.items.length > 0 
            ? `Satış: ${data.items.slice(0, 2).map((i: any) => i.productName).join(", ")}${data.items.length > 2 ? ` +${data.items.length - 2} ürün` : ""}`
            : "Veresiye Satış",
          saleId: doc.id,
          rawData: data
        };
      });
      salesReady = true;
      mergeAndSet();
    });

    // Payments
    const paymentsQ = query(
      collection(db, "customer_payments"),
      where("customerId", "==", customerId)
    );

    const unsubPayments = onSnapshot(paymentsQ, (snapshot) => {
      paymentsData = snapshot.docs.map(doc => {
        const data = doc.data();
        const paymentMethod = (data.paymentMethod || null) as CustomerPaymentMethod | null;
        return {
          id: doc.id,
          type: "payment",
          amount: data.amount,
          balanceChange: -data.amount, // Decreases debt
          timestamp: data.timestamp?.toDate() || new Date(),
          description: data.description || `Tahsilat (${getPaymentMethodLabel(paymentMethod)})`,
          saleId: data.saleId || undefined,
          paymentMethod,
          rawData: data
        };
      });
      paymentsReady = true;
      mergeAndSet();
    });

    // Manual Debts
    const manualDebtsQ = query(
      collection(db, "customer_manual_debts"),
      where("customerId", "==", customerId)
    );

    const unsubManual = onSnapshot(manualDebtsQ, (snapshot) => {
      manualDebtsData = snapshot.docs.map(doc => {
        const data = doc.data();
        return {
          id: doc.id,
          type: "manual_debt",
          amount: data.amount,
          balanceChange: data.type === "add" ? data.amount : -data.amount,
          timestamp: data.timestamp?.toDate() || new Date(),
          description: `Manuel İşlem: ${data.description || (data.type === "add" ? 'Borç Ekleme' : 'Borç Düşme')}`,
          rawData: data
        };
      });
      manualDebtsReady = true;
      mergeAndSet();
    });

    // Refunds
    const refundsQ = query(
      collection(db, "refunds"),
      where("originalSale.customerId", "==", customerId)
    );

    const unsubRefunds = onSnapshot(refundsQ, (snapshot) => {
      refundsData = snapshot.docs
        .filter(doc => doc.data().originalSale?.paymentType === "credit")
        .map(doc => {
          const data = doc.data();
          return {
            id: doc.id,
            type: "refund",
            amount: data.totalAmount, // The amount refunded
            balanceChange: -(data.totalAmount || 0), // Reduces debt
            timestamp: data.refundedAt?.toDate() || new Date(),
            description: data.items && data.items.length > 0 
              ? `İade: ${data.items.slice(0, 2).map((i: any) => i.productName).join(", ")}${data.items.length > 2 ? ` +${data.items.length - 2} ürün` : ""}`
              : "Veresiye İptali",
            saleId: data.saleId || undefined,
            rawData: data
          };
        });
      refundsReady = true;
      mergeAndSet();
    });

    return () => {
      unsubSales();
      unsubPayments();
      unsubManual();
      unsubRefunds();
    };
  }, [customerId]);

  return { ledger, loading };
};
