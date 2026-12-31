import {randomUUID,createHash} from 'node:crypto'
import {Track,formats} from '../shared'
import type {Library} from './library'
type KeyStore={isEncryptionAvailable:()=>boolean;encryptString:(s:string)=>Buffer;decryptString:(b:Buffer)=>string}
type Server={id:string;name:string;base:string;key:string}
type Media={track:Track;song:string;art?:string}
export interface Source {
  capabilities:ReadonlyArray<string>
  search(q:string):Promise<Media[]>
  open(item:Media,art:boolean,req:Request):Promise<Response>
}
export function normalizeBase(s:string){
  const u=new URL(s.trim())
  if(u.username||u.password||u.search||u.hash||!(u.protocol==='https:'||u.protocol==='http:'&&['127.0.0.1','localhost','[::1]'].includes(u.hostname)))throw Error('HTTPS required')
  return u.href.replace(/\/+$/,'')
}
export class OpenSubsonic implements Source {
  capabilities=['search3','getAlbum','getArtist','stream','getCoverArt','apiKey']
  constructor(private server:Server,private secret:()=>string){}
  private url(method:string,params:Record<string,string>){
    const u=new URL(this.server.base+'/rest/'+method+'.view')
    u.search=new URLSearchParams({v:'1.16.1',c:'ReSound',f:'json',apiKey:this.secret(),...params}).toString()
    return u
  }
  async request(method:string,p:Record<string,string>={}){
    const res=await fetch(this.url(method,p),{signal:AbortSignal.timeout(9000),redirect:'error'})
    if(!res.ok)throw Error('Server error')
    const body=(await res.json() as any)['subsonic-response']
    if(body?.status!=='ok')throw Error('API error')
    return body
  }
  async search(q:string){
    const data=(await this.request('search3',{query:q,artistCount:'2',albumCount:'3',songCount:'60'})).searchResult3||{}
    const songs:any[]=[...(data.song||[])]
    const albums:any[]=[...(data.album||[])]
    if(!songs.length&&!albums.length&&data.artist?.length){
      const a=await this.request('getArtist',{id:data.artist[0].id})
      albums.push(...(a.artist?.album||[]).slice(0,3))
    }
    await Promise.allSettled(albums.slice(0,3).map(async a=>{
      const r=await this.request('getAlbum',{id:a.id});songs.push(...(r.album?.song||[]))
    }))
    const items=new Map<string,Media>()
    for(const s of songs){
      if(!s.id||!s.title||s.isVideo||!formats.includes(String(s.suffix).toLowerCase()))continue
      const id='r'+createHash('sha256').update(this.server.id+':'+s.id).digest('hex')
      const track:Track={id,remote:this.server.id,title:String(s.title),artist:String(s.artist||''),album:String(s.album||''),genre:String(s.genre||''),year:Number(s.year)||0,format:String(s.suffix).toUpperCase(),duration:Number(s.duration)||0,cover:s.coverArt?'resound://app/cover/'+id:'',added:0}
      items.set(id,{track,song:String(s.id),art:s.coverArt&&String(s.coverArt)})
    }
    return [...items.values()].slice(0,150)
  }
  async open(item:Media,art:boolean,req:Request){
    const u=art?this.url('getCoverArt',{id:item.art!,size:'500'}):this.url('stream',{id:item.song,format:'raw'})
    const range=req.headers.get('range')
    const ctrl=new AbortController()
    req.signal?.addEventListener('abort',()=>ctrl.abort(),{once:true})
    const t=setTimeout(()=>ctrl.abort(),12000)
    try{
      const response=await fetch(u,{headers:range?{Range:range}:{},signal:ctrl.signal,redirect:'error'})
      const type=response.headers.get('content-type')||''
      if(!response.ok||!(art?/^image\/(png|jpeg|webp)/i:/^(audio\/|application\/(ogg|octet-stream))/i).test(type)){
        await response.body?.cancel();return new Response(null,{status:404})
      }
      const headers=new Headers({'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'})
      for(const h of ['content-length','content-type','accept-ranges','content-range'])if(response.headers.has(h))headers.set(h,response.headers.get(h)!)
      return new Response(response.body,{headers,status:response.status})
    }finally{clearTimeout(t)}
  }
}
export class Sources{
  servers:Server[]
  known=new Map<string,Media>()
  constructor(private db:Library,private vault:KeyStore){
    this.servers=db.get<Server[]>('servers',[])
    for(const m of db.get<Media[]>('linked',[]))if(this.servers.some(s=>s.id===m.track.remote))this.known.set(m.track.id,m)
  }
  names(){return this.servers.map(({name,id})=>({name,id}))}
  adapter(s:Server){return new OpenSubsonic(s,()=>this.vault.decryptString(Buffer.from(s.key,'base64')))}
  async add(name:string,url:string,key:string){
    if(!this.vault.isEncryptionAvailable()||!key.trim())throw Error('Cannot store key')
    const s={id:randomUUID(),base:normalizeBase(url),name:name.trim()||new URL(url).hostname,key:this.vault.encryptString(key.trim()).toString('base64')}
    await this.adapter(s).request('ping')
    this.servers.push(s);this.db.set('servers',this.servers);return this.names()
  }
  remove(id:string){
    this.servers=this.servers.filter(s=>s.id!==id)
    for(const [k,v] of this.known)if(v.track.remote===id)this.known.delete(k)
    this.db.set('servers',this.servers);this.retain();return this.names()
  }
  retain(){
    const s=this.db.state(),ids=new Set([...s.queue,...s.likes,...s.lists.flatMap(v=>v.ids)])
    this.db.set('linked',[...this.known.values()].filter(m=>ids.has(m.track.id)))
    if(this.known.size>1500)for(const id of this.known.keys())if(!ids.has(id)&&this.known.size>1000)this.known.delete(id)
  }
  async search(q:string){
    const tracks:Track[]=[],errors:string[]=[]
    await Promise.all(this.servers.map(async s=>{
      try{for(const m of await this.adapter(s).search(q)){this.known.set(m.track.id,m);tracks.push(m.track)}}catch{errors.push(s.name)}
    }))
    return {tracks,errors}
  }
  async respond(id:string,art:boolean,req:Request){
    const m=this.known.get(id),s=this.servers.find(s=>s.id===m?.track.remote)
    if(!m||!s)throw Error('Disconnected')
    return this.adapter(s).open(m,art,req)
  }
}
