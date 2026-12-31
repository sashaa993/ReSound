import {existsSync,readFileSync,writeFileSync,mkdirSync,cpSync,readdirSync,rmSync} from 'node:fs'
import {createHash} from 'node:crypto'
import {resolve,dirname,join} from 'node:path'
import {fileURLToPath} from 'node:url'
import {execFileSync} from 'node:child_process'
import {NtExecutable,NtExecutableResource,Resource,Data} from 'resedit'
process.chdir(resolve(dirname(fileURLToPath(import.meta.url)),'..'))
const pkg=JSON.parse(readFileSync('package.json','utf8'))
const dest=resolve('release'),win=join(dest,'ReSound'),winOS=process.platform==='win32'
const tools=resolve(process.env.RESOUND_TOOLS||'../tools')
mkdirSync(dest,{recursive:true})
const zip=process.env.ELECTRON_ZIP||join(tools,'electron-v'+pkg.devDependencies.electron+'-win32-x64.zip')
if(!existsSync(zip))throw Error('Set ELECTRON_ZIP to the official Electron 45.8.3 Windows x64 zip.')
if(createHash('sha256').update(readFileSync(zip)).digest('hex')!=='ecd177071a451c969516cc945187ea1c9dcd5c95804c852081e8d36a994c7600')throw Error('Unexpected Electron distribution checksum')
rmSync(win,{recursive:true,force:true})
mkdirSync(win,{recursive:true})
if(winOS)execFileSync('tar.exe',['-xf',zip,'-C',win])
else execFileSync('unzip',['-q',zip,'-d',win])
for(const f of readdirSync(join(win,'locales')))if(!['ru.pak','en-US.pak','en-GB.pak'].includes(f))rmSync(join(win,'locales',f))
rmSync(join(win,'resources/default_app.asar'),{force:true})
const bin=join(win,'electron.exe')
const exe=NtExecutable.from(readFileSync(bin),{ignoreCert:true}),res=NtExecutableResource.from(exe)
const icon=Data.IconFile.from(readFileSync('out/ReSound.ico'))
const groups=Resource.IconGroupEntry.fromEntries(res.entries)
for(const group of groups)Resource.IconGroupEntry.replaceIconsForResource(res.entries,group.id,group.lang,icon.icons.map(item=>item.data))
for(const vi of Resource.VersionInfo.fromEntries(res.entries)){
  for(const lang of vi.getAllLanguagesForStringValues()){
    vi.setStringValues(lang,{FileDescription:'ReSound',ProductName:'ReSound',InternalName:'ReSound',OriginalFilename:'ReSound.exe',CompanyName:'ReSound',FileVersion:pkg.version,ProductVersion:pkg.version})
  }
  vi.setFileVersion(...pkg.version.split('.').map(Number),0)
  vi.setProductVersion(...pkg.version.split('.').map(Number),0)
  vi.outputToResourceEntries(res.entries)
}
res.outputResource(exe)
writeFileSync(join(win,'ReSound.exe'),Buffer.from(exe.generate()))
rmSync(bin)
const app=join(win,'resources/app')
mkdirSync(app,{recursive:true})
cpSync('out',join(app,'out'),{recursive:true})
writeFileSync(join(app,'package.json'),JSON.stringify({name:pkg.name,productName:pkg.productName,version:pkg.version,main:pkg.main}))
for(const file of ['docs','media','README.md','CHANGELOG.md'])if(existsSync(file))cpSync(file,join(win,file),{recursive:true})
const lines=[]
function collect(dir){
  for(const d of readdirSync(join(win,dir),{withFileTypes:true})){
    const rel=join(dir,d.name)
    if(d.isDirectory())collect(rel)
    lines.push((d.isDirectory()?'RMDir':'Delete')+' "$INSTDIR\\'+rel.replaceAll('/','\\')+'"')
  }
}
collect('')
writeFileSync(join(dest,'remove.nsh'),lines.join('\r\n')+'\r\n')
const nsis=join(tools,'nsis/usr/bin/makensis')
const env={...process.env}
if(!winOS&&existsSync(nsis))env.NSISDIR=join(tools,'nsis/usr/share/nsis')
const makensis=process.env.MAKENSIS||(!winOS&&existsSync(nsis)?nsis:'makensis')
execFileSync(makensis,[(winOS?'/':'-')+'DVER='+pkg.version,'build/installer.nsi'],{stdio:'inherit',env})
