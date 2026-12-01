import {
  doc,
  increment,
  Timestamp,
  serverTimestamp,
  runTransaction,
} from 'firebase/firestore';
import { db } from './config';
import { Sale, SaleItem, SaleChannel } from '@/types';
import { addSaleStatsChangeToWriter } from '@/lib/firebase/daily-stats';
import { buildProductReorderChangeUpdate } from '@/lib/firebase/reorder-stats';

function asDate(value: Timestamp | Date | undefined): Date {
  if (value instanceof Date) return value;
  if (value && typeof value.toDate === 'function') return value.toDate();
  return new Date();
}

export interface UpdateSaleData {
  customerId?: string | null;
  customerName?: string | null;
  paymentType?: 'cash' | 'card' | 'credit';
  timestamp?: Date;
  items?: SaleItem[];
  customTotalAmount?: number; // Override calculated total
  channel?: SaleChannel;
  channelNote?: string;
}

function distributeItemsToCustomTotal(
  items: SaleItem[],
  targetTotalAfterDiscount: number,
  discount = 0
): SaleItem[] {
  const targetSubtotal = Math.max(0, targetTotalAfterDiscount + discount);
  const currentSubtotal = items.reduce((sum, item) => sum + Number(item.subtotal || 0), 0);

  if (Math.abs(currentSubtotal - targetSubtotal) <= 0.001) {
    return items;
  }

  if (currentSubtotal > 0) {
    const ratio = targetSubtotal / currentSubtotal;
    const adjustedItems = items.map((item) => {
      const subtotal = Number(item.subtotal || 0) * ratio;
      const quantity = Number(item.quantity || 0);

      return {
        ...item,
        unitPrice: quantity > 0 ? subtotal / quantity : 0,
        subtotal,
      };
    });
    const adjustedTotal = adjustedItems.reduce((sum, item) => sum + item.subtotal, 0);
    const roundingDifference = targetSubtotal - adjustedTotal;

    if (Math.abs(roundingDifference) > 0.001 && adjustedItems.length > 0) {
      const firstItem = adjustedItems[0];
      firstItem.subtotal += roundingDifference;
      firstItem.unitPrice = firstItem.quantity > 0 ? firstItem.subtotal / firstItem.quantity : 0;
    }

    return adjustedItems;
  }

  const subtotalPerItem = items.length > 0 ? targetSubtotal / items.length : 0;
  return items.map((item) => {
    const quantity = Number(item.quantity || 0);

    return {
      ...item,
      unitPrice: quantity > 0 ? subtotalPerItem / quantity : 0,
      subtotal: subtotalPerItem,
    };
  });
}

/**
 * Updates a sale with customer balance synchronization
 * Handles 4 critical payment type change scenarios:
 * 1. Credit→Credit (same customer): Apply delta
 * 2. Credit→Cash/Card: Remove debt
 * 3. Cash/Card→Credit: Add debt
 * 4. Credit→Credit (different customer): Transfer debt
 */
export async function updateSale(
  saleId: string,
  updates: UpdateSaleData
): Promise<void> {
  const saleRef = doc(db, 'sales', saleId);

  await runTransaction(db, async (transaction) => {
    const saleSnap = await transaction.get(saleRef);

    if (!saleSnap.exists()) {
      throw new Error('Satış bulunamadı');
    }

    const originalSale = { id: saleSnap.id, ...saleSnap.data() } as Sale;

    if (originalSale.refunded) {
      throw new Error('İade edilmiş satışlar düzenlenemez');
    }

    if (originalSale.isDeleted) {
      throw new Error('Silinmiş satışlar düzenlenemez');
    }

    const oldPaymentType = originalSale.paymentType;
    const oldCustomerId = originalSale.customerId;
    const oldTotal = originalSale.totalAmount;
    const newPaymentType = updates.paymentType ?? oldPaymentType;
    const newCustomerId = updates.customerId !== undefined ? updates.customerId : oldCustomerId;
    let normalizedItems = updates.items?.map((item) => {
      const quantity = Number(item.quantity);
      const unitPrice = Number(item.unitPrice);
      const unitCost = Number(item.unitCost || 0);

      if (!item.productId) {
        throw new Error('Tüm ürünleri seçmelisiniz');
      }

      if (!Number.isFinite(quantity) || quantity <= 0) {
        throw new Error(`Geçersiz miktar: ${item.productName}`);
      }

      if (!Number.isFinite(unitPrice) || unitPrice < 0) {
        throw new Error(`Geçersiz satış fiyatı: ${item.productName}`);
      }

      if (!Number.isFinite(unitCost) || unitCost < 0) {
        throw new Error(`Geçersiz ürün maliyeti: ${item.productName}`);
      }

      return {
        ...item,
        quantity,
        unitPrice,
        unitCost,
        subtotal: quantity * unitPrice,
      };
    });

    if (updates.items && (!normalizedItems || normalizedItems.length === 0)) {
      throw new Error('Satışta en az bir ürün olmalıdır');
    }

    if (updates.customTotalAmount !== undefined) {
      const customTotal = Number(updates.customTotalAmount);
      if (!Number.isFinite(customTotal) || customTotal < 0) {
        throw new Error('Geçersiz toplam tutar');
      }
    }

    if (updates.timestamp !== undefined && Number.isNaN(updates.timestamp.getTime())) {
      throw new Error('Geçersiz tarih');
    }

    let newTotal = oldTotal;
    if (updates.customTotalAmount !== undefined) {
      newTotal = Number(updates.customTotalAmount);
    } else if (normalizedItems) {
      const subtotal = normalizedItems.reduce((sum, item) => sum + item.subtotal, 0);
      newTotal = Math.max(0, subtotal - (originalSale.discount || 0));
    }

    if (updates.customTotalAmount !== undefined && normalizedItems) {
      normalizedItems = distributeItemsToCustomTotal(
        normalizedItems,
        newTotal,
        originalSale.discount || 0
      );
    }

    if (newPaymentType === 'credit') {
      if (!newCustomerId) {
        throw new Error('Müşteri seçilmelidir');
      }

      const customerRef = doc(db, 'customers', newCustomerId);
      const customerSnap = await transaction.get(customerRef);
      if (!customerSnap.exists()) {
        throw new Error('Müşteri bulunamadı');
      }
    }

    const oldQuantitiesByProduct = new Map<string, number>();
    originalSale.items.forEach((item) => {
      if (!item.productId) return;
      oldQuantitiesByProduct.set(
        item.productId,
        (oldQuantitiesByProduct.get(item.productId) || 0) + (item.quantity || 0)
      );
    });

    const newQuantitiesByProduct = new Map<string, { quantity: number; productName: string }>();
    normalizedItems?.forEach((item) => {
      const current = newQuantitiesByProduct.get(item.productId);
      newQuantitiesByProduct.set(item.productId, {
        quantity: (current?.quantity || 0) + item.quantity,
        productName: item.productName || current?.productName || 'Ürün',
      });
    });

    const productRefs = new Map<string, ReturnType<typeof doc>>();
    const productDataById = new Map<string, any>();

    if (normalizedItems) {
      const productIds = new Set([
        ...Array.from(oldQuantitiesByProduct.keys()),
        ...Array.from(newQuantitiesByProduct.keys()),
      ]);

      for (const productId of productIds) {
        const productRef = doc(db, 'products', productId);
        const productSnap = await transaction.get(productRef);

        if (!productSnap.exists()) {
          const productName =
            newQuantitiesByProduct.get(productId)?.productName ||
            originalSale.items.find((item) => item.productId === productId)?.productName ||
            productId;
          throw new Error(`Ürün bulunamadı: ${productName}`);
        }

        productRefs.set(productId, productRef);
        productDataById.set(productId, productSnap.data());
      }

      for (const [productId, requested] of newQuantitiesByProduct) {
        const productData = productDataById.get(productId);
        const originalQuantity = oldQuantitiesByProduct.get(productId) || 0;
        const currentStock = Number(productData?.stock || 0);
        const availableStock = currentStock + originalQuantity;
        const isInactive = productData?.isArchived === true || productData?.isDeleted === true;

        if (isInactive && requested.quantity > originalQuantity) {
          throw new Error(`${requested.productName} pasif olduğu için miktarı artırılamaz veya yeni satıra eklenemez`);
        }

        if (requested.quantity > availableStock) {
          throw new Error(
            `Yetersiz stok: ${requested.productName} (Mevcut: ${currentStock}, kullanılabilir: ${availableStock}, istenen: ${requested.quantity})`
          );
        }
      }
    }

    if (normalizedItems || updates.timestamp !== undefined) {
      const productIds = new Set([
        ...Array.from(oldQuantitiesByProduct.keys()),
        ...Array.from((normalizedItems ? newQuantitiesByProduct : oldQuantitiesByProduct).keys()),
      ]);

      for (const productId of productIds) {
        const oldQuantity = oldQuantitiesByProduct.get(productId) || 0;
        const newQuantity = normalizedItems
          ? (newQuantitiesByProduct.get(productId)?.quantity || 0)
          : oldQuantity;
        const stockChange = normalizedItems ? oldQuantity - newQuantity : 0;
        const productRef = productRefs.get(productId) || doc(db, 'products', productId);
        const productData = productDataById.get(productId);
        const productUpdate: Record<string, any> = {
          updatedAt: serverTimestamp(),
          ...buildProductReorderChangeUpdate({
            changes: [
              {
                date: asDate(originalSale.timestamp),
                quantityDelta: -oldQuantity,
                transactionDelta: oldQuantity > 0 ? -1 : 0,
              },
              {
                date: updates.timestamp || asDate(originalSale.timestamp),
                quantityDelta: newQuantity,
                transactionDelta: newQuantity > 0 ? 1 : 0,
              },
            ],
            currentStock: productData ? Number(productData.stock || 0) : undefined,
            stockDelta: stockChange,
            existingStats: productData?.reorderStats,
          }),
        };
        if (stockChange !== 0) productUpdate.stock = increment(stockChange);
        transaction.update(productRef, productUpdate);
      }
    }

    if (
      oldPaymentType === 'credit' &&
      newPaymentType === 'credit' &&
      oldCustomerId === newCustomerId &&
      oldCustomerId
    ) {
      const delta = newTotal - oldTotal;
      if (delta !== 0) {
        const customerRef = doc(db, 'customers', oldCustomerId);
        transaction.update(customerRef, {
          totalBalance: increment(delta),
        });
      }
    } else if (oldPaymentType === 'credit' && newPaymentType !== 'credit' && oldCustomerId) {
      const oldCustomerRef = doc(db, 'customers', oldCustomerId);
      transaction.update(oldCustomerRef, {
        totalBalance: increment(-oldTotal),
      });
    } else if (oldPaymentType !== 'credit' && newPaymentType === 'credit' && newCustomerId) {
      const newCustomerRef = doc(db, 'customers', newCustomerId);
      transaction.update(newCustomerRef, {
        totalBalance: increment(newTotal),
      });
    } else if (
      oldPaymentType === 'credit' &&
      newPaymentType === 'credit' &&
      oldCustomerId !== newCustomerId &&
      oldCustomerId &&
      newCustomerId
    ) {
      const oldCustomerRef = doc(db, 'customers', oldCustomerId);
      const newCustomerRef = doc(db, 'customers', newCustomerId);

      transaction.update(oldCustomerRef, {
        totalBalance: increment(-oldTotal),
      });
      transaction.update(newCustomerRef, {
        totalBalance: increment(newTotal),
      });
    }

    const saleUpdateData: any = {};

    if (updates.customerId !== undefined) {
      saleUpdateData.customerId = updates.customerId;
    }
    if (updates.customerName !== undefined) {
      saleUpdateData.customerName = updates.customerName;
    }
    if (updates.paymentType !== undefined) {
      saleUpdateData.paymentType = updates.paymentType;
    }
    if (updates.timestamp !== undefined) {
      saleUpdateData.timestamp = Timestamp.fromDate(updates.timestamp);
    }
    if (normalizedItems !== undefined) {
      saleUpdateData.items = normalizedItems;
      saleUpdateData.productIds = Array.from(
        new Set(normalizedItems.map((item) => item.productId).filter(Boolean))
      );
    }
    if (updates.channel !== undefined) {
      saleUpdateData.channel = updates.channel;
    }
    if (updates.channelNote !== undefined) {
      saleUpdateData.channelNote = updates.channelNote;
    }

    if (newTotal !== oldTotal) {
      saleUpdateData.totalAmount = newTotal;
    }

    const updatedSale = {
      ...originalSale,
      ...saleUpdateData,
      totalAmount: newTotal,
      items: normalizedItems ?? originalSale.items,
      paymentType: newPaymentType,
      customerId: newCustomerId,
    } as Sale;

    addSaleStatsChangeToWriter(transaction, originalSale, updatedSale);
    transaction.update(saleRef, saleUpdateData);
  });
}
