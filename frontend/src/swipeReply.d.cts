export const REPLY_SWIPE_THRESHOLD: number;
export const REPLY_SWIPE_MAX: number;
export function replySwipeAxis(dx: number, dy: number): 'vertical' | 'rejected' | 'horizontal' | 'pending';
export function replySwipeOffset(dx: number): number;
export function replySwipeReady(dx: number, dy: number): boolean;
