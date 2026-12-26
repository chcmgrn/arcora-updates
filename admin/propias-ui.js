// ARCORA - formulario "Mis torrents" (2026-12-26). El mismo en Admin de la PC y en la administracion en linea.
// mount(caja, { save(item) -> Promise<'' | error>, remove(id, h) -> Promise, cls }) ; devuelve { render(torrents) }
import { parseMagnet, parseTorrent, AUDIO } from './propias-core.js';
const CINEMETA = 'https://v3-cinemeta.strem.io';
const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text) n.textContent = text; return n; };

export function mount(box, { save, remove, cls = '' }) {
  let item = null, src = null, seq = 0;
  const input = (ph, type) => { const i = el('input'); i.type = type || 'text'; i.placeholder = ph; i.setAttribute('aria-label', ph); i.autocomplete = 'off'; return i; };
  const button = (text, fn) => { const b = el('button', cls, text); b.type = 'button'; b.addEventListener('click', fn); return b; };
  const step = (t, ...kids) => { const d = el('div', 'pro-step'); d.append(el('b', 'pro-n', t), ...kids); return d; };

  const q = input('Película o serie, ej. Harry Potter'), find = button('Buscar', search), results = el('div', 'pro-res');
  const season = input('Temporada', 'number'), episode = input('Episodio', 'number'), eps = el('div', 'pro-row');
  season.min = 0; episode.min = 1; eps.append(season, episode); eps.hidden = true;
  const magnet = input('Pega aquí el enlace magnet:'), file = input('Archivo .torrent', 'file'), srcInfo = el('div', 'pro-info');
  file.accept = '.torrent,application/x-bittorrent';
  const audio = el('select'); audio.setAttribute('aria-label', 'Audio');
  for (const k of Object.keys(AUDIO)) { const o = el('option', '', AUDIO[k]); o.value = k; audio.append(o); }
  const add = button('AGREGAR COMO PRIMERA OPCIÓN', submit), msg = el('div', 'pro-msg'), list = el('div', 'pro-list');
  add.classList.add('main'); msg.setAttribute('role', 'status');
  const row = el('div', 'pro-row'); row.append(q, find);
  box.replaceChildren(step('1. Título', row, results, eps), step('2. Torrent', magnet, el('div', 'pro-info', 'o sube el archivo .torrent (necesario para temporadas completas)'), file, srcInfo),
    step('3. Audio que trae', audio), add, msg, el('b', 'pro-n', 'Agregados'), list);

  q.addEventListener('keydown', (e) => { if (e.key === 'Enter') search(); });
  async function search() {
    const text = q.value.trim(), mine = ++seq;
    if (!text) return;
    results.textContent = 'Buscando…'; item = null; eps.hidden = true;
    const ask = (type) => fetch(CINEMETA + '/catalog/' + type + '/top/search=' + encodeURIComponent(text) + '.json').then((r) => r.json()).then((d) => (d.metas || []).slice(0, 6).map((m) => ({ id: m.imdb_id || m.id, type, name: m.name, year: m.releaseInfo || '' })));
    const got = await Promise.allSettled([ask('movie'), ask('series')]);
    if (mine !== seq) return;
    const all = got.flatMap((r) => (r.status === 'fulfilled' ? r.value : [])).filter((m) => /^tt\d+$/.test(m.id));
    if (!all.length) { results.textContent = got.every((r) => r.status === 'rejected') ? 'No se pudo buscar. Revisa tu internet.' : 'No encontré ese título.'; return; }
    results.replaceChildren(...all.map((m) => { const b = button(m.name + (m.year ? ' (' + m.year + ')' : '') + (m.type === 'series' ? ' · SERIE' : ''), () => {
      item = m; for (const x of results.children) x.setAttribute('aria-pressed', x === b ? 'true' : 'false'); eps.hidden = m.type !== 'series' || packed(); }); return b; }));
  }
  const packed = () => !!src && Object.keys(src.eps).length > 1;
  function show(fn) {
    try { src = fn(); } catch (e) { src = null; srcInfo.textContent = '⚠ ' + e.message; return; }
    const n = Object.keys(src.eps).length;
    srcInfo.textContent = '✓ ' + (src.n || src.h) + (src.size ? ' · ' + (src.size / 1073741824).toFixed(2) + ' GB' : '') + (n > 1 ? ' · ' + n + ' episodios detectados' : '');
    if (/latino|\blat\b/i.test(src.n)) audio.value = /dual|multi/i.test(src.n) ? 'dual' : 'lat';
    if (n === 1) { const [s, e] = Object.keys(src.eps)[0].split(':'); season.value = s; episode.value = e; }
    eps.hidden = !item || item.type !== 'series' || packed();
  }
  magnet.addEventListener('input', () => { if (!magnet.value.trim()) { src = null; srcInfo.textContent = ''; return; } file.value = ''; show(() => parseMagnet(magnet.value)); });
  file.addEventListener('change', async () => {
    const f = file.files[0]; if (!f) return;
    magnet.value = '';
    if (f.size > 20e6) { src = null; srcInfo.textContent = '⚠ Ese archivo es demasiado grande para ser un .torrent.'; return; }
    const u8 = new Uint8Array(await f.arrayBuffer()); show(() => parseTorrent(u8));
  });
  async function submit() {
    if (!item) { msg.textContent = 'Busca el título y tócalo para elegirlo.'; return; }
    if (!src) { msg.textContent = 'Pega el magnet o elige el archivo .torrent.'; return; }
    const o = { id: item.id, h: src.h, n: src.n, a: audio.value, tr: src.tr, title: item.name + (item.year ? ' (' + item.year + ')' : '') };
    if (src.size) o.gb = Math.round(src.size / 1073741824 * 100) / 100;
    if (item.type === 'series') {
      if (packed()) o.k = src.eps;
      else {
        const s = parseInt(season.value, 10), e = parseInt(episode.value, 10);
        if (!(s >= 0) || !(e >= 1)) { msg.textContent = 'Escribe la temporada y el episodio.'; return; }
        o.id += ':' + s + ':' + e;
      }
    }
    add.disabled = true; msg.textContent = 'Guardando…';
    try {
      const err = await save(o);
      msg.textContent = err ? '⚠ ' + err : '✓ Agregado. La PC lo usa ya; las TV y celulares lo reciben en unos minutos.';
      if (!err) { magnet.value = ''; file.value = ''; src = null; srcInfo.textContent = ''; }
    } catch (e) { msg.textContent = '⚠ ' + e.message; }
    add.disabled = false;
  }
  function render(torrents) {
    const rows = [];
    for (const [id, arr] of Object.entries(torrents || {})) for (const x of arr) rows.push({ id, x });
    rows.sort((a, b) => (b.x.t || 0) - (a.x.t || 0));
    list.replaceChildren(...rows.map(({ id, x }) => {
      const m = /:(\d+):(\d+)$/.exec(id), d = el('div', 'dev');
      const where = m ? ' · T' + m[1] + ' E' + m[2] : x.k ? ' · ' + Object.keys(x.k).length + ' episodios' : '';
      d.append(el('b', '', (x.title || id) + where), el('div', 'pro-info', AUDIO[x.a] + (x.gb ? ' · ' + x.gb + ' GB' : '') + ' · ' + (x.n || x.h)),
        button('Quitar', () => { if (confirm('¿Quitar este torrent de ' + (x.title || id) + '?')) remove(id, x.h); }));
      return d;
    }));
    if (!rows.length) list.textContent = 'Todavía no has agregado ninguno.';
  }
  return { render };
}
