import {build} from 'esbuild'
import {Resvg} from '@resvg/resvg-js'
import {mkdirSync,writeFileSync,readFileSync,copyFileSync,existsSync,readdirSync} from 'node:fs'
import {resolve,dirname,join} from 'node:path'
import {fileURLToPath} from 'node:url'
process.chdir(resolve(dirname(fileURLToPath(import.meta.url)),'..'))
mkdirSync('out',{recursive:true})
const shared={bundle:true,minify:true,legalComments:'inline',logLevel:'warning',metafile:true}
const node={...shared,platform:'node',external:['electron'],target:'node24'}
const jobs=await Promise.all([
  build({...node,entryPoints:['main/main.ts','main/preload.ts'],outdir:'out',outExtension:{'.js':'.cjs'}}),
  build({...node,format:'esm',entryPoints:['main/reader.ts'],outfile:'out/reader.mjs',banner:{js:"import {createRequire as __req} from 'node:module'; const require=__req(import.meta.url);"}}),
  build({...shared,define:{'process.env.NODE_ENV':'"production"'},entryPoints:['ui/app.tsx'],target:'chrome140',outfile:'out/ui.js',jsx:'automatic'})
])
copyFileSync('ui/styles.css','out/ui.css')
copyFileSync('ui/index.html','out/index.html')
const inter='node_modules/@fontsource-variable/inter'
for(const k of ['latin','cyrillic'])copyFileSync(inter+'/files/inter-'+k+'-wght-normal.woff2','out/'+k+'.woff2')
const dirs=new Set([inter])
for(const job of jobs)for(const p of Object.keys(job.metafile.inputs)){
  const d=/^(.+node_modules\/|node_modules\/)((?:@[^/]+\/)?[^/]+)/.exec(p)
  if(d)dirs.add(d[1]+d[2])
}
let notices=''
for(const d of dirs){
  const lic=readdirSync(d).find(f=>/^(license|licence|copying)(\..+)?$/i.test(f))
  if(lic) notices+='\n\n'+d+'\n'+readFileSync(join(d,lic),'utf-8')
  else if(existsSync(join(d,'package.json'))) notices+='\n\n'+d+' '+JSON.parse(readFileSync(join(d,'package.json'),'utf8')).license
}
writeFileSync('out/NOTICE.txt',notices)
const svg=readFileSync('build/icon.svg','utf8')
const sizes=[16,24,32,48,64,128,256]
const head=Buffer.alloc(6+sizes.length*16);head.writeUInt16LE(1,2);head.writeUInt16LE(sizes.length,4)
let offset=head.length
const images=sizes.map((w,i)=>{
 const b=new Resvg(svg,{fitTo:{mode:'width',value:w}}).render().asPng()
 const j=6+16*i
 head[j]=head[j+1]=w%256;head.writeUInt16LE(1,j+4);head.writeUInt16LE(32,j+6);head.writeUInt32LE(b.length,j+8);head.writeUInt32LE(offset,j+12)
 offset+=b.length;return b
})
writeFileSync('out/icon.png',images.at(-1))
writeFileSync('out/ReSound.ico',Buffer.concat([head,...images]))
