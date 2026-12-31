/** One deterministic, seamless fine-grain tile shared by table and paper cells.
 * Cached as pixels, not a per-frame particle/scratch overlay. */
let paperGrain:HTMLCanvasElement|null=null;
export function paperGrainPattern(ctx:CanvasRenderingContext2D):CanvasPattern|null{
  if(!paperGrain){
    paperGrain=document.createElement('canvas');paperGrain.width=128;paperGrain.height=128;
    const pc=paperGrain.getContext('2d')!,im=pc.createImageData(128,128);
    let state=0x93f48e;
    for(let i=0;i<im.data.length;i+=4){
      state=(Math.imul(state,1664525)+1013904223)>>>0;
      const v=(state>>>24);im.data[i]=im.data[i+1]=im.data[i+2]=v>127?255:0;
      im.data[i+3]=Math.abs(v-128)*1.95;
    }
    pc.putImageData(im,0,0);
  }
  return ctx.createPattern(paperGrain,'repeat');
}

