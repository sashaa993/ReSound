import React,{useMemo,useState} from 'react'
import {ArrowDownWideNarrow,ArrowRight,ChevronRight,Cloud,Disc3,Download,Ellipsis,FileMusic,FolderPlus,Heart,History,ImagePlus,Library,ListMusic,ListPlus,Music2,Pause,PencilLine,Play,Plus,Search,Shuffle,Sparkles,Trash2,Upload,X} from 'lucide-react'
import {Track,List} from '../shared'
import {store as s} from './store'
import {Art,Btn} from './controls'
import {Settings} from './settings'
import {lower,matches,recommend,reorder} from './core'
import {catalog,count,Group,total} from './catalog'
import {Table} from './table'
import {MenuState,Mode,Nav} from './menus'
const t=s.t
type Props={go:Nav;menu:(v:MenuState)=>void;dialog:(d:Mode)=>void;id:string;value:string}
const num=(n:number)=>count(n,s.ru)
function Blank({icon:Icon=Music2,title,children}:{icon?:any;title:string;children?:React.ReactNode}){
 return <div className="blank"><Icon/><h2>{title}</h2>{children}</div>
}
function EmptyLibrary({go}:{go:Nav}){
 return <section className="welcome">
   <div className="record"><i/><span><Disc3/></span></div>
   <h1>{t('Добавьте музыку','Add your music')}</h1>
   <p>{t('Перетащите сюда аудиофайлы или папку с музыкой.','Drop audio files or a music folder here.')}</p>
   <div className="buttons"><button className="primary" onClick={()=>s.run('folder')}><FolderPlus/>{t('Выбрать папку','Choose folder')}</button><button className="action" onClick={()=>s.run('files')}><FileMusic/>{t('Открыть файлы','Open files')}</button></div>
   <button className="link" onClick={()=>go('settings','sources')}><Cloud/>{t('Подключить свою онлайн-библиотеку','Connect your own server')}<ChevronRight/></button>
 </section>
}
function Gallery({groups,mode,go,cls=''}:{groups:Group[];mode:string;go:Nav;cls?:string}){
 const album=mode==='albums',list=mode==='playlists'
 return <div className={'gallery '+mode+' '+cls}>{groups.map(g=>{
   const note=album?[cls==='related'?'':g.artist,g.year].filter(Boolean).join(' · '):''
   return <button key={g.key} className="tile" onClick={()=>go(list?'list':mode.slice(0,-1),g.key)} title={g.name+(note?' — '+note:'')}>
     <Art url={g.cover}/><b>{g.name}</b><small>{note||num(g.tracks.length)}</small>
   </button>
 })}</div>
}
const playable=(items:Track[])=>items.filter(x=>!x.missing)
function Start({items,shuffle=true}:{items:Track[];shuffle?:boolean}){
 const valid=playable(items)
 const isCurrent=!!s.current&&valid.includes(s.current)
 const playing=isCurrent&&s.playing
 return <><button className="primary listen" disabled={!valid.length} onClick={()=>isCurrent?s.toggle():s.start(valid)}>{playing?<Pause fill="currentColor"/>:<Play fill="currentColor"/>}{playing?t('Пауза','Pause'):t('Слушать','Play')}</button>
 {shuffle&&<Btn className="circle" name={t('Вперемешку','Shuffle play')} disabled={!valid.length} onClick={()=>s.start(valid,Math.floor(Math.random()*valid.length),true)}><Shuffle/></Btn>}</>
}
function Release({group,others,go,menu,dialog,list}:{group:Group;others:Group[];list?:List}&Pick<Props,'go'|'menu'|'dialog'>){
 const {tracks,cover,name,artist,year}=group
 const liked=new Set(s.data.likes),all=tracks.length&&tracks.every(x=>liked.has(x.id))
 const popup=(e:React.MouseEvent,add=false)=>menu({x:e.clientX,y:e.clientY,items:tracks,add,list})
 const artistLink=artist&&<button className="artistLink" onClick={()=>go('artist',lower(artist))}>{artist}</button>
 const uniqueGenres=[...new Set(tracks.map(x=>x.genre).filter(Boolean))]
 const meta=[year,uniqueGenres.length===1&&uniqueGenres[0],num(tracks.length),total(tracks,s.ru)].filter(Boolean)
 return <>
   <div className="release">
    <Art url={cover}/>
    <div className="intro">
      <div className="eyebrow">{list?t('Плейлист','Playlist'):t('Альбом','Album')}</div>
      <h1 title={name}>{name}</h1>
      <div className="meta">{!list&&artistLink}{meta.map((v,i)=><span key={i}>{v}</span>)}</div>
      <div className="buttons">
       <Start items={tracks}/>
       {list?<><Btn className="circle" name={t('Переименовать','Rename')} onClick={()=>dialog({kind:'rename',list})}><PencilLine/></Btn>
         <Btn className="circle" name={t('Изменить обложку','Change cover')} onClick={async()=>{const v=await s.run('cover');if(v){list.cover=v;s.save(true)}}}><ImagePlus/></Btn>
         <Btn className="circle" name={t('Экспорт локальных файлов в M3U8','Export local files to M3U8')} disabled={!tracks.some(x=>!x.remote)} onClick={()=>s.run('exportList',list.name,list.ids)}><Download/></Btn>
         <Btn className="circle" name={t('Удалить плейлист','Delete playlist')} onClick={()=>dialog({kind:'delete',list})}><Trash2/></Btn></>:
         <><Btn className="circle" name={t('Добавить в плейлист','Add to playlist')} onClick={e=>popup(e,true)}><Plus/></Btn>
         <Btn className="circle" name={all?t('Убрать треки из избранного','Unfavorite tracks'):t('Все треки в избранное','Favorite tracks')} onClick={()=>{
           for(const x of tracks)all?liked.delete(x.id):liked.add(x.id)
           s.data.likes=[...liked];s.save(true);s.widget()
         }}><Heart fill={all?'currentColor':'none'}/></Btn>
         <Btn className="circle" name={t('Ещё','More')} onClick={e=>popup(e)}><Ellipsis/></Btn></>}
      </div>
    </div>
   </div>
   {!tracks.length?<Blank icon={ListMusic} title={t('В плейлисте пока нет музыки','No music in this playlist')}><p>{t('Нажмите «…» рядом с треком и выберите «В плейлист».','Use the track menu to add music to this playlist.')}</p><button className="action" onClick={()=>go('tracks')}>{t('Все треки','Tracks')}<ArrowRight/></button></Blank>:
   <div className={others.length?'spread':'single'}><section>
   <Table items={tracks} small={!list} menu={x=>menu({...x,list})} move={list?(i,j)=>{list.ids=reorder(tracks.map(x=>x.id),i,j);s.save(true)}:undefined}/>
   </section>
   {!!others.length&&<section className="more"><div className="heading"><h2>{t('Другие альбомы','More albums')}</h2><button className="link" onClick={()=>go('artist',lower(artist))}><span>{artist}</span><ChevronRight/></button></div><Gallery groups={others} mode="albums" go={go} cls="related"/></section>}</div>}
 </>
}
function Filter({value,change}:{value:string;change:(v:string)=>void}){
 return <div className="filter"><Search/><input placeholder={t('Фильтр','Filter')} aria-label={t('Фильтр','Filter')} value={value} onChange={e=>change(e.target.value)}/>{value&&<Btn name={t('Очистить','Clear')} onClick={()=>change('')}><X/></Btn>}</div>
}
function Results({id,value,go,menu,dialog}:Props){
 const [mode,set]=useState(id==='online'?'remote':'all')
 const query=lower(value)
 const matchesQuery=(v:string)=>matches(lower(v),query)
 const local=useMemo(()=>s.tracks.filter(x=>matches(s.text.get(x.id)!,query)),[s.tracks,query])
 const lists=s.data.lists.filter(l=>matchesQuery(l.name)),net=mode==='remote'
 const entries=mode==='local'?local:net?s.results:[...local,...s.results]
 const tabs={all:t('Всё','All'),local:t('На компьютере','Local'),...(s.servers.length?{remote:t('Онлайн','Online')}:{})}
 if(!value)return <Blank icon={Cloud} title={t('Онлайн-музыка','Online music')}><p>{s.servers.map(x=>x.name).join(' · ')}</p><p>{t('Введите запрос в строке поиска и нажмите Enter.','Enter a search term above and press Enter.')}</p><button className="action" onClick={()=>go('settings','sources')}>{t('Источники','Sources')}</button></Blank>
 return <><h1>{t('Поиск','Search')} <span>«{value}»</span></h1>
 <div className="tabs">{Object.entries(tabs).map(([k,v])=><button key={k} className={k===mode?'active':''} onClick={()=>set(k)}>{v}</button>)}</div>
 {!net&&!!lists.length&&<div className="chips">{lists.map(l=><button key={l.id} onClick={()=>go('list',l.id)}><ListMusic/>{l.name}</button>)}</div>}
 {mode!=='local'&&s.searching&&<p>{t('Поиск на сервере…','Searching servers…')}</p>}
 {mode!=='local'&&!!s.serversDown.length&&<p>{t('Нет связи','Unavailable')} · {s.serversDown.join(', ')}</p>}
 {entries.length?<Table key={mode} items={entries} menu={menu} showSource/>:!s.searching&&(!lists.length||net)&&<Blank icon={Search} title={t('Ничего не найдено','No results')}/>}</>
}
export function Page(props:Props){
 const {id,value,go,menu,dialog}=props
 const [filter,search]=useState(''),[sort,order]=useState('default'),[mode,set]=useState('mix')
 const tracks=s.tracks
 const albums=useMemo(()=>catalog(tracks,'albums'),[tracks])
 const grouping=id==='artists'||id==='artist'?'artists':id==='genres'||id==='genre'?'genres':'albums'
 const groups=useMemo(()=>grouping==='albums'?albums:catalog(tracks,grouping),[tracks,grouping])
 const query=lower(filter)
 const valid=(str:string)=>!query||lower(str).includes(query)
 const playlists=()=>s.data.lists.map(l=>{const tracks=s.resolve(l.ids);return {key:l.id,name:l.name,artist:'',tracks,cover:l.cover||tracks.find(x=>x.cover)?.cover}})
 const filterBox=<Filter value={filter} change={search}/>
 const sortBox=(options:Record<string,string>)=><select aria-label={t('Сортировка','Sort')} value={sort} onChange={e=>order(e.target.value)}>{Object.entries(options).map(([k,label])=><option key={k} value={k}>{label}</option>)}</select>
 const section=(title:string,target:string)=><div className="heading section"><h2>{title}</h2><button className="link" onClick={()=>go(target)}>{t('Показать все','Show all')}<ChevronRight/></button></div>
 if(id==='settings')return <Settings tab={value||'general'} select={k=>go('settings',k)}/>
 if(id==='search'||id==='online')return <Results {...props}/>
 if(id==='home'){
   if(!tracks.length)return <EmptyLibrary go={go}/>
   return <div className="home">
    <h1>{t('Главная','Home')}</h1>
    {!!albums.length&&<>{section(t('Недавно добавленные альбомы','Recently added albums'),'albums')}<Gallery groups={albums.slice(0,8)} mode="albums" go={go} cls="shelf"/></>}
    {section(t('Новые в медиатеке','Recently added'),'tracks')}<Table items={tracks.slice(0,18)} menu={menu}/></div>
 }
 if(id==='playlists'){
   return <><div className="heading"><h1>{t('Плейлисты','Playlists')}</h1><div className="buttons"><button className="action" onClick={()=>s.run('importList')}><Upload/>{t('Импорт','Import')}</button><button className="primary" onClick={()=>dialog({kind:'new'})}><Plus/>{t('Создать','Create')}</button></div></div>
     {s.data.lists.length?<Gallery groups={playlists()} mode="playlists" go={go}/>:<Blank icon={ListMusic} title={t('Нет плейлистов','No playlists')}><p>{t('Создайте первый плейлист или импортируйте M3U / M3U8.','Create your first playlist or import an M3U / M3U8 file.')}</p></Blank>}</>
 }
 if(id==='list'||id==='album'){
    const list=id==='list'?s.list(value):undefined
    const group=(id==='list'?playlists():albums).find(g=>g.key===value)
    if(!group)return <Blank icon={Disc3} title={t('Запись недоступна','Unavailable')}><button className="action" onClick={()=>go('home')}>{t('На главную','Home')}</button></Blank>
    const others=list||!group.artist?[]:albums.filter(g=>lower(g.artist)===lower(group.artist)&&g.key!==value).sort((a,b)=>(b.year||0)-(a.year||0))
    return <Release {...{group,others,go,menu,dialog,list}}/>
 }
 if(['albums','artists','genres'].includes(id)){
   const title=id==='albums'?t('Альбомы','Albums'):id==='artists'?t('Исполнители','Artists'):t('Жанры','Genres')
   const filtered=groups.filter(g=>valid(g.name)||id==='albums'&&valid(g.artist))
   if(sort==='name')filtered.sort((a,b)=>a.name.localeCompare(b.name))
   if(sort==='year')filtered.sort((a,b)=>(b.year||0)-(a.year||0))
   if(sort==='count')filtered.sort((a,b)=>b.tracks.length-a.tracks.length)
   return <><div className="heading"><h1>{title} <span>{filtered.length}</span></h1><div className="buttons">{filterBox}{sortBox({default:t('По добавлению','Recently added'),name:t('По названию','Name'),...(id==='albums'?{year:t('По году','Year')} as Record<string,string>:{}),count:t('По числу треков','Track count')})}</div></div>
   {filtered.length?<Gallery groups={filtered} mode={id} go={go}/>:<Blank icon={Disc3} title={query?t('Нет совпадений','No matches'):t('Нет данных в тегах','No tags found')}><p>{t('Добавьте файлы с метаданными или заполните сведения о треках.','Add tagged files or edit your track details.')}</p><button className="action" onClick={()=>s.run('files')}>{t('Добавить файлы','Add files')}</button></Blank>}</>
 }
 const selected=groups.find(g=>g.key===value)
 const titles:Record<string,string>={tracks:t('Все треки','Tracks'),recent:t('Недавно прослушано','Recently played'),favorites:t('Избранное','Favorites'),recommend:t('Рекомендации','For you')}
 const title=titles[id]||selected?.name||'—'
 const recent=()=>s.resolve(Object.keys(s.data.stats).filter(i=>s.data.stats[i].last).sort((a,b)=>s.data.stats[b].last-s.data.stats[a].last))
 const items=id==='tracks'?tracks:id==='favorites'?s.resolve(s.data.likes):id==='recent'?recent():id==='recommend'?recommend(tracks,s.data.stats,new Set(s.data.likes),mode,s.current,s.game):selected?.tracks||[]
 const needStats=(id==='recent'||id==='recommend'&&['game','day','forgot'].includes(mode))&&!s.p.stats
 const rows=query?items.filter(x=>valid([x.title,x.artist,x.album,x.genre,x.format].join(' '))):sort==='default'?items:items.slice()
 if(sort==='duration')rows.sort((a,b)=>b.duration-a.duration)
 else if(sort!=='default'){const key=sort as 'title'|'artist'|'album';rows.sort((a,b)=>a[key].localeCompare(b[key]))}
 const prev=id==='artist'?catalog(items,'albums'):[]
 const modes={mix:t('Мой микс','My mix'),similar:t('Похожие','Similar'),game:t('Для игр','For gaming'),forgot:t('Давно не слушали','Rediscover'),day:t('По времени суток','Time of day')}
 return <>
   <div className="heading"><h1>{title} <span>{needStats?'':rows.length}</span></h1>{!!items.length&&!needStats&&<div className="buttons">{filterBox}{sortBox({default:t('По умолчанию','Default'),title:t('По названию','Title'),artist:t('По исполнителю','Artist'),album:t('По альбому','Album'),duration:t('По длительности','Duration')})}</div>}</div>
   {id==='recommend'&&<div className="tabs">{Object.entries(modes).map(([k,v])=><button className={mode===k?'active':''} key={k} onClick={()=>{set(k);search('')}}>{v}</button>)}</div>}
   {needStats?<Blank icon={History} title={t('История выключена','History is off')}><p>{t('С вашего разрешения ReSound сохранит статистику прослушиваний на этом компьютере.','With your permission, ReSound will store listening statistics locally.')}</p><button className="primary" onClick={()=>go('settings','general')}>{t('Настройки истории','History settings')}</button></Blank>:
   rows.length?<>{!!prev.length&&<Gallery groups={prev} mode="albums" go={go} cls="shelf artistShelf"/>}
   <div className="buttons rowActions"><Start items={rows}/><Btn className="circle" name={t('Добавить в плейлист','Add to playlist')} onClick={e=>menu({items:rows,x:e.clientX,y:e.clientY,add:true})}><ListPlus/></Btn><p>{total(rows,s.ru)}</p></div>
   <Table key={mode+query} items={rows} menu={menu} showSource={rows.some(x=>x.remote)}/></>:query?<Blank icon={Search} title={t('Нет совпадений','No matches')}/>:id==='favorites'?<Blank icon={Heart} title={t('Здесь будут любимые треки','Your favorite tracks')}><p>{t('Нажмите на сердце рядом с треком.','Click the heart next to a track.')}</p></Blank>:id==='recommend'?<Blank icon={Sparkles} title={t('Пока мало данных','Not enough data yet')}><p>{mode==='similar'?t('Выберите трек, чтобы найти похожие по исполнителю, жанру или альбому.','Choose a song to find related music.'):t('Подборки учитывают ваши отметки и историю прослушиваний.','Mixes use likes and listening history.')}</p></Blank>:id==='recent'?<Blank icon={History} title={t('Здесь появятся прослушанные треки','Played tracks will appear here')}/>:<EmptyLibrary go={go}/>}</>
}
