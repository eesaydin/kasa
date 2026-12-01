/**
 * Date utility functions for consistent date handling across the application
 */

/**
 * Returns a new Date object set to the start of the day (00:00:00.000)
 * @param date - The date to adjust
 * @returns A new Date object at the start of the day
 */
export function getStartOfDay(date: Date): Date {
  const startOfDay = new Date(date)
  startOfDay.setHours(0, 0, 0, 0)
  return startOfDay
}

/**
 * Returns a new Date object set to the end of the day (23:59:59.999)
 * @param date - The date to adjust
 * @returns A new Date object at the end of the day
 */
export function getEndOfDay(date: Date): Date {
  const endOfDay = new Date(date)
  endOfDay.setHours(23, 59, 59, 999)
  return endOfDay
}
