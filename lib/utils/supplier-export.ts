
/**
 * Format payment method in Turkish
 */
export function formatPaymentMethod(method: 'cash' | 'eft' | 'check'): string {
  switch (method) {
    case 'cash':
      return 'Nakit';
    case 'eft':
      return 'EFT';
    case 'check':
      return 'Çek';
    default:
      return method;
  }
}
