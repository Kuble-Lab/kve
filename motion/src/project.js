'use strict';

// The portable part of kuble.motion/v1. This module is shared by the HTML editor
// and Node. Construct fresh records from known fields, never evaluate a project.
const Motion = (() => {
  const schema = 'kuble.motion/v1';
  const maxBytes = 1024 * 1024;
  const sizes = new Map([['16:9', [1920, 1080]], ['9:16', [1080, 1920]], ['1:1', [1080, 1080]]]);
  const meshes = ['knot', 'torus', 'cube', 'sphere'];
  const transitions = ['none', 'fade', 'zoom', 'slide-up', 'slide-down', 'slide-left', 'slide-right'];
  const kinetics = ['none', 'words', 'type', 'wave'];
  const curves = ['linear', 'ease-in', 'ease-out', 'ease-in-out', 'hold'];
  const box = {
    x: [-500, 600, 10], y: [-500, 600, 40], w: [0.1, 1000, 80], h: [0.1, 1000, 20],
    rotation: [-3600, 3600, 0], opacity: [0, 1, 1], scale: [0.05, 10, 1]
  };
  const lighting = {
    yaw: [-3600, 3600, -20], pitch: [-3600, 3600, 22], camera: [1.5, 12, 3.8],
    light: [-3600, 3600, -42], lightHeight: [-90, 90, 35], intensity: [0, 4, 1],
    roughness: [0.04, 1, 0.32], metalness: [0, 1, 0.6]
  };
  const ranges = { ...box, ...lighting };
  const point = (value, fps) => Math.round(value * fps) / fps;
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  function check(ok, message) {
    if (!ok) throw new Error(message);
  }
  function object(v, label) {
    check(v && typeof v === 'object' && !Array.isArray(v), label + ' muss ein Objekt sein.');
    return v;
  }
  function field(v, name, lo, hi, fallback) {
    if (v === undefined) v = fallback;
    check(Number.isFinite(v) && v >= lo && v <= hi, name + ' muss zwischen ' + lo + ' und ' + hi + ' liegen.');
    return v;
  }
  function one(v, allowed, name) {
    check(allowed.includes(v), name + ' wird in Motion Core nicht unterstützt.');
    return v;
  }
  function string(v, limit, name) {
    check(typeof v === 'string' && v.length <= limit, name + ' darf bis zu ' + limit + ' Zeichen enthalten.');
    return v;
  }
  function color(v) {
    check(typeof v === 'string' && /^#[a-f0-9]{6}$/i.test(v), 'Erwartet wird eine Farbe im Format #rrggbb.');
    return v;
  }
  function transition(value, total) {
    if (value === undefined) return { type: 'none', duration: 0 };
    object(value, 'Übergang');
    const type = one(value.type, transitions, 'Dieser Übergang');
    const duration = field(value.duration, 'Übergangsdauer', 0, total, 0);
    return { type, duration };
  }
  function readKeys(values, layer) {
    check(Array.isArray(values) && values.length <= 32, 'Maximal 32 Keyframes pro Ebene.');
    const seen = new Set();
    return values.map(k => {
      object(k, 'Keyframe');
      const at = field(k.at, 'Keyframe', 0, layer.duration);
      check(!seen.has(at), 'Zwei Keyframes liegen auf demselben Zeitpunkt.');
      seen.add(at);
      const key = { at, ease: one(k.ease ?? 'ease-in-out', curves, 'Diese Interpolation') };
      for (const name of Object.keys(k)) {
        if (name === 'at' || name === 'ease') continue;
        check(Object.hasOwn(box, name) || (layer.type === 'mesh' && Object.hasOwn(lighting, name)),
          'Diese Keyframe-Eigenschaft wird in Motion Core nicht unterstützt.');
        key[name] = field(k[name], name, ...ranges[name]);
      }
      return key;
    }).sort((a, b) => a.at - b.at);
  }
  function layerFrom(input, fps) {
    const l = object(input, 'Ebene');
    check(typeof l.id === 'string' && /^[a-zA-Z0-9_-]{1,32}$/.test(l.id), 'Ungültige Ebenen-ID.');
    const type = one(l.type, ['text', 'shape', 'mesh'], 'Diese Ebene');
    const start = point(field(l.start, 'Start', 0, 180, 0), fps);
    const duration = point(field(l.duration, 'Dauer', 0, 180, 4), fps);
    check(duration > 0 && Math.round((start + duration) * fps) <= fps * 180,
      'Ebenen müssen mindestens ein Bild lang sein und innerhalb von 180 Sekunden enden.');
    check(l.gradient == null && l.geometry == null && l.text_input == null,
      'Verläufe, externe Texte und importierte 3D-Modelle lassen sich hier nicht bearbeiten.');
    const output = {
      id: l.id, type, name: string(l.name ?? '', 60, 'Name'), start, duration,
      hidden: one(l.hidden ?? false, [true, false], 'Sichtbarkeit'),
      locked: one(l.locked ?? false, [true, false], 'Sperre'),
      enter: transition(l.enter, duration), exit: transition(l.exit, duration)
    };
    for (const name of Object.keys(type === 'mesh' ? ranges : box)) {
      output[name] = field(l[name], name, ...ranges[name]);
    }
    if (type === 'text') {
      Object.assign(output, {
        text: string(l.text ?? '', 2000, 'Text'), color: color(l.color ?? '#ffffff'),
        font: string(l.font ?? 'Inter Tight', 80, 'Schrift'), weight: field(l.weight, 'Schriftstärke', 100, 1000, 700),
        size: field(l.size, 'Schriftgrösse', 0.2, 100, 7), align: one(l.align ?? 'left', ['left', 'center', 'right'], 'Ausrichtung'),
        line_height: field(l.line_height, 'Zeilenhöhe', 0.5, 4, 1.1),
        letter_spacing: field(l.letter_spacing, 'Zeichenabstand', -100, 100, 0),
        uppercase: one(l.uppercase ?? false, [true, false], 'Grossschreibung'),
        shadow: one(l.shadow ?? false, [true, false], 'Schatten'),
        kinetic: one(l.kinetic ?? 'none', kinetics, 'Textbewegung'),
        reveal: field(l.reveal, 'Aufbauzeit', 0, 180, 1)
      });
    } else {
      output.fill = color(l.fill ?? '#ee6038');
      if (type === 'shape') {
        output.shape = one(l.shape ?? 'rect', ['rect', 'ellipse'], 'Form');
        output.radius = field(l.radius, 'Radius', 0, 100, 0);
      } else {
        check((l.orbit ?? 0) === 0 && (l.elevation ?? 0) === 0 && (l.focal ?? 1) === 1,
          'Diese Kameraeinstellung braucht einen erweiterten Editor.');
        output.mesh = one(l.mesh ?? 'knot', meshes, 'Dieses 3D-Objekt');
        output.rim = color(l.rim ?? '#ffebcc');
        output.spin = field(l.spin, 'Drehgeschwindigkeit', -360, 360, 25);
      }
    }
    output.keys = readKeys(l.keys ?? [], output);
    return output;
  }
  function read(source) {
    if (typeof source === 'string') {
      check(new TextEncoder().encode(source).length <= maxBytes, 'Die Projektdatei ist grösser als 1 MB.');
      try { source = JSON.parse(source); }
      catch { throw new Error('Die Datei enthält kein gültiges JSON.'); }
    }
    const data = object(source, 'Projekt');
    check(data.schema === schema, 'Öffne eine .kme.json-Szene. Workflow-Dateien gehören in den Creative Director.');
    check(data.media == null || Object.keys(object(data.media, 'Medien')).length === 0,
      'Szenen mit verknüpften Medien brauchen einen erweiterten Editor.');
    const fps = one(data.fps, [30, 60], 'Diese Bildrate');
    const s = object(data.stage, 'Bühne');
    check(sizes.has(s.format), 'Erlaubte Formate sind 16:9, 1:1 und 9:16.');
    check((s.resolution ?? 'hd') === 'hd', 'Öffne eine HD-Kopie der Szene. Diese Datei bleibt unverändert.');
    const stage = {
      format: s.format, background: color(s.background),
      quality: one(s.quality ?? 'standard', ['standard', 'draft', 'high'], 'Qualitätsstufe'),
      duration: s.duration === 'auto' ? 'auto' : point(field(s.duration, 'Filmlänge', 1, 180), fps)
    };
    check(Array.isArray(data.layers) && data.layers.length >= 1 && data.layers.length <= 60, 'Erwartet werden 1 bis 60 Ebenen.');
    const layers = data.layers.map(l => layerFrom(l, fps));
    check(new Set(layers.map(l => l.id)).size === layers.length, 'Jede Ebene braucht eine eigene ID.');
    return { schema, stage, fps, layers };
  }
  function describe(doc) {
    const [width, height] = sizes.get(doc.stage.format);
    const { fps } = doc;
    const seconds = doc.stage.duration === 'auto'
      ? Math.max(...doc.layers.map(l => l.start + l.duration)) : doc.stage.duration;
    const frames = Math.round(seconds * fps);
    return { width, height, fps, frames, duration: frames / fps };
  }
  function ease(t, curve) {
    switch (curve) {
      case 'hold': return 0;
      case 'ease-in': return t * t * t;
      case 'ease-out': return 1 - (1-t) ** 3;
      case 'ease-in-out': return t < 0.5 ? 4*t*t*t : 1 - 4*(1-t) ** 3;
      default: return t;
    }
  }
  function sample(layer, time) {
    const result = { ...layer };
    for (const name of Object.keys(layer.type === 'mesh' ? ranges : box)) {
      let before, after;
      for (const k of layer.keys) {
        if (!Object.hasOwn(k, name)) continue;
        if (k.at > time) { after = k; break; }
        before = k;
      }
      if (!before && !after) continue;
      if (before && after) {
        const t = ease((time - before.at) / (after.at - before.at), before.ease);
        result[name] = before[name] * (1-t) + after[name] * t;
      } else result[name] = (before ?? after)[name];
    }
    return result;
  }
  return { schema, sizes, meshes, transitions, kinetics, curves, maxBytes, ranges,
    read, layerFrom, describe, sample, point, clamp };
})();
if (typeof module !== 'undefined') module.exports = Motion;
