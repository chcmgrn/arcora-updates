// Administracion de usuarios desde cualquier navegador: lee y guarda access.json en el repositorio privado de GitHub.
// La pagina es publica y no trae datos: sin la clave de acceso no muestra ni cambia nada.
import { readState, listDevices, setDevice, removeDevice, addTorrent, removeTorrent, addLink, removeLink, normCode, ALPH, CODE_ERROR } from './access-core.js';
import { mount } from './propias-ui.js?v=2';
import { mount as mountVideos } from './videos-ui.js';

const API = 'https://api.github.com/repos/chcmgrn/arcora-admin/contents/access.json';
const KEY = 'arcora_admin_token';
const $ = (id) => document.getElementById(id);
let token = localStorage.getItem(KEY) || '', data = null, sha = '', busy = false, watch = 0;

const say = (t) => { $('msg').textContent = t || ''; };
const toB64 = (s) => btoa(String.fromCharCode(...new TextEncoder().encode(s)));
const fromB64 = (s) => new TextDecoder().decode(Uint8Array.from(atob(s.replace(/\s/g, '')), (c) => c.charCodeAt(0)));

async function api(method, body) {
  const r = await fetch(API + (method === 'GET' ? '?ref=main&x=' + Date.now() : ''), { method, cache: 'no-store',
    headers: { Authorization: 'Bearer ' + token, Accept: 'application/vnd.github+json' }, body: body && JSON.stringify(body) });
  if (r.ok) return r.json();
  const e = new Error(r.status === 401 ? 'La clave no es válida o ya venció.'
    : r.status === 403 || r.status === 404 ? 'La clave no tiene permiso sobre la lista (arcora-admin, Contents: Read and write).'
      : 'GitHub respondió ' + r.status + '.');
  e.status = r.status;
  throw e;
}
async function load() {
  const f = await api('GET');
  data = readState(JSON.parse(fromB64(f.content))); sha = f.sha;
  render();
}
async function published() {
  try { const r = await fetch('../tv-update/access.json?x=' + Date.now(), { cache: 'no-store' }); return r.ok ? await r.json() : null; } catch (e) { return null; }
}
// espera a que GitHub firme y publique el cambio
async function follow(since) {
  const mine = ++watch;
  for (let i = 0; i < 48; i++) {
    await new Promise((res) => setTimeout(res, 5000));
    const p = await published();
    if (mine !== watch) return;
    if (p && p.src === 'nube' && p.issued > since) { $('warn').hidden = true; return say('✓ Publicado. Las apps lo leen en 1 a 10 minutos.'); }
  }
  say('⚠ Se guardó, pero todavía no se publica. Revisa la pestaña Actions de arcora-admin en GitHub.');
}
async function change(apply) {
  if (busy) return false;
  busy = true; lock(); say('Guardando…');
  try {
    const before = await published();
    for (let i = 0; ; i++) {
      await load();
      const next = structuredClone(data), err = apply(next);
      if (err) { say(err); return false; }
      try { const r = await api('PUT', { message: 'Lista de usuarios (web)', content: toB64(JSON.stringify(next, null, 1)), sha, branch: 'main' }); data = next; sha = r.content.sha; break; }
      catch (e) { if (i >= 1 || (e.status !== 409 && e.status !== 422)) throw e; }
    }
    say('Guardado. Publicando… (1 a 2 minutos)');
    follow((before && before.issued) || 0);
    return true;
  } catch (e) { say('⚠ ' + e.message); return false; }
  finally { busy = false; render(); lock(); }
}
const lock = () => { for (const b of document.querySelectorAll('#app button')) b.disabled = busy; };

const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text) n.textContent = text; return n; };
const date = (ms) => new Date(ms).toLocaleDateString('es-MX', { day: 'numeric', month: 'short', year: 'numeric' });
// buscar sin fijarse en acentos ni mayusculas
const plain = (t) => t.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
const LABEL = { blocked: 'BLOQUEADA', owner: 'ADMIN · SIN VENCIMIENTO', expired: 'VENCIDA', trial: 'PRUEBA', active: 'ACTIVA' };
function render() {
  if (!data) return;
  pro.render(data.torrents); vid.render(data.links);
  const q = plain($('find').value.trim());
  const all = listDevices(data);
  const items = all.filter((d) => !q || plain(d.name + ' ' + d.code).includes(q));
  $('list').replaceChildren(...items.map((d) => {
    const s = d.status, box = el('div', 'dev'), top = el('div', 'top');
    const cls = s === 'expired' || s === 'blocked' ? 'bad' : s === 'owner' ? '' : d.daysLeft !== null && d.daysLeft <= 7 ? 'soon' : 'ok';
    top.append(el('b', '', d.code), el('span', '', d.name || '(sin nombre)'), el('i', 'badge ' + cls, LABEL[s] || s));
    box.append(top);
    if (d.until && s !== 'owner') {
      let info = s === 'expired' ? 'Venció el ' + date(d.until) : 'Vence el ' + date(d.until) + ' · ' + (d.daysLeft <= 1 ? 'mañana' : 'en ' + d.daysLeft + ' días');
      if (d.renewals) info += ' · renovada ' + d.renewals + (d.renewals > 1 ? ' veces' : ' vez');
      box.append(el('div', 'info', info));
    }
    const btns = el('div', 'btns');
    const btn = (text, fn) => { const b = el('button', '', text); b.type = 'button'; b.addEventListener('click', fn); btns.append(b); };
    const set = (o) => () => change((st) => setDevice(st, Object.assign({ code: d.code }, o)));
    if (!d.owner) btn('Renovar 1 mes', set({ action: 'renew' }));
    if (d.canUndo) btn('Deshacer', set({ action: 'undo' }));
    if (s === 'blocked') btn('Desbloquear', set({ state: 'allowed' })); else btn('Bloquear', () => { if (confirm('¿Bloquear ' + (d.name || d.code) + '?')) set({ state: 'blocked' })(); });
    btn('Quitar', () => { if (confirm('¿Quitar ' + (d.name || d.code) + ' de la lista?')) change((st) => removeDevice(st, d.code)); });
    box.append(btns);
    return box;
  }));
  if (!items.length) $('list').append(el('p', 'info', all.length ? 'Nada coincide con la búsqueda.' : 'Todavía no hay aparatos en la lista.'));
  lock();
}
const pro = mount($('pro'), {
  save: async (o) => ((await change((st) => addTorrent(st, o))) ? '' : 'No se guardó. ' + $('msg').textContent),
  remove: (id, h) => change((st) => removeTorrent(st, id, h)),
});
const vid = mountVideos($('vid'), {
  save: async (o) => ((await change((st) => addLink(st, o))) ? '' : 'No se guardó. ' + $('msg').textContent),
  remove: (h) => change((st) => removeLink(st, h)),
});
const VIEWS = { goUsers: 'users', goPro: 'pro', goVid: 'vid' };
for (const b of Object.keys(VIEWS)) $(b).addEventListener('click', () => { for (const [k, v] of Object.entries(VIEWS)) { $(v).hidden = k !== b; $(k).setAttribute('aria-pressed', k === b); } });
async function start() {
  say('');
  $('login').hidden = !!token; $('app').hidden = $('out').hidden = !token;
  if (!token) return;
  say('Cargando…');
  try {
    await load(); say('');
    const p = await published();
    $('warn').hidden = !!(p && p.src === 'nube');
    $('warn').textContent = 'Falta terminar la preparación en la PC: GitHub todavía no publica esta lista.';
  } catch (e) {
    if (e.status === 401) { token = ''; localStorage.removeItem(KEY); await start(); }
    say('⚠ ' + e.message);
  }
}
$('enter').addEventListener('click', () => { token = $('token').value.trim(); $('token').value = ''; if (token) { localStorage.setItem(KEY, token); start(); } });
$('out').addEventListener('click', () => { token = ''; data = null; watch++; localStorage.removeItem(KEY); $('list').replaceChildren(); start(); });
$('find').addEventListener('input', render);
$('add').addEventListener('click', async () => {
  const code = $('code').value.trim(), name = $('name').value.trim();
  if (!ALPH.test(normCode(code))) return say(CODE_ERROR);
  const o = { code, state: 'allowed' }; if (name) o.name = name;
  if (await change((st) => setDevice(st, o))) { $('code').value = ''; $('name').value = ''; }
});
document.addEventListener('visibilitychange', () => { if (!document.hidden && token && !busy) load().catch(() => {}); });
start();
