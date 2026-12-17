'use strict';

// Optional integration check. All fixtures are created locally from the MIT example.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const { build } = require('../scripts/build');
const { withPage } = require('../scripts/browser');
const Motion = require('../src/project');
const folder = fs.mkdtempSync(path.join(os.tmpdir(),'motion-check-'));
const cli = path.resolve(__dirname,'../scripts/kuble-motion.js');
const invoke = (...args) => execFileSync(process.execPath,[cli,...args],{cwd:folder,encoding:'utf8'});
function probe(name,doc) {
  const film = Motion.describe(doc);
  const info = JSON.parse(execFileSync(process.env.FFPROBE_PATH||'ffprobe',
    ['-v','error','-count_frames','-show_streams','-of','json',name],{cwd:folder})).streams;
  assert.equal(info.length,1);
  const v=info[0];
  assert.equal(v.codec_name,'h264');
  assert.equal(v.width,film.width);
  assert.equal(v.height,film.height);
  assert.equal(v.avg_frame_rate,film.fps+'/1');
  assert.equal(Number(v.nb_read_frames),film.frames);
  assert.ok(Math.abs(Number(v.duration)-film.duration)<.0001);
}
async function check() {
  const html=build();
  const desktop=html.replace('<meta name="kuble-motion-host" content="standalone">',
    '<meta name="kuble-motion-host" content="desktop">');
  const frameFile=path.join(folder,'host.html');
  const actor='<iframe sandbox="allow-scripts allow-downloads"></iframe>';
  const helper='<script>window.log=[];window.addEventListener("message",e=>log.push(e.data));'+
    'document.querySelector("iframe").srcdoc='+JSON.stringify(desktop).replaceAll('<','\\u003c')+';</script>';
  fs.writeFileSync(frameFile,'<!doctype html>'+actor+helper);
  const file=path.join(folder,'scene.kme.json');
  invoke('init',file);
  const scene=Motion.read(fs.readFileSync(file,'utf8'));
  assert.deepEqual(JSON.parse(invoke('inspect',file)),Motion.describe(scene));
  await withPage(async ({request,evaluate}) => {
    await request('Page.navigate',{url:pathToFileURL(frameFile).href});
    const wait = condition=>evaluate('new Promise((resolve,reject)=>{const start=Date.now();'+
      'function ready(){if('+condition+')return resolve(true);'+
      'if(Date.now()-start>6000)return reject(new Error("No response from the editor"));'+
      'requestAnimationFrame(ready)}ready()})');
    await wait('window.log?.some(m=>m.type==="kuble-motion:ready")');
    await evaluate('document.querySelector("iframe").contentWindow.postMessage({type:"kuble-motion:request",id:"test"},"*")');
    await wait('log.some(m=>m.type==="kuble-motion:scene")');
    const reply=await evaluate('log.find(m=>m.type==="kuble-motion:scene")');
    assert.equal(reply.id,'test');
    assert.deepEqual(reply.files,[]);
    assert.deepEqual(Motion.read(reply.project),scene);
    fs.writeFileSync(file,reply.project);
  });
  console.log('OK  sandboxed desktop exchange');
  invoke('render',file,'--no-cache','-o','local.mp4');
  probe('local.mp4',scene);
  console.log('OK  120 decoded frames at 1920 × 1080 via desktop CLI');
  const portrait = Motion.read({...scene,fps:60,stage:{...scene.stage,format:'9:16',duration:1}});
  fs.writeFileSync(file,JSON.stringify(portrait));
  invoke('render',file,'-o','portrait.mp4');
  probe('portrait.mp4',portrait);
  console.log('OK  portrait, 60 fps');
  const square=Motion.read({...scene,stage:{...scene.stage,format:'1:1',duration:1}});
  fs.writeFileSync(file,JSON.stringify(square));
  invoke('frame',file,'--frame','23','-o','image.png');
  const png = fs.readFileSync(path.join(folder,'image.png'));
  assert.equal(png.readUInt32BE(16),1080);
  assert.equal(png.readUInt32BE(20),1080);
  console.log('OK  square PNG');
}
check().catch(e=>{console.error(e);process.exitCode=1;})
  .finally(()=>fs.rmSync(folder,{recursive:true,force:true,maxRetries:3}));
