import React,{useEffect,useState,useRef,useLayoutEffect} from 'react'
import {AudioLines,ChevronDown,Disc3,GripVertical,Heart,ListMusic,Maximize2,Mic2,Music2,Pause,Play,Repeat,Repeat1,Shuffle,SkipBack,SkipForward,SlidersHorizontal,Volume1,Volume2,VolumeX,X} from 'lucide-react'
import {time,Overlay} from '../shared'
import {store as s,useStore,useTime,call} from './store'
import {Wave,useWave} from './waveform'
import {lines} from './core'
const t=s.t
export function Btn({name,on,children,...rest}:{name:string;on?:boolean}&React.ButtonHTMLAttributes<HTMLButtonElement>){
  return <button type="button" aria-label={name} title={name} {...rest} className={'icon '+(on?'on ':'')+(rest.className||'')}>{children}</button>
}
export function Art({url,cls=''}:{url?:string;cls?:string}){
  const [failed,set]=useState('')
  return <div className={'art '+cls}>{url&&url!==failed?<img draggable={false} src={url} loading="lazy" onError={()=>set(url)}/>:<Disc3 strokeWidth={1.2}/>}</div>
}
export function Slider({value,max=100,min=0,step=1,change,label}:{value:number;max?:number;min?:number;step?:number;change:(n:number)=>void;label:string}){
  const pct=Math.min(100,Math.max(0,100*(value-min)/((max-min)||1)))
  return <input aria-label={label} type="range" min={min} max={max||1} step={step} disabled={max<=0} value={value||0} style={{'--pct':pct+'%'} as any} onChange={e=>change(+e.target.value)}/>
}
function Progress(){
  useTime()
  const bars=useWave()
  return <div className="progress"><span>{time(s.seconds)}</span><div className={bars?'seek wave':'seek'}>{bars&&<Wave bars={bars} pct={Math.min(100,s.seconds*100/(s.duration||1))}/>}<Slider label={t('Перемотка','Seek')} step={.1} value={s.seconds} max={s.duration} change={n=>s.player.seek(n)}/></div><span>−{time(s.duration-s.seconds)}</span></div>
}
function Transport({play,like,cmd,mini=false,ru=true,available=true}:{play:boolean;like?:boolean;cmd:(k:string,v?:any)=>void;mini?:boolean;ru?:boolean;available?:boolean}){
  const label=(r:string,e:string)=>ru?r:e
  return <div className="transport">
    {!mini&&<Btn name={t('Перемешать','Shuffle')} on={s.p.shuffle} onClick={()=>s.shuffle()}><Shuffle/></Btn>}
    <Btn name={label('Предыдущий','Previous')} disabled={!available} onClick={()=>cmd('prev')}><SkipBack fill="currentColor"/></Btn>
    <Btn className="play" name={play?label('Пауза','Pause'):label('Играть','Play')} onClick={()=>cmd('toggle')} disabled={!available&&!s.tracks.some(x=>!x.missing)}>{play?<Pause fill="currentColor"/>:<Play fill="currentColor"/>}</Btn>
    <Btn name={label('Следующий','Next')} disabled={!available} onClick={()=>cmd('next')}><SkipForward fill="currentColor"/></Btn>
    {!mini&&<Btn name={t('Повтор','Repeat')+' · '+[t('выкл.','off'),t('очередь','queue'),t('трек','one')][s.p.repeat]} on={!!s.p.repeat} onClick={()=>s.change({repeat:(s.p.repeat+1)%3})}>{s.p.repeat===2?<Repeat1/>:<Repeat/>}</Btn>}
    {mini&&<Btn disabled={!available} name={label('Избранное','Favorite')} onClick={()=>cmd('like')}><Heart fill={like?'currentColor':'none'}/></Btn>}
  </div>
}
function Volume({value,cmd,ru=true}:{value:number;cmd:(k:string,v?:any)=>void;ru?:boolean}){
  return <div className="volume"><Btn name={value?(ru?'Отключить звук':'Mute'):(ru?'Включить звук':'Unmute')} onClick={()=>cmd('mute')}>{!value?<VolumeX/>:value<45?<Volume1/>:<Volume2/>}</Btn><Slider label={ru?'Громкость':'Volume'} value={value} change={v=>cmd('volume',v)}/></div>
}
export function PlayerBar({toggle,drawer,full}:{toggle:(page:string)=>void;drawer:string;full:()=>void}){
  const x=s.current
  return <footer>
    <div className="now"><button className="trackinfo" data-track-id={x?.remote?undefined:x?.id} disabled={!x} onClick={full}><Art url={x?.cover}/><div className="truncate"><b>{x?.title||t('Нет трека','Nothing playing')}</b><small>{x?x.artist||x.format:t('Выберите музыку','Choose a track')}</small></div></button>
    {x&&<Btn name={s.data.likes.includes(x.id)?t('Убрать из избранного','Unfavorite'):t('В избранное','Favorite')} onClick={()=>s.like()}><Heart fill={s.data.likes.includes(x.id)?'currentColor':'none'}/></Btn>}</div>
    <div className="transportBlock"><Transport play={s.playing} cmd={s.command} available={!!x} ru={s.ru}/><Progress/></div>
    <div className="tools">
      <Btn className="hideSmall" name={t('Текст песни','Lyrics')} disabled={!x||!!x.remote} on={drawer==='lyrics'} onClick={()=>toggle('lyrics')}><Mic2/></Btn>
      <Btn name={t('Эквалайзер','Equalizer')} on={drawer==='eq'} onClick={()=>toggle('eq')}><SlidersHorizontal/></Btn>
      <Btn name={t('Очередь','Queue')} on={drawer==='queue'} onClick={()=>toggle('queue')}><ListMusic/></Btn>
      <Volume value={s.p.muted?0:s.p.volume} cmd={s.command} ru={s.ru}/>
      <Btn disabled={!x} name={t('На весь экран','Full screen')} onClick={full}><Maximize2/></Btn>
    </div>
  </footer>
}
export function Lyrics(){
  useTime()
  const [text,set]=useState<ReturnType<typeof lines>>([])
  useEffect(()=>{let on=true;set([]);if(s.current&&!s.current.remote)void call('lyrics',s.current.id).then(x=>{if(on)set(lines(x))});return ()=>{on=false}},[s.current?.id])
  const active=text.findLastIndex(x=>x.at>=0&&x.at<=s.seconds)
  useEffect(()=>{if(active>=0)document.querySelector('.lyrics .active')?.scrollIntoView({block:'center',behavior:'smooth'})},[active])
  return <div className="lyrics">{!text.length?<p>{t('Положите файл .lrc или .txt с тем же именем рядом с аудиофайлом.','Place an .lrc or .txt file with the same name next to your audio file.')}</p>:text.map((x,i)=><button key={i} className={i===active?'active':''} onClick={()=>x.at>=0&&s.player.seek(x.at)}>{x.line}</button>)}</div>
}
export function Full({close}:{close:()=>void}){
  const x=s.current
  const [lyrics,set]=useState(false)
  return <div className="fullscreen"><header><Btn name={t('Свернуть','Close')} onClick={close}><ChevronDown/></Btn><AudioLines/>ReSound <span className="fill"/><Btn name={t('Текст песни','Lyrics')} on={lyrics} onClick={()=>set(!lyrics)}><Mic2/></Btn></header>
  <div className="focus">{lyrics?<Lyrics/>:<Art url={x?.cover}/>}<h1>{x?.title}</h1><p>{x?.artist} {x?.album&&' · '+x.album}</p></div>
  <div className="wide"><Progress/><Transport play={s.playing} cmd={s.command} ru={s.ru}/><Volume value={s.p.muted?0:s.p.volume} cmd={s.command} ru={s.ru}/></div></div>
}
export function Widget(){
  const [v,set]=useState<Overlay>()
  const el=useRef<HTMLDivElement>(null)
  const pointer=useRef<number|null>(null)
  useLayoutEffect(()=>{
    // Scale only this surface. Browser zoom is shared by windows on the same origin.
    const resize=()=>{if(el.current)el.current.style.transform='scale('+innerWidth/364+','+innerHeight/142+')'}
    resize();window.addEventListener('resize',resize)
    const unsub=window.bridge.listen((type,x)=>{if(type==='widget')set(x)})
    return ()=>{unsub();window.removeEventListener('resize',resize)}
  },[])
  function drag(e:React.PointerEvent<HTMLDivElement>,phase:string){
    if(phase==='start'){
      if(e.button!==0||pointer.current!==null)return
      e.currentTarget.setPointerCapture(e.pointerId)
      pointer.current=e.pointerId
    }
    if(e.pointerId!==pointer.current)return
    if(phase==='end'||phase==='cancel')pointer.current=null
    void call('moveOverlay',phase,e.screenX,e.screenY)
  }
  const ru=v?.lang!=='en'
  const cmd=(key:string,value?:any)=>void call('command',key,value)
  useEffect(()=>{document.documentElement.dataset.theme=v?.theme||'auto'},[v?.theme])
  return <div ref={el} className="widget"><div className="widgetTop">
    <div className="moveWidget" title={ru?'Перетащить оверлей':'Drag widget'} onPointerDown={e=>drag(e,'start')} onPointerMove={e=>drag(e,'move')} onPointerUp={e=>drag(e,'end')} onPointerCancel={e=>drag(e,'cancel')} onLostPointerCapture={e=>drag(e,'cancel')}>
    <GripVertical/><Art url={v?.track?.cover}/><div className="truncate"><b>{v?.track?.title||'ReSound'}</b><small>{v?.track?.artist||(ru?'Игровой оверлей':'Game overlay')}</small></div></div><Btn name={ru?'Скрыть':'Hide'} onClick={()=>cmd('overlay')}><X/></Btn></div>
    <Slider label={ru?'Перемотка':'Seek'} max={v?.duration||0} value={v?.current||0} change={n=>cmd('seek',n)} step={.1}/>
    <div className="row"><Transport play={!!v?.playing} cmd={cmd} like={v?.liked} mini ru={ru} available={!!v?.track}/><Volume value={v?.volume||0} ru={ru} cmd={cmd}/></div></div>
}
