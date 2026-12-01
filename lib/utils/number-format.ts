/**
 * Number formatting utilities for Turkish locale
 * Provides consistent number, currency, and percentage formatting across the app
 */

/**
 * Formats a number as Turkish Lira currency
 * @param amount - The amount to format
 * @param options - Optional Intl.NumberFormat options
 * @returns Formatted currency string (e.g., "₺600.000,00")
 */
export function formatCurrency(
  amount: number,
  options?: Partial<Intl.NumberFormatOptions>
): string {
  return new Intl.NumberFormat('tr-TR', {
    style: 'currency',
    currency: 'TRY',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
    ...options,
  }).format(amount);
}

/**
 * Formats a number with Turkish locale (thousands separator)
 * @param num - The number to format
 * @param decimals - Number of decimal places (default: 2)
 * @returns Formatted number string (e.g., "600.000,00")
 */
export function formatNumber(
  num: number,
  decimals: number = 2
): string {
  return new Intl.NumberFormat('tr-TR', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  }).format(num);
}

/**
 * Formats a number as a percentage
 * @param num - The number to format (e.g., 25.5 for 25.5%)
 * @param decimals - Number of decimal places (default: 1)
 * @returns Formatted percentage string (e.g., "%25,5")
 */
export function formatPercentage(
  num: number,
  decimals: number = 1
): string {
  return `%${formatNumber(num, decimals)}`;
}

/**
 * Formats a number without decimals (for whole numbers)
 * @param num - The number to format
 * @returns Formatted number string (e.g., "600.000")
 */
export function formatWholeNumber(num: number): string {
  return new Intl.NumberFormat('tr-TR', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  }).format(num);
}
