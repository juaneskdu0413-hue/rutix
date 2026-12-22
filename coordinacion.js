// Panel de coordinación.
const Coordinacion = (() => {
  const SESION = 'rutix_sesion';
  const HORAS_ALERTA = 8;
  const SECCIONES = { hoy: 'Hoy', viajes: 'Viajes', historial: 'Historial', conductores: 'Equipo', informes: 'Informes' };
  let sesion = JSON.parse(guardado.leer(SESION, sessionStorage) || 'null');
  let hoy = null;            // datos del día
  let gente = [];            // conductores con su jornada de hoy
  let filtro = '', elegido = null, estadoViaje = '';
  const rango = { viajes: { p: 'hoy', d: null, n: 0 }, historial: { p: 'hoy', d: null, n: 0 } };
  let vista = 'hoy';

  const pedir = async (accion, cuerpo = {}) => {
    const token = sesion?.token;
    try { return await api(accion, { token, ...cuerpo }); }
    catch (e) {
      if (e.datos?.noAutorizado && sesion?.token === token) { cerrar(); mostrarError('#eAcceso', e.message); }
      throw e;
    }
  };
  const limites = p => {
    const f = hoy.fecha;
    if (p === 'ayer') { const a = sumarDias(f, -1); return { desde: a, hasta: a }; }
    if (p === 'mes') return { desde: f.slice(0, 8) + '01', hasta: f };
    return { desde: p === 'hoy' ? f : sumarDias(f, 1 - p), hasta: f };
  };
  const etiqueta = s => `<span class="est ${s}">${ESTADOS[s]}</span>`;
  const valido = v => v.anulado !== 'SI';
  // El servidor también envía el resto de los turnos que cruzan el período.
  const delPeriodo = (filas, { desde, hasta }, campo = 'fecha') => filas.filter(f => { const d = f[campo] || f.fecha; return d >= desde && d <= hasta; });

  // ── Sesión ──
  async function entrar(ev) {
    ev.preventDefault();
    mostrarError('#eAcceso', '');
    try {
      const r = await ocupado($('#fAcceso .btn.pri'), 'Entrando', () => api('login', { usuario: $('#usuario').value, clave: $('#clave').value.trim() }));
      sesion = { token: r.token, empresa: r.empresa };
      guardado.poner(SESION, JSON.stringify(sesion), sessionStorage);
      $('#clave').value = '';
      location.hash = 'hoy';
      Inicio.dirigir();
    } catch (e) { mostrarError('#eAcceso', e.message); }
  }
  function cerrar() {
    sesion = null; hoy = null; gente = []; elegido = null; filtro = '';
    rango.viajes.d = rango.historial.d = null;
    guardado.poner(SESION, null, sessionStorage);
    ['#tablero', '#ficha', '#avisos', '#tViajes', '#cifras', '#tHist', '#tCond', '#wa'].forEach(s => { $(s).textContent = ''; });
    $('#hoyCuerpo').hidden = true;
    if ($('#dlg').open) $('#dlg').close();
    Inicio.dirigir();
  }

  // ── Carga ──
  async function cargarHoy() {
    try {
      const token = sesion.token;
      const r = await pedir('datos');
      if (sesion?.token !== token) return;
      mostrarError('#eDatos', '');
      hoy = r;
      gente = r.conductores.map(c => ({ ...c, ...resumirJornada(r.registros.filter(x => x.conductorId === c.id && x.actual !== false), r), v: r.viajes.filter(v => v.conductorId === c.id && valido(v) && v.actual !== false) }));
      $('#nEmpresa').textContent = r.empresa;
      pintarHoy(); pintarEquipo(); pintarResumen(); llenarConductores();
      for (const cual of ['viajes', 'historial']) if (rango[cual].p === 'hoy') { rango[cual].d = r; rango[cual].n++; pintar[cual](); }
      else if (vista === cual && !rango[cual].d) cargarRango(cual);
    } catch (e) { mostrarError('#eDatos', e.message); }
  }
  async function cargarRango(cual) {
    const r = rango[cual], turno = ++r.n;
    if (r.p === 'hoy') { r.d = hoy; pintar[cual](); return; }
    r.d = null; pintar[cual]();
    try {
      const d = await pedir('datos', limites(r.p));
      if (turno !== r.n) return; // ya se eligió otro período
      r.d = d; mostrarError('#eDatos', ''); pintar[cual]();
    } catch (e) { if (turno === r.n) mostrarError('#eDatos', e.message); }
  }

  // ── Hoy ──
  const visibles = () => gente.filter(g => g.activo === 'SI' || g.e.length);
  function pintarHoy() {
    const todos = visibles();
    $('#corte').textContent = `${fechaLarga(hoy.fecha)}, actualizado a las ${hoy.hora}`;
    $('#hoyVacio').hidden = todos.length > 0;
    $('#hoyCuerpo').hidden = !todos.length;
    if (!todos.length) return;

    const lista = todos.filter(g => !filtro || g.s === filtro);
    if (!lista.some(g => g.id === elegido)) elegido = (lista.find(g => g.e.length) || lista[0])?.id ?? null;
    const foco = document.activeElement?.dataset?.g;

    $('#filtros').innerHTML = ['', 'ruta', 'parada', 'fin', 'sin'].map(s => `<button data-f="${s}" aria-pressed="${s === filtro}"><b>${todos.filter(g => !s || g.s === s).length}</b>${s ? ESTADOS[s] : 'Conductores'}</button>`).join('');

    // El eje cubre de 5 a 19 h y se amplía si alguien trabaja antes o después.
    // Un turno que empezó ayer queda en horas negativas: -2 son las 22 h de ayer.
    const cero = minutoDe({ fecha: hoy.fecha, hora: '00:00' }), horas = todos.flatMap(g => g.e).concat(hoy).map(e => minutoDe(e) - cero);
    const D = Math.min(5, Math.floor(Math.min(...horas) / 60)), A = Math.max(19, Math.min(24, Math.ceil((Math.max(...horas) + 20) / 60)));
    const pct = e => (minutoDe(e) - cero - D * 60) / ((A - D) * 60) * 100, ya = pct(hoy), salto = A - D > 18 ? 2 : 1;
    let eje = '';
    for (let h = D; h <= A; h++) { const x = (h - D) / (A - D) * 100; if (h % salto === 0 && Math.abs(x - ya) > 5.5) eje += `<span class="num ${(h + 48) % 4 !== 2 ? 'par' : ''}" style="left:${x}%">${(h + 48) % 24}</span>`; }

    $('#tablero').innerHTML = `<div class="eje"><span></span><div>${eje}<span class="ya num" style="left:${ya}%">${esc(hoy.hora)}</span></div></div>` +
      lista.map(g => `<button class="tramo" data-g="${esc(g.id)}" aria-pressed="${g.id === elegido}"><span class="quien"><strong>${esc(g.nombre)}</strong><span class="fila" style="gap:8px"><span class="placa">${esc(g.placa)}</span>${g.e.length ? '' : '<span class="sub">Sin registros</span>'}</span></span><span class="via" style="display:block;--ya:${ya}%">${via(g, pct, ya)}</span></button>`).join('') +
      (lista.length ? '' : '<p class="nota">Nadie está en este estado ahora.</p>') +
      '<p class="nota">Azul intenso: en movimiento. Azul claro: detenido en una parada. El pin marca la situación actual.</p>';
    if (foco) $$('#tablero [data-g]').find(b => b.dataset.g === foco)?.focus({ preventScroll: true });
    pintarFicha();

    const avisos = [
      ...todos.filter(g => g.s === 'sin').map(g => ['No ha iniciado jornada', `${g.nombre}, ${g.placa}`]),
      ...todos.flatMap(g => g.e.filter(e => e.lat === '').map(e => ['Registro sin ubicación', `${g.nombre}, ${e.lugar}, ${cuando(e, hoy.fecha)}`])),
      ...todos.filter(g => g.s !== 'fin' && g.m >= HORAS_ALERTA * 60).map(g => [`Más de ${HORAS_ALERTA} horas en jornada`, `${g.nombre}, ${duracion(g.m)}`]),
    ];
    $('#aviso').hidden = !avisos.length;
    $('#avisos').innerHTML = avisos.map(([a, b]) => `<li><b>${esc(a)}</b>${esc(b)}</li>`).join('');
  }
  function via(g, pct, ya) {
    if (!g.e.length) return '<i class="nada" style="left:0;width:100%"></i>';
    const u = g.e.at(-1), fin = g.s === 'fin';
    let o = g.e.map((e, i) => { const h = g.e[i + 1] ?? (fin ? null : hoy); return h && e.t !== 'F' && (h === hoy || h.turno === e.turno) ? `<i class="${e.t === 'L' ? 'quieto' : ''}" style="left:${pct(e)}%;width:${Math.max(0, pct(h) - pct(e))}%"></i>` : ''; }).join('');
    o += g.e.map(e => `<em class="${e.t}" style="left:${pct(e)}%"></em>`).join('');
    if (!fin) o += `<svg aria-hidden="true" style="left:${ya}%${g.s === 'parada' ? ';--p:#3B82F6' : ''}"><use href="#pin"/></svg>`;
    const final = fin ? pct(u) : ya, inicio = pct(g.e[0]);
    const texto = fin ? `Fin ${u.hora}` : u.t === 'L' ? u.lugar : u.t === 'S' ? `Salió de ${u.lugar}` : u.lugar;
    const corto = texto.length > 34 ? texto.slice(0, 33) + '…' : texto;
    // En tramos cortos la etiqueta va a la derecha, para no tapar la hora de inicio.
    if (final - inicio < 42) return o + `<small class="der corta num" style="left:${inicio}%;transform:none;margin-left:-10px">${esc(g.e[0].hora)}, ${esc(corto)}</small>`;
    return o + `<small class="num" style="left:calc(${inicio}% - 10px)">${esc(g.e[0].hora)}</small><small class="der" style="left:calc(${final}% - ${fin ? -10 : 8}px)">${esc(corto)}</small>`;
  }
  function pintarFicha() {
    const g = gente.find(x => x.id === elegido);
    if (!g) { $('#ficha').textContent = ''; return; }
    const puntos = g.e.filter(e => e.lat !== '').map(e => `${+e.lat},${+e.lng}`);
    $('#ficha').innerHTML = `<div class="fila" style="justify-content:space-between"><h2>${esc(g.nombre)}</h2><span class="placa">${esc(g.placa)}</span></div><div style="margin-top:6px">${etiqueta(g.s)}</div>
      <dl class="datos"><div><dt>Jornada</dt><dd>${g.e.length ? duracion(g.m) : 'Sin iniciar'}</dd></div><div><dt>Paradas</dt><dd>${g.e.filter(e => e.t === 'L').length}</dd></div><div><dt>Viajes</dt><dd>${g.v.length}</dd></div></dl>
      ${g.e.length ? `<ol class="pasos">${pasos(g.e, hoy.fecha)}</ol>` : '<p class="sub">Todavía no hay registros de hoy.</p>'}
      ${puntos.length ? `<a class="btn lleno" style="color:inherit;text-decoration:none" target="_blank" rel="noopener noreferrer" href="https://www.google.com/maps/${puntos.length > 1 ? 'dir/' + puntos.slice(-10).join('/') : 'search/?api=1&query=' + puntos[0]}">${icono('pin')}Ver recorrido en el mapa</a>` : ''}`;
  }

  // ── Viajes e historial ──
  function viajesFiltrados() {
    const q = $('#buscaViaje').value.trim().toLowerCase(), junto = q.replace(/\s/g, '');
    return delPeriodo(rango.viajes.d?.viajes || [], limites(rango.viajes.p)).filter(v => (!estadoViaje || (valido(v) && v.estado === estadoViaje)) &&
      ([v.conductor, v.cliente, v.factura, v.placa].join(' ').toLowerCase().includes(q) || v.contenedor.toLowerCase().includes(junto)))
      .sort((a, b) => (b.fecha + b.hora).localeCompare(a.fecha + a.hora));
  }
  function registrosFiltrados() {
    const t = $('#hTipo').value, q = $('#hQuien').value;
    return delPeriodo(rango.historial.d?.registros || [], limites(rango.historial.p)).filter(r => (!t || r.tipo === t) && (!q || r.conductorId === q))
      .sort((a, b) => (b.fecha + b.hora).localeCompare(a.fecha + a.hora));
  }
  const pintar = {
    viajes() {
      const d = rango.viajes.d;
      if (!d) { $('#cifras').textContent = ''; $('#tViajes').innerHTML = '<tr><td>Cargando viajes</td></tr>'; return; }
      const todos = delPeriodo(d.viajes, limites(rango.viajes.p)), buenos = todos.filter(valido), suma = a => a.reduce((s, v) => s + Number(v.valor), 0);
      $('#cifras').innerHTML = [['Total del período', pesos(suma(buenos))], ['Por facturar', pesos(suma(buenos.filter(v => v.estado !== 'Facturado')))], ['Viajes válidos', buenos.length]].map(([a, b]) => `<div><span>${a}</span><b class="num">${b}</b></div>`).join('');
      $('#tViajes').innerHTML = viajesFiltrados().map(v => {
        const x = valido(v) ? '' : 'anulado';
        const estado = x ? '<span class="est sin">Anulado</span>' : v.estado === 'Facturado' ? `<span class="est">Factura ${esc(v.factura)}</span>` : '<span class="est pend">Por facturar</span>';
        return `<tr><td><b class="num ${x}">${esc(contenedorBonito(v.contenedor))}</b></td><td class="num">${fechaCorta(v.fecha, hoy.fecha)} ${esc(v.hora)}</td><td>${esc(v.conductor)}</td><td>${esc(v.cliente)}</td><td class="d num ${x}">${pesos(v.valor)}</td><td>${estado}</td><td class="d">${!x && v.estado !== 'Facturado' ? `<button class="btn chico" data-factura="${esc(v.id)}">Marcar facturado</button>` : ''}</td></tr>`;
      }).join('') || `<tr><td>${todos.length ? 'No hay viajes con ese filtro.' : 'No hay viajes en este período.'}</td></tr>`;
    },
    historial() {
      if (!rango.historial.d) { $('#hCuenta').textContent = 'Cargando registros'; $('#tHist').textContent = ''; return; }
      const f = registrosFiltrados();
      $('#hCuenta').textContent = f.length === 1 ? '1 registro' : `${f.length} registros`;
      $('#tHist').innerHTML = f.map(r => `<tr><td><b>${esc(r.conductor)}</b></td><td class="num">${fechaCorta(r.fecha, hoy.fecha)} ${esc(r.hora)}</td><td>${esc(r.tipo)}</td><td><span class="placa">${esc(r.placa)}</span></td><td>${esc(r.lugar)}</td><td>${r.lat !== '' ? `<a class="est" target="_blank" rel="noopener noreferrer" href="https://www.google.com/maps/search/?api=1&query=${+r.lat},${+r.lng}">Ver mapa</a>` : '<span class="est pend">Sin GPS</span>'}</td></tr>`).join('') || '<tr><td>No hay registros con esos filtros.</td></tr>';
    },
  };
  async function facturar(id) {
    const v = rango.viajes.d.viajes.find(x => x.id === id);
    const listo = await ventana({ titulo: 'Marcar como facturado', texto: `${contenedorBonito(v.contenedor)}, ${v.cliente}, ${pesos(v.valor)}`, campos: [{ id: 'factura', rotulo: 'Número de factura', max: 40 }], ok: 'Marcar facturado',
      enviar: d => pedir('facturar', { id, factura: d.factura }) });
    if (!listo) return;
    avisa('Viaje marcado como facturado');
    await cargarHoy();
    if (rango.viajes.p !== 'hoy') cargarRango('viajes');
  }

  // ── Equipo ──
  function llenarConductores() {
    const antes = $('#hQuien').value;
    $('#hQuien').innerHTML = '<option value="">Todos los conductores</option>' + gente.map(g => `<option value="${esc(g.id)}">${esc(g.nombre)}</option>`).join('');
    $('#hQuien').value = gente.some(g => g.id === antes) ? antes : '';
  }
  function pintarEquipo() {
    $('#tCond').innerHTML = gente.slice().sort((a, b) => b.activo.localeCompare(a.activo) || a.nombre.localeCompare(b.nombre)).map(g => `<tr><td><b>${esc(g.nombre)}</b></td><td><span class="placa">${esc(g.placa)}</span></td><td>${g.activo === 'SI' ? etiqueta(g.s) : '<span class="est sin">Inactivo</span>'}</td><td class="num">${g.e.length ? duracion(g.m) : 'Sin registros'}</td><td class="num">${g.v.length} ${g.v.length === 1 ? 'viaje' : 'viajes'}</td><td class="d"><button class="btn chico" data-editar="${esc(g.id)}">Editar</button></td></tr>`).join('') || '<tr><td>Agrega el primer conductor para empezar.</td></tr>';
  }
  async function editar(id) {
    const g = gente.find(x => x.id === id);
    const campos = [{ id: 'nombre', rotulo: 'Nombre completo', valor: g?.nombre }, { id: 'placa', rotulo: 'Placa del vehículo', valor: g?.placa, max: 8 }];
    if (g) campos.push({ id: 'activo', tipo: 'check', rotulo: 'Activo, puede registrar jornadas', valor: g.activo === 'SI' });
    const listo = await ventana({ titulo: g ? 'Editar conductor' : 'Agregar conductor', campos, ok: 'Guardar', enviar: d => pedir('guardarConductor', { id, ...d }) });
    if (listo) { avisa('Conductor guardado'); cargarHoy(); }
  }
  const enlace = () => `${location.origin}${location.pathname}#c-${hoy.codigo}`;

  // ── Informes ──
  function pintarResumen() {
    $('#wa').textContent = `*${hoy.empresa}*, ${fechaLarga(hoy.fecha).toLowerCase()}\nCorte: ${hoy.hora}\n\n` +
      visibles().map(g => `*${g.nombre}* (${g.placa})\n${ESTADOS[g.s]}${g.e.length ? `, inicio ${cuando(g.e[0], hoy.fecha)}, ${duracion(g.m)}` : ''}${g.v.length ? `, ${g.v.length} ${g.v.length === 1 ? 'viaje' : 'viajes'}` : ''}`).join('\n\n') + `\n\nTotal de viajes: ${gente.reduce((n, g) => n + g.v.length, 0)}`;
  }
  const cargarExcel = () => window.XLSX ? Promise.resolve() : new Promise((bien, mal) => {
    const s = document.createElement('script');
    s.src = 'https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js';
    s.integrity = 'sha384-vtjasyidUo0kW94K5MXDXntzOJpQgBKXmE7e2Ga4LG0skTTLeBi97eFAXsqewJjw';
    s.crossOrigin = 'anonymous';
    s.onload = bien;
    s.onerror = () => { s.remove(); mal(new ErrorRutix('No se pudo preparar el Excel. Revisa tu internet.')); };
    document.head.append(s);
  });
  const hojaRegistros = (r, gps) => [['Fecha', 'Hora', 'Conductor', 'Placa', 'Registro', 'Lugar', ...(gps ? ['Latitud', 'Longitud', 'Precisión (m)'] : [])],
    ...r.map(x => [x.fecha, x.hora, x.conductor, x.placa, x.tipo, x.lugar, ...(gps ? [x.lat, x.lng, x.precision] : [])])];
  const hojaViajes = v => [['Fecha', 'Hora', 'Conductor', 'Placa', 'Contenedor', 'Cliente', 'Valor', 'Estado', 'Factura'],
    ...v.map(x => [x.fecha, x.hora, x.conductor, x.placa, x.contenedor, x.cliente, Number(x.valor), valido(x) ? x.estado : 'Anulado', x.factura])];
  function hojaJornadas(registros) {
    const grupos = new Map();
    registros.forEach(r => { const k = r.turno || r.fecha + r.conductorId; grupos.set(k, [...(grupos.get(k) || []), r]); });
    return [['Fecha', 'Conductor', 'Placa', 'Inicio', 'Fin', 'Fecha fin', 'Paradas', 'Horas'], ...[...grupos.values()].map(g => {
      const { e } = resumirJornada(g, g[0]), i = e.find(x => x.t === 'I'), f = e.findLast(x => x.t === 'F');
      return [e[0].fecha, e[0].conductor, e[0].placa, i?.hora || '', f?.hora || '', f?.fecha || '', e.filter(x => x.t === 'L').length, i && f && minutoDe(f) >= minutoDe(i) ? Math.round((minutoDe(f) - minutoDe(i)) / 6) / 10 : ''];
    }).sort((a, b) => (a[0] + a[1]).localeCompare(b[0] + b[1]))];
  }
  async function excel(cual) {
    let hojas = {}, r;
    if (cual === 'informe') {
      if (!$('#xJ').checked && !$('#xV').checked && !$('#xU').checked) { avisa('Marca al menos un dato para incluir'); return; }
      r = limites($('#perInf [aria-pressed=true]').dataset.s);
      const d = await pedir('datos', r), orden = (a, b) => (a.fecha + a.hora).localeCompare(b.fecha + b.hora);
      d.registros.sort(orden); d.viajes.sort(orden);
      if ($('#xJ').checked) hojas.Jornadas = hojaJornadas(delPeriodo(d.registros, r, 'dia'));
      d.registros = delPeriodo(d.registros, r); d.viajes = delPeriodo(d.viajes, r);
      if ($('#xJ').checked || $('#xU').checked) hojas.Registros = hojaRegistros(d.registros, $('#xU').checked);
      if ($('#xV').checked) hojas.Viajes = hojaViajes(d.viajes);
    } else {
      if (!rango[cual].d) { avisa('Espera a que carguen los datos'); return; }
      r = limites(rango[cual].p);
      hojas = cual === 'viajes' ? { Viajes: hojaViajes(viajesFiltrados()) } : { Registros: hojaRegistros(registrosFiltrados(), true) };
    }
    if (Object.values(hojas).every(h => h.length < 2)) { avisa('No hay datos para descargar en ese período'); return; }
    await cargarExcel();
    const libro = XLSX.utils.book_new();
    for (const [n, filas] of Object.entries(hojas)) {
      const h = XLSX.utils.aoa_to_sheet(filas);
      h['!cols'] = filas[0].map((_, c) => ({ wch: Math.min(45, Math.max(...filas.map(f => String(f[c] ?? '').length)) + 2) }));
      XLSX.utils.book_append_sheet(libro, h, n);
    }
    XLSX.writeFile(libro, `Rutix ${cual} ${r.desde}${r.hasta === r.desde ? '' : ' a ' + r.hasta}.xlsx`);
  }

  // ── Navegación y eventos ──
  function mostrar(v) {
    vista = SECCIONES[v] ? v : 'hoy';
    $$('[data-vista]').forEach(e => { e.hidden = e.dataset.vista !== vista; });
    $$('#menu button').forEach(b => b.dataset.v === vista ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current'));
    $('#nEmpresa').textContent = sesion.empresa;
    if (!hoy) cargarHoy();
    scrollTo(0, 0);
  }
  function iniciar() {
    $('#menu').innerHTML = Object.entries(SECCIONES).map(([k, v]) => `<button data-v="${k}">${icono(k)}${v}</button>`).join('');
    $('#hTipo').innerHTML = '<option value="">Todos los registros</option>' + Object.values(TIPOS).map(t => `<option>${t}</option>`).join('');
    $('#fAcceso').onsubmit = entrar;
    $('#salir').onclick = cerrar;
    $('#actualizar').onclick = e => ocupado(e.currentTarget, 'Actualizando', cargarHoy);
    $('#buscaViaje').oninput = pintar.viajes;
    $('#hTipo').onchange = $('#hQuien').onchange = pintar.historial;
    $('#nuevoCond').onclick = () => editar('');
    $('#copiaEnlace').onclick = () => hoy && copiar(enlace(), 'Enlace copiado');
    $('#copiar').onclick = () => hoy && copiar($('#wa').textContent, 'Mensaje copiado');
    $('.app').addEventListener('click', e => {
      const b = e.target.closest('button'); if (!b) return;
      const d = b.dataset;
      if (d.v) location.hash = d.v;
      else if ('f' in d) { filtro = d.f; pintarHoy(); $(`[data-f="${filtro}"]`).focus(); }
      else if (d.g) { elegido = d.g; b.focus(); pintarHoy(); if (innerWidth < 1181) $('#ficha').scrollIntoView({ block: 'start' }); }
      else if (d.factura) facturar(d.factura);
      else if (d.editar) editar(d.editar);
      else if (d.excel) { if (hoy) ocupado(b, 'Preparando', () => excel(d.excel)).catch(x => avisa(x.message)); }
      else if ('s' in d) {
        const grupo = b.parentElement; marcar(grupo, d.s);
        if (grupo.id === 'segViajes') { estadoViaje = d.s; pintar.viajes(); }
        const cual = { perViajes: 'viajes', perHist: 'historial' }[grupo.id];
        if (cual) { rango[cual].p = d.s; if (hoy) cargarRango(cual); }
      }
    });
    setInterval(() => { if (sesion && hoy && !document.hidden && !$('[data-pantalla=coordinacion]').hidden) cargarHoy(); }, 60000);
  }
  return { iniciar, mostrar, haySesion: () => !!sesion };
})();
