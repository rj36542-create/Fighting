// All measurements are in the arena's 1080-wide design space.
export const CUT = Object.freeze({ ink:'#1C1C18', line:3, rim:2, dx:4, dy:5 });

export function installCutoutStyle(style:CSSStyleDeclaration){
  // Match the 9:16 stage in either orientation.
  const unit=(v:number)=>'min('+v/10.8+'vw,'+v/19.2+'dvh)';
  style.setProperty('--cut-ink',CUT.ink);
  style.setProperty('--cut-line',unit(CUT.line));
  style.setProperty('--cut-shadow',unit(CUT.dx)+' '+unit(CUT.dy)+' 0 '+CUT.ink);
}

// Translate in screen axes even for cards that tilt and shards that tumble.
export function castShadow(c:CanvasRenderingContext2D,angle:number,lift=1){
  const x=CUT.dx*lift,y=CUT.dy*lift;
  c.translate(x*Math.cos(angle)+y*Math.sin(angle),y*Math.cos(angle)-x*Math.sin(angle));
  c.fillStyle=CUT.ink;c.strokeStyle=CUT.ink;
}

// A short eased turn followed by a hold, independent of render frequency.
export function snapTurn(t:number,beats:number){
  const phase=t*beats,step=Math.floor(phase),u=Math.min(1,(phase-step)*2.5);
  return (step+1-(1-u)**3)*Math.PI/2;
}
