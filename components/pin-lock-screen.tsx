"use client";

import { useState, useEffect, useCallback, useRef } from "react";
import { useSessionLock } from "@/contexts/session-lock-context";
import { useAuth } from "@/contexts/auth-context";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Loader2, Lock, LogOut, Delete } from "lucide-react";
import { useRouter } from "next/navigation";

export function PinLockScreen() {
  const { isLocked, unlock, failedAttempts, lockoutUntil, isPinEnabled } = useSessionLock();
  const { userProfile, signOut } = useAuth();
  const router = useRouter();
  const [pin, setPin] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState("");
  const [shake, setShake] = useState(false);
  const [countdown, setCountdown] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  // Define handlers BEFORE any conditional returns
  const handleUnlock = useCallback(async (pinToVerify: string) => {
    setIsLoading(true);
    setError("");

    try {
      await unlock(pinToVerify);
      // Başarılı - PIN'i temizle
      setPin("");
    } catch (err: any) {
      setError(err.message || "Hatalı PIN");
      setPin("");
      setShake(true);
      setTimeout(() => setShake(false), 500);
    } finally {
      setIsLoading(false);
    }
  }, [unlock]);

  const handleNumberClick = useCallback((num: string) => {
    if (pin.length < 4 && !isLoading && countdown === 0) {
      const newPin = pin + num;
      setPin(newPin);
      setError("");

      // 4 haneye ulaşınca otomatik unlock dene
      if (newPin.length === 4) {
        handleUnlock(newPin);
      }
    }
  }, [pin, isLoading, countdown, handleUnlock]);

  const handleBackspace = useCallback(() => {
    if (pin.length > 0 && !isLoading) {
      setPin(pin.slice(0, -1));
      setError("");
    }
  }, [pin, isLoading]);

  const handleSignOut = useCallback(async () => {
    try {
      await signOut();
      router.push("/login");
    } catch (error) {
      console.error("Sign out error:", error);
    }
  }, [signOut, router]);

  // Lockout countdown
  useEffect(() => {
    if (!lockoutUntil) {
      setCountdown(0);
      return;
    }

    const interval = setInterval(() => {
      const remaining = Math.ceil((lockoutUntil - Date.now()) / 1000);
      if (remaining <= 0) {
        setCountdown(0);
      } else {
        setCountdown(remaining);
      }
    }, 100);

    return () => clearInterval(interval);
  }, [lockoutUntil]);

  // Keep focus on PIN input when locked
  useEffect(() => {
    if (!isPinEnabled || !isLocked) return;

    const focusInput = () => {
      if (inputRef.current) {
        inputRef.current.focus();
      }
    };

    // Delay slightly to allow the DOM to fully render and transitions to complete
    const timeoutId = setTimeout(focusInput, 100);

    const handleFocusIn = (e: FocusEvent) => {
      // If focus moves to something that is not our input, force it back
      if (e.target !== inputRef.current) {
        const targetElement = e.target as HTMLElement;
        // Allow focus on elements inside the pin-lock card (buttons, logout etc.)
        if (targetElement && !targetElement.closest(".pin-lock-card")) {
          focusInput();
        }
      }
    };

    const handleDocumentClick = (e: MouseEvent) => {
      const target = e.target as HTMLElement;
      // Focus input back if clicked outside buttons/links/inputs
      if (target && !target.closest("button") && !target.closest("a") && !target.closest("input")) {
        focusInput();
      }
    };

    document.addEventListener("focusin", handleFocusIn);
    document.addEventListener("click", handleDocumentClick);

    return () => {
      clearTimeout(timeoutId);
      document.removeEventListener("focusin", handleFocusIn);
      document.removeEventListener("click", handleDocumentClick);
    };
  }, [isLocked, isPinEnabled]);

  // Keyboard support - sadece PIN ekranı aktifken çalışır
  useEffect(() => {
    // PIN ekranı aktif değilse listener ekleme
    if (!isPinEnabled || !isLocked) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      // Ignore if loading or locked out
      if (isLoading || countdown > 0) return;

      // Eğer kullanıcı bir input/textarea içindeyse klavye olayını yakalama
      const target = event.target as HTMLElement;
      if (
        target.tagName === 'INPUT' ||
        target.tagName === 'TEXTAREA' ||
        target.isContentEditable
      ) {
        return;
      }

      // Handle number keys (0-9)
      if (event.key >= '0' && event.key <= '9') {
        event.preventDefault();
        handleNumberClick(event.key);
      }
      // Handle Backspace
      else if (event.key === 'Backspace') {
        event.preventDefault();
        handleBackspace();
      }
      // Handle Enter (submit if 4 digits)
      else if (event.key === 'Enter' && pin.length === 4) {
        event.preventDefault();
        handleUnlock(pin);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [pin, isLoading, countdown, handleNumberClick, handleBackspace, handleUnlock, isPinEnabled, isLocked]);

  // PIN enabled değilse veya locked değilse gösterme
  if (!isPinEnabled || !isLocked) {
    return null;
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-background/80 backdrop-blur-sm p-4">
      <Card className={`pin-lock-card w-full max-w-md p-4 sm:p-6 md:p-8 flex flex-col justify-center gap-4 sm:gap-6 max-h-[95vh] ${shake ? "animate-shake" : ""}`}>
        {/* Hidden Input for capturing all keyboard focus */}
        <input
          ref={inputRef}
          type="text"
          inputMode="numeric"
          pattern="[0-9]*"
          maxLength={4}
          value={pin}
          onChange={(e) => {
            if (isLoading || countdown > 0) return;
            const val = e.target.value.replace(/[^0-9]/g, "").slice(0, 4);
            setPin(val);
            setError("");
            if (val.length === 4) {
              handleUnlock(val);
            }
          }}
          onKeyDown={(e) => {
            if (isLoading || countdown > 0) return;
            if (e.key === "Enter" && pin.length === 4) {
              e.preventDefault();
              handleUnlock(pin);
            }
          }}
          className="absolute opacity-0 pointer-events-none -z-10 w-px h-px overflow-hidden"
          aria-hidden="true"
        />

        {/* Header */}
        <div className="text-center space-y-1 sm:space-y-2 shrink-0">
          <div className="flex justify-center mb-2 sm:mb-4 [@media(max-height:640px)]:hidden">
            <div className="p-3 sm:p-4 rounded-full bg-primary/10">
              <Lock className="w-6 h-6 sm:w-8 sm:h-8 text-primary" />
            </div>
          </div>
          <h2 className="text-xl sm:text-2xl font-bold text-foreground [@media(max-height:640px)]:text-lg">Oturum Kilitli</h2>
          <p className="text-sm sm:text-base text-muted-foreground [@media(max-height:640px)]:text-xs">
            {userProfile?.name || "Kullanıcı"}
          </p>
          <p className="text-xs sm:text-sm text-muted-foreground [@media(max-height:640px)]:hidden">
            Devam etmek için PIN kodunuzu girin
          </p>
        </div>

        {/* PIN Display */}
        <div className="flex justify-center gap-2 sm:gap-3 shrink-0 my-2 [@media(max-height:640px)]:my-0">
          {[0, 1, 2, 3].map((index) => (
            <div
              key={index}
              className={`w-10 h-10 sm:w-12 sm:h-12 rounded-lg border-2 flex items-center justify-center transition-all [@media(max-height:640px)]:w-8 [@media(max-height:640px)]:h-8 ${pin.length > index
                ? "border-primary bg-primary/10"
                : "border-border bg-muted"
                }`}
            >
              {pin.length > index && (
                <div className="w-2.5 h-2.5 sm:w-3 sm:h-3 rounded-full bg-primary" />
              )}
            </div>
          ))}
        </div>

        {/* Error Message */}
        {error && (
          <div className="text-center shrink-0 min-h-[1.5rem]">
            <p className="text-sm text-destructive [@media(max-height:640px)]:text-xs">{error}</p>
            {failedAttempts > 0 && (
              <p className="text-xs text-muted-foreground mt-1">
                {5 - failedAttempts} deneme hakkınız kaldı
              </p>
            )}
          </div>
        )}

        {/* Countdown */}
        {countdown > 0 && (
          <div className="text-center shrink-0">
            <p className="text-sm text-destructive font-semibold">
              {countdown} saniye sonra tekrar deneyebilirsiniz
            </p>
          </div>
        )}

        {/* Numpad */}
        <div className="grid grid-cols-3 gap-2 sm:gap-3">
          {["1", "2", "3", "4", "5", "6", "7", "8", "9"].map((num) => (
            <Button
              key={num}
              onClick={() => handleNumberClick(num)}
              variant="outline"
              size="lg"
              className="text-lg sm:text-xl font-semibold h-12 sm:h-14 [@media(max-height:640px)]:h-10 [@media(max-height:640px)]:text-base touch-manipulation active:scale-95 transition-transform"
              disabled={isLoading || countdown > 0}
            >
              {num}
            </Button>
          ))}
          <div /> {/* Empty space */}
          <Button
            onClick={() => handleNumberClick("0")}
            variant="outline"
            size="lg"
            className="text-lg sm:text-xl font-semibold h-12 sm:h-14 [@media(max-height:640px)]:h-10 [@media(max-height:640px)]:text-base touch-manipulation active:scale-95 transition-transform"
            disabled={isLoading || countdown > 0}
          >
            0
          </Button>
          <Button
            onClick={handleBackspace}
            variant="outline"
            size="lg"
            className="h-12 sm:h-14 [@media(max-height:640px)]:h-10 touch-manipulation active:scale-95 transition-transform"
            disabled={isLoading || pin.length === 0}
          >
            <Delete className="w-5 h-5 [@media(max-height:640px)]:w-4 [@media(max-height:640px)]:h-4" />
          </Button>
        </div>

        {/* Loading State */}
        {isLoading && (
          <div className="flex justify-center shrink-0">
            <Loader2 className="w-6 h-6 animate-spin text-primary" />
          </div>
        )}

        {/* Sign Out Button */}
        <div className="pt-3 sm:pt-4 border-t border-border shrink-0 mt-auto">
          <Button
            onClick={handleSignOut}
            variant="ghost"
            className="w-full h-10 sm:h-11 text-sm sm:text-base touch-manipulation"
            disabled={isLoading}
          >
            <LogOut className="w-4 h-4 mr-2" />
            Farklı Kullanıcı ile Giriş Yap
          </Button>
        </div>
      </Card>

      <style jsx global>{`
        @keyframes shake {
          0%, 100% { transform: translateX(0); }
          10%, 30%, 50%, 70%, 90% { transform: translateX(-10px); }
          20%, 40%, 60%, 80% { transform: translateX(10px); }
        }
        .animate-shake {
          animation: shake 0.5s;
        }
      `}</style>
    </div>
  );
}
