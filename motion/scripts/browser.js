'use strict';

// A short-lived Chrome profile. Communicate exclusively over inherited pipes,
// without a local web server or a listening debugging port.
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { spawn } = require('node:child_process');

function chrome() {
  const candidates = [process.env.KME_BROWSER,
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/Applications/Chromium.app/Contents/MacOS/Chromium',
    '/usr/bin/google-chrome', '/usr/bin/google-chrome-stable',
    '/usr/bin/chromium', '/usr/bin/chromium-browser', '/snap/bin/chromium',
    ...['PROGRAMFILES','PROGRAMFILES(X86)','LOCALAPPDATA'].flatMap(dir => {
      const base = process.env[dir];
      return base ? [path.join(base,'Google/Chrome/Application/chrome.exe'),
                     path.join(base,'Microsoft/Edge/Application/msedge.exe')] : [];
    })];
  const binary = candidates.find(exe => exe && path.isAbsolute(exe) && fs.existsSync(exe));
  if (!binary) throw new Error('Chrome oder Chromium fehlt. Setze KME_BROWSER auf den absoluten Programmpfad.');
  return binary;
}

async function withPage(run) {
  const exe = chrome();
  const folder = fs.mkdtempSync(path.join(os.tmpdir(),'motion-core-'));
  let browser;
  try {
    browser = spawn(exe,['--headless','--remote-debugging-pipe','--user-data-dir='+folder,
      '--no-first-run','--no-default-browser-check','--disable-background-networking',
      '--mute-audio','--disable-extensions','--disable-sync','--disable-component-update','about:blank'],
      { stdio:['ignore','ignore','ignore','pipe','pipe'],windowsHide:true });
    let next = 0, buffer = '', closed = false;
    const pending = new Map();
    const exit = new Promise(resolve => {
      const finish = e => {
        closed = true;
        for (const p of pending.values()) p.reject(e);
        pending.clear();
        resolve();
      };
      browser.once('error',finish);
      browser.once('exit',() => finish(new Error('Chrome wurde beendet.')));
      browser.stdio[3].on('error',finish);
      browser.stdio[4].on('error',finish);
    });
    browser.stdio[4].setEncoding('utf8');
    browser.stdio[4].on('data', chunk => {
      buffer += chunk;
      let end;
      while ((end=buffer.indexOf('\0')) >= 0) {
        const data = buffer.slice(0,end);
        buffer = buffer.slice(end+1);
        if (!data) continue;
        const result = JSON.parse(data);
        const p = pending.get(result.id);
        if (!p) continue;
        pending.delete(result.id);
        if (result.error) p.reject(new Error(result.error.message));
        else p.resolve(result.result);
      }
    });
    const send = (method,params = {},sessionId) => new Promise((resolve,reject) => {
      if (closed) return reject(new Error('Chrome ist nicht verfügbar.'));
      const id = ++next;
      const deadline = setTimeout(() => {
        pending.delete(id);
        reject(new Error('Zeitüberschreitung beim Rendern.'));
      },60000);
      pending.set(id,{
        resolve: v => { clearTimeout(deadline); resolve(v); },
        reject: e => { clearTimeout(deadline); reject(e); }
      });
      browser.stdio[3].write(JSON.stringify({ id,method,params,sessionId })+'\0');
    });
    try {
      const { targetId } = await send('Target.createTarget',{url:'about:blank'});
      const { sessionId } = await send('Target.attachToTarget',{targetId,flatten:true});
      const request = (method,params) => send(method,params,sessionId);
      const evaluate = async expression => {
        const res = await request('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});
        if (res.exceptionDetails) throw new Error(res.exceptionDetails.exception?.description || res.exceptionDetails.text);
        return res.result.value;
      };
      return await run({request,evaluate});
    } finally {
      if (!closed) {
        const kill = setTimeout(() => browser.kill(),2500);
        await send('Browser.close').catch(()=>{});
        await exit;
        clearTimeout(kill);
      }
    }
  } finally {
    if (browser && browser.exitCode == null && browser.signalCode == null) browser.kill();
    fs.rmSync(folder,{force:true,recursive:true,maxRetries:3});
  }
}

module.exports = { withPage };
