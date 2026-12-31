import {contextBridge,ipcRenderer,webUtils} from 'electron'
ipcRenderer.on('decode-webp',async(_,id:number,bytes:Uint8Array)=>{
  let bitmap:ImageBitmap|undefined
  let result=new Uint8Array(0)
  try{
    bitmap=await createImageBitmap(new Blob([new Uint8Array(bytes)],{type:'image/webp'}))
    const factor=Math.min(1,760/Math.max(bitmap.width,bitmap.height))
    const canvas=new OffscreenCanvas(Math.max(1,Math.round(bitmap.width*factor)),Math.max(1,Math.round(bitmap.height*factor)))
    canvas.getContext('2d')!.drawImage(bitmap,0,0,canvas.width,canvas.height)
    const jpeg=await canvas.convertToBlob({type:'image/jpeg',quality:.88})
    result=new Uint8Array(await jpeg.arrayBuffer())
  }catch{
    // Let the picker report an invalid image, or try the next local file.
  }finally{bitmap?.close();ipcRenderer.send('webp-result',id,result)}
})
contextBridge.exposeInMainWorld('bridge',{
  call:(name:string,...args:unknown[])=>ipcRenderer.invoke('action',name,...args),
  listen:(fn:(type:string,data:any)=>void)=>{
    const listener=(_:any,type:string,data:any)=>fn(type,data)
    ipcRenderer.on('event',listener)
    return ()=>{ipcRenderer.off('event',listener)}
  }
})
window.addEventListener('dragover',e=>{if(e.dataTransfer?.types.includes('Files'))e.preventDefault()})
window.addEventListener('drop',e=>{
  if(location.hash==='#overlay'||!e.dataTransfer?.files.length)return
  e.preventDefault()
  const paths=Array.from(e.dataTransfer.files).map(f=>webUtils.getPathForFile(f)).filter(Boolean)
  const row=e.target instanceof Element?e.target.closest('[data-track-id]'):null
  const editing=!!document.querySelector('[data-cover-editor]')
  if(paths.length)ipcRenderer.send('drop',paths,row?.getAttribute('data-track-id'),editing)
})
