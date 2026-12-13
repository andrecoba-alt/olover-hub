// Capacidad real del equipo a partir de cuántas piezas saca cada persona al mes.
// horas por pieza del equipo = horas de producción de quienes la hacen ÷ piezas que sacan entre todos.

export function modeloCapacidad({ capPersonas = [], tasas = [], familias = [], personas = [] }) {
  const nombre = Object.fromEntries(personas.map((p) => [p.id, p.nombre]));
  const gente = capPersonas.map((c) => ({ ...c, nombre: nombre[c.persona_id] || '—', horasProd: Number(c.horas_mes) * Number(c.productivo) }));
  const incluidos = gente.filter((g) => g.incluir);
  const tasa = (pid, fam) => Number(tasas.find((t) => t.persona_id === pid && t.familia === fam)?.piezas_mes) || 0;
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
    areas[a] = { personas: g.length, horasProd: g.reduce((s, x) => s + x.horasProd, 0), horasPersona: g.length ? g.reduce((s, x) => s + x.horasProd, 0) / g.length : 128 };
  });
  return { gente, incluidos, tasa, fam, areas };
}

// Horas reales del equipo para un servicio (si tiene tipo de pieza); si no, las horas guardadas.
export function horasServicio(sv, modelo) {
  if (sv && sv.familia && modelo?.fam[sv.familia]?.horasPorPieza > 0) {
    return Number(sv.equivalencia || 1) * modelo.fam[sv.familia].horasPorPieza;
  }
  return Number(sv?.horas) || 0;
}
