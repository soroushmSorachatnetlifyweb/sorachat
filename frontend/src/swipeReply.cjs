// Physical right-swipe gesture, regardless of UI language (LTR or RTL).
// Pure helpers are shared by the UI and regression tests.
const REPLY_SWIPE_THRESHOLD = 62;
const REPLY_SWIPE_MAX = 96;

function replySwipeAxis(dx,dy) {
  if (Math.abs(dy) > 12 && Math.abs(dy) >= Math.abs(dx)) return 'vertical';
  if (dx < -12 && Math.abs(dx) >= Math.abs(dy)) return 'rejected';
  if (dx > 12 && dx > Math.abs(dy) * 1.25) return 'horizontal';
  return 'pending';
}
function replySwipeOffset(dx) {
  return Math.min(REPLY_SWIPE_MAX, Math.max(0, dx));
}
function replySwipeReady(dx,dy) {
  return dx >= REPLY_SWIPE_THRESHOLD && Math.abs(dy) < dx * 0.8;
}

module.exports = {REPLY_SWIPE_THRESHOLD,REPLY_SWIPE_MAX,replySwipeAxis,replySwipeOffset,replySwipeReady};
