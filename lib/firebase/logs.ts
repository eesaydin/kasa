import { addDoc, collection, serverTimestamp } from "firebase/firestore"
import { db } from "./config"
import type { LogType } from "@/types"

/**
 * Log utility functions for audit trail
 * All critical operations should be logged for transparency and debugging
 */

interface LogMetadata {
  [key: string]: any
}

/**
 * Generic log creation function
 */
async function createLog(
  type: LogType,
  description: string,
  metadata: LogMetadata,
  userId: string
): Promise<void> {
  try {
    await addDoc(collection(db, "logs"), {
      type,
      description,
      metadata,
      userId,
      timestamp: serverTimestamp(),
    })
  } catch (error) {
    console.error("Error creating log:", error)
    // Don't throw - logging should not break the main operation
  }
}

/**
 * Log product split operation
 */
export async function logProductSplit(
  parentProductId: string,
  parentProductName: string,
  children: { id: string; name: string; quantity: number; weight: number }[],
  userId: string
): Promise<void> {
  const childrenDesc = children
    .map((c) => `${c.quantity}x ${c.name} (${c.weight}kg)`)
    .join(", ");
  const description = `${parentProductName} ürünü bölündü: ${childrenDesc}`;

  await createLog(
    "split_product",
    description,
    {
      parentProductId,
      parentProductName,
      children,
      totalVariants: children.length,
    },
    userId
  );
}

/**
 * Helper function to convert Firestore Timestamps to ISO strings for logging
 * This ensures that Timestamp objects are properly serialized in metadata
 */
function serializeForLogging(obj: any): any {
  if (obj === null || obj === undefined) {
    return obj
  }

  // Handle Timestamp objects
  if (obj?.toDate && typeof obj.toDate === "function") {
    return obj.toDate().toISOString()
  }

  // Handle Date objects
  if (obj instanceof Date) {
    return obj.toISOString()
  }

  // Handle arrays
  if (Array.isArray(obj)) {
    return obj.map(serializeForLogging)
  }

  // Handle objects
  if (typeof obj === "object") {
    const serialized: any = {}
    for (const key in obj) {
      serialized[key] = serializeForLogging(obj[key])
    }
    return serialized
  }

  return obj
}

/**
 * Log purchase deletion with complete snapshot
 */
export async function logPurchaseDeletion(
  purchase: any,
  userId: string,
  reason?: string
): Promise<void> {
  const description = `Satın alma kaydı silindi: ${purchase.items?.map((i: any) => i.productName).join(", ")} - Toplam: ${purchase.totalAmount} TL`

  await createLog(
    "purchase_delete",
    description,
    {
      purchaseSnapshot: serializeForLogging(purchase),
      reason: reason || "Belirtilmedi",
      deletedItemCount: purchase.items?.length || 0,
      totalAmount: purchase.totalAmount,
      supplierId: purchase.supplierId,
    },
    userId
  )
}

/**
 * Log sale deletion with complete snapshot
 */
export async function logSaleDeletion(
  sale: any,
  userId: string,
  reason?: string
): Promise<void> {
  const description = `Satış kaydı silindi: ${sale.items?.map((i: any) => i.productName).join(", ")} - Toplam: ${sale.totalAmount} TL`

  await createLog(
    "sale_delete",
    description,
    {
      saleSnapshot: serializeForLogging(sale),
      reason: reason || "Belirtilmedi",
      deletedItemCount: sale.items?.length || 0,
      totalAmount: sale.totalAmount,
      paymentType: sale.paymentType,
      customerId: sale.customerId,
      status: sale.status,
    },
    userId
  )
}

/**
 * Log supplier deletion with complete snapshot
 */
export async function logSupplierDeletion(
  supplier: any,
  userId: string,
  reason?: string
): Promise<void> {
  const description = `Tedarikçi silindi: ${supplier.name} - Bakiye: ${supplier.totalBalance} TL`

  await createLog(
    "supplier_delete",
    description,
    {
      supplierSnapshot: serializeForLogging(supplier),
      reason: reason || "Belirtilmedi",
      supplierName: supplier.name,
      totalBalance: supplier.totalBalance,
    },
    userId
  )
}

/**
 * Log customer deletion with complete snapshot
 */
export async function logCustomerDeletion(
  customer: any,
  userId: string,
  reason?: string
): Promise<void> {
  const description = `Müşteri silindi: ${customer.name} - Bakiye: ${customer.totalBalance} TL`

  await createLog(
    "customer_delete",
    description,
    {
      customerSnapshot: serializeForLogging(customer),
      reason: reason || "Belirtilmedi",
      customerName: customer.name,
      totalBalance: customer.totalBalance,
    },
    userId
  )
}

/**
 * Log expense deletion with complete snapshot
 */
export async function logExpenseDeletion(
  expense: any,
  userId: string,
  reason?: string
): Promise<void> {
  const description = `Gider kaydı silindi: ${expense.description} - Tutar: ${expense.amount} TL`

  await createLog(
    "expense_delete",
    description,
    {
      expenseSnapshot: serializeForLogging(expense),
      reason: reason || "Belirtilmedi",
      category: expense.category,
      amount: expense.amount,
      paymentSource: expense.paymentSource,
    },
    userId
  )
}

/**
 * Log product deletion with complete snapshot
 */
export async function logProductDeletion(
  product: any,
  userId: string,
  reason?: string
): Promise<void> {
  const description = `Ürün silindi: ${product.name} - Stok: ${product.stock}`

  await createLog(
    "product_delete",
    description,
    {
      productSnapshot: serializeForLogging(product),
      reason: reason || "Belirtilmedi",
      productName: product.name,
      stock: product.stock,
      averageCost: product.averageCost,
    },
    userId
  )
}

/**
 * Log product update with detailed changes
 */
export async function logProductUpdate(
  productId: string,
  productName: string,
  oldData: any,
  newData: any,
  userId: string
): Promise<void> {
  // Find changed fields
  const changes: Record<string, { from: any; to: any }> = {};

  Object.keys(newData).forEach(key => {
    // Skip timestamp fields and unchanged values
    if (key === 'updatedAt' || key === 'createdAt') return;

    const oldValue = oldData[key];
    const newValue = newData[key];

    // Simple equality check (works for primitives)
    if (JSON.stringify(oldValue) !== JSON.stringify(newValue)) {
      changes[key] = {
        from: oldValue === undefined ? null : oldValue,
        to: newValue
      };
    }
  });

  // If no meaningful changes, don't log
  if (Object.keys(changes).length === 0) return;

  const description = `${productName} güncellendi: ${Object.keys(changes).join(', ')} değişti`;

  await createLog(
    "product_update",
    description,
    {
      productId,
      productName,
      changes,
      action: "update"
    },
    userId
  );
}

/**
 * Log purchase supplier change with financial details
 */
export async function logPurchaseSupplierChange(
  details: {
    purchaseId: string
    oldSupplierId: string
    oldSupplierName?: string
    newSupplierId: string
    newSupplierName?: string
    oldTotalAmount: number
    newTotalAmount: number
    itemCount: number
    userId: string
  }
): Promise<void> {
  const oldName = details.oldSupplierName || details.oldSupplierId
  const newName = details.newSupplierName || details.newSupplierId
  const description = `Alım tedarikçisi değiştirildi: ${oldName} (${details.oldTotalAmount.toFixed(2)} TL) → ${newName} (${details.newTotalAmount.toFixed(2)} TL)`

  await createLog(
    "purchase_supplier_change",
    description,
    {
      purchaseId: details.purchaseId,
      oldSupplierId: details.oldSupplierId,
      oldSupplierName: details.oldSupplierName || null,
      newSupplierId: details.newSupplierId,
      newSupplierName: details.newSupplierName || null,
      oldTotalAmount: details.oldTotalAmount,
      newTotalAmount: details.newTotalAmount,
      itemCount: details.itemCount,
    },
    details.userId
  )
}

