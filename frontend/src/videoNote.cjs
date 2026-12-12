// Platform-independent rules for mobile instant video notes.
const HOLD_MS = 370;
const MIN_MS = 420;
const MAX_MS = 45000;
const LOCK_PX = 72;
const CANCEL_PX = 94;
function classifyVideoGesture(dx, dy) {
  if (dy <= -LOCK_PX && Math.abs(dy) >= Math.abs(dx) * .85) return 'lock';
  if (dx <= -CANCEL_PX && Math.abs(dx) >= Math.abs(dy) * 1.1) return 'cancel';
  return 'none';
}
function pickVideoMime(supported) {
  return ['video/mp4;codecs=avc1.42E01E,mp4a.40.2',
    'video/mp4', 'video/webm;codecs=vp8,opus', 'video/webm;codecs=vp9,opus', 'video/webm']
    .find(mime => supported(mime)) || '';
}
function videoNoteFilename(mime, stamp=Date.now()) {
  const kind=String(mime).split(';')[0];
  return `video-note-${stamp}.${kind==='video/mp4'?'mp4':'webm'}`;
}
function maxVideoDuration(uploadBytes, videoRate=340000, audioRate=48000) {
  // Bitrate is advisory; always independently enforce actual blob/chunk bytes.
  const estimate=Math.floor(uploadBytes*.72*8/(videoRate+audioRate)*1000);
  return Math.min(MAX_MS, Math.max(MIN_MS, estimate));
}
module.exports={HOLD_MS,MIN_MS,MAX_MS,LOCK_PX,CANCEL_PX,classifyVideoGesture,pickVideoMime,videoNoteFilename,maxVideoDuration};
