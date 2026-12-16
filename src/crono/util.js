import { desdeIso, esHabil, iso, sumarDias } from '../lib/fechas.js';

// Paleta ordenada para que colores seguidos se distingan bien entre sí.
export const PAL = ['#BFE9E1', '#F8D9B8', '#C9D6FA', '#F6CFE0', '#CBE8B0', '#DCCFF7', '#F5E3A1', '#BDE3F5', '#FFD6CC', '#D7F0C2', '#E7C6EE', '#C8EEF0', '#F3C9C9', '#E2F0B6', '#D5D9F2', '#FBE3C4', '#B9E0CF', '#F2D0D8', '#D9E4F7', '#EADFB4', '#CDE6F7', '#F7D2EE', '#D3EDD8', '#E8DCCB'];
export const SIN_CLIENTE = '#E6E6EA';

export const ESTADOS = [
  { id: 'pendiente', label: 'Pendiente', bg: '#FDEBDD', fg: '#8A3409', dot: '#E8623A' },
  { id: 'asignada', label: 'Asignada', bg: '#DFE9F8', fg: '#0D4A91', dot: '#1565C0' },
  { id: 'revision', label: 'Revisión', bg: '#101523', fg: '#FFFFFF', dot: '#BADB1C' },
  { id: 'terminada', label: 'Terminada', bg: '#BADB1C', fg: '#101523', dot: '#4E6200' },
];
export const EST = Object.fromEntries(ESTADOS.map((e) => [e.id, e]));
export const PRIO = {
  P1: { bg: '#FCE3D9', fg: '#A2330C', hint: 'Urgente' },
  P2: { bg: '#DFE9F8', fg: '#0D4A91', hint: 'Esta semana' },
  P3: { bg: '#EEEEF1', fg: '#45454D', hint: 'Con espacio' },
};
export const DIAS = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie'];
export const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];

export const uid = () => (crypto.randomUUID ? crypto.randomUUID() : 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
  const r = (Math.random() * 16) | 0; return (c === 'x' ? r : (r & 0x3) | 0x8).toString(16);
}));

export const lunesDe = (d) => { const x = new Date(d.getFullYear(), d.getMonth(), d.getDate()); const w = x.getDay(); return sumarDias(x, w === 0 ? -6 : 1 - w); };
export const diasSemana = (lunes) => [0, 1, 2, 3, 4].map((i) => iso(sumarDias(lunes, i)));
export const diaSemana = (fecha) => (desdeIso(fecha).getDay() + 6) % 7; // 0 = lunes

// Días hábiles entre dos fechas (incluidas), sin fines de semana ni festivos.
export function diasHabiles(desde, hasta) {
  const out = [];
  if (!desde || !hasta || hasta < desde) return out;
  for (let d = desdeIso(desde); iso(d) <= hasta; d = sumarDias(d, 1)) if (esHabil(iso(d))) out.push(iso(d));
  return out;
}

// Una jornada completa: de 8 a 6 menos el almuerzo de la persona.
export function tramos(hora, horas, almuerzo) {
  if (horas > 0) return [[hora, horas]];
  const out = [];
  if (almuerzo > 8) out.push([8, almuerzo - 8]);
  if (almuerzo + 1 < 18) out.push([almuerzo + 1, 18 - (almuerzo + 1)]);
  return out;
}

// Bloques de un día entre una hora de inicio y una de fin, saltando la hora de almuerzo.
export function ventana(ini, fin, almuerzo) {
  if (fin <= ini) return [];
  if (almuerzo >= ini && almuerzo < fin) return [[ini, almuerzo - ini], [almuerzo + 1, fin - almuerzo - 1]].filter(([, n]) => n > 0);
  return [[ini, fin - ini]];
}

// Reparte en columnas los bloques que se cruzan en el mismo día.
export function carriles(bloques) {
  const arr = [...bloques].sort((a, b) => a.hora - b.hora || b.horas - a.horas);
  const out = []; let grupo = []; let fin = -1;
  const cerrar = () => {
    const finales = [];
    grupo.forEach((b) => { let i = finales.findIndex((f) => f <= b.hora); if (i < 0) { i = finales.length; finales.push(0); } finales[i] = b.hora + b.horas; b.carril = i; });
    grupo.forEach((b) => { b.carriles = finales.length; out.push(b); });
    grupo = [];
  };
  arr.forEach((b) => { if (grupo.length && b.hora >= fin) { cerrar(); fin = -1; } grupo.push(b); fin = Math.max(fin, b.hora + b.horas); });
  if (grupo.length) cerrar();
  return out;
}

export const etiquetaSemana = (lunes) => {
  const v = sumarDias(lunes, 4);
  const a = lunes.getMonth() === v.getMonth() ? `${lunes.getDate()}` : `${lunes.getDate()} ${MESES[lunes.getMonth()]}`;
  return `${a} – ${v.getDate()} ${MESES[v.getMonth()]} ${v.getFullYear()}`;
};
