import { useEffect, useRef, useCallback } from 'react';

interface UseInactivityOptions {
  timeout: number; // milliseconds
  onInactive: () => void;
  enabled?: boolean;
}

/**
 * Kullanıcı aktivitesini izler ve belirli süre hareketsiz kalınca callback çalıştırır
 * @param options Timeout süresi ve callback
 */
export function useInactivity({ timeout, onInactive, enabled = true }: UseInactivityOptions) {
  const timeoutRef = useRef<NodeJS.Timeout | null>(null);
  const onInactiveRef = useRef(onInactive);

  // onInactive callback'ini güncelle (her render'da yeni fonksiyon oluşturulmasın)
  useEffect(() => {
    onInactiveRef.current = onInactive;
  }, [onInactive]);

  const resetTimer = useCallback(() => {
    if (!enabled) return;

    // Mevcut timer'ı temizle
    if (timeoutRef.current) {
      clearTimeout(timeoutRef.current);
    }

    // Yeni timer başlat
    timeoutRef.current = setTimeout(() => {
      onInactiveRef.current();
    }, timeout);
  }, [timeout, enabled]);

  useEffect(() => {
    if (!enabled) {
      // Enabled false ise timer'ı temizle
      if (timeoutRef.current) {
        clearTimeout(timeoutRef.current);
        timeoutRef.current = null;
      }
      return;
    }

    // İzlenecek event'ler
    const events = [
      'mousedown',
      'mousemove',
      'keypress',
      'scroll',
      'touchstart',
      'click',
      'keydown',
    ];

    // Event listener olarak resetTimer'ı ekle
    events.forEach((event) => {
      window.addEventListener(event, resetTimer, true);
    });

    // İlk timer'ı başlat
    resetTimer();

    // Cleanup
    return () => {
      events.forEach((event) => {
        window.removeEventListener(event, resetTimer, true);
      });

      if (timeoutRef.current) {
        clearTimeout(timeoutRef.current);
      }
    };
  }, [resetTimer, enabled]);

  // Visibility API - Sayfa gizlendiğinde/göründüğünde kontrol
  useEffect(() => {
    if (!enabled) return;

    const handleVisibilityChange = () => {
      if (document.hidden) {
        // Sayfa gizlendi, timer'ı durdur
        if (timeoutRef.current) {
          clearTimeout(timeoutRef.current);
        }
      } else {
        // Sayfa göründü, timer'ı tekrar başlat
        resetTimer();
      }
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [resetTimer, enabled]);

  return { resetTimer };
}
