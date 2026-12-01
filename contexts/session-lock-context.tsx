"use client";

import React, { createContext, useContext, useEffect, useState, useCallback, useRef } from "react";
import { useAuth } from "./auth-context";
import { useInactivity } from "@/hooks/use-inactivity";
import { verifyPin } from "@/lib/pin-utils";
import { doc, getDoc } from "firebase/firestore";
import { db } from "@/lib/firebase/config";

interface SessionLockContextType {
  isLocked: boolean;
  unlock: (pin: string) => Promise<void>;
  lock: () => void;
  isPinEnabled: boolean;
  pinTimeoutMinutes: number;
  failedAttempts: number;
  lockoutUntil: number | null;
}

const SessionLockContext = createContext<SessionLockContextType | undefined>(undefined);

export const useSessionLock = () => {
  const context = useContext(SessionLockContext);
  if (!context) {
    throw new Error("useSessionLock must be used within SessionLockProvider");
  }
  return context;
};

export const DEFAULT_PIN_TIMEOUT_MINUTES = 3;
export const PIN_TIMEOUT_OPTIONS = [1, 3, 5, 10, 15, 30] as const;

const ACTIVITY_WRITE_THROTTLE = 10 * 1000; // 10 saniye
const MAX_ATTEMPTS = 5;
const LOCKOUT_TIME = 30 * 1000; // 30 saniye
const STORAGE_PREFIX = 'kasa_session_lock';
const LAST_ACTIVITY_STORAGE_NAME = 'last_activity';
const LOCKED_STORAGE_NAME = 'locked';

function getStorageKey(userId: string, name: string) {
  return `${STORAGE_PREFIX}:${userId}:${name}`;
}

function readTimestamp(key: string): number | null {
  try {
    const value = localStorage.getItem(key);
    if (!value) return null;

    const timestamp = Number(value);
    return Number.isFinite(timestamp) && timestamp > 0 ? timestamp : null;
  } catch {
    return null;
  }
}

function writeTimestamp(key: string) {
  try {
    localStorage.setItem(key, Date.now().toString());
  } catch {
    // localStorage erişilemezse güvenli tarafta kalıp tekrar PIN isteriz.
  }
}

function removeStorageKey(key: string) {
  try {
    localStorage.removeItem(key);
  } catch {
    // Sessizce atla.
  }
}

function updateLastActivity(userId: string) {
  writeTimestamp(getStorageKey(userId, LAST_ACTIVITY_STORAGE_NAME));
}

function isInactivityExpired(
  userId: string,
  timeoutMs: number = DEFAULT_PIN_TIMEOUT_MINUTES * 60 * 1000
): boolean {
  const lastActivity = readTimestamp(getStorageKey(userId, LAST_ACTIVITY_STORAGE_NAME));
  if (!lastActivity) return true;

  const now = Date.now();
  if (lastActivity > now + timeoutMs) return true;

  return now - lastActivity >= timeoutMs;
}

function setLockedFlag(userId: string, locked: boolean) {
  const lockedKey = getStorageKey(userId, LOCKED_STORAGE_NAME);

  if (locked) {
    writeTimestamp(lockedKey);
  } else {
    removeStorageKey(lockedKey);
  }
}

function getLockedFlag(userId: string): boolean {
  return readTimestamp(getStorageKey(userId, LOCKED_STORAGE_NAME)) !== null;
}

function clearSessionLockState(userId: string) {
  removeStorageKey(getStorageKey(userId, LAST_ACTIVITY_STORAGE_NAME));
  removeStorageKey(getStorageKey(userId, LOCKED_STORAGE_NAME));
}

export const SessionLockProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user, userProfile, loading: authLoading } = useAuth();
  const [isLocked, setIsLocked] = useState(false);
  const [failedAttempts, setFailedAttempts] = useState(0);
  const [lockoutUntil, setLockoutUntil] = useState<number | null>(null);
  const checkedUserRef = useRef<string | null>(null);
  const previousUserIdRef = useRef<string | null>(null);
  const resetInactivityTimerRef = useRef<(() => void) | null>(null);

  const isPinEnabled = userProfile?.pinEnabled === true;
  const pinTimeoutMinutes = userProfile?.pinTimeout ?? DEFAULT_PIN_TIMEOUT_MINUTES;
  const inactivityTimeoutMs = pinTimeoutMinutes * 60 * 1000;
  const userId = user?.uid ?? null;

  useEffect(() => {
    const previousUserId = previousUserIdRef.current;

    if (previousUserId === userId) return;

    if (previousUserId) {
      clearSessionLockState(previousUserId);
    }

    previousUserIdRef.current = userId;
    checkedUserRef.current = null;
    setIsLocked(false);
    setFailedAttempts(0);
    setLockoutUntil(null);
  }, [userId]);

  // Sayfa ilk yüklendiğinde ya da yeni sekme açıldığında ortak aktivite durumunu kontrol et.
  useEffect(() => {
    if (authLoading || !userId) return;

    if (!isPinEnabled) {
      clearSessionLockState(userId);
      setIsLocked(false);
      checkedUserRef.current = null;
      return;
    }

    if (checkedUserRef.current === userId) return;

    checkedUserRef.current = userId;

    if (getLockedFlag(userId) || isInactivityExpired(userId, inactivityTimeoutMs)) {
      setLockedFlag(userId, true);
      setIsLocked(true);
      return;
    }

    setIsLocked(false);
    updateLastActivity(userId);
  }, [authLoading, isPinEnabled, userId, inactivityTimeoutMs]);

  // Lock fonksiyonu
  const lock = useCallback(() => {
    if (userId) {
      setLockedFlag(userId, true);
    }

    setIsLocked(true);
  }, [userId]);

  // Inactivity tracking (sadece unlock durumdayken ve PIN enabled ise)
  const handleInactive = useCallback(() => {
    if (!isPinEnabled || isLocked || !userId) return;

    if (isInactivityExpired(userId, inactivityTimeoutMs)) {
      lock();
      return;
    }

    resetInactivityTimerRef.current?.();
  }, [isPinEnabled, isLocked, lock, userId, inactivityTimeoutMs]);

  const { resetTimer } = useInactivity({
    timeout: inactivityTimeoutMs,
    onInactive: handleInactive,
    enabled: isPinEnabled && !isLocked,
  });

  useEffect(() => {
    resetInactivityTimerRef.current = resetTimer;
  }, [resetTimer]);

  // Kullanıcı aktifken son aktivite zamanını sekmeler arasında paylaş.
  useEffect(() => {
    if (!isPinEnabled || isLocked || !userId) return;

    const events = [
      'mousedown',
      'mousemove',
      'keypress',
      'scroll',
      'touchstart',
      'click',
      'keydown',
    ];

    let lastUpdate = 0;
    const handleActivity = () => {
      const now = Date.now();
      if (now - lastUpdate < ACTIVITY_WRITE_THROTTLE) return;

      lastUpdate = now;
      updateLastActivity(userId);
    };

    events.forEach((event) => {
      window.addEventListener(event, handleActivity, true);
    });

    updateLastActivity(userId);

    return () => {
      events.forEach((event) => {
        window.removeEventListener(event, handleActivity, true);
      });
    };
  }, [isPinEnabled, isLocked, userId]);

  // Sekmeler arası kilit/unlock ve aktivite senkronizasyonu.
  useEffect(() => {
    if (!isPinEnabled || !userId) return;

    const lockedKey = getStorageKey(userId, LOCKED_STORAGE_NAME);
    const lastActivityKey = getStorageKey(userId, LAST_ACTIVITY_STORAGE_NAME);

    const handleStorageChange = (event: StorageEvent) => {
      if (event.key === lockedKey) {
        if (event.newValue) {
          setIsLocked(true);
          return;
        }

        setIsLocked(false);
        setFailedAttempts(0);
        setLockoutUntil(null);
        resetInactivityTimerRef.current?.();
        return;
      }

      if (event.key === lastActivityKey && event.newValue && !isLocked) {
        resetInactivityTimerRef.current?.();
      }
    };

    window.addEventListener('storage', handleStorageChange);
    return () => window.removeEventListener('storage', handleStorageChange);
  }, [isPinEnabled, isLocked, userId]);

  // Gizli sekme geri geldiğinde arada gerçekten süre dolmuş mu kontrol et.
  useEffect(() => {
    if (!isPinEnabled || isLocked || !userId) return;

    const handleVisible = () => {
      if (document.hidden) return;

      if (isInactivityExpired(userId, inactivityTimeoutMs)) {
        lock();
        return;
      }

      updateLastActivity(userId);
      resetInactivityTimerRef.current?.();
    };

    document.addEventListener('visibilitychange', handleVisible);
    window.addEventListener('focus', handleVisible);

    return () => {
      document.removeEventListener('visibilitychange', handleVisible);
      window.removeEventListener('focus', handleVisible);
    };
  }, [isPinEnabled, isLocked, lock, userId, inactivityTimeoutMs]);

  // Unlock fonksiyonu
  const unlock = useCallback(async (pin: string) => {
    if (!user || !userProfile) {
      throw new Error('Kullanıcı bilgisi bulunamadı');
    }

    // Rate limiting kontrolü
    if (lockoutUntil && Date.now() < lockoutUntil) {
      const remainingSeconds = Math.ceil((lockoutUntil - Date.now()) / 1000);
      throw new Error(`Çok fazla hatalı deneme. ${remainingSeconds} saniye bekleyin.`);
    }

    // Firestore'dan hash'lenmiş PIN'i getir
    const userDoc = await getDoc(doc(db, 'users', user.uid));
    const userData = userDoc.data();

    if (!userData || !userData.pin) {
      throw new Error('PIN ayarlanmamış');
    }

    // PIN'i doğrula
    const isValid = await verifyPin(pin, userData.pin);

    if (!isValid) {
      // Başarısız deneme
      const newFailedAttempts = failedAttempts + 1;
      setFailedAttempts(newFailedAttempts);

      if (newFailedAttempts >= MAX_ATTEMPTS) {
        // Lockout başlat
        const lockoutTime = Date.now() + LOCKOUT_TIME;
        setLockoutUntil(lockoutTime);
        setFailedAttempts(0);
        throw new Error(`Çok fazla hatalı deneme. 30 saniye bekleyin.`);
      }

      throw new Error('Hatalı PIN');
    }

    // Başarılı unlock
    setFailedAttempts(0);
    setLockoutUntil(null);
    updateLastActivity(user.uid);
    setLockedFlag(user.uid, false);
    setIsLocked(false);
  }, [user, userProfile, failedAttempts, lockoutUntil]);

  // Kullanıcı çıkış yaptığında session'ı temizle
  useEffect(() => {
    if (!userId) {
      setIsLocked(false);
      setFailedAttempts(0);
      setLockoutUntil(null);
    }
  }, [userId]);

  const value: SessionLockContextType = {
    isLocked,
    unlock,
    lock,
    isPinEnabled,
    pinTimeoutMinutes,
    failedAttempts,
    lockoutUntil,
  };

  return (
    <SessionLockContext.Provider value={value}>
      {children}
    </SessionLockContext.Provider>
  );
};
