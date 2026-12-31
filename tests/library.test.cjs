const {test}=require('node:test')
const assert=require('node:assert/strict')
const fs=require('node:fs'),path=require('node:path'),os=require('node:os')
const {buildSync}=require('esbuild')
const base=fs.mkdtempSync(path.join(os.tmpdir(),'resound-tests-'))
process.on('exit',()=>fs.rmSync(base,{recursive:true,force:true}))
fs.copyFileSync('out/reader.mjs',path.join(base,'reader.mjs'))
function load(entry){
 const file=path.join(base,path.basename(entry)+'.cjs')
 buildSync({entryPoints:[entry],bundle:true,outfile:file,format:'cjs',platform:'node',external:['electron']})
 return require(file)
}
const lib=load('main/library.ts'),core=load('ui/core.ts'),sources=load('main/sources.ts'),shared=load('shared.ts'),catalog=load('ui/catalog.ts')
function tone(hz=330){
 const n=16000,b=Buffer.alloc(44+n)
 b.write('RIFF');b.writeUInt32LE(36+n,4);b.write('WAVEfmt ',8);b.writeUInt32LE(16,16);b.writeUInt16LE(1,20);b.writeUInt16LE(1,22)
 b.writeUInt32LE(8000,24);b.writeUInt32LE(16000,28);b.writeUInt16LE(2,32);b.writeUInt16LE(16,34);b.write('data',36);b.writeUInt32LE(n,40)
 for(let i=0;i<8000;i++)b.writeInt16LE(Math.round(1800*Math.sin(2*Math.PI*hz*i/8000)),44+i*2)
 return b
}
test('SQLite, incremental scan, move, duplicate, local metadata, restart and removal',async()=>{
 const folder=path.join(base,'Music Test'),home=path.join(base,'Store')
 fs.mkdirSync(path.join(folder,'группа'),{recursive:true})
 const file=path.join(folder,'группа','Группа - Свет.wav')
 fs.writeFileSync(file,tone())
 fs.writeFileSync(path.join(folder,'bad.mp3'),'invalid')
 let db=new lib.Library(home,x=>x)
 try{
   const first=await db.scan([folder])
   assert.equal(first.added,1);assert.equal(first.failed,1)
   const {id,artist,title,duration}=db.all()[0]
   assert.equal(artist,'Группа');assert.equal(title,'Свет');assert.equal(duration,1)
   assert.equal((await db.scan([file])).duplicated,1)
   db.edit(id,{artist:'Другое имя'});assert.deepEqual(fs.readFileSync(file),tone())
   const moved=path.join(folder,'Перемещён.wav')
   fs.renameSync(file,moved)
   assert.equal((await db.scan()).moved,1);assert.equal(db.all()[0].artist,'Другое имя')
   const state=db.state();state.queue=[id];state.prefs.theme='dark';db.set('state',state);db.set('position',.5)
   db.close();db=new lib.Library(home,x=>x)
   assert.deepEqual(db.state().queue,[id]);assert.equal(db.state().prefs.theme,'dark');assert.equal(db.get('position',0),.5)
   const bytes=await lib.localResponse(moved,new Request('https://local.invalid',{headers:{Range:'bytes=0-3'}}))
   assert.equal(bytes.status,206);assert.equal(await bytes.text(),'RIFF')
   fs.unlinkSync(moved);await db.scan();assert.equal(db.all()[0].missing,true)
   fs.writeFileSync(file,tone());await db.scan();assert.equal(db.all()[0].missing,false)
   db.forget([id]);await db.scan();assert.equal(db.all().length,0);assert.ok(fs.existsSync(file))
 }finally{db.close()}
})
test('Managed storage preserves data, referenced lyrics and exact duplicates',async()=>{
 const folder=path.join(base,'Originals');fs.mkdirSync(folder)
 const db=new lib.Library(path.join(base,'Copies'),x=>x)
 try{
  const a=path.join(folder,'one.wav'),b=path.join(folder,'two.wav')
  fs.writeFileSync(a,tone());fs.writeFileSync(b,tone());fs.writeFileSync(path.join(folder,'one.lrc'),'[00:01.00]Test')
  const result=await db.scan([a,b],true)
  assert.equal(result.duplicated,1);assert.equal(db.all().length,1)
  assert.equal(await db.lyrics(result.ids[0]),'[00:01.00]Test')
  fs.unlinkSync(a);fs.unlinkSync(b);await db.scan()
  assert.equal(db.all()[0].missing,false)
  assert.deepEqual(fs.readFileSync(db.all()[0].path),tone())
 }finally{db.close()}
})
test('Byte ranges reject invalid seek requests',()=>{
 assert.deepEqual(lib.rangeFor('bytes=-3',10),{start:7,end:9})
 assert.deepEqual(lib.rangeFor('bytes=4-',10),{start:4,end:9})
 assert.equal(lib.rangeFor('bytes=10-',10),undefined)
 assert.equal(lib.rangeFor('bytes=5-3',10),undefined)
})
test('Playlist paths use the playlist directory and skip network URLs',()=>{
 const pl=path.join(base,'a.m3u8')
 assert.deepEqual(lib.parseM3U('#EXTM3U\n01.wav\nhttps://example.org/a.mp3\n//example.org/file.mp3\n#end',pl),[path.join(base,'01.wav')])
 assert.deepEqual(lib.parseM3U(lib.exportM3U([{artist:'A',title:'B',duration:4,path:path.join(base,'02.flac')}]),pl),[path.join(base,'02.flac')])
})
test('Search folds case, ё and handles typos',()=>{
 assert.ok(core.matches(core.lower('Далёкий берег'),'далекий берге'))
 assert.equal(core.matches('группа','другой'),false)
})
test('Album artist groups guests, album order follows tags',()=>{
 const tracks=[{artist:'A feat. B',albumArtist:'A',no:2,album:'Test',title:'B'},{artist:'A',no:1,album:'Test',title:'A'}]
 assert.deepEqual(catalog.catalog(tracks,'albums')[0].tracks.map(x=>x.no),[1,2])
 assert.equal(catalog.count(11,true),'11 треков');assert.equal(catalog.count(21,true),'21 трек')
})
test('Transcript timing and offsets',()=>{
 assert.deepEqual(core.lines('[offset:100]\n[00:01.10][00:03.10]x').map(x=>x.at),[1,3])
})
test('Queue reorder and randomized permutation retain every entry',()=>{
 const list=['a','b','a','c']
 assert.deepEqual(core.reorder(list,0,3),['b','a','c','a'])
 assert.deepEqual(core.shuffled(list).sort(),[...list].sort())
})
test('Recommendations use explicit evidence only',()=>{
 const songs=[{id:'a',artist:'A',genre:'x'},{id:'b',artist:'B',genre:'x'},{id:'c',artist:'C',genre:'z'}]
 assert.deepEqual(core.recommend(songs,{},new Set(),'mix'),[])
 assert.deepEqual(core.recommend(songs,{},new Set(['a']),'mix'),songs.slice(0,2))
 assert.deepEqual(core.recommend(songs,{},new Set(),'similar',songs[0]),[songs[1]])
})
test('Preference validation, bounds and shortcut fallback',()=>{
 const p=shared.normalizePrefs({volume:999,eq:[33],keys:{toggle:'X'},games:[{}],fade:-2})
 assert.equal(p.volume,100);assert.equal(p.eq[0],12);assert.equal(p.eq.length,10)
 assert.equal(p.keys.toggle,shared.shortcuts.toggle);assert.equal(p.fade,0);assert.deepEqual(p.games,[])
})
test('OpenSubsonic transport rules',()=>{
 assert.throws(()=>sources.normalizeBase('http://music.example.org'))
 assert.throws(()=>sources.normalizeBase('https://a:b@music.example.org'))
 assert.equal(sources.normalizeBase('https://example.org/nav/'),'https://example.org/nav')
 assert.equal(sources.normalizeBase('http://localhost:4533'),'http://localhost:4533')
})
test('Mock OpenSubsonic metadata, error isolation, byte ranges, secret stays out of UI',async()=>{
 const saved=new Map(),storage={get:(k,d)=>saved.get(k)||d,set:(k,v)=>saved.set(k,v),state:shared.initial}
 const vault={isEncryptionAvailable:()=>true,encryptString:k=>Buffer.from(k),decryptString:v=>v.toString()}
 const adapter=new sources.Sources(storage,vault),native=global.fetch
 try{
  global.fetch=async (u,opts)=>{
   const url=new URL(u);assert.equal(url.searchParams.get('apiKey'),'test-only')
   if(url.pathname.endsWith('stream.view')){
    assert.equal(opts.headers.Range,'bytes=0-3')
    return new Response('RIFF',{status:206,headers:{'Content-type':'audio/wav'}})
   }
   if(url.hostname==='failed.invalid'&&!url.pathname.endsWith('ping.view'))throw Error()
   return Response.json({'subsonic-response':{status:'ok',searchResult3:{song:[{title:'Test',id:'1',suffix:'wav'},{id:'2',title:'unsupported',suffix:'invalid'}]}}})
  }
  await adapter.add('A','https://server.invalid','test-only')
  await adapter.add('B','https://failed.invalid','test-only')
  const r=await adapter.search('Test')
  assert.equal(r.tracks.length,1);assert.deepEqual(r.errors,['B'])
  assert.ok(!JSON.stringify([r,adapter.names()]).includes('test-only'))
  const stream=await adapter.respond(r.tracks[0].id,false,new Request('https://local.invalid',{headers:{Range:'bytes=0-3'}}))
  assert.equal(stream.status,206);assert.equal(await stream.text(),'RIFF')
 }finally{global.fetch=native}
})

const geometry=load('main/placement.ts')
test('Overlay presets, independent dimensions and legacy preferences',()=>{
 const area={x:0,y:0,width:1920,height:1040}
 const old=shared.normalizePrefs({corner:'tr',size:75})
 assert.deepEqual(geometry.placement(old,area),{x:1625,y:22,width:273,height:107})
 assert.deepEqual(geometry.widgetSize(100),{width:364,height:142})
 assert.deepEqual(geometry.placement({...old,corner:'bl',size:150},area),{x:22,y:805,width:546,height:213})
 assert.equal(shared.normalizePrefs({corner:'invalid'}).corner,'tr')
})
test('Free placement, negative monitor origin and return to one display',()=>{
 const area={x:-1280,y:-256,width:1280,height:1024}
 const free=shared.normalizePrefs({corner:'free',overlayX:-810.4,overlayY:-133.6,size:100})
 assert.deepEqual(geometry.placement(free,area),{x:-810,y:-134,width:364,height:142})
 assert.deepEqual(geometry.placement({...free,overlayX:-4,overlayY:729},area),{x:-364,y:626,width:364,height:142})
 assert.deepEqual(geometry.placement(free,{...area,x:0,y:0}),{x:0,y:0,width:364,height:142})
})
test('Sidecars refresh for unchanged audio, matching file wins, legacy embedded cover wins',async()=>{
 const folder=path.join(base,'Sidecar'),dest=path.join(base,'SidecarStore')
 fs.mkdirSync(folder)
 const file=path.join(folder,'Море.wav'),pic=path.join(folder,'МОРЕ.PNG')
 fs.writeFileSync(file,tone(410));fs.writeFileSync(path.join(folder,'FoLdEr.JpEg'),'shared')
 const db=new lib.Library(dest,async data=>data)
 try{
   await db.scan([folder])
   const [first]=db.all()
   assert.equal(first.coverSource,'folder')
   fs.writeFileSync(pic,'matching')
   assert.equal((await db.scan()).changed,true)
   const [second]=db.all()
   assert.equal(second.coverSource,'track');assert.notEqual(first.cover,second.cover)
   assert.equal((await db.scan()).changed,false)
   fs.unlinkSync(pic);await db.scan()
   assert.equal(db.all()[0].cover,first.cover)
   const legacy=JSON.parse(db.entry(first.id).tags)
   delete legacy.coverSource;delete legacy.coverStamp
   db.db.prepare('UPDATE tracks SET tags=? WHERE id=?').run(JSON.stringify(legacy),first.id)
   fs.writeFileSync(pic,'matching');await db.scan()
   assert.equal(db.all()[0].coverSource,'embedded');assert.equal(db.all()[0].cover,first.cover)
 }finally{db.close()}
})
test('Batch assignment, rescan, restart, keep existing manual covers, hide and reset',async()=>{
 const folder=path.join(base,'Batch'),dest=path.join(base,'BatchStore')
 fs.mkdirSync(folder)
 const one=path.join(folder,'A.wav'),two=path.join(folder,'B.wav')
 fs.writeFileSync(one,tone(440));fs.writeFileSync(two,tone(330))
 const art=path.join(folder,'choice.WeBp')
 fs.writeFileSync(art,'manual')
 fs.writeFileSync(path.join(folder,'cover.jpg'),'auto')
 let db=new lib.Library(dest,async data=>data)
 try{
   const {ids}=await db.scan([one,two])
   const original=db.all()[0].cover,img=await db.readCover(art)
   assert.equal(ids.length,2)
   assert.equal(db.setCovers([...ids,ids[0]],img),2)
   db.edit(ids[0],{title:'Новое имя'})
   fs.unlinkSync(art)
   db.close();db=new lib.Library(dest,x=>x)
   await db.scan()
   assert.ok(db.all().every(t=>t.customCover&&t.cover===img&&t.automaticCover===original))
   assert.equal(db.setCovers(ids,original,true),0)
   assert.throws(()=>db.setCovers(ids,'https://invalid.invalid/unknown.jpg'))
   db.setCovers(ids,'')
   assert.ok(db.all().every(t=>t.customCover&&t.cover===''))
   db.setCovers(ids,null)
   assert.ok(db.all().every(t=>!t.customCover&&t.cover===original))
   assert.equal(db.track(db.entry(ids[0])).title,'Новое имя')
   assert.deepEqual(fs.readFileSync(one),tone(440));assert.deepEqual(fs.readFileSync(two),tone(330))
 }finally{db.close()}
})
test('Artwork cache for managed imports survives loss of source directory',async()=>{
 const folder=path.join(base,'CopyArt'),dest=path.join(base,'CopyArtStore')
 fs.mkdirSync(folder)
 fs.writeFileSync(path.join(folder,'A.wav'),tone(650))
 fs.writeFileSync(path.join(folder,'обложка.png'),'common')
 const db=new lib.Library(dest,b=>b)
 try{
   await db.scan([folder],true)
   const [t]=db.all()
   assert.ok(t.cover&&t.copy)
   fs.rmSync(folder,{recursive:true})
   await db.scan()
   assert.equal(db.all()[0].cover,t.cover)
   assert.equal(db.all()[0].missing,false)
   assert.ok(fs.existsSync(path.join(dest,'Covers',t.cover.split('/').pop()+'.jpg')))
 }finally{db.close()}
})
test('Image validation rejects oversized or empty files and skips unreadable thumbnails',async()=>{
 const folder=path.join(base,'RejectedArt')
 fs.mkdirSync(folder)
 const large=path.join(folder,'large.jpg'),empty=path.join(folder,'empty.png')
 fs.writeFileSync(large,'');fs.truncateSync(large,16*1024*1024+1);fs.writeFileSync(empty,'')
 fs.writeFileSync(path.join(folder,'cover.webp'),'broken')
 fs.writeFileSync(path.join(folder,'front.jpg'),'usable')
 fs.writeFileSync(path.join(folder,'Single.wav'),tone(670))
 const db=new lib.Library(path.join(base,'RejectStore'),async b=>b.toString()==='usable'?b:Buffer.alloc(0))
 try{
   assert.equal(await db.readCover(large),'');assert.equal(await db.readCover(empty),'')
   await db.scan([folder])
   assert.equal(db.all()[0].cover,await db.readCover(path.join(folder,'front.jpg')))
   assert.ok(db.all()[0].cover)
 }finally{db.close()}
})
