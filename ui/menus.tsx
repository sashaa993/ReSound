import React,{useState,useLayoutEffect,useRef} from 'react'
import {Album,Check,ChevronLeft,Folder,FolderPlus,Heart,Image,Info,ListEnd,ListPlus,ListStart,Music2,PencilLine,Play,Plus,Trash2,UserRound,X,FileMusic,Settings2} from 'lucide-react'
import {Track,List} from '../shared'
import {store as s,call} from './store'
import {Art,Btn} from './controls'
import {albumKey} from './catalog'
import {lower} from './core'
import {Context} from './table'
const t=s.t
export type Nav=(id:string,key?:string)=>void
export type Mode={kind:string;initialCover?:string;items?:Track[];list?:List}
export type MenuState=Context&{add?:boolean;list?:List;import?:boolean}
export function Popup({state,close,go,dialog}:{state:MenuState;close:()=>void;go:Nav;dialog:(d:Mode)=>void}){
  const {items,x,y,list}=state,ids=items.map(x=>x.id),single=items.length===1?items[0]:undefined
  const tracks=items.filter(x=>!x.missing)
  const [add,set]=useState(!!state.add)
  const ref=useRef<HTMLDivElement>(null)
  useLayoutEffect(()=>{
    const el=ref.current!
    el.style.left=Math.max(9,Math.min(x,innerWidth-el.offsetWidth-12))+'px'
    el.style.top=Math.max(9,Math.min(y,innerHeight-el.offsetHeight-12))+'px'
    el.querySelector('button')?.focus({preventScroll:true})
  },[add])
  const all=ids.every(id=>s.data.likes.includes(id))
  const row=(Icon:any,label:string,fn:()=>unknown,disabled=false)=><button disabled={disabled} onClick={()=>{close();fn()}}><Icon/><span>{label}</span></button>
  return <div className="shield" onMouseDown={e=>{if(e.target===e.currentTarget)close()}} onContextMenu={e=>{e.preventDefault();close()}}>
  <div ref={ref} className="popup" role="menu">
  {state.import?<>{row(FileMusic,t('Добавить файлы','Add files'),()=>s.run('files'))}
    {row(Image,t('Треки с обложкой','Tracks with cover'),()=>s.run('filesWithCover'))}
    {row(FolderPlus,t('Добавить папку','Add folder'),()=>s.run('folder'))}
    {row(ListPlus,t('Импорт M3U / M3U8','Import M3U / M3U8'),()=>s.run('importList'))}
    <hr/>{row(Settings2,t('Параметры импорта','Import options'),()=>go('settings','library'))}</>:add?<><button onClick={()=>state.add?close():set(false)}><ChevronLeft/>{t('В плейлист','Add to playlist')}</button><hr/>
    {row(Plus,t('Новый плейлист','New playlist'),()=>dialog({kind:'new',items}))}
    {s.data.lists.map(l=><React.Fragment key={l.id}>{row(ListPlus,l.name,()=>s.add(l,ids))}</React.Fragment>)}
  </>:<>
    {row(Play,t('Слушать','Play'),()=>s.start(tracks),!tracks.length)}
    {row(ListStart,t('Играть следующим','Play next'),()=>s.enqueue(tracks.map(x=>x.id),true),!tracks.length)}
    {row(ListEnd,t('В конец очереди','Add to queue'),()=>s.enqueue(tracks.map(x=>x.id)),!tracks.length)}
    <button onClick={()=>set(true)}><ListPlus/>{t('В плейлист','Add to playlist')}</button>
    {row(Heart,all?t('Убрать из избранного','Unfavorite'):t('В избранное','Favorite'),()=>{
      const sel=new Set(ids);s.data.likes=[...(all?[]:ids),...s.data.likes.filter(i=>!sel.has(i))];s.save(true);s.widget()
    })}
    {items.length>0&&items.every(x=>!x.remote)&&row(Image,single?t('Обложка трека','Track cover'):t('Обложка для выбранных','Cover for selection'),()=>dialog({kind:'cover',items}))}
    {single&&!single.remote&&<><hr/>{single.album&&row(Album,t('К альбому','Go to album'),()=>go('album',albumKey(single)))}
      {single.artist&&row(UserRound,t('К исполнителю','Go to artist'),()=>go('artist',lower(single.artist)))}
      {row(PencilLine,t('Сведения о треке','Track details'),()=>dialog({kind:'edit',items}))}
      {row(Folder,t('Показать в папке','Show in folder'),()=>s.run('reveal',single.id),!!single.missing)}</>}
    <hr/>
    {list?row(Trash2,t('Убрать из плейлиста','Remove from playlist'),()=>{const sel=new Set(ids);list.ids=list.ids.filter(i=>!sel.has(i));s.save(true)}):
      items.every(x=>!x.remote)&&row(Trash2,t('Убрать из медиатеки','Remove from library'),()=>dialog({kind:'forget',items}))}
  </>}
  </div></div>
}
export function Dialog({state,go,close}:{state:Mode;go:Nav;close:()=>void}){
 const {list,items=[],kind}=state
 const track=items[0]
 const [value,set]=useState(list?.name||'')
 const [patch,change]=useState<Partial<Track>>({})
 const ids=items.map(x=>x.id)
 const editing=kind==='edit',naming=kind==='new'||kind==='rename'
 const artOnly=kind==='cover'
 const [choice,choose]=useState<string|null|undefined>(state.initialCover)
 const [error,warn]=useState(false),[busy,wait]=useState(false)
 const setArt=(url:string|null)=>{warn(false);choose(url)}
 useLayoutEffect(()=>window.bridge.listen((type,x)=>{
    if(type==='droppedCover'&&x.editing)setArt(x.url)
    if(type==='badPicture')warn(true)
 }),[])
 async function browse(){
   try{
     const url=await call('cover')
     if(url)setArt(url)
   }catch{warn(true)}
 }
 const multi=items.length>1
 const original=track?.automaticCover||''
 const preview=choice===undefined?track?.cover:choice===null?original:choice
 const mixed=multi&&choice===undefined&&items.some(v=>v.cover!==preview)
 const source=choice===null?t('Автоматический выбор','Automatic'):mixed?t('Разные обложки','Multiple covers'):choice===''?t('Без обложки','No cover'):choice||track?.customCover&&preview?t('Выбрано вручную','Custom cover'):!preview?t('Нет обложки','No cover'):track?.coverSource==='track'?t('Файл рядом с треком','Matching file'):track?.coverSource==='folder'?t('Обложка папки','Folder cover'):t('Встроенная обложка','Embedded cover')
 const title=artOnly?(multi?t('Обложка для выбранных','Cover for selection'):t('Обложка трека','Track cover')):editing?t('Сведения о треке','Track details'):kind==='new'?t('Новый плейлист','New playlist'):kind==='rename'?t('Переименовать','Rename'):kind==='forget'?t('Убрать из медиатеки?','Remove from library?'):t('Удалить плейлист?','Delete playlist?')
 const ref=useRef<HTMLDialogElement>(null)
 useLayoutEffect(()=>{const el=ref.current!;el.showModal();el.querySelector('input')?.select();return ()=>el.close()},[])
 async function submit(e:React.FormEvent){
   e.preventDefault()
   if(busy)return
   if(artOnly||editing){
     wait(true)
     try{
       if(choice!==undefined){
         const n=await call('setCovers',ids,choice)
         if(!n)throw Error('Missing tracks')
         s.toast((choice===null?t('Восстановлен автовыбор','Restored automatic covers'):choice===''?t('Обложки скрыты','Covers hidden'):t('Обложка сохранена','Cover saved'))+' · '+n)
       }
       if(editing)await call('edit',track.id,patch)
       close()
     }catch{wait(false);warn(true)}
     return
   }
   if(naming&&!value.trim())return
   if(kind==='new')go('list',s.create(value,ids).id)
   if(kind==='rename'&&list){list.name=value.trim();s.save(true)}
   if(kind==='forget'){s.removeIds(ids);void s.run('forget',ids)}
   if(kind==='delete'&&list){
      s.data.lists=s.data.lists.filter(l=>l.id!==list.id)
      s.change({games:s.p.games.filter(g=>g.list!==list.id)});go('playlists')
   }
   close()
 }
 return <dialog className="modal" ref={ref} onCancel={close} onClick={e=>{if(e.target===e.currentTarget)close()}}>
   <form onSubmit={submit}><div className="heading"><h2>{title}</h2><Btn name={t('Закрыть','Close')} onClick={close}><X/></Btn></div>
   {naming&&<input required maxLength={100} placeholder={t('Название плейлиста','Playlist name')} value={value} onChange={e=>set(e.target.value)}/>}
   {(artOnly||editing)&&<div data-cover-editor="true" className={'coverEdit '+(editing?'inlineArt':'')}>
     {artOnly&&<div className="truncate"><b title={track.title}>{multi?t('Выбрано треков','Selected tracks')+' · '+items.length:track.title}</b>{!multi&&<small>{track.artist||track.format}</small>}</div>}
     <div className="coverChoice">
       <button type="button" className="previewArt" onClick={browse} title={t('Выбрать обложку','Choose cover')}><Art url={mixed?undefined:preview}/><Image/></button>
       <div className="coverOptions">
         <strong>{source}</strong>
         <button type="button" className="action" onClick={browse}><Image/>{t('Выбрать фото','Choose image')}</button>
         <div className="row">
         <button type="button" className="link" disabled={choice===null||choice===undefined&&!items.some(x=>x.customCover)} onClick={()=>setArt(null)}>{t('Автовыбор','Restore auto')}</button>
         <button type="button" className="link" disabled={choice===''||!multi&&!preview} onClick={()=>setArt('')}>{t('Убрать','Remove')}</button>
         </div>
       </div>
     </div>
     {artOnly&&<small>{t('Выберите картинку или перетащите её сюда. JPG, PNG или WebP до 16 МБ. Изменения сохранятся только в ReSound.','Choose an image or drop it here. JPG, PNG or WebP up to 16 MB. Changes are saved in ReSound only.')}</small>}
     {error&&<p role="alert">{t('Не удалось сохранить обложку. Проверьте формат и размер файла.','Could not save artwork. Check the image format and size.')}</p>}
   </div>}
   {editing&&<>{(['title','artist','album','genre'] as const).map((field,i)=><label key={field}>{(s.ru?['Название','Исполнитель','Альбом','Жанр']:['Title','Artist','Album','Genre'])[i]}<input maxLength={512} required={i===0} value={patch[field]??track[field]} onChange={e=>change({...patch,[field]:e.target.value})}/></label>)}
   <small>{[track.format,track.rate&&track.rate+' Hz',track.year].filter(Boolean).join(' · ')}</small><small className="path">{track.path}</small><p>{t('Изменения сохраняются только в ReSound.','Changes are saved in ReSound only.')}</p></>}
   {kind==='forget'&&<p>{t('Выбрано треков','Selected tracks')+' · '+ids.length+'. '+t('Файлы останутся на диске. Записи исчезнут из очереди, плейлистов и истории.','Your files stay on disk. Entries will be removed from the queue, playlists and history.')}</p>}
   {kind==='delete'&&<p>{'«'+list?.name+'». '+t('Связанные игровые профили тоже будут удалены. Треки останутся в медиатеке.','Linked game profiles will be deleted as well. Music stays in the library.')}</p>}
   <div className="buttons"><button type="button" className="action" onClick={close}>{t('Отмена','Cancel')}</button><button type="submit" className="primary" disabled={busy||(artOnly&&choice===undefined)||(naming&&!value.trim())}>{kind==='delete'?t('Удалить','Delete'):kind==='forget'?t('Убрать','Remove'):kind==='new'?t('Создать','Create'):t('Сохранить','Save')}</button></div>
   </form></dialog>
}
