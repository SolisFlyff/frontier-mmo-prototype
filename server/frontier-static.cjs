'use strict';
const {createReadStream}=require('node:fs');
const {realpath,stat}=require('node:fs/promises');
const {pipeline}=require('node:stream/promises');
const path=require('node:path');

const mime={
  '.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8',
  '.css':'text/css; charset=utf-8','.json':'application/json; charset=utf-8',
  '.svg':'image/svg+xml','.webp':'image/webp','.png':'image/png','.ico':'image/x-icon',
  '.jpg':'image/jpeg','.jpeg':'image/jpeg','.glb':'model/gltf-binary','.gltf':'model/gltf+json',
  '.bin':'application/octet-stream','.ktx2':'image/ktx2','.wasm':'application/wasm',
  '.woff2':'font/woff2','.ogg':'audio/ogg','.mp3':'audio/mpeg',
};
const directories=new Set(['assets','public','vendor','models','icons','sounds']);
const webRootFiles=/^(?:index\.html|manifest\.json|[a-z0-9_-]+\.(?:js|css|ico))$/i;

function staticWeb(root){
  const app=path.resolve(root);
  return async(req,res,pathname)=>{
    if(req.method!=='GET'&&req.method!=='HEAD')return false;
    let name;
    try{name=decodeURIComponent(pathname);}catch{return false;}
    const parts=(name==='/'?'index.html':name.slice(1)).split('/');
    if(parts.some(part=>!part||part.startsWith('.')||/[:\\\0]/.test(part)))return false;
    const type=mime[path.extname(parts.at(-1)).toLowerCase()];
    if(!type||!(parts.length===1?webRootFiles.test(parts[0]):directories.has(parts[0])))return false;
    for(const candidate of [path.join(app,'dist'),app]){
      let file,info;
      try{
        const directory=await realpath(candidate);
        const relativeRoot=path.relative(app,directory);
        if(relativeRoot.startsWith('..')||path.isAbsolute(relativeRoot))continue;
        file=await realpath(path.join(directory,...parts));
        const relative=path.relative(directory,file);
        if(relative.startsWith('..')||path.isAbsolute(relative)||relative.split(path.sep).some(p=>p.startsWith('.')))continue;
        info=await stat(file);
      }catch{continue;}
      if(!info.isFile())continue;
      res.writeHead(200,{'Content-Type':type,'Content-Length':info.size,
        'Cache-Control':'no-cache','X-Content-Type-Options':'nosniff'});
      if(req.method==='HEAD')res.end();
      else try{await pipeline(createReadStream(file),res);}catch{res.destroy();}
      return true;
    }
    return false;
  };
}
module.exports={staticWeb};
