/** Day clock: 0 = sunrise, 0.25 = noon, 0.5 = sunset, 0.75 = midnight. */
export const isNight = (t: number): boolean => t > 0.52 && t < 0.98;
export const MORNING = 0.02;
