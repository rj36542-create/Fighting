import { ARENA, ARENA_GRID, ARENA_CELL, VIEW } from '../config/layout';

/** Regular four-connected square lattice, shared by physics and rendering. */
export let GRID_COLS = ARENA_GRID.cols;
export let GRID_ROWS = ARENA_GRID.rows;
export const CELL_W = ARENA_CELL;
export const CELL_H = ARENA_CELL;
export interface Point { x: number; y: number }
export interface CellEdge { a: Point; b: Point; neighbor: number; nx: number; ny: number }
export interface Cell { center: Point; edges: CellEdge[]; neighbors: number[] }
export const CELLS:Cell[]=[];

/** Resize the shared board for 2, 3 or 4 fighters; mutates live layout and CELLS in place. */
export function setArenaGrid(sideCount: number): void {
  const cols = sideCount >= 4 ? 26 : sideCount >= 3 ? 22 : 18;
  const rows = sideCount >= 4 ? 36 : sideCount >= 3 ? 32 : 26;
  const cell = ARENA_CELL;
  const boardW = cols * cell, boardH = rows * cell;
  const boardX = (VIEW.W - boardW) / 2, boardY = 225;
  ARENA_GRID.cols = cols; ARENA_GRID.rows = rows;
  ARENA_GRID.cellSize = cell; ARENA_GRID.cellW = cell; ARENA_GRID.cellH = cell;
  ARENA_GRID.boardX = boardX; ARENA_GRID.boardY = boardY;
  ARENA_GRID.boardW = boardW; ARENA_GRID.boardH = boardH;
  ARENA.x = boardX; ARENA.y = boardY; ARENA.w = boardW; ARENA.h = boardH;
  GRID_COLS = cols; GRID_ROWS = rows;
  CELLS.length = 0;
  for (let i = 0; i < cols * rows; i++) {
    const x = ARENA.x + (i % cols) * cell, y = ARENA.y + Math.floor(i / cols) * cell;
    const a = { x, y }, b = { x: x + cell, y }, c = { x: b.x, y: y + cell }, d = { x, y: c.y };
    const edges = [
      { a, b, nx: 0, ny: -1, neighbor: i >= cols ? i - cols : -1 },
      { a: b, b: c, nx: 1, ny: 0, neighbor: i % cols === cols - 1 ? -1 : i + 1 },
      { a: c, b: d, nx: 0, ny: 1, neighbor: i + cols < cols * rows ? i + cols : -1 },
      { a: d, b: a, nx: -1, ny: 0, neighbor: i % cols ? i - 1 : -1 },
    ];
    CELLS.push({ center: { x: x + cell / 2, y: y + cell / 2 }, edges, neighbors: edges.map((e) => e.neighbor).filter((n) => n >= 0) });
  }
}
setArenaGrid(2);

export function nearestCell(x:number,y:number){
  const col=Math.max(0,Math.min(GRID_COLS-1,Math.floor((x-ARENA.x)/CELL_W)));
  const row=Math.max(0,Math.min(GRID_ROWS-1,Math.floor((y-ARENA.y)/CELL_H)));
  return row*GRID_COLS+col;
}
export function cellAt(x:number,y:number){
  return x>=ARENA.x&&x<ARENA.x+ARENA.w&&y>=ARENA.y&&y<ARENA.y+ARENA.h
    ?Math.floor((y-ARENA.y)/CELL_H)*GRID_COLS+Math.floor((x-ARENA.x)/CELL_W):-1;
}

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
