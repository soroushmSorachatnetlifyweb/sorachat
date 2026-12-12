import {read,write} from './store.mjs';
import {problem} from './auth.mjs';
async function membership(db,room,user){
  const found=await db.one('SELECT r.kind,u.locked FROM members u JOIN rooms r ON r.id=u.room WHERE u.room=? AND u.person=?',room,user);
  if(!found)problem(404,'missing');
  return found;
}

// Only unique, enabled *current group members* may be mentioned. Literal
// @usernames are canonical and cannot be forged via a client-supplied ID list.
export function usernamesInText(text){
  const found=new Set();
  const value=String(text||'');
  const pattern=/@([a-z0-9][a-z0-9._-]{2,47})/gi;
  let match;
  while((match=pattern.exec(value))!==null){
    const begin=match.index, end=pattern.lastIndex;
    if(begin>0 && /[\p{L}\p{N}_.@-]/u.test(value[begin-1]))continue;
    if(end<value.length && /[\p{L}\p{N}_.-]/u.test(value[end]))continue;
    if(/^(?:https?:\/\/|www\.)/i.test(value.slice(0,begin).split(/\s/u).at(-1)))continue;
    found.add(match[1].toLowerCase());
  }
  return [...found];
}
export async function syncMentions(db,messageId,room,sender,body){
  const kind=await db.one('SELECT kind FROM rooms WHERE id=?',room);
  let people=[];
  if(kind?.kind==='group'){
    const names=usernamesInText(body);
    if(names.length){
      const args=names.map(()=>'?').join(',');
      people=await db.all(`SELECT p.id FROM people p JOIN members u ON u.person=p.id WHERE u.room=? AND p.id<>? AND p.enabled=1 AND LOWER(p.username) IN (${args})`,room,sender,...names);
    }
  }
  const eligible=new Set(people.map(p=>p.id));
  const existing=await db.all('SELECT person FROM message_mentions WHERE msg=?',messageId);
  for(const entry of existing)if(!eligible.has(entry.person))await db.run('DELETE FROM message_mentions WHERE msg=? AND person=?',messageId,entry.person);
  for(const recipient of eligible)await db.run('INSERT INTO message_mentions(msg,person) VALUES(?,?) ON CONFLICT(msg,person) DO NOTHING',messageId,recipient);
  return [...eligible];
}
export async function listMentions(user,room,token=''){
  return read(async db=>{
    const r=await membership(db,room,user);
    if(r.locked&&!await db.one('SELECT room FROM room_unlocks WHERE person=? AND room=? AND session_token=? AND expires>?',user,room,token,Date.now()))problem(423,'locked');
    const where=`m.room=? AND mm.person=? AND mm.seen=0 AND m.deleted=0 AND
      NOT EXISTS(SELECT 1 FROM hidden_messages h WHERE h.msg=m.id AND h.person=mm.person)`;
    const count=(await db.one(`SELECT COUNT(*) AS n FROM message_mentions mm JOIN messages m ON m.id=mm.msg WHERE ${where}`,room,user)).n;
    const items=await db.all(`SELECT m.id,m.seq FROM message_mentions mm JOIN messages m ON m.id=mm.msg WHERE ${where} ORDER BY m.seq ASC LIMIT 100`,room,user);
    return {count,items};
  });
}
export async function seeMention(user,room,message,token=''){
  return write(async db=>{
    const r=await membership(db,room,user);
    if(r.locked&&!await db.one('SELECT room FROM room_unlocks WHERE person=? AND room=? AND session_token=? AND expires>?',user,room,token,Date.now()))problem(423,'locked');
    const visible=await db.one(`SELECT mm.msg FROM message_mentions mm JOIN messages m ON m.id=mm.msg
      WHERE mm.msg=? AND mm.person=? AND m.room=? AND m.deleted=0 AND
      NOT EXISTS(SELECT 1 FROM hidden_messages h WHERE h.msg=m.id AND h.person=mm.person)`,message,user,room);
    if(!visible)problem(404,'missing');
    await db.run('UPDATE message_mentions SET seen=1 WHERE msg=? AND person=?',message,user);
    const count=(await db.one(`SELECT COUNT(*) AS n FROM message_mentions mm JOIN messages m ON m.id=mm.msg
      WHERE mm.person=? AND m.room=? AND mm.seen=0 AND m.deleted=0 AND NOT EXISTS(SELECT 1 FROM hidden_messages h WHERE h.msg=m.id AND h.person=mm.person)`,user,room)).n;
    return {count};
  });
}
