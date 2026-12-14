// Capacidad real del equipo: cada persona dice cuántos días le toma una pieza.
// Días al mes = (días hábiles del año, sin fines de semana ni festivos de Colombia, − sus vacaciones) ÷ 12.
import { festivos } from './fechas.js';

export function diasHabiles(anio) {
  const fest = festivos(anio);
  let entreSemana = 0; let festEntreSemana = 0;
  for (let d = new Date(anio, 0, 1); d.getFullYear() === anio; d.setDate(d.getDate() + 1)) {
    const w = d.getDay();
    if (w === 0 || w === 6) continue;
    entreSemana += 1;
    const k = `${anio}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    if (fest[k]) festEntreSemana += 1;
  }
  return { entreSemana, festivos: festEntreSemana, habiles: entreSemana - festEntreSemana };
}

export const anioCapacidad = () => {
  const hoy = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Bogota' });
  const y = Number(hoy.slice(0, 4));
  return Number(hoy.slice(5, 7)) === 12 ? y + 1 : y; // en diciembre ya se planea el año siguiente
};

export function modeloCapacidad({ capPersonas = [], tasas = [], familias = [], personas = [], anio = anioCapacidad() }) {
  const cal = diasHabiles(anio);
  const nombre = Object.fromEntries(personas.map((p) => [p.id, p.nombre]));
  const gente = capPersonas.map((c) => {
    const diasMes = Math.max(0, cal.habiles - (Number(c.vacaciones) || 0)) / 12;
    const prod = Number(c.productivo) || 0;
    const hDia = Number(c.horas_dia) || 8;
    // un "día" de pieza es una jornada de 8 h: quien trabaja menos horas tiene menos días completos al mes
    return { ...c, nombre: nombre[c.persona_id] || '—', diasMes, horasMesTotal: diasMes * hDia, horasProd: diasMes * hDia * prod, diasProd: diasMes * (hDia / 8) * prod };
  });
  const porId = Object.fromEntries(gente.map((g) => [g.persona_id, g]));
  const piezasDe = (g, v) => {
    if (!g || !(v > 0)) return 0;
    if (g.unidad === 'por_dia') return v * g.diasMes;
    if (g.unidad === 'por_semana') return (v * g.diasMes) / 5;
    return g.diasProd / v;
  };
  // pasa piezas al mes a la unidad de la persona (para cambiar de unidad sin perder el dato)
  const aUnidad = (g, piezas, unidad = g.unidad) => {
    if (!(piezas > 0)) return '';
    const r = unidad === 'por_dia' ? piezas / g.diasMes : unidad === 'por_semana' ? (piezas * 5) / g.diasMes : g.diasProd / piezas;
    return Math.round(r * 100) / 100;
  };
  const incluidos = gente.filter((g) => g.incluir);
  const valor = (pid, fam) => { const t = tasas.find((x) => x.persona_id === pid && x.familia === fam); return Number(t?.valor ?? t?.dias_pieza) || 0; };
  // piezas al mes de esa persona si todo su tiempo fuera para ese tipo de pieza, según cómo se mide:
  //  días por pieza (sobre su tiempo de producción) · piezas por día · piezas por semana (semanas reales = días del mes ÷ 5)
  const tasa = (pid, fam) => piezasDe(porId[pid], valor(pid, fam));
  const diasPieza = (pid, fam) => { const p = tasa(pid, fam); const g = porId[pid]; return p > 0 && g ? g.diasProd / p : 0; };
  const fam = {};
  familias.forEach((f) => {
    const quienes = incluidos.filter((g) => g.area === f.area && tasa(g.persona_id, f.clave) > 0);
    const piezas = quienes.reduce((s, g) => s + tasa(g.persona_id, f.clave), 0);
    const horas = quienes.reduce((s, g) => s + g.horasProd, 0);
    fam[f.clave] = { ...f, piezasMes: piezas, horasPorPieza: piezas > 0 ? horas / piezas : 0 };
  });
  const areas = {};
  ['animacion', 'diseno', 'audiovisual'].forEach((a) => {
    const g = incluidos.filter((x) => x.area === a);
    const h = g.reduce((s, x) => s + x.horasProd, 0);
    areas[a] = { personas: g.length, horasProd: h, horasPersona: g.length ? h / g.length : 120 };
  });
  return { anio, cal, gente, porId, incluidos, tasa, diasPieza, valor, aUnidad, fam, areas };
}

// Horas reales del equipo para un servicio (si tiene tipo de pieza); si no, las horas guardadas.
export function horasServicio(sv, modelo) {
  if (sv && sv.familia && modelo?.fam[sv.familia]?.horasPorPieza > 0) {
    return Number(sv.equivalencia || 1) * modelo.fam[sv.familia].horasPorPieza;
  }
  return Number(sv?.horas) || 0;
}
