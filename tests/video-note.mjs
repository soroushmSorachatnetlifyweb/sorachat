import test from 'node:test';
import assert from 'node:assert/strict';
import pkg from '../frontend/src/videoNote.cjs';
const {classifyVideoGesture,pickVideoMime,videoNoteFilename,maxVideoDuration,HOLD_MS,MIN_MS}=pkg;
test('short camera tap threshold precedes video hold',()=>{assert.ok(HOLD_MS>=300&&HOLD_MS<MIN_MS);});
test('vertical upward gesture locks regardless of RTL',()=>{assert.equal(classifyVideoGesture(0,-80),'lock');assert.equal(classifyVideoGesture(15,-90),'lock');assert.equal(classifyVideoGesture(110,0),'none');});
test('left swipe cancels but upward and right gestures do not',()=>{assert.equal(classifyVideoGesture(-100,8),'cancel');assert.equal(classifyVideoGesture(-100,-160),'lock');assert.equal(classifyVideoGesture(100,0),'none');});
test('small movement leaves video recording unchanged',()=>{assert.equal(classifyVideoGesture(12,-13),'none');});
test('MIME preference chooses Safari MP4 when supported',()=>{assert.equal(pickVideoMime(m=>m==='video/mp4'),'video/mp4');assert.equal(pickVideoMime(()=>false),'');});
test('MIME preference chooses Chromium WebM and file names',()=>{assert.equal(pickVideoMime(m=>m==='video/webm'),'video/webm');assert.equal(videoNoteFilename('video/mp4',123),'video-note-123.mp4');assert.equal(videoNoteFilename('video/webm',123),'video-note-123.webm');});
test('recording duration respects byte budget',()=>{assert.ok(maxVideoDuration(3*1024*1024)<45001);assert.ok(maxVideoDuration(100*1024*1024)<=45000);});

test('native iPhone QuickTime fallback is stored as video, not document',async()=>{
  const {binaryFile}=await import('../server/messaging.mjs');
  const buf=Buffer.from('video-test-payload');
  const file=binaryFile({name:'clip.mov',type:'video/quicktime',data:buf.toString('base64')},1024);
  assert.equal(file.mime,'video/quicktime');
  assert.equal(file.size,buf.length);
});
