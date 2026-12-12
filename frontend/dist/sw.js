const cacheName='sorachat-workspace-2-dfa32f1c6d5d8a';
const assets=['/','/appearance.js','/assets/app.js','/assets/app.css','/assets/fonts/Vazir.woff2','/icon.svg','/icon-192.png','/icon-512.png','/wallpaper.svg','/night.svg','/manifest.webmanifest'];
self.addEventListener('install',e=>{e.waitUntil(caches.open(cacheName).then(cache=>cache.addAll(assets)).then(()=>self.skipWaiting()));});
self.addEventListener('activate',e=>{e.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k.startsWith('sorachat-')&&k!==cacheName).map(k=>caches.delete(k)))).then(()=>self.clients.claim()));});
self.addEventListener('fetch',e=>{
  const u=new URL(e.request.url);
  if(e.request.method!=='GET'||u.origin!==location.origin||!assets.includes(u.pathname))return;
  e.respondWith((async()=>{
    const cache=await caches.open(cacheName);
    try{
      const response=await fetch(e.request,{cache:'no-store'});
      if(response.ok)await cache.put(u.pathname,response.clone());
      return response;
    }catch{
      return (await cache.match(u.pathname))||Response.error();
    }
  })());
});
const roomId=value=>typeof value==='string'&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(value)?value:'';
const messageId=value=>typeof value==='string'&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(value)?value:'';
const safeFileId=messageId;
const safeText=(value,max)=>typeof value==='string'?value.replace(/[\u0000-\u001f\u007f]+/g,' ').trim().slice(0,max):'';
const attachments={
  en:{photo:'📷 Sent a photo',video:'🎬 Sent a video',audio:'🎤 Sent a voice message',document:'📄 Sent a document'},
  fa:{photo:'📷 عکس ارسال کرد',video:'🎬 ویدئو ارسال کرد',audio:'🎤 پیام صوتی ارسال کرد',document:'📄 سند ارسال کرد'},
  ar:{photo:'📷 أرسل صورة',video:'🎬 أرسل فيديو',audio:'🎤 أرسل رسالة صوتية',document:'📄 أرسل مستندًا'}
};

const phrases={
  en:{mention:'Mentioned you',message:'New message',member:'New group member',security:'New sign-in to your account',call:'Incoming call',test:'Test notification received'},
  fa:{mention:'شما را منشن کرد',message:'پیام جدید',member:'عضو جدید به گروه اضافه شد',security:'ورود جدید به حساب شما',call:'تماس ورودی',test:'اعلان آزمایشی دریافت شد'},
  ar:{mention:'أشار إليك',message:'رسالة جديدة',member:'انضم عضو جديد إلى المجموعة',security:'تسجيل دخول جديد إلى حسابك',call:'مكالمة واردة',test:'تم استلام الإشعار التجريبي'}
};
self.addEventListener('message',e=>{
  const lang=e.data?.language;
  if(Object.hasOwn(phrases,lang))e.waitUntil(caches.open('sora-device').then(c=>c.put('/notification-language',new Response(lang))));
});
self.addEventListener('push',e=>{
  e.waitUntil((async()=>{
    let payload={};try{payload=e.data?.json()||{};}catch{}
    const room=roomId(payload.room),type=['call','test','member','security','mention'].includes(payload.type)?payload.type:'message';
    const locale=await caches.open('sora-device').then(c=>c.match('/notification-language')).then(r=>r?.text()).catch(()=>null);
    const strings=phrases[locale]||phrases[(self.navigator.language||'en').split('-')[0]]||phrases.en;
    const deviceLanguage=(self.navigator.language||'en').split('-')[0];
    const language=Object.hasOwn(attachments,locale)?locale:Object.hasOwn(attachments,deviceLanguage)?deviceLanguage:'en';
    const sender=(type==='message'||type==='mention')?safeText(type==='mention'?payload.senderName:payload.title,160):'';
    const kind=['photo','video','audio','document'].includes(payload.kind)?payload.kind:'text';
    const ordinary=kind==='text'?safeText(payload.preview,180)||strings.message:attachments[language][kind];
    const body=type==='mention'?strings.mention+' — '+safeText(payload.roomTitle,70)+(ordinary?'\n'+ordinary:''):
      type==='message'?ordinary:strings[type];
    const title=sender||'SoraChat';
    // Chromium may display a contact avatar and an expanded photo thumbnail.
    // iOS Home Screen Web Push generally uses the PWA icon and ignores these options.
    // Only same-origin, authenticated media endpoints built from validated IDs are used.
    const senderAvatar=(type==='message'||type==='mention')?messageId(payload.senderAvatar):'';
    const photoId=(type==='message'||type==='mention')&&kind==='photo'?safeFileId(payload.photoId):'';
    await self.registration.showNotification(title,{
      body,icon:senderAvatar?'/api/avatar/'+senderAvatar:'/icon-192.png',badge:'/icon-192.png',
      ...(photoId?{image:'/api/files/'+photoId}:{}),
      tag:type+'-'+(messageId(payload.message)||room||'system'),data:{room,mention:type==='mention'?messageId(payload.message):''}
    });
    if((type==='message'||type==='mention')&&self.navigator.setAppBadge)await self.navigator.setAppBadge().catch(()=>{});
  })());
});
self.addEventListener('notificationclick',e=>{
  e.notification.close();
  const room=roomId(e.notification.data?.room);
  const mention=messageId(e.notification.data?.mention);
  e.waitUntil((async()=>{
    const windows=await self.clients.matchAll({type:'window',includeUncontrolled:true});
    const client=windows.find(c=>new URL(c.url).origin===self.location.origin);
    if(client){await client.focus();if(room)client.postMessage({openRoom:room,...(mention?{mention}:{})});}
    else await self.clients.openWindow(room?'/?room='+room+(mention?'&mention='+mention:''):'/');
  })());
});
