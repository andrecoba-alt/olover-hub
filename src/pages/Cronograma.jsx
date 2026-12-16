import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { supabase } from '../lib/supabase.js';
import { useAuth } from '../auth/AuthGate.jsx';
import { ahoraBogota, desdeIso, diaCorto, esHabil, festivo, hora12, iso, sumarDias } from '../lib/fechas.js';
import { aplicarPrivacidad, cargarTodo, guardarCambios } from '../crono/datos.js';
import Mes from '../crono/Mes.jsx';
import { ESTADOS, EST, PAL, SIN_CLIENTE, diaSemana, diasSemana, etiquetaSemana, lunesDe, tramos, uid } from '../crono/util.js';
import Agenda from '../crono/Agenda.jsx';
import Panel from '../crono/Panel.jsx';
import TareaModal from '../crono/TareaModal.jsx';

const MAX_HISTORIAL = 80;

const MESES = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];

export default function Cronograma() {
  const { perfil } = useAuth();
  const hoy = ahoraBogota().fecha;
  const [base, setBase] = useState(null); // agendas, personas, clientes, eventos
  const [actual, setActual] = useState(null); // { tareas, horarios } — copia de trabajo
  const [guardado, setGuardado] = useState(null); // lo último guardado en la base
  const [pasado, setPasado] = useState([]);
  const [futuro, setFuturo] = useState([]);
  const [error, setError] = useState('');
  const [guardando, setGuardando] = useState(false);
  const [externos, setExternos] = useState(false);
  const [aviso, setAviso] = useState('');

  const [agenda, setAgenda] = useState('animadores');
  const [ver, setVer] = useState('todos');
  const [vista, setVista] = useState('semana'); // 'semana' | 'mes'
  const [mes, setMes] = useState(() => { const d = desdeIso(ahoraBogota().fecha); return new Date(d.getFullYear(), d.getMonth(), 1); });
  const [lunes, setLunes] = useState(() => lunesDe(desdeIso(hoy)));
  const [ocultos, setOcultos] = useState({});
  const [abiertos, setAbiertos] = useState({ pendiente: true, asignada: true, revision: false, terminada: false });
  const [subsAbiertas, setSubsAbiertas] = useState({});
  const [busqueda, setBusqueda] = useState('');
  const [clienteFiltro, setClienteFiltro] = useState('');
  const [verPapelera, setVerPapelera] = useState(false);
  const [rapida, setRapida] = useState('');
  const [modal, setModal] = useState(null);
  const [ghost, setGhost] = useState(null);

  const sucio = !!(actual && guardado && (actual.tareas !== guardado.tareas || actual.horarios !== guardado.horarios));
  const sucioRef = useRef(false); sucioRef.current = sucio;
  const actualRef = useRef(null); actualRef.current = actual;
  const ghostRef = useRef(null);
  const ponerGhost = (g) => { ghostRef.current = g; setGhost(g); };

  const avisar = useCallback((m) => { setAviso(m); clearTimeout(avisar.t); avisar.t = setTimeout(() => setAviso(''), 3200); }, []);

  const recargar = useCallback(async () => {
    try {
      const d = await cargarTodo();
      setBase({ agendas: d.agendas, personas: d.personas, clientes: d.clientes, eventos: d.eventos });
      const t = { tareas: d.tareas, horarios: d.horarios };
      setActual(t); setGuardado(t); setPasado([]); setFuturo([]); setExternos(false); setError('');
    } catch (e) { setError('No se pudo cargar el cronograma: ' + (e.message || e)); }
  }, []);

  useEffect(() => { recargar(); }, [recargar]);

  // Si otra persona cambia algo: recargamos solos, salvo que tengas cambios sin guardar.
  useEffect(() => {
    const alCambiar = () => { if (sucioRef.current) setExternos(true); else recargar(); };
    const canal = supabase.channel('hub-cronograma')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'tareas' }, alCambiar)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'horarios' }, alCambiar)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'eventos_calendario' }, alCambiar)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'personas' }, alCambiar)
      .subscribe();
    return () => { supabase.removeChannel(canal); };
  }, [recargar]);

  // Avisar antes de cerrar la pestaña con cambios sin guardar.
  useEffect(() => {
    const f = (e) => { if (sucioRef.current) { e.preventDefault(); e.returnValue = ''; } };
    window.addEventListener('beforeunload', f);
    return () => window.removeEventListener('beforeunload', f);
  }, []);

  // ---- historial ----
  const cambiar = useCallback((siguiente) => {
    const cur = actualRef.current;
    setPasado((p) => [...p, cur].slice(-MAX_HISTORIAL));
    setFuturo([]);
    setActual({ tareas: siguiente.tareas || cur.tareas, horarios: siguiente.horarios || cur.horarios });
  }, []);
  const deshacer = () => { if (!pasado.length) return; setFuturo((f) => [actual, ...f]); setActual(pasado[pasado.length - 1]); setPasado((p) => p.slice(0, -1)); ponerGhost(null); };
  const rehacer = () => { if (!futuro.length) return; setPasado((p) => [...p, actual]); setActual(futuro[0]); setFuturo((f) => f.slice(1)); ponerGhost(null); };
  const descartar = () => { setActual(guardado); setPasado([]); setFuturo([]); ponerGhost(null); avisar('Cambios descartados: quedó como la última vez que guardaste.'); if (externos) recargar(); };
  const guardar = async (estado = actual, msg = 'Cambios guardados.') => {
    setGuardando(true);
    try {
      const yo = base.personas.find((p) => p.privada && p.email && p.email.toLowerCase() === perfil.email.toLowerCase());
      // Una tarea «Asignada» que se quedó sin horarios (ni repetición) vuelve a Pendiente, para que nunca desaparezca del panel.
      const conHorario = new Set(estado.horarios.map((h) => h.tarea_id));
      const porId = Object.fromEntries(estado.tareas.map((t) => [t.id, t]));
      const tieneAgenda = (t) => conHorario.has(t.id) || !!t.recurrencia || estado.tareas.some((x) => x.padre_id === t.id && (conHorario.has(x.id) || x.recurrencia));
      const revisado = { ...estado, tareas: estado.tareas.map((t) => (t.estado === 'asignada' && !t.eliminada_at && !tieneAgenda(t) && !(t.padre_id && porId[t.padre_id]?.recurrencia) ? { ...t, estado: 'pendiente' } : t)) };
      const final = aplicarPrivacidad(guardado, revisado, yo ? { id: yo.id, email: perfil.email.toLowerCase() } : null);
      await guardarCambios(guardado, final);
      setGuardado(final); setActual(final);
      avisar(msg);
      if (externos) recargar();
    } catch (e) {
      setError('No se pudo guardar: ' + (e.message || e) + '. Tus cambios siguen aquí; intenta de nuevo.');
    } finally { setGuardando(false); }
  };

  const listo = base && actual;
  const P = useMemo(() => (base ? Object.fromEntries(base.personas.map((p) => [p.id, p])) : {}), [base]);
  const T = useMemo(() => (actual ? Object.fromEntries(actual.tareas.map((t) => [t.id, t])) : {}), [actual]);
  const colorCliente = useMemo(() => {
    if (!base) return () => SIN_CLIENTE;
    const m = Object.fromEntries(base.clientes.map((c, i) => [c.id, c.color || PAL[i % PAL.length]]));
    return (id) => (id && m[id]) || SIN_CLIENTE;
  }, [base]);
  const primerNombre = (n) => (n ? n.trim().split(/\s+/)[0] : '');
  const nombreCliente = (id) => base?.clientes.find((c) => c.id === id)?.nombre || 'Sin cliente';
  const madreDe = (t) => (t && t.padre_id ? T[t.padre_id] : t);
  const viva = (t) => t && !t.eliminada_at && !(t.padre_id && T[t.padre_id]?.eliminada_at);

  // ---- semana visible ----
  const dias = diasSemana(lunes);
  // Días hábiles del mes visible (para la vista mensual, los colores y el tablero del equipo).
  const diasMes = (() => { const out = []; const u = new Date(mes.getFullYear(), mes.getMonth() + 1, 0).getDate(); for (let i = 1; i <= u; i++) { const d = new Date(mes.getFullYear(), mes.getMonth(), i); if (d.getDay() > 0 && d.getDay() < 6) out.push(iso(d)); } return out; })();
  const diasVista = vista === 'mes' ? diasMes : dias;
  const personasAgenda = base ? base.personas.filter((p) => p.agenda_id === agenda) : [];
  const visibles = ver === 'todos' ? personasAgenda : personasAgenda.filter((p) => p.id === ver);
  const H = visibles.length === 1 ? 52 : 30;

  // Cada tarea tiene su propio color (sus subtareas usan el mismo). Las que aparecen en la semana visible
  // reciben colores seguidos de la paleta, para que no se repitan entre sí.
  const colorTarea = useMemo(() => {
    if (!actual) return () => SIN_CLIENTE;
    const Tm = Object.fromEntries(actual.tareas.map((t) => [t.id, t]));
    // Subtareas y tareas que salieron de subtareas usan el color de su tarea principal.
    const raiz = (id) => { const t = Tm[id]; return t ? (t.padre_id || (t.origen_id && Tm[t.origen_id] ? t.origen_id : id)) : id; };
    const enAgenda = new Set(personasAgenda.map((p) => p.id));
    const fechas = new Set(diasVista);
    const ids = new Set();
    actual.horarios.forEach((h) => { if (fechas.has(h.fecha) && enAgenda.has(h.persona_id) && Tm[h.tarea_id]) ids.add(raiz(h.tarea_id)); });
    actual.tareas.forEach((t) => { if (!t.padre_id && t.recurrencia?.personas?.some((p) => enAgenda.has(p))) ids.add(t.id); });
    const orden = [...ids].sort((a, b) => String(Tm[a]?.created_at || '').localeCompare(String(Tm[b]?.created_at || '')) || a.localeCompare(b));
    const m = Object.fromEntries(orden.map((id, i) => [id, PAL[i % PAL.length]]));
    const hash = (id) => { let x = 0; for (const c of String(id)) x = (x * 31 + c.charCodeAt(0)) | 0; return PAL[Math.abs(x) % PAL.length]; };
    return (id) => { if (!id) return SIN_CLIENTE; const r = raiz(id); return m[r] || hash(r); };
  }, [actual, personasAgenda.map((p) => p.id).join(), diasVista.join()]);

  // Tablero del equipo: por persona, cuántas tareas tiene por hacer, en revisión y terminadas en el periodo visible.
  const tablero = (() => {
    if (!actual) return null;
    const enPeriodo = new Set(diasVista);
    const Tm = Object.fromEntries(actual.tareas.map((t) => [t.id, t]));
    const filas = personasAgenda.map((p) => {
      const raices = new Map(); let horas = 0;
      actual.horarios.forEach((h) => {
        if (h.persona_id !== p.id || !enPeriodo.has(h.fecha)) return;
        const t = Tm[h.tarea_id]; if (!t || t.eliminada_at) return;
        const r = t.padre_id ? Tm[t.padre_id] : t; if (!r || r.eliminada_at) return;
        raices.set(r.id, r); horas += h.horas;
      });
      const c = { asignada: 0, revision: 0, terminada: 0 };
      raices.forEach((r) => { if (c[r.estado] !== undefined) c[r.estado]++; else c.asignada++; });
      return { id: p.id, nombre: p.nombre, color: p.color, porHacer: c.asignada, revision: c.revision, terminadas: c.terminada, horas };
    });
    return { titulo: vista === 'mes' ? 'este mes' : 'esta semana', filas };
  })();

  const bloquesDe = (personaId, fecha) => {
    if (!listo) return [];
    const out = [];
    actual.horarios.forEach((h) => {
      if (h.persona_id !== personaId || h.fecha !== fecha) return;
      const t = T[h.tarea_id]; if (!viva(t)) return;
      const m = madreDe(t);
      if (ocultos[t.estado]) return;
      const atenuado = ghost && ghost.origen === h.id && !ghost.copia;
      out.push({
        key: h.id, id: h.id, tareaId: m.id, hora: h.hora, horas: h.horas,
        titulo: t.padre_id ? `${t.titulo} · ${m.titulo}` : t.titulo, sub: [nombreCliente(m.cliente_id) === 'Sin cliente' ? '' : nombreCliente(m.cliente_id), primerNombre(m.pedido_por)].filter(Boolean).join(' · '),
        color: colorTarea(m.id), dot: EST[t.estado].dot, terminada: t.estado === 'terminada', revision: t.estado === 'revision',
        seleccionado: modal?.tareaId === m.id, atenuado,
      });
    });
    // Tareas que se repiten cada semana
    if (esHabil(fecha)) {
      actual.tareas.forEach((t) => {
        const r = t.recurrencia;
        if (!r || !viva(t) || t.estado === 'terminada' || ocultos[t.estado]) return;
        if (!r.personas?.includes(personaId) || !r.dias?.includes(diaSemana(fecha)) || (r.desde && fecha < r.desde)) return;
        tramos(r.hora, r.horas, P[personaId]?.almuerzo ?? 13).forEach(([hora, n], i) => out.push({
          key: `r-${t.id}-${fecha}-${i}`, tareaId: t.id, hora, horas: n, virtual: true, recurrente: true,
          titulo: t.titulo, sub: '', color: colorTarea(t.id), dot: EST[t.estado].dot, seleccionado: modal?.tareaId === t.id,
        }));
      });
    }
    // Reuniones de Google Calendar (solo lectura)
    base.eventos.forEach((e) => {
      if (e.persona_id !== personaId || e.fecha !== fecha) return;
      out.push({ key: 'e-' + e.id, evento: true, hora: e.hora, horas: e.horas, titulo: e.titulo || 'Reunión', enlace: e.enlace, color: '#FFFFFF', dot: '#9A9AA3', sub: 'Google Calendar' });
    });
    return out;
  };

  // ---- arrastrar ----
  const dragRef = useRef(null);
  const suprimirClick = useRef(false);
  const buscarColumna = (x, y) => {
    const el = document.elementsFromPoint(x, y).find((n) => n.dataset && n.dataset.col);
    if (!el) return null;
    const [personaId, fecha] = el.dataset.col.split('|');
    return { personaId, fecha, top: el.getBoundingClientRect().top };
  };
  // Recalcula el bloque fantasma con la última posición del puntero (también al hacer scroll automático).
  const calcularGhost = (d) => {
    const x = d.x, y = d.y;
    let g = null;
    if (d.modo === 'alargar') {
      const col = document.querySelector(`[data-col="${d.personaId}|${d.fecha}"]`);
      const top = col ? col.getBoundingClientRect().top : d.colTop;
      const n = Math.max(1, Math.min(18 - d.hora, Math.ceil((y - top) / H) + 8 - d.hora));
      g = { personaId: d.personaId, fecha: d.fecha, hora: d.hora, horas: n };
    } else {
      const c = buscarColumna(x, y);
      if (c) {
        const n = d.horas || 2;
        const hf = (y - c.top) / H;
        // Al mover, el borde de arriba del bloque sigue al puntero (con el mismo punto de agarre) y se ajusta a la hora más cercana.
        const h = d.modo === 'mover' ? Math.round((y - d.offset - c.top) / H) + 8 : Math.floor(hf) + 8;
        g = { personaId: c.personaId, fecha: c.fecha, hora: Math.max(8, Math.min(18 - n, h)), horas: n };
      }
    }
    if (g) { const t = T[d.tareaId]; g.color = colorTarea(madreDe(t)?.id); g.origen = d.id; g.copia = d.modo === 'mover' && !!d.alt; g.nombre = P[g.personaId]?.nombre || ''; }
    const o = ghostRef.current;
    const igual = (o && g && o.personaId === g.personaId && o.fecha === g.fecha && o.hora === g.hora && o.horas === g.horas && o.copia === g.copia) || (!o && !g);
    if (!igual) ponerGhost(g);
  };
  // Mientras se arrastra, si el puntero está cerca del borde de arriba o de abajo de la pantalla, la página se desplaza sola
  // para poder llevar el bloque a la agenda de otra persona aunque no se vea.
  const arrancarAutoScroll = () => {
    const paso = () => {
      const d = dragRef.current; if (!d || !d.movio) return;
      const borde = 48, alto = window.innerHeight;
      let v = 0;
      if (d.y < borde) v = -Math.min(14, Math.ceil((borde - d.y) / 3));
      else if (d.y > alto - borde) v = Math.min(14, Math.ceil((d.y - (alto - borde)) / 3));
      if (v) window.scrollBy(0, v);
      if (v || d.sy !== window.scrollY) { d.sy = window.scrollY; calcularGhost(d); } // también si se usa la rueda del mouse
      requestAnimationFrame(paso);
    };
    requestAnimationFrame(paso);
  };
  useEffect(() => {
    const esc = (e) => { if (e.key === 'Escape' && dragRef.current) { dragRef.current = null; ponerGhost(null); } };
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, []);
  const drag = {
    down: (info) => (e) => {
      if (e.button !== undefined && e.button !== 0) return;
      e.stopPropagation();
      e.preventDefault(); // evita seleccionar texto o que el navegador arrastre el botón por su cuenta
      const el = e.currentTarget;
      const col = el.closest ? el.closest('[data-col]') : null;
      const colTop = col ? col.getBoundingClientRect().top : 0;
      const offset = e.clientY - el.getBoundingClientRect().top; // dónde se agarró el bloque
      dragRef.current = { ...info, x0: e.clientX, y0: e.clientY, x: e.clientX, y: e.clientY, movio: false, colTop, offset, sy: window.scrollY };
      // Se escucha en toda la ventana: así el arrastre nunca se queda pegado aunque el puntero salga del bloque.
      const mover = (ev) => drag.move(ev);
      const soltar = (ev) => { window.removeEventListener('pointermove', mover); window.removeEventListener('pointerup', soltar); window.removeEventListener('pointercancel', soltar); drag.up(ev); };
      window.addEventListener('pointermove', mover);
      window.addEventListener('pointerup', soltar);
      window.addEventListener('pointercancel', soltar);
    },
    move: (e) => {
      const d = dragRef.current; if (!d) return;
      d.x = e.clientX; d.y = e.clientY; d.alt = e.altKey;
      if (!d.movio && Math.abs(e.clientX - d.x0) + Math.abs(e.clientY - d.y0) < 6) return;
      if (!d.movio) { d.movio = true; arrancarAutoScroll(); }
      calcularGhost(d);
    },
    up: (e) => {
      const d = dragRef.current; dragRef.current = null;
      if (!d) return;
      if (!d.movio) { ponerGhost(null); return; }
      suprimirClick.current = true; setTimeout(() => { suprimirClick.current = false; }, 0);
      const g = ghostRef.current;
      ponerGhost(null);
      {
        if (!g) return;
        if (festivo(g.fecha)) { avisar(`Ese día es festivo en Colombia: ${festivo(g.fecha)}.`); return; }
        const actual = actualRef.current;
        const copia = d.modo === 'mover' && (e.altKey || g.copia);
        let horarios = actual.horarios;
        if (d.modo === 'mover' && !copia) horarios = horarios.map((h) => (h.id === d.id ? { ...h, persona_id: g.personaId, fecha: g.fecha, hora: g.hora } : h));
        else if (d.modo === 'alargar') horarios = horarios.map((h) => (h.id === d.id ? { ...h, horas: g.horas } : h));
        else {
          const tareaId = d.modo === 'mover' ? actual.horarios.find((h) => h.id === d.id)?.tarea_id : d.tareaId;
          horarios = [...horarios, { id: uid(), tarea_id: tareaId, persona_id: g.personaId, fecha: g.fecha, hora: g.hora, horas: g.horas }];
        }
        const destino = d.modo === 'nuevo' ? d.tareaId : actual.horarios.find((h) => h.id === d.id)?.tarea_id;
        const tareas = actual.tareas.map((t) => {
          if (t.id === destino && t.estado === 'pendiente') return { ...t, estado: 'asignada' };
          if (destino && T[destino]?.padre_id === t.id && t.estado === 'pendiente') return { ...t, estado: 'asignada' };
          return t;
        });
        cambiar({ tareas, horarios });
        const alm = P[g.personaId]?.almuerzo;
        const ojo = alm >= g.hora && alm < g.hora + g.horas ? ` Ojo: cruza el almuerzo de ${P[g.personaId].nombre}.` : '';
        if (d.modo === 'nuevo') avisar(`Agendada para ${P[g.personaId]?.nombre}: ${diaCorto(g.fecha)}, ${hora12(g.hora)}.${ojo} Presiona Enter para guardar.`);
        else if (copia) avisar(`Copia creada para ${P[g.personaId]?.nombre}.${ojo} Presiona Enter para guardar.`);
        else if (ojo) avisar(ojo.trim());
      }
    },
    click: (tareaId) => () => { if (suprimirClick.current) return; const t = madreDe(T[tareaId]); if (t) setModal({ modo: 'editar', tareaId: t.id }); },
  };

  // ---- panel ----
  const enAgenda = (t) => {
    if (t.agenda_id === agenda) return true;
    const fam = new Set([t.id, ...actual.tareas.filter((x) => x.padre_id === t.id).map((x) => x.id)]);
    return actual.horarios.some((h) => fam.has(h.tarea_id) && P[h.persona_id]?.agenda_id === agenda) || (t.recurrencia?.personas || []).some((x) => P[x]?.agenda_id === agenda);
  };
  const lunesIso = iso(lunes);
  // Agrupa las tareas que salieron de subtareas con su tarea de origen. Si la de origen está en la misma lista,
  // van debajo de ella; si no, quedan juntas bajo una cabecera con el nombre de la tarea de origen.
  const corto = (h) => { const o = T[h.origen_id]; const suf = o ? ` · ${o.titulo}` : ''; return suf && h.titulo.endsWith(suf) ? h.titulo.slice(0, -suf.length) : h.titulo; };
  const agrupar = (lista) => {
    const ids = new Set(lista.map((t) => t.id));
    const hijasDe = {};
    lista.forEach((t) => { if (t.origen_id && T[t.origen_id]) (hijasDe[t.origen_id] ||= []).push(t); });
    const out = []; const hechas = new Set();
    lista.forEach((t) => {
      if (t.origen_id && T[t.origen_id]) {
        if (ids.has(t.origen_id) || hechas.has(t.origen_id)) return;
        hechas.add(t.origen_id);
        out.push({ cabecera: true, origen: T[t.origen_id], hijas: hijasDe[t.origen_id] });
        return;
      }
      out.push(hijasDe[t.id] ? { ...t, hijas: hijasDe[t.id] } : t);
    });
    return out;
  };
  const secciones = useMemo(() => {
    if (!listo) return [];
    const q = busqueda.trim().toLowerCase();
    const madres = actual.tareas.filter((t) => !t.padre_id && !t.eliminada_at && enAgenda(t));
    const lista = madres.filter((t) => {
      const subs = actual.tareas.filter((x) => x.padre_id === t.id);
      if (q && !t.titulo.toLowerCase().includes(q) && !subs.some((s) => s.titulo.toLowerCase().includes(q))) return false;
      if (clienteFiltro && t.cliente_id !== clienteFiltro) return false;
      const fam = new Set([t.id, ...subs.map((s) => s.id)]);
      const hs = actual.horarios.filter((h) => fam.has(h.tarea_id));
      if (ver !== 'todos' && t.estado !== 'pendiente' && !hs.some((h) => h.persona_id === ver) && !(t.recurrencia?.personas || []).includes(ver)) return false;
      if (t.estado === 'terminada' && hs.length && !hs.some((h) => dias.includes(h.fecha))) return false;
      return true;
    });
    const orden = { P1: 0, P2: 1, P3: 2 };
    return ESTADOS.map((e) => {
      const items = lista.filter((t) => t.estado === e.id).sort((a, b) => orden[a.prioridad] - orden[b.prioridad] || a.titulo.localeCompare(b.titulo));
      const clientesOrden = [...new Set(items.map((t) => t.cliente_id || ''))];
      return {
        ...e, abierto: !!abiertos[e.id], total: items.length,
        grupos: clientesOrden.map((cid) => ({
          cliente: cid ? nombreCliente(cid) : 'Sin cliente', color: colorCliente(cid),
          items: agrupar(items.filter((t) => (t.cliente_id || '') === cid)).map(function mk(t) {
            if (t.cabecera) return { id: 'o-' + t.origen.id, cabecera: true, titulo: t.origen.titulo, color: colorTarea(t.origen.id), hijas: t.hijas.map((h) => ({ ...mk(h), titulo: corto(h) })) };
            const subs = actual.tareas.filter((x) => x.padre_id === t.id && !x.eliminada_at).sort((a, b) => a.posicion - b.posicion);
            const fam = new Set([t.id, ...subs.map((s) => s.id)]);
            const hs = actual.horarios.filter((h) => fam.has(h.tarea_id));
            const ids = [...new Set([...hs.map((h) => h.persona_id), ...(t.recurrencia?.personas || [])])];
            return {
              id: t.id, titulo: t.titulo, prioridad: t.prioridad, color: colorTarea(t.id), pedido: t.pedido_por || '',
              seleccionada: modal?.tareaId === t.id,
              arrastre: t.estado !== 'terminada' && ((t.created_at && t.created_at.slice(0, 10) < lunesIso && t.created_at.slice(0, 10) < iso(lunesDe(desdeIso(hoy)))) || hs.some((h) => h.fecha < iso(lunesDe(desdeIso(hoy))))),
              personas: ids.map((x) => P[x]).filter(Boolean),
              subs: subs.map((s) => ({ id: s.id, titulo: s.titulo, dot: EST[s.estado].dot, estadoLabel: EST[s.estado].label, agendada: hs.some((h) => h.tarea_id === s.id) })),
              subsTerminadas: subs.filter((s) => s.estado === 'terminada').length,
              subsAbiertas: !!subsAbiertas[t.id],
              // Tareas que salieron de las subtareas de esta: se muestran debajo, con el nombre corto.
              hijas: (t.hijas || []).map((h) => ({ ...mk(h), titulo: corto(h) })),
            };
          }),
        })),
      };
    });
  }, [listo, actual, agenda, busqueda, clienteFiltro, ver, abiertos, subsAbiertas, modal, lunesIso]); // eslint-disable-line react-hooks/exhaustive-deps

  const papelera = listo ? actual.tareas.filter((t) => !t.padre_id && t.eliminada_at).map((t) => ({
    id: t.id, titulo: t.titulo, cliente: nombreCliente(t.cliente_id), color: colorTarea(t.id),
    dias: Math.max(0, 30 - Math.floor((Date.now() - new Date(t.eliminada_at).getTime()) / 86400000)),
  })) : [];

  const familiaIds = (id) => [id, ...actual.tareas.filter((t) => t.padre_id === id).map((t) => t.id)];
  const aPapelera = (id) => {
    const ahora = new Date().toISOString();
    const fam = new Set(familiaIds(id));
    cambiar({ tareas: actual.tareas.map((t) => (fam.has(t.id) ? { ...t, eliminada_at: ahora } : t)) });
    setModal(null);
    avisar('Enviada a la papelera. Presiona Enter para guardar; también puedes deshacer.');
  };
  const restaurar = (id) => {
    const fam = new Set(familiaIds(id));
    cambiar({ tareas: actual.tareas.map((t) => (fam.has(t.id) ? { ...t, eliminada_at: null } : t)) });
    avisar('Tarea restaurada. Presiona Enter para guardar.');
  };
  const purgar = (id) => {
    const fam = new Set(familiaIds(id));
    cambiar({ tareas: actual.tareas.filter((t) => !fam.has(t.id)), horarios: actual.horarios.filter((h) => !fam.has(h.tarea_id)) });
    avisar('Se eliminará definitivamente al guardar.');
  };
  const agregarRapida = () => {
    const titulo = rapida.trim(); if (!titulo) return;
    cambiar({ tareas: [...actual.tareas, { id: uid(), padre_id: null, agenda_id: agenda, cliente_id: null, titulo, estado: 'pendiente', prioridad: 'P2', instrucciones: '', links: [], entregable: '', recurrencia: null, entrega: null, solicitud_id: null, posicion: 0, eliminada_at: null, created_at: new Date().toISOString() }] });
    setRapida(''); setVerPapelera(false); setAbiertos((a) => ({ ...a, pendiente: true }));
    avisar('Agregada a Pendiente. Presiona Enter para guardar.');
  };

  const guardarDesdeModal = ({ tarea, subs, separadas = [], horarios, idsAnteriores }) => {
    const viejos = new Set([...idsAnteriores, tarea.id, ...subs.map((s) => s.id)]);
    const tareaFinal = { ...tarea, created_at: tarea.created_at || new Date().toISOString() };
    const siguiente = {
      tareas: [...actual.tareas.filter((t) => !viejos.has(t.id)), tareaFinal, ...subs.map((s) => ({ ...s, created_at: s.created_at || new Date().toISOString() })),
        ...separadas.map((s) => ({ ...s, created_at: s.created_at || new Date().toISOString() }))],
      horarios: [...actual.horarios.filter((h) => !viejos.has(h.tarea_id)), ...horarios],
    };
    setPasado((p) => [...p, actual].slice(-MAX_HISTORIAL)); setFuturo([]);
    setActual(siguiente);
    setModal(null);
    setAbiertos((a) => ({ ...a, [tareaFinal.estado]: true, ...(separadas.length ? { pendiente: true } : {}) }));
    guardar(siguiente, separadas.length ? `${separadas.length === 1 ? '1 subtarea pasó' : `${separadas.length} subtareas pasaron`} a Pendientes como tarjetas propias.` : 'Tarea guardada.');
  };

  const cambiarAlmuerzo = async (persona, hora) => {
    const { error: e } = await supabase.from('personas').update({ almuerzo: hora }).eq('id', persona.id);
    if (e) { avisar('No se pudo cambiar el almuerzo: ' + e.message); return; }
    setBase((b) => ({ ...b, personas: b.personas.map((p) => (p.id === persona.id ? { ...p, almuerzo: hora } : p)) }));
    avisar(`Almuerzo de ${persona.nombre}: ${hora12(hora)}.`);
  };
  const puedeAlmuerzo = (p) => perfil.esAdmin || (p.email && p.email.toLowerCase() === perfil.email.toLowerCase());

  // ---- pendientes por guardar ----
  let pendientes = 0;
  if (sucio) {
    const i = pasado.findIndex((x) => x.tareas === guardado.tareas && x.horarios === guardado.horarios);
    pendientes = i >= 0 ? pasado.length - i : Math.max(1, pasado.length);
  }
  // Enter (o Cmd/Ctrl + S) guarda los cambios, siempre que no se esté escribiendo en un campo ni haya una ventana abierta.
  useEffect(() => {
    const tecla = (e) => {
      const esEnter = e.key === 'Enter' && !e.shiftKey && !e.altKey;
      const esS = (e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's';
      if (!esEnter && !esS) return;
      if (!sucio || modal || guardando || dragRef.current) return;
      const el = e.target;
      const escribiendo = el && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName));
      if (esEnter && escribiendo) return;
      e.preventDefault();
      guardar();
    };
    window.addEventListener('keydown', tecla);
    return () => window.removeEventListener('keydown', tecla);
  });

  if (error && !listo) return <div className="alert" role="alert">{error}</div>;
  if (!listo) return <div className="empty">Cargando el cronograma…</div>;

  const esHoySemana = iso(lunes) === iso(lunesDe(desdeIso(hoy)));

  return (
    <>
      <header className="page-head">
        <div>
          <span className="eyebrow">{vista === 'mes' ? `${MESES[mes.getMonth()]} ${mes.getFullYear()}` : `${etiquetaSemana(lunes)}${esHoySemana ? ' · esta semana' : ''}`}</span>
          <h1>Cronograma</h1>
        </div>
        <div className="row-inline wrap">
          <div className="seg">
            <button type="button" onClick={deshacer} disabled={!pasado.length} aria-label="Deshacer" title="Deshacer">↶</button>
            <button type="button" onClick={rehacer} disabled={!futuro.length} aria-label="Rehacer" title="Rehacer">↷</button>
          </div>
          <div className="seg" role="tablist" aria-label="Vista">
            <button type="button" role="tab" aria-selected={vista === 'semana'} className={vista === 'semana' ? 'on' : ''} onClick={() => setVista('semana')}>Semana</button>
            <button type="button" role="tab" aria-selected={vista === 'mes'} className={vista === 'mes' ? 'on' : ''} onClick={() => { setMes(new Date(lunes.getFullYear(), lunes.getMonth(), 1)); setVista('mes'); }}>Mes</button>
          </div>
          <div className="seg">
            <button type="button" aria-label={vista === 'mes' ? 'Mes anterior' : 'Semana anterior'} onClick={() => (vista === 'mes' ? setMes((m) => new Date(m.getFullYear(), m.getMonth() - 1, 1)) : setLunes((l) => sumarDias(l, -7)))}>‹</button>
            <button type="button" className="on" onClick={() => { const d = desdeIso(hoy); setLunes(lunesDe(d)); setMes(new Date(d.getFullYear(), d.getMonth(), 1)); }}>Hoy</button>
            <button type="button" aria-label={vista === 'mes' ? 'Mes siguiente' : 'Semana siguiente'} onClick={() => (vista === 'mes' ? setMes((m) => new Date(m.getFullYear(), m.getMonth() + 1, 1)) : setLunes((l) => sumarDias(l, 7)))}>›</button>
          </div>
          <button type="button" className="btn btn-dark" onClick={() => setModal({ modo: 'nuevo' })}><span style={{ color: 'var(--lime)' }}>+</span> Nueva tarea completa</button>
        </div>
      </header>

      <div className="row-inline wrap between">
        <div className="row-inline wrap">
          <div className="seg" role="tablist" aria-label="Agenda">
            {base.agendas.map((a) => (
              <button key={a.id} type="button" role="tab" aria-selected={agenda === a.id} className={agenda === a.id ? 'on' : ''} onClick={() => { setAgenda(a.id); setVer('todos'); }}>{a.nombre}</button>
            ))}
          </div>
          <div className="row-inline wrap">
            <small className="muted">Ver</small>
            {[{ id: 'todos', nombre: 'Todos juntos', color: '#BADB1C', ini: String(personasAgenda.length) }, ...personasAgenda.map((p) => ({ ...p, ini: p.nombre[0] }))].map((c) => (
              <button key={c.id} type="button" aria-pressed={ver === c.id} className={'chip-ver' + (ver === c.id ? ' on' : '')} onClick={() => setVer(c.id)}>
                <span style={{ background: c.color }}>{c.ini}</span>{c.nombre}
              </button>
            ))}
          </div>
        </div>
        <div className="row-inline wrap" aria-label="Mostrar en el calendario">
          {ESTADOS.map((e) => (
            <button key={e.id} type="button" aria-pressed={!ocultos[e.id]} className="chip-estado" style={{ opacity: ocultos[e.id] ? 0.45 : 1 }} onClick={() => setOcultos((o) => ({ ...o, [e.id]: !o[e.id] }))}>
              <span className="estado-dot" style={{ background: e.dot }} />{e.label}
            </button>
          ))}
        </div>
      </div>

      {error && <div className="alert" role="alert">{error}</div>}

      <div className="crono-layout">
        <Panel secciones={secciones} toggle={(id) => setAbiertos((a) => ({ ...a, [id]: !a[id] }))}
          toggleSubs={(id) => setSubsAbiertas((s) => ({ ...s, [id]: !s[id] }))}
          busqueda={busqueda} setBusqueda={setBusqueda} clienteFiltro={clienteFiltro} setClienteFiltro={setClienteFiltro} clientes={base.clientes}
          verPapelera={verPapelera} togglePapelera={() => setVerPapelera((v) => !v)} papelera={papelera} restaurar={restaurar} purgar={purgar}
          rapida={rapida} setRapida={setRapida} agregarRapida={agregarRapida} drag={drag}
          tablero={tablero} verPersona={ver} onPersona={(id) => setVer((v) => (v === id ? 'todos' : id))} />

        <div className="crono-agendas">
          {!visibles.length && <div className="empty">No hay personas en esta agenda.</div>}
          {vista === 'mes' && visibles.length > 0 && (
            <Mes mes={mes} hoy={hoy} personas={visibles} bloquesDe={bloquesDe}
              onAbrir={(id) => drag.click(id)()}
              onDia={(f) => { setLunes(lunesDe(desdeIso(f))); setVista('semana'); }} />
          )}
          {vista === 'semana' && visibles.map((p) => (
            <Agenda key={p.id} persona={p} dias={dias} hoy={hoy} H={H} bloquesDe={bloquesDe} ghost={ghost}
              puedeAlmuerzo={puedeAlmuerzo(p)} onAlmuerzo={cambiarAlmuerzo} drag={drag} />
          ))}
          {vista === 'mes' && <p className="muted">Vista de consulta: haz clic en una tarea para abrirla, o en el número del día para ir a esa semana y moverla.</p>}
          {vista === 'semana' && <p className="muted">Arrastra un bloque para moverlo de hora, de día o a otra persona. Jala el borde inferior para alargarlo. Con <b>Alt</b> al soltar se crea una copia: así una tarea puede ir varios días o repartirse entre varias personas. Los bloques grises son reuniones de Google Calendar.</p>}
        </div>
      </div>

      {sucio && (
        <div className="barra-guardar" role="region" aria-label="Cambios sin guardar">
          <span className="estado-dot" style={{ background: '#E8623A' }} />
          <b>{pendientes === 1 ? '1 cambio sin guardar' : `${pendientes} cambios sin guardar`}</b>
          <small className="muted">{externos ? 'Alguien más hizo cambios: se cargan al guardar.' : 'Presiona Enter o dale Guardar cambios.'}</small>
          <button type="button" className="btn-mini" onClick={deshacer} disabled={!pasado.length}>Deshacer</button>
          <button type="button" className="btn-mini" onClick={descartar}>Descartar</button>
          <button type="button" className="btn btn-dark" onClick={() => guardar()} disabled={guardando}>{guardando ? 'Guardando…' : <>Guardar cambios <kbd className="tecla">Enter ↵</kbd></>}</button>
        </div>
      )}

      {modal && (
        <TareaModal
          modo={modal.modo} tarea={modal.tareaId ? T[modal.tareaId] : null}
          datos={{ ...base, tareas: actual.tareas, horarios: actual.horarios }}
          agendaId={agenda} personaPorDefecto={ver !== 'todos' ? ver : null} colorDe={colorTarea}
          onGuardar={guardarDesdeModal} onCancelar={() => setModal(null)} onPapelera={aPapelera} />
      )}

      {aviso && <div className="toast" role="status" style={{ bottom: sucio ? 96 : 28 }}>{aviso}</div>}
    </>
  );
}
