
export type Track = {
  id:string; title:string; artist:string; albumArtist?:string; album:string; genre:string; duration:number
  format:string; cover:string; automaticCover?:string; customCover?:boolean; coverSource?:'embedded'|'folder'|'track'; year?:number; no?:number; rate?:number; gain?:number; peak?:number
  added:number; missing?:boolean; remote?:string; path?:string; copy?:boolean
}
export type List={id:string; name:string; ids:string[]; cover?:string}
export type Game={exe:string; list:string; volume:number; overlay:boolean}
export type Stat={count:number; seconds:number; skips:number; last:number; repeats:number; hours:number[]; games:Record<string,number>}
export type Stats=Record<string,Stat>
export const shortcuts={toggle:'Ctrl+Alt+P',next:'Ctrl+Alt+Right',prev:'Ctrl+Alt+Left',up:'Ctrl+Alt+Up',down:'Ctrl+Alt+Down',mute:'Ctrl+Alt+M',like:'Ctrl+Alt+F',overlay:'Ctrl+Alt+O'}
export const defaults={
  theme:'auto', lang:'ru', compact:false, volume:65, muted:false, shuffle:false, repeat:0,
  copy:false, tray:true, stats:false, wave:true, replay:false, fade:0, sink:'', eq:[0,0,0,0,0,0,0,0,0,0],
  pinned:true, pass:false, hide:false, notify:false, seconds:5, size:100, opacity:95, corner:'tr', overlayX:22, overlayY:22, overlayTheme:'sync',
  profiles:false, games:[] as Game[], keys:shortcuts
}
export type Prefs = typeof defaults
export type LibraryState = {prefs:Prefs; lists:List[]; likes:string[]; queue:string[]; index:number; stats:Stats; searches:string[]}
export type Snapshot={tracks:Track[];folders:{path:string;copy:boolean}[];state:LibraryState;position:number;servers:{id:string;name:string}[];login:boolean;conflicts:string[]}
export type Overlay={track?:Track;playing:boolean;current:number;duration:number;volume:number;liked:boolean;lang:string;theme:string}
export function normalizePrefs(val:any):Prefs {
  const x={...defaults}
  if(!val||typeof val!=='object')return x
  for (const k of Object.keys(defaults) as (keyof Prefs)[]) if (typeof defaults[k]!=='object'&&typeof val[k]===typeof defaults[k]) (x as any)[k]=val[k]
  const clamp=(n:number,a:number,b:number)=>Math.min(b,Math.max(a,n||0))
  x.volume=clamp(x.volume,0,100);x.fade=clamp(x.fade,0,12);x.size=clamp(x.size,75,150);x.opacity=clamp(x.opacity,25,100);x.seconds=clamp(x.seconds,1,30)
  if(!['tl','tr','bl','br','free'].includes(x.corner))x.corner='tr'
  x.overlayX=Math.round(clamp(x.overlayX,-100000,100000))
  x.overlayY=Math.round(clamp(x.overlayY,-100000,100000))
  x.eq=defaults.eq.map((_,i)=>clamp(Number(val.eq?.[i]),-12,12))
  x.keys={...shortcuts}
  for(const k of Object.keys(shortcuts) as (keyof typeof shortcuts)[]){
    const key=val.keys?.[k]
    if(typeof key==='string' && (!key || /^(?:(?:Ctrl|Alt|Shift|Super)\+){1,4}(?:[A-Z0-9]|F(?:[1-9]|1\d|2[0-4])|Space|Left|Up|Down|Right|Home|End|PageUp|PageDown|Insert|Delete)$/i.test(key))) x.keys[k]=key
  }
  x.games=Array.isArray(val.games)?val.games.filter((g:any)=>g&&typeof g.exe==='string'&&g.exe.toLowerCase().endsWith('.exe')&&typeof g.list==='string'&&typeof g.volume==='number'&&typeof g.overlay==='boolean').slice(0,100).map((g:Game)=>({...g,volume:clamp(g.volume,0,100)})):[]
  return x
}
export function initial():LibraryState{return {prefs:normalizePrefs({}),lists:[],likes:[],queue:[],index:0,stats:{},searches:[]}}
export const pictureTypes=['jpg','jpeg','png','webp']
export const formats=['mp3','flac','wav','ogg','oga','aac','m4a','opus','weba']
export const extMime:Record<string,string>={mp3:'audio/mpeg',flac:'audio/flac',wav:'audio/wav',ogg:'audio/ogg',oga:'audio/ogg',aac:'audio/aac',m4a:'audio/mp4',opus:'audio/ogg',weba:'audio/webm',aiff:'audio/aiff',aif:'audio/aiff'}
export const media=(id:string)=>'resound://app/audio/'+encodeURIComponent(id)
export function time(t:number){t=Math.max(0,Math.floor(t)||0);return (t>=3600?Math.floor(t/3600)+':':'')+String(Math.floor(t/60)%60).padStart(t>=3600?2:1,'0')+':'+String(t%60).padStart(2,'0')}

