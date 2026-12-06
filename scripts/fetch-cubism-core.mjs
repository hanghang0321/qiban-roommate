// Fetches the official Live2D Cubism Core for Web before packaging, so the
// Setup and Portable builds can play motions and lip sync out of the box.
// The file is not kept in git: it is downloaded from Live2D's own host and
// must match the pinned SHA-256, otherwise the build stops.
import fs from 'node:fs';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';

const url='https://cubism.live2d.com/sdk-web/cubismcore/live2dcubismcore.min.js';
// Cubism Core 5 for Web, as served on 2026-12-06. Update deliberately.
const sha256='25ae938cb4fe282ce189b357bcc97e603d1e1f7ec78bf04150d401c23cdc792f';
const root=path.resolve(fileURLToPath(import.meta.url),'..','..');
const target=path.join(root,'vendor','live2d','live2dcubismcore.min.js');
const digest=data=>createHash('sha256').update(data).digest('hex');

if(fs.existsSync(target)&&digest(fs.readFileSync(target))===sha256){
  console.log('Cubism Core already present and verified.');
}else{
  const response=await fetch(url,{headers:{'User-Agent':'qiban-roommate-build'}});
  if(!response.ok)throw new Error('Cubism Core download failed: HTTP '+response.status);
  const data=Buffer.from(await response.arrayBuffer());
  const actual=digest(data);
  if(actual!==sha256)throw new Error('Cubism Core checksum mismatch: '+actual+'. Review the new file and its licence before updating the pin.');
  fs.mkdirSync(path.dirname(target),{recursive:true});
  fs.writeFileSync(target,data);
  console.log('Cubism Core downloaded and verified ('+data.length+' bytes).');
}
