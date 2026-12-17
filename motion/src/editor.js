'use strict';

(() => {
  const $ = id => document.getElementById(id);
  const { clamp,point,describe } = Motion;
  const desktop = document.querySelector('meta[name=kuble-motion-host]').content === 'desktop' && parent !== window;
  const paths = {
    undo:'M9 5 3 11l6 6M3 11h11a6 6 0 0 1 6 6v2',
    redo:'m15 5 6 6-6 6m6-6H10a6 6 0 0 0-6 6v2',
    new:'M5 12h14M12 5v14', open:'M3 18V5h7l2 3h9v3M3 19l3-8h16l-3 8z',
    help:'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0M9 9a3 3 0 1 1 4 3c-1 .4-1 1-1 2m0 3h.01',
    save:'M4 3h13l4 4v14H4zM8 3v7h8V3M8 21v-7h9v7',
    download:'M12 3v12m-5-5 5 5 5-5M4 15v5h16v-5',
    shape:'M3 3h13v13H3zM17 9a6 6 0 1 1-8 8', text:'M4 7V4h16v3M12 4v16M8 20h8',
    mesh:'m12 2 9 5v10l-9 5-9-5V7zM3 7l9 5 9-5m-9 5v10',
    up:'m6 15 6-6 6 6', down:'m6 9 6 6 6-6',
    duplicate:'M8 8h12v12H8zM4 16V4h12',
    trash:'M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7M14 10v7',
    eye:'M2 12C7 3 17 3 22 12 17 21 7 21 2 12ZM15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0',
    hide:'m3 3 18 18M9 6c5-2 10 1 13 6l-3 4M5 8l-3 4c4 6 8 8 14 6',
    lock:'M5 10h14v11H5zM8 10V7a4 4 0 1 1 8 0v3',
    unlock:'M5 10h14v11H5zM8 10V7a4 4 0 1 1 8 0',
    rewind:'M5 5v14m14-14L8 12l11 7z', left:'M7 5v14m11-13-9 6 9 6z',
    right:'M17 5v14M6 6l9 6-9 6z', loop:'M4 11V7h16l-4-4M20 13v4H4l4 4M4 17l4-4M20 7l-4 4',
    play:'M7 4v16l13-8z', pause:'M6 5h4v14H6zM14 5h4v14h-4z'
  };
  const names = { text:'Text',mesh:'3D-Objekt',shape:'Form',sphere:'Kugel',torus:'Ring',cube:'Würfel',knot:'Knoten',
    ellipse:'Ellipse',rect:'Rechteck',words:'Wort für Wort',type:'Schreibmaschine',wave:'Welle',
    none:'Keine',fade:'Blende',zoom:'Zoom','slide-up':'Nach oben','slide-left':'Nach links','slide-right':'Nach rechts',
    'slide-down':'Nach unten',left:'Links',center:'Mitte',right:'Rechts' };
  const controlLabels = {x:'X (%)', y:'Y (%)', w:'Breite (%)',h:'Höhe (%)',opacity:'Deckkraft',rotation:'Drehung (°)',
    scale:'Skalierung',yaw:'Drehwinkel (°)',pitch:'Neigung (°)',light:'Licht (°)',camera:'Distanz',
    intensity:'Lichtstärke',lightHeight:'Lichthöhe (°)',roughness:'Rauheit',metalness:'Metallanteil'};
  function el(tag,cls,text) {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text !== undefined) n.textContent = text;
    return n;
  }
  function icon(name) {
    const svg = document.createElementNS('http://www.w3.org/2000/svg','svg');
    const path = document.createElementNS(svg.namespaceURI,'path');
    svg.setAttribute('viewBox','0 0 24 24');
    svg.setAttribute('aria-hidden','true');
    path.setAttribute('d',paths[name]);
    svg.append(path);
    return svg;
  }
  function button(title,name,fn) {
    const n = el('button');
    n.title = title;
    n.setAttribute('aria-label',title);
    if (name) n.append(icon(name));
    n.onclick = fn;
    return n;
  }
  document.querySelectorAll('[data-icon]').forEach(b => {
    b.prepend(icon(b.dataset.icon));
    if (b.title) b.setAttribute('aria-label',b.title);
  });

  let doc = structuredClone(exampleScene), seconds = 1.5, selected = doc.layers[0].id;
  let filename = 'Hallo Kuble', baseline = JSON.stringify(doc);
  let playing = false, loop = true, started, animation, poses = [], drag;
  let noticeTimeout, refreshPending = false;
  let poster = true;
  const past = [], future = [];
  const active = () => doc.layers.find(l => l.id === selected);
  const frame = () => clamp(Math.round(seconds*doc.fps),0,describe(doc).frames-1);
  const nameOf = l => l.name || (l.type === 'text' ? l.text : names[l.mesh ?? l.shape]) || names[l.type];
  const dirty = () => JSON.stringify(doc) !== baseline;
  const send = data => { if (desktop) parent.postMessage(data,'*'); };
  const short = n => Number(n.toFixed(3));
  const snapshot = () => ({doc:structuredClone(doc),selected,seconds});
  const timestamp = (n,fps) => [Math.floor(n/(fps*60)),Math.floor(n/fps)%60,n%fps]
    .map(x => String(x).padStart(2,'0')).join(':');
  function notify(msg,error=false) {
    $('message').textContent = msg;
    $('message').hidden = false;
    $('message').className = error ? 'error':'';
    clearTimeout(noticeTimeout);
    noticeTimeout = setTimeout(() => { $('message').hidden = true; }, error ? 6800 : 3400);
  }
  function question(title,detail,ok,fn) {
    pause();
    $('question').textContent = title;
    $('detail').textContent = detail;
    $('accept').textContent = ok;
    $('back').hidden = !fn;
    $('dialog').returnValue = '';
    $('dialog').onclose = () => { if ($('dialog').returnValue === 'ok') fn?.(); };
    $('dialog').showModal();
  }
  function commit(before) {
    if (JSON.stringify(before.doc) !== JSON.stringify(doc)) {
      past.push(before);
      if (past.length > 80) past.shift();
      future.length = 0;
    }
    refresh();
  }
  function change(fn) {
    pause();
    const before = snapshot();
    try {
      fn();
      doc = Motion.read(doc);
    } catch (e) {
      ({doc,selected,seconds} = before);
      notify(e.message,true);
    }
    commit(before);
  }
  function step(from,to) {
    pause();
    if (!from.length) return;
    to.push(snapshot());
    ({doc,selected,seconds} = from.pop());
    refresh();
  }
  function updateTitle() {
    const changed = dirty();
    $('title').textContent = (changed ? '●  ' : '') + filename;
    $('undo').disabled = past.length === 0;
    $('redo').disabled = future.length === 0;
    send({type:'kuble-motion:dirty',dirty:changed});
  }
  function activate(layer) {
    pause();
    selected = layer.id;
    if (seconds < layer.start || seconds >= layer.start+layer.duration) {
      seconds = layer.start+Math.min(.8,layer.duration/2);
    }
    refresh();
  }
  function newId() {
    let n=1;
    while (doc.layers.some(l=>l.id === 'layer'+n)) n++;
    return 'layer'+n;
  }
  function add(type) {
    change(()=>{
      if (doc.layers.length >= 60) throw new Error('Das Projekt enthält schon 60 Ebenen.');
      const layer = {id:newId(),type,start:0,duration:describe(doc).duration};
      if (type === 'text') Object.assign(layer,{text:'Dein Titel',align:'center',size:7.5});
      if (type === 'shape') Object.assign(layer,{x:28,y:35,w:44,h:30,radius:6,fill:'#6e88bf'});
      if (type === 'mesh') Object.assign(layer,{x:22,y:6,w:56,h:88,mesh:'torus',pitch:34});
      selected = layer.id;
      doc.layers.push(layer);
    });
  }
  function layers() {
    const index = doc.layers.indexOf(active());
    $('up').disabled = active().locked || index === doc.layers.length-1;
    $('down').disabled = active().locked || index < 1;
    $('remove').disabled = active().locked || doc.layers.length <= 1;
    $('duplicate').disabled = doc.layers.length >= 60;
    const scroll = $('layers').scrollTop;
    $('layers').replaceChildren();
    for (const l of doc.layers.toReversed()) {
      const row = el('div','layer'+(l===active()?' active':'')+(l.hidden?' muted':''));
      const pick = button(nameOf(l),l.type,()=>activate(l));
      pick.append(el('span','',nameOf(l)));
      pick.setAttribute('aria-current',String(l === active()));
      const lock = button(l.locked?'Entsperren':'Sperren',l.locked?'lock':'unlock',()=>change(()=>{l.locked=!l.locked;}));
      if (!l.locked) lock.className='optional';
      const visible = button(l.hidden?'Einblenden':'Ausblenden',l.hidden?'hide':'eye',()=>change(()=>{l.hidden=!l.hidden;}));
      row.append(pick,lock,visible);
      $('layers').append(row);
    }
    $('layers').scrollTop = scroll;
  }
  for (const [id,delta] of [['up',1],['down',-1]]) {
    $(id).onclick = () => change(()=>{
      const i = doc.layers.indexOf(active());
      doc.layers.splice(i+delta,0,...doc.layers.splice(i,1));
    });
  }
  $('duplicate').onclick = () => change(()=>{
    const copy = structuredClone(active());
    copy.id = newId();
    copy.name = (nameOf(copy)+' 2').slice(0,60);
    copy.locked = false;
    copy.x = Math.min(600,copy.x+2);
    copy.y = Math.min(600,copy.y+2);
    doc.layers.splice(doc.layers.indexOf(active())+1,0,copy);
    selected = copy.id;
  });
  $('remove').onclick = () => change(()=>{
    const index = doc.layers.indexOf(active());
    doc.layers.splice(index,1);
    selected = doc.layers[Math.min(index,doc.layers.length-1)].id;
  });
  document.querySelectorAll('[data-new]').forEach(b => b.onclick = ()=>add(b.dataset.new));
  $('undo').onclick = () => step(past,future);
  $('redo').onclick = () => step(future,past);

  // Numeric tracks are edited at the playhead when they already have keys.
  const elapsed = () => clamp(point(seconds - active().start,doc.fps),0,active().duration);
  const keyed = (layer,k) => layer.keys.some(key=>Object.hasOwn(key,k));
  function setField(layer,k,value) {
    if (!keyed(layer,k)) { layer[k] = value; return; }
    let key = layer.keys.find(key=>Math.abs(key.at-elapsed())<1e-6);
    if (!key) {
      if (layer.keys.length >= 32) throw new Error('Maximal 32 Keyframes pro Ebene.');
      key = {at:elapsed(),ease:'ease-in-out'};
      layer.keys.push(key);
      layer.keys.sort((a,b)=>a.at-b.at);
    }
    key[k] = value;
  }
  function inspector() {
    const host = $('controls'), l = active();
    const top = $('inspector').scrollTop;
    host.replaceChildren();
    $('kind').textContent = names[l.type];
    if (l.locked) host.append(el('p','hint','Entsperre die Ebene links, um sie zu bearbeiten.'));
    let group;
    function section(label) {
      group = el('fieldset');
      group.disabled = l.locked;
      if (label) group.append(el('h2','',label));
      host.append(group);
    }
    function edit(key,title,kind,opts = {}) {
      const wrap = el('label',opts.wide ? 'wide':'',title);
      const obj = opts.object || l;
      const animated = obj === l && keyed(l,key);
      const input = el(Array.isArray(kind)?'select':kind==='textarea'?'textarea':'input');
      if (input.tagName === 'INPUT') input.type = kind;
      if (Array.isArray(kind)) {
        for (const val of kind) input.add(new Option(names[val] || val,val));
      }
      if (kind === 'number') {
        const [lo,hi] = opts.range || Motion.ranges[key];
        Object.assign(input,{min:lo,max:hi,step:opts.step||'any'});
      }
      if (opts.limit) input.maxLength = opts.limit;
      if (animated) {
        wrap.classList.add('keyed');
        input.dataset.key = key;
        input.title = 'Änderungen setzen an dieser Stelle ein Schlüsselbild.';
      }
      const current = () => animated ? Motion.sample(l,elapsed())[key] : obj[key];
      const reset = () => { input.value = kind==='number' ? short(current()) : current(); };
      input.dataset.field = opts.id || key;
      reset();
      let before;
      const live = ['color','textarea','text'].includes(kind);
      input.oninput = () => {
        if (!live) return;
        pause();
        before ||= snapshot();
        obj[key] = input.value;
        draw();
        updateTitle();
      };
      input.onchange = () => {
        pause();
        before ||= snapshot();
        try {
          let v = kind==='number' ? input.valueAsNumber : input.value;
          if (kind === 'number') {
            if (!Number.isFinite(v)) throw new Error('Gib eine Zahl ein.');
            v = clamp(v,Number(input.min),Number(input.max));
            if (opts.time) v = point(v,doc.fps);
          }
          if (opts.apply) opts.apply(v);
          else if (obj === l) setField(l,key,v);
          else obj[key] = v;
          Motion.read(doc);
          if (JSON.stringify(before.doc)!==JSON.stringify(doc)) {
            past.push(before);
            if (past.length>80) past.shift();
            future.length=0;
          }
          reset();
          before = null;
          seconds = frame()/doc.fps;
          if (opts.rebuild || animated) inspector();
          updateTitle();
          layers();
          timeline();
          draw();
        } catch (e) {
          ({doc,selected,seconds} = before);
          before=null;
          refresh();
          notify(e.message,true);
        }
      };
      wrap.append(input);
      group.append(wrap);
    }
    section();
    if (l.type === 'text') {
      edit('text','Text','textarea',{wide:true,limit:2000});
      edit('color','Farbe','color');
      edit('size','Grösse (%)','number',{range:[.2,100]});
      edit('weight','Stärke','number',{range:[100,1000]});
      edit('align','Ausrichtung',['left','center','right']);
      edit('kinetic','Textbewegung',Motion.kinetics);
      edit('reveal','Aufbauzeit (s)','number',{range:[0,180]});
    }
    if (l.type === 'mesh') {
      edit('mesh','Geometrie',Motion.meshes,{wide:true});
      edit('fill','Material','color');
      edit('rim','Kantenlicht','color');
      edit('spin','Drehung (°/s)','number',{range:[-360,360]});
      for (const k of ['pitch','yaw','camera','light','lightHeight','roughness','metalness','intensity']) edit(k,controlLabels[k],'number');
    }
    if (l.type === 'shape') {
      edit('shape','Form',['rect','ellipse']);
      edit('fill','Farbe','color');
      edit('radius','Eckenradius (%)','number',{range:[0,100]});
    }
    section('Position und Grösse');
    for (const k of ['x','y','w','h','rotation','opacity','scale']) edit(k,controlLabels[k],'number');
    const currentKey = () => l.keys.find(k=>Math.abs(k.at-elapsed())<1e-6);
    const addKey = button('',null,()=>change(()=>{
      const key = currentKey();
      if (key) {
        l.keys.splice(l.keys.indexOf(key),1);
      } else {
        const v = Motion.sample(l,elapsed());
        l.keys.push({at:elapsed(),ease:'ease-in-out',x:v.x,y:v.y,scale:v.scale,opacity:v.opacity,rotation:v.rotation});
      }
    }));
    addKey.textContent = currentKey() ? '◆ Entfernen' : '◇ Keyframe';
    addKey.id = 'keyframe';
    addKey.className = 'action';
    addKey.title = 'Position, Skalierung, Drehung und Deckkraft am aktuellen Zeitpunkt festhalten';
    group.append(addKey);
    if (l.keys.length) {
      const list = el('div','wide key-list');
      for (const k of l.keys) {
        const seek = button('Zum Keyframe springen',null,()=>scrub(Math.round((l.start+k.at)*doc.fps)));
        seek.textContent = '◆ '+short(k.at)+' s';
        list.append(seek);
      }
      group.append(list);
    }
    section('Timing');
    edit('start','Start (s)','number',{range:[0,180-l.duration],time:true});
    edit('duration','Dauer (s)','number',{range:[1/doc.fps,180-l.start],time:true,rebuild:true,
      apply:v=>{
        if (l.keys.some(key=>key.at>v)) throw new Error('Entferne zuerst die späteren Keyframes.');
        l.duration=v;
        for (const t of [l.enter,l.exit]) t.duration=Math.min(t.duration,v);
      }});
    for (const [side,label] of [['enter','Einstieg'],['exit','Ausstieg']]) {
      const t = l[side];
      edit('type',label,Motion.transitions,{object:t,id:side,rebuild:true,
        apply:v=>{t.type=v; t.duration=v==='none'?0:Math.min(t.duration || .4,l.duration);}});
      edit('duration','Dauer (s)','number',{object:t,id:side+'Duration',range:[0,l.duration]});
    }
    edit('name','Name der Ebene','text',{wide:true,limit:60});
    $('inspector').scrollTop=top;
  }
  function fit() {
    const {width,height} = describe(doc);
    const ratio = Math.min(($('viewport').clientWidth-12)/width,($('viewport').clientHeight-8)/height);
    $('stage').style.width = Math.max(1,Math.round(width*ratio))+'px';
    $('stage').style.height = Math.max(1,Math.round(height*ratio))+'px';
  }
  function draw() {
    const film = describe(doc), n = frame();
    const res = clamp($('stage').clientWidth * Math.min(1.5,devicePixelRatio)/film.width,.2,1);
    poses = MotionRender.draw($('preview'),doc,n,res);
    const p = poses[doc.layers.indexOf(active())];
    const bounds = $('bounds');
    bounds.hidden = playing || !p || p.opacity<=0 || (active().type==='shape' && active().w===100 && active().h===100);
    if (!bounds.hidden) Object.assign(bounds.style,{
      left:100*p.x/film.width+'%',top:100*p.y/film.height+'%',
      width:100*p.w*p.scale/film.width+'%',height:100*p.h*p.scale/film.height+'%',
      transform:'translate(-50%,-50%) rotate('+p.angle+'rad)'
    });
    $('now').textContent=timestamp(n,film.fps);
    $('end').textContent=timestamp(film.frames,film.fps);
    $('dimensions').textContent=film.width+' × '+film.height+'   /   '+film.fps+' fps';
    $('cursor').style.left=($('ruler').offsetLeft+$('ruler').clientWidth*n/film.frames)+'px';
    $('cursor').style.height=($('tracks').offsetHeight+12)+'px';
    if (!playing) {
      const action = $('keyframe');
      if (action) action.textContent=active().keys.some(k=>Math.abs(k.at-elapsed())<1e-6)?'◆ Entfernen':'◇ Keyframe';
      const value = Motion.sample(active(),elapsed());
      for (const input of document.querySelectorAll('[data-key]')) {
        if (input !== document.activeElement) input.value=short(value[input.dataset.key]);
      }
    }
  }
  function timeline() {
    const {duration} = describe(doc);
    const ruler = $('ruler');
    const gap = [0.1,0.2,0.25,0.5,1,2,5,10,15,30,60,90,180]
      .find(step=>duration/step < Math.max(3,ruler.clientWidth/64)) || 180;
    ruler.replaceChildren();
    $('time').style.setProperty('--grid',(100*gap/duration)+'%');
    ruler.style.setProperty('--tick',(20*gap/duration)+'%');
    for (let t=0; t<duration-.0001; t+=gap) {
      const tick=el('span','tick',short(t)+'s');
      tick.style.left=100*t/duration+'%';
      ruler.append(tick);
    }
    $('tracks').replaceChildren();
    for (const l of doc.layers.toReversed()) {
      const track = el('div','track'+(l===active()?' active':''));
      const label = button(nameOf(l),null,()=>activate(l));
      label.className='track-label';
      label.textContent=nameOf(l);
      const lane=el('div','lane');
      const clip=button(nameOf(l),null,e=>{
        const r=lane.getBoundingClientRect();
        selected=l.id;
        if (e.detail) { poster=false; seconds=duration*(e.clientX-r.left)/r.width; }
        activate(l);
      });
      clip.className='clip '+l.type;
      clip.style.left=100*l.start/duration+'%';
      clip.style.width=100*l.duration/duration+'%';
      if (l.hidden) clip.style.opacity='.4';
      clip.append(el('span','',short(l.duration)+' s'));
      for (const k of l.keys) {
        const d=el('i','diamond');
        d.style.left=100*k.at/l.duration+'%';
        clip.append(d);
      }
      lane.append(clip);
      track.append(label,lane);
      $('tracks').append(track);
    }
  }

  function refresh() {
    $('format').value=doc.stage.format;
    $('fps').value=doc.fps;
    $('background').value=doc.stage.background;
    $('duration').value=doc.stage.duration==='auto'?'':short(doc.stage.duration);
    seconds=frame()/doc.fps;
    layers();
    inspector();
    updateTitle();
    fit();
    timeline();
    draw();
  }
  function pause() {
    if (!playing) return;
    playing=false;
    cancelAnimationFrame(animation);
    $('play').replaceChildren(icon('play'));
    $('play').title='Abspielen (Leertaste)';
    $('play').setAttribute('aria-label',$('play').title);
    draw();
  }
  function scrub(n) {
    poster=false;
    pause();
    seconds=clamp(n,0,describe(doc).frames-1)/doc.fps;
    draw();
  }
  function tick(now) {
    const {duration} = describe(doc);
    const t=Math.max(0,(now-started)/1000);
    if (t >= duration && !loop) return scrub(describe(doc).frames-1);
    const previous=frame();
    seconds=t%duration;
    if (previous!==frame()) draw();
    animation=requestAnimationFrame(tick);
  }
  $('play').onclick=()=>{
    if (playing) return pause();
    if (poster || frame()===describe(doc).frames-1) seconds=0;
    poster=false;
    started=performance.now()-seconds*1000;
    playing=true;
    $('play').replaceChildren(icon('pause'));
    $('play').title='Pause (Leertaste)';
    $('play').setAttribute('aria-label',$('play').title);
    draw();
    animation=requestAnimationFrame(tick);
  };
  $('rewind').onclick=()=>scrub(0);
  $('previous').onclick=()=>scrub(frame()-1);
  $('next').onclick=()=>scrub(frame()+1);
  $('loop').onclick=()=>{
    loop=!loop;
    $('loop').setAttribute('aria-pressed',String(loop));
  };
  function seekPointer(e) {
    const r=$('ruler').getBoundingClientRect();
    scrub(Math.round((e.clientX-r.left)/r.width*describe(doc).frames));
  }
  $('ruler').onpointerdown=e=>{e.currentTarget.setPointerCapture(e.pointerId);seekPointer(e);};
  $('ruler').onpointermove=e=>{if(e.currentTarget.hasPointerCapture(e.pointerId))seekPointer(e);};
  $('preview').onpointerdown=e=>{
    if (e.button!==0 || drag) return;
    pause();
    const rect=$('preview').getBoundingClientRect(), film=describe(doc);
    const x=(e.clientX-rect.left)*film.width/rect.width, y=(e.clientY-rect.top)*film.height/rect.height;
    const index=poses.findLastIndex((p,i)=>!doc.layers[i].locked && MotionRender.hit(p,x,y));
    if(index<0)return;
    selected=doc.layers[index].id;
    refresh();
    const v=Motion.sample(active(),elapsed());
    drag={x:e.clientX,y:e.clientY,left:v.x,top:v.y,rect,before:snapshot()};
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  $('preview').onpointermove=e=>{
    if(!drag)return;
    try {
      for(const [k,base,delta,length] of [
        ['x',drag.left,e.clientX-drag.x,drag.rect.width],['y',drag.top,e.clientY-drag.y,drag.rect.height]
      ]) {
        const value=short(clamp(base+100*delta/length,-500,600));
        setField(active(),k,value);
        $('controls').querySelector('[data-field="'+k+'"]').value=value;
      }
      draw();
    } catch(e) { notify(e.message,true); }
  };
  $('preview').onlostpointercapture=()=>{
    if(!drag)return;
    const {before}=drag;
    drag=null;
    commit(before);
  };
  $('format').onchange=()=>change(()=>{
    const format=$('format').value;
    const previous=doc.stage.format;
    doc.stage.format=format;
    const layouts={
      '16:9':[[7,39,45,13],[7.3,55,43,7],[46,4,52,92]],
      '9:16':[[6,64,88,9],[6,74,88,6],[3,5,94,57]],
      '1:1':[[6,68,88,11],[6,81,88,5],[12,1,76,64]]
    };
    // Reflow only the unmodified demonstration layout; imported projects keep their coordinates.
    if (autoLayout && doc.layers.length===3 && doc.layers.every((l,i)=>l.id===exampleScene.layers[i].id &&
      !l.locked && !l.keys.length && [l.x,l.y,l.w,l.h].every((v,j)=>v===layouts[previous][i][j]))) {
      doc.layers.forEach((l,i)=>{
        [l.x,l.y,l.w,l.h]=layouts[format][i];
        if(l.type==='text') l.align=format==='16:9'?'left':'center';
      });
    }
  });
  $('fps').onchange=()=>change(()=>{
    doc.fps=Number($('fps').value);
    for (const l of doc.layers) {
      l.duration=Math.max(1/doc.fps,point(l.duration,doc.fps));
      l.start=point(l.start,doc.fps);
      for (const k of l.keys) k.at=point(k.at,doc.fps);
      for (const t of [l.enter,l.exit]) t.duration=Math.min(t.duration,l.duration);
    }
  });
  $('background').onchange=()=>change(()=>{doc.stage.background=$('background').value;});
  $('duration').onchange=()=>change(()=>{
    doc.stage.duration=$('duration').value===''?'auto':Number($('duration').value);
  });

  let autoLayout=true;
  function replace(next,name,reflow) {
    const apply=()=>{
      doc=next;
      autoLayout=reflow;
      poster=true;
      baseline=JSON.stringify(doc);
      filename=name;
      selected=(doc.layers.find(l=>l.type==='text'&&!l.hidden) || doc.layers.at(-1)).id;
      seconds=Math.min(1.5,describe(doc).duration*.45);
      past.length=future.length=0;
      refresh();
    };
    if(dirty()) question('Ungesicherte Änderungen verwerfen?',
      'Wenn du weiterarbeitest, kannst du deine Szene zuerst speichern.','Verwerfen und öffnen',apply);
    else apply();
  }
  $('reset').onclick=()=>replace(structuredClone(exampleScene),'Hallo Kuble',true);
  $('open').onclick=()=>{pause();$('file').click();};
  async function openFile(file) {
    if(!file)return;
    try {
      if (file.size>Motion.maxBytes) throw new Error('Die Projektdatei ist grösser als 1 MB.');
      const next=Motion.read(await file.text());
      const name=file.name.replace(/(?:\.kme)?\.json$/i,'').slice(0,90)||'Motion';
      replace(next,name,false);
    } catch(e) { notify(e.message,true); }
  }
  $('file').onchange=()=>{openFile($('file').files[0]);$('file').value='';};
  window.addEventListener('dragover',e=>e.preventDefault());
  window.addEventListener('drop',e=>{
    e.preventDefault();
    if(!$('dialog').open && !$('progress').open) openFile(e.dataTransfer.files[0]);
  });
  function download(blob,ext) {
    const a=el('a');
    a.href=URL.createObjectURL(blob);
    a.download=filename.replace(/[^a-zA-Z0-9äöüÄÖÜé_-]+/g,'-')+ext;
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(()=>URL.revokeObjectURL(a.href),30000);
  }
  $('save').onclick=()=>{
    pause();
    const portable=Motion.read(doc);
    download(new Blob([JSON.stringify(portable,null,2)+'\n'],{type:'application/json'}),'.kme.json');
    baseline=JSON.stringify(doc);
    updateTitle();
    notify('Projektdatei zum Download bereitgestellt.');
  };
  $('export').onclick=async()=>{
    pause();
    const progress=$('progress'), ctrl=new AbortController();
    $('bar').value=0;
    $('count').textContent='Encoder wird vorbereitet …';
    $('cancel').onclick=()=>ctrl.abort();
    progress.oncancel=e=>{e.preventDefault();ctrl.abort();};
    progress.showModal();
    try {
      const blob=await MotionMovie.encode(Motion.read(doc),(n,total)=>{
        $('count').textContent='Bild '+n+' von '+total;
        $('bar').value=n/total*100;
      },ctrl.signal);
      download(blob,'.mp4');
      notify('MP4 zum Download bereitgestellt.');
    } catch(e) {
      if(ctrl.signal.aborted) notify('Export abgebrochen.');
      else notify('Export fehlgeschlagen. '+e.message,true);
    } finally {progress.close();}
  };
  $('help').onclick=()=>question('Kuble Motion Core',
    'Wähle eine Ebene aus oder ziehe sie im Bild. Rechts änderst du Text, Form und Bewegung.\n\n'+
    'Setze einen Keyframe, wähle in der Zeitleiste einen anderen Zeitpunkt und verschiebe das Objekt. Die Vorschau zeigt den Weg dazwischen.\n\n'+
    'Die Leertaste startet und stoppt. Mit ← und → gehst du ein Bild vor oder zurück. Mit ⌘/Ctrl Z machst du die letzte Änderung rückgängig.\n\n'+
    'Speichern lädt eine .kme.json-Datei herunter. MP4 exportieren erzeugt den stummen Film. Beide Vorgänge laufen auf deinem Gerät.','Verstanden');
  window.addEventListener('keydown',e=>{
    if ($('dialog').open || $('progress').open || /INPUT|TEXTAREA|SELECT/.test(e.target.tagName)) return;
    if (e.code==='Space' && e.target.closest('button:focus-visible') && e.target!==$('play')) return;
    if (e.ctrlKey||e.metaKey) {
      if (e.key.toLowerCase()==='s') {e.preventDefault();$('save').click();}
      if (e.key.toLowerCase()==='z') {e.preventDefault();$(e.shiftKey?'redo':'undo').click();}
      return;
    }
    const command={ArrowLeft:'previous',ArrowRight:'next',Home:'rewind',Space:'play'}[e.code];
    if(command) {e.preventDefault();$(command).click();}
  });
  window.addEventListener('beforeunload',e=>{if(!desktop && dirty()){e.preventDefault();e.returnValue='';}});
  if (desktop) {
    window.addEventListener('message',e=>{
      if(e.source!==parent || e.data?.type!=='kuble-motion:request' ||
        typeof e.data.id!=='string' || e.data.id.length>128) return;
      // The core has no linked files. Only a scene is passed to the editor host.
      send({type:'kuble-motion:scene',id:e.data.id,project:JSON.stringify(Motion.read(doc)),files:[]});
    });
  }
  new ResizeObserver(()=>{
    if(refreshPending)return;
    refreshPending=true;
    requestAnimationFrame(()=>{refreshPending=false;fit();timeline();draw();});
  }).observe($('viewport'));
  refresh();
  send({type:'kuble-motion:ready'});
})();
