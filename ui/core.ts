import type {Track,Stats} from '../shared'
export const lower=(s:string)=>s.toLowerCase().replace(/ё/g,'е').normalize('NFKC').trim()
export const searchable=(t:Track)=>lower([t.title,t.artist,t.album,t.genre,t.format].join(' '))
export function closeWord(a:string,b:string){
  if(a===b)return true
  if(a.length<4||Math.abs(a.length-b.length)>1)return false
  if(a.length>b.length)[a,b]=[b,a]
  let i=0
  while(i<a.length&&a[i]===b[i])i++
  if(a.length!==b.length)return a.slice(i)===b.slice(i+1)
  return a.slice(i+1)===b.slice(i+1)||a[i]===b[i+1]&&a[i+1]===b[i]&&a.slice(i+2)===b.slice(i+2)
}
export function matches(text:string,query:string){
  if(text.includes(query))return true
  return query.split(/\s+/).every(word=>text.includes(word)||word.length>=4&&text.split(/[\s,.()/-]+/).some(x=>closeWord(word,x)))
}
export function recommend(items:Track[],stats:Stats,likes:Set<string>,mode:string,current?:Track,game='',date=new Date()){
  const artists=new Map<string,number>(),genres=new Map<string,number>()
  for(const t of items){
    const s=stats[t.id]
    const score=(likes.has(t.id)?3:0)+(s?Math.log1p(s.count+s.seconds/120)+s.repeats*.4-Math.min(s.skips,6)*.6:0)
    if(t.artist)artists.set(t.artist,(artists.get(t.artist)||0)+score)
    if(t.genre)genres.set(t.genre,(genres.get(t.genre)||0)+score)
  }
  const scores=items.filter(t=>!t.missing).map(t=>{
    const s=stats[t.id],days=s?(+date-s.last)/86400000:0
    const base=Number(likes.has(t.id))*2+Math.log1p(s?.count||0)-.7*(s?.skips||0)
    const taste=Math.min(5,(artists.get(t.artist)||0)*.4)+Math.min(3,(genres.get(t.genre)||0)*.16)
    let weight=base+taste
    if(mode==='game')weight=game?(s?.games[game]||0):Object.values(s?.games||{}).reduce((a,b)=>a+b,0)
    if(mode==='forgot')weight=days>=14&&likes.has(t.id)?days:0
    if(mode==='day')weight=s?.hours[Math.floor(date.getHours()/6)]||0
    if(mode==='similar')weight=t.id===current?.id?0:Number(!!t.artist&&t.artist===current?.artist)*3+Number(!!t.genre&&t.genre===current?.genre)*2+Number(!!t.album&&t.album===current?.album)
    return {t,weight}
  })
  return scores.filter(x=>x.weight>0).sort((a,b)=>b.weight-a.weight).slice(0,60).map(x=>x.t)
}
export function lines(text:string){
  const shift=Number(/\[offset:([+-]?\d+)\]/i.exec(text)?.[1]||0)/1000
  const result:{at:number;line:string}[]=[]
  for(const line of text.split(/\r?\n/)){
    const tags=[...line.matchAll(/\[(\d+):(\d+(?:[.:]\d+)?)\]/g)]
    const value=line.replace(/\[[^\]]+\]/g,'').trim()
    if(!value)continue
    for(const [,m,s] of tags)result.push({at:Number(m)*60+Number(s.replace(':','.'))-shift,line:value})
    if(!tags.length)result.push({at:-1,line:value})
  }
  return result.sort((a,b)=>a.at-b.at)
}
export function reorder<T>(items:T[],from:number,to:number){
  const copy=items.slice()
  if(from>=0&&from<copy.length&&to>=0&&to<copy.length)copy.splice(to,0,copy.splice(from,1)[0])
  return copy
}
export function shuffled<T>(arr:T[]){
  const copy=arr.slice()
  for(let i=copy.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[copy[i],copy[j]]=[copy[j],copy[i]]}
  return copy
}
