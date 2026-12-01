
import { Product, Sale } from "@/types";

export type ProfitClass = 'star' | 'cash_cow' | 'question_mark' | 'dog';

export interface ProductMetrics {
    productId: string;
    salesVelocity: number; // Qty sold in period
    margin: number; // SalePrice - AverageCost
    marginPercentage: number; // (Margin / SalePrice) * 100
    revenueContribution: number; // Total revenue from this product
    cogs: number; // Cost of goods sold
    classification: ProfitClass;
}

export interface OptimizationResult {
    productId: string;
    currentPrice: number;
    suggestedPrice: number;
    priceChangePercent: number;
    estimatedExtraProfit: number;
    reasoning: string;
    metrics: ProductMetrics;
}

export type RiskLevel = 'low' | 'medium' | 'high';

/**
 * Calculates key metrics for each product based on sales data.
 */
export function calculateProductMetrics(products: Product[], sales: Sale[]): Map<string, ProductMetrics> {
    const metricsMap = new Map<string, ProductMetrics>();

    // Initialize map
    products.forEach(p => {
        metricsMap.set(p.id, {
            productId: p.id,
            salesVelocity: 0,
            margin: p.salePrice - (p.averageCost || 0),
            marginPercentage: p.salePrice > 0 ? ((p.salePrice - (p.averageCost || 0)) / p.salePrice) * 100 : 0,
            revenueContribution: 0,
            cogs: 0,
            classification: 'dog' // Default
        });
    });

    // Aggregate sales data (last 30 days assumed to be filtered in input sales)
    sales.forEach(sale => {
        sale.items.forEach(item => {
            const metrics = metricsMap.get(item.productId);
            if (metrics) {
                metrics.salesVelocity += item.quantity;
                metrics.revenueContribution += item.subtotal;
                metrics.cogs += (item.quantity * item.unitCost);
            }
        });
    });

    // Calculate global averages for classification
    let totalRevenue = 0;
    let totalMargin = 0;
    let activeProductCount = 0;

    metricsMap.forEach(m => {
        if (m.salesVelocity > 0) {
            totalRevenue += m.revenueContribution;
            totalMargin += m.revenueContribution - m.cogs;
            activeProductCount++;
        }
    });

    const avgRevenuePerProduct = activeProductCount > 0 ? totalRevenue / activeProductCount : 0;
    const avgMarginPercentage = totalRevenue > 0 ? (totalMargin / totalRevenue) * 100 : 0;

    // Classify products
    metricsMap.forEach(m => {
        m.classification = classifyProduct(m, avgRevenuePerProduct, avgMarginPercentage);
    });

    return metricsMap;
}

/**
 * Classifies a product based on the BCG Matrix concept adapted for retail
 */
export function classifyProduct(
    metrics: ProductMetrics,
    avgRevenue: number,
    avgMargin: number
): ProfitClass {
    const isHighVolume = metrics.revenueContribution >= avgRevenue;
    const isHighMargin = metrics.marginPercentage >= avgMargin;

    if (isHighVolume && isHighMargin) return 'star'; // Top performans
    if (isHighVolume && !isHighMargin) return 'cash_cow'; // Sürümden kazanıyor
    if (!isHighVolume && isHighMargin) return 'question_mark'; // Niş / Potansiyel
    return 'dog'; // Düşük performans
}

/**
 * Rounds a price to a psychological price point.
 * e.g., 42.15 -> 42.90, 105.4 -> 109.90
 */
export function roundToPsychologicalPrice(price: number): number {
    if (price <= 0) return 0;

    const integerPart = Math.floor(price);
    const decimalPart = price - integerPart;

    // Strateji: Fiyatı yukarı yuvarlayıp sonunu .90, .50 veya .00 yap

    // 10 TL altı ürünler için daha hassas
    if (price < 10) {
        if (decimalPart < 0.25) return integerPart + 0.50; // 4.10 -> 4.50
        if (decimalPart < 0.75) return integerPart + 0.90; // 4.60 -> 4.90
        return integerPart + 1.00; // 4.80 -> 5.00 (Nadir durum)
    }

    // 100 TL altı
    if (price < 100) {
        if (decimalPart < 0.95) return integerPart + 0.90;
        return integerPart + 1.90; // 42.99 -> 43.90 (Çok yakınsa bir üste)
    }

    // 100 TL üstü - Genellikle .90'a tamamla ama daha geniş aralık
    // Örn: 142 -> 144.90 (Daha agresif yuvarlama)
    const remainder = integerPart % 5; // 5'in katlarına yaklaştır
    if (remainder === 0) return integerPart - 0.10; // 140 -> 139.90
    return (integerPart - remainder + 5) - 0.10; // 142 -> 145 - 0.10 = 144.90
}


/**
 * Core optimization logic to suggest prices based on target profit and risk.
 */
export function optimizePrices(
    products: Product[],
    metricsMap: Map<string, ProductMetrics>,
    targetMonthlyProfit: number,
    currentMonthlyProfit: number,
    riskLevel: RiskLevel
): OptimizationResult[] {
    const profitGap = targetMonthlyProfit - currentMonthlyProfit;

    if (profitGap <= 0) return []; // Hedefe zaten ulaşılmış

    const results: OptimizationResult[] = [];

    // Anchor ürünleri belirle (Ciroya göre top 5)
    const sortedByRevenue = Array.from(metricsMap.values())
        .sort((a, b) => b.revenueContribution - a.revenueContribution);

    const anchorProductIds = new Set(sortedByRevenue.slice(0, 5).map(m => m.productId));

    // Ürünleri işle
    products.forEach(product => {
        const metrics = metricsMap.get(product.id);
        if (!metrics) return;

        if (product.isArchived || product.isDeleted) return;

        let strategyMultiplier = 1.0;
        let reasoning = "";

        const isAnchor = anchorProductIds.has(product.id);

        // Temel Strateji Belirleme
        switch (metrics.classification) {
            case 'star':
                // Yıldızlar: Hafif dokunuş
                if (riskLevel === 'high') {
                    strategyMultiplier = 1.02; // %2 zam
                    reasoning = "Yıldız Ürün: Yüksek riskte marjı maksimize et";
                } else {
                    strategyMultiplier = 1.01; // %1 zam
                    reasoning = "Yıldız Ürün: Enflasyon düzeltmesi";
                }
                break;

            case 'cash_cow':
                // Nakit İnekleri: Ana hedef
                if (riskLevel === 'low') {
                    strategyMultiplier = 1.03;
                    reasoning = "Nakit İneği: Güvenli marj artışı";
                } else if (riskLevel === 'medium') {
                    strategyMultiplier = 1.05;
                    reasoning = "Nakit İneği: Kârlılığı artır";
                } else {
                    strategyMultiplier = 1.10;
                    reasoning = "Nakit İneği: Agresif kâr odaklı zam";
                }
                break;

            case 'question_mark':
                // Soru İşaretleri: Fiyat düşürüp sürüm dene
                if (riskLevel === 'high') {
                    strategyMultiplier = 0.90; // %10 İndirim
                    reasoning = "Soru İşareti: Sürümü artırmak için indirim";
                } else {
                    strategyMultiplier = 0.95; // %5 İndirim
                    reasoning = "Soru İşareti: Rekabetçi fiyat denemesi";
                }
                break;

            case 'dog':
                // Yükler: Stok eritme veya dokunmama
                if (products.length > 20 && metrics.salesVelocity === 0) {
                    // Satışı hiç yoksa dokunma veya clearance
                    strategyMultiplier = 1.0;
                    reasoning = "Yük: Satış yok, fiyat değişimi riskli olabilir";
                } else {
                    strategyMultiplier = 1.0;
                    reasoning = "Yük: Mevcut durumu koru";
                }
                break;
        }

        // Güvenlik Kuralları
        if (isAnchor && riskLevel !== 'high') {
            strategyMultiplier = 1.0; // Zam yapma
            reasoning = "Anchor Ürün: Sadakati korumak için fiyat sabitlendi";
        }

        // Eğer strateji aynı kaldıysa ve ürün 'dog' değilse, en azından psikolojik yuvarlama öner
        if (strategyMultiplier === 1.0 && metrics.classification !== 'dog') {
            const psychPrice = roundToPsychologicalPrice(product.salePrice);
            if (psychPrice > product.salePrice) {
                results.push({
                    productId: product.id,
                    currentPrice: product.salePrice,
                    suggestedPrice: psychPrice,
                    priceChangePercent: ((psychPrice - product.salePrice) / product.salePrice) * 100,
                    estimatedExtraProfit: (psychPrice - product.salePrice) * metrics.salesVelocity,
                    reasoning: "Psikolojik Fiyatlandırma Düzeltmesi",
                    metrics
                });
                return;
            }
        }

        if (strategyMultiplier !== 1.0) {
            let rawNewPrice = product.salePrice * strategyMultiplier;
            let finalPrice = roundToPsychologicalPrice(rawNewPrice);

            // Güvenlik: Asla maliyetin altına düşürme (Question Mark olsa bile)
            if (finalPrice < (product.averageCost || 0) * 1.05) { // Min %5 marj koru
                finalPrice = (product.averageCost || 0) * 1.05;
                finalPrice = roundToPsychologicalPrice(finalPrice);
                reasoning += " (Min. Marj Korundu)";
            }

            if (finalPrice !== product.salePrice) {
                results.push({
                    productId: product.id,
                    currentPrice: product.salePrice,
                    suggestedPrice: finalPrice,
                    priceChangePercent: ((finalPrice - product.salePrice) / product.salePrice) * 100,
                    estimatedExtraProfit: (finalPrice - product.salePrice) * metrics.salesVelocity,
                    reasoning,
                    metrics
                });
            }
        }
    });

    return results.sort((a, b) => b.estimatedExtraProfit - a.estimatedExtraProfit);
}
