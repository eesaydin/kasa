import {
  signInWithEmailAndPassword,
  signOut as firebaseSignOut,
  onAuthStateChanged,
  User,
} from "firebase/auth";
import { auth, db } from "./config";
import { doc, getDoc, updateDoc } from "firebase/firestore";
import { hashPin } from "../pin-utils";

export type UserRole = "admin" | "cashier";

export interface AppUser {
  id: string;
  email: string;
  name: string;
  role: UserRole;
  isActive: boolean;
  createdAt: Date;
  pin?: string;
  pinEnabled?: boolean;
  pinTimeout?: number; // Otomatik kilit süresi (dakika)
  quickAccessOrder?: string[]; // Sidebar hızlı erişim sıralaması
}

/**
 * Kullanıcı giriş
 */
export const signIn = async (email: string, password: string) => {
  try {
    const userCredential = await signInWithEmailAndPassword(auth, email, password);
    return userCredential.user;
  } catch (error: any) {
    throw new Error(error.message || "Giriş yapılamadı");
  }
};

/**
 * Kullanıcı çıkış
 */
export const signOut = async () => {
  try {
    await firebaseSignOut(auth);
  } catch (error: any) {
    throw new Error(error.message || "Çıkış yapılamadı");
  }
};

/**
 * Kullanıcı profil bilgilerini Firestore'dan getir
 */
export const getUserProfile = async (uid: string): Promise<AppUser | null> => {
  try {
    const userDoc = await getDoc(doc(db, "users", uid));
    if (userDoc.exists()) {
      const data = userDoc.data();
      return {
        ...data,
        createdAt: data.createdAt?.toDate() || new Date(),
      } as AppUser;
    }
    return null;
  } catch (error) {
    console.error("Kullanıcı profili alınamadı:", error);
    return null;
  }
};

/**
 * Auth state değişikliklerini dinle
 */
export const onAuthStateChange = (callback: (user: User | null) => void) => {
  return onAuthStateChanged(auth, callback);
};

/**
 * Kullanıcının admin olup olmadığını kontrol et
 */
export const isAdmin = async (uid: string): Promise<boolean> => {
  const profile = await getUserProfile(uid);
  return profile?.role === "admin";
};

/**
 * Kullanıcıya PIN ayarla veya güncelle
 * @param uid Kullanıcı ID
 * @param pin 4 haneli PIN
 * @param enabled PIN kilidi aktif mi?
 */
export const setUserPin = async (
  uid: string,
  pin: string,
  enabled: boolean = true
): Promise<void> => {
  try {
    // PIN'i hash'le
    const hashedPin = await hashPin(pin);

    // Firestore'da güncelle
    await updateDoc(doc(db, "users", uid), {
      pin: hashedPin,
      pinEnabled: enabled,
    });
  } catch (error: any) {
    throw new Error(error.message || "PIN ayarlanamadı");
  }
};

/**
 * PIN kilidini aktif/deaktif et
 * @param uid Kullanıcı ID
 * @param enabled Aktif mi?
 */
export const setPinEnabled = async (uid: string, enabled: boolean): Promise<void> => {
  try {
    await updateDoc(doc(db, "users", uid), {
      pinEnabled: enabled,
    });
  } catch (error: any) {
    throw new Error(error.message || "PIN durumu değiştirilemedi");
  }
};

/**
 * PIN otomatik kilit süresini güncelle (dakika cinsinden)
 * @param uid Kullanıcı ID
 * @param timeoutMinutes Kilit süresi (dakika)
 */
export const setPinTimeout = async (uid: string, timeoutMinutes: number): Promise<void> => {
  try {
    await updateDoc(doc(db, "users", uid), {
      pinTimeout: timeoutMinutes,
    });
  } catch (error: any) {
    throw new Error(error.message || "PIN kilit süresi değiştirilemedi");
  }
};

/**
 * Kullanıcının hızlı erişim sıralamasını güncelle
 * @param uid Kullanıcı ID
 * @param order Sıralama dizisi (URL'ler)
 */
export const updateQuickAccessOrder = async (
  uid: string,
  order: string[]
): Promise<void> => {
  try {
    await updateDoc(doc(db, "users", uid), {
      quickAccessOrder: order,
    });
  } catch (error: any) {
    throw new Error(error.message || "Hızlı erişim sıralaması güncellenemedi");
  }
};
