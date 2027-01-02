// Land the lower cards first so they never pass through a settled upper row.
export function cardStart(n:number,i:number){
  return n===2?.1+.09*i:.06+.09*((i+n-2)%n);
}
export const LAND=.46*.68;
