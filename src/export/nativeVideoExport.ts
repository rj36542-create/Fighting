import { Capacitor, registerPlugin } from '@capacitor/core';
import { Directory, Filesystem } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';
import { SfxEngine } from '../audio/sfxEngine';
import { DT } from '../config/layout';
import { Director, type DirectorOptions } from '../director/timeline';

export const nativeVideo = Capacitor.isNativePlatform();
export function videoError(e:unknown):string {return typeof e==='object'&&e!==null&&'message' in e?String(e.message):String(e);}
const ArenaVideo=registerPlugin<{
  saveToGallery(opts:{path:string;mimeType:string}):Promise<{uri:string;path:string}>;
  validateVideo(opts:{path:string;expectedSeconds?:number}):Promise<{bytes:number}>;
  beginEncoding(opts:{path:string;width:number;height:number;fps:number}):Promise<void>;
  appendFrame(opts:{jpeg:string;frame:number}):Promise<void>;
  finishEncoding(opts:{audioPath:string}):Promise<void>;
  abortEncoding():Promise<void>;
}>('ArenaVideo');
export interface CachedVideo { path:string; uri:string; mimeType:string; }
const MB=1024*1024,CHUNK=1.5*MB;
const TYPES=['video/mp4;codecs=avc1.42001E,mp4a.40.2','video/mp4','video/webm;codecs=vp8,opus','video/webm;codecs=vp8','video/webm'];

function base64(blob:Blob):Promise<string>{
  return new Promise((resolve,reject)=>{
    const reader=new FileReader();
    reader.onerror=()=>reject(reader.error??new Error('Video chunk could not be read'));
    reader.onload=()=>resolve(String(reader.result).split(',')[1]);
    reader.readAsDataURL(blob);
  });
}
function cachePath(name:string,ext:string){return 'arena-videos/'+name.replace(/[^a-zA-Z0-9_-]/g,'_')+'_'+Date.now()+'.'+ext;}
async function writeChunks(blob:Blob,path:string,status:(s:string)=>void){
  if(!blob.size)throw new Error('Encoder returned an empty file');
  for(let start=0;start<blob.size;start+=CHUNK){
    const data=await base64(blob.slice(start,start+CHUNK));
    if(start===0)await Filesystem.writeFile({path,data,directory:Directory.Cache,recursive:true});
    else await Filesystem.appendFile({path,data,directory:Directory.Cache});
    status('SAVING ('+(blob.size/MB).toFixed(1)+' MB) · '+Math.min(100,Math.round((start+CHUNK)*100/blob.size))+'%');
  }
  const stat=await Filesystem.stat({path,directory:Directory.Cache});
  if(stat.size!==blob.size)throw new Error('Cache write incomplete: '+stat.size+' / '+blob.size+' bytes');
}
async function deleteCache(path:string){await Filesystem.deleteFile({path,directory:Directory.Cache}).catch(()=>undefined);}
async function readyVideo(path:string,mimeType:string,expectedSeconds=0):Promise<CachedVideo>{
  if(nativeVideo)await ArenaVideo.validateVideo({path,expectedSeconds});
  const {uri}=await Filesystem.getUri({path,directory:Directory.Cache});return {path,uri,mimeType};
}
export async function cacheVideo(blob:Blob,name:string,status:(s:string)=>void,expectedSeconds=0):Promise<CachedVideo>{
  const mimeType=blob.type.split(';')[0],path=cachePath(name,mimeType==='video/mp4'?'mp4':'webm');
  try{await writeChunks(blob,path,status);return await readyVideo(path,mimeType,expectedSeconds);}
  catch(e){await deleteCache(path);throw e;}
}
export const saveGallery=(video:CachedVideo)=>ArenaVideo.saveToGallery({path:video.path,mimeType:video.mimeType});
export const shareVideo=(video:CachedVideo)=>Share.share({title:'Arena Chaos match',files:[video.uri],dialogTitle:'Share Video'});

function checkActive(cancelled:()=>boolean){
  if(cancelled())throw new Error('Recording cancelled');
  if(document.hidden)throw new Error('Recording paused because the app left the foreground. Keep it open and retry.');
}
async function withTimeout<T>(promise:Promise<T>,ms:number,label:string):Promise<T>{
  let timer:ReturnType<typeof setTimeout>|undefined;
  try{return await Promise.race([promise,new Promise<never>((_,reject)=>timer=setTimeout(()=>reject(new Error(label)),ms))]);}
  finally{clearTimeout(timer);}
}
/** Each codec gets a fresh replay, stream, and audio mixer. A runtime or empty
 * output failure must not accidentally reuse the first encoder's stale chunks. */
async function recordAttempt(opts:DirectorOptions,frames:number,mimeType:string,status:(s:string)=>void,cancelled:()=>boolean,small=false):Promise<Blob>{
  const audio=new SfxEngine((opts.seed^0x5f3759df)>>>0);
  let mixed:MediaStream|undefined,stream:MediaStream|undefined,recorder:MediaRecorder|undefined,rec:HTMLCanvasElement|undefined;
  try{
    mixed=audio.recordingStream();
    rec=document.createElement('canvas');rec.width=small?540:720;rec.height=small?960:1280;
    // WebView/Chromium may not request paint for a detached canvas under
    // load. Mount a tiny, non-interactive preview and request each frame.
    rec.style.cssText='position:fixed;left:0;top:0;width:2px;height:4px;pointer-events:none;z-index:2147483647;opacity:.02';
    document.body.append(rec);
    const rc=rec.getContext('2d',{alpha:false});
    if(!rc||!rec.captureStream)throw new Error('Canvas recording is unavailable');
    const replay=new Director({...opts,sfx:audio,onComplete:undefined});
    replay.render(rc);stream=rec.captureStream(30);
    const captureTrack=stream.getVideoTracks()[0] as CanvasCaptureMediaStreamTrack|undefined;
    if(!captureTrack)throw new Error('WebView provided no video track');
    for(const track of mixed.getAudioTracks())stream.addTrack(track);
    const active=new MediaRecorder(stream,{mimeType,videoBitsPerSecond:4_200_000,audioBitsPerSecond:128_000});recorder=active;
    const chunks:Blob[]=[];let encoderError:Error|undefined;
    let rejectStart:(reason:Error)=>void=()=>{};
    const stopped=new Promise<void>(resolve=>{
      active.onstop=()=>resolve();
      active.onerror=e=>{
        encoderError=new Error((e as Event&{error?:DOMException}).error?.message??'Video encoder failed');
        rejectStart(encoderError);resolve();
      };
    });
    active.ondataavailable=e=>{if(e.data.size)chunks.push(e.data);};
    await withTimeout(new Promise<void>((resolve,reject)=>{rejectStart=reject;active.onstart=()=>resolve();active.start(1000);replay.render(rc);captureTrack.requestFrame?.();}),5000,'Encoder startup timed out');
    let frame=0,last=performance.now(),acc=0,renderAt=0,painted=0;
    while(replay.phase!=='finished'){
      checkActive(cancelled);if(encoderError)throw encoderError;
      if(active.state==='inactive')throw new Error('Encoder stopped before the match finished');
      const now=await new Promise<number>(resolve=>requestAnimationFrame(resolve));
      acc+=Math.min(.25,(now-last)/1000);last=now;
      while(acc>=DT&&replay.phase!==('finished' as string)){replay.stepFrame(DT);frame++;acc-=DT;}
      if(now-renderAt>=29||replay.phase===('finished' as string)){
        replay.render(rc);captureTrack.requestFrame?.();renderAt=now;painted++;
        status('RECORDING '+Math.min(99,Math.round(frame/Math.max(1,frames)*100))+'% · '+mimeType.split(';')[0]);
        if(nativeVideo&&frame>300&&painted<frame/60*15)throw new Error('WebView capture too slow for a complete video');
      }
    }
    // Let the capture track consume the final rendered frame before stopping.
    await new Promise<void>(resolve=>setTimeout(resolve,80));
    if(active.state!=='inactive')active.stop();
    await withTimeout(stopped,15000,'Video encoder did not finish');
    if(encoderError)throw encoderError;
    const mime=(active.mimeType||mimeType).split(';')[0];
    const blob=new Blob(chunks,{type:mime});
    if(blob.size<1024||painted<replay.timelineT*15)throw new Error('Encoder returned incomplete or too-slow video data');
    return blob;
  }finally{
    if(recorder&&recorder.state!=='inactive')recorder.stop();
    stream?.getTracks().forEach(t=>t.stop());mixed?.getTracks().forEach(t=>t.stop());rec?.remove();
    await audio.closeRecording().catch(()=>undefined);
  }
}
export async function recordVideo(opts:DirectorOptions,frames:number,status:(s:string)=>void,cancelled:()=>boolean):Promise<Blob>{
  if(typeof MediaRecorder==='undefined')throw new Error('This WebView does not support MediaRecorder');
  const errors:string[]=[];
  for(const mimeType of TYPES){
    checkActive(cancelled);
    if(!MediaRecorder.isTypeSupported(mimeType))continue;
    try{return await recordAttempt(opts,frames,mimeType,status,cancelled,errors.length>0);}
    catch(e){checkActive(cancelled);errors.push(mimeType+': '+videoError(e));status('RETRYING VIDEO ENCODER · '+videoError(e));}
  }
  throw new Error(errors.join(' | ')||'No supported MP4 or WebM encoder');
}
/** Android fallback is independent of WebView MediaRecorder/captureStream and
 * its optional codecs. One JPEG at a time crosses the bridge; native H.264
 * and AAC are muxed into a Gallery-compatible MP4. No giant base64 payload. */
async function nativeEncode(opts:DirectorOptions,frames:number,name:string,status:(s:string)=>void,cancelled:()=>boolean):Promise<CachedVideo>{
  const path=cachePath(name,'mp4'),audioPath=path+'.wav';
  const audio=new SfxEngine((opts.seed^0x5f3759df)>>>0);audio.muted=true;
  const replay=new Director({...opts,sfx:audio,onComplete:undefined});
  const canvas=document.createElement('canvas');canvas.width=540;canvas.height=960;
  const ctx=canvas.getContext('2d',{alpha:false});if(!ctx)throw new Error('Native recording canvas unavailable');
  try{
    await ArenaVideo.beginEncoding({path,width:540,height:960,fps:30});
    let frame=0;
    while(replay.phase!=='finished'){
      checkActive(cancelled);
      replay.stepFrame(DT);replay.stepFrame(DT);replay.render(ctx);
      const jpeg=await new Promise<Blob>((resolve,reject)=>canvas.toBlob(b=>b?resolve(b):reject(new Error('Canvas frame failed')),'image/jpeg',.82));
      await ArenaVideo.appendFrame({jpeg:await base64(jpeg),frame:frame++});
      if(frame%15===0)status('RECORDING · NATIVE MP4 '+Math.min(99,Math.round(frame*200/Math.max(1,frames)))+'%');
    }
    status('MIXING VIDEO AUDIO...');
    const wav=audio.renderWav(replay.timelineT);
    await writeChunks(new Blob([new Uint8Array(wav)],{type:'audio/wav'}),audioPath,status);
    await ArenaVideo.finishEncoding({audioPath});
    return await readyVideo(path,'video/mp4',frame/30);
  }catch(e){await ArenaVideo.abortEncoding().catch(()=>undefined);await deleteCache(path);throw e;}
  finally{await deleteCache(audioPath);}
}
export async function recordNativeVideo(opts:DirectorOptions,frames:number,name:string,status:(s:string)=>void,cancelled:()=>boolean):Promise<CachedVideo>{
  const errors:string[]=[];
  if(typeof MediaRecorder!=='undefined'){
    for(const mimeType of TYPES){
      checkActive(cancelled);if(!MediaRecorder.isTypeSupported(mimeType))continue;
      try{
        const blob=await recordAttempt(opts,frames,mimeType,status,cancelled);
        return await cacheVideo(blob,name,status,frames/60);
      }catch(e){checkActive(cancelled);errors.push(mimeType+': '+videoError(e));status('RETRYING ENCODER · '+videoError(e));if(/too slow|too-slow|incomplete video/i.test(videoError(e)))break;}
    }
  }
  try{status('WEBVIEW ENCODER UNAVAILABLE · USING NATIVE MP4');return await nativeEncode(opts,frames,name,status,cancelled);}
  catch(e){throw new Error('Native MP4: '+videoError(e)+(errors.length?' | WebView: '+errors.join(' | '):''));}
}
