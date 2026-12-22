// Pantallas del conductor. Entra con el enlace de su empresa (#c-CODIGO).
const Conductor = (() => {
  const PARTES = { jornada: ['hoy', 'Jornada'], viajes: ['viajes', 'Viajes'], midia: ['historial', 'Mi día'] };
  let codigo = guardado.leer('rutix_codigo') || '';
  let equipo = null, yo = null, dia = null, parte = 'jornada';
  let tipo = null, gps = null, cliente = null, editando = null;
  // Se conserva entre reintentos: si se va la señal, el registro no se duplica.
  let idJornada = nuevoId(), idViaje = nuevoId();
  let dispositivo = guardado.leer('rutix_dispositivo');
  if (!/^[a-f0-9]{32}$/.test(dispositivo || '')) { dispositivo = nuevoId(); guardado.poner('rutix_dispositivo', dispositivo); }

  const pedir = (accion, cuerpo = {}) => api(accion, { codigo, dispositivo, conductorId: yo?.id, ...cuerpo });
  const valorNum = () => Number($('#valor').value.replace(/\D/g, ''));

  async function abrir(nuevo) {
    if (nuevo && nuevo !== codigo) { codigo = nuevo; guardado.poner('rutix_codigo', codigo); guardado.poner('rutix_yo', null); equipo = yo = dia = null; }
    if (!equipo) await cargarEquipo();
  }
  async function cargarEquipo() {
    $('#cElegir').hidden = false; $('#cDentro').hidden = true;
    $('#cReintentar').hidden = true; $('#cGuia').textContent = 'Cargando tu equipo';
    try {
      equipo = await api('empresa', { codigo });
      $('#cEmpresa').textContent = equipo.empresa;
      const antes = equipo.conductores.find(c => c.id === guardado.leer('rutix_yo'));
      if (antes) return entrar(antes);
      pintarEquipo();
    } catch (e) {
      equipo = null;
      $('#elige').textContent = ''; $('#cGuia').textContent = e.message; $('#cReintentar').hidden = false;
    }
  }
  function pintarEquipo() {
    $('#cGuia').textContent = equipo.conductores.length ? 'Toca tu nombre para empezar' : 'Tu empresa todavía no ha agregado conductores.';
    $('#cReintentar').hidden = equipo.conductores.length > 0;
    $('#elige').innerHTML = equipo.conductores.map(c => `<button data-yo="${esc(c.id)}">${esc(c.nombre)}<span class="placa">${esc(c.placa)}</span></button>`).join('');
  }
  function entrar(c) {
    yo = c; dia = null; tipo = null; gps = null;
    guardado.poner('rutix_yo', c.id);
    $('#cElegir').hidden = true; $('#cDentro').hidden = false;
    $('#cNombre').textContent = c.nombre; $('#cNo').textContent = c.nombre; $('#cPlaca').textContent = c.placa;
    limpiarViaje(); pintarGps(); pintarTipos(); pintarDia(); ver('jornada');
    cargarDia();
  }
  function salir() {
    yo = null; guardado.poner('rutix_yo', null);
    $('#lugar').value = '';
    cargarEquipo(); scrollTo(0, 0);
  }
  function ver(p) {
    parte = p;
    $$('[data-c]').forEach(e => { e.hidden = e.dataset.c !== p; });
    $('#cPie').innerHTML = Object.entries(PARTES).map(([k, [i, t]]) => `<button data-p="${k}" class="${k === p ? 'on' : ''}" ${k === p ? 'aria-current="page"' : ''}>${icono(i)}${t}</button>`).join('');
    scrollTo(0, 0);
  }

  async function cargarDia() {
    const quien = yo;
    try {
      const d = await pedir('miDia');
      if (yo !== quien) return;
      dia = d;
      // Propone el paso que sigue según el último registro.
      const u = resumirJornada(d.registros, d).e.at(-1);
      if (!tipo) tipo = TIPOS[{ I: 'L', L: 'S', S: 'L', F: 'I' }[u?.t] || 'I'];
      pintarTipos(); pintarDia();
    } catch (e) { if (yo === quien) { $('#cEstado').textContent = 'Sin conexión'; if (e.datos?.codigoInvalido) { yo = null; cargarEquipo(); } } }
  }
  function pintarDia() {
    const j = dia ? resumirJornada(dia.registros, dia) : { e: [], s: 'sin', m: 0, largo: 0 };
    $('#cInicio').textContent = !dia ? 'Cargando tu día' : j.e.length ? `Inicio ${cuando(j.e[0], dia.fecha)}` : 'Aún no has iniciado';
    $('#cEstado').textContent = j.e.length ? `${ESTADOS[j.s]}, ${duracion(j.m)}` : '';
    // La barra representa 12 horas y se estira si la jornada es más larga.
    const total = Math.max(720, j.largo * 1.1), x = e => (minutoDe(e) - minutoDe(j.e[0])) / total * 100, ancho = Math.max(2, j.largo / total * 100);
    $('#cMini').style.setProperty('--w', (j.e.length ? ancho : 0) + '%');
    $('#cMini').innerHTML = j.e.map(e => `<i style="left:${x(e)}%"></i>`).join('') + '<svg style="--h:#1D4ED8;--p:#fff" aria-hidden="true"><use href="#pin"/></svg>';
    $('#miDia').innerHTML = j.e.length ? pasos(j.e, dia.fecha) : '<p class="sub">Aquí verás lo que registres hoy desde este celular.</p>';
    $('#misViajes').innerHTML = (dia?.viajes || []).slice().reverse().map(v => {
      const x = v.anulado === 'SI', f = v.estado === 'Facturado';
      return `<div style="padding:12px 0;border-bottom:1px solid var(--linea)"><div class="fila" style="justify-content:space-between"><div><b class="num ${x ? 'anulado' : ''}">${esc(contenedorBonito(v.contenedor))}</b><div class="sub">${esc(cuando(v, dia.fecha))}, ${esc(v.cliente)}</div></div><b class="num ${x ? 'anulado' : ''}">${pesos(v.valor)}</b></div>${x ? '<span class="est sin">Anulado</span>' : f ? '<span class="est">Facturado</span>' : `<button class="liga" data-corregir="${esc(v.id)}">Corregir</button> <button class="liga" data-anular="${esc(v.id)}">Anular</button>`}</div>`;
    }).join('') || '<p class="sub">Todavía no has registrado viajes hoy.</p>';
  }

  // ── Jornada ──
  function pintarTipos() {
    $('#tipos').innerHTML = Object.entries(TIPOS).map(([k, t]) => `<button type="button" data-t="${t}" aria-pressed="${t === tipo}">${icono(k)}${t}</button>`).join('');
    $('#confirma').textContent = tipo ? 'Confirmar ' + tipo.toLowerCase() : 'Confirmar registro';
  }
  function pintarGps(error) {
    $('#gTit').textContent = gps ? 'Ubicación lista' : 'Ubicación pendiente';
    $('#gTxt').textContent = gps ? `Precisión de ${gps.precision} metros` : error || 'Captúrala antes de confirmar';
    $('#gBtn').textContent = gps ? 'Repetir' : 'Capturar';
    $('#gBtn').disabled = false;
  }
  function capturar() {
    if (!navigator.geolocation) return pintarGps('Este navegador no permite ubicación.');
    $('#gBtn').disabled = true; $('#gTit').textContent = 'Buscando tu ubicación'; $('#gTxt').textContent = 'Puede tardar unos segundos';
    navigator.geolocation.getCurrentPosition(
      p => { gps = { lat: p.coords.latitude, lng: p.coords.longitude, precision: Math.round(p.coords.accuracy) }; pintarGps(); },
      e => { gps = null; pintarGps({ 1: 'Permite la ubicación en los ajustes del navegador.', 3: 'Tardó demasiado. Intenta de nuevo.' }[e.code] || 'No está disponible ahora. Intenta de nuevo.'); },
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 });
  }
  async function registrar(ev) {
    ev.preventDefault();
    const lugar = $('#lugar').value.trim();
    if (!tipo) return mostrarError('#eJornada', 'Elige qué vas a registrar.');
    if (!lugar) { mostrarError('#eJornada', 'Escribe el lugar o una nota.'); $('#lugar').focus(); return; }
    mostrarError('#eJornada', '');
    if (!gps && !await ventana({ titulo: '¿Registrar sin ubicación?', texto: 'Coordinación verá que este registro no tiene GPS.', ok: 'Registrar así' })) return;
    try {
      const hecho = tipo;
      await ocupado($('#confirma'), 'Guardando', () => pedir('registrar', { id: idJornada, tipo, lugar, ...gps }));
      idJornada = nuevoId(); tipo = null; gps = null; $('#lugar').value = '';
      pintarGps(); pintarTipos(); avisa(hecho + ': registro guardado');
      cargarDia();
    } catch (e) { mostrarError('#eJornada', e.message); }
  }

  // ── Viajes ──
  // Dígito de control ISO 6346: detecta números mal digitados.
  function digitoCorrecto(c) {
    const v = {}; let n = 10;
    for (const l of 'ABCDEFGHIJKLMNOPQRSTUVWXYZ') { if (n % 11 === 0) n++; v[l] = n++; }
    return [...c.slice(0, 10)].reduce((s, x, i) => s + (v[x] ?? +x) * 2 ** i, 0) % 11 % 10 === +c[10];
  }
  function pintarClientes() {
    const lista = equipo.clientes;
    $('#segCli').hidden = !lista.length;
    $('#segCli').innerHTML = lista.map((c, i) => `<button type="button" data-cli="${i}" aria-pressed="${cliente === c}">${esc(c)}</button>`).join('') + `<button type="button" data-cli="otro" aria-pressed="${cliente === 'otro'}">Otro</button>`;
    $('#otro').hidden = lista.length > 0 && cliente !== 'otro';
  }
  function limpiarViaje() {
    editando = null; idViaje = nuevoId(); cliente = equipo.clientes.length ? null : 'otro';
    ['#cont', '#valor', '#otro'].forEach(s => { $(s).value = ''; });
    $('#vTitulo').textContent = 'Nuevo viaje'; $('#guardaViaje').textContent = 'Guardar viaje'; $('#cancelaViaje').hidden = true;
    mostrarError('#eViaje', ''); pintarClientes();
  }
  function corregir(v) {
    limpiarViaje(); editando = v.id;
    $('#cont').value = v.contenedor; $('#valor').value = pesos(v.valor);
    cliente = equipo.clientes.includes(v.cliente) ? v.cliente : 'otro';
    if (cliente === 'otro') $('#otro').value = v.cliente;
    $('#vTitulo').textContent = 'Corregir viaje'; $('#guardaViaje').textContent = 'Guardar cambios'; $('#cancelaViaje').hidden = false;
    pintarClientes(); scrollTo(0, 0); $('#cont').focus();
  }
  async function guardarViaje(ev) {
    ev.preventDefault();
    const contenedor = $('#cont').value.replace(/[\s-]/g, '').toUpperCase(), valor = valorNum();
    const cual = cliente === 'otro' ? $('#otro').value.trim() : cliente;
    const falta = !/^[A-Z]{4}\d{7}$/.test(contenedor) ? 'El contenedor debe tener 4 letras y 7 números.' : !cual ? 'Elige o escribe el cliente.' : !valor ? 'Escribe el valor del viaje.' : '';
    mostrarError('#eViaje', falta);
    if (falta) return;
    if (!digitoCorrecto(contenedor) && !await ventana({ titulo: 'Revisa el contenedor', texto: `El último número de ${contenedorBonito(contenedor)} no coincide con el resto. Puede haber un error al digitarlo.`, ok: 'Está correcto' })) return;
    const datos = { id: editando || idViaje, contenedor, cliente: cual, valor };
    const enviar = extra => ocupado($('#guardaViaje'), 'Guardando', () => pedir(editando ? 'editarViaje' : 'crearViaje', { ...datos, ...extra }));
    try {
      try { await enviar(); }
      catch (e) {
        const d = e.datos?.duplicado;
        if (!d) throw e;
        if (!await ventana({ titulo: 'Contenedor ya registrado', texto: `${d.conductor} lo registró a las ${d.hora}.`, ok: 'Guardar de todas formas' })) return;
        await enviar({ confirmarDuplicado: true });
      }
      avisa(editando ? 'Viaje corregido' : 'Viaje guardado');
      limpiarViaje(); cargarDia();
    } catch (e) { mostrarError('#eViaje', e.message); }
  }
  async function anular(v) {
    if (await ventana({ titulo: '¿Anular este viaje?', texto: `${contenedorBonito(v.contenedor)}, ${v.cliente}. No se puede deshacer.`, ok: 'Anular viaje', enviar: () => pedir('anularViaje', { id: v.id }) })) {
      if (editando === v.id) limpiarViaje();
      avisa('Viaje anulado'); cargarDia();
    }
  }

  function iniciar() {
    $('#cReintentar').onclick = cargarEquipo;
    $('#cambiarCond').onclick = salir;
    $('#gBtn').onclick = capturar;
    $('#fJornada').onsubmit = registrar;
    $('#fViaje').onsubmit = guardarViaje;
    $('#cancelaViaje').onclick = limpiarViaje;
    $('#valor').oninput = e => { const n = e.target.value.replace(/\D/g, '').slice(0, 9); e.target.value = n ? pesos(+n) : ''; };
    $('.cel').addEventListener('click', e => {
      const b = e.target.closest('button'); if (!b) return;
      const d = b.dataset, viaje = id => dia.viajes.find(v => v.id === id);
      if (d.yo) entrar(equipo.conductores.find(c => c.id === d.yo));
      else if (d.p) ver(d.p);
      else if (d.t) { tipo = d.t; pintarTipos(); $(`[data-t="${tipo}"]`).focus(); }
      else if (d.cli) { cliente = d.cli === 'otro' ? 'otro' : equipo.clientes[d.cli]; pintarClientes(); (cliente === 'otro' ? $('#otro') : $(`[data-cli="${d.cli}"]`)).focus(); }
      else if (d.corregir) corregir(viaje(d.corregir));
      else if (d.anular) anular(viaje(d.anular));
    });
    document.addEventListener('visibilitychange', () => { if (!document.hidden && yo && !$('.cel').hidden) cargarDia(); });
  }
  return { iniciar, abrir };
})();
