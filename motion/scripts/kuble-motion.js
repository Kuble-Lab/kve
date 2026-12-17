#!/usr/bin/env node
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { pipeline } = require('node:stream/promises');
const { parseArgs } = require('node:util');
const { withPage } = require('./browser');
const Motion = require('../src/project');
const base = path.resolve(__dirname,'..');

const usage = [
  'Kuble Motion Core',
  '  node scripts/kuble-motion.js init title.kme.json',
  '  node scripts/kuble-motion.js inspect title.kme.json',
  '  node scripts/kuble-motion.js render title.kme.json -o title.mp4',
  '  node scripts/kuble-motion.js frame title.kme.json --frame 45 -o frame.png'
].join('\n');

function load(file) {
  const stat = fs.statSync(file);
  if (!stat.isFile() || stat.size > Motion.maxBytes) throw new Error('Erwartet wird eine Projektdatei bis 1 MB.');
  return Motion.read(fs.readFileSync(file,'utf8'));
}
async function setup(page,doc) {
  const code = ['project','mesh','render'].map(name => fs.readFileSync(path.join(base,'src',name+'.js'),'utf8')).join('\n');
  await page.evaluate(code + '\nconst canvas = document.createElement("canvas"); void 0');
  const { result } = await page.request('Runtime.evaluate',{expression:'globalThis'});
  // The scene travels as a value, separate from the fixed drawing script.
  const set = await page.request('Runtime.callFunctionOn',{
    objectId:result.objectId, functionDeclaration:'function(input) { this.scene = input; }',
    arguments:[{value:doc}]
  });
  if (set.exceptionDetails) throw new Error('Die Szene konnte nicht geladen werden.');
}
async function png(page,frame) {
  const data = await page.evaluate('MotionRender.draw(canvas,scene,'+frame+'); canvas.toDataURL("image/png")');
  return Buffer.from(data.slice(data.indexOf(',')+1),'base64');
}
async function encode(page,film,target,signal) {
  const child = spawn(process.env.FFMPEG_PATH || 'ffmpeg',[
    '-hide_banner','-loglevel','error','-nostdin','-n',
    '-f','image2pipe','-framerate',String(film.fps),'-c:v','png','-i','pipe:0',
    '-an','-c:v','libx264','-preset','veryfast','-crf','17','-pix_fmt','yuv420p',
    '-movflags','+faststart',target
  ],{stdio:['pipe','ignore','inherit'],windowsHide:true,signal});
  const finished = new Promise((resolve,reject) => {
    child.once('error',reject);
    child.once('exit',code => code === 0 ? resolve() : reject(new Error('FFmpeg konnte das Video nicht schreiben.')));
  });
  async function* frames() {
    for (let i=0; i<film.frames; i++) {
      signal.throwIfAborted();
      yield await png(page,i);
    }
  }
  try {
    await Promise.all([finished,pipeline(frames(),child.stdin,{signal})]);
  } finally {
    if (child.exitCode == null) child.kill();
  }
}

async function render(doc,output,selected) {
  const film = Motion.describe(doc);
  const target = path.resolve(output);
  const single = selected !== undefined;
  if (single && (!Number.isSafeInteger(selected) || selected < 0 || selected >= film.frames)) {
    throw new Error('Bildnummer ausserhalb des Films.');
  }
  if (path.extname(target).toLowerCase() !== (single ? '.png' : '.mp4')) throw new Error('Falsche Dateiendung.');
  if (fs.existsSync(target)) throw new Error('Die Zieldatei existiert bereits.');
  const temp = fs.mkdtempSync(path.join(path.dirname(target),'.motion-'));
  const file = path.join(temp,single ? 'frame.png' : 'movie.mp4');
  const ctrl = new AbortController();
  const cancel = () => ctrl.abort();
  process.on('SIGINT',cancel);
  process.on('SIGTERM',cancel);
  try {
    await withPage(async page => {
      await setup(page,doc);
      ctrl.signal.throwIfAborted();
      if (single) fs.writeFileSync(file,await png(page,selected));
      else await encode(page,film,file,ctrl.signal);
    });
    ctrl.signal.throwIfAborted();
    // Publish once, after the encoder has exited, without replacing existing files.
    try { fs.linkSync(file,target); }
    catch (e) {
      if (!['EXDEV','EPERM','ENOTSUP','EOPNOTSUPP','ENOSYS'].includes(e.code)) throw e;
      fs.copyFileSync(file,target,fs.constants.COPYFILE_EXCL);
    }
    return { ...film,output:target };
  } finally {
    process.off('SIGINT',cancel);
    process.off('SIGTERM',cancel);
    fs.rmSync(temp,{recursive:true,force:true,maxRetries:3});
  }
}
async function main(args) {
  const { positionals,values } = parseArgs({args,allowPositionals:true,options:{
    output:{type:'string',short:'o'},frame:{type:'string'},'no-cache':{type:'boolean'},help:{type:'boolean',short:'h'}
  }});
  const [op,filepath] = positionals;
  if (values.help || !op) return console.log(usage);
  if (positionals.length !== 2) throw new Error(usage);
  if (op === 'init') {
    fs.copyFileSync(path.join(base,'examples/hello.kme.json'),filepath,fs.constants.COPYFILE_EXCL);
    return console.log(filepath);
  }
  const doc = load(filepath);
  if (op === 'inspect') return console.log(JSON.stringify(Motion.describe(doc)));
  if (!['frame','render'].includes(op) || !values.output) throw new Error(usage);
  const frame = op === 'frame' ? Number(values.frame ?? 0) : undefined;
  const info = await render(doc,values.output,frame);
  console.log(JSON.stringify(info));
}
if (require.main === module) main(process.argv.slice(2)).catch(e=>{
  console.error(e.message);
  process.exitCode = 1;
});
module.exports = { render,load };
