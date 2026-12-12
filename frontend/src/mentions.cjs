// Pure helpers: no DOM dependency, usable in tests and on iOS Safari.
function mentionQuery(text, caret){
  if(!Number.isSafeInteger(caret)||caret<0||caret>text.length)return null;
  const prefix=text.slice(0,caret);
  const match=/(^|[\s([{])@([\p{L}\p{N}._-]{0,47})$/iu.exec(prefix);
  if(!match)return null;
  return {start:caret-match[2].length-1, end:caret, query:match[2].toLowerCase()};
}
function insertMention(text,selection,username){
  if(!selection||!/^[a-z0-9][a-z0-9._-]{2,47}$/i.test(username))return null;
  const inserted='@'+username+' ';
  const value=text.slice(0,selection.start)+inserted+text.slice(selection.end);
  return {value,caret:selection.start+inserted.length};
}
module.exports={mentionQuery,insertMention};
