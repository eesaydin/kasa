"use client";

import React, { createContext, useContext, useEffect, useState } from "react";
import { User } from "firebase/auth";
import {
  onAuthStateChange,
  getUserProfile,
  signOut,
  setUserPin,
  setPinEnabled,
  setPinTimeout,
  updateQuickAccessOrder as updateQuickAccessOrderFn,
} from "@/lib/firebase/auth";
import { AppUser } from "@/lib/firebase/auth";

interface AuthContextType {
  user: User | null;
  userProfile: AppUser | null;
  loading: boolean;
  signOut: () => Promise<void>;
  updatePin: (pin: string, enabled?: boolean) => Promise<void>;
  togglePinEnabled: (enabled: boolean) => Promise<void>;
  updatePinTimeout: (minutes: number) => Promise<void>;
  refreshUserProfile: () => Promise<void>;
  updateQuickAccessOrder: (order: string[]) => Promise<void>;
}

const AuthContext = createContext<AuthContextType>({
  user: null,
  userProfile: null,
  loading: true,
  signOut: async () => { },
  updatePin: async () => { },
  togglePinEnabled: async () => { },
  updatePinTimeout: async () => { },
  refreshUserProfile: async () => { },
  updateQuickAccessOrder: async () => { },
});

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error("useAuth must be used within AuthProvider");
  }
  return context;
};

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(null);
  const [userProfile, setUserProfile] = useState<AppUser | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const unsubscribe = onAuthStateChange(async (firebaseUser) => {
      setUser(firebaseUser);

      if (firebaseUser) {
        // Firestore'dan kullanıcı profil bilgilerini getir
        const profile = await getUserProfile(firebaseUser.uid);
        setUserProfile(profile);
      } else {
        setUserProfile(null);
      }

      setLoading(false);
    });

    return () => unsubscribe();
  }, []);

  const handleSignOut = async () => {
    try {
      await signOut();
      setUser(null);
      setUserProfile(null);
    } catch (error) {
      console.error("Sign out error:", error);
      throw error;
    }
  };

  const refreshProfile = async () => {
    if (user) {
      const profile = await getUserProfile(user.uid);
      setUserProfile(profile);
    }
  };

  const handleUpdatePin = async (pin: string, enabled: boolean = true) => {
    if (!user) {
      throw new Error("Kullanıcı oturumu bulunamadı");
    }

    try {
      await setUserPin(user.uid, pin, enabled);
      // Profili yenile
      await refreshProfile();
    } catch (error) {
      console.error("PIN güncelleme hatası:", error);
      throw error;
    }
  };

  const handleTogglePinEnabled = async (enabled: boolean) => {
    if (!user) {
      throw new Error("Kullanıcı oturumu bulunamadı");
    }

    try {
      await setPinEnabled(user.uid, enabled);
      // Profili yenile
      await refreshProfile();
    } catch (error) {
      console.error("PIN durumu değiştirme hatası:", error);
      throw error;
    }
  };

  const handleUpdatePinTimeout = async (minutes: number) => {
    if (!user) {
      throw new Error("Kullanıcı oturumu bulunamadı");
    }

    try {
      await setPinTimeout(user.uid, minutes);
      // Profili yenile
      await refreshProfile();
    } catch (error) {
      console.error("PIN süresi güncelleme hatası:", error);
      throw error;
    }
  };

  const handleUpdateQuickAccessOrder = async (order: string[]) => {
    if (!user) {
      throw new Error("Kullanıcı oturumu bulunamadı");
    }

    try {
      await updateQuickAccessOrderFn(user.uid, order);
      // Profili yenile
      await refreshProfile();
    } catch (error) {
      console.error("Hızlı erişim sıralaması güncelleme hatası:", error);
      throw error;
    }
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        userProfile,
        loading,
        signOut: handleSignOut,
        updatePin: handleUpdatePin,
        togglePinEnabled: handleTogglePinEnabled,
        updatePinTimeout: handleUpdatePinTimeout,
        refreshUserProfile: refreshProfile,
        updateQuickAccessOrder: handleUpdateQuickAccessOrder,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};
