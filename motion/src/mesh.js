'use strict';

// Parametric surfaces in object space. A software depth buffer lets the editor
// and a headless renderer share the same camera, even without a WebGL driver.
const MotionMesh = (() => {
  const tau = 2 * Math.PI;
  const rad = Math.PI / 180;
  const { sin, cos, sqrt, max, min } = Math;
  const { clamp } = Motion;
  const unit = v => {
    const length = Math.hypot(...v) || 1;
    return v.map(x => x / length);
  };
  const cross = ([a,b,c], [x,y,z]) => [b*z-c*y, c*x-a*z, a*y-b*x];
  const rgb = h => [1,3,5].map(i => parseInt(h.slice(i, i+2), 16));
  const shapes = new Map();
  function surface(kind) {
    if (shapes.has(kind)) return shapes.get(kind);
    const vertices = [], indices = [];
    function grid(n, m, get) {
      const offset = vertices.length / 6;
      for (let i = 0; i <= n; i++) {
        for (let j = 0; j <= m; j++) {
          const v = get(i/n, j/m);
          vertices.push(...v);
          if (i === n || j === m) continue;
          const a = offset + i*(m+1) + j;
          const b = a + m + 1;
          indices.push(a,b,a+1, a+1,b,b+1);
        }
      }
    }
    if (kind === 'cube') {
      // Six faces with narrow, rounded edges and per-vertex normals.
      for (let i = 0; i < 3; i++) for (const sign of [-1,1]) {
        grid(28,28,(s,t) => {
          const p = [];
          p[i] = sign * .57;
          p[(i+1)%3] = .57 * cos(s*Math.PI);
          p[(i+2)%3] = .57 * cos(t*Math.PI);
          const inset = p.map(a => clamp(a, -.49, .49));
          const normal = unit(p.map((a,k) => a - inset[k]));
          return [...inset.map((a,k) => a + .08*normal[k]), ...normal];
        });
      }
    } else if (kind === 'sphere') {
      grid(104,56,(s,t) => {
        const n = [sin(Math.PI*t)*cos(tau*s), cos(Math.PI*t), sin(Math.PI*t)*sin(tau*s)];
        return [...n.map(v => v*.84), ...n];
      });
    } else {
      const torus = kind === 'torus';
      const center = t => {
        if (torus) return [.64*cos(t), .64*sin(t), 0];
        const r = .58 + .225*cos(3*t);
        return [r*cos(2*t), r*sin(2*t), .285*sin(3*t)];
      };
      const radius = torus ? .25 : .166;
      grid(torus ? 112 : 224, 46, (s,t) => {
        const u = s*tau;
        const p = center(u);
        const a = center(u-.0001), b = center(u+.0001);
        const tangent = unit(b.map((v,i) => v - a[i]));
        const first = unit(cross(tangent,[0,0,1]));
        const second = cross(tangent, first);
        const normal = first.map((v,i) => v*cos(tau*t) + second[i]*sin(tau*t));
        return [...p.map((v,i) => v + radius*normal[i]), ...normal];
      });
    }
    const result = { v: new Float32Array(vertices), f: new Uint16Array(indices),
      screen: new Float32Array(vertices.length) };
    shapes.set(kind, result);
    return result;
  }

  function shade(mesh, l, time, size) {
    const { v, screen } = mesh;
    const base = rgb(l.fill), edge = rgb(l.rim);
    const yaw = (l.yaw + time*l.spin) * rad, pitch = l.pitch * rad;
    const a = sin(yaw), b = cos(yaw), c = sin(pitch), d = cos(pitch);
    const lx = sin(l.light*rad) * cos(l.lightHeight*rad), ly = sin(l.lightHeight*rad);
    const lz = cos(l.light*rad) * cos(l.lightHeight*rad);
    const [hx,hy,hz] = unit([lx,ly,lz+1]);
    const gloss = 1-l.roughness;
    const exponent = 6 + gloss ** 3 * 180;
    for (let i = 0; i < v.length; i += 6) {
      const px = v[i], py = v[i+1], pz = v[i+2];
      const y = d*py - c*pz, rz = c*py + d*pz;
      const x = b*px + a*rz, z = b*rz - a*px;
      const projection = size * 1.62 / (l.camera - z);
      screen[i] = size*.5 + projection*x;
      screen[i+1] = size*.5 - projection*y;
      screen[i+2] = z;
      const nx = v[i+3], ny = v[i+4], nz = v[i+5];
      const sy = d*ny - c*nz, tz = c*ny + d*nz;
      const sx = b*nx + a*tz, sz = b*tz - a*nx;
      const diffuse = max(0, sx*lx + sy*ly + sz*lz);
      const highlight = max(0, sx*hx + sy*hy + sz*hz) ** exponent;
      const rim = (1 - clamp(sz,0,1)) ** 3;
      const reflectY = 2*sz*sy;
      const strip = max(0, 1 - Math.abs(reflectY - .65) * 4) ** 2;
      const reflection = (strip*.23 + rim*.45)*gloss*l.metalness;
      const brightness = .18 + .14*(sy+1) + diffuse*l.intensity*.64 + reflection;
      const spec = highlight * (.5 + .58*gloss) * l.intensity;
      const light = rim*.35 + max(0,-.67*sx+.58*sy-.42*sz) ** 3 * .82 + reflection;
      for (let k = 0; k < 3; k++) {
        screen[i+3+k] = base[k]*brightness + edge[k]*light + spec*235;
      }
    }
  }
  // Triangles use pixel centres. Only the nearest sample may draw a pixel.
  function paint(mesh, width, pixels, depth) {
    const { screen: p, f } = mesh;
    for (let i=0; i<f.length; i+=3) {
      const a = f[i]*6, b = f[i+1]*6, c = f[i+2]*6;
      const x = p[a], y = p[a+1], x1 = p[b], y1 = p[b+1], x2 = p[c], y2 = p[c+1];
      const det = (y1-y2)*(x-x2) + (x2-x1)*(y-y2);
      if (Math.abs(det) < .00001) continue;
      const left = max(0,Math.ceil(min(x,x1,x2)-.5)), right = min(width-1,Math.floor(max(x,x1,x2)-.5));
      const top = max(0,Math.ceil(min(y,y1,y2)-.5)), bottom = min(width-1,Math.floor(max(y,y1,y2)-.5));
      const ax = (y1-y2)/det, ay = (x2-x1)/det, bx = (y2-y)/det, by = (x-x2)/det;
      for (let row = top; row <= bottom; row++) {
        let u = ax*(left+.5-x2) + ay*(row+.5-y2);
        let v = bx*(left+.5-x2) + by*(row+.5-y2);
        let idx = row*width+left;
        for (let col = left; col <= right; col++, idx++, u+=ax, v+=bx) {
          const w = 1-u-v;
          if (u < -1e-6 || v < -1e-6 || w < -1e-6) continue;
          const z = u*p[a+2]+v*p[b+2]+w*p[c+2];
          if (z < depth[idx]) continue;
          depth[idx] = z;
          const at = idx*4;
          for (let k=0; k<3; k++) pixels[at+k] = u*p[a+3+k]+v*p[b+3+k]+w*p[c+3+k];
          pixels[at+3] = 255;
        }
      }
    }
  }
  // Reuse the largest backing store across layers, including mixed mesh sizes.
  let buffer, ctx, image, depth;
  function draw(target, layer, time, diameter, pixelRatio) {
    const mesh = surface(layer.mesh);
    const size = clamp(Math.ceil(diameter * pixelRatio * 1.25), 8, 1600);
    if (!buffer || buffer.width < size) {
      buffer = document.createElement('canvas');
      buffer.width = buffer.height = size;
      ctx = buffer.getContext('2d');
      image = ctx.createImageData(size, size);
      depth = new Float32Array(size*size);
    }
    image.data.fill(0,0,4*size*size);
    depth.fill(-Infinity,0,size*size);
    shade(mesh,layer,time,size);
    paint(mesh,size,image.data,depth);
    const frame = size === image.width ? image :
      new ImageData(image.data.subarray(0,4*size*size), size, size);
    ctx.putImageData(frame,0,0);
    target.drawImage(buffer,0,0,size,size,-diameter/2,-diameter/2,diameter,diameter);
  }
  return { draw };
})();
