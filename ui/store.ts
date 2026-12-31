import {initial,LibraryState,Prefs,Track,List,Game,Snapshot,Overlay,defaults,Stat} from '../shared'
import {Player} from './audio'
import {shuffled,reorder,searchable} from './core'
import {useSyncExternalStore} from 'react'
declare global{interface Window{bridge:{call:(name:string,...args:any[])=>Promise<any>;listen:(fn:(name:string,val:any)=>void)=>()=>void}}}
export const call=window.bridge.call
class Signal{
  rev=0
  listeners=new Set<()=>void>()
  touch=()=>{this.rev++;this.listeners.forEach(fn=>fn())}
  listen=(fn:()=>void)=>{this.listeners.add(fn);return ()=>{this.listeners.delete(fn)}}
  version=()=>this.rev
}
class Store extends Signal{
  clock=new Signal()
  seconds=0;duration=0;playing=false;loaded=false;visible=false
  scan:number|null=null
  data:LibraryState=initial()
  folders:Snapshot['folders']=[]
  servers:Snapshot['servers']=[]
  tracks:Track[]=[]
  map=new Map<string,Track>()
  text=new Map<string,string>()
  serversDown:string[]=[]
  results:Track[]=[]
  searching=false
  searchVersion=0
  conflicts:string[]=[]
  login=false
  message=''
  hideTimer?:number
  player!:Player
  saveTimer?:number
  lastSaved=0
  lastWidget=0
  played=0
  counted=false
  lastTrack=''
  game=''
  restore?:{queue:string[];index:number;pos:number;playing:boolean;volume:number;visible:boolean}
  get p(){return this.data.prefs}
  get current(){return this.map.get(this.data.queue[this.data.index])}
  get ru(){return this.p.lang!=='en'}
  t=(ru:string,en:string)=>this.ru?ru:en
  toast=(s:string)=>{this.message=s;clearTimeout(this.hideTimer);this.hideTimer=window.setTimeout(()=>{this.message='';this.touch()},3900);this.touch()}
  fail=()=>this.toast(this.t('Не удалось выполнить действие. Проверьте файл или подключение.','Action failed. Check the file or connection.'))
  async run(action:string,...args:any[]){try{return await call(action,...args)}catch{this.fail()}}
  async init(){
    const snap:Snapshot=await call('load')
    this.data=snap.state;this.servers=snap.servers;this.login=snap.login;this.conflicts=snap.conflicts
    this.receive(snap)
    this.player=new Player()
    const engine=this.player
    engine.configure(this.p)
    engine.onStatus=v=>{
      this.playing=v;this.touch();this.widget()
      if('mediaSession' in navigator)navigator.mediaSession.playbackState=v?'playing':'paused'
      if(v)engine.preload(this.upcoming())
      else this.position()
    }
    engine.onTime=(s,d,el)=>{
      this.seconds=s;this.duration=d;this.clock.touch()
      if(el&&this.p.stats)this.record(el)
      if(Date.now()-this.lastSaved>=5000)this.position()
      if(this.visible&&Date.now()-this.lastWidget>450)this.widget()
    }
    engine.onEnd=cross=>this.next(1,true,cross)
    engine.canAdvance=()=>!!this.upcoming()&&this.p.repeat!==2&&!this.upcoming()?.remote
    engine.onError=device=>{
      if(device&&this.p.sink)this.change({sink:''})
      if(!device&&this.current?.remote){this.current.missing=true;this.touch()}
      this.toast(device?this.t('Проверьте устройство вывода звука','Check the output device'):this.t('Трек недоступен. Проверьте файл, формат или сервер.','Track unavailable. Check the file, format or server.'))
    }
    window.bridge.listen((type,x)=>{
      if(type==='control')this.command(x.a,x.value)
      if(type==='visible'){this.visible=x;if(x)this.widget()}
      if(type==='placement'){this.data.prefs={...this.p,...x};this.save(true)}
      if(type==='profile')this.profile(x)
      if(type==='withCover')this.toast(this.t('Добавлено треков','Tracks added')+' · '+x.added+this.t('   С обложкой','   Covers assigned')+' · '+x.changed)
      if(type==='needTarget')this.toast(this.t('Перетащите изображение на нужный трек.','Drop the image onto a track.'))
      if(type==='badPicture')this.toast(this.t('Выберите одно изображение JPG, PNG или WebP до 16 МБ.','Choose a single JPG, PNG or WebP image up to 16 MB.'))
      if(type==='failure')this.fail()
      if(type==='scan')this.scan=x
      if(type==='library')this.receive(x)
      if(type==='playlist')this.create(x.name,x.ids)
      if(type==='imported')this.toast(this.t('Добавлено ','Added ')+x.added+this.t('   ·   Повторов ','   ·   Duplicates ')+x.duplicated+(x.moved?this.t('   ·   Найдено ','   ·   Relinked ')+x.moved:'')+(x.failed?this.t('   ·   Ошибок ','   ·   Errors ')+x.failed:''))
      this.touch()
    })
    if(navigator.mediaSession){
      for(const [name,fn] of Object.entries({play:()=>this.playing||this.toggle(),pause:()=>engine.pause(),previoustrack:()=>this.next(-1),nexttrack:()=>this.next(1),seekto:(d:any)=>engine.seek(d.seekTime),seekforward:()=>engine.seek(this.seconds+10),seekbackward:()=>engine.seek(this.seconds-10)})){
        try{navigator.mediaSession.setActionHandler(name as MediaSessionAction,fn)}catch{}
      }
    }
    this.loaded=true
    const t=this.current
    if(t&&!t.missing){
      this.seconds=snap.position;this.duration=t.duration
      if(!t.remote)void engine.load(t,snap.position,false)
    }
    this.widget()
    window.addEventListener('beforeunload',()=>{this.flush();this.position()})
    this.touch()
  }
  receive(s:Pick<Snapshot,'tracks'|'folders'>){
    const old=this.current
    this.tracks=s.tracks.filter(t=>!t.remote).sort((a,b)=>b.added-a.added)
    this.map=new Map(s.tracks.map(t=>[t.id,t]))
    this.text=new Map(this.tracks.map(t=>[t.id,searchable(t)]));this.folders=s.folders
    if(this.player&&this.player.deck.track&&!this.current)this.player.reset()
    if(this.player&&this.current){
      const next=this.current
      if(this.player.deck.track?.id===next.id&&(!old||old.cover!==next.cover||old.title!==next.title||old.artist!==next.artist||old.album!==next.album)){
        this.player.deck.track=next
        if('mediaSession' in navigator)this.player.updateSession(next)
      }
      this.widget()
    }
  }
  source(t:Track){return t.remote?this.servers.find(s=>s.id===t.remote)?.name||'OpenSubsonic':this.t('На компьютере','Local')}
  async search(q:string){
    const token=++this.searchVersion
    this.results=[];this.serversDown=[];this.searching=!!q&&!!this.servers.length;this.touch()
    if(!this.searching)return
    const r=await this.run('search',q)
    if(token!==this.searchVersion)return
    this.searching=false
    if(r){this.results=r.tracks;this.serversDown=r.errors;for(const t of this.results)this.map.set(t.id,t)}
    this.touch()
  }
  async disconnect(id:string){
    this.searchVersion++;this.searching=false
    this.removeIds([...this.map.values()].filter(t=>t.remote===id).map(t=>t.id))
    this.results=this.results.filter(t=>t.remote!==id)
    this.servers=await call('disconnect',id);this.touch()
  }
  widget(){
    this.lastWidget=Date.now()
    const val:Overlay={track:this.current,playing:this.playing,current:this.seconds,duration:this.duration,volume:this.p.muted?0:this.p.volume,liked:this.data.likes.includes(this.current?.id||''),theme:this.p.overlayTheme==='sync'?this.p.theme:this.p.overlayTheme,lang:this.p.lang}
    void call('widget',val)
  }
  position(){this.lastSaved=Date.now();void call('position',this.seconds)}
  flush=()=>{
    clearTimeout(this.saveTimer)
    void call('save',this.data).then((c:string[])=>{if(c.join()!==this.conflicts.join()){this.conflicts=c;this.touch()}}).catch(this.fail)
  }
  save(immediate=false){clearTimeout(this.saveTimer);if(immediate)this.flush();else this.saveTimer=window.setTimeout(this.flush,160);this.touch()}
  change(p:Partial<Prefs>){
    this.data.prefs={...this.p,...p};this.player.configure(this.p)
    if(this.visible&&('size' in p||'opacity' in p))void call('widgetSize',this.p.size,this.p.opacity)
    this.save(!('volume' in p||'eq' in p||'opacity' in p||'size' in p));this.widget()
  }
  record(el:number,skip=false){
    const t=this.current
    if(!t||!this.p.stats)return
    const s:Stat=this.data.stats[t.id]??={count:0,skips:0,last:0,seconds:0,repeats:0,hours:[0,0,0,0],games:{}}
    this.played+=el;s.seconds+=el
    if(skip){s.skips++;this.save();return}
    if(!this.counted&&this.played>=Math.min(30,(this.duration||60)*.5)){
      this.counted=true;s.count++;s.last=Date.now()
      s.hours[Math.floor(new Date().getHours()/6)]++
      if(this.lastTrack===t.id)s.repeats++
      this.lastTrack=t.id
      if(this.game)s.games[this.game]=(s.games[this.game]||0)+1
      this.save()
    }
    if(Math.floor(s.seconds/15)>Math.floor((s.seconds-el)/15))this.save()
  }
  resolve(ids:string[]){return ids.map(id=>this.map.get(id)).filter((t):t is Track=>!!t)}
  like(id=this.current?.id){
    if(!id)return
    this.data.likes=this.data.likes.includes(id)?this.data.likes.filter(x=>x!==id):[id,...this.data.likes]
    this.save(true);this.widget()
  }
  create(name:string,ids:string[]=[]){
    const item={id:crypto.randomUUID(),ids,name:name.trim()||this.t('Плейлист','Playlist')}
    this.data.lists.unshift(item);this.save(true);return item
  }
  list(id?:string){return this.data.lists.find(l=>l.id===id)}
  add(l:List,ids:string[]){l.ids=[...new Set([...l.ids,...ids])];this.save(true);this.toast(this.t('Добавлено в «','Added to “')+l.name+(this.ru?'»':'”'))}
  enqueue(ids:string[],first=false){
    const empty=!this.data.queue.length
    if(!ids.length)return
    this.data.queue.splice(first?this.data.index+1:this.data.queue.length,0,...ids)
    if(empty){this.data.index=0;this.switch(false,false)}else this.player.preload(this.upcoming())
    this.save(true);this.toast(this.t('Добавлено в очередь','Added to queue'))
  }
  removeIds(ids:string[]){
    const gone=new Set(ids)
    const filter=(arr:string[])=>arr.filter(i=>!gone.has(i))
    const was=gone.has(this.current?.id||'')
    this.data.likes=filter(this.data.likes);this.data.lists.forEach(l=>l.ids=filter(l.ids))
    this.data.index=filter(this.data.queue.slice(0,this.data.index)).length
    this.data.queue=filter(this.data.queue)
    this.data.index=Math.min(this.data.index,Math.max(0,this.data.queue.length-1))
    for(const id of ids)delete this.data.stats[id]
    if(was)this.switch(false,false)
    this.save(true)
  }
  queueRemove(i:number){
    const d=this.data
    d.queue.splice(i,1)
    if(i<d.index)d.index--
    else if(i===d.index){d.index=Math.min(i,Math.max(0,d.queue.length-1));this.switch(false,this.playing)}
    this.save(true)
  }
  queueMove(i:number,j:number){
    const d=this.data,order=reorder(d.queue.map((_,k)=>k),i,j)
    d.index=order.indexOf(d.index);d.queue=reorder(d.queue,i,j);this.save(true)
  }
  start(arr:Track[],at=0,mix=this.p.shuffle){
    const target=arr[at]
    if(!target||target.missing){this.toast(this.t('Файл недоступен','File unavailable'));return}
    const cut=arr.filter(t=>t&&!t.missing)
    const index=cut.indexOf(target)
    this.skip()
    this.data.queue=(mix?[target,...shuffled(cut.filter((_,i)=>i!==index))]:cut).map(t=>t.id)
    this.data.index=mix?0:index;this.switch()
  }
  skip(){if(this.playing&&this.played>1&&!this.counted)this.record(0,true)}
  switch(cross=false,play=true,pos=0){
    this.counted=false;this.played=0
    const t=this.current
    this.duration=t?.duration||0;this.seconds=pos
    if(t&&!t.missing)void this.player.load(t,pos,play,cross)
    else this.player.reset()
    this.position();this.clock.touch();this.save(true)
  }
  toggle(){
    if(!this.current){if(this.tracks.length)this.start(this.tracks,this.tracks.findIndex(t=>!t.missing));else void this.run('files');return}
    if(this.current.missing)return this.toast(this.t('Файл не найден','File not found'))
    if(this.playing)this.player.pause()
    else if(this.current.id!==this.player.deck.track?.id)this.switch(false,true,this.seconds)
    else void this.player.resume()
  }
  upcoming(){
    const {queue,index}=this.data
    return this.map.get(queue[index+1]||(this.p.repeat===1?queue[0]:''))
  }
  next(dir:number,auto=false,cross=false){
    const d=this.data
    if(!d.queue.length)return
    if(!auto)this.skip()
    if(auto&&this.p.repeat===2){this.switch();return}
    let i=d.index+dir
    if(auto&&i===d.queue.length&&this.p.repeat!==1){this.player.pause();this.player.seek(0);this.played=0;this.counted=false;return}
    for(let n=0;n<d.queue.length;n++,i+=dir){
      i=(i+d.queue.length)%d.queue.length
      const t=this.map.get(d.queue[i])
      if(t&&!t.missing){d.index=i;this.switch(cross);return}
    }
    this.player.pause()
  }
  shuffle(){
    if(!this.p.shuffle){const d=this.data;d.queue=[...d.queue.slice(0,d.index+1),...shuffled(d.queue.slice(d.index+1))]}
    this.change({shuffle:!this.p.shuffle})
  }
  command=(a:string,value?:any)=>{
    switch(a){
      case 'prev':this.next(-1);break
      case 'next':this.next(1);break
      case 'toggle':this.toggle();break
      case 'up':case 'down':case 'volume':this.change({muted:false,volume:Math.min(100,Math.max(0,a==='volume'?Number(value):this.p.volume+(a==='up'?5:-5)))});break
      case 'mute':this.change({muted:!this.p.muted});break
      case 'like':this.like();break
      case 'overlay':void call('overlay');break
      case 'seek':this.player.seek(value);break
    }
  }
  profile(g:Game|null){
    if(g){
      const ids=this.list(g.list)?.ids
      const tracks=this.resolve(ids||[]).filter(t=>!t.missing)
      if(!tracks.length)return
      this.restore??={queue:this.data.queue,index:this.data.index,pos:this.seconds,playing:this.playing,volume:this.p.volume,visible:this.visible}
      this.game=g.exe;this.change({volume:g.volume});this.start(tracks);void call('overlay',g.overlay)
    }else if(this.restore){
      const r=this.restore;this.game='';this.restore=undefined
      this.data.queue=r.queue;this.data.index=r.index;this.change({volume:r.volume});this.switch(false,r.playing,r.pos);void call('overlay',r.visible)
    }
    this.touch()
  }
}
export const store=new Store()
export const useStore=()=>useSyncExternalStore(store.listen,store.version)
export const useTime=()=>useSyncExternalStore(store.clock.listen,store.clock.version)

