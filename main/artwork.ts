import * as fs from 'node:fs/promises'
import {basename,dirname,extname,join} from 'node:path'
import type {Dirent} from 'node:fs'
import {pictureTypes} from '../shared'

export const picturePath=(file:string)=>pictureTypes.includes(extname(file).slice(1).toLowerCase())
export const maxArtSize=16*1024*1024
export async function pictureFile(path:string,store:(data:Buffer)=>Promise<string>){
  if(!picturePath(path))return ''
  const info=await fs.lstat(path)
  if(!info.isFile()||!info.size||info.size>maxArtSize)return ''
  return store(await fs.readFile(path))
}
const norm=(s:string)=>s.normalize('NFC').toLowerCase()
type Covers=Map<string,string>
type AutoArt={cover:string;coverSource?:'embedded'|'track'|'folder';coverStamp?:string}

// One directory listing and at most one read of the same cover per scan.
export class ArtworkScan{
  private folders=new Map<string,Covers>()
  private pictures=new Map<string,{url:string;stamp:string}>()
  constructor(private store:(data:Buffer)=>Promise<string>){}
  index(dir:string,entries:Dirent[]){
    const files=new Map<string,string>()
    for(const f of entries)if(f.isFile()&&picturePath(f.name))files.set(norm(f.name),join(dir,f.name))
    this.folders.set(dir,files)
  }
  async find(path:string,old?:AutoArt):Promise<AutoArt>{
    const dir=dirname(path)
    if(!this.folders.has(dir)){
      try{this.index(dir,await fs.readdir(dir,{withFileTypes:true}))}catch{return old||{cover:''}}
    }
    const files=this.folders.get(dir)!
    const stem=norm(basename(path,extname(path)))
    for(const name of new Set([stem,'cover','folder','front','album','обложка'])){
      for(const type of pictureTypes){
        const src=files.get(name+'.'+type)
        if(!src)continue
        let image=this.pictures.get(src)
        if(!image){
          try{
            const info=await fs.lstat(src)
            if(!info.isFile()||!info.size||info.size>maxArtSize)continue
            const stamp=JSON.stringify([src,info.size,info.mtimeMs])
            const url=old?.coverStamp===stamp&&old.cover?old.cover:await this.store(await fs.readFile(src))
            image={url,stamp}
            this.pictures.set(src,image)
          }catch{continue}
        }
        if(image.url)return {cover:image.url,coverStamp:image.stamp,coverSource:name===stem?'track':'folder'}
      }
    }
    return {cover:'',coverSource:undefined,coverStamp:undefined}
  }
}
