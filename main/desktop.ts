import {app,BrowserWindow,globalShortcut,Menu,screen,Tray,nativeImage} from 'electron'
import {join} from 'node:path'
import {execFile} from 'node:child_process'
import {keepOnScreen,placement,widgetSize,Point} from './placement'
import {Prefs,Game,Overlay} from '../shared'

export function activeGame(csv:string,games:Game[]){
  const names=new Set(csv.split(/\r?\n/).map(x=>/^"([^"]+)"/.exec(x)?.[1]?.toLowerCase()))
  return games.find(g=>names.has(g.exe.toLowerCase()))
}
export function lockWindow(w:BrowserWindow){
  w.webContents.setWindowOpenHandler(()=>({action:'deny'}))
  w.webContents.on('will-navigate',e=>e.preventDefault())
}
export class Desktop{
  overlay?:BrowserWindow
  drag?:{offset:Point;start:Point;moved:boolean}
  tray?:Tray
  timer?:NodeJS.Timeout
  poll?:NodeJS.Timeout
  last?:Overlay
  active=''
  prefs:Prefs
  conflicts:string[]=[]
  quitting=false
  constructor(public win:BrowserWindow,prefs:Prefs){
    this.prefs=prefs
    if(process.platform==='win32'){
      const icon=nativeImage.createFromPath(join(__dirname,'icon.png')).resize({width:24})
      this.tray=new Tray(icon);this.tray.setToolTip('ReSound')
      this.tray.on('click',()=>this.show())
    }
    this.apply(prefs,true)
    const updateDisplay=()=>{if(this.overlay&&!this.drag)this.layout()}
    screen.on('display-metrics-changed',updateDisplay)
    screen.on('display-added',updateDisplay)
    screen.on('display-removed',updateDisplay)
    win.on('close',e=>{
      if(!this.quitting&&this.tray&&this.prefs.tray){e.preventDefault();win.hide()}
      else if(!this.quitting)app.quit()
    })
    app.on('before-quit',()=>{this.quitting=true})
    app.on('will-quit',()=>{clearInterval(this.poll);globalShortcut.unregisterAll()})
  }
  show(){if(this.win.isMinimized())this.win.restore();this.win.show();this.win.focus()}
  send(action:string,data?:any){if(!this.win.isDestroyed())this.win.webContents.send('event',action,data)}
  command(a:string,value?:any){if(a==='overlay')this.toggle();else this.send('control',{a,value})}
  apply(p:Prefs,first=false){
    const old=this.prefs;this.prefs=p
    if(first||old.lang!==p.lang){
      const ru=p.lang==='ru'
      this.tray?.setContextMenu(Menu.buildFromTemplate([
        {label:'ReSound',click:()=>this.show()},
        {label:ru?'Играть / пауза':'Play / Pause',click:()=>this.command('toggle')},
        {label:ru?'Следующий трек':'Next track',click:()=>this.command('next')},
        {label:ru?'Оверлей':'Overlay',click:()=>this.toggle()},
        {type:'separator'},{label:ru?'Выйти':'Quit',click:()=>app.quit()}]))
    }
    if(first||JSON.stringify(old.keys)!==JSON.stringify(p.keys)){
      this.conflicts=[]
      globalShortcut.unregisterAll()
      for(const [a,key] of Object.entries(p.keys)){
        if(!key)continue
        try{if(!globalShortcut.register(key,()=>this.command(a)))this.conflicts.push(a)}catch{this.conflicts.push(a)}
      }
    }
    if(first||old.profiles!==p.profiles||JSON.stringify(old.games)!==JSON.stringify(p.games)){
      clearInterval(this.poll)
      if(this.active){this.send('profile',null);this.active=''}
      if(process.platform==='win32'&&p.profiles&&p.games.length){
        const system=process.env.SystemRoot||'C:\\Windows'
        this.poll=setInterval(()=>{
          execFile(join(system,'System32','tasklist.exe'),['/FO','CSV','/NH'],{windowsHide:true,timeout:4500,maxBuffer:4e6},(err,out)=>{
            if(err||!this.prefs.profiles)return
            const g=activeGame(out,this.prefs.games)
            if(this.active!==(g?.exe||'')){
              this.active=g?.exe||'';this.send('profile',g||null)
            }
          })
        },6000)
      }
    }
    if(this.overlay){
      if(p.pass&&this.drag)this.drag=undefined
      if(!this.drag&&(old.size!==p.size||old.corner!==p.corner||old.overlayX!==p.overlayX||old.overlayY!==p.overlayY||
          old.pass!==p.pass||old.pinned!==p.pinned||old.opacity!==p.opacity))this.layout()
      if(!p.hide)clearTimeout(this.timer)
      else if((!old.hide||p.seconds!==old.seconds)&&this.overlay.isVisible()&&!this.drag)this.autohide()
    }
    return this.conflicts
  }
  layout(p=this.prefs){
    const w=this.overlay
    if(!w||w.isDestroyed())return
    const box=p.corner==='free'?{...widgetSize(p.size),x:p.overlayX,y:p.overlayY}:this.win.getBounds()
    const area=screen.getDisplayMatching(box).workArea
    w.setBounds(placement(p,area))
    w.setIgnoreMouseEvents(p.pass)
    w.setAlwaysOnTop(p.pinned,'screen-saver')
    if(process.platform==='win32')w.setOpacity(p.opacity/100)
  }
  moveOverlay(phase:string,x:number,y:number){
    const w=this.overlay
    if(!w||this.prefs.pass||!w.isVisible()||!Number.isFinite(x)||!Number.isFinite(y))return
    const cursor={x:Math.round(x),y:Math.round(y)}
    const current=w.getBounds()
    if(phase==='start'){
      clearTimeout(this.timer)
      this.drag={start:cursor,offset:{x:cursor.x-current.x,y:cursor.y-current.y},moved:false}
      return
    }
    const drag=this.drag
    if(!drag)return
    if(phase==='move'||phase==='end'){
      if(Math.hypot(cursor.x-drag.start.x,cursor.y-drag.start.y)>=3)drag.moved=true
      if(drag.moved){
        const area=screen.getDisplayNearestPoint(cursor).workArea
        const next=keepOnScreen({...current,x:cursor.x-drag.offset.x,y:cursor.y-drag.offset.y},area)
        if(next.x!==current.x||next.y!==current.y)w.setPosition(next.x,next.y,false)
      }
    }
    if(phase==='end'||phase==='cancel'){
      this.drag=undefined
      if(drag.moved){
        const pos=w.getBounds()
        const spot={corner:'free',overlayX:pos.x,overlayY:pos.y}
        this.prefs={...this.prefs,...spot}
        this.send('placement',spot)
      }
      this.autohide()
    }
  }
  autohide(){
    clearTimeout(this.timer)
    if(this.prefs.hide)this.timer=setTimeout(()=>this.toggle(false),this.prefs.seconds*1000)
  }
  toggle(show=!this.overlay?.isVisible()){
    if(!show){clearTimeout(this.timer);this.drag=undefined;this.overlay?.hide();this.send('visible',false);return}
    if(!this.overlay){
      const w=this.overlay=new BrowserWindow({frame:false,transparent:true,focusable:false,skipTaskbar:true,resizable:false,show:false,hasShadow:false,webPreferences:{preload:join(__dirname,'preload.cjs'),sandbox:true,contextIsolation:true,nodeIntegration:false}})
      lockWindow(w);w.removeMenu()
      w.webContents.on('did-finish-load',()=>{this.layout();w.webContents.send('event','widget',this.last)})
      w.on('closed',()=>{this.drag=undefined;this.overlay=undefined})
      void w.loadURL('resound://app/index.html#overlay')
    }
    if(this.drag)return
    this.layout();this.overlay.showInactive();this.overlay.webContents.send('event','widget',this.last)
    this.autohide();this.send('visible',true)
  }
  update(s:Overlay){
    const switched=s.track&&s.track.id!==this.last?.track?.id
    this.last=s
    if(switched&&this.prefs.notify&&s.playing)this.toggle(true)
    if(this.overlay?.isVisible())this.overlay.webContents.send('event','widget',s)
  }
}
