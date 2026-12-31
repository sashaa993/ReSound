import type {Track} from '../shared'
import {lower} from './core'
export const byArtist=(x:Track)=>x.albumArtist||x.artist
export const albumKey=(x:Track)=>lower(JSON.stringify([byArtist(x),x.album]))
export type Group={key:string;name:string;artist:string;tracks:Track[];cover?:string;year?:number}
export function catalog(tracks:Track[],mode:string){
  const groups=new Map<string,Group>()
  for(const x of tracks){
    const val=mode==='albums'?x.album:mode==='artists'?x.artist:x.genre
    if(!val)continue
    for(const name of mode==='genres'?val.split(/[,;]\s*/).filter(Boolean):mode==='artists'?[...new Set([val,byArtist(x)])]:[val]){
      const key=mode==='albums'?albumKey(x):lower(name)
      let g=groups.get(key)
      if(!g){g={key,name,artist:byArtist(x),tracks:[],year:x.year,cover:x.cover};groups.set(key,g)}
      if(g.tracks.at(-1)!==x)g.tracks.push(x)
      if(!g.cover&&x.cover)g.cover=x.cover
    }
  }
  if(mode==='albums')for(const g of groups.values())g.tracks.sort((a,b)=>(a.no||0)-(b.no||0)||a.title.localeCompare(b.title,undefined,{numeric:true}))
  return [...groups.values()]
}
export function count(n:number,ru:boolean){
  if(!ru)return n+(n===1?' track':' tracks')
  return n+' '+(n%100>=11&&n%100<=14?'треков':n%10===1?'трек':[2,3,4].includes(n%10)?'трека':'треков')
}
export function total(tracks:Track[],ru:boolean){
 const sec=Math.round(tracks.reduce((acc,x)=>acc+x.duration,0))
 const mins=Math.floor(sec/60)
 return !sec?'':mins?(mins>=60?Math.floor(mins/60)+(ru?' ч ':' h '):'')+mins%60+(ru?' мин':' min'):sec+(ru?' с':' s')
}
