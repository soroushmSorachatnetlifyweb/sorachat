import test from 'node:test';
import assert from 'node:assert/strict';
import {usernamesInText} from '../server/mentions.mjs';
import {mentionQuery,insertMention} from '../frontend/src/mentions.cjs';

// Sender-side text matching is intentionally conservative: no email addresses,
// no partial usernames, no duplicate notifications for repeated mentions.
test('canonical group mentions recognize multiple usernames without email/substring spoofing',()=>{
  assert.deepEqual(usernamesInText('سلام @bob.qa و @cara.qa و دوباره @BOB.QA'),['bob.qa','cara.qa']);
  assert.deepEqual(usernamesInText('support@bob.qa @@bob.qa X@bob.qa @bob.qaextra'),['bob.qaextra']);
  assert.deepEqual(usernamesInText('سلام به @bob.qa، چطوری؟'),['bob.qa']);
  assert.deepEqual(usernamesInText('http://a.example/@bob.qa and @abc'),['abc']);
  assert.deepEqual(usernamesInText('@aa @abc! @abc_def'),['abc','abc_def']);
});
test('mention picker uses the caret and supports multiple insertions',()=>{
  const start='سلام @bo، حالت خوبه';
  const first=mentionQuery(start,8);
  assert.equal(first?.query,'bo');
  const inserted=insertMention(start,first,'bob.qa');
  assert.equal(inserted.value,'سلام @bob.qa ، حالت خوبه');
  const second=mentionQuery(inserted.value+' @ca',(inserted.value+' @ca').length);
  assert.equal(second?.query,'ca');
  assert.equal(insertMention(inserted.value+' @ca',second,'cara.qa').value,'سلام @bob.qa ، حالت خوبه @cara.qa ');
  assert.equal(mentionQuery('email@example.com',17),null);
  assert.equal(mentionQuery('no mention',10),null);
});
