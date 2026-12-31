import React,{useEffect,useState} from 'react'
import {Check,Cloud,Download,Folder,Gamepad2,Keyboard,Monitor,Moon,Plus,RefreshCw,SlidersHorizontal,Sun,Trash2,Upload,X} from 'lucide-react'
import {store as s,call} from './store'
import {Btn,Slider} from './controls'
import {presets,frequencies} from './audio'
import {defaults,shortcuts,Prefs,time} from '../shared'
const t=s.t
export function Field({label,note,children}:{label:string;note?:string;children:React.ReactNode}){
  return <div className="field"><div><strong>{label}</strong>{note&&<small>{note}</small>}</div>{children}</div>
}
function Toggle({k,label,note}:{k:keyof Prefs;label:string;note?:string}){
  return <Field label={label} note={note}><button role="switch" aria-label={label} aria-checked={!!s.p[k]} className={'switch '+(s.p[k]?'checked':'')} onClick={()=>s.change({[k]:!s.p[k]})}><i/></button></Field>
}
function Range({k,label,min,max,step=1,unit='%'}:{k:'size'|'seconds'|'opacity'|'fade';label:string;min:number;max:number;step?:number;unit?:string}){
  return <Field label={label}><div className="range"><Slider label={label} value={s.p[k]} min={min} max={max} step={step} change={n=>s.change({[k]:n})}/><span>{s.p[k]}{unit}</span></div></Field>
}
export function Equalizer(){
  const p=s.p
  const preset=Object.keys(presets).find(k=>presets[k].join()===p.eq.join())
  return <><div className="chips">{Object.keys(presets).map((k,i)=><button key={k} className={preset===k?'selected':''} onClick={()=>s.change({eq:[...presets[k]]})}>{s.ru?['Сброс','Бас','Вокал','Рок','Электроника'][i]:k}</button>)}</div>
    <div className="eq">{frequencies.map((f,i)=><label key={f}><span>{p.eq[i]>0?'+':''}{p.eq[i]}</span><Slider label={f+' Hz'} min={-12} max={12} value={p.eq[i]} change={n=>s.change({eq:p.eq.map((v,j)=>j===i?n:v)})}/><span>{f>=1000?f/1000+'k':f}</span></label>)}</div>
    <Toggle k="replay" label="ReplayGain" note={t('По тегам трека или альбома','From track or album tags')}/>
    <Range k="fade" label={t('Плавный переход','Crossfade')} min={0} max={12} step={.5} unit={t(' с',' s')}/></>
}
function Device(){
  const [list,set]=useState<MediaDeviceInfo[]>([])
  useEffect(()=>{
    const update=()=>navigator.mediaDevices?.enumerateDevices().then(l=>set(l.filter(x=>x.kind==='audiooutput'&&x.deviceId&&x.deviceId!=='default'))).catch(()=>{})
    void update();navigator.mediaDevices?.addEventListener('devicechange',update);return ()=>navigator.mediaDevices?.removeEventListener('devicechange',update)
  },[])
  return <Field label={t('Устройство вывода','Output device')} note={t('Доступные системе аудиовыходы','Outputs exposed by the system')}><select value={s.p.sink} onChange={e=>s.change({sink:e.target.value})}><option value="">{t('Как в Windows','Windows default')}</option>{list.map((d,i)=><option value={d.deviceId} key={i}>{d.label||t('Выход ','Output ')+(i+1)}</option>)}</select></Field>
}
function Keys(){
  const [pick,set]=useState('')
  const keys=s.p.keys
  const names={toggle:t('Играть / пауза','Play / Pause'),next:t('Следующий трек','Next track'),prev:t('Предыдущий трек','Previous track'),up:t('Громче','Volume up'),down:t('Тише','Volume down'),mute:t('Отключить звук','Mute'),like:t('В избранное','Favorite'),overlay:t('Показать / скрыть оверлей','Toggle overlay')}
  function capture(e:React.KeyboardEvent,k:string){
    e.preventDefault();e.stopPropagation()
    if(e.key==='Escape'){set('');return}
    const code=e.code.replace(/^(Key|Digit|Arrow)/,'')
    const seq=[e.ctrlKey?'Ctrl':'',e.altKey?'Alt':'',e.shiftKey?'Shift':'',e.metaKey?'Super':'',code].filter(Boolean)
    if(seq.length<2||!/^(?:[A-Z0-9]|F(?:[1-9]|1\d|2[0-4])|Space|Left|Up|Down|Right|Home|End|PageUp|PageDown|Insert|Delete)$/.test(code))return
    const key=seq.join('+')
    if(Object.entries(keys).some(([a,v])=>a!==k&&v===key))return s.toast(t('Сочетание уже назначено','Shortcut already assigned'))
    s.change({keys:{...keys,[k]:key}});set('')
  }
  return <><div className="heading"><h2>{t('Глобальные клавиши','Global shortcuts')}</h2><button className="action" onClick={()=>s.change({keys:{...shortcuts}})}>{t('Сбросить','Reset')}</button></div><p>{t('Нажмите на сочетание и задайте новое с Ctrl, Shift, Alt или Win. Esc отменяет ввод.','Choose a shortcut, then press a combination with Ctrl, Shift, Alt or Win. Esc cancels.')}</p>
  {(Object.keys(keys) as (keyof typeof keys)[]).map(k=><Field key={k} label={names[k]} note={s.conflicts.includes(k)?t('Не удалось зарегистрировать в системе','System refused this shortcut'):undefined}><div className="row"><button className="action key" onClick={()=>set(k)} onBlur={()=>set('')} onKeyDown={e=>pick===k&&capture(e,k)}>{pick===k?'…':keys[k]?.split('+').join(' + ')||t('Не задано','Off')}</button><Btn name={t('Убрать','Clear')} onClick={()=>s.change({keys:{...keys,[k]:''}})}><X/></Btn></div></Field>)}</>
}
function Games(){
  const [exe,setExe]=useState(''),[list,setList]=useState(''),[volume,setVolume]=useState(40),[overlay,setOverlay]=useState(true)
  const p=s.p,pl=list||s.data.lists[0]?.id
  return <><Toggle k="profiles" label={t('Игровые профили','Game profiles')} note={t('Проверять имена процессов раз в 6 секунд. После игры вернуть очередь и громкость.','Check process names every six seconds and restore playback on exit.')}/>
  {p.games.map(g=><Field key={g.exe} label={g.exe} note={(s.list(g.list)?.name||'—')+' · '+g.volume+'%'+(g.overlay?t(' · Оверлей',' · Overlay'):'')}><Btn name={t('Удалить','Delete')} onClick={()=>s.change({games:p.games.filter(x=>x!==g)})}><Trash2/></Btn></Field>)}
  <h2>{t('Новый профиль','New profile')}</h2>
  {!pl?<p>{t('Сначала создайте плейлист с музыкой.','Create a playlist with music first.')}</p>:<>
    <Field label={t('Игра','Game')}><button className="action" onClick={async()=>{const v=await s.run('exe');if(v)setExe(v)}}><Folder/>{exe||t('Выбрать EXE','Choose EXE')}</button></Field>
    <Field label={t('Плейлист','Playlist')}><select value={pl} onChange={e=>setList(e.target.value)}>{s.data.lists.map(l=><option key={l.id} value={l.id}>{l.name}</option>)}</select></Field>
    <Field label={t('Громкость','Volume')}><div className="range"><Slider label="Volume" value={volume} change={setVolume}/>{volume}%</div></Field>
    <Field label={t('Показывать оверлей','Show overlay')}><input type="checkbox" checked={overlay} onChange={()=>setOverlay(!overlay)}/></Field>
    <button className="primary" disabled={!exe||!s.list(pl)?.ids.length} onClick={()=>{s.change({games:[...p.games.filter(g=>g.exe!==exe),{exe,list:pl,volume,overlay}]});setExe('')}}><Plus/>{t('Сохранить профиль','Save profile')}</button>
  </>}</>
}
function Network(){
  const [name,n]=useState(''),[url,u]=useState(''),[key,k]=useState(''),[pending,busy]=useState(false)
  return <><h2>OpenSubsonic</h2><p>{t('Подключите собственную библиотеку на совместимом сервере, например Navidrome с поддержкой API Key. Используйте только записи, к которым у вас есть доступ.','Connect a personal library such as Navidrome with API Key support. Use only recordings you are authorized to access.')}</p>
    {s.servers.map(server=><Field key={server.id} label={server.name}><button className="action" onClick={()=>void s.disconnect(server.id)}>{t('Отключить','Disconnect')}</button></Field>)}
    <form className="server" onSubmit={async e=>{
      e.preventDefault();busy(true)
      try{s.servers=await call('connect',name,url,key);k('');u('');n('');s.toast(t('Сервер подключён','Server connected'))}
      catch{s.toast(t('Проверьте адрес, ключ, поддержку API Key и хранилище Windows.','Check URL, API Key support, credentials and secure storage.'))}finally{busy(false)}
    }}>
      <input placeholder={t('Название библиотеки','Library name')} value={name} onChange={e=>n(e.target.value)} maxLength={70}/>
      <input required type="url" placeholder="https://music.example.org" value={url} onChange={e=>u(e.target.value)}/>
      <input required type="password" autoComplete="off" placeholder="API Key" value={key} onChange={e=>k(e.target.value)}/>
      <p>{t('Ключ шифруется в Windows. Поиск на сервере запускается только по Enter или кнопке. HTTP разрешён только на этом компьютере.','The key is encrypted on Windows. Online search requires Enter or a click. HTTP is limited to loopback.')}</p>
      <button className="primary" disabled={pending}><Cloud/>{pending?'…':t('Проверить и подключить','Test and connect')}</button>
    </form></>
}
export function Settings({tab,select}:{tab:string;select:(x:string)=>void}){
  const p=s.p
  const tabs={general:t('Основные','General'),library:t('Медиатека','Library'),audio:t('Звук','Audio'),overlay:t('Оверлей','Overlay'),keys:t('Клавиши','Keys'),games:t('Игры','Games'),sources:t('Источники','Sources')}
  const stat=Object.values(s.data.stats)
  return <section className="settings"><h1>{t('Настройки','Settings')}</h1>
    <div className="tabs">{Object.entries(tabs).map(([id,label])=><button key={id} className={tab===id?'active':''} onClick={()=>select(id)}>{label}</button>)}</div>
    {tab==='general'&&<>
      <Field label={t('Тема оформления','Appearance')}><div className="chips">{[Monitor,Sun,Moon].map((Icon,i)=><button className={p.theme===['auto','light','dark'][i]?'selected':''} key={i} onClick={()=>s.change({theme:['auto','light','dark'][i]})}><Icon/>{[t('Системная','System'),t('Светлая','Light'),t('Тёмная','Dark')][i]}</button>)}</div></Field>
      <Field label={t('Язык','Language')}><select value={p.lang} onChange={e=>s.change({lang:e.target.value})}><option value="ru">Русский</option><option value="en">English</option></select></Field>
      <Toggle k="tray" label={t('Сворачивать в трей при закрытии','Close to system tray')}/>
      <Field label={t('Запускать вместе с Windows','Start with Windows')}><button className={'switch '+(s.login?'checked':'')} role="switch" aria-checked={s.login} onClick={async()=>{s.login=await s.run('login',!s.login);s.touch()}}><i/></button></Field>
      <h2>{t('История и рекомендации','History and recommendations')}</h2>
      <Toggle k="stats" label={t('Хранить статистику на этом компьютере','Store statistics on this computer')} note={t('Прослушивания, время суток, повторы, пропуски и активный игровой профиль.','Listens, time of day, repeats, skips and active game profile.')}/>
      {!!stat.length&&<Field label={time(stat.reduce((a,b)=>a+b.seconds,0))+' · '+stat.reduce((a,b)=>a+b.count,0)+t(' прослушиваний',' listens')} note={stat.reduce((a,b)=>a+b.skips,0)+t(' пропусков',' skips')+' · '+stat.reduce((a,b)=>a+b.repeats,0)+t(' повторов',' repeats')}><button className="action" onClick={()=>{if(confirm(t('Удалить статистику?','Delete statistics?'))){s.data.stats={};s.save(true)}}}>{t('Очистить','Clear')}</button></Field>}
      <div className="buttons"><button className="action" onClick={()=>s.run('export')}><Download/>{t('Экспорт настроек','Export settings')}</button><button className="action" onClick={async()=>{const x=await s.run('import');if(x)s.change(x)}}><Upload/>{t('Импорт настроек','Import settings')}</button><button className="action" onClick={()=>call('window','exit')}>{t('Выйти из ReSound','Quit ReSound')}</button></div>
    </>}
    {tab==='library'&&<>
      <Field label={t('Обложки треков','Track artwork')} note={t('ReSound проверяет теги, файл с именем трека и обложку папки (cover, folder, front). Выбранная вручную картинка имеет приоритет.','ReSound checks tags, a matching image and folder artwork (cover, folder, front). Custom artwork takes priority.')}><button className="action" onClick={()=>s.run('filesWithCover')}><Plus/>{t('Треки с обложкой','Tracks with cover')}</button></Field>
      <Toggle k="copy"  label={t('Копировать новые файлы в хранилище','Copy new files into managed storage')} note={t('Иначе музыка остаётся в исходных папках. Ранее добавленные папки сохраняют свой режим.','Otherwise, reference files in place. Existing folders retain their import mode.')}/>
      <div className="heading"><h2>{t('Отслеживаемые папки','Watched folders')}</h2><Btn name={t('Обновить','Rescan')} onClick={()=>s.run('scan')}><RefreshCw/></Btn></div>
      {s.folders.map(f=><Field key={f.path} label={f.path} note={f.copy?t('Копировать','Copy'):t('Без копирования','Reference')}><Btn name={t('Прекратить отслеживание','Stop watching')} onClick={()=>s.run('detach',f.path)}><X/></Btn></Field>)}
      <div className="buttons"><button className="action" onClick={()=>s.run('folder')}><Folder/>{t('Добавить папку','Add folder')}</button><button className="action" onClick={async()=>{if(await s.run('backup'))s.toast(t('Копия сохранена','Backup saved'))}}><Download/>{t('Резервная копия базы','Back up database')}</button></div>
      <p>{t('Копия содержит плейлисты, пути к файлам, настройки, историю и зашифрованные ключи серверов. Храните её в защищённом месте. Музыка и обложки хранятся отдельно.','The database contains playlists, file paths, settings, history and encrypted server keys. Keep it private. Audio and artwork are separate.')}</p>
    </>}
    {tab==='audio'&&<><Device/><Toggle k="wave" label={t('Звуковая волна','Waveform')} note={t('Для локальных файлов до 6 минут и 32 МБ. Во время игрового профиля используется обычная шкала.','Local files up to 6 minutes and 32 MB. Disabled in game profiles.')}/><h2>{t('Эквалайзер','Equalizer')}</h2><Equalizer/></>}
    {tab==='overlay'&&<>
      <div className="heading"><button className="primary" onClick={()=>s.command('overlay')}><Gamepad2/>{s.visible?t('Скрыть оверлей','Hide overlay'):t('Показать оверлей','Show overlay')}</button><kbd>{p.keys.overlay.replaceAll('+',' + ')}</kbd></div>
      <p>{t('Для оконных и безрамочных игр. В эксклюзивном полноэкранном режиме виджет может быть скрыт.','For windowed and borderless games. Exclusive fullscreen may hide the widget.')}</p>
      <Toggle k="pinned" label={t('Поверх остальных окон','Always on top')}/>
      <Toggle k="pass" label={t('Пропускать нажатия мыши','Click through')} note={t('Управление через горячие клавиши','Control playback with shortcuts')}/>
      <Toggle k="notify" label={t('Показывать при смене трека','Show on track change')}/>
      <Toggle k="hide" label={t('Скрывать автоматически','Auto-hide')}/>
      {p.hide&&<Range k="seconds" label={t('Время показа','Display time')} min={1} max={30} unit={t(' с',' s')}/>}
      <Range k="size" label={t('Размер','Size')} min={75} max={150} step={5}/>
      <Range k="opacity" label={t('Непрозрачность','Opacity')} min={25} max={100}/>
      <Field label={t('Расположение','Position')} note={p.pass?t('Для перемещения отключите пропуск нажатий мыши.','Turn off click-through to move the widget.'):t('Перетащите оверлей за обложку или название. Позиция сохранится автоматически.','Drag the cover or title to move the widget. Its position is saved automatically.')}>
        <select aria-label={t('Расположение','Position')} value={p.corner} onChange={e=>s.change({corner:e.target.value})}>
          {['tl','tr','bl','br','free'].map((k,i)=><option key={k} value={k}>{(s.ru?['Сверху слева','Сверху справа','Снизу слева','Снизу справа','Свободно']:['Top left','Top right','Bottom left','Bottom right','Free position'])[i]}</option>)}
        </select>
      </Field>
      <Field label={t('Тема виджета','Widget theme')}><select value={p.overlayTheme} onChange={e=>s.change({overlayTheme:e.target.value})}><option value="sync">ReSound</option><option value="light">{t('Светлая','Light')}</option><option value="dark">{t('Тёмная','Dark')}</option></select></Field>
    </>}
    {tab==='keys'&&<Keys/>}{tab==='games'&&<Games/>}{tab==='sources'&&<Network/>}
  </section>
}
