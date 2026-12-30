// ARCORA - torrents propios del administrador (2026-12-26). Lo comparten Admin de la PC, la administracion en linea, el servidor
// y las apps de TV/Android. Solo datos: lee un magnet o un .torrent, y convierte lo guardado en fuentes para un titulo.
// Guardado (access.json > torrents): { "tt123" o "tt123:1:2": [{ h, n, a, tr?, gb?, k?, t }] }
//   h = infoHash, n = nombre, a = audio ('lat' | 'dual' | 'sub'), tr = trackers, gb = tamano, k = { "1:2": indice } si trae varios episodios
const VIDEO = /\.(mp4|mkv|avi|mov|webm|m4v|ts)$/i;
export const AUDIO = { lat: 'Latino', dual: 'Latino + original', sub: 'Idioma original' };

// La lista se publica: nunca lleva direcciones de tracker con una clave personal (trackers privados)
export function safeTrackers(list) {
  const out = [];
  for (const u of list || []) {
    const s = String(u || '').trim();
    if (/^(udp|https?|wss):\/\/[a-z0-9.-]+(:\d+)?(\/announce)?\/?$/i.test(s) && out.indexOf(s) < 0) out.push(s);
  }
  return out.slice(0, 12);
}
function base32(s) {
  const A = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'; let bits = 0, v = 0, hex = '';
  for (const c of s.toUpperCase()) { v = (v << 5) | A.indexOf(c); bits += 5; while (bits >= 4) { bits -= 4; hex += ((v >> bits) & 15).toString(16); } v &= (1 << bits) - 1; }
  return hex;
}
export function parseMagnet(text) {
  const t = String(text || '').trim();
  let h = /^[0-9a-f]{40}$/i.test(t) ? t : '';
  if (!h) {
    const m = /[?&]xt=urn:btih:([0-9a-f]{40}|[a-z2-7]{32})(?=&|$)/i.exec(t);
    if (!/^magnet:/i.test(t) || !m) throw new Error('Ese enlace no es un magnet válido.');
    h = m[1].length === 32 ? base32(m[1]) : m[1];
  }
  const q = new URLSearchParams(t.indexOf('?') >= 0 ? t.slice(t.indexOf('?') + 1) : '');
  const xl = parseInt(q.get('xl') || '0', 10);
  return { h: h.toLowerCase(), n: (q.get('dn') || '').slice(0, 200), tr: safeTrackers(q.getAll('tr')), size: xl > 0 ? xl : 0, eps: {} };
}
// sha1 propio: crypto.subtle no existe cuando Admin se abre por http desde otro aparato
export function sha1(u8) {
  const len = u8.length, n = ((len + 8) >> 6) + 1, w = new Uint32Array(n * 16), x = new Uint32Array(80);
  for (let i = 0; i < len; i++) w[i >> 2] |= u8[i] << (24 - (i & 3) * 8);
  w[len >> 2] |= 0x80 << (24 - (len & 3) * 8);
  w[n * 16 - 2] = Math.floor(len / 536870912); w[n * 16 - 1] = (len << 3) >>> 0;
  let a = 0x67452301, b = 0xefcdab89, c = 0x98badcfe, d = 0x10325476, e = 0xc3d2e1f0;
  const rl = (v, s) => (v << s) | (v >>> (32 - s));
  for (let i = 0; i < w.length; i += 16) {
    const o = [a, b, c, d, e];
    for (let j = 0; j < 80; j++) {
      x[j] = j < 16 ? w[i + j] : rl(x[j - 3] ^ x[j - 8] ^ x[j - 14] ^ x[j - 16], 1);
      const f = j < 20 ? ((b & c) | (~b & d)) + 0x5a827999 : j < 40 ? (b ^ c ^ d) + 0x6ed9eba1 : j < 60 ? ((b & c) | (b & d) | (c & d)) + 0x8f1bbcdc : (b ^ c ^ d) + 0xca62c1d6;
      const t = (rl(a, 5) + f + e + x[j]) | 0;
      e = d; d = c; c = rl(b, 30); b = a; a = t;
    }
    a = (a + o[0]) | 0; b = (b + o[1]) | 0; c = (c + o[2]) | 0; d = (d + o[3]) | 0; e = (e + o[4]) | 0;
  }
  return [a, b, c, d, e].map((v) => ('0000000' + (v >>> 0).toString(16)).slice(-8)).join('');
}
// MIS VIDEOS desactivada a peticion del usuario (2026-12-29). Para volver a usarla: true aqui, en access-core.js (raiz, admin-repo) y en mis-videos.js,
// y quitar los hidden/style de sus botones en admin.html y admin-online/web/index.html.
export const VIDEOS_ACTIVA = false;
// ---- MIS VIDEOS (2026-12-26): videos propios por enlace directo o de Google Drive. access.json > links: [{ h, u, title, n, gb?, img?, t }]
// u = "gdrive:<id>[:<resourcekey>]" o la direccion tal cual; h = hash inventado, para que todo lo demas lo trate como un torrent
export function linkUrl(u) {
  const m = /^gdrive:([\w-]+)(?::([\w-]+))?$/.exec(String(u || ''));
  return m ? 'https://drive.usercontent.google.com/download?id=' + m[1] + '&export=download&confirm=t' + (m[2] ? '&resourcekey=' + m[2] : '') : String(u || '');
}
export const linkHash = (u) => sha1(new TextEncoder().encode('arcora-link:' + u));
export function parseLink(text) {
  let x;
  try { x = new URL(String(text || '').trim()); } catch (e) { throw new Error('Ese enlace no es válido.'); }
  if (!/^https?:$/.test(x.protocol)) throw new Error('Ese enlace no es válido.');
  if (x.username || x.password) throw new Error('Ese enlace lleva un usuario o contraseña y la lista es pública. Usa uno sin datos de acceso.');
  const host = x.hostname.toLowerCase();
  let u = '', n = '';
  if (/(^|\.)(drive|docs)\.google\.com$|^drive\.usercontent\.google\.com$/.test(host)) {
    if (/\/folders\//.test(x.pathname)) throw new Error('Ese enlace es de una carpeta. Abre el video y copia su propio enlace.');
    const id = (/\/file\/(?:u\/\d+\/)?d\/([\w-]{10,})/.exec(x.pathname) || [])[1] || (/^[\w-]{10,}$/.exec(x.searchParams.get('id') || '') || [])[0];
    if (!id) throw new Error('No reconozco ese enlace de Google Drive. Usa Compartir > Copiar enlace.');
    const rk = x.searchParams.get('resourcekey') || '';
    u = 'gdrive:' + id + (/^[\w-]+$/.test(rk) ? ':' + rk : ''); n = 'Google Drive';
  } else {
    if (/(^|\.)mediafire\.com$/.test(host)) throw new Error('MediaFire todavía no funciona aquí. Sube el video a Google Drive o usa un enlace directo.');
    if (/^(localhost|127\.|10\.|192\.168\.|169\.254\.|172\.(1[6-9]|2\d|3[01])\.|0\.|\[)/.test(host) || !/\./.test(host)) throw new Error('Ese enlace solo abre dentro de tu red.');
    if (!VIDEO.test(x.pathname)) throw new Error('Tiene que ser un enlace de Google Drive o uno que termine en .mp4, .mkv, etc.');
    x.hash = ''; u = x.href; n = x.pathname.split('/').pop();
    try { n = decodeURIComponent(n); } catch (e) { /* se queda asi */ }
  }
  if (u.length > 1500) throw new Error('Ese enlace es demasiado largo.');
  return { h: linkHash(u), u, n: n.slice(0, 200) };
}
// para la pestana MIS VIDEOS, el mas nuevo primero. La miniatura: la guardada o la que hace Google Drive
export function misVideos(links) {
  return (VIDEOS_ACTIVA && Array.isArray(links) ? links : []).slice().sort((a, b) => (b.t || 0) - (a.t || 0)).map((x) => {
    const d = /^gdrive:([\w-]+)/.exec(x.u);
    return { id: 'mv' + x.h.slice(0, 10), name: x.title, hash: x.h, img: x.img || (d ? 'https://drive.google.com/thumbnail?id=' + d[1] + '&sz=w640' : '') };
  });
}
export const linkOf = (links, hash) => (VIDEOS_ACTIVA && Array.isArray(links) ? links : []).find((x) => x.h === String(hash || '').toLowerCase()) || null;
export function parseTorrent(u8) {
  let p = 0, infoAt = null;
  const dec = new TextDecoder();
  function val(depth) {
    if (depth > 40 || p >= u8.length) throw new Error('x');
    const c = u8[p];
    if (c === 105) { const e = u8.indexOf(101, p); if (e < 0) throw new Error('x'); const v = Number(dec.decode(u8.subarray(p + 1, e))); p = e + 1; return v; }
    if (c === 108) { p++; const l = []; while (u8[p] !== 101) l.push(val(depth + 1)); p++; return l; }
    if (c === 100) {
      p++; const o = new Map();
      while (u8[p] !== 101) { const k = dec.decode(val(depth + 1)), s = p, v = val(depth + 1); if (depth === 0 && k === 'info') infoAt = [s, p]; o.set(k, v); }
      p++; return o;
    }
    const e = u8.indexOf(58, p), n = e < 0 ? NaN : Number(dec.decode(u8.subarray(p, e)));
    if (!(n >= 0) || e + 1 + n > u8.length) throw new Error('x');
    p = e + 1 + n; return u8.subarray(e + 1, p);
  }
  let root, info;
  try { root = val(0); info = root.get('info'); } catch (e) { info = null; }
  if (!info || !infoAt || !(info instanceof Map)) throw new Error('Ese archivo no es un .torrent válido.');
  if (!info.get('pieces')) throw new Error('Ese torrent es solo de formato v2 y ARCORA no lo puede abrir.');
  if (info.get('private') === 1) throw new Error('Ese torrent es de un tracker privado: solo funciona con tu cuenta y publicarlo podría delatarla.');
  const str = (v) => (v ? dec.decode(v) : '');
  const files = info.get('files')
    ? info.get('files').map((f) => ({ name: (f.get('path') || []).map(str).join('/'), size: f.get('length') || 0 }))
    : [{ name: str(info.get('name')), size: info.get('length') || 0 }];
  const video = files.map((f, i) => ({ i, name: f.name, size: f.size })).filter((f) => VIDEO.test(f.name));
  if (!video.length) throw new Error('Ese torrent no trae ningún video.');
  const eps = {}, big = {};
  for (const f of video) {
    const m = /s(\d{1,2})[\s._-]*e(\d{1,3})/i.exec(f.name.split('/').pop()) || /(?:^|\D)(\d{1,2})x(\d{2,3})(?!\d)/i.exec(f.name.split('/').pop());
    if (!m) continue;
    const k = Number(m[1]) + ':' + Number(m[2]);
    if (big[k] === undefined || f.size > big[k]) { big[k] = f.size; eps[k] = f.i; }
  }
  const tiers = [root.get('announce')].concat(...(root.get('announce-list') || [])).map(str);
  return { h: sha1(u8.subarray(infoAt[0], infoAt[1])), n: str(info.get('name')).slice(0, 200), tr: safeTrackers(tiers), size: Math.max(...video.map((f) => f.size)), eps };
}

// fuentes de un titulo (id: tt123 o tt123:1:2), con la forma de Stremio; la mas nueva primero
export function propiasFor(torrents, id) {
  const all = torrents || {}, m = /^(tt\d+)(?::(\d+):(\d+))?$/.exec(String(id || ''));
  if (!m) return [];
  const ep = m[2] ? Number(m[2]) + ':' + Number(m[3]) : '';
  const own = (x) => (Array.isArray(all[x]) ? all[x] : []);
  const list = ep ? own(m[1] + ':' + ep).concat(own(m[1]).filter((x) => x.k && x.k[ep] !== undefined)) : own(m[1]).filter((x) => !x.k);
  return list.slice().sort((a, b) => (b.t || 0) - (a.t || 0)).map((x, i) => {
    const s = { name: 'ARCORA', title: (x.n || 'Torrent propio') + (x.gb ? '\n\u{1F4BE} ' + x.gb + ' GB' : ''), infoHash: x.h, sources: (x.tr || []).map((t) => 'tracker:' + t), behaviorHints: {}, propia: x.a, propiaPos: i };
    if (ep && x.k) s.fileIdx = x.k[ep];
    return s;
  });
}
// las propias primero; si la misma fuente ya venia en la lista, se quita la repetida
export function withPropias(streams, torrents, id) {
  const mine = propiasFor(torrents, id);
  if (!mine.length) return streams;
  const same = {}; mine.forEach((s) => { same[s.infoHash] = 1; });
  return mine.concat((streams || []).filter((s) => !(s && same[String(s.infoHash).toLowerCase()])));
}
