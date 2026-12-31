import React,{useEffect,useState} from 'react'
import {media} from '../shared'
import {store as s} from './store'
const cache=new Map<string,string>()
const failed=new Set<string>()
let busy=Promise.resolve()
async function compute(id:string,signal:AbortSignal){
  if(cache.has(id)||failed.has(id)||signal.aborted)return
  const url=media(id)
  const size=Number((await fetch(url,{method:'HEAD',signal})).headers.get('content-length'))
  if(!size||size>32*1024*1024){failed.add(id);return}
  const data=await (await fetch(url,{signal})).arrayBuffer()
  if(signal.aborted)return
  const ctx=new OfflineAudioContext(1,1,8000)
  const buffer=await ctx.decodeAudioData(data)
  if(signal.aborted)return
  const samples=buffer.getChannelData(0)
  const bins=144,width=samples.length/bins
  const values=Array.from({length:bins},(_,i)=>{
    let sum=0,n=0
    for(let k=Math.floor(i*width);k<Math.floor((i+1)*width);k+=7){
      sum+=samples[k]**2;n++
    }
    return Math.sqrt(sum/Math.max(1,n))
  })
  const max=Math.max(.00001,...values)
  const bars=values.map((v,i)=>{
    const h=Math.max(1,Math.round(9*Math.pow(v/max,.72)))
    return 'M'+(i*3+1.5)+' '+(10-h)+'v'+2*h
  }).join('')
  cache.set(id,bars)
  if(cache.size>60)cache.delete(cache.keys().next().value!)
}
export function useWave(){
 const track=s.current
 const id=track&&!track.remote&&s.p.wave&&track.duration>0&&track.duration<=360&&!s.game?track.id:''
 const [,render]=useState(0)
 useEffect(()=>{
   if(!id||cache.has(id)||failed.has(id)||!s.playing)return
   const c=new AbortController()
   const timer=setTimeout(()=>{
     busy=busy.then(()=>compute(id,c.signal)).then(()=>{if(!c.signal.aborted)render(n=>n+1)}).catch(()=>{if(!c.signal.aborted)failed.add(id)})
   },850)
   return ()=>{clearTimeout(timer);c.abort()}
 },[id,s.playing])
 return cache.get(id)
}
export function Wave({bars,pct}:{bars:string;pct:number}){
 return <svg viewBox="0 0 432 20" preserveAspectRatio="none" aria-hidden="true">
   <path d={bars} stroke="var(--rail)" strokeWidth="1.85"/>
   <path d={bars} stroke="var(--ink)" strokeWidth="1.85" style={{clipPath:'inset(0 '+(100-pct)+'% 0 0)'}}/>
 </svg>
}
