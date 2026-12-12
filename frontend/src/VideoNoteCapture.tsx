import React,{useEffect,useRef,useState} from 'react';
import {ArrowUp,Camera,LockKeyhole,Send,Trash2,X} from 'lucide-react';
import {t} from './lang';
import {HOLD_MS,MIN_MS,classifyVideoGesture,pickVideoMime,videoNoteFilename,maxVideoDuration} from './videoNote.cjs';

// The native camera photo picker remains the short-tap behavior. Long-press
// uses MediaRecorder so pointer gestures (lock/cancel) are under our control.
// A user can never silently start a recording after the gesture was cancelled.
type Props={disabled:boolean;uploadLimit:number;onPhoto:()=>void;onFallbackVideo:()=>void;onSend:(blob:Blob,name:string)=>void;onError:(text:string)=>void};
type Phase='idle'|'requesting'|'recording'|'stopping';
type Gesture={id:number;x:number;y:number;down:number;locked:boolean;cancelled:boolean;started:boolean};
export function VideoNoteCapture({disabled,uploadLimit,onPhoto,onFallbackVideo,onSend,onError}:Props){
  const [phase,setPhase]=useState<Phase>('idle');
  const [locked,setLocked]=useState(false);
  const [seconds,setSeconds]=useState(0);
  const [preview,setPreview]=useState<MediaStream|null>(null);
  const [previewIsReady,setPreviewIsReady]=useState(false);
  const video=useRef<HTMLVideoElement>(null);
  const gesture=useRef<Gesture|null>(null);
  const holdTimer=useRef<ReturnType<typeof setTimeout>|null>(null);
  const session=useRef(0);
  const stage=useRef<Phase>('idle');
  const lockedRef=useRef(false);
  const recorder=useRef<MediaRecorder|null>(null);
  const stream=useRef<MediaStream|null>(null);
  const started=useRef(0);
  const cancelled=useRef(false);
  const totalBytes=useRef(0);
  const stopReason=useRef<'send'|'cancel'|'too-large'>('cancel');
  const swallowClick=useRef(false);
  const busyRef=useRef(disabled);
  busyRef.current=disabled;
  const limitMs=maxVideoDuration(uploadLimit);
  const setStage=(value:Phase)=>{stage.current=value;setPhase(value);};
  function clearHold(){if(holdTimer.current!==null){clearTimeout(holdTimer.current);holdTimer.current=null;}}
  function releaseStream(){stream.current?.getTracks().forEach(track=>track.stop());stream.current=null;setPreview(null);setPreviewIsReady(false);}
  function reset(){
    clearHold();gesture.current=null;lockedRef.current=false;setLocked(false);
    setSeconds(0);setStage('idle');
    releaseStream();
  }
  function finish(mode:'send'|'cancel'|'too-large'){
    clearHold();stopReason.current=mode;
    if(stage.current==='idle')return;
    if(stage.current==='requesting'){
      // Guard the pending permission promise against late resolution.
      session.current++;
      reset();return;
    }
    if(stage.current!=='recording')return;
    setStage('stopping');
    const instance=recorder.current;
    if(instance?.state && instance.state!=='inactive'){
      try{instance.stop();}catch{reset();}
    }else reset();
  }
  async function begin(){
    if(stage.current!=='idle'||busyRef.current)return;
    if(!navigator.mediaDevices?.getUserMedia||!window.MediaRecorder){
      reset();onFallbackVideo();return;
    }
    // Safari commonly supports MP4, Chromium commonly supports WebM.
    const mime=pickVideoMime(m=>typeof MediaRecorder.isTypeSupported==='function'&&MediaRecorder.isTypeSupported(m));
    if(!mime){reset();onFallbackVideo();return;}
    const token=++session.current;
    cancelled.current=false;totalBytes.current=0;stopReason.current='cancel';
    setStage('requesting');setSeconds(0);
    let live:MediaStream|null=null;
    try{
      live=await navigator.mediaDevices.getUserMedia({
        audio:{echoCancellation:true,noiseSuppression:true},
        video:{facingMode:{ideal:'user'},width:{ideal:480},height:{ideal:480},frameRate:{ideal:15,max:24}}
      });
      if(token!==session.current||stage.current!==('requesting' as Phase)){
        live.getTracks().forEach(track=>track.stop());return;
      }
      const chunks:BlobPart[]=[];
      const instance=new MediaRecorder(live,{mimeType:mime,videoBitsPerSecond:340000,audioBitsPerSecond:48000});
      recorder.current=instance;stream.current=live;setPreview(live);
      instance.ondataavailable=event=>{
        if(event.data.size){chunks.push(event.data);totalBytes.current+=event.data.size;}
        if(totalBytes.current>uploadLimit && stage.current==='recording')finish('too-large');
      };
      instance.onerror=()=>{cancelled.current=true;onError(t('Video recording failed'));finish('cancel');};
      instance.onstop=()=>{
        const reason=stopReason.current;
        const elapsed=Math.max(0,performance.now()-started.current);
        recorder.current=null;
        const kind=(instance.mimeType||mime).split(';')[0];
        const blob=new Blob(chunks,{type:kind});
        reset();
        if(reason==='too-large'||blob.size>uploadLimit){onError(t('Video exceeds upload limit'));return;}
        if(reason==='send'&&!cancelled.current){
          if(elapsed<MIN_MS||!blob.size){onError(t('Hold to record longer'));return;}
          onSend(blob,videoNoteFilename(kind));
        }
      };
      // A revoked camera/mic permission cancels instead of sending partial media.
      live.getTracks().forEach(track=>{track.onended=()=>{if(recorder.current===instance&&stage.current==='recording')finish('cancel');};});
      instance.start(500);
      started.current=performance.now();
      setStage('recording');
      navigator.vibrate?.(8);
    }catch(error){
      live?.getTracks().forEach(track=>track.stop());
      if(token!==session.current)return;
      recorder.current=null;reset();
      onError(error instanceof Error&&error.name==='NotAllowedError'?t('Camera or microphone permission denied'):t('Video recording failed'));
    }
  }
  function down(event:React.PointerEvent<HTMLButtonElement>){
    if(event.pointerType==='mouse'&&event.button!==0)return;
    if(disabled||stage.current!=='idle')return;
    event.preventDefault();
    swallowClick.current=true;
    gesture.current={id:event.pointerId,x:event.clientX,y:event.clientY,down:performance.now(),locked:false,cancelled:false,started:false};
    try{event.currentTarget.setPointerCapture(event.pointerId);}catch{}
    holdTimer.current=setTimeout(()=>{
      const g=gesture.current;
      if(!g||g.id!==event.pointerId||g.cancelled)return;
      g.started=true;
      void begin();
    },HOLD_MS);
  }
  function move(event:React.PointerEvent<HTMLButtonElement>){
    const g=gesture.current;
    if(!g||g.id!==event.pointerId||g.cancelled||g.locked)return;
    const dx=event.clientX-g.x,dy=event.clientY-g.y;
    if(!g.started && Math.hypot(dx,dy)>20){clearHold();g.cancelled=true;return;}
    if(!g.started)return;
    const action=classifyVideoGesture(dx,dy);
    if(action==='lock'){
      g.locked=true;lockedRef.current=true;setLocked(true);navigator.vibrate?.(16);
    }else if(action==='cancel'){
      g.cancelled=true;cancelled.current=true;finish('cancel');navigator.vibrate?.(8);
    }
  }
  function up(event:React.PointerEvent<HTMLButtonElement>){
    const g=gesture.current;
    if(!g||g.id!==event.pointerId)return;
    clearHold();gesture.current=null;
    if(g.cancelled)return;
    if(!g.started){onPhoto();return;}
    if(g.locked||lockedRef.current)return;
    // Permission prompts may outlive the finger. Keep the new session locked
    // rather than sending or starting an unattended clip after permission.
    if(stage.current==='requesting'){lockedRef.current=true;setLocked(true);return;}
    if(stage.current==='recording')finish('send');
  }
  function cancelPointer(event:React.PointerEvent<HTMLButtonElement>){
    const g=gesture.current;
    if(!g||g.id!==event.pointerId)return;
    gesture.current=null;clearHold();
    if(!g.locked&&!lockedRef.current){cancelled.current=true;finish('cancel');}
  }
  // Keep the live camera preview attached after permission and orientation changes.
  useEffect(()=>{
    const el=video.current;
    if(!el||!preview)return;
    el.srcObject=preview;
    el.play().then(()=>setPreviewIsReady(true)).catch(()=>{});
    return()=>{el.srcObject=null;};
  },[preview]);
  useEffect(()=>{
    if(phase!=='recording')return;
    const clock=setInterval(()=>{
      const elapsed=performance.now()-started.current;
      setSeconds(Math.floor(elapsed/1000));
      if(elapsed>=limitMs)finish('send');
    },200);
    return()=>clearInterval(clock);
  },[phase,limitMs]);
  useEffect(()=>{
    const hidden=()=>{if(document.hidden&&stage.current!=='idle'){cancelled.current=true;finish('cancel');}};
    document.addEventListener('visibilitychange',hidden);
    return()=>document.removeEventListener('visibilitychange',hidden);
  },[]);
  useEffect(()=>()=>{
    session.current++;clearHold();cancelled.current=true;stopReason.current='cancel';
    const instance=recorder.current;
    if(instance&&instance.state!=='inactive'){instance.onstop=null;try{instance.stop();}catch{}}
    stream.current?.getTracks().forEach(track=>track.stop());
  },[]);
  return <>
    <button type="button" className="icon mobile-camera sora-video-note-trigger" disabled={disabled}
      aria-label={t('Tap photo, hold video')} title={t('Tap photo, hold video')}
      onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={cancelPointer}
      onLostPointerCapture={event=>{const g=gesture.current;if(g&&g.id===event.pointerId&&!g.locked)cancelPointer(event);}}
      onContextMenu={event=>event.preventDefault()}
      onClick={event=>{if(swallowClick.current){swallowClick.current=false;event.preventDefault();return;}if(event.detail===0&&!disabled&&stage.current==='idle')onPhoto();}}>
      <Camera size={20}/>
    </button>
    {phase!=='idle'&&<div className="sora-video-note-overlay" role="dialog" aria-modal="true" aria-label={t('Recording video note')}>
      <header className="sora-video-note-header"><button type="button" onClick={()=>{cancelled.current=true;finish('cancel');}} aria-label={t('Delete recording')}><X size={25}/></button><span className="sora-video-note-timer"><i/>{String(Math.floor(seconds/60)).padStart(2,'0')}:{String(seconds%60).padStart(2,'0')}</span><span className="sora-video-note-label">{t('Video note')}</span></header>
      <div className="sora-video-note-stage">
        <div className="sora-video-note-circle">
          <video ref={video} muted autoPlay playsInline aria-label={t('Camera preview')}/>
          {!previewIsReady&&<span className="sora-video-note-wait">{t('Camera access…')}</span>}
        </div>
      </div>
      <footer className="sora-video-note-actions">
        {!locked?<><span className="sora-video-note-cancel"><X size={17}/>{t('Slide left to cancel')}</span><span className="sora-video-note-lock"><ArrowUp size={18}/><LockKeyhole size={22}/><small>{t('Slide up to lock recording')}</small></span></>:<><button type="button" className="sora-video-note-discard" onClick={()=>{cancelled.current=true;finish('cancel');}}><Trash2 size={21}/>{t('Delete recording')}</button><button type="button" className="sora-video-note-send" disabled={phase!=='recording'} onClick={()=>finish('send')}><Send size={20}/>{t('Send video')}</button></>}
      </footer>
      {phase==='stopping'&&<div className="sora-video-note-finishing">{t('Preparing video…')}</div>}
    </div>}
  </>;
}
