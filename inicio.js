// Decide qué pantalla mostrar según la dirección y la sesión.
const Inicio = {
  dirigir() {
    const h = location.hash.slice(1), c = h.match(/^c-([A-Z2-9]{12})$/);
    const p = c ? 'conductor' : Coordinacion.haySesion() ? 'coordinacion' : 'acceso';
    $$('[data-pantalla]').forEach(e => { e.hidden = e.dataset.pantalla !== p; });
    document.body.classList.toggle('movil', p === 'conductor');
    if (p === 'conductor') Conductor.abrir(c[1]);
    if (p === 'coordinacion') Coordinacion.mostrar(h);
  },
};
Coordinacion.iniciar();
Conductor.iniciar();
addEventListener('hashchange', Inicio.dirigir);
Inicio.dirigir();
