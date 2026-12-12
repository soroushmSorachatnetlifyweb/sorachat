import React,{useEffect,useLayoutEffect,useRef,useState} from 'react';
import {AlertCircle,ArrowDown,ArrowDownToLine,ArrowLeft,ArrowUp,Ban,Camera,Check,CheckCheck,ChevronLeft,Clock3,Copy,Ellipsis,FileText,Forward,Image as ImageIcon,LockKeyhole,Mic,Pause,Play,Paperclip,Phone,Plus,Reply,Search,Send,Smile,Square,Star,Trash2,Video,X} from 'lucide-react';
import {api,encodeFile,errorText} from './api';
import {t,count,clock,day} from './lang';
import {Avatar,Empty,IconButton,RoomAvatar,roomName,roomPerson,useApp,isMobile,mobileLayoutQuery} from './common';
import {resizeMessageComposer} from './composer';
import {VideoNoteCapture} from './VideoNoteCapture';
import {replySwipeAxis,replySwipeOffset,replySwipeReady} from './swipeReply.cjs';
import {mentionQuery,insertMention} from './mentions.cjs';
import {LiveVoiceWaveform,VoicePlayer,unlockVoiceFeedback,voiceFeedback,voiceEngine} from './voice';
import {makeVoiceQueue} from './voiceQueue';
import {PhotoViewer} from './PhotoViewer';
import {presenceText,memberJoinText} from './presence';
import type {Message,Room} from './model';
export const reactionSet=['👍','❤️','😂','😮','😢','🙏','🎉','🔥','👏','💚'];
export const messageLabel=(m:Pick<Message,'body'|'deleted'|'file'>)=>m.deleted?t('This message was deleted'):m.body||(m.file?t(m.file.type.startsWith('image/')?'Photo':m.file.type.startsWith('audio/')?'Voice message':m.file.type.startsWith('video/')?'Video':'Document'):'');
export function LinkedText({text,room}:{text:string;room?:Room}){
  const {data}=useApp();
  const usernames=new Set((room?.members||[]).map(id=>data.people.find(p=>p.id===id)?.username.toLowerCase()).filter(Boolean));
  let offset=0;
  return <>{text.split(/(https?:\/\/[^\s<>]+|@[a-z0-9][a-z0-9._-]{2,47})/gi).map((part,i)=>{
    const begin=offset;offset+=part.length;
    if(/^https?:\/\//i.test(part))return <a key={i} href={part} target="_blank" rel="noopener noreferrer">{part}</a>;
    if(part.startsWith('@')&&usernames.has(part.slice(1).toLowerCase())&&
       (begin===0||!/[\p{L}\p{N}_.@-]/u.test(text[begin-1]))&&
       (offset===text.length||!/[\p{L}\p{N}_.-]/u.test(text[offset])))
       return <span key={i} className="sora-inline-mention" dir="ltr">{part}</span>;
    return <React.Fragment key={i}>{part}</React.Fragment>;
  })}</>;
}
export function MediaFile({file,messageId,onPhotoOpen}:{file:NonNullable<Message['file']>;messageId?:string;onPhotoOpen?:(id:string)=>void}){
  const [standalone,setStandalone]=useState(false);
  const url='/api/files/'+file.id;
  if(file.type.startsWith('image/'))return <><button type="button" className="media-image" aria-label={t('Open photo')} title={t('Open photo')} onClick={()=>onPhotoOpen?onPhotoOpen(file.id):setStandalone(true)}><img src={url} alt={file.name} loading="lazy"/></button>{standalone&&<PhotoViewer photos={[{id:file.id,file}]} initialId={file.id} close={()=>setStandalone(false)}/>}</>;
  if(file.type.startsWith('video/'))return <video className={/^video-note-/i.test(file.name)?'media-video sora-video-note-message':'media-video'} controls playsInline preload="metadata" src={url}/>;
  if(file.type.startsWith('audio/'))return /^voice-/i.test(file.name)?<VoicePlayer file={file} messageId={messageId}/>:<audio className="media-audio" controls preload="metadata" src={url}/>;
  return <a className="doc-file" href={url} download={file.name}><FileText size={28}/><span><b>{file.name}</b><small>{count(Math.ceil(file.size/1024))} KB</small></span><ArrowDownToLine size={17}/></a>;
}
function Bubble({m,group,open,onPhotoOpen,onSwipeReply,canReply,delivery}:{m:Message;group:boolean;open:()=>void;onPhotoOpen:(id:string)=>void;onSwipeReply:()=>void;canReply:boolean;delivery?:'sending'|'sent'|'failed'}){
  const {data}=useApp(),mine=m.sender===data.me.id, timer=useRef<ReturnType<typeof setTimeout>|undefined>(undefined),longPressed=useRef(false),[pressing,setPressing]=useState(false);
  const [swipeX,setSwipeX]=useState(0),[isSwiping,setIsSwiping]=useState(false);
  const swipe=useRef<{id:number;x:number;y:number;axis:'pending'|'horizontal'|'vertical'|'rejected';dx:number;dy:number}|null>(null);
  const suppressClick=useRef(false);
  const swipeAllowed=canReply&&!m.system&&!m.deleted&&!delivery;
  useEffect(()=>()=>clearTimeout(timer.current),[]);
  function stopSwipe(){swipe.current=null;setIsSwiping(false);setSwipeX(0);setPressing(false);clearTimeout(timer.current);}
  function pointerDown(e:React.PointerEvent<HTMLElement>){
    if(e.pointerType!=='touch'&&e.pointerType!=='pen')return;
    if(!e.isPrimary){stopSwipe();return;}
    // Do not steal media controls, links, reactions or the options button.
    if((e.target as HTMLElement).closest('a,video,audio,input,textarea,select,button:not(.media-image)'))return;
    suppressClick.current=false;longPressed.current=false;
    swipe.current={id:e.pointerId,x:e.clientX,y:e.clientY,axis:'pending',dx:0,dy:0};
    setPressing(true);
    clearTimeout(timer.current);
    timer.current=setTimeout(()=>{
      if(swipe.current?.id!==e.pointerId||swipe.current.axis!=='pending')return;
      swipe.current=null;longPressed.current=true;
      navigator.vibrate?.(8);open();setPressing(false);
    },460);
  }
  function pointerMove(e:React.PointerEvent<HTMLElement>){
    const g=swipe.current;
    if(!g||g.id!==e.pointerId)return;
    g.dx=e.clientX-g.x;g.dy=e.clientY-g.y;
    if(Math.hypot(g.dx,g.dy)>9){clearTimeout(timer.current);setPressing(false);}
    if(g.axis==='pending')g.axis=replySwipeAxis(g.dx,g.dy);
    if(g.axis==='vertical'||g.axis==='rejected'){stopSwipe();return;}
    if(g.axis!=='horizontal'||!swipeAllowed)return;
    if(!isSwiping){setIsSwiping(true);try{e.currentTarget.setPointerCapture(e.pointerId);}catch{}}
    setSwipeX(replySwipeOffset(g.dx));
  }
  function pointerUp(e:React.PointerEvent<HTMLElement>){
    const g=swipe.current;
    if(!g||g.id!==e.pointerId){setPressing(false);clearTimeout(timer.current);return;}
    const ready=swipeAllowed&&g.axis==='horizontal'&&replySwipeReady(g.dx,g.dy);
    if(g.axis==='horizontal'){
      suppressClick.current=true;longPressed.current=true;
    }
    stopSwipe();
    if(ready){navigator.vibrate?.(12);onSwipeReply();}
  }
  function pointerCancel(){stopSwipe();}
  const recipients=data.rooms.find(r=>r.id===m.room)?.members.filter(id=>id!==m.sender)||[];
  const readAll=recipients.every(id=>m.readBy.includes(id)), deliveredAll=recipients.every(id=>m.deliveredTo.includes(id));
  const name=(id:string)=>data.people.find(p=>p.id===id)?.name||'';
  if(m.system)return <div className="system-line"><span>{memberJoinText(name(m.sender),data.rooms.find(r=>r.id===m.room)?.title||t('the group'))}</span></div>;
  return <div className={'msg-line '+(mine?'mine':'theirs')}><div className="sora-swipe-shell">
    {swipeAllowed&&<span className={'sora-swipe-reply-indicator'+(replySwipeReady(swipeX,0)?' is-ready':'')} style={{opacity:isSwiping?Math.min(1,swipeX/45):0}} aria-hidden="true"><Reply size={19} strokeWidth={2.2}/></span>}
    <article className={'bubble '+(m.file?'has-file ':'')+(pressing?'pressing ':'')+(isSwiping?'sora-swiping':'sora-swipe-settle')} style={{transform:swipeX?`translate3d(${swipeX}px,0,0)`:undefined}} data-message-id={m.id} data-message-seq={m.seq} tabIndex={0}
      onContextMenu={e=>{e.preventDefault();if(!isSwiping)open();}} onDragStart={e=>e.preventDefault()}
      onPointerDown={pointerDown} onPointerMove={pointerMove} onPointerUp={pointerUp} onPointerCancel={pointerCancel}
      onClickCapture={e=>{if(suppressClick.current){e.preventDefault();e.stopPropagation();suppressClick.current=false;}}}
      onKeyDown={e=>{if(e.key==='ContextMenu'||e.shiftKey&&e.key==='F10'){e.preventDefault();open();}}}>
    {group&&!mine&&<b className="sender-name">{name(m.sender)}</b>}
    {m.forwarded&&!m.deleted&&<small className="forwarded"><Forward size={13}/>{t('Forwarded')}</small>}
    {m.quote&&!m.deleted&&<blockquote><b>{name(m.quote.sender)}</b><span dir="auto">{m.quote.deleted?t('This message was deleted'):m.quote.body||t('Document')}</span></blockquote>}
    {m.file&&<MediaFile file={m.file} messageId={m.id} onPhotoOpen={id=>{if(longPressed.current){longPressed.current=false;return;}onPhotoOpen(id);}}/>}
    {m.deleted?<i className="deleted"><Ban size={15}/>{t('This message was deleted')}</i>:m.body&&<span className="bubble-body" dir="auto"><LinkedText text={m.body} room={data.rooms.find(r=>r.id===m.room)}/></span>}
    <span className="msg-meta">{m.starred&&<Star size={11} fill="currentColor"/>}{m.edited&&!m.deleted&&t('Edited')+' '}{clock(m.created)}{mine&&(delivery==='sending'?<Clock3 size={14}/>:delivery==='failed'?<AlertCircle size={14}/>:delivery==='sent'?<Check size={14}/>:deliveredAll||readAll?<CheckCheck className={readAll?'read':''} size={16}/>:<Check size={14}/>)}</span>
    {m.reactions.length>0&&<button className="reactions" onClick={open} aria-label={t('Reactions')}>{[...new Set(m.reactions.map(x=>x.emoji))].join(' ')}{m.reactions.length>1&&' '+count(m.reactions.length)}</button>}
    {!m.deleted&&<button className="bubble-more" aria-label={t('Options')} onClick={open}><Ellipsis size={15}/></button>}
    </article></div></div>;
}
export function Thread({room,back,quoted}:{room:Room;back:()=>void;quoted:Message|null}){
  const {data,revision,refresh,run,dialog,say,connected,startCall}=useApp(), [items,setItems]=useState<Message[]>([]),[more,setMore]=useState(false),[busy,setBusy]=useState(false);
  const [draft,setDraft]=useState(''),[mentionChoice,setMentionChoice]=useState(0),[mentionSearch,setMentionSearch]=useState<ReturnType<typeof mentionQuery>>(null),[quote,setQuote]=useState<Message|null>(null),[pop,setPop]=useState(''),[search,setSearch]=useState(false),[needle,setNeedle]=useState(''),[typing,setTyping]=useState('');
  const [voicePhase,setVoicePhase]=useState<'idle'|'requesting'|'recording'>('idle');
  const [voiceLocked,setVoiceLocked]=useState(false),[voicePaused,setVoicePaused]=useState(false);
  const [voiceStream,setVoiceStream]=useState<MediaStream|null>(null);
  const [seconds,setSeconds]=useState(0),[presenceNow,setPresenceNow]=useState(Date.now());
  const recording=voicePhase!=='idle';
  useEffect(()=>{const timer=setInterval(()=>setPresenceNow(Date.now()),30000);return()=>clearInterval(timer);},[]);
  const active=useRef(true),bottom=useRef<HTMLDivElement>(null),list=useRef<HTMLDivElement>(null),flow=useRef<HTMLDivElement>(null),input=useRef<HTMLTextAreaElement>(null),uploadRef=useRef<HTMLInputElement>(null);
  const near=useRef(true),lastType=useRef(0),wasRead=useRef(0),oldest=useRef(0),loadId=useRef(0);
  const positioned=useRef(false),smoothJump=useRef(false),prepend=useRef<{top:number;height:number}|null>(null);
  const [historyReady,setHistoryReady]=useState(false),[showJump,setShowJump]=useState(false),[moreNewer,setMoreNewer]=useState(false);
  const initialUnread=useRef(room.kind==='group'?(room.first_unread_seq||0):0);
  const windowFrom=useRef(initialUnread.current);
  const pendingMention=useRef<string|null>(null);
  const [mentionCount,setMentionCount]=useState(room.mentions_unseen||0);
  useEffect(()=>setMentionCount(room.mentions_unseen||0),[room.mentions_unseen,room.id]);
  const [openedPhoto,setOpenedPhoto]=useState<string|null>(null);
  const recorder=useRef<MediaRecorder|null>(null),stream=useRef<MediaStream|null>(null),cancelRec=useRef(false);
  const voicePhaseRef=useRef<'idle'|'requesting'|'recording'>('idle');
  const voiceLockedRef=useRef(false),voicePausedRef=useRef(false),voiceRequest=useRef(0);
  const voiceGesture=useRef<{id:number;x:number;y:number;at:number;locked:boolean;cancelled:boolean}|null>(null);
  const voiceElapsed=useRef(0),voiceStartedAt=useRef(0);
  // The text field grows with wrapped lines, shrinking again after deletes/sends.
  // A layout effect keeps the caret and footer in their correct positions before paint.
  useLayoutEffect(()=>{if(input.current)resizeMessageComposer(input.current);},[draft,recording,room.id]);
  useEffect(()=>{
    const field=input.current;
    if(!field)return;
    let frame=0,previousWidth=field.clientWidth;
    const schedule=()=>{cancelAnimationFrame(frame);frame=requestAnimationFrame(()=>resizeMessageComposer(field));};
    const viewport=window.matchMedia(mobileLayoutQuery);
    const observer=typeof ResizeObserver==='undefined'?null:new ResizeObserver(()=>{
      const width=field.clientWidth;
      if(width!==previousWidth){previousWidth=width;schedule();}
    });
    if(field.parentElement)observer?.observe(field.parentElement);
    viewport.addEventListener('change',schedule);
    window.addEventListener('resize',schedule);
    return()=>{cancelAnimationFrame(frame);observer?.disconnect();viewport.removeEventListener('change',schedule);window.removeEventListener('resize',schedule);};
  },[room.id,recording]);

  const writable=room.kind!=='channel'||room.owner===data.me.id, peer=roomPerson(data,room);
  type Outgoing={client:string;message:Message;status:'sending'|'sent'|'failed';text:string;originalQuote:Message|null;file?:Blob;name:string};
  const [outbox,setOutbox]=useState<Outgoing[]>([]);
  const sendingRef=useRef(false);
  const displayItems=[...items,...outbox.filter(p=>!items.some(m=>m.id===p.message.id)).map(p=>p.message)];
  // The sequence contains EVERY visible message, including non-audio posts.
  // Auto-advance only when the very next post is also a voice message.
  useEffect(()=>{voiceEngine.updateSequence(room.id,makeVoiceQueue(displayItems,room.id),!needle);},[room.id,items,outbox,needle]);
  useEffect(()=>()=>voiceEngine.leaveRoom(room.id),[room.id]);
  const visiblePhotos=displayItems.filter(m=>!m.deleted&&!m.system&&m.file?.type.startsWith('image/')).map(m=>({id:m.file!.id,file:m.file!,sender:data.people.find(p=>p.id===m.sender)?.name||data.me.name,senderId:m.sender,created:m.created,message:m}));
  useEffect(()=>{setOutbox(prev=>{const next=prev.filter(p=>!items.some(m=>m.id===p.message.id));return next.length===prev.length?prev:next;});},[items,outbox]);
  // Keep the viewport at the last message until the user deliberately scrolls up.
  // Images, video metadata, keyboard opening and orientation changes can all
  // change layout *after* the messages have first been rendered.
  function snapToLatest(){
    const scroller=list.current;
    if(!scroller)return;
    scroller.scrollTop=scroller.scrollHeight;
    near.current=true;
    setShowJump(false);
  }
  useLayoutEffect(()=>{
    const scroller=list.current;
    if(!historyReady||!scroller)return;
    if(prepend.current){
      // Loading older messages must not move the message the user was reading.
      const previous=prepend.current;
      prepend.current=null;
      scroller.scrollTop=previous.top+scroller.scrollHeight-previous.height;
      return;
    }
    if(pendingMention.current){
      const id=pendingMention.current;
      const node=Array.from(flow.current?.querySelectorAll<HTMLElement>('[data-message-id]')||[]).find(el=>el.dataset.messageId===id);
      if(node){
        pendingMention.current=null;near.current=false;setShowJump(true);
        node.scrollIntoView({block:'center',behavior:'auto'});
        node.classList.add('sora-mention-focus');setTimeout(()=>node.classList.remove('sora-mention-focus'),1800);
        void api<{count:number}>('/mentions/seen',{room:room.id,message:id}).then(result=>{if(active.current){setMentionCount(result.count);void refresh();}}).catch(e=>say(errorText((e as Error).message)));
      }
      return;
    }
    if(!positioned.current){
      positioned.current=true;
      if(initialUnread.current){
        const node=Array.from(flow.current?.querySelectorAll<HTMLElement>('[data-message-seq]')||[]).find(el=>Number(el.dataset.messageSeq)===initialUnread.current);
        if(node){near.current=false;setShowJump(true);node.scrollIntoView({block:'start',behavior:'auto'});}
        else snapToLatest();
      }else snapToLatest();
    }else if(near.current&&!moreNewer&&!smoothJump.current){
      snapToLatest();
    }
  },[historyReady,items,outbox,quote,recording,search,moreNewer]);
  useEffect(()=>{
    const scroller=list.current,content=flow.current;
    if(!historyReady||!scroller||!content)return;
    let frame=0;
    const keepPinned=()=>{
      if(!positioned.current||prepend.current||moreNewer||(!near.current&&!smoothJump.current))return;
      cancelAnimationFrame(frame);
      frame=requestAnimationFrame(()=>{
        if(prepend.current)return;
        if(smoothJump.current){
          // Retarget an in-flight animation if a late image changes the bottom.
          scroller.scrollTo({top:scroller.scrollHeight,behavior:'smooth'});
        }else if(near.current)snapToLatest();
      });
    };
    const observer=typeof ResizeObserver==='undefined'?null:new ResizeObserver(keepPinned);
    // Observe the actual message content, not merely the scroll viewport.
    observer?.observe(content);
    observer?.observe(scroller);
    const viewport=window.visualViewport;
    viewport?.addEventListener('resize',keepPinned);
    window.addEventListener('resize',keepPinned);
    return()=>{
      cancelAnimationFrame(frame);
      observer?.disconnect();
      viewport?.removeEventListener('resize',keepPinned);
      window.removeEventListener('resize',keepPinned);
    };
  },[historyReady,room.id,moreNewer]);
  function onTimelineScroll(){
    const scroller=list.current;
    if(!scroller||!positioned.current||prepend.current)return;
    const distance=Math.max(0,scroller.scrollHeight-scroller.clientHeight-scroller.scrollTop);
    if(smoothJump.current){
      // Native smooth scrolling emits intermediate scroll events far from bottom.
      // They must not be interpreted as a manual scroll away from the latest.
      if(distance<=24){
        smoothJump.current=false;
        near.current=true;
        setShowJump(false);
        window.dispatchEvent(new Event('sora-room-open'));
      }
      return;
    }
    const previouslyNear=near.current;
    near.current=distance<100&&!moreNewer;
    setShowJump(distance>140||moreNewer);
    if(!previouslyNear&&near.current)window.dispatchEvent(new Event('sora-room-open'));
  }
  async function jumpToLatest(){
    if(moreNewer){
      try{
        const page=await api<{items:Message[];more:boolean;moreNewer:boolean}>('/messages?room='+room.id);
        windowFrom.current=0;initialUnread.current=0;
        near.current=true;positioned.current=true;
        setItems(page.items);setMore(page.more);setMoreNewer(false);
        requestAnimationFrame(()=>snapToLatest());
      }catch(e){say(errorText((e as Error).message));}
      return;
    }
    const scroller=list.current;
    if(!scroller)return;
    const reduceMotion=window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    near.current=reduceMotion; // A smooth trip is not 'read at bottom' until arrival.
    setShowJump(false);
    smoothJump.current=!reduceMotion;
    scroller.scrollTo({top:scroller.scrollHeight,behavior:reduceMotion?'auto':'smooth'});
    if(reduceMotion)window.dispatchEvent(new Event('sora-room-open'));
  }
  useEffect(()=>{
    active.current=true;
    return()=>{
      active.current=false;
      ++voiceRequest.current; // Invalidate a pending microphone permission request.
      cancelRec.current=true;
      if(recorder.current&&recorder.current.state!=='inactive')recorder.current.stop();
      stream.current?.getTracks().forEach(x=>x.stop());
    };
  },[]);
  useEffect(()=>{
    let stopped=false;const request=++loadId.current;
    // Preserve the initial unread window; avoid unexpectedly jumping to the
    // latest page when WebSocket revisions arrive while reading older posts.
    if(positioned.current&&windowFrom.current&&!needle){
      // When the unread window catches up with the live end, append new posts
      // without replacing the user's scroll position or discarding older pages.
      if(moreNewer)return;
      let stopped=false;
      const latestSeq=items.at(-1)?.seq||windowFrom.current-1;
      api<{items:Message[];moreNewer:boolean}>('/messages?room='+room.id+'&from='+(latestSeq+1)).then(page=>{
        if(stopped||!active.current)return;
        if(page.items.length)setItems(prev=>[...prev,...page.items.filter(m=>!prev.some(p=>p.id===m.id))]);
        if(page.moreNewer)setMoreNewer(true);
      }).catch(e=>{if(!stopped)say(errorText((e as Error).message));});
      return()=>{stopped=true;};
    }
    const endpoint='/messages?room='+room.id+(needle?'&search='+encodeURIComponent(needle):windowFrom.current?'&from='+windowFrom.current:'');
    async function reload(){
      let page=await api<{items:Message[];more:boolean;moreNewer:boolean}>(endpoint), rows=page.items;
      const floor=oldest.current;
      while(!stopped && !needle && floor && page.more && rows[0]?.seq>floor){
        page=await api(endpoint+'&before='+rows[0].seq);
        rows=[...page.items,...rows];
      }
      if(!stopped && request===loadId.current){setItems(rows);setMore(page.more);setMoreNewer(!!page.moreNewer);setHistoryReady(true);}
    }
    reload().catch(e=>{if(!stopped)say(errorText(e.message));});
    return()=>{stopped=true;};
  },[room.id,revision,needle]);
  useEffect(()=>{if(quoted?.room===room.id){setQuote(quoted);input.current?.focus();}},[quoted,room.id]);
  // Navigate from the All media dialog to the exact message, including a photo
  // that was not in the last page of the conversation history.
  useEffect(()=>{
    if(!historyReady||busy||needle)return;
    let target:{room:string;id:string;seq:number}|null=null;
    try{const raw=sessionStorage.getItem('sora-photo-focus');if(raw)target=JSON.parse(raw);}catch{}
    if(!target||target.room!==room.id)return;
    const found=items.some(m=>m.id===target!.id);
    if(found){
      try{sessionStorage.removeItem('sora-photo-focus');}catch{}
      requestAnimationFrame(()=>{
        const node=Array.from(flow.current?.querySelectorAll<HTMLElement>('[data-message-id]')||[]).find(el=>el.dataset.messageId===target!.id);
        if(!node)return;
        near.current=false;node.scrollIntoView({block:'center',behavior:window.matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth'});
        node.classList.add('sora-photo-message-highlight');window.setTimeout(()=>node.classList.remove('sora-photo-message-highlight'),1900);
      });
    }else if(more&&items[0]&&items[0].seq>target.seq){void older().catch(()=>{try{sessionStorage.removeItem('sora-photo-focus');}catch{}});}
    else{try{sessionStorage.removeItem('sora-photo-focus');}catch{}}
  },[room.id,items,historyReady,more,busy,needle]);

  useEffect(()=>{
    const focus=(event:Event)=>{
      const target=(event as CustomEvent<{room:string;id:string}>).detail;
      if(!historyReady||room.kind!=='group'||target?.room!==room.id||typeof target?.id!=='string')return;
      try{sessionStorage.removeItem('sora-mention-focus');}catch{}
      void jumpToMention(target.id);
    };
    window.addEventListener('sora-focus-mention',focus);
    return()=>window.removeEventListener('sora-focus-mention',focus);
  },[historyReady,room.id]);
  useEffect(()=>{
    if(!historyReady||room.kind!=='group')return;
    let target:{room:string;id:string}|null=null;
    try{const raw=sessionStorage.getItem('sora-mention-focus');if(raw)target=JSON.parse(raw);}catch{}
    if(!target||target.room!==room.id)return;
    try{sessionStorage.removeItem('sora-mention-focus');}catch{}
    void jumpToMention(target.id);
  },[historyReady,room.id]);
  const last=items.at(-1);
  useEffect(()=>{
    if(!last||needle)return;
    const mark=()=>{if(!document.hidden&&(!isMobile()||!!list.current?.offsetWidth)&&wasRead.current<last.seq&&near.current&&!moreNewer){wasRead.current=last.seq;api('/read',{room:room.id,through:last.seq}).catch(()=>{wasRead.current=0;});}};
    mark();document.addEventListener('visibilitychange',mark);window.addEventListener('focus',mark);window.addEventListener('sora-room-open',mark);
    return()=>{document.removeEventListener('visibilitychange',mark);window.removeEventListener('focus',mark);window.removeEventListener('sora-room-open',mark);};
  },[last?.id,needle,room.id,moreNewer]);
  useEffect(()=>{let timer:ReturnType<typeof setTimeout>;function recv(ev:Event){const e=(ev as CustomEvent).detail;if(e.type==='typing'&&e.room===room.id){setTyping(e.user);clearTimeout(timer);timer=setTimeout(()=>setTyping(''),2900);}}
    window.addEventListener('sora-event',recv);return()=>{clearTimeout(timer);window.removeEventListener('sora-event',recv);};},[room.id]);
  useEffect(()=>{
    if(voicePhase!=='recording')return;
    const timer=setInterval(()=>{
      const millis=voiceElapsed.current+(voicePausedRef.current?0:Math.max(0,performance.now()-voiceStartedAt.current));
      setSeconds(Math.floor(millis/1000));
      if(millis>=120000)finish(false);
    },200);
    return()=>clearInterval(timer);
  },[voicePhase]);
  async function older(){
    if(!items.length||busy)return;
    setBusy(true);
    const id=++loadId.current;
    try{
      const p=await api('/messages?room='+room.id+'&before='+items[0].seq+(needle?'&search='+encodeURIComponent(needle):''));
      if(!active.current||id!==loadId.current)return;
      oldest.current=p.items[0]?.seq||items[0].seq;
      const fresh=p.items.filter((x:Message)=>!items.some(y=>y.id===x.id));
      if(fresh.length){
        const scroller=list.current;
        if(scroller)prepend.current={top:scroller.scrollTop,height:scroller.scrollHeight};
        setItems(prev=>[...fresh.filter((x:Message)=>!prev.some(y=>y.id===x.id)),...prev]);
      }
      setMore(p.more);
    }finally{setBusy(false);}
  }
  async function newer(){
    if(!items.length||busy||!moreNewer)return;
    setBusy(true);
    const seq=items.at(-1)!.seq;
    try{
      const page=await api<{items:Message[];moreNewer:boolean}>('/messages?room='+room.id+'&from='+(seq+1));
      if(!active.current)return;
      if(page.items.length){
        pendingMention.current=page.items[0].id;
        // Loading newer history must not acknowledge a mention automatically.
        const focusId=pendingMention.current;pendingMention.current=null;
        setItems(prev=>[...prev,...page.items.filter(m=>!prev.some(p=>p.id===m.id))]);
        requestAnimationFrame(()=>{
          const node=Array.from(flow.current?.querySelectorAll<HTMLElement>('[data-message-id]')||[]).find(el=>el.dataset.messageId===focusId);
          if(node){near.current=false;node.scrollIntoView({block:'start',behavior:'auto'});}
        });
      }
      setMoreNewer(page.moreNewer);
    }catch(e){say(errorText((e as Error).message));}finally{setBusy(false);}
  }
  async function jumpToMention(requestedId?:string){
    if(busy)return;
    if(needle){setNeedle('');setSearch(false);}
    try{
      const pending=await api<{items:{id:string;seq:number}[];count:number}>('/mentions?room='+room.id);
      setMentionCount(pending.count);
      const next=(requestedId?pending.items.find(m=>m.id===requestedId):undefined)||pending.items[0];if(!next)return;
      pendingMention.current=next.id;near.current=false;
      if(items.some(m=>m.id===next.id)){
        setItems(prev=>[...prev]);
      }else{
        const page=await api<{items:Message[];more:boolean;moreNewer:boolean}>('/messages?room='+room.id+'&from='+next.seq);
        if(!active.current)return;
        if(!page.items.some(m=>m.id===next.id)){pendingMention.current=null;return;}
        windowFrom.current=next.seq;
        setMore(page.more);setMoreNewer(page.moreNewer);
        setItems(page.items);
      }
    }catch(e){pendingMention.current=null;say(errorText((e as Error).message));}
  }
  function updateMentionSearch(value:string,caret:number){
    const query=mentionQuery(value,caret);
    setMentionSearch(room.kind==='group'?query:null);
    setMentionChoice(0);
  }
  const suggestedMembers=mentionSearch&&room.kind==='group'?room.members
    .filter(id=>id!==data.me.id).map(id=>data.people.find(p=>p.id===id)).filter((p):p is NonNullable<typeof p>=>!!p&&!!p.enabled)
    .filter(p=>p.username.toLowerCase().includes(mentionSearch.query)||p.name.toLocaleLowerCase().includes(mentionSearch.query.toLocaleLowerCase()))
    .slice(0,10):[];
  function chooseMention(p:{username:string}){
    const applied=insertMention(draft,mentionSearch,p.username);
    if(!applied)return;
    setDraft(applied.value);setMentionSearch(null);setMentionChoice(0);
    requestAnimationFrame(()=>{input.current?.focus({preventScroll:true});input.current?.setSelectionRange(applied.caret,applied.caret);});
  }
  async function send(file?:Blob,name='file',retry?:Outgoing){
    if(file&&sendingRef.current)return;
    if(file&&file.size>data.config.uploadBytes)throw Error('fileSize');
    const body=retry?retry.text:draft.trim(), quoted=retry?retry.originalQuote:quote;
    if(!file&&!body)return;
    const client=retry?.client||crypto.randomUUID(),replyId=quoted?.id;
    const optimistic:Message={id:'local-'+client,seq:0,room:room.id,sender:data.me.id,
      body:file?(file.type.startsWith('image/')?'📷 ':file.type.startsWith('video/')?'🎬 ':file.type.startsWith('audio/')?'🎤 ':'📎 ')+name:body,
      created:Date.now(),system:false,deleted:false,edited:false,forwarded:false,starred:false,
      file:null,quote:quoted?{sender:quoted.sender,body:quoted.body,deleted:quoted.deleted,file:!!quoted.file}:null,
      readBy:[],deliveredTo:[],reactions:[]};
    if(file){sendingRef.current=true;setBusy(true);}
    setOutbox(prev=>[...prev.filter(p=>p.client!==client),{client,message:optimistic,status:'sending',text:body,originalQuote:quoted,file,name}]);
    // Update the UI before the HTTP request (and any background push delivery) completes.
    if(!retry){setDraft('');setMentionSearch(null);setQuote(null);setPop('');}near.current=true;
    requestAnimationFrame(()=>{if(list.current)list.current.scrollTop=list.current.scrollHeight;input.current?.focus({preventScroll:true});});
    try{
      const response=await api<{id:string}>('/messages',{room:room.id,body,client,reply:replyId,file:file?await encodeFile(file,name):undefined});
      if(active.current){
        setOutbox(prev=>prev.map(p=>p.client===client?{...p,status:'sent',message:{...p.message,id:response.id}}:p));
        refresh().catch(()=>{});
      }
    }catch(error){
      if(active.current)setOutbox(prev=>prev.map(p=>p.client===client?{...p,status:'failed'}:p));
      throw error;
    }finally{if(file){sendingRef.current=false;if(active.current)setBusy(false);}}
  }
  function selectFile(accept:string,camera=false){const f=uploadRef.current;if(!f)return;f.accept=accept;if(camera)f.setAttribute('capture','environment');else f.removeAttribute('capture');setPop('');f.click();}
  // A single, guarded recording session. Pointer capture stays on the microphone
  // button while the user slides upwards to lock or sideways to cancel.
  async function startVoice(initiallyLocked=false){
    if(voicePhaseRef.current!=='idle'||busy||draft.trim())return;
    unlockVoiceFeedback();
    voicePhaseRef.current='requesting';setVoicePhase('requesting');
    voiceLockedRef.current=initiallyLocked;setVoiceLocked(initiallyLocked);
    voicePausedRef.current=false;setVoicePaused(false);
    setSeconds(0);voiceElapsed.current=0;
    setPop('');cancelRec.current=false;
    const request=++voiceRequest.current;
    let live:MediaStream;
    try{
      if(!navigator.mediaDevices?.getUserMedia||!window.MediaRecorder)throw Error('mediaAccess');
      live=await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:true,noiseSuppression:true,autoGainControl:true}});
      if(!active.current||request!==voiceRequest.current||voicePhaseRef.current!=='requesting'){
        live.getTracks().forEach(track=>track.stop());return;
      }
      stream.current=live;
      const mime=['audio/mp4;codecs=mp4a.40.2','audio/mp4','audio/webm;codecs=opus','audio/webm','audio/ogg;codecs=opus']
        .find(m=>MediaRecorder.isTypeSupported(m));
      const chunks:BlobPart[]=[];
      const instance=new MediaRecorder(live,mime?{mimeType:mime}:{});
      recorder.current=instance;
      instance.ondataavailable=event=>{if(event.data.size)chunks.push(event.data);};
      instance.onerror=()=>{cancelRec.current=true;say(t('Recording failed'));if(instance.state!=='inactive')instance.stop();};
      instance.onstop=()=>{
        live.getTracks().forEach(track=>track.stop());
        if(stream.current===live)stream.current=null;
        if(recorder.current===instance)recorder.current=null;
        const shouldSend=active.current&&!cancelRec.current&&chunks.length>0&&voiceElapsed.current>=300;
        // Remove codec parameters: the server's inline media MIME allowlist
        // expects audio/webm, audio/mp4 or audio/ogg, not MIME parameters.
        const fileType=(instance.mimeType||mime||'audio/webm').split(';')[0];
        const clip=shouldSend?new Blob(chunks,{type:fileType}):null;
        const extension=fileType.includes('mp4')?'m4a':fileType.includes('ogg')?'ogg':'webm';
        if(active.current){
          voicePhaseRef.current='idle';setVoicePhase('idle');
          voiceLockedRef.current=false;setVoiceLocked(false);
          voicePausedRef.current=false;setVoicePaused(false);
          setVoiceStream(null);setSeconds(0);
          if(clip&&clip.size){voiceFeedback('finish');run(()=>send(clip,'voice-'+Date.now()+'-'+Math.round(voiceElapsed.current)+'ms.'+extension));}
          else if(!cancelRec.current&&voiceElapsed.current<300)say(t('Hold to record longer'));
        }
      };
      instance.start(250);
      live.getAudioTracks().forEach(track=>{track.onended=()=>{if(recorder.current===instance&&instance.state!=='inactive')finish(true);};});
      voiceStartedAt.current=performance.now();
      voicePhaseRef.current='recording';setVoicePhase('recording');
      setVoiceStream(live);
      voiceFeedback('start');
    }catch(error){
      if(!active.current||request!==voiceRequest.current)return;
      stream.current?.getTracks().forEach(track=>track.stop());stream.current=null;
      voicePhaseRef.current='idle';setVoicePhase('idle');
      voiceLockedRef.current=false;setVoiceLocked(false);
      setVoiceStream(null);
      say(errorText(error instanceof Error?error.message:'mediaAccess'));
    }
  }
  function finish(cancel:boolean){
    if(voicePhaseRef.current==='idle')return;
    cancelRec.current=cancel;
    if(voicePhaseRef.current==='requesting'){
      // A late permission grant must never resurrect a discarded recording.
      if(cancel){++voiceRequest.current;voicePhaseRef.current='idle';setVoicePhase('idle');setVoiceLocked(false);voiceLockedRef.current=false;}
      else{voiceLockedRef.current=true;setVoiceLocked(true);} // Permission UI held the gesture.
      return;
    }
    const instance=recorder.current;
    if(!instance||instance.state==='inactive')return;
    if(!voicePausedRef.current)voiceElapsed.current+=Math.max(0,performance.now()-voiceStartedAt.current);
    instance.stop();
  }
  function toggleVoicePause(){
    const instance=recorder.current;
    if(voicePhaseRef.current!=='recording'||!voiceLockedRef.current||!instance)return;
    if(instance.state==='recording'){
      voiceElapsed.current+=Math.max(0,performance.now()-voiceStartedAt.current);
      instance.pause();voicePausedRef.current=true;setVoicePaused(true);
    }else if(instance.state==='paused'){
      instance.resume();voiceStartedAt.current=performance.now();
      voicePausedRef.current=false;setVoicePaused(false);
    }
  }
  function onVoicePointerDown(event:React.PointerEvent<HTMLButtonElement>){
    if(event.pointerType==='mouse'&&event.button!==0)return;
    if(voicePhaseRef.current!=='idle'||busy||draft.trim())return;
    event.preventDefault();
    voiceGesture.current={id:event.pointerId,x:event.clientX,y:event.clientY,at:performance.now(),locked:false,cancelled:false};
    try{event.currentTarget.setPointerCapture(event.pointerId);}catch{}
    void startVoice();
  }
  function onVoicePointerMove(event:React.PointerEvent<HTMLButtonElement>){
    const gesture=voiceGesture.current;
    if(!gesture||gesture.id!==event.pointerId||gesture.locked||gesture.cancelled)return;
    const x=event.clientX-gesture.x,y=event.clientY-gesture.y;
    if(y<=-68&&Math.abs(y)>Math.abs(x)*.8){
      gesture.locked=true;voiceLockedRef.current=true;setVoiceLocked(true);
      voiceFeedback('lock');navigator.vibrate?.(16);
    }else if(x<=-92&&Math.abs(x)>Math.abs(y)*1.1){
      gesture.cancelled=true;finish(true);navigator.vibrate?.(8);
    }
  }
  function onVoicePointerUp(event:React.PointerEvent<HTMLButtonElement>){
    const gesture=voiceGesture.current;
    if(!gesture||gesture.id!==event.pointerId)return;
    voiceGesture.current=null;
    if(gesture.locked||gesture.cancelled)return;
    // Brief taps and first-time permission requests enter locked mode rather
    // than sending a zero-length or silently empty clip.
    if(performance.now()-gesture.at<350||voicePhaseRef.current==='requesting'){
      voiceLockedRef.current=true;setVoiceLocked(true);return;
    }
    finish(false);
  }
  function onVoicePointerCancel(event:React.PointerEvent<HTMLButtonElement>){
    const gesture=voiceGesture.current;
    if(!gesture||gesture.id!==event.pointerId)return;
    voiceGesture.current=null;
    if(!gesture.locked&&!voiceLockedRef.current)finish(true);
  }
  let prev='';
'';
  return <><header className="thread-head"><IconButton icon={ChevronLeft} label="Back" className="mobile-back" action={back}/><div className="peer-info"><button type="button" className="peer-avatar-button" aria-label={t('Profile photo')} onClick={()=>{if(peer?.avatar)dialog({kind:'avatar',id:peer.id,mode:peer.name,room:room.id});else dialog({kind:'info',id:room.id});}}><RoomAvatar room={room} small/></button><button type="button" className="peer-name-button" onClick={()=>dialog({kind:'info',id:room.id})}><span><b>{roomName(data,room)}</b><small>{typing?t('Typing…'):room.kind==='group'?count(room.members.length)+' '+t('Members'):room.kind==='channel'?t('Channels'):room.kind==='saved'?t('Message yourself'):presenceText(peer,presenceNow)}</small></span></button></div>
    <div className="thread-tools">{(room.kind==='direct'||room.kind==='group')&&<span className="call-pair"><IconButton icon={Video} label="Video call" disabled={!connected} action={()=>startCall(room.id,true)}/><IconButton icon={Phone} label="Voice call" disabled={!connected} action={()=>startCall(room.id,false)}/></span>}<IconButton icon={Search} label="Search messages" className="desktop-only" action={()=>{windowFrom.current=0;initialUnread.current=0;setMoreNewer(false);setSearch(!search);setNeedle('');}}/><IconButton icon={Ellipsis} label="More" className="thread-dots" action={()=>dialog({kind:'room-menu',id:room.id})}/></div></header>
    {search&&<div className="thread-search"><Search size={16}/><input autoFocus aria-label={t('Search messages')} placeholder={t('Search messages')} value={needle} onChange={e=>{oldest.current=0;windowFrom.current=0;initialUnread.current=0;setMoreNewer(false);setNeedle(e.target.value);}}/><IconButton icon={X} label="Close" action={()=>{setSearch(false);setNeedle('');}}/></div>}
    <div className="timeline-area"><div className="timeline" ref={list} onScroll={onTimelineScroll} onWheel={()=>{smoothJump.current=false;}} onTouchStart={()=>{smoothJump.current=false;}} onPointerDown={()=>{smoothJump.current=false;}}><div className="timeline-flow" ref={flow}>{more&&<button className="older" disabled={busy} onClick={()=>run(older)}>{t('Load earlier messages')}</button>}{!items.length&&<div className="timeline-empty"><span>{t(needle?'No results':'Send the first message.')}</span></div>}{displayItems.map(m=>{const date=day(m.created),show=prev!==date;prev=date;const outgoing=outbox.find(p=>p.message.id===m.id);return <React.Fragment key={m.id}>{show&&<div className="date-pill">{date}</div>}{initialUnread.current===m.seq&&<div className="sora-unread-divider">{t('Unread messages')}</div>}<Bubble m={m} group={room.kind==='group'} delivery={outgoing?.status} onPhotoOpen={setOpenedPhoto} canReply={writable&&!outgoing} onSwipeReply={()=>{if(!writable||outgoing||m.deleted||m.system)return;setQuote(m);setPop('');input.current?.focus({preventScroll:true});}} open={()=>{if(!outgoing&&!m.deleted&&!m.system)dialog({kind:'message',message:m});}}/>{outgoing&&<div className={'outgoing-state '+outgoing.status} role="status">{outgoing.status==='sending'?t('Sending…'):outgoing.status==='sent'?t('Sent'): <button type="button" onClick={()=>{setOutbox(prev=>prev.filter(p=>p.client!==outgoing.client));run(()=>send(outgoing.file,outgoing.name,outgoing));}}>{t('Retry')}</button>}</div>}</React.Fragment>;})}{moreNewer&&<button type="button" className="older sora-newer" disabled={busy} onClick={()=>void newer()}>{t('Load newer messages')}</button>}<div ref={bottom}/></div></div>{room.kind==='group'&&mentionCount>0&&<button type="button" className="sora-jump-mention" onClick={()=>void jumpToMention()} title={t('Jump to next mention')} aria-label={t('Jump to next mention')+' '+mentionCount}>@<em>{mentionCount>99?'99+':count(mentionCount)}</em></button>}{(showJump||moreNewer)&&<button type="button" className="scroll-to-latest" onClick={jumpToLatest} title={t('Jump to latest message')} aria-label={t('Jump to latest message')}><ArrowDown size={22} strokeWidth={2}/></button>}</div>
    {openedPhoto&&<PhotoViewer photos={visiblePhotos} initialId={openedPhoto} close={()=>setOpenedPhoto(null)}
      onReply={message=>{setOpenedPhoto(null);setQuote(message);requestAnimationFrame(()=>input.current?.focus({preventScroll:true}));}}
      onGoToMessage={id=>{setOpenedPhoto(null);requestAnimationFrame(()=>{
        const node=Array.from(flow.current?.querySelectorAll<HTMLElement>('[data-message-id]')||[]).find(el=>el.dataset.messageId===id);
        if(!node)return;
        near.current=false;node.scrollIntoView({block:'center',behavior:window.matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth'});
        node.classList.add('sora-photo-message-highlight');window.setTimeout(()=>node.classList.remove('sora-photo-message-highlight'),1900);
      });}}/>}
    {writable?<div className="compose-area"><input type="file" ref={uploadRef} hidden onChange={e=>{const f=e.target.files?.[0];e.target.value='';if(f)run(()=>send(f,f.name));}}/>
    {quote&&<div className="reply-bar"><Reply size={18}/><span><b>{data.people.find(p=>p.id===quote.sender)?.name}</b><small>{messageLabel(quote)}</small></span><IconButton icon={X} label="Cancel" action={()=>setQuote(null)}/></div>}
    {pop&&<><button className="menu-catcher" onClick={()=>setPop('')} aria-label={t('Close')}/><div className={'compose-pop '+(pop==='emoji'?'emoji-grid':'menu')}>{pop==='emoji'?[...reactionSet,'😊','👋','✨','🎂','☕','🌿','⭐','🚀'].map(e=><button key={e} onClick={()=>{setDraft(s=>s+e);setPop('');input.current?.focus();}}>{e}</button>):<><button onClick={()=>selectFile('image/*,video/*')}><ImageIcon/>{t('Photo or video')}</button><button onClick={()=>selectFile('*/*')}><FileText/>{t('Document')}</button><button onClick={()=>selectFile('image/*',true)}><Camera/>{t('Camera')}</button></>}</div></>}
    {suggestedMembers.length>0&&!recording&&<div className="sora-mention-picker" role="listbox" aria-label={t('Mention people')}>
      {suggestedMembers.map((p,i)=><button type="button" role="option" aria-selected={i===mentionChoice} className={i===mentionChoice?'selected':''} key={p.id} onMouseDown={e=>e.preventDefault()} onClick={()=>chooseMention(p)}><Avatar p={p} small/><span><b>{p.name}</b><small dir="ltr">@{p.username}</small></span></button>)}
    </div>}
    <div className={'composer'+(recording?' voice-active':'')+(voiceLocked?' voice-is-locked':'')}>
      {!recording&&<>
        <IconButton icon={Plus} label="Attach" disabled={busy} action={()=>setPop(pop==='attach'?'':'attach')}/>
        <div className="compose-input"><IconButton icon={Smile} label="Emoji" action={()=>setPop(pop==='emoji'?'':'emoji')}/><textarea rows={1} dir="auto" maxLength={8000} ref={input} aria-label={t('Type a message')} placeholder={t('Type a message')} value={draft} onChange={e=>{setDraft(e.target.value);updateMentionSearch(e.target.value,e.target.selectionStart);if(Date.now()-lastType.current>1800){lastType.current=Date.now();api('/typing',{room:room.id}).catch(()=>{});}}} onClick={e=>updateMentionSearch(draft,e.currentTarget.selectionStart)} onKeyUp={e=>{if(['ArrowLeft','ArrowRight','Home','End'].includes(e.key))updateMentionSearch(draft,e.currentTarget.selectionStart);}} onKeyDown={e=>{
        if(suggestedMembers.length){
          if(e.key==='ArrowDown'){e.preventDefault();setMentionChoice(i=>(i+1)%suggestedMembers.length);return;}
          if(e.key==='ArrowUp'){e.preventDefault();setMentionChoice(i=>(i+suggestedMembers.length-1)%suggestedMembers.length);return;}
          if(e.key==='Escape'){e.preventDefault();setMentionSearch(null);return;}
          if(e.key==='Enter'&&!e.nativeEvent.isComposing){e.preventDefault();chooseMention(suggestedMembers[mentionChoice]||suggestedMembers[0]);return;}
        }
        if(e.key==='Enter'&&!e.shiftKey&&!e.nativeEvent.isComposing&&!isMobile()){e.preventDefault();if(!busy)run(()=>send());}}}/></div>
        {!draft&&<VideoNoteCapture disabled={busy} uploadLimit={data.config.uploadBytes}
          onPhoto={()=>selectFile('image/*',true)} onFallbackVideo={()=>selectFile('video/*',true)}
          onSend={(blob,name)=>run(()=>send(blob,name))} onError={say}/>}
      </>}
      {recording&&<div className="voice-recording-panel" role="status" aria-live="off">
        <button type="button" className="voice-discard" onClick={()=>finish(true)} aria-label={t('Delete recording')} title={t('Delete recording')}><Trash2 size={20}/></button>
        <span className="voice-recording-time"><i className={voicePaused?'voice-dot paused':'voice-dot'}/>{String(Math.floor(seconds/60)).padStart(2,'0')}:{String(seconds%60).padStart(2,'0')}</span>
        {voicePhase==='requesting'?<span className="voice-waiting">{t('Microphone access…')}</span>:<LiveVoiceWaveform stream={voiceStream} paused={voicePaused}/>}
        {!voiceLocked?<span className="voice-slide-cancel"><ChevronLeft size={17}/>{t('Slide to cancel')}</span>:<button type="button" className="voice-pause" onClick={toggleVoicePause} aria-label={t(voicePaused?'Resume recording':'Pause recording')} title={t(voicePaused?'Resume recording':'Pause recording')}>{voicePaused?<Play size={19} fill="currentColor"/>:<Pause size={19} fill="currentColor"/>}</button>}
      </div>}
      {!recording&&draft.trim()&&<IconButton icon={Send} label="Send" className="send has-draft" disabled={busy} action={()=>run(()=>send())}/>}
      {recording&&voiceLocked&&<button type="button" className="icon send voice-submit" onClick={()=>finish(false)} aria-label={t('Finish recording')} title={t('Finish recording')}><Send size={20}/></button>}
      <button type="button" className={'icon send voice-mic'+(recording?' is-live':'')+(voiceLocked?' is-hidden':'')}
        disabled={busy&&!recording||!!draft.trim()}
        onPointerDown={onVoicePointerDown} onPointerMove={onVoicePointerMove} onPointerUp={onVoicePointerUp} onPointerCancel={onVoicePointerCancel}
        onContextMenu={e=>e.preventDefault()}
        onClick={event=>{if(event.detail!==0)return;if(voicePhaseRef.current==='idle')void startVoice(true);else if(voiceLockedRef.current)finish(false);}}
        aria-label={t('Hold to record, slide up to lock')} title={t('Hold to record, slide up to lock')}><Mic size={21}/></button>
      {recording&&!voiceLocked&&<div className="voice-lock-guide" aria-hidden="true"><LockKeyhole size={19}/><ArrowUp size={16}/></div>}
    </div></div>:<div className="channel-footer">{t('Only the channel owner can post.')}</div>}</>;
}
