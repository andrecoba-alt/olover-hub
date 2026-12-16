// Carga y guardado del cronograma.
// La pantalla trabaja sobre una copia local; "Guardar cambios" compara con lo último guardado
// y manda a Supabase solo las diferencias.
import { supabase } from '../lib/supabase.js';
import { ahoraBogota, desdeIso, iso, sumarDias } from '../lib/fechas.js';

export const CAMPOS_TAREA = ['id', 'padre_id', 'agenda_id', 'cliente_id', 'titulo', 'estado', 'prioridad', 'instrucciones', 'links', 'entregable', 'recurrencia', 'entrega', 'solicitud_id', 'posicion', 'eliminada_at', 'created_at', 'privada_de', 'fee_paquete_id', 'fee_servicio', 'fee_cantidad', 'fee_creditos', 'origen_id', 'pedido_por', 'pedido_email', 'pedido_asunto'];
export const CAMPOS_HORARIO = ['id', 'tarea_id', 'persona_id', 'fecha', 'hora', 'horas'];

const tomar = (o, campos) => Object.fromEntries(campos.filter((c) => c in o).map((c) => [c, o[c] ?? null]));
const igual = (a, b, campos) => JSON.stringify(tomar(a, campos)) === JSON.stringify(tomar(b, campos));

export async function cargarTodo() {
  const hoy = desdeIso(ahoraBogota().fecha);
  const desde = iso(sumarDias(hoy, -180));
  const hace30 = new Date(Date.now() - 30 * 86400000).toISOString();
  const [ag, pe, cl, ta, ho, ev] = await Promise.all([
    supabase.from('agendas').select('id, nombre, posicion').order('posicion'),
    supabase.from('personas').select('*').eq('activo', true).order('posicion'),
    supabase.from('clientes').select('id, nombre, color, posicion').eq('activo', true).order('posicion'),
    supabase.from('tareas').select(CAMPOS_TAREA.join(', ')).or(`eliminada_at.is.null,eliminada_at.gt.${hace30}`).order('created_at').limit(5000),
    supabase.from('horarios').select(CAMPOS_HORARIO.join(', ')).gte('fecha', desde).limit(10000),
    supabase.from('eventos_calendario').select('id, persona_id, fecha, hora, horas, titulo, enlace').gte('fecha', iso(sumarDias(hoy, -60))).limit(5000),
  ]);
  // Si la columna de privacidad aún no existe en la base, se carga sin ella.
  // (igual con las columnas de fees)
  if (ta.error && /privada_de|fee_|origen_id|pedido_/.test(ta.error.message || '')) {
    Object.assign(ta, await supabase.from('tareas').select(CAMPOS_TAREA.filter((c) => c !== 'privada_de' && c !== 'origen_id' && !c.startsWith('pedido_') && !c.startsWith('fee_')).join(', ')).or(`eliminada_at.is.null,eliminada_at.gt.${hace30}`).order('created_at').limit(5000));
  }
  const error = ag.error || pe.error || cl.error || ta.error || ho.error;
  if (error) throw error;
  return {
    agendas: ag.data, personas: pe.data, clientes: cl.data,
    tareas: ta.data, horarios: ho.data,
    eventos: ev.error ? [] : ev.data, // si la tabla del calendario aún no existe, seguimos sin eventos
  };
}

// Manda a Supabase lo que cambió entre "antes" (lo guardado) y "ahora" (la copia local).
export async function guardarCambios(antes, ahora) {
  const mapa = (arr) => new Map(arr.map((x) => [x.id, x]));
  const tA = mapa(antes.tareas), tN = mapa(ahora.tareas), hA = mapa(antes.horarios), hN = mapa(ahora.horarios);

  const tareasNuevas = ahora.tareas.filter((t) => !tA.has(t.id))
    .sort((a, b) => (a.padre_id ? 1 : 0) - (b.padre_id ? 1 : 0)); // primero las madres
  const tareasCambiadas = ahora.tareas.filter((t) => tA.has(t.id) && !igual(t, tA.get(t.id), CAMPOS_TAREA));
  const tareasBorradas = antes.tareas.filter((t) => !tN.has(t.id));
  const horNuevos = ahora.horarios.filter((h) => !hA.has(h.id));
  const horCambiados = ahora.horarios.filter((h) => hA.has(h.id) && !igual(h, hA.get(h.id), CAMPOS_HORARIO));
  const horBorrados = antes.horarios.filter((h) => !hN.has(h.id));

  const sinFecha = (t) => { const o = tomar(t, CAMPOS_TAREA); delete o.created_at; return o; };
  const ok = (r) => { if (r.error) throw r.error; };

  for (const grupo of [tareasNuevas.filter((t) => !t.padre_id), tareasNuevas.filter((t) => t.padre_id)]) {
    if (grupo.length) ok(await supabase.from('tareas').insert(grupo.map(sinFecha)));
  }
  for (const t of tareasCambiadas) ok(await supabase.from('tareas').update(sinFecha(t)).eq('id', t.id));
  if (horBorrados.length) ok(await supabase.from('horarios').delete().in('id', horBorrados.map((h) => h.id)));
  if (horNuevos.length) ok(await supabase.from('horarios').insert(horNuevos.map((h) => tomar(h, CAMPOS_HORARIO))));
  for (const h of horCambiados) ok(await supabase.from('horarios').update(tomar(h, CAMPOS_HORARIO)).eq('id', h.id));
  if (tareasBorradas.length) ok(await supabase.from('tareas').delete().in('id', tareasBorradas.map((t) => t.id)));

  return tareasNuevas.length + tareasCambiadas.length + tareasBorradas.length + horNuevos.length + horCambiados.length + horBorrados.length;
}

// Agenda privada: las tareas de Administración que solo tienen a "yo" (la persona privada) asignada
// quedan visibles solo para esa persona. Si se le asignan a alguien más, dejan de ser privadas.
export const AGENDA_ADMIN = 'administracion';
export function aplicarPrivacidad(antes, ahora, yo) {
  if (!yo) return ahora;
  const guardadas = new Set(antes.tareas.map((t) => t.id));
  const privacidad = {};
  ahora.tareas.filter((t) => !t.padre_id && t.agenda_id === AGENDA_ADMIN).forEach((raiz) => {
    const fam = new Set(ahora.tareas.filter((t) => t.id === raiz.id || t.padre_id === raiz.id).map((t) => t.id));
    const asignados = new Set(ahora.horarios.filter((h) => fam.has(h.tarea_id)).map((h) => h.persona_id));
    ahora.tareas.forEach((t) => { if (fam.has(t.id)) (t.recurrencia?.personas || []).forEach((p) => asignados.add(p)); });
    let priv;
    if (asignados.size) priv = [...asignados].every((p) => p === yo.id) ? yo.email : null;
    else priv = guardadas.has(raiz.id) ? (raiz.privada_de ?? null) : yo.email;
    fam.forEach((id) => { privacidad[id] = priv; });
  });
  let cambio = false;
  const tareas = ahora.tareas.map((t) => {
    if (!(t.id in privacidad) || (t.privada_de ?? null) === privacidad[t.id]) return t;
    cambio = true;
    return { ...t, privada_de: privacidad[t.id] };
  });
  return cambio ? { ...ahora, tareas } : ahora;
}
