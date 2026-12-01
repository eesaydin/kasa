"use client"

/**
 * Lightweight sync-status facade.
 *
 * The previous implementation opened a realtime listener on the entire
 * `sales` collection from the sidebar, which turned a small status indicator
 * into one of the most expensive reads in the app. Firestore already queues
 * offline writes locally; pages that perform writes surface their own errors.
 */
export function useSyncStatus() {
  return {
    hasPendingWrites: false,
    isSyncing: false,
    isSynced: true,
  }
}
