import { ARENA, ARENA_GRID } from '../config/layout';

/** Regular four-connected square lattice, shared by physics and rendering. */
export const GRID_COLS = ARENA_GRID.cols;
export const GRID_ROWS = ARENA_GRID.rows;
export const CELL_W = ARENA_GRID.cellW;
export const CELL_H = ARENA_GRID.cellH;
export interface Point { x: number; y: number }
export interface CellEdge { a: Point; b: Point; neighbor: number; nx: number; ny: number }
export interface Cell { center: Point; edges: CellEdge[]; neighbors: number[] }
const N = GRID_COLS * GRID_ROWS;
const right = ARENA.x + ARENA.w, bottom = ARENA.y + ARENA.h;
export function nearestCell(x:number,y:number){
  const col=Math.max(0,Math.min(GRID_COLS-1,Math.floor((x-ARENA.x)/CELL_W)));
  const row=Math.max(0,Math.min(GRID_ROWS-1,Math.floor((y-ARENA.y)/CELL_H)));
  return row*GRID_COLS+col;
}
export function cellAt(x:number,y:number){
  return x>=ARENA.x&&x<right&&y>=ARENA.y&&y<bottom
    ?Math.floor((y-ARENA.y)/CELL_H)*GRID_COLS+Math.floor((x-ARENA.x)/CELL_W):-1;
}
export const CELLS:Cell[]=Array.from({length:N},(_,i)=>{
  const x=ARENA.x+i%GRID_COLS*CELL_W,y=ARENA.y+Math.floor(i/GRID_COLS)*CELL_H;
  const a={x,y},b={x:x+CELL_W,y},c={x:b.x,y:y+CELL_H},d={x,y:c.y};
  const edges=[
    {a,b,nx:0,ny:-1,neighbor:i>=GRID_COLS?i-GRID_COLS:-1},
    {a:b,b:c,nx:1,ny:0,neighbor:i%GRID_COLS===GRID_COLS-1?-1:i+1},
    {a:c,b:d,nx:0,ny:1,neighbor:i+GRID_COLS<N?i+GRID_COLS:-1},
    {a:d,b:a,nx:-1,ny:0,neighbor:i%GRID_COLS?i-1:-1}
  ];
  return {center:{x:x+CELL_W/2,y:y+CELL_H/2},edges,neighbors:edges.map(e=>e.neighbor).filter(n=>n>=0)};
});

/** Walk exact grid crossings, resolving a corner against both blocking faces. */
export function traceCells(x:number,y:number,ex:number,ey:number,
 visit:(i:number,edge:CellEdge|null,u:number)=>boolean){
 let id=cellAt(x,y);
 if(!visit(id,null,0)||id<0)return;
 const end=cellAt(ex,ey);
 if(end===id)return;
 const dx=ex-x,dy=ey-y,h=dx>0?1:3,v=dy>0?2:0;
 const stepX=dx?CELL_W/Math.abs(dx):Infinity,stepY=dy?CELL_H/Math.abs(dy):Infinity;
 let tx=dx?(CELLS[id].edges[h].a.x-x)/dx:Infinity;
 let ty=dy?(CELLS[id].edges[v].a.y-y)/dy:Infinity;
 while(id!==end&&id>=0){
   const u=Math.min(tx,ty);
   if(u>1+1e-9)return;
   const edge:CellEdge=CELLS[id].edges[tx<=ty?h:v];
   if(tx<=ty)tx+=stepX;else ty+=stepY;
   id=edge.neighbor;
   if(!visit(id,edge,Math.max(0,u)))return;
 }
}
