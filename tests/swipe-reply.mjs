import test from 'node:test';
import assert from 'node:assert/strict';
import swipe from '../frontend/src/swipeReply.cjs';
const {replySwipeAxis,replySwipeOffset,replySwipeReady,REPLY_SWIPE_THRESHOLD}=swipe;

test('physical right swipe activates independent of RTL',()=>{
  assert.equal(replySwipeAxis(80,4),'horizontal');
  assert.equal(replySwipeReady(80,4),true);
  assert.equal(replySwipeReady(REPLY_SWIPE_THRESHOLD,0),true);
});
test('vertical scrolling, left swipes and slight jitter do not activate',()=>{
  assert.equal(replySwipeAxis(4,70),'vertical');
  assert.equal(replySwipeAxis(-70,4),'rejected');
  assert.equal(replySwipeAxis(5,3),'pending');
  assert.equal(replySwipeReady(45,0),false);
  assert.equal(replySwipeReady(80,100),false);
});
test('bubble displacement is limited to 96px',()=>{
  assert.equal(replySwipeOffset(-10),0);
  assert.equal(replySwipeOffset(40),40);
  assert.equal(replySwipeOffset(300),96);
});
