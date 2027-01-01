import type {SfxEngine} from '../audio/sfxEngine';
/** Explicit user opt-in. No canvas stream or audio tap exists before start().
 * Frames are submitted at 30Hz; MediaRecorder encoding happens asynchronously. */
export class LiveMatchRecorder {
  private recorder?:MediaRecorder;
  private stream?:MediaStream;
  private releaseAudio?:()=>void;
  private last=-Infinity;
  private chunks:Blob[]=[];
  private result?:Promise<Blob|null>;
  active=false;
  start(canvas:HTMLCanvasElement,audio:SfxEngine):void {
    if(this.active)return;
    if(typeof MediaRecorder==='undefined'||!canvas.captureStream)throw new Error('Live capture unavailable. Full replay export is available after the match.');
    const mime=['video/mp4','video/webm;codecs=vp8,opus','video/webm'].find(x=>MediaRecorder.isTypeSupported(x));
    if(!mime)throw new Error('No live recorder codec. Use full replay export after the match.');
    try{
      this.stream=canvas.captureStream(0);
      const track=this.stream.getVideoTracks()[0] as CanvasCaptureMediaStreamTrack|undefined;
      if(!track?.requestFrame)throw new Error('Manual frame capture unavailable; use replay export.');
      const tap=audio.liveRecordingTap();this.releaseAudio=tap.release;
      tap.stream.getAudioTracks().forEach(t=>this.stream!.addTrack(t));
      const r=new MediaRecorder(this.stream,{mimeType:mime,videoBitsPerSecond:2_000_000,audioBitsPerSecond:96_000});this.recorder=r;
      this.chunks=[];this.last=-Infinity;
      this.result=new Promise(resolve=>{
        r.ondataavailable=e=>{if(e.data.size)this.chunks.push(e.data);};
        r.onstop=()=>{const blob=new Blob(this.chunks,{type:r.mimeType.split(';')[0]});this.cleanup();resolve(blob.size>1024?blob:null);};
        r.onerror=()=>{this.cleanup();resolve(null);};
      });
      r.start(1000);this.active=true;
    }catch(e){this.cleanup();throw e;}
  }
  submit(ts:number):number {
    if(!this.active||this.recorder?.state!=='recording'||ts-this.last<1000/30-.001)return 0;
    this.last=ts;const t=performance.now();
    (this.stream?.getVideoTracks()[0] as CanvasCaptureMediaStreamTrack|undefined)?.requestFrame?.();
    return performance.now()-t;
  }
  pause(){if(this.recorder?.state==='recording')this.recorder.pause();}
  resume(){if(this.recorder?.state==='paused'){this.last=-Infinity;this.recorder.resume();}}
  stop():Promise<Blob|null>{
    if(this.active&&this.recorder?.state!=='inactive')this.recorder?.stop();
    this.active=false;return this.result??Promise.resolve(null);
  }
  private cleanup(){
    this.active=false;this.stream?.getVideoTracks().forEach(t=>t.stop());
    this.releaseAudio?.();this.releaseAudio=undefined;this.stream=undefined;this.recorder=undefined;this.chunks=[];
  }
}
