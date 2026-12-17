'use strict';

// Rebuild from an explicit source list. The ZIP stores UTF-8 entries without
// compression, with fixed metadata, no paths from the machine and no npm install.
const fs = require('node:fs');
const path = require('node:path');
const { crc32 } = require('node:zlib');
const { createHash } = require('node:crypto');
const { build } = require('./build');
const { version } = require('../package.json');
const root = path.resolve(__dirname,'..');
const out = path.join(root,'dist');
const prefix = 'Kuble-Motion-Core-'+version;
const entries = [
  'LICENSE','README.md','package.json','examples/hello.kme.json',
  'scripts/browser.js','scripts/build.js','scripts/kuble-motion.js','scripts/release.js',
  'src/editor.css','src/editor.html','src/editor.js','src/mesh.js','src/movie.js','src/project.js','src/render.js',
  'test/project.test.js','test/render.js'
];
const hash = data => createHash('sha256').update(data).digest('hex');

function archive(files) {
  const body = [], central = [];
  let offset=0, size=0;
  for (const [name,content] of files) {
    const label=Buffer.from(prefix+'/'+name);
    const record=Buffer.alloc(30);
    record.writeUInt32LE(0x04034b50);
    record.writeUInt16LE(20,4);
    record.writeUInt16LE(0x800,6);
    record.writeUInt16LE(33,12); // 1980-01-01, earliest DOS date.
    record.writeUInt32LE(crc32(content),14);
    record.writeUInt32LE(content.length,18);
    record.writeUInt32LE(content.length,22);
    record.writeUInt16LE(label.length,26);
    const entry=Buffer.alloc(46);
    entry.writeUInt32LE(0x02014b50);
    entry.writeUInt16LE(0x0314,4);
    record.copy(entry,6,4);
    const mode=name==='scripts/kuble-motion.js'?0o100755:0o100644;
    entry.writeUInt32LE(mode*65536,38);
    entry.writeUInt32LE(offset,42);
    central.push(entry,label);
    body.push(record,label,content);
    offset+=record.length+label.length+content.length;
    size+=entry.length+label.length;
  }
  const end=Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50);
  end.writeUInt16LE(files.size,8);
  end.writeUInt16LE(files.size,10);
  end.writeUInt32LE(size,12);
  end.writeUInt32LE(offset,16);
  return Buffer.concat([...body,...central,end]);
}
function assets() {
  const html=Buffer.from(build());
  const files=new Map([['Kuble Motion.html',html]]);
  for (const name of entries) {
    const file=path.join(root,name);
    if (!fs.lstatSync(file).isFile()) throw new Error('Expected file '+name);
    files.set(name,Buffer.from(fs.readFileSync(file,'utf8').replace(/\r\n?/g,'\n')));
  }
  return new Map([[prefix+'.html',html],[prefix+'.zip',archive(files)]]);
}
if (require.main===module) {
  const output=assets();
  fs.mkdirSync(out,{recursive:true});
  const sums=[];
  for (const [name,data] of output) {
    fs.writeFileSync(path.join(out,name),data);
    sums.push(hash(data)+'  '+name);
  }
  fs.writeFileSync(path.join(out,'SHA256SUMS.txt'),sums.join('\n')+'\n');
  console.log(sums.join('\n'));
}
module.exports = { assets };
