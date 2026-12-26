// ARCORA - formulario "Mis videos" (2026-12-26). El mismo en Admin de la PC y en la administracion en linea.
// mount(caja, { save(o) -> Promise<'' | error>, remove(h) -> Promise, cls }) ; devuelve { render(links) }
import { parseLink, misVideos } from './propias-core.js';
const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text) n.textContent = text; return n; };

export function mount(box, { save, remove, cls = '' }) {
  const input = (ph) => { const i = el('input'); i.type = 'text'; i.placeholder = ph; i.setAttribute('aria-label', ph); i.autocomplete = 'off'; return i; };
  const button = (text, fn) => { const b = el('button', cls, text); b.type = 'button'; b.addEventListener('click', fn); return b; };
  const step = (t, ...kids) => { const d = el('div', 'pro-step'); d.append(el('b', 'pro-n', t), ...kids); return d; };
  const link = input('Pega aquí el enlace'), title = input('Título, ej. Boda de Ana'), img = input('https://…'), info = el('div', 'pro-info');
  const add = button('AGREGAR A MIS VIDEOS', submit), msg = el('div', 'pro-msg'), list = el('div', 'pro-list');
  title.maxLength = 120; add.classList.add('main'); msg.setAttribute('role', 'status');
  box.replaceChildren(step('1. Enlace del video', link, info), step('2. Título', title),
    step('3. Imagen (opcional)', img, el('div', 'pro-info', 'Si la dejas vacía, con Google Drive la miniatura sale sola. Con un enlace directo sale si lo agregas desde Admin en la PC.')), add, msg, el('b', 'pro-n', 'Agregados'), list);
  let src = null;
  link.addEventListener('input', () => {
    src = null; info.textContent = '';
    if (!link.value.trim()) return;
    try { src = parseLink(link.value); info.textContent = '✓ ' + src.n; } catch (e) { info.textContent = '⚠ ' + e.message; }
  });
  async function submit() {
    if (!src) { msg.textContent = 'Pega un enlace válido.'; return; }
    if (!title.value.trim()) { msg.textContent = 'Escribe el título.'; return; }
    if (img.value.trim() && !/^https:\/\/\S+$/.test(img.value.trim())) { msg.textContent = 'La imagen tiene que ser un enlace https.'; return; }
    add.disabled = true; msg.textContent = 'Revisando y guardando…';
    try {
      const err = await save({ h: src.h, u: src.u, n: src.n, title: title.value.trim(), img: img.value.trim() });
      msg.textContent = err ? '⚠ ' + err : '✓ Agregado. Las TV y celulares lo reciben en unos minutos.';
      if (!err) { link.value = title.value = img.value = ''; src = null; info.textContent = ''; }
    } catch (e) { msg.textContent = '⚠ ' + e.message; }
    add.disabled = false;
  }
  function render(links) {
    const extra = {}; (links || []).forEach((x) => { extra[x.h] = x; });
    const rows = misVideos(links);
    list.replaceChildren(...rows.map((v) => {
      const d = el('div', 'dev vid-row'), pic = el('img', 'vid-pic'), t = el('div'), x = extra[v.hash];
      pic.alt = ''; pic.referrerPolicy = 'no-referrer'; pic.onerror = () => { pic.style.visibility = 'hidden'; };
      if (v.img) pic.src = v.img; else pic.style.visibility = 'hidden';
      t.append(el('b', '', v.name), el('div', 'pro-info', (x.gb ? x.gb + ' GB · ' : '') + (x.n || '')), button('Quitar', () => { if (confirm('¿Quitar "' + v.name + '" de Mis videos? El archivo original no se borra.')) remove(v.hash); }));
      d.append(pic, t);
      return d;
    }));
    if (!rows.length) list.textContent = 'Todavía no has agregado ninguno.';
  }
  return { render };
}
