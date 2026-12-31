import React,{useEffect,useLayoutEffect,useRef,useState} from 'react'
import {AudioLines,Clock3,Ellipsis,FileQuestion,GripVertical,Heart,ListPlus,Pause,Play,X} from 'lucide-react'
import {time,Track} from '../shared'
import {store as s} from './store'
import {Art,Btn} from './controls'
const t=s.t
export type Context={items:Track[];x:number;y:number}
export function Table({items,menu,move,showSource=false,small=false}:{items:Track[];menu:(x:Context)=>void;move?:(i:number,j:number)=>void;showSource?:boolean;small?:boolean}){
  const [picked,set]=useState<Set<string>>(new Set())
  const [start,from]=useState(0),[count,size]=useState(30)
  const ref=useRef<HTMLDivElement>(null),anchor=useRef(0),drag=useRef(-1)
  const likes=new Set(s.data.likes)
  const row=small?48:54
  useLayoutEffect(()=>{
    const list=ref.current!,parent=list.closest('main')!
    function scroll(){
      const n=Math.floor((parent.getBoundingClientRect().top-list.getBoundingClientRect().top)/row)
      from(Math.max(n-6,0));size(Math.ceil(parent.clientHeight/row)+13)
    }
    scroll()
    const obs=new ResizeObserver(scroll)
    obs.observe(parent);obs.observe(list)
    parent.addEventListener('scroll',scroll)
    return ()=>{parent.removeEventListener('scroll',scroll);obs.disconnect()}
  },[small])
  useEffect(()=>{
    const keys=(e:KeyboardEvent)=>{
      if((e.target as Element).closest('input,textarea,select,.modal'))return
      if(e.key==='Escape')set(new Set())
      if(e.ctrlKey&&e.code==='KeyA'){e.preventDefault();set(new Set(items.map(x=>x.id)))}
    }
    window.addEventListener('keydown',keys)
    return ()=>window.removeEventListener('keydown',keys)
  },[items])
  const open=(e:React.MouseEvent,x?:Track)=>{
    e.preventDefault();e.stopPropagation()
    const selected=x&&!picked.has(x.id)?[x]:items.filter(v=>picked.has(v.id))
    if(selected.length)menu({items:selected,x:e.clientX,y:e.clientY})
  }
  const first=Math.min(start,Math.max(0,items.length-count))
  return <>
    {picked.size>1&&<div className="multi"><b>{t('Выбрано','Selected')} · {picked.size}</b>
      <button onClick={()=>s.enqueue(items.filter(x=>!x.missing&&picked.has(x.id)).map(x=>x.id))}><ListPlus/>{t('В очередь','Queue')}</button>
      <button onClick={e=>open(e)}><Ellipsis/>{t('Действия','Actions')}</button><Btn name={t('Отмена','Cancel')} onClick={()=>set(new Set())}><X/></Btn></div>}
    <div className={'songRow labels '+(small?'brief':'')}><span>#</span><span>{t('Название','Title')}</span><span className="album">{t('Альбом','Album')}</span><span className="type">{showSource?t('Источник','Source'):t('Формат','Format')}</span><span/><span className="duration"><Clock3 size={15}/></span><span/></div>
    <div ref={ref} className="virtual" style={{height:items.length*row}}>
      {items.slice(first,first+count).map((x,n)=>{
        const i=first+n,active=s.current?.id===x.id,playing=active&&s.playing
        const play=()=>active?s.toggle():s.start(items,i)
        return <div key={x.id+i} data-track-id={x.remote?undefined:x.id} style={{top:i*row}} className={'songRow song '+(small?'brief ':'')+(active?'current ':'')+(picked.has(x.id)?'picked ':'')+(x.missing?'missing':'')}
          draggable={!!move} onDragStart={e=>{drag.current=i;e.dataTransfer.setData('text/plain',String(i))}} onDragOver={e=>{if(move&&drag.current>=0){e.preventDefault();e.currentTarget.classList.add('over')}}} onDragLeave={e=>e.currentTarget.classList.remove('over')} onDragEnd={()=>drag.current=-1} onDrop={e=>{if(move&&drag.current>=0){e.preventDefault();e.currentTarget.classList.remove('over');move(drag.current,i);drag.current=-1}}}
          onClick={e=>{
            if(e.shiftKey){set(new Set(items.slice(Math.min(i,anchor.current),Math.max(i,anchor.current)+1).map(v=>v.id)))}
            else if(e.ctrlKey||e.metaKey){const p=new Set(picked);p.has(x.id)?p.delete(x.id):p.add(x.id);set(p);anchor.current=i}
            else{anchor.current=i;set(new Set([x.id]))}
          }}
          onDoubleClick={e=>{if(!(e.target as Element).closest('button'))play()}} onContextMenu={e=>open(e,x)}>
          <div className="num">{x.missing?<FileQuestion/>:playing?<AudioLines/>:move?<GripVertical/>:i+1}</div>
          <div className="songName"><button className="thumb" disabled={x.missing} title={t('Играть / пауза','Play / Pause')} onClick={e=>{e.stopPropagation();play()}}>{small?<span>{x.missing?<FileQuestion/>:playing?<AudioLines/>:i+1}</span>:<Art url={x.cover}/>}{playing?<Pause fill="currentColor"/>:<Play fill="currentColor"/>}</button>
            <div className="truncate"><b title={x.title}>{x.title}</b><small>{x.missing?t('Файл не найден','Missing file'):x.artist||t('Неизвестный исполнитель','Unknown artist')}</small></div></div>
          <span className="album" title={x.album}>{x.album||'—'}</span><span className="type"><span>{showSource?s.source(x):x.format}</span></span>
          <Btn name={likes.has(x.id)?t('Убрать из избранного','Unfavorite'):t('В избранное','Favorite')} className={likes.has(x.id)?'liked':'heart'} onClick={e=>{e.stopPropagation();s.like(x.id)}}><Heart fill={likes.has(x.id)?'currentColor':'none'}/></Btn>
          <span className="duration">{x.duration?time(x.duration):'—'}</span>
          <Btn name={t('Действия','Actions')} onClick={e=>open(e,x)} onDoubleClick={e=>e.stopPropagation()}><Ellipsis/></Btn>
        </div>
      })}
    </div></>
}
export function Queue(){
  const [drag,set]=useState(-1),[top,scroll]=useState(0)
  const d=s.data,start=Math.max(0,Math.floor(top/56)-3)
  const ref=useRef<HTMLDivElement>(null)
  useLayoutEffect(()=>{if(ref.current)ref.current.scrollTop=Math.max(0,(d.index-1)*56)},[d.index])
  return <><div className="heading"><span>{d.queue.length} {t('в очереди','in queue')}</span><button className="link" disabled={!d.queue.length} onClick={()=>{s.player.reset();d.queue=[];d.index=0;s.save(true)}}>{t('Очистить','Clear')}</button></div>
  <div ref={ref} className="queue" onScroll={e=>scroll(e.currentTarget.scrollTop)}><div className="virtual" style={{height:d.queue.length*56}}>{d.queue.slice(start,start+40).map((id,n)=>{
    const x=s.map.get(id),i=n+start
    return <div key={i} style={{top:i*56}} className={'queueRow '+(i===d.index?'current':'')} draggable onDragStart={e=>{set(i);e.dataTransfer.setData('text/plain',String(i))}} onDragOver={e=>e.preventDefault()} onDragEnd={()=>set(-1)} onDrop={()=>{if(drag>=0)s.queueMove(drag,i);set(-1)}}>
    <GripVertical/><button className="trackinfo" onClick={()=>{if(i===d.index)s.toggle();else{d.index=i;s.switch()}}}><Art url={x?.cover}/><div className="truncate"><b>{x?.title||'—'}</b><small>{x?.artist||x?.format}</small></div></button><Btn name={t('Убрать','Remove')} onClick={()=>s.queueRemove(i)}><X/></Btn></div>
  })}</div></div></>
}
