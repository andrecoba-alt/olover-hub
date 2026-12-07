// Fechas, festivos de Colombia y huecos libres en la agenda.

const pad = (n) => String(n).padStart(2, '0');
export const iso = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const desdeIso = (s) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
export const sumarDias = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);

const DIAS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
export const hora12 = (h) => `${h > 12 ? h - 12 : h}:00 ${h >= 12 ? 'PM' : 'AM'}`;
export const diaCorto = (s) => { const d = desdeIso(s); return `${DIAS[d.getDay()].slice(0, 3)} ${d.getDate()} ${MESES[d.getMonth()]}`; };

// Hoy en Colombia (aunque el computador esté en otra zona horaria).
export function ahoraBogota() {
  const p = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Bogota', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hour12: false })
    .formatToParts(new Date()).reduce((a, x) => ({ ...a, [x.type]: x.value }), {});
  return { fecha: `${p.year}-${p.month}-${p.day}`, hora: Number(p.hour) % 24 };
}

const cache = {};
export function festivos(y) {
  if (cache[y]) return cache[y];
  const a = y % 19, b = Math.floor(y / 100), c = y % 100, d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30, i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451);
  const pascua = new Date(y, Math.floor((h + l - 7 * m + 114) / 31) - 1, ((h + l - 7 * m + 114) % 31) + 1);
  const alLunes = (x) => sumarDias(x, (8 - x.getDay()) % 7);
  const out = {};
  [[1, 1, 'Año Nuevo'], [5, 1, 'Día del Trabajo'], [7, 20, 'Día de la Independencia'], [8, 7, 'Batalla de Boyacá'], [12, 8, 'Inmaculada Concepción'], [12, 25, 'Navidad']]
    .forEach(([mo, da, n]) => { out[iso(new Date(y, mo - 1, da))] = n; });
  [[1, 6, 'Reyes Magos'], [3, 19, 'San José'], [6, 29, 'San Pedro y San Pablo'], [8, 15, 'Asunción de la Virgen'], [10, 12, 'Día de la Raza'], [11, 1, 'Todos los Santos'], [11, 11, 'Independencia de Cartagena']]
    .forEach(([mo, da, n]) => { out[iso(alLunes(new Date(y, mo - 1, da)))] = n; });
  [[-3, 'Jueves Santo'], [-2, 'Viernes Santo'], [43, 'Ascensión del Señor'], [64, 'Corpus Christi'], [71, 'Sagrado Corazón']]
    .forEach(([dd, n]) => { out[iso(sumarDias(pascua, dd))] = n; });
  cache[y] = out;
  return out;
}
export const festivo = (s) => festivos(Number(s.slice(0, 4)))[s] || '';
export const esHabil = (s) => { const w = desdeIso(s).getDay(); return w >= 1 && w <= 5 && !festivo(s); };

// Primer hueco de `horas` seguidas, de 8 a. m. a 6 p. m., sin almuerzo ni festivos.
// `ocupados` son los horarios ya agendados de esa persona: [{fecha, hora, horas}].
export function primerHueco({ ocupados, almuerzo = 13, horas = 2, dias = 30 }) {
  const n = Math.max(1, Math.min(8, horas));
  const { fecha: hoy, hora: ahora } = ahoraBogota();
  const ocupada = (f, h) => h === almuerzo || ocupados.some((o) => o.fecha === f && h >= o.hora && h < o.hora + o.horas);
  for (let i = 0; i < dias; i++) {
    const f = iso(sumarDias(desdeIso(hoy), i));
    if (!esHabil(f)) continue;
    for (let h = i === 0 ? Math.max(8, ahora + 1) : 8; h + n <= 18; h++) {
      let libre = true;
      for (let j = h; j < h + n; j++) if (ocupada(f, j)) { libre = false; break; }
      if (libre) return { fecha: f, hora: h, horas: n };
    }
  }
  return null;
}
