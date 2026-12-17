'use strict';

// One H.264 track, constant frame rate, no reordering. Each frame is one
// sample; the track clock is the integer frame rate (no drift at 30/60 fps).
const MotionMovie = (() => {
  const bytes = (...xs) => new Uint8Array(xs);
  const int16 = n => bytes(n>>>8,n);
  const int32 = n => bytes(n>>>24,n>>>16,n>>>8,n);
  const zeros = n => new Uint8Array(n);
  const str = s => new TextEncoder().encode(s);
  const unity = int32(65536);
  const matrix = [unity,zeros(12),unity,zeros(12),int32(0x40000000)];
  const full = (tag, flags, ...contents) => box(tag,int32(flags),...contents);
  function box(tag,...parts) {
    const data = zeros(8 + parts.reduce((sum,p) => sum+p.length,0));
    data.set(int32(data.length));
    data.set(str(tag),4);
    let cursor = 8;
    for (const p of parts) {
      data.set(p,cursor);
      cursor += p.length;
    }
    return data;
  }
  function table(numbers) {
    const data = zeros(4*numbers.length);
    const view = new DataView(data.buffer);
    numbers.forEach((v,i) => view.setUint32(i*4,v));
    return data;
  }
  function mux(film,avcc,samples,sync) {
    const { width,height,fps,frames } = film;
    if (!avcc?.byteLength || frames !== samples.length || sync[0] !== 1) {
      throw new Error('Der Encoder hat keinen vollständigen Film geliefert.');
    }
    const total = samples.reduce((sum,s) => sum+s.length,0);
    if (total >= 0xffff0000) throw new Error('Die MP4 ist zu gross.');
    const ftyp = box('ftyp',str('isom'),int32(512),str('isomiso2avc1mp41'));
    const mvhd = full('mvhd',0,zeros(8),int32(fps),int32(frames),unity,
      int16(256),zeros(10),...matrix,zeros(24),int32(2));
    const tkhd = full('tkhd',7,zeros(8),int32(1),zeros(4),int32(frames),
      zeros(16),...matrix,int32(width*65536),int32(height*65536));
    const mdhd = full('mdhd',0,zeros(8),int32(fps),int32(frames),int16(0x55c4),zeros(2));
    const hdlr = full('hdlr',0,zeros(4),str('vide'),zeros(12),str('Kuble Motion\0'));
    const dinf = box('dinf',full('dref',0,int32(1),full('url ',1)));
    const track = box('avc1',zeros(6),int16(1),zeros(16),int16(width),int16(height),
      int32(72*65536),int32(72*65536),zeros(4),int16(1),zeros(32),int16(24),
      int16(65535),box('avcC',new Uint8Array(avcc)));
    const tables = [
      full('stsd',0,int32(1),track),
      full('stts',0,int32(1),int32(frames),int32(1)),
      full('stss',0,int32(sync.length),table(sync)),
      full('stsc',0,int32(1),int32(1),int32(frames),int32(1)),
      full('stsz',0,int32(0),int32(frames),table(samples.map(s=>s.length)))
    ];
    function header(offset) {
      const stbl = box('stbl',...tables,full('stco',0,int32(1),int32(offset)));
      const minf = box('minf',full('vmhd',1,zeros(8)),dinf,stbl);
      return box('moov',mvhd,box('trak',tkhd,box('mdia',mdhd,hdlr,minf)));
    }
    const moov = header(ftyp.length + header(0).length + 8);
    return new Blob([ftyp,moov,int32(8+total),str('mdat'),...samples],{ type:'video/mp4' });
  }
  async function encode(doc, progress, signal) {
    const film = Motion.describe(doc);
    const { width,height,fps,frames } = film;
    const config = { width,height,framerate:fps,bitrate: fps === 60 ? 14500000 : 9500000,
      latencyMode:'realtime', avc:{ format:'avc' } };
    let supported = false;
    if (globalThis.VideoEncoder && globalThis.VideoFrame) {
      for (const codec of ['avc1.42002A','avc1.4D402A','avc1.64002A']) {
        config.codec = codec;
        try { supported = (await VideoEncoder.isConfigSupported(config)).supported; } catch { /* Next profile. */ }
        if (supported) break;
      }
    }
    if (!supported) throw new Error('Dieser Browser bietet keinen H.264-Export. Nutze aktuelles Chrome oder den lokalen Kommandozeilenexport.');
    let description, failure;
    const chunks = [], sync = [];
    const encoder = new VideoEncoder({
      output(chunk,metadata) {
        if (metadata?.decoderConfig?.description) description = metadata.decoderConfig.description;
        if (Math.abs(chunk.timestamp - Math.round(chunks.length*1e6/fps)) > 1) {
          failure = new Error('Der Encoder hat die Reihenfolge der Bilder verändert.');
          return;
        }
        const encoded = zeros(chunk.byteLength);
        chunk.copyTo(encoded);
        chunks.push(encoded);
        if (chunk.type === 'key') sync.push(chunks.length);
      },
      error(e) { failure = e; }
    });
    const canvas = document.createElement('canvas');
    try {
      encoder.configure(config);
      const yieldUI = () => new Promise(resolve => setTimeout(resolve,0));
      for (let i=0; i<frames; i++) {
        signal?.throwIfAborted();
        if (failure) throw failure;
        MotionRender.draw(canvas,doc,i);
        const frame = new VideoFrame(canvas,{timestamp:Math.round(i*1e6/fps)});
        try { encoder.encode(frame,{keyFrame:i % (fps*2) === 0}); }
        finally { frame.close(); }
        progress?.(i+1,frames);
        if (i%3 === 0) await yieldUI();
        while (encoder.encodeQueueSize > 4 && !failure) {
          signal?.throwIfAborted();
          await yieldUI();
        }
      }
      await encoder.flush();
      signal?.throwIfAborted();
      if (failure) throw failure;
      return mux(film,description,chunks,sync);
    } finally {
      if (encoder.state !== 'closed') encoder.close();
    }
  }
  return { encode, mux };
})();
if (typeof module !== 'undefined') module.exports = MotionMovie;
