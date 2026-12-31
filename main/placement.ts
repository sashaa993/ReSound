import type {Prefs} from '../shared'

export type Point={x:number;y:number}
export type Rect=Point & {width:number;height:number}
export function widgetSize(scale:number){
  return {width:Math.round(364*scale/100),height:Math.round(142*scale/100)}
}
export function keepOnScreen(box:Rect,area:Rect):Rect{
  const fit=(n:number,base:number,space:number)=>Math.round(Math.max(base,Math.min(n,base+space)))
  return {...box,x:fit(box.x,area.x,area.width-box.width),y:fit(box.y,area.y,area.height-box.height)}
}
export function placement(p:Pick<Prefs,'size'|'corner'|'overlayX'|'overlayY'>,area:Rect){
  const {width,height}=widgetSize(p.size)
  const free=p.corner==='free'
  const x=free?p.overlayX:area.x+(p.corner.endsWith('r')?area.width-width-22:22)
  const y=free?p.overlayY:area.y+(p.corner.startsWith('b')?area.height-height-22:22)
  return keepOnScreen({width,height,x,y},area)
}
