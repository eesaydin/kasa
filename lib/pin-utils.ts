import bcrypt from 'bcryptjs';

/**
 * PIN'i hash'ler (bcrypt ile)
 * @param pin 4 haneli PIN kodu
 * @returns Hash'lenmiş PIN
 */
export async function hashPin(pin: string): Promise<string> {
  // PIN validation
  if (!pin || pin.length !== 4 || !/^\d{4}$/.test(pin)) {
    throw new Error('PIN 4 haneli sayısal olmalıdır');
  }

  const salt = await bcrypt.genSalt(10);
  return bcrypt.hash(pin, salt);
}

/**
 * PIN'i doğrular
 * @param pin Kullanıcının girdiği PIN
 * @param hash Veritabanındaki hash'lenmiş PIN
 * @returns PIN doğru mu?
 */
export async function verifyPin(pin: string, hash: string): Promise<boolean> {
  if (!pin || !hash) {
    return false;
  }

  try {
    return await bcrypt.compare(pin, hash);
  } catch (error) {
    console.error('PIN doğrulama hatası:', error);
    return false;
  }
}

/**
 * PIN güvenliğini kontrol eder (zayıf PIN'leri tespit eder)
 * @param pin Kontrol edilecek PIN
 * @returns Güvenlik uyarısı mesajı (varsa)
 */
export function checkPinStrength(pin: string): string | null {
  if (pin.length !== 4 || !/^\d{4}$/.test(pin)) {
    return 'PIN 4 haneli sayısal olmalıdır';
  }

  // Tekrarlı rakamlar (1111, 2222, vb.)
  if (/^(\d)\1{3}$/.test(pin)) {
    return 'Aynı rakamların tekrarı güvenli değil';
  }

  // Ardışık rakamlar (1234, 4321, vb.)
  const ascending = '0123456789';
  const descending = '9876543210';
  if (ascending.includes(pin) || descending.includes(pin)) {
    return 'Ardışık rakamlar güvenli değil';
  }

  // Yaygın PIN'ler
  const commonPins = ['0000', '1234', '4321', '1111', '2222', '1212', '0123'];
  if (commonPins.includes(pin)) {
    return 'Bu PIN çok yaygın kullanılıyor';
  }

  return null; // PIN güvenli
}
