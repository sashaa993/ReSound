import React,{useEffect,useLayoutEffect,useState,useMemo,useRef} from 'react'
import {createRoot} from 'react-dom/client'
import {ArrowRight,AudioLines,ChevronDown,ChevronLeft,ChevronRight,Clock3,Cloud,Disc3,Ellipsis,FileMusic,FolderPlus,Gamepad2,Heart,History,House,Library,ListMusic,LoaderCircle,Minus,Music2,PanelLeft,Plus,Search,Settings2,Sparkles,Square,Tags,UserRound,X} from 'lucide-react'
import {Art,Btn,Full,Lyrics,PlayerBar,Widget} from './controls'
import {call,store as s,useStore} from './store'
import {lower,matches} from './core'
import {Settings,Equalizer} from './settings'
import {Queue} from './table'
import {MenuState,Popup,Dialog,Mode,Nav} from './menus'
import {Page} from './pages'
const t=s.t
export function navItems(){
 return {
   home:[House,t('Главная','Home')],tracks:[Music2,t('Все треки','Tracks')],albums:[Disc3,t('Альбомы','Albums')],artists:[UserRound,t('Исполнители','Artists')],genres:[Tags,t('Жанры','Genres')],
   favorites:[Heart,t('Избранное','Favorites')],recent:[History,t('Недавние','Recently played')],recommend:[Sparkles,t('Рекомендации','For you')],online:[Cloud,t('Онлайн-музыка','Online music')],
   playlists:[ListMusic,t('Плейлисты','Playlists')],settings:[Settings2,t('Настройки','Settings')]
 } as Record<string,[typeof House,string]>
}
type Route={id:string;key:string;top:number}
function Sidebar({page,go,add}:{page:Route;go:Nav;add:()=>void}){
 const compact=s.p.compact
 const current=({album:'albums',artist:'artists',genre:'genres'} as Record<string,string>)[page.id]||page.id
 const items=navItems()
 const button=(id:string)=>{
    const [Icon,label]=items[id]
    return <button key={id} className={current===id?'active':''} title={label} aria-current={current===id?'page':undefined} onClick={()=>go(id)}><Icon/><span>{label}</span></button>
 }
 return <aside>
  <div className="brand"><div className="wordmark"><svg width="26" height="26" viewBox="0 0 26 26"><path d="M3 12v4m5-9v12m5-16v20m5-16v12m5-9v4" stroke="currentColor" strokeWidth="2.7" strokeLinecap="round"/></svg>ReSound</div><Btn name={compact?t('Развернуть панель','Expand sidebar'):t('Свернуть панель','Collapse sidebar')} onClick={()=>s.change({compact:!compact})}><PanelLeft/></Btn></div>
  <nav>
   {button('home')}{button('recommend')}{!!s.servers.length&&button('online')}
   <h4>{t('Медиатека','Library')}</h4>
   {['tracks','albums','artists','genres','favorites','recent'].map(button)}
   <hr/><div className="listNav">{button('playlists')}<Btn name={t('Создать плейлист','Create playlist')} onClick={add}><Plus/></Btn></div>
   {!compact&&s.data.lists.map(l=><button key={l.id} title={l.name} className={'playlistLink '+(page.id==='list'&&page.key===l.id?'active':'')} onClick={()=>go('list',l.id)}>{l.cover?<Art url={l.cover}/>:<Music2/>}<span>{l.name}</span></button>)}
  </nav>
  <div className="navBottom">{button('settings')}</div>
 </aside>
}
function SearchBox({page,go,input,back}:{page:Route;go:Nav;input:React.RefObject<HTMLInputElement|null>;back:()=>void}){
 const [q,set]=useState(''),[focus,show]=useState(false)
 const search=page.id==='search'||page.id==='online'
 useEffect(()=>{set(search?page.key:'');show(false)},[page])
 const terms=q.trim()
 const hints=useMemo(()=>{
   if(!terms)return s.data.searches
   const words=new Set<string>()
   const query=lower(terms)
   for(const x of s.tracks){
     for(const v of [x.title,x.artist,x.album,x.genre])if(v&&lower(v).includes(query))words.add(v)
     if(words.size>=6)break
   }
   return [...words].slice(0,6)
 },[terms,s.tracks,s.data.searches])
 function submit(word:string){
    word=word.trim().slice(0,200)
    if(!word)return
    s.data.searches=[word,...s.data.searches.filter(x=>x!==word)].slice(0,12);s.save()
    go(page.id==='online'?'online':'search',word);void s.search(word)
    set(word);show(false);input.current?.blur()
 }
 return <form className="search" onSubmit={e=>{e.preventDefault();submit(q)}} onBlur={e=>{if(!e.currentTarget.contains(e.relatedTarget))show(false)}}>
    <button aria-label={t('Найти','Search')}><Search/></button>
    <input ref={input} type="text" aria-label={t('Поиск','Search')} maxLength={200} value={q} onFocus={()=>show(true)} onChange={e=>{show(true);set(e.target.value)}} placeholder={page.id==='online'?t('Поиск на подключённых серверах','Search connected servers'):t('Поиск по медиатеке','Search music')} onKeyDown={e=>{if(e.key==='Escape'){e.currentTarget.blur();set(search?page.key:'');show(false)}}}/>
    {q?<Btn name={t('Очистить','Clear')} onClick={()=>{set('');if(search)back();else input.current?.focus()}}><X/></Btn>:<kbd>Ctrl K</kbd>}
    {focus&&!!hints.length&&<div className="suggest" onMouseDown={e=>e.preventDefault()}>
    {!terms&&<div className="heading"><span>{t('Недавние запросы','Recent searches')}</span><button type="button" className="link" onClick={()=>{s.data.searches=[];s.save()}}>{t('Очистить','Clear')}</button></div>}
    {hints.map(v=><button type="button" key={v} onClick={()=>submit(v)}>{terms?<Search/>:<History/>}<span>{v}</span><ArrowRight/></button>)}</div>}
 </form>
}
function App(){
 useStore()
 const [stack,setStack]=useState<Route[]>([{id:'home',key:'',top:0}]),[pos,move]=useState(0)
 const page=stack[pos]
 const main=useRef<HTMLElement>(null),input=useRef<HTMLInputElement>(null)
 useEffect(()=>window.bridge.listen((type,x)=>{
    if(type==='droppedCover'&&!x.editing){
      const track=s.map.get(x.trackId)
      if(track&&!track.remote)modal({kind:'cover',items:[track],initialCover:x.url})
    }
 }),[])
 const [menu,pop]=useState<MenuState>(),[dialog,modal]=useState<Mode>()
 const [drawer,open]=useState(''),[full,expand]=useState(false),[drop,drag]=useState(false)
 const toggle=(v:string)=>open(drawer===v?'':v)
 const fullscreen=(on:boolean)=>{expand(on);void call('window','full',on)}
 const remember=()=>{page.top=main.current?.scrollTop||0}
 const go:Nav=(id,key='')=>{
   pop(undefined);open('');input.current?.blur()
   if(id===page.id&&page.key===key){main.current?.scrollTo(0,0);return}
   remember();const next=[...stack.slice(0,pos+1),{id,key,top:0}].slice(-60);setStack(next);move(next.length-1)
 }
 function travel(dir:number){
   if(!stack[pos+dir])return
   remember();move(pos+dir);open('');pop(undefined)
   const next=stack[pos+dir]
   if(next.id==='search'||next.id==='online')void s.search('')
 }
 useLayoutEffect(()=>{if(main.current)main.current.scrollTop=page.top},[page,s.loaded])
 useLayoutEffect(()=>{document.documentElement.dataset.theme=s.p.theme;document.documentElement.lang=s.p.lang},[s.p.theme,s.p.lang])
 useEffect(()=>{
   function key(e:KeyboardEvent){
     if(e.key==='Escape'){
       if(dialog)return
       if(menu)pop(undefined)
       else if(full)fullscreen(false)
       else open('')
       return
     }
     if(dialog||menu)return
     if(e.ctrlKey&&['KeyK','KeyF'].includes(e.code)&&!full){e.preventDefault();input.current?.focus();input.current?.select();return}
     if((e.target as Element).closest('input,textarea,select,button.key'))return
     if(e.code==='Space'&&!e.repeat&&!e.altKey&&!e.ctrlKey){if((e.target as Element).matches('button:focus-visible'))return;e.preventDefault();s.toggle()}
     if(e.altKey&&!e.ctrlKey&&!full&&['ArrowLeft','ArrowRight'].includes(e.code)){e.preventDefault();travel(e.code==='ArrowLeft'?-1:1)}
   }
   const end=()=>{drag(false);document.querySelectorAll('.dropArt').forEach(x=>x.classList.remove('dropArt'))}
   const over=(e:DragEvent)=>{
     if(!e.dataTransfer?.types.includes('Files'))return
     const singlePhoto=e.dataTransfer.items.length===1&&e.dataTransfer.items[0].type.startsWith('image/')
     drag(!dialog&&!singlePhoto)
     if(singlePhoto){
       const target=(e.target as Element).closest('[data-track-id]')
       document.querySelectorAll('.dropArt').forEach(x=>{if(x!==target)x.classList.remove('dropArt')})
       target?.classList.add('dropArt')
     }
   }
   const leave=(e:DragEvent)=>{if(!e.relatedTarget)end()}
   window.addEventListener('keydown',key);window.addEventListener('dragover',over);window.addEventListener('drop',end);window.addEventListener('dragleave',leave)
   return ()=>{window.removeEventListener('keydown',key);window.removeEventListener('dragover',over);window.removeEventListener('drop',end);window.removeEventListener('dragleave',leave)}
 })
 useEffect(()=>{if(full&&!s.current)fullscreen(false)},[full,s.current])
 if(!s.loaded)return <div className="loading"><AudioLines/>ReSound</div>
 return <div className={'app '+(s.p.compact?'compact':'')}>
 <Sidebar page={page} go={go} add={()=>modal({kind:'new'})}/>
 <header className="top">
   <div className="travel"><Btn name={t('Назад','Back')} disabled={!pos} onClick={()=>travel(-1)}><ChevronLeft/></Btn>
   <Btn name={t('Вперёд','Forward')} disabled={pos===stack.length-1} onClick={()=>travel(1)}><ChevronRight/></Btn></div>
   <SearchBox page={page} input={input} go={go} back={()=>travel(-1)}/>
   <button className="action addMusic" onClick={e=>{const box=e.currentTarget.getBoundingClientRect();pop({items:[],import:true,x:box.right-218,y:box.bottom+6})}}><Plus/>{t('Добавить','Add')}<ChevronDown/></button>
   <Btn name={t('Игровой оверлей','Game overlay')} on={s.visible} onClick={()=>s.command('overlay')}><Gamepad2/></Btn>
   <div className="windowBtns">{['min','max','close'].map((a,i)=><Btn key={a} name={(s.ru?['Свернуть','Развернуть / восстановить','Закрыть']:['Minimize','Maximize / restore','Close'])[i]} onClick={()=>call('window',a)}>{[<Minus/>,<Square/>,<X/>][i]}</Btn>)}</div>
 </header>
 <main ref={main}><Page key={page.id+'|'+page.key} id={page.id} value={page.key} go={go} menu={pop} dialog={modal}/></main>
 <PlayerBar toggle={toggle} drawer={drawer} full={()=>fullscreen(true)}/>
 {drawer&&<div className="sideShade" onMouseDown={e=>{if(e.target===e.currentTarget)open('')}}><section className="drawer"><div className="heading"><h2>{drawer==='queue'?t('Очередь','Queue'):drawer==='eq'?t('Эквалайзер','Equalizer'):t('Текст песни','Lyrics')}</h2><Btn name={t('Закрыть','Close')} onClick={()=>open('')}><X/></Btn></div>{drawer==='queue'?<Queue/>:drawer==='eq'?<Equalizer/>:<Lyrics/>}</section></div>}
 {full&&<Full close={()=>fullscreen(false)}/>}
 {menu&&<Popup state={menu} close={()=>pop(undefined)} go={go} dialog={modal}/>}
 {dialog&&<Dialog state={dialog} go={go} close={()=>modal(undefined)}/>}
 {drop&&<div className="drop"><FolderPlus/>{t('Добавить в медиатеку','Add to library')}</div>}
 {(s.scan!==null||s.message)&&<div className="toast" role="status">{s.scan!==null?<><LoaderCircle/>{t('Сканирование','Scanning')} · {s.scan}</>:s.message}</div>}
 </div>
}
const root=createRoot(document.getElementById('root')!)
if(location.hash==='#overlay'){
 document.body.className='overlay'
 root.render(<Widget/>)
}else{
 root.render(<App/>)
 void s.init().catch(err=>{console.error(err);root.render(<div className="loading">ReSound · Ошибка загрузки медиатеки<button className="action" onClick={()=>location.reload()}>Повторить</button><button className="action" onClick={()=>call('window','exit')}>Выйти</button></div>)})
}
