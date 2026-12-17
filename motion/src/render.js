'use strict';

const MotionRender = (() => {
  const { clamp } = Motion;
  function framePose(layer, frame, film) {
    const elapsed = (frame - Math.round(layer.start*film.fps))/film.fps;
    if (layer.hidden || elapsed < 0 || elapsed >= layer.duration) return null;
    const v = Motion.sample(layer, elapsed);
    const pose = {
      v, elapsed,
      x: (v.x + v.w/2) * film.width / 100, y: (v.y + v.h/2) * film.height / 100,
      w: v.w * film.width / 100, h: v.h * film.height / 100,
      scale: v.scale, opacity: v.opacity, angle: v.rotation * Math.PI/180
    };
    for (const [transition, t] of [[v.enter,elapsed], [v.exit,v.duration-elapsed]]) {
      if (!transition.duration || t >= transition.duration || transition.type === 'none') continue;
      const u = clamp(t / transition.duration,0,1);
      const distance = (1-u) ** 3;
      pose.opacity *= u;
      switch (transition.type) {
        case 'zoom': pose.scale *= 1-.22*distance; break;
        case 'slide-up': pose.y += pose.h*distance; break;
        case 'slide-down': pose.y -= pose.h*distance; break;
        case 'slide-left': pose.x += pose.w*distance; break;
        case 'slide-right': pose.x -= pose.w*distance; break;
      }
    }
    return pose;
  }
  function hit(pose,x,y) {
    if (!pose || pose.opacity <= 0) return false;
    const dx = x - pose.x, dy = y - pose.y;
    const a = Math.cos(pose.angle), b = Math.sin(pose.angle);
    return Math.abs(dx*a+dy*b) <= pose.w*pose.scale/2 && Math.abs(dy*a-dx*b) <= pose.h*pose.scale/2;
  }
  function lettering(ctx,{ v,w,h,elapsed },shortEdge) {
    const raw = v.uppercase ? v.text.toUpperCase() : v.text;
    const px = shortEdge*v.size/100;
    const leading = px*v.line_height;
    const font = /^[A-Za-z0-9 -]+$/.test(v.font) ? v.font : 'Inter Tight';
    ctx.font = v.weight + ' ' + px + 'px "' + font + '", "Helvetica Neue", Arial, sans-serif';
    ctx.letterSpacing = (v.letter_spacing*px/100) + 'px';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = v.color;
    if (v.shadow) {
      ctx.shadowBlur = px*.12;
      ctx.shadowOffsetY = px*.07;
      ctx.shadowColor = '#0009';
    }
    // Measure the final lines before revealing words, so the title never reflows.
    const lines = [];
    for (const paragraph of raw.split('\n')) {
      let line = '';
      for (const word of paragraph.split(/\s+/)) {
        const longer = line ? line + ' ' + word : word;
        if (line && ctx.measureText(longer).width > w) {
          lines.push(line);
          line = word;
        } else line = longer;
      }
      lines.push(line);
    }
    const progress = v.reveal ? Math.min(1,elapsed/v.reveal) : 1;
    const words = v.kinetic === 'words';
    const count = lines.reduce((n,line) => n + (words ? line.split(' ').length : Array.from(line).length),0);
    let remaining = Math.ceil(progress*count);
    let y = (1-lines.length)*leading*.5;
    for (const line of lines) {
      const width = ctx.measureText(line).width;
      const scale = width > w ? w/width : 1;
      const left = v.align === 'left' ? -w/2 : v.align === 'right' ? w/2-width*scale : -width*scale/2;
      ctx.save();
      ctx.translate(left,y);
      ctx.scale(scale,1);
      if (v.kinetic === 'wave') {
        let x = 0;
        for (const ch of line) {
          ctx.fillText(ch,x,-.11*px*Math.sin(elapsed*6-x/px*1.3));
          x += ctx.measureText(ch).width;
        }
      } else if (words || v.kinetic === 'type') {
        const tokens = words ? line.split(' ') : Array.from(line);
        ctx.fillText(tokens.slice(0,Math.max(0,remaining)).join(words ? ' ' : ''),0,0);
        remaining -= tokens.length;
      } else ctx.fillText(line,0,0);
      ctx.restore();
      y += leading;
    }
  }
  function draw(canvas, doc, frame, resolution = 1) {
    const film = Motion.describe(doc);
    const { width, height } = film;
    const w = Math.round(width * resolution), h = Math.round(height * resolution);
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
    const ctx = canvas.getContext('2d', { alpha:false });
    ctx.setTransform(w/width,0,0,h/height,0,0);
    ctx.fillStyle = doc.stage.background;
    ctx.fillRect(0,0,width,height);
    const poses = doc.layers.map(layer => framePose(layer,frame,film));
    for (const p of poses) {
      if (!p || p.opacity <= 0) continue;
      const { v } = p;
      ctx.save();
      ctx.translate(p.x,p.y);
      ctx.rotate(p.angle);
      ctx.scale(p.scale,p.scale);
      ctx.globalAlpha = p.opacity;
      if (v.type === 'text') lettering(ctx,p,Math.min(width,height));
      if (v.type === 'mesh') {
        MotionMesh.draw(ctx,v,p.elapsed,Math.min(p.w,p.h),resolution*p.scale);
      }
      if (v.type === 'shape') {
        ctx.fillStyle = v.fill;
        ctx.beginPath();
        if (v.shape === 'ellipse') ctx.ellipse(0,0,p.w/2,p.h/2,0,0,2*Math.PI);
        else ctx.roundRect(-p.w/2,-p.h/2,p.w,p.h,Math.min(p.w,p.h)*v.radius/100);
        ctx.fill();
      }
      ctx.restore();
    }
    return poses;
  }
  return { draw, framePose, hit };
})();
