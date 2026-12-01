import type { SupplierReorderSummary } from '@/types';
import { getLocalDayKey } from '@/lib/reorder/core';

export interface SupplierStats {
  totalPurchaseAmount: number;
  totalPaidAmount: number;
  currentBalance: number;
  last30DaysActivity: {
    purchaseCount: number;
    paymentCount: number;
    purchaseAmount: number;
    paymentAmount: number;
  };
}

export function calculateSupplierStatsFromSummary(
  summary: SupplierReorderSummary | undefined,
  currentBalance: number,
  now = new Date()
): SupplierStats {
  const last30DaysActivity = {
    purchaseCount: 0,
    paymentCount: 0,
    purchaseAmount: 0,
    paymentAmount: 0,
  };
  for (let offset = 0; offset < 30; offset += 1) {
    const date = new Date(now);
    date.setDate(date.getDate() - offset);
    const bucket = summary?.days?.[getLocalDayKey(date)];
    if (!bucket) continue;
    last30DaysActivity.purchaseCount += Number(bucket.purchaseCount || 0);
    last30DaysActivity.paymentCount += Number(bucket.paymentCount || 0);
    last30DaysActivity.purchaseAmount += Number(bucket.purchaseAmount || 0);
    last30DaysActivity.paymentAmount += Number(bucket.paymentAmount || 0);
  }
  return {
    totalPurchaseAmount: Number(summary?.totalPurchaseAmount || 0),
    totalPaidAmount: Number(summary?.totalPaidAmount || 0),
    currentBalance,
    last30DaysActivity,
  };
}

/**
 * Check if a product expiry date is within warning threshold (30 days)
 */
export function isExpiryDateWarning(expiryDate: Date | null): boolean {
  if (!expiryDate) return false;

  const thirtyDaysFromNow = new Date();
  thirtyDaysFromNow.setDate(thirtyDaysFromNow.getDate() + 30);

  return expiryDate.getTime() <= thirtyDaysFromNow.getTime() && expiryDate.getTime() >= Date.now();
}

/**
 * Check if a product has expired
 */
export function isExpired(expiryDate: Date | null): boolean {
  if (!expiryDate) return false;
  return expiryDate.getTime() < Date.now();
}
