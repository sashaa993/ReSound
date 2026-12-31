import {app,BrowserWindow,nativeTheme,dialog,ipcMain,protocol,session,nativeImage,safeStorage,shell} from 'electron'
import {join,basename,extname} from 'node:path'
import * as fs from 'node:fs/promises'
import {existsSync} from 'node:fs'
import {Library,localResponse,parseM3U,exportM3U} from './library'
import {picturePath} from './artwork'
import {Desktop,lockWindow} from './desktop'
import {Sources} from './sources'
import {pictureTypes,formats,LibraryState,normalizePrefs,Track} from '../shared'
app.setName('ReSound')
app.setAppUserModelId('ReSound')
protocol.registerSchemesAsPrivileged([{scheme:'resound',privileges:{standard:true,secure:true,supportFetchAPI:true,stream:true,corsEnabled:true}}])
let desk:Desktop
if(!app.requestSingleInstanceLock()){app.quit()}else{
  app.on('second-instance',()=>desk?.show())
  app.whenReady().then(start).catch(e=>{dialog.showErrorBox('ReSound',String(e));app.quit()})
}
async function start(){
  const home=join(app.getPath('userData'),'Library')
  // nativeImage supports PNG and JPEG. Use Chromium's isolated image decoder for WebP.
  let artSeq=0
  const webpJobs=new Map<number,(data:Buffer)=>void>()
  function decodeWebP(buf:Buffer){
    return new Promise<Buffer>(resolve=>{
      const id=++artSeq
      const finish=(jpeg:Buffer)=>{clearTimeout(timer);webpJobs.delete(id);resolve(jpeg)}
      const timer=setTimeout(()=>finish(Buffer.alloc(0)),6000)
      webpJobs.set(id,finish)
      win.webContents.send('decode-webp',id,buf)
    })
  }
  const lib=new Library(home,(buf)=>{
    if(buf.toString('ascii',0,4)==='RIFF'&&buf.toString('ascii',8,12)==='WEBP')return decodeWebP(buf)
    let img=nativeImage.createFromBuffer(buf)
    if(img.isEmpty())return Buffer.alloc(0)
    const {width,height}=img.getSize()
    if(Math.max(width,height)>760)img=img.resize(width>height?{width:760}:{height:760})
    return img.toJPEG(88)
  },()=>{void scan()})
  const online=new Sources(lib,safeStorage)
  const prefs=lib.state().prefs
  const files:Record<string,string>={'index.html':'text/html; charset=utf-8','ui.js':'application/javascript','ui.css':'text/css','latin.woff2':'font/woff2','cyrillic.woff2':'font/woff2','icon.png':'image/png'}
  session.defaultSession.setPermissionRequestHandler((_w,_permission,cb)=>cb(false))
  session.defaultSession.setPermissionCheckHandler(()=>false)
  protocol.handle('resound',async req=>{
    try{
      const u=new URL(req.url)
      if(u.host!=='app'||!['GET','HEAD'].includes(req.method))throw Error()
      const name=u.pathname.slice(1)
      if(Object.hasOwn(files,name))return await localResponse(join(__dirname,name),req,files[name])
      const m=/^(audio|cover)\/(r?[0-9a-f]{64})$/.exec(name)
      if(!m)throw Error()
      const [,kind,id]=m
      if(id.startsWith('r'))return await online.respond(id,kind==='cover',req)
      if(kind==='cover')return await localResponse(join(home,'Covers',id+'.jpg'),req,'image/jpeg')
      const row=lib.entry(id)
      if(row&&!row.missing)return await localResponse(row.file,req)
    }catch{}
    return new Response(null,{status:404})
  })
  const win=new BrowserWindow({title:'ReSound',width:1260,height:812,minWidth:890,minHeight:600,show:false,backgroundColor:prefs.theme==='dark'||prefs.theme==='auto'&&nativeTheme.shouldUseDarkColors?'#141414':'#fcfcfc',frame:false,icon:join(__dirname,'icon.png'),webPreferences:{preload:join(__dirname,'preload.cjs'),contextIsolation:true,nodeIntegration:false,sandbox:true,backgroundThrottling:false,autoplayPolicy:'no-user-gesture-required'}})
  win.removeMenu();lockWindow(win)
  ipcMain.on('webp-result',(e,id:number,jpeg:Uint8Array)=>{
    if(e.sender!==win.webContents)return
    const valid=jpeg instanceof Uint8Array&&jpeg.length<=4*1024*1024&&jpeg[0]===255&&jpeg[1]===216
    webpJobs.get(id)?.(valid?Buffer.from(jpeg):Buffer.alloc(0))
  })
  desk=new Desktop(win,prefs)
  let busy=0
  function library(){return {tracks:[...lib.all(),...[...online.known.values()].map(m=>m.track)],folders:lib.roots()}}
  async function scan(paths:string[]=[],copy=desk.prefs.copy,remember=true){
    busy++;desk.send('scan',0)
    try{
      const result=await lib.scan(paths,copy,remember,n=>desk.send('scan',n))
      if(paths.length||result.changed)desk.send('library',library())
      if(paths.length)desk.send('imported',{...result,ids:undefined})
      return result
    }catch{desk.send('failure')}
    finally{if(!--busy)desk.send('scan',null)}
  }
  async function pick(extensions:string[],multiple=false,folder=false){
    const r=await dialog.showOpenDialog(win,{properties:folder?['openDirectory']:multiple?['openFile','multiSelections']:['openFile'],filters:folder?[]:[{name:'ReSound',extensions}]})
    return r.filePaths
  }
  async function save(file:string,text:string){
    const r=await dialog.showSaveDialog(win,{defaultPath:file,filters:[{name:'ReSound',extensions:[extname(file).slice(1)]}]})
    if(!r.canceled&&r.filePath&&extname(r.filePath).toLowerCase()===extname(file)){
      await fs.writeFile(r.filePath,text,'utf8');return true
    }
    return false
  }
  async function playlist(file:string){
    if((await fs.stat(file)).size>16e6)throw Error()
    const bytes=await fs.readFile(file)
    let text=bytes.toString('utf8')
    if(text.includes('\uFFFD')&&extname(file).toLowerCase()==='.m3u')text=new TextDecoder('windows-1251').decode(bytes)
    const paths=parseM3U(text,file)
    if(!paths.length){desk.send('failure');return}
    const res=await scan(paths,desk.prefs.copy,false)
    if(res?.ids.length)desk.send('playlist',{name:basename(file,extname(file)),ids:res.ids})
  }
  async function importWithCover(paths:string[],picture:string){
    const url=await lib.readCover(picture)
    if(!url){desk.send('badPicture');return}
    const result=await scan(paths)
    if(result?.ids.length){
      const changed=lib.setCovers(result.ids,url,true)
      desk.send('library',library());desk.send('withCover',{added:result.added,changed})
    }
  }
  ipcMain.on('drop',async(e,paths:string[],trackId:string|null,editing:boolean)=>{
    if(e.sender!==win.webContents)return
    try{
      const pictures=paths.filter(picturePath)
      if(editing||pictures.length===paths.length){
        if(pictures.length!==1||paths.length!==1){desk.send('badPicture');return}
        if(!editing&&(!trackId||!lib.entry(trackId))){desk.send('needTarget');return}
        const url=await lib.readCover(pictures[0])
        if(!url){desk.send('badPicture');return}
        desk.send('droppedCover',{url,trackId,editing});return
      }
      const files=paths.filter(p=>!picturePath(p)&&!/\.m3u8?$/i.test(p))
      if(files.length){
        if(pictures.length===1&&files.every(p=>formats.includes(extname(p).slice(1).toLowerCase())))await importWithCover(files,pictures[0])
        else await scan(files)
      }
      for(const path of paths)if(/\.m3u8?$/i.test(path))await playlist(path)
    }catch{desk.send('failure')}
  })
  ipcMain.handle('action',async(e,action:string,a:any,b:any,c:any)=>{
    if(e.sender===desk.overlay?.webContents&&action==='moveOverlay'){desk.moveOverlay(a,b,c);return}
    if(e.sender===desk.overlay?.webContents&&action==='command'){desk.command(a,b);return}
    if(e.sender!==win.webContents)throw Error('Forbidden')
    switch(action){
      case 'load':return {...library(),servers:online.names(),state:lib.state(),position:lib.get('position',0),conflicts:desk.conflicts,login:process.platform==='win32'&&app.getLoginItemSettings().openAtLogin}
      case 'window':
        if(a==='min')win.minimize()
        if(a==='max')win.isMaximized()?win.unmaximize():win.maximize()
        if(a==='close')win.close()
        if(a==='full')win.setFullScreen(!!b)
        if(a==='exit')app.quit()
        return
      case 'save':{
        const s:LibraryState=a
        s.prefs=normalizePrefs(s.prefs);lib.set('state',s)
        if(online.servers.length)online.retain()
        return JSON.stringify(s.prefs)!==JSON.stringify(desk.prefs)?desk.apply(s.prefs):desk.conflicts
      }
      case 'position':lib.set('position',Number(a)||0);return
      case 'files':case 'folder':{
        const paths=await pick(formats,true,action==='folder')
        if(paths.length)await scan(paths)
        return
      }
      case 'scan':await scan();desk.send('library',library());return
      case 'detach':lib.set('folders',lib.roots().filter(v=>v.path!==a));lib.watch();desk.send('library',library());return
      case 'edit':lib.edit(a,b);desk.send('library',library());return
      case 'forget':lib.forget(a);desk.send('library',library());return
      case 'reveal':{const r=lib.entry(a);if(r&&existsSync(r.file))shell.showItemInFolder(r.file);return}
      case 'lyrics':return lib.lyrics(a)
      case 'cover':{
        const [file]=await pick(pictureTypes)
        if(!file)return
        const url=await lib.readCover(file)
        if(!url)throw Error('Invalid picture')
        return url
      }
      case 'setCovers':{
        if(!Array.isArray(a)||!(b===null||typeof b==='string'))throw Error('Invalid input')
        const count=lib.setCovers(a,b)
        desk.send('library',library())
        return count
      }
      case 'filesWithCover':{
        const paths=await pick(formats,true)
        if(!paths.length)return
        const [image]=await pick(pictureTypes)
        if(image)await importWithCover(paths,image)
        return
      }
      case 'importList':{const [file]=await pick(['m3u','m3u8']);if(file)await playlist(file);return}
      case 'exportList':{
        const tracks:Track[]=[]
        for(const id of b){const row=lib.entry(id);if(row&&!row.missing)tracks.push(lib.track(row))}
        if(!tracks.length)throw Error('No local files')
        return save(String(a).replace(/[\\/:*?"<>|]/g,'-')+'.m3u8',exportM3U(tracks))
      }
      case 'export':return save('ReSound.json',JSON.stringify(desk.prefs,null,2))
      case 'import':{const [file]=await pick(['json']);if(file&&(await fs.stat(file)).size<1024*1024)return normalizePrefs(JSON.parse(await fs.readFile(file,'utf8')));return}
      case 'backup':{
        const r=await dialog.showSaveDialog(win,{defaultPath:'ReSound-'+Date.now()+'.sqlite',filters:[{name:'SQLite',extensions:['sqlite']}]})
        if(!r.canceled&&r.filePath&&!existsSync(r.filePath)&&r.filePath.endsWith('.sqlite')){
          lib.db.prepare('VACUUM INTO ?').run(r.filePath);return true
        }
        return false
      }
      case 'login':if(process.platform==='win32'){app.setLoginItemSettings({openAtLogin:!!a});return app.getLoginItemSettings().openAtLogin}return false
      case 'exe':{const [p]=await pick(['exe']);return p&&basename(p)}
      case 'widgetSize':
        if(desk.overlay&&!desk.drag&&Number.isFinite(a)&&Number.isFinite(b))
          desk.layout({...desk.prefs,size:Math.min(150,Math.max(75,a)),opacity:Math.min(100,Math.max(25,b))})
        return
      case 'overlay':desk.toggle(a);return
      case 'widget':desk.update(a);return
      case 'connect':try{return await online.add(a,b,c)}catch{throw Error('Connection failed')}
      case 'disconnect':{const names=online.remove(a);desk.send('library',library());return names}
      case 'search':return online.search(String(a).slice(0,200))
    }
  })
  win.once('ready-to-show',()=>{
    // Clear the shared page zoom left by a resized 0.1.0 widget once on upgrade.
    if(!lib.get('isolatedWidget',false)){
      if(win.webContents.getZoomLevel()!==0)win.webContents.setZoomLevel(0)
      lib.set('isolatedWidget',true)
    }
    win.show()
  })
  await win.loadURL('resound://app/index.html')
  lib.watch()
  setTimeout(()=>{if(lib.roots().length||lib.db.prepare('select 1 from tracks limit 1').get())void scan()},1200)
  app.once('will-quit',()=>lib.close())
}
