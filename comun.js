// Utilidades compartidas por coordinación y conductor.
const $ = s => document.querySelector(s);
const $$ = s => [...document.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const ICONOS = {
  hoy: '<circle cx="5" cy="19" r="2"/><path d="M5 17V9a4 4 0 0 1 8 0v6a3 3 0 0 0 6 0v-4"/><circle cx="19" cy="7" r="3"/>',
  viajes: '<rect x="2" y="7" width="20" height="11" rx="1"/><path d="M7 7v11M12 7v11M17 7v11"/>',
  historial: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  conductores: '<circle cx="12" cy="8" r="4"/><path d="M4 21c1-5 4-7 8-7s7 2 8 7"/>',
  informes: '<path d="M6 3h8l4 4v14H6zM9 12h6M9 16h6"/>',
  act: '<path d="M20 11a8 8 0 1 0-2 6M20 5v6h-6"/>',
  baja: '<path d="M12 4v11m-5-5 5 5 5-5M5 20h14"/>',
  pin: '<path d="M12 21c-3-5-7-7-7-11a7 7 0 0 1 14 0c0 4-4 6-7 11Z"/><circle cx="12" cy="10" r="2.5"/>',
  I: '<path d="M8 5v14l11-7z"/>',
  L: '<path d="M4 12h12m-5-5 5 5-5 5M20 5v14"/>',
  S: '<path d="M4 5v14M8 12h12m-5-5 5 5-5 5"/>',
  F: '<rect x="6" y="6" width="12" height="12" rx="1"/>',
};
document.body.insertAdjacentHTML('afterbegin', '<svg width="0" height="0" style="position:absolute" aria-hidden="true">' +
  Object.entries(ICONOS).map(([k, v]) => `<symbol id="i-${k}" viewBox="0 0 24 24">${v}</symbol>`).join('') + '</svg>');
const icono = k => `<svg class="i" aria-hidden="true"><use href="#i-${k}"/></svg>`;

const TIPOS = { I: 'Inicio jornada', L: 'Llegada a parada', S: 'Salida de parada', F: 'Fin jornada' };
const LETRA = Object.fromEntries(Object.entries(TIPOS).map(([k, v]) => [v, k]));
const ESTADOS = { ruta: 'En ruta', parada: 'En parada', fin: 'Finalizado', sin: 'Sin iniciar' };

const duracion = m => `${Math.floor(m / 60)} h ${m % 60} min`;
const pesos = v => '$ ' + Number(v).toLocaleString('es-CO');
const contenedorBonito = c => `${c.slice(0, 4)} ${c.slice(4, 10)} ${c.slice(10)}`;

// Fechas 'yyyy-MM-dd' que entrega el servidor (hora de Colombia).
const aFecha = f => new Date(f + 'T12:00:00');
const deFecha = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const sumarDias = (f, n) => { const d = aFecha(f); d.setDate(d.getDate() + n); return deFecha(d); };
const fechaLarga = f => { const t = aFecha(f).toLocaleDateString('es-CO', { weekday: 'long', day: 'numeric', month: 'long' }).replace(',', ''); return t[0].toUpperCase() + t.slice(1); };
const fechaCorta = (f, hoy) => f === hoy ? 'Hoy' : f === sumarDias(hoy, -1) ? 'Ayer' : aFecha(f).toLocaleDateString('es-CO', { day: 'numeric', month: 'short' });

// Minuto absoluto de un registro { fecha, hora }: permite cruzar la medianoche.
const minutoDe = r => Date.parse(`${r.fecha}T${r.hora}:00Z`) / 60000;
const cuando = (r, hoy) => r.fecha === hoy ? r.hora : `${fechaCorta(r.fecha, hoy).toLowerCase()} ${r.hora}`;

// Resume los turnos actuales de un conductor. "ahora" es { fecha, hora }.
// m suma lo trabajado; largo va del primer registro al último (o a ahora).
function resumirJornada(registros, ahora) {
  const e = registros.slice().sort((a, b) => minutoDe(a) - minutoDe(b)).map(r => ({ ...r, t: LETRA[r.tipo] }));
  const u = e.at(-1);
  const s = !u ? 'sin' : u.t === 'F' ? 'fin' : u.t === 'L' ? 'parada' : 'ruta';
  const final = u && minutoDe(s === 'fin' ? u : ahora);
  let m = 0;
  for (const t of new Set(e.map(r => r.turno))) {
    const suyos = e.filter(r => r.turno === t);
    m += Math.max(0, (suyos.at(-1) === u ? final : minutoDe(suyos.at(-1))) - minutoDe(suyos[0]));
  }
  return { e, s, m, largo: u ? Math.max(0, final - minutoDe(e[0])) : 0 };
}

const pasos = (e, hoy) => e.map(r => `<li class="${r.t}"><b class="num">${esc(cuando(r, hoy))}</b> ${esc(r.tipo)}<p>${esc(r.lugar)}</p>${r.lat === '' ? '<p class="falta">Sin ubicación GPS</p>' : ''}</li>`).join('');

// Error con mensaje ya listo para mostrarle a la persona.
class ErrorRutix extends Error {
  constructor(mensaje, datos = {}) { super(mensaje); this.datos = datos; }
}

// text/plain evita la consulta previa CORS, que Apps Script no responde.
async function api(accion, cuerpo) {
  if (!API_URL) throw new ErrorRutix('Rutix todavía no está conectado. Falta la dirección del servidor en config.js.');
  let r;
  try {
    const res = await fetch(API_URL, { method: 'POST', headers: { 'Content-Type': 'text/plain' }, body: JSON.stringify({ accion, ...cuerpo }) });
    r = await res.json();
  } catch {
    throw new ErrorRutix('No hay conexión con Rutix. Revisa tu internet e intenta de nuevo.');
  }
  if (!r.ok) throw new ErrorRutix(r.error || 'No se pudo completar la acción.', r);
  return r;
}

const guardado = {
  leer(k, zona = localStorage) { try { return zona.getItem(k); } catch { return null; } },
  poner(k, v, zona = localStorage) { try { v === null ? zona.removeItem(k) : zona.setItem(k, v); } catch { /* sin almacenamiento */ } },
};
const nuevoId = () => [...crypto.getRandomValues(new Uint8Array(16))].map(b => b.toString(16).padStart(2, '0')).join('');

let relojAviso;
function avisa(texto) {
  const e = $('#toast');
  e.textContent = texto; e.hidden = false;
  clearTimeout(relojAviso);
  relojAviso = setTimeout(() => { e.hidden = true; }, 3500);
}
function mostrarError(sel, texto) { const e = $(sel); e.textContent = texto || ''; e.hidden = !texto; }
function marcar(grupo, valor) { [...grupo.children].forEach(b => b.setAttribute('aria-pressed', b.dataset.s === valor)); }

// Bloquea el botón mientras la acción está en curso, para no enviarla dos veces.
async function ocupado(boton, texto, tarea) {
  const antes = boton.innerHTML;
  boton.disabled = true; boton.textContent = texto;
  try { return await tarea(); } finally { boton.disabled = false; boton.innerHTML = antes; }
}

async function copiar(texto, aviso) {
  try { await navigator.clipboard.writeText(texto); avisa(aviso); } catch { avisa('El navegador no permitió copiar. Intenta de nuevo.'); }
}

// Ventana con campos opcionales. "enviar" puede lanzar un error: se muestra
// dentro de la ventana y no se pierde lo escrito. Resuelve true o false.
function ventana({ titulo, texto = '', campos = [], ok, enviar }) {
  const d = $('#dlg');
  d.innerHTML = `<form><h2>${esc(titulo)}</h2>${texto ? `<p>${esc(texto)}</p>` : ''}${campos.map(c => c.tipo === 'check'
    ? `<div class="marcas"><label><input type="checkbox" id="d-${c.id}" ${c.valor ? 'checked' : ''}>${esc(c.rotulo)}</label></div>`
    : `<div><label for="d-${c.id}">${esc(c.rotulo)}</label><input class="campo" id="d-${c.id}" maxlength="${c.max || 80}" value="${esc(c.valor || '')}" autocomplete="off" required></div>`).join('')}
    <p class="error" id="d-error" role="alert" hidden></p><div class="fila"><button type="button" class="btn" id="d-no">Cancelar</button><button class="btn pri" id="d-si">${esc(ok)}</button></div></form>`;
  return new Promise(resolver => {
    let hecho = false;
    d.onclose = () => resolver(hecho);
    $('#d-no').onclick = () => d.close();
    d.querySelector('form').onsubmit = async ev => {
      ev.preventDefault();
      const v = Object.fromEntries(campos.map(c => [c.id, c.tipo === 'check' ? $('#d-' + c.id).checked : $('#d-' + c.id).value.trim()]));
      try {
        if (enviar) await ocupado($('#d-si'), 'Guardando', () => enviar(v));
        hecho = true; d.close();
      } catch (e) { mostrarError('#d-error', e.message); }
    };
    d.showModal();
  });
}
