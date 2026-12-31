import {ArtworkScan,pictureFile,picturePath} from './artwork'
import {DatabaseSync} from 'node:sqlite'
import * as fs from 'node:fs'
import * as f from 'node:fs/promises'
import {join,resolve,dirname,extname,basename,sep} from 'node:path'
import {Worker} from 'node:worker_threads'
import {createHash} from 'node:crypto'
import {initial,formats,normalizePrefs,Track,LibraryState,extMime} from '../shared'

const key=(s:string)=>process.platform==='win32'?resolve(s).toLowerCase():resolve(s)
const ext=(s:string)=>extname(s).slice(1).toLowerCase()
export const audioPath=(s:string)=>formats.includes(ext(s))
export function parseM3U(text:string,file:string){
  return text.replace(/^\uFEFF/,'').split(/\r?\n/).map(x=>x.trim()).filter(x=>x&&!x.startsWith('#')&&!/^(?:\w+:\/\/|[\\/]{2})/.test(x)&&audioPath(x)).map(x=>resolve(dirname(file),x))
}
export function exportM3U(tracks:Track[]){
  return '#EXTM3U\r\n'+tracks.filter(t=>t.path&&!t.remote).map(t=>'#EXTINF:'+Math.round(t.duration)+','+[t.artist,t.title].filter(Boolean).join(' - ').replace(/[\r\n]/g,' ')+'\r\n'+t.path+'\r\n').join('')
}
export function rangeFor(raw:string|null,size:number){
  if(!raw)return {start:0,end:size-1}
  const m=/^bytes=(\d*)-(\d*)$/.exec(raw)
  if(!m||(!m[1]&&!m[2]))return
  const start=m[1]?Number(m[1]):Math.max(0,size-Number(m[2]))
  const end=m[2]&&m[1]?Math.min(size-1,Number(m[2])):size-1
  if(start>=size||end<start)return
  return {start,end}
}
export async function localResponse(file:string,req:Request,mime?:string){
  const {size}=await f.stat(file)
  const raw=req.headers.get('range'),r=rangeFor(raw,size)
  if(!r)return new Response(null,{status:416,headers:{'Content-Range':'bytes */'+size}})
  const {start,end}=r
  const headers=new Headers({'Content-Type':mime||extMime[ext(file)]||'application/octet-stream','Content-Length':String(end-start+1),'Accept-Ranges':'bytes','Cache-Control':mime==='image/jpeg'?'private, max-age=604800':'no-store','X-Content-Type-Options':'nosniff'})
  if(raw)headers.set('Content-Range','bytes '+start+'-'+end+'/'+size)
  const body=req.method==='HEAD'||!size?null:fs.ReadStream.toWeb(fs.createReadStream(file,r)) as ReadableStream
  return new Response(body,{status:raw?206:200,headers})
}
type Entry={id:string; file:string; stamp:string; tags:string; origin:string; override:string; missing:number}
type Root={path:string;copy:boolean}
export class Library{
  db:DatabaseSync
  watchers:fs.FSWatcher[]=[]
  busy=Promise.resolve() as Promise<any>
  constructor(public dir:string,public thumbnail:(input:Buffer)=>Buffer|Promise<Buffer>,public onChange=()=>{}){
    fs.mkdirSync(join(dir,'Covers'),{recursive:true})
    fs.mkdirSync(join(dir,'Music'),{recursive:true})
    this.db=new DatabaseSync(join(dir,'ReSound.sqlite'))
    this.db.exec('PRAGMA journal_mode=WAL; PRAGMA synchronous=NORMAL; CREATE TABLE IF NOT EXISTS tracks(id TEXT PRIMARY KEY, file TEXT, stamp TEXT, tags TEXT, origin TEXT, override TEXT DEFAULT "{}", missing INTEGER DEFAULT 0); CREATE INDEX IF NOT EXISTS files ON tracks(file); CREATE TABLE IF NOT EXISTS kv(name TEXT PRIMARY KEY, json TEXT NOT NULL);'.replace('"{}"',"'{}'"))
  }
  get<T>(name:string,def:T):T{const row=this.db.prepare('select json from kv where name=?').get(name);return row?JSON.parse(String(row.json)):def}
  set(name:string,value:any){this.db.prepare('INSERT OR REPLACE INTO kv VALUES(?,?)').run(name,JSON.stringify(value))}
  state(){const s=this.get<LibraryState>('state',initial());s.prefs=normalizePrefs(s.prefs);return s}
  roots(){return this.get<Root[]>('folders',[])}
  entry(id:string){return this.db.prepare('select * from tracks where id=?').get(id) as Entry|undefined}
  track(r:Entry):Track{
    const tags=JSON.parse(r.tags),over=JSON.parse(r.override)
    delete tags.coverStamp
    return {...tags,...over,automaticCover:tags.cover||'',customCover:Object.hasOwn(over,'cover'),
      coverSource:tags.coverSource||(tags.cover?'embedded':undefined),missing:Boolean(r.missing),path:r.file,copy:!!r.origin}
  }
  async readCover(path:string){return pictureFile(path,b=>this.cover(b))}
  setCovers(ids:string[],cover:string|null,preserve=false){
    if(cover!==null&&cover!==''){
      const id=/^resound:\/\/app\/cover\/([a-f0-9]{64})$/.exec(cover)?.[1]
      if(!id||!fs.existsSync(join(this.dir,'Covers',id+'.jpg')))throw Error('Missing cover')
    }
    const get=this.db.prepare('select override from tracks where id=?')
    const put=this.db.prepare('update tracks set override=? where id=?')
    let changed=0
    this.db.exec('BEGIN IMMEDIATE')
    try{
      for(const id of new Set(ids)){
        const row=get.get(id)
        if(!row)continue
        const changes=JSON.parse(String(row.override))
        if(preserve&&Object.hasOwn(changes,'cover'))continue
        if(cover===null)delete changes.cover
        else changes.cover=cover
        put.run(JSON.stringify(changes),id);changed++
      }
      this.db.exec('COMMIT')
    }catch(error){this.db.exec('ROLLBACK');throw error}
    return changed
  }
  all(){return (this.db.prepare('select * from tracks order by rowid desc').all() as Entry[]).map(r=>this.track(r))}
  edit(id:string,patch:Partial<Track>){
    const row=this.entry(id)
    if(!row)return
    const changes=JSON.parse(row.override)
    for(const k of ['title','artist','album','genre'] as const)if(typeof patch[k]==='string')changes[k]=patch[k]!.trim().slice(0,512)
    if(!changes.title)delete changes.title
    this.db.prepare('update tracks set override=? where id=?').run(JSON.stringify(changes),id)
  }
  forget(ids:string[]){
    const ignored=new Set(this.get<string[]>('ignore',[]))
    const del=this.db.prepare('DELETE FROM tracks WHERE id=?')
    for(const id of ids){const row=this.entry(id);if(row){ignored.add(key(row.origin||row.file));del.run(id)}}
    this.set('ignore',[...ignored])
  }
  async cover(bytes:Buffer){
    const id=createHash('sha256').update(bytes).digest('hex')
    const file=join(this.dir,'Covers',id+'.jpg')
    if(!fs.existsSync(file)){const jpg=await this.thumbnail(bytes);if(!jpg.length)return '';await f.writeFile(file,jpg)}
    return 'resound://app/cover/'+id
  }
  async lyrics(id:string){
    const r=this.entry(id)
    if(r)for(const path of [r.origin,r.file].filter(Boolean))for(const suffix of ['.lrc','.txt']){
      const file=path.slice(0,-extname(path).length)+suffix
      try{if((await f.stat(file)).size<1e6)return await f.readFile(file,'utf8')}catch{}
    }
    return ''
  }
  watch(){
    this.watchers.splice(0).forEach(w=>w.close())
    let timer:NodeJS.Timeout
    for(const root of this.roots())try{
      const watcher=fs.watch(root.path,{recursive:true},(_,file)=>{
        if(file&&ext(file)&&!audioPath(file)&&!picturePath(file)&&!this.allowsDirectory(file))return
        clearTimeout(timer);timer=setTimeout(()=>this.onChange(),1100)
      })
      watcher.on('error',()=>watcher.close());this.watchers.push(watcher)
    }catch{}
  }
  allowsDirectory(file:string){return !/\.(jpe?g|png|txt|lrc|m3u8?|tmp|sqlite(-wal|-shm)?)$/i.test(file)}
  scan(paths:string[]=[],copy=false,remember=true,progress=(n:number)=>{}){
    return this.busy=this.busy.catch(()=>{}).then(()=>this.run(paths,copy,remember,progress))
  }
  private async run(paths:string[],copy:boolean,remember:boolean,progress:(n:number)=>void){
    const auto=!paths.length,roots=this.roots(),ignored=new Set(this.get<string[]>('ignore',[]))
    const artwork=new ArtworkScan(data=>this.cover(data))
    const existing=this.db.prepare('select * from tracks').all() as Entry[]
    const index=new Map(existing.slice().sort((a,b)=>b.missing-a.missing).map(r=>[key(r.origin||r.file),r]))
    const cache=new Map(this.get<[string,{stamp:string;id:string}][]>('duplicates',[]))
    const out={added:0,duplicated:0,moved:0,failed:0,ids:[] as string[],changed:false}
    const insert=this.db.prepare('INSERT INTO tracks(id,file,stamp,tags,origin) VALUES(?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET file=excluded.file, stamp=excluded.stamp,tags=excluded.tags,origin=excluded.origin,missing=0')
    const mark=this.db.prepare('update tracks set missing=? where id=?')
    const saveTags=this.db.prepare('update tracks set tags=? where id=?')
    const refreshArt=async(path:string,row:Entry)=>{
      const tags=JSON.parse(row.tags)
      // Covers from 0.1.0 without a source field were embedded in the audio.
      if(tags.cover&&(!tags.coverSource||tags.coverSource==='embedded'))return
      const fresh=await artwork.find(path,tags)
      if(!fresh.cover&&row.origin&&tags.cover)return
      if(tags.cover!==fresh.cover||tags.coverStamp!==fresh.coverStamp){
        saveTags.run(JSON.stringify({...tags,...fresh}),row.id);out.changed=true
      }
    }
    let worker:Worker|undefined,done=0
    const read=(file:string)=>new Promise<any>((ok,fail)=>{
      const w=worker??=new Worker(join(__dirname,'reader.mjs'))
      const error=(e:Error)=>{worker=undefined;fail(e)}
      w.once('error',error)
      w.once('message',data=>{w.off('error',error);ok(data)})
      w.postMessage(file)
    })
    const visit=async(path:string,mode:boolean,root=false):Promise<void>=>{
      const k=key(path)
      if(k===key(this.dir)||k===key(join(this.dir,'Music'))||k.startsWith(key(join(this.dir,'Music'))+(process.platform==='win32'?'\\':'/')))return
      if(auto&&ignored.has(k))return
      try{
        const st=await f.lstat(path)
        if(st.isSymbolicLink())return
        if(st.isDirectory()){
          if(root&&!auto&&remember&&!roots.some(r=>key(r.path)===k))roots.push({path,copy:mode})
          const files=await f.readdir(path,{withFileTypes:true})
          artwork.index(path,files)
          for(const d of files)if(d.isDirectory()||audioPath(d.name))await visit(join(path,d.name),mode)
          return
        }
        if(!audioPath(path)||!st.isFile())return
        ignored.delete(k)
        if(++done%25===0)progress(done)
        const stamp=st.size+':'+st.mtimeMs,prev=index.get(k),duplicate=cache.get(k)
        if(prev&&prev.stamp===stamp&&(!prev.origin||fs.existsSync(prev.file))){
          if(prev.missing){mark.run(0,prev.id);out.changed=true}
          await refreshArt(path,prev)
          out.ids.push(prev.id);if(!auto)out.duplicated++;return
        }
        if(duplicate?.stamp===stamp){
          const orig=this.entry(duplicate.id)
          if(orig&&!orig.missing&&fs.existsSync(orig.file)){out.duplicated++;out.ids.push(orig.id);return}
        }
        const data=await read(path)
        if(!data){if(prev&&!prev.origin){mark.run(1,prev.id);out.changed=true}out.failed++;return}
        const {tags,picture}=data,id=tags.id
        if(prev&&prev.id!==id&&!prev.origin){mark.run(1,prev.id);out.changed=true}
        const current=this.entry(id)
        if(current&&!current.missing&&key(current.file)!==k&&fs.existsSync(current.file)&&!(current.origin&&key(current.origin)===k)){
          out.duplicated++;cache.set(k,{id,stamp});out.ids.push(id);return
        }
        let dest=path
        if(mode){
          dest=join(this.dir,'Music',id+'.'+ext(path))
          try{await f.copyFile(path,dest,fs.constants.COPYFILE_EXCL)}catch(e:any){if(e.code!=='EEXIST')throw e}
        }
        let cover=''
        if(picture)try{cover=await this.cover(Buffer.from(picture))}catch{}
        const art=cover?{cover,coverSource:'embedded'}:await artwork.find(path)
        insert.run(id,dest,stamp,JSON.stringify({...tags,added:current?JSON.parse(current.tags).added:Date.now(),...art}),mode?path:'')
        cache.delete(k);out.ids.push(id);out.changed=true
        current?out.moved++:out.added++
      }catch{out.failed++}
    }
    try{
      if(auto){
        for(const row of existing){
          let missing=0
          try{await f.access(row.file)}catch{missing=1}
          if(missing!==row.missing&&(missing||row.origin)){mark.run(missing,row.id);out.changed=true}
          if(!missing&&row.origin&&!roots.some(r=>key(row.origin).startsWith(key(r.path)+sep)))await refreshArt(row.origin,row)
          if(!missing&&!row.origin&&!roots.some(r=>key(row.file).startsWith(key(r.path)+sep)))await visit(row.file,false)
        }
        for(const root of roots)await visit(root.path,root.copy,true)
      }else for(const path of paths)await visit(resolve(path),copy,true)
    }finally{if(worker)await (worker as Worker).terminate()}
    this.set('ignore',[...ignored]);this.set('duplicates',[...cache])
    if(!auto&&remember){this.set('folders',roots);this.watch()}
    return out
  }
  close(){for(const w of this.watchers)w.close();this.db.close()}
}
