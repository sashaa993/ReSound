import {parentPort} from 'node:worker_threads'
import {createHash} from 'node:crypto'
import {createReadStream} from 'node:fs'
import {parseFile, selectCover} from 'music-metadata'
import {parse} from 'node:path'

parentPort!.on('message',async (path:string)=>{
  try{
    const hash=createHash('sha256')
    for await(const part of createReadStream(path))hash.update(part)
    const id=hash.digest('hex')
    const {name,ext}=parse(path)
    const {common:c,format:f}=await parseFile(path,{duration:true})
    if(!f.codec&&!f.sampleRate&&!f.duration)throw Error('audio')
    const image=selectCover(c.picture)
    const parts=name.split(' - ')
    const artist=c.artist||c.albumartist||(parts.length>1?parts.shift():'')
    const tags={id,artist,albumArtist:c.albumartist,title:c.title||parts.join(' - ')||name,album:c.album||'',genre:c.genre?.join(', ')||'',year:c.year,
      no:c.track.no||0,rate:f.sampleRate,duration:f.duration||0,format:ext.substring(1).toUpperCase(),
      gain:c.replaygain_track_gain?.dB??c.replaygain_album_gain?.dB,peak:c.replaygain_track_peak?.ratio}
    parentPort!.postMessage({tags,picture:image&&image.data.length<=16*1024*1024?image.data:null})
  }catch{parentPort!.postMessage(null)}
})
