import { Capacitor, registerPlugin } from '@capacitor/core';
import { Directory, Filesystem } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';
import { SfxEngine } from '../audio/sfxEngine';
import { DT } from '../config/layout';
import { Director, type DirectorOptions } from '../director/timeline';

export const nativeVideo = Capacitor.isNativePlatform();
export function videoError(e:unknown):string {return typeof e==='object'&&e!==null&&'message' in e?String(e.message):String(e);}
const ArenaVideo=registerPlugin<{saveToGallery(opts:{path:string;mimeType:string}):Promise<{uri:string;path:string}>}>('ArenaVideo');
export interface CachedVideo { path:string; uri:string; mimeType:string; }
const MB=1024*1024;

function base64(blob:Blob):Promise<string>{
  return new Promise((resolve,reject)=>{
    const reader=new FileReader();
    reader.onerror=()=>reject(reader.error??new Error('Video chunk could not be read'));
    reader.onload=()=>resolve(String(reader.result).split(',')[1]);
    reader.readAsDataURL(blob);
  });
}

export async function cacheVideo(blob:Blob,name:string,status:(s:string)=>void):Promise<CachedVideo>{
  const mimeType=blob.type.split(';')[0],ext=mimeType==='video/mp4'?'mp4':'webm';
  const path='arena-videos/'+name.replace(/[^a-zA-Z0-9_-]/g,'_')+'_'+Date.now()+'.'+ext;
  try{
    for(let start=0;start<blob.size;start+=MB){
      const data=await base64(blob.slice(start,start+MB));
      if(start===0)await Filesystem.writeFile({path,data,directory:Directory.Cache,recursive:true});
      else await Filesystem.appendFile({path,data,directory:Directory.Cache});
      status('SAVING... '+Math.min(100,Math.round((start+MB)*100/blob.size))+'%');
    }
    const {uri}=await Filesystem.getUri({path,directory:Directory.Cache});
    return {path,uri,mimeType};
  }catch(e){
    await Filesystem.deleteFile({path,directory:Directory.Cache}).catch(()=>undefined);
    throw e;
  }
}
export const saveGallery=(video:CachedVideo)=>ArenaVideo.saveToGallery({path:video.path,mimeType:video.mimeType});
export const shareVideo=(video:CachedVideo)=>Share.share({title:'Arena Chaos match',files:[video.uri],dialogTitle:'Share Video'});

/** Real-time replay: 60 Hz physics, stable 30 FPS recording and mixed SFX. */
export async function recordVideo(opts:DirectorOptions,frames:number,status:(s:string)=>void,cancelled:()=>boolean):Promise<Blob>{
  if(typeof MediaRecorder==='undefined')throw new Error('This WebView does not support MediaRecorder');
  const audio=new SfxEngine((opts.seed^0x5f3759df)>>>0);
  const mixed=audio.recordingStream();
  let stream:MediaStream|undefined,recorder:MediaRecorder|undefined;
  try{
    const rec=document.createElement('canvas');rec.width=720;rec.height=1280;
    const rc=rec.getContext('2d',{alpha:false});
    if(!rc||!rec.captureStream)throw new Error('Canvas recording is unavailable');
    const replay=new Director({...opts,sfx:audio,onComplete:undefined});
    replay.render(rc);
    stream=rec.captureStream(30);
    const captureTrack=stream.getVideoTracks()[0] as CanvasCaptureMediaStreamTrack|undefined;
    for(const track of mixed.getAudioTracks())stream.addTrack(track);
    const types=['video/mp4;codecs=avc1.42001E,mp4a.40.2','video/mp4','video/webm;codecs=vp8,opus','video/webm;codecs=vp8','video/webm'];
    const chunks:Blob[]=[];let lastError='No supported MP4 or WebM encoder';
    let recorderError:Error|undefined;
    let stopped:Promise<void>|undefined;
    for(const mimeType of types){
      if(!MediaRecorder.isTypeSupported(mimeType))continue;
      let candidate:MediaRecorder|undefined;
      try{
        candidate=new MediaRecorder(stream,{mimeType,videoBitsPerSecond:4_200_000,audioBitsPerSecond:128_000});
        let started=false,failStartup:(reason:Error)=>void=()=>{};
        const active=candidate;
        active.ondataavailable=e=>{if(started&&e.data.size)chunks.push(e.data);};
        stopped=new Promise<void>(resolve=>{
          active.onstop=()=>resolve();
          active.onerror=e=>{
            const error=new Error((e as Event&{error?:DOMException}).error?.message??'Video encoder failed');
            if(!started)failStartup(error);else recorderError=error;
            resolve();
          };
        });
        let timer:ReturnType<typeof setTimeout>|undefined;
        try{
          await new Promise<void>((resolve,reject)=>{
            failStartup=reject;
            active.onstart=()=>{started=true;resolve();};
            timer=setTimeout(()=>reject(new Error('Encoder startup timed out: '+mimeType)),5000);
            active.start(1000);
          });
        }finally{clearTimeout(timer);}
        recorder=active;break;
      }catch(e){
        lastError=videoError(e);
        if(candidate&&candidate.state!=='inactive')candidate.stop();
        chunks.length=0;
      }
    }
    if(!recorder||!stopped)throw new Error(lastError);
    let frame=0,last=performance.now(),acc=0,renderAt=0;
    while(replay.phase!=='finished'){
      if(cancelled())throw new Error('Recording cancelled');
      if(recorderError)throw recorderError;
      if(document.hidden)throw new Error('Recording paused because the app left the foreground. Keep it open and retry.');
      const now=await new Promise<number>(resolve=>requestAnimationFrame(resolve));
      acc+=Math.min(.25,(now-last)/1000);last=now;
      while(acc>=DT&&replay.phase!==( 'finished' as string)){
        replay.stepFrame(DT);frame++;acc-=DT;
      }
      if(now-renderAt>=29||replay.phase===('finished' as string)){
        replay.render(rc);captureTrack?.requestFrame?.();renderAt=now;
        status('RECORDING '+Math.min(99,Math.round(frame/Math.max(1,frames)*100))+'%');
      }
    }
    if(recorder.state!=='inactive')recorder.stop();
    let timer:ReturnType<typeof setTimeout>|undefined;
    try{await Promise.race([stopped,new Promise<never>((_,reject)=>{timer=setTimeout(()=>reject(new Error('Video encoder did not finish')),15000);})]);}
    finally{clearTimeout(timer);}
    if(recorderError)throw recorderError;
    const mime=recorder.mimeType.split(';')[0];
    const blob=new Blob(chunks,{type:mime});if(!blob.size)throw new Error('Video encoder returned an empty file');
    return blob;
  }finally{
    if(recorder&&recorder.state!=='inactive')recorder.stop();
    stream?.getTracks().forEach(t=>t.stop());mixed.getTracks().forEach(t=>t.stop());
    await audio.closeRecording().catch(()=>undefined);
  }
}
