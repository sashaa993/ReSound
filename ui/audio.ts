import {media,Prefs,Track} from '../shared'
export const frequencies=[32,64,125,250,500,1000,2000,4000,8000,16000]
export const presets:Record<string,number[]>={Flat:frequencies.map(()=>0),Bass:[6,5,4,2,0,0,0,0,0,0],Vocal:[-3,-2,-1,1,2,4,3,2,0,0],Rock:[4,3,2,0,-2,-1,1,3,4,4],Electronic:[4,4,2,0,-1,2,1,2,3,3]}
type Deck={a:HTMLAudioElement;gain:GainNode;track?:Track}
export class Player{
  ctx=new AudioContext({latencyHint:'playback'})
  master=this.ctx.createGain()
  filters=frequencies.map(f=>{const b=this.ctx.createBiquadFilter();b.type='peaking';b.frequency.value=f;b.Q.value=1.3;return b})
  make():Deck{
    const a=new Audio(),gain=this.ctx.createGain()
    a.preload='auto'
    this.ctx.createMediaElementSource(a).connect(gain).connect(this.filters[0])
    return {a,gain}
  }
  deck=this.make()
  spare=this.make()
  fading=false
  stopTimer?:number
  prefs!:Prefs
  token=0
  last=0
  paused=true
  length=0
  artUrl=''
  artwork?:AbortController
  clearArt(){
    this.artwork?.abort()
    if(this.artUrl)URL.revokeObjectURL(this.artUrl)
    this.artUrl=''
  }
  updateSession(t:Track){
    this.clearArt()
    const info={title:t.title,album:t.album,artist:t.artist}
    navigator.mediaSession.metadata=new MediaMetadata(info)
    if(!t.cover||t.remote)return
    const c=this.artwork=new AbortController()
    void fetch(t.cover,{signal:c.signal}).then(r=>r.ok?r.blob():null).then(b=>{
      if(!b||c.signal.aborted||this.deck.track?.id!==t.id)return
      this.artUrl=URL.createObjectURL(b)
      navigator.mediaSession.metadata=new MediaMetadata({...info,artwork:[{src:this.artUrl,type:b.type}]})
    }).catch(()=>{})
  }
  onTime=(sec:number,duration:number,elapsed:number)=>{}
  onStatus=(playing:boolean)=>{}
  onEnd=(cross:boolean)=>{}
  onError=(device=false)=>{}
  canAdvance=()=>false
  constructor(){
    this.filters.reduce((last,next)=>{last.connect(next);return next}).connect(this.master).connect(this.ctx.destination)
    for(const d of [this.deck,this.spare]){
      const a=d.a
      a.ontimeupdate=()=>{
        if(d!==this.deck)return
        const elapsed=!a.paused&&!a.seeking&&a.currentTime-this.last<2?Math.max(0,a.currentTime-this.last):0
        this.last=a.currentTime
        const duration=Number.isFinite(a.duration)?a.duration:d.track?.duration||0
        this.length=duration
        this.onTime(a.currentTime,duration,elapsed)
        const fade=this.prefs?.fade||0
        if(fade>0&&!this.fading&&!a.paused&&duration>fade*2&&duration-a.currentTime<=fade&&this.canAdvance())this.onEnd(true)
      }
      a.onended=()=>{if(d===this.deck)this.onEnd(false)}
      a.onplaying=()=>{if(d===this.deck){this.paused=false;this.onStatus(true)}}
      a.onpause=()=>{if(d===this.deck&&!a.ended){this.paused=true;this.onStatus(false)}}
      a.onerror=()=>{if(d===this.deck&&d.track&&a.getAttribute('src'))this.failed()}
    }
    let previous:string[]=[]
    const outputs=async()=>{
      const list=await navigator.mediaDevices.enumerateDevices()
      const ids=list.filter(d=>d.kind==='audiooutput').map(d=>d.deviceId)
      if(previous.some(x=>!ids.includes(x))||this.prefs?.sink&&!ids.includes(this.prefs.sink)){
        this.pause();this.onError(true)
      }
      previous=ids
    }
    if(navigator.mediaDevices){void outputs().catch(()=>{});navigator.mediaDevices.addEventListener('devicechange',()=>void outputs().catch(()=>{}))}
  }
  norm(t?:Track){
    if(!this.prefs.replay||!t?.gain)return 1
    return Math.min(t.peak?1/t.peak:2,Math.pow(10,Math.min(6,Math.max(-18,t.gain))/20))
  }
  configure(p:Prefs){
    const prev=this.prefs;this.prefs=p
    const now=this.ctx.currentTime
    this.filters.forEach((f,i)=>f.gain.setTargetAtTime(p.eq[i],now,.018))
    const headroom=Math.pow(10,-Math.max(0,...p.eq)/20)
    this.master.gain.setTargetAtTime(p.muted?0:(p.volume/100)**1.55*headroom,now,.018)
    if(prev?.replay!==p.replay&&!this.fading)this.deck.gain.gain.setTargetAtTime(this.norm(this.deck.track),now,.02)
    if((prev||p.sink)&&prev?.sink!==p.sink){
      try{(this.ctx as any).setSinkId(p.sink).catch(()=>this.onError(true))}catch{this.onError(true)}
    }
  }
  clear(d:Deck){
    d.track=undefined;d.a.pause();d.a.removeAttribute('src');d.a.load()
    d.gain.gain.cancelScheduledValues(this.ctx.currentTime);d.gain.gain.value=0
  }
  prepare(d:Deck,t:Track){
    if(d.track?.id===t.id&&!d.a.error)return
    this.clear(d);d.track=t;d.a.src=media(t.id);d.a.load()
  }
  preload(next?:Track){
    if(this.fading)return
    if(next&&!next.missing&&!next.remote&&next.id!==this.deck.track?.id)this.prepare(this.spare,next)
    else if(this.spare.track)this.clear(this.spare)
  }
  settle(){
    clearTimeout(this.stopTimer)
    if(this.fading)this.clear(this.spare)
    this.fading=false
    const g=this.deck.gain.gain;g.cancelScheduledValues(this.ctx.currentTime);g.setTargetAtTime(this.norm(this.deck.track),this.ctx.currentTime,.012)
  }
  async load(t:Track,pos=0,play=true,cross=false){
    this.settle()
    const token=++this.token,old=this.deck,d=this.spare
    const fade=cross&&play&&!old.a.paused?Math.max(0,Math.min(this.prefs.fade,old.a.duration-old.a.currentTime)):0
    this.deck=d;this.spare=old
    if(!fade)this.clear(old)
    this.fading=!!fade
    this.prepare(d,t)
    this.length=t.duration;this.last=pos
    d.a.currentTime=pos
    d.gain.gain.cancelScheduledValues(this.ctx.currentTime)
    d.gain.gain.value=fade?0:this.norm(t)
    this.paused=!play
    if('mediaSession' in navigator){
      this.updateSession(t)
      navigator.mediaSession.playbackState=play?'playing':'paused'
    }
    if(!play){this.onStatus(false);return}
    try{
      await this.ctx.resume()
      if(this.token!==token)return
      await d.a.play()
      if(this.token!==token)return
      if(fade){
        const now=this.ctx.currentTime
        const length=Math.max(.02,Math.min(fade,old.a.duration-old.a.currentTime))
        const g=old.gain.gain
        g.cancelScheduledValues(now);g.setValueAtTime(g.value,now);g.linearRampToValueAtTime(0,now+length)
        d.gain.gain.setValueAtTime(0,now);d.gain.gain.linearRampToValueAtTime(this.norm(t),now+length)
        this.stopTimer=window.setTimeout(()=>{if(token===this.token){this.settle();this.onStatus(!d.a.paused)}},length*1000+25)
      }
    }catch{if(this.token===token)this.failed()}
  }
  failed(){this.pause();this.onError()}
  pause(){this.token++;this.settle();this.deck.a.pause();this.paused=true;this.onStatus(false)}
  async resume(){
    if(!this.deck.track)return
    if(this.deck.a.error)return this.load(this.deck.track)
    const token=++this.token
    try{await this.ctx.resume();if(token===this.token)await this.deck.a.play()}catch{if(token===this.token)this.failed()}
  }
  seek(s:number){
    if(!this.deck.track)return
    this.settle()
    this.last=this.deck.a.currentTime=Math.max(0,Math.min(this.length||Infinity,s))
    this.onTime(this.last,this.length,0)
  }
  reset(){this.clearArt();this.pause();this.clear(this.deck);this.clear(this.spare);this.length=0;this.onTime(0,0,0);if('mediaSession' in navigator)navigator.mediaSession.metadata=null}
}
