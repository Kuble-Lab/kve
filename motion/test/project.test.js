'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { build } = require('../scripts/build');
const { read,describe,sample,maxBytes } = require('../src/project');
const { mux } = require('../src/movie');
const source = () => structuredClone(require('../examples/hello.kme.json'));
const example = () => read(source());

test('a saved scene can be edited again without drifting', () => {
  const p=example();
  assert.deepEqual(read(JSON.stringify(p)),p);
  assert.deepEqual(describe(p),{width:1920,height:1080,fps:30,frames:120,duration:4});
  assert.equal(p.layers[0].text,'Hallo Kuble');
});
test('fractional frames use integer ticks, stage duration clips the output', () => {
  const p=source();
  p.stage.format='9:16';
  p.fps=60;
  p.layers[0].start=.052;
  assert.deepEqual(describe(read(p)),{width:1080,height:1920,fps:60,frames:243,duration:4.05});
  p.stage.duration=1.25;
  assert.equal(describe(read(p)).frames,75);
  p.stage.format='1:1';
  assert.equal(describe(read(p)).width,1080);
});
test('keyframes interpolate each property independently and hold outside the range', () => {
  const p=source();
  p.layers[2].keys=[
    {at:3,x:10,opacity:.3},{at:0,x:40,yaw:0,ease:'linear'},
    {at:1,yaw:20,ease:'hold'},{at:2,yaw:40}
  ];
  const l=read(p).layers[2];
  assert.equal(sample(l,.5).yaw,10);
  assert.equal(sample(l,.5).opacity,.3);
  assert.equal(sample(l,1.5).x,25);
  assert.equal(sample(l,1.5).yaw,20);
  assert.equal(sample(l,3.5).yaw,40);
  assert.equal(sample(l,3.5).x,10);
});
test('a new scene only contains local drawing instructions', () => {
  const p=source();
  p.extra={prompt:'private'};
  p.layers[1].localPath='local';
  p.layers[2].comment='removed';
  const s=JSON.stringify(read(p));
  assert.doesNotMatch(s,/private|localPath|removed/);
});
for (const [name,change] of [
  ['workflow',p=>p.schema='workflow'],
  ['wrong fps',p=>p.fps=25],
  ['oversized stage',p=>p.stage.resolution='4k'],
  ['unsupported camera',p=>p.layers[2].orbit=1],
  ['external geometry',p=>p.layers[2].mesh='glb'],
  ['particles',p=>p.layers[0].type='particles'],
  ['linked media',p=>p.media={footage:'file.mp4'}],
  ['invalid background',p=>p.stage.background='transparent'],
  ['invalid ID',p=>p.layers[1].id='abc/def'],
  ['duplicate IDs',p=>p.layers[1].id=p.layers[0].id],
  ['non-numeric opacity',p=>p.layers[0].opacity='1'],
  ['unknown key',p=>p.layers[0].keys=[{at:1,bad:1}]],
  ['out of range key',p=>p.layers[0].keys=[{at:5,x:1}]],
  ['duplicate keys',p=>p.layers[0].keys=[{at:0,x:1},{at:0,y:1}]],
  ['huge text',p=>p.layers[0].text='a'.repeat(2001)],
  ['no frames',p=>p.layers[0].duration=.0001],
  ['zero layers',p=>p.layers=[]],
  ['too many layers',p=>p.layers=Array(61).fill(p.layers[0])],
  ['too long',p=>p.layers[1].start=177],
  ['invalid colour',p=>p.layers[2].fill='url(logo)']
]) test('reject '+name,()=>{ const p=source(); change(p); assert.throws(()=>read(p)); });

test('reject malformed and oversized JSON',()=>{
  assert.throws(()=>read('{'),/JSON/);
  assert.throws(()=>read(' '.repeat(maxBytes+1)),/1 MB/);
});
test('standalone build has its license, desktop marker and exact script integrity hash',()=>{
  const html=build();
  assert.equal(html,build());
  assert.ok(html.includes('MIT License'));
  assert.equal(html.split('<meta name="kuble-motion-host" content="standalone">').length,2);
  assert.doesNotMatch(html,/<(?:script|link|img)[^>]+\s(?:href|src)=|@@[A-Z]+@@/);
  const js=html.match(/<script>([\s\S]+)<\/script>/)[1];
  const hash=crypto.createHash('sha256').update(js).digest('base64');
  assert.ok(html.includes("script-src 'sha256-"+hash+"'"));
  assert.ok(html.includes("default-src 'none'"));
  assert.doesNotThrow(()=>new (require('node:vm').Script)(js));
  assert.ok(fs.existsSync(path.join(__dirname,'../scripts/kuble-motion.js')));
});
test('MP4 writer refuses an incomplete stream',()=>{
  assert.throws(()=>mux(describe(example()),null,[],[]));
});
test('MP4 track data starts at the advertised offset and includes every sample',async()=>{
  const bytes = new Uint8Array([1,2,3]);
  const blob=mux({...describe(example()),frames:2},bytes.buffer,[bytes,bytes],[1]);
  const data=Buffer.from(await blob.arrayBuffer());
  const offset=data.readUInt32BE(data.indexOf('stco')+12);
  assert.ok(data.indexOf('moov')<data.indexOf('mdat'));
  assert.equal(offset,data.indexOf('mdat')+4);
  assert.deepEqual([...data.subarray(offset)],[1,2,3,1,2,3]);
});

test('release is reproducible and packages the same HTML as the editor build',()=>{
  const { assets }=require('../scripts/release');
  const [editor,zip]=[...assets().values()];
  assert.equal(editor.toString(),build());
  assert.ok(zip.includes(editor));
  assert.ok(zip.includes(Buffer.from('Kuble Motion.html')));
  assert.ok(zip.includes(Buffer.from('test/render.js')));
  assert.deepEqual([...assets().values()],[editor,zip]);
});
