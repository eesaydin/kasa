import { Timestamp } from "firebase/firestore";

// User types

export type UserRole = "admin" | "cashier";

export interface User {
  id: string;
  email: string;
  name: string;
  role: UserRole;
  isActive: boolean;
  pin?: string | null; // Hash'lenmiş PIN (bcrypt)
  pinEnabled?: boolean; // PIN kilidi aktif mi?
  pinTimeout?: number; // Otomatik kilit süresi (dakika cinsinden, varsayılan: 3)
  createdAt: Timestamp | Date;
}

// Product types

export type ProductUnit = "kg" | "adet" | "paket";

export interface ReorderDailyBucket {
  q: number;
  tx: number;
}

export interface ProductReorderStats {
  schemaVersion: number;
  days: Record<string, ReorderDailyBucket>;
  stockoutAt?: Timestamp | Date | null;
  updatedAt?: Timestamp | Date | null;
}

export interface Product {
  id: string;
  name: string;
  barcode: string | null;
  category: string;
  unit: ProductUnit;
  weight: number | null; // kg cinsinden (birim fiyat hesabı için)
  stock: number;
  minStockLevel: number | null;
  averageCost: number; // Ağırlıklı ortalama alış fiyatı
  salePrice: number;
  imageUrl: string | null;
  imageOverlayEnabled?: boolean;
  imageOverlayText?: string | null;
  parentProductId: string | null; // Bölünmüş ürünler için
  isSplittable?: boolean; // Ürün bölünebilir mi? (Toptan ürünler için)
  supplierId?: string | null; // @deprecated - Artık kullanılmıyor, stok girişinde tedarikçi belirlenir
  supplierName?: string | null; // @deprecated - Artık kullanılmıyor
  lastPurchaseDate?: Timestamp | Date | null; // Son stok giriş tarihi
  lastPurchaseSupplierId?: string | null; // Son stok girişinde kullanılan tedarikçi
  totalPurchaseCount?: number; // Toplam kaç kez stok girişi yapıldı
  isArchived: boolean;
  // Soft delete fields
  isDeleted?: boolean;
  deletedAt?: Timestamp | Date | null;
  deletedBy?: string | null; // userId
  deletionReason?: string | null;
  createdAt: Timestamp | Date;
  updatedAt: Timestamp | Date;
  createdBy: string; // userId
  reorderStats?: ProductReorderStats;
}

// Supplier types

export interface Supplier {
  id: string;
  name: string;
  phone: string;
  email: string | null;
  address: string | null;
  totalBalance: number; // Toplam borç
  createdAt: Timestamp | Date;
  // Soft delete fields
  isDeleted?: boolean;
  deletedAt?: Timestamp | Date | null;
  deletedBy?: string | null; // userId
  deletionReason?: string | null;
  reorderSummary?: SupplierReorderSummary;
}

export interface SupplierActivityBucket {
  purchaseAmount: number;
  purchaseCount: number;
  paymentAmount: number;
  paymentCount: number;
}

export interface SupplierReorderSummary {
  schemaVersion: number;
  totalPurchaseAmount: number;
  totalPurchaseCount: number;
  totalPaidAmount: number;
  totalPaymentCount: number;
  days: Record<string, SupplierActivityBucket>;
  updatedAt?: Timestamp | Date | null;
}

export interface SupplierCatalogProduct {
  productId: string;
  productName: string;
  lastPurchaseId: string;
  lastPurchaseAt: Timestamp | Date;
  lastQuantity: number;
  lastUnitCost: number;
  purchaseCount: number;
  needsRepair?: boolean;
}

export interface SupplierCatalog {
  id?: string;
  supplierId: string;
  schemaVersion: number;
  products: Record<string, SupplierCatalogProduct>;
  updatedAt?: Timestamp | Date | null;
}

// Purchase types

export interface PurchaseItem {
  productId: string;
  productName: string; // Denormalized
  quantity: number;
  unitCost: number;
  expiryDate: Timestamp | Date | null;
}

export interface Purchase {
  id: string;
  supplierId: string;
  items: PurchaseItem[];
  totalAmount: number;
  timestamp: Timestamp | Date;
  userId: string;
  // Soft delete fields
  isDeleted?: boolean;
  deletedAt?: Timestamp | Date | null;
  deletedBy?: string | null; // userId
  deletionReason?: string | null;
}

// Sales types

export type PaymentType = "cash" | "card" | "credit";
export type SaleStatus = "completed" | "refunded";
export type SaleChannel = "pos" | "getir" | "trendyol" | "yemeksepeti" | "other";

export interface SaleItem {
  productId: string;
  productName: string; // Denormalized
  quantity: number;
  unitPrice: number;
  unitCost: number; // O anki averageCost
  subtotal: number;
}

export interface Sale {
  id: string;
  items: SaleItem[];
  totalAmount: number;
  paymentType: PaymentType;
  customerId: string | null; // Veresiye ise zorunlu
  customerName?: string | null; // Denormalized - müşteri adı
  paidAmount?: number; // Veresiye satışlarda ödenen toplam miktar (yoksa 0 kabul edilir)
  status: SaleStatus;
  timestamp: Timestamp | Date;
  userId: string;
  channel?: SaleChannel; // İnternet satışları için (opsiyonel - yoksa "pos")
  channelNote?: string; // "other" seçildiğinde platform adı
  onlineOrderNumber?: string; // Platformdan otomatik gelen siparişin numarası
  commissionRate?: number | null; // Otomatik gelen siparişte onaylanan kesinti oranı (0-1)
  discount?: number; // Satışa uygulanan indirim miktarı
  refunded?: boolean; // Satış iade edildi mi?
  refundedItems?: Array<{ productId: string; quantity: number }>;
  refundedAmount?: number;
  // Soft delete fields (separate from refunded status)
  isDeleted?: boolean;
  deletedAt?: Timestamp | Date | null;
  deletedBy?: string | null; // userId
  deletionReason?: string | null;
}

// Customer types

export interface Customer {
  id: string;
  name: string;
  phone: string;
  totalBalance: number; // Toplam borç
  createdAt: Timestamp | Date;
  // Soft delete fields
  isDeleted?: boolean;
  deletedAt?: Timestamp | Date | null;
  deletedBy?: string | null; // userId
  deletionReason?: string | null;
}

// Customer payment types

export type CustomerPaymentMethod = "cash" | "card" | "eft";

export interface CustomerPayment {
  id: string;
  customerId: string;
  amount: number;
  paymentMethod: CustomerPaymentMethod;
  timestamp: Timestamp | Date;
  userId: string;
  saleId?: string; // İlişkili satış ID'si (satış bazlı borç takibi)
  description?: string;
}

// Supplier payment types

export type SupplierPaymentMethod = "eft" | "cash" | "check";

export interface SupplierPayment {
  id: string;
  supplierId: string;
  amount: number;
  paymentMethod: SupplierPaymentMethod;
  description?: string; // Ödeme açıklaması/notu
  timestamp: Timestamp | Date;
  userId: string;
}

// Manual debt entry types

export type ManualDebtType = "increase" | "decrease";

export interface ManualDebtEntry {
  id: string;
  supplierId: string;
  amount: number;
  type: ManualDebtType;
  reason: string;
  timestamp: Timestamp | Date;
  userId: string;
}

// Expense types

export type ExpenseCategory = "rent" | "salary" | "electricity" | "water" | "internet" | "tax" | "stationery" | "bag" | "advertising" | "fixture" | "cleaning" | "other" | "service" | "consulting" | "photocopy" | "other_income" | "product_sale";
export type PaymentSource = "cash" | "bank";
export type ExpenseType = "income" | "expense";

export interface Expense {
  id: string;
  type?: ExpenseType; // Optional for backward compatibility (default: expense)
  category: ExpenseCategory;
  amount: number;
  paymentSource: PaymentSource;
  description: string;
  timestamp: Timestamp | Date;
  userId: string;
  // Soft delete fields
  isDeleted?: boolean;
  deletedAt?: Timestamp | Date | null;
  deletedBy?: string | null; // userId
  deletionReason?: string | null;
}

// Cash session types

export type CashSessionStatus = "open" | "closed";

export interface CashSession {
  id: string;
  openedBy: string; // userId
  closedBy: string | null;
  openingBalance: number;
  closingBalance: number | null;
  expectedCash: number | null;
  difference: number | null;
  openedAt: Timestamp | Date;
  closedAt: Timestamp | Date | null;
  status: CashSessionStatus;
}

// Refund types

export type RefundMethod = "cash" | "card";

export interface RefundItem {
  productId: string;
  productName?: string;
  quantity: number;
  refundAmount?: number; // Legacy refund amount field
  unitPrice?: number;
  unitCost?: number;
  total?: number; // Current per-item refund amount
}

export interface Refund {
  id: string;
  saleId?: string; // Current related sale ID
  originalSaleId?: string; // Legacy related sale ID
  items: RefundItem[];
  totalAmount?: number; // Current total refund amount
  totalRefund?: number; // Legacy total refund amount
  refundMethod?: RefundMethod;
  timestamp?: Timestamp | Date; // Legacy refund timestamp
  refundedAt?: Timestamp | Date; // Current refund timestamp
  userId?: string;
  refundedBy?: string;
  reason?: string;
  productIds?: string[];
  originalSale?: {
    customerId?: string | null;
    customerName?: string | null;
    paymentType?: PaymentType;
  };
}

// Log types

export type LogType =
  | "stock_adjustment"
  | "cash_difference"
  | "split_product"
  | "purchase_delete"
  | "purchase_supplier_change"
  | "sale_delete"
  | "supplier_delete"
  | "customer_delete"
  | "expense_delete"
  | "product_delete"
  | "product_update";

export interface Log {
  id: string;
  type: LogType;
  description: string;
  metadata: Record<string, any>;
  userId: string;
  timestamp: Timestamp | Date;
}

// Dashboard types

export interface DashboardStats {
  todayRevenue: {
    cash: number;
    card: number;
    credit: number;
    total: number;
  };
  monthlyNetProfit: number;
  totalSupplierDebt: number;
  totalCustomerReceivables: number;
  criticalStockCount: number;
  expiringProductsCount: number;
}

export interface CriticalStockItem {
  product: Product;
  currentStock: number;
  minStockLevel: number;
}

export interface ExpiringProduct {
  product: Product;
  expiryDate: Date;
  daysUntilExpiry: number;
  purchaseId: string;
}

// Report types

export interface SalesReportItem {
  date: string;
  revenue: number;
  cost: number;
  profit: number;
  salesCount: number;
}

export interface ProductSalesReport {
  productId: string;
  productName: string;
  quantitySold: number;
  totalRevenue: number;
  totalCost: number;
  totalProfit: number;
  totalDiscount: number;
}

export interface FinancialSummary {
  totalRevenue: number;
  totalSalesRevenue: number;
  totalOtherIncome: number;
  totalCost: number;
  totalExpenses: number;
  grossProfit: number;
  netProfit: number;
  profitMargin: number;
  markup: number;
  totalRefunds: number;
  totalRefundCost: number;
  totalDiscount: number;
}
