'use strict';
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const root = path.resolve(__dirname,'..');

function build() {
  const read = file => fs.readFileSync(path.join(root,file),'utf8').replace(/\r\n?/g,'\n');
  const sample = require('../src/project').read(read('examples/hello.kme.json'));
  const script = [
    "'use strict';", ...['project','mesh','render','movie'].map(name => read('src/'+name+'.js')),
    'const exampleScene = '+JSON.stringify(sample).replaceAll('<','\\u003c')+';',
    read('src/editor.js')
  ].join('\n');
  if (/<\/script/i.test(script)) throw new Error('Unexpected closing script tag');
  const hash = crypto.createHash('sha256').update(script).digest('base64');
  return read('src/editor.html')
    .replace('@@LICENCE@@', () => read('LICENSE').trim())
    .replace('@@HASH@@', () => hash)
    .replace('@@STYLE@@', () => read('src/editor.css'))
    .replace('@@SCRIPT@@', () => script);
}
if (require.main === module) {
  const html = build();
  fs.writeFileSync(path.join(root,'Kuble Motion.html'),html);
  console.log('Kuble Motion.html ('+Buffer.byteLength(html)+' bytes)');
}
module.exports = { build };
