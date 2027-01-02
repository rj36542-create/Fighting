/** Evaluate the existing uncapped power curves at completed hit pairs. */
export const pairedHits=(hits:number)=>2*Math.floor(hits/2);
export const armorReach=(hits:number)=>3+pairedHits(hits);
export const laserCount=(hits:number)=>2+Math.floor(Math.sqrt(pairedHits(hits)));
export const laserWidth=(hits:number,base:number)=>base+2*Math.sqrt(pairedHits(hits));
export const laserBounces=(hits:number)=>2+Math.floor(Math.sqrt(2*pairedHits(hits)));
export const pullRadius=(hits:number)=>2.4+.18*pairedHits(hits);
