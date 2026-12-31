import { ARENA } from '../config/layout';

/** Deterministic clipped Voronoi tessellation, shared by physics and rendering. */
export const GRID_COLS = 14;
export const GRID_ROWS = 16;
export const CELL_W = ARENA.w / GRID_COLS;
export const CELL_H = ARENA.h / GRID_ROWS;
export interface Point { x: number; y: number }
export interface CellEdge { a: Point; b: Point; neighbor: number; nx: number; ny: number }
export interface Cell { center: Point; polygon: Point[]; edges: CellEdge[]; neighbors: number[] }
const N = GRID_COLS * GRID_ROWS;
const right = ARENA.x + ARENA.w, bottom = ARENA.y + ARENA.h;
const noise = (n: number) => { const f = Math.sin(n * 127.1 + 311.7) * 43758.5453; return f - Math.floor(f) - 0.5; };
const sites: Point[] = Array.from({length:N}, (_, i) => ({
  x: ARENA.x + (i % GRID_COLS + 0.5 + noise(i * 2) * 0.42) * CELL_W,
  y: ARENA.y + (Math.floor(i / GRID_COLS) + 0.5 + noise(i * 2 + 1) * 0.42) * CELL_H,
}));

/** Constant-size neighborhood: jitter is under 0.21 cell, so a nearest site
 * cannot be farther than one logical row or column from the containing bin. */
export function nearestCell(x: number, y: number): number {
  const c = Math.max(0, Math.min(GRID_COLS - 1, Math.floor((x - ARENA.x) / CELL_W)));
  const r = Math.max(0, Math.min(GRID_ROWS - 1, Math.floor((y - ARENA.y) / CELL_H)));
  let best = r * GRID_COLS + c, dist = Infinity;
  for (let rr = Math.max(0, r - 1); rr <= Math.min(GRID_ROWS - 1, r + 1); rr++) {
    for (let cc = Math.max(0, c - 1); cc <= Math.min(GRID_COLS - 1, c + 1); cc++) {
      const i = rr * GRID_COLS + cc, p = sites[i];
      const d = (x - p.x) ** 2 + (y - p.y) ** 2;
      if (d < dist) { best = i; dist = d; }
    }
  }
  return best;
}
export function cellAt(x: number, y: number): number {
  return x >= ARENA.x && y >= ARENA.y && x < right && y < bottom ? nearestCell(x, y) : -1;
}
function clip(poly: Point[], nx: number, ny: number, d: number): Point[] {
  const out: Point[] = [];
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i], b = poly[(i + 1) % poly.length];
    const da = a.x * nx + a.y * ny - d, db = b.x * nx + b.y * ny - d;
    if (da <= 1e-8) out.push(a);
    if ((da < 0) !== (db < 0)) {
      const t = da / (da - db);
      out.push({ x:a.x + (b.x-a.x)*t, y:a.y+(b.y-a.y)*t });
    }
  }
  return out;
}
export const CELLS: Cell[] = sites.map((p, i) => {
  let polygon: Point[] = [{x:ARENA.x,y:ARENA.y},{x:right,y:ARENA.y},{x:right,y:bottom},{x:ARENA.x,y:bottom}];
  for (let j = 0; j < N; j++) {
    if (j === i) continue;
    const q = sites[j], nx=q.x-p.x, ny=q.y-p.y;
    polygon = clip(polygon,nx,ny,(q.x*q.x+q.y*q.y-p.x*p.x-p.y*p.y)/2);
  }
  const edges: CellEdge[] = [];
  for(let k=0;k<polygon.length;k++){
    const a=polygon[k], b=polygon[(k+1)%polygon.length];
    const len=Math.hypot(b.x-a.x,b.y-a.y);
    if(len<1e-5)continue;
    const nx=(b.y-a.y)/len, ny=-(b.x-a.x)/len;
    const mx=(a.x+b.x)/2, my=(a.y+b.y)/2;
    const neighbor=cellAt(mx+nx*0.01,my+ny*0.01);
    edges.push({a,b,neighbor:neighbor===i?-1:neighbor,nx,ny});
  }
  return {center:p,polygon,edges,neighbors:edges.map(e=>e.neighbor).filter(n=>n>=0)};
});

/** Enumerate every polygon intersected by a segment, including very short
 * corner crossings. Exact exit intersections avoid endpoint-only tunneling. */
export function traceCells(x: number,y: number,ex: number,ey: number,
  visit:(idx:number,edge:CellEdge|null,t:number)=>boolean): void {
  const dx=ex-x, dy=ey-y;
  const distance=Math.hypot(dx,dy);
  if(distance<1e-9){visit(cellAt(x,y),null,0);return;}
  let u=0, idx=cellAt(x,y), entered:CellEdge|null=null;
  const epsilon=1e-5/distance;
  for(let guard=0;guard<=N+2;guard++){
    if(!visit(idx,entered,u)||idx<0)return;
    let exit=Infinity, edge:CellEdge|null=null;
    for(const e of CELLS[idx].edges){
      const den=dx*e.nx+dy*e.ny;
      if(den<=1e-10)continue;
      const hit=((e.a.x-x)*e.nx+(e.a.y-y)*e.ny)/den;
      if(hit>=u-epsilon && hit<exit){exit=hit;edge=e;}
    }
    if(!edge||exit>1)return;
    u=Math.max(u,exit);
    const probe=u+epsilon;
    idx=cellAt(x+dx*probe,y+dy*probe);
    if(idx===-1 && edge.neighbor>=0 && u<1-epsilon)idx=edge.neighbor;
    if(idx===cellAt(x+dx*(u-epsilon),y+dy*(u-epsilon)))idx=edge.neighbor;
    entered=edge;
    if(u>=1){visit(cellAt(ex,ey),edge,1);return;}
  }
}
