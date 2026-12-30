// ARCORA - reglas de la lista de acceso (2026-12-25). Una sola copia para la PC (access.js), la pagina de administracion
// en linea (admin-online/web) y la firma en GitHub (admin-online/repo/sign.mjs). Sin Node ni navegador: solo datos.

// La primera autorizacion es una PRUEBA de 2 meses; cada RENOVAR suma 1 mes a partir de la fecha de vencimiento (si aun no
// vence) o de hoy (si ya vencio). Las TV del administrador (owner) nunca vencen.
export const TRIAL_MONTHS = 2, RENEW_MONTHS = 1;
export const ALPH = /^[23456789ABCDEFGHJKMNPQRSTUVWXYZ]{5}$/;
export const CODE_ERROR = 'Codigo invalido: son 5 letras o numeros, por ejemplo TV-7K3QX.';
export function addMonths(ms, n) {
  const d = new Date(ms), day = d.getDate();
  d.setDate(1); d.setMonth(d.getMonth() + n);
  const last = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
  d.setDate(Math.min(day, last));
  return d.getTime();
}
// TV-7K3QX, AND-7K3QX, PC-7K3QX o solo 7K3QX (el prefijo se quita solo si sobra: un codigo puede empezar con PC o TV)
export const normCode = (c) => { const s = String(c || '').toUpperCase().replace(/[^0-9A-Z]/g, ''); return s.length > 5 ? s.replace(/^(TV|AND|APP|PC)/, '') : s; };
const kindOf = (c) => (/^\s*(AND|PC)\s*-?\s*[0-9A-Z]{5}\s*$/i.exec(String(c || '')) || [])[1];

export function readState(raw) {
  const st = { pin: (raw && raw.pin) || null, devices: (raw && raw.devices) || {}, torrents: (raw && raw.torrents) || {}, links: (raw && Array.isArray(raw.links) && raw.links) || [] };
  // TVs autorizadas antes de los vencimientos: su prueba de 2 meses cuenta desde que se registraron
  for (const d of Object.values(st.devices)) if (!d.owner && d.state !== 'blocked' && !d.until) { d.since = d.since || d.t || Date.now(); d.until = addMonths(d.since, TRIAL_MONTHS); d.plan = 'trial'; }
  return st;
}
const expired = (d, now) => !d.owner && d.state !== 'blocked' && !!d.until && d.until <= now;
function status(d, now) {
  if (d.state === 'blocked') return 'blocked';
  if (d.owner) return 'owner';
  if (expired(d, now)) return 'expired';
  return d.plan === 'trial' ? 'trial' : 'active';
}
const RANK = { expired: 0, trial: 1, active: 1, blocked: 2, owner: 3 };
export function listDevices(st, now = Date.now()) {
  return Object.entries(st.devices).map(([id, d]) => ({
    code: (d.kind || 'TV') + '-' + id, name: d.name || '', state: d.state, owner: !!d.owner, t: d.t || 0, status: status(d, now),
    since: d.since || 0, until: d.owner ? 0 : d.until || 0,
    daysLeft: d.until && !d.owner ? Math.ceil((d.until - now) / 86400000) : null, renewals: d.renewals || 0,
    canUndo: !!(d.undo && d.undo.at > now - 15 * 60000),
  })).sort((a, b) => (RANK[a.status] - RANK[b.status]) || ((a.until || 9e15) - (b.until || 9e15)) || (b.t - a.t));
}
function renew(d, now) {
  d.undo = { at: now, until: d.until || 0, plan: d.plan || '', state: d.state, renewals: d.renewals || 0 };
  d.until = addMonths(d.until && d.until > now ? d.until : now, RENEW_MONTHS);
  d.plan = 'monthly';
  d.state = 'allowed';
  d.renewals = (d.renewals || 0) + 1;
  d.renewedAt = now;
}
// b = { code, name?, state?, owner?, action?: 'renew' | 'undo' }. Devuelve '' o el mensaje de error (sin cambiar nada).
export function setDevice(st, b, now = Date.now()) {
  const id = normCode(b.code);
  if (!ALPH.test(id)) return CODE_ERROR;
  const isNew = !st.devices[id];
  const d = Object.assign({}, st.devices[id] || { t: now });
  const kind = kindOf(b.code); if (kind) d.kind = kind.toUpperCase();
  if (b.name !== undefined) d.name = String(b.name).slice(0, 60);
  if (b.action === 'renew') renew(d, now);
  else if (b.action === 'undo') {
    if (!(d.undo && d.undo.at > now - 15 * 60000)) return 'Ya no se puede deshacer.';
    d.until = d.undo.until || undefined; d.plan = d.undo.plan || undefined; d.state = d.undo.state; d.renewals = d.undo.renewals; delete d.undo;
  } else if (b.state === 'blocked' || b.state === 'allowed') {
    // desbloquear una TV ya vencida = renovarla (si no, se quedaria bloqueada por la fecha)
    if (b.state === 'allowed' && !d.owner && d.until && d.until <= now) renew(d, now); else d.state = b.state;
  }
  if (!d.state) d.state = 'allowed';
  if (b.owner !== undefined) d.owner = !!b.owner;
  // primera vez autorizada (y no es del administrador): prueba de 2 meses
  if (d.state === 'allowed' && !d.owner && !d.until) { d.since = now; d.until = addMonths(d.since, TRIAL_MONTHS); d.plan = 'trial'; }
  if (isNew && !d.since) d.since = now;
  d.t = now;
  st.devices[id] = d;
  return '';
}
export function removeDevice(st, code) { delete st.devices[normCode(code)]; return ''; }
// Torrents propios del administrador (ver public/propias-core.js). o = { id, h, n, a, tr, gb, k, title }
export function addTorrent(st, o, now = Date.now()) {
  const id = String((o && o.id) || ''), h = String((o && o.h) || '').toLowerCase();
  if (!/^tt\d{5,12}(:\d{1,3}:\d{1,4})?$/.test(id) || !/^[0-9a-f]{40}$/.test(h)) return 'Faltan el titulo o el torrent.';
  const x = { h, n: String(o.n || '').slice(0, 200), a: ['lat', 'dual', 'sub'].includes(o.a) ? o.a : 'lat', title: String(o.title || '').slice(0, 120), t: now };
  const tr = (Array.isArray(o.tr) ? o.tr : []).filter((u) => /^(udp|https?|wss):\/\/[a-z0-9.-]+(:\d+)?(\/announce)?\/?$/i.test(u)).slice(0, 12);
  if (tr.length) x.tr = tr;
  if (o.gb > 0) x.gb = Number(o.gb);
  if (o.k && typeof o.k === 'object') {
    x.k = {};
    for (const [e, i] of Object.entries(o.k).slice(0, 2000)) if (/^\d{1,3}:\d{1,4}$/.test(e) && Number.isInteger(i) && i >= 0) x.k[e] = i;
  }
  st.torrents[id] = [x].concat((st.torrents[id] || []).filter((y) => y.h !== h));
  return '';
}
export function removeTorrent(st, id, h) {
  const left = (st.torrents[id] || []).filter((y) => y.h !== String(h).toLowerCase());
  if (left.length) st.torrents[id] = left; else delete st.torrents[id];
  return '';
}
// MIS VIDEOS desactivada (2026-12-29): no se agregan enlaces ni salen en la lista publica; los guardados siguen en access.json.
export const VIDEOS_ACTIVA = false;
// MIS VIDEOS: videos propios por enlace (ver public/propias-core.js). o = { h, u, title, n, gb, img }
export function addLink(st, o, now = Date.now()) {
  if (!VIDEOS_ACTIVA) return 'Mis videos esta desactivada.';
  const h = String((o && o.h) || '').toLowerCase(), u = String((o && o.u) || ''), title = String((o && o.title) || '').trim().slice(0, 120);
  if (!/^[0-9a-f]{40}$/.test(h) || !title) return 'Faltan el titulo o el enlace.';
  if (u.length > 1600 || !/^(gdrive:[\w-]{10,}(:[\w-]+)?|https?:\/\/[^\s@/]+\/\S+)$/i.test(u)) return 'Ese enlace no es valido.';
  const x = { h, u, title, n: String(o.n || '').slice(0, 200), t: now };
  if (o.gb > 0) x.gb = Number(o.gb);
  // imagen de internet o la miniatura chica que saca la PC (la lista la descargan todas las apps: tiene que pesar poco)
  if (/^https:\/\/[^\s"'<>]{4,500}$/.test(o.img || '') || /^data:image\/jpeg;base64,[A-Za-z0-9+/=]{100,9000}$/.test(o.img || '')) x.img = o.img;
  st.links = [x].concat(st.links.filter((y) => y.h !== h)).slice(0, 60);
  return '';
}
export function removeLink(st, h) { st.links = st.links.filter((y) => y.h !== String(h).toLowerCase()); return ''; }
// la lista publica que firman la PC o GitHub: sin nombres ni codigos, solo un resumen de cada codigo y su estado
export function buildPolicy(st, devKey, now = Date.now()) {
  const devices = {};
  // vencida: va como bloqueada ('b') para que tambien la respeten las apps viejas; x = vencida (las nuevas lo dicen asi)
  for (const [id, d] of Object.entries(st.devices)) {
    const exp = expired(d, now);
    devices[devKey(id)] = Object.assign({ s: d.state === 'blocked' || exp ? 'b' : 'a' }, d.owner ? { o: 1 } : d.until ? { u: d.until } : {}, exp ? { x: 1 } : {});
  }
  const pin = st.pin && st.pin.hash ? { salt: st.pin.salt, iter: st.pin.iter, hash: st.pin.hash } : null;
  const p = { v: 1, issued: now, pin, devices, graceDays: 7 };
  if (Object.keys(st.torrents || {}).length) {
    p.torrents = {};
    for (const [id, l] of Object.entries(st.torrents)) p.torrents[id] = l.map(({ title, ...x }) => x); // eslint-disable-line no-unused-vars
  }
  if (VIDEOS_ACTIVA && (st.links || []).length) p.links = st.links.map(({ n, ...x }) => x); // con su nombre: es lo que ensena MIS VIDEOS // eslint-disable-line no-unused-vars
  return p;
}
