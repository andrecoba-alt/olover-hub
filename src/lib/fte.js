// Calculadora FTE (equivalente de tiempo completo).
// Piezas al mes que pide el cliente ÷ (piezas que hace una persona al día × días hábiles del mes) = FTE de ese rol.
// Costo de 1 FTE = valor mensual de la persona × (1 + carga de prestaciones y seguridad social)
//                  + su parte de los gastos generales del estudio.
// Tarifa por FTE = costo ÷ (1 − margen).

export const CARGAS = [
  { id: 'empleado', nombre: 'Empleado con prestaciones y seguridad social', pct: 38.35,
    ayuda: 'Prima 8,33 % + cesantías 8,33 % + intereses 1 % + vacaciones 4,17 % + pensión 12 % + caja 4 % + ARL 0,52 %. Supone que la empresa está exonerada de salud y parafiscales (sueldos de menos de 10 salarios mínimos). Si no lo está, súbelo a 51,85 %. Confírmalo con Manu.' },
  { id: 'contratista', nombre: 'Contratista (su seguridad social ya va en su valor)', pct: 0,
    ayuda: 'La persona paga su propia seguridad social con lo que factura.' },
  { id: 'proveedor', nombre: 'Proveedor externo (valor fijo al mes)', pct: 0,
    ayuda: 'Lo que te cobra al mes por estar disponible.' },
  { id: 'incluido', nombre: 'El valor ya incluye todo', pct: 0,
    ayuda: 'Usa esto si el valor que escribiste ya es el costo total para la empresa.' },
];

let n = 0;
export const nid = () => `${Date.now().toString(36)}${(n++).toString(36)}`;

// Valores de partida: presupuesto 2027 (Finanzas) y la capacidad que ya conoces del equipo.
export function escenarioBase() {
  return {
    general: {
      horas: 160, dias: 20, ajustes: 15, margen: 30, iva: 19, renta: 35, meses: 12, paso: 0.05,
      gastos: 23642347, fteEstudio: 4.5, plus: '',
    },
    roles: [
      { id: nid(), nombre: 'Diseño gráfico', modo: 'piezas', valor: 3794000, carga: 'empleado', cargaPct: 38.35, gastos: true, margen: '', fteFijo: 1, fteManual: '',
        piezas: [
          { id: nid(), nombre: 'Piezas estáticas (posts, banners)', pide: 86, hace: 50 },
          { id: nid(), nombre: 'Adaptaciones de formato', pide: 86, hace: 100 },
        ] },
      { id: nid(), nombre: 'Animación y motion', modo: 'piezas', valor: 4878000, carga: 'empleado', cargaPct: 38.35, gastos: true, margen: '', fteFijo: 1, fteManual: '',
        piezas: [
          { id: nid(), nombre: 'Videos animados', pide: 17, hace: 20 },
          { id: nid(), nombre: 'Reels', pide: 32, hace: 15 },
        ] },
      { id: nid(), nombre: 'Copy y contenido digital', sumaPiezas: false, modo: 'piezas', valor: '', carga: 'empleado', cargaPct: 38.35, gastos: true, margen: '', fteFijo: 0.5, fteManual: '',
        piezas: [{ id: nid(), nombre: 'Copys', pide: 0, hace: '' }] },
      { id: nid(), nombre: 'Producción audiovisual', modo: 'bolsa', valor: 6000000, carga: 'proveedor', cargaPct: 0, gastos: false, margen: 0, fteFijo: 1, fteManual: '',
        horasBolsa: 20, horasRegalo: 4, tarifaHora: 450000, sumaPiezas: false, piezas: [] },
      { id: nid(), nombre: 'Dirección creativa y cuenta', modo: 'fijo', valor: 11547965, carga: 'incluido', cargaPct: 0, gastos: false, margen: '', fteFijo: 0.25, fteManual: '',
        piezas: [] },
    ],
  };
}

export function rolVacio(nombre = 'Nuevo rol') {
  return { id: nid(), nombre, modo: 'piezas', valor: '', carga: 'empleado', cargaPct: 38.35, gastos: true, margen: '', fteFijo: 1, fteManual: '',
    piezas: [{ id: nid(), nombre: 'Piezas', pide: 0, hace: '' }] };
}

const num = (x) => (x === '' || x === null || x === undefined ? NaN : Number(x));
const arriba = (x, paso) => (x <= 0 ? 0 : Math.ceil(x / paso - 1e-9) * paso);
export const redondear = (x, a = 10000) => Math.round(x / a) * a;

function calcularBolsa(r, g) {
  const valor = Number(r.valor) || 0;
  const inc = Number(r.horasBolsa) || 0; const regalo = Number(r.horasRegalo) || 0;
  const margen = (Number.isFinite(num(r.margen)) ? num(r.margen) : Number(g.margen) || 0) / 100;
  const precio = margen < 1 ? redondear(valor / (1 - margen)) : 0;
  const referencia = inc * (Number(r.tarifaHora) || 0);
  const faltan = valor > 0 ? [] : ['el valor mensual'];
  return {
    id: r.id, nombre: r.nombre, modo: 'bolsa', piezas: [], totalPiezas: 0, base: 0, necesario: 0, fte: 0, faltan,
    costoPersona: valor, gastosFte: 0, costoFte: valor, margen, tarifaFte: precio, costo: valor, precio, utilidad: precio - valor,
    horas: inc + regalo, horasBolsa: inc, horasRegalo: regalo, referencia, ahorro: referencia - precio,
    valorRegalo: regalo * (Number(r.tarifaHora) || 0), uso: 0, porPieza: 0, personas: 0, apoyo: 0,
  };
}

// Días hábiles de un mes (ya sin festivos). Lo que hace una persona se escribe por día.
export const diasMes = (g) => Number(g.dias) || 20;
// Piezas que hace una persona en un día. Los escenarios viejos guardaban «al mes» (con 20 días).
export const haceAlDia = (p, g) => {
  if (p.haceDia !== undefined && p.haceDia !== '' && p.haceDia !== null) return Number(p.haceDia) || 0;
  const m = Number(p.hace);
  return m > 0 ? m / 20 : 0;
};

export function calcularRol(r, g) {
  if (r.modo === 'bolsa') return calcularBolsa(r, g);
  const ajustes = (Number(g.ajustes) || 0) / 100;
  const paso = Number(g.paso) || 0.05;
  let base = 0; let faltan = [];
  const piezas = (r.piezas || []).map((p) => {
    const pide = Number(p.pide) || 0;
    const dia = haceAlDia(p, g);
    const hace = dia > 0 ? dia * diasMes(g) : 0;
    const fte = pide > 0 && hace > 0 ? pide / hace : 0;
    if (pide > 0 && !(hace > 0)) faltan.push(`cuántas ${p.nombre.toLowerCase()} hace una persona al día`);
    base += fte;
    return { ...p, fte, haceDia: dia, dias: dia > 0 ? pide / dia : 0 };
  });
  const totalPiezas = piezas.reduce((s, p) => s + (Number(p.pide) || 0), 0);
  const necesario = r.modo === 'fijo' ? Number(r.fteFijo) || 0 : base * (1 + ajustes);
  const manual = num(r.fteManual);
  const fte = r.modo === 'fijo' ? necesario : Number.isFinite(manual) ? manual : arriba(necesario, paso);
  const valor = num(r.valor);
  if (!(valor > 0) && fte > 0) faltan.push('el valor mensual de la persona');
  const carga = (Number(r.cargaPct) || 0) / 100;
  const gastosFte = r.gastos ? (Number(g.gastos) || 0) / (Number(g.fteEstudio) || 1) : 0;
  const costoPersona = (valor > 0 ? valor : 0) * (1 + carga);
  const costoFte = costoPersona + gastosFte;
  const margen = (Number.isFinite(num(r.margen)) ? num(r.margen) : Number(g.margen) || 0) / 100;
  const tarifaFte = margen < 1 ? redondear(costoFte / (1 - margen)) : 0;
  const costo = fte * costoFte;
  const precio = Math.round(fte * tarifaFte);
  const personas = Math.floor(fte + 1e-9);
  const apoyo = Math.round((fte - personas) * 100);
  return {
    id: r.id, nombre: r.nombre, modo: r.modo, piezas, totalPiezas, base, necesario, fte, faltan,
    costoPersona, gastosFte, costoFte, margen, tarifaFte, costo, precio, utilidad: precio - costo,
    horas: fte * (Number(g.horas) || 0),
    uso: fte > 0 ? necesario / fte : 0,
    porPieza: totalPiezas > 0 ? precio / totalPiezas : 0,
    personas, apoyo,
  };
}

export function equipoTexto(c) {
  if (!c.fte) return '—';
  if (c.personas === 0) return `1 persona al ${c.apoyo} %`;
  const a = c.personas === 1 ? '1 persona al 100 %' : `${c.personas} personas al 100 %`;
  return c.apoyo > 0 ? `${a} + apoyo al ${c.apoyo} %` : a;
}

export function calcular(datos) {
  const g0 = datos.general;
  // Si este cliente solo ya ocupa más FTE que los que tiene hoy el estudio, los gastos se reparten
  // entre esos FTE (el equipo tendría que crecer); así no se cobran los gastos más de una vez.
  const fteConGastos = datos.roles.reduce((s, r) => s + (r.gastos ? calcularRol(r, g0).fte : 0), 0);
  const base = Number(g0.fteEstudio) || 1;
  const reparto = Math.max(base, fteConGastos);
  const g = { ...g0, fteEstudio: reparto };
  const roles = datos.roles.map((r) => calcularRol(r, g));
  const precio = roles.reduce((s, r) => s + r.precio, 0);
  const costo = roles.reduce((s, r) => s + r.costo, 0);
  const fte = roles.reduce((s, r) => s + r.fte, 0);
  const utilidad = precio - costo;
  const iva = Math.round(precio * (Number(g.iva) || 0) / 100);
  const meses = Number(g.meses) || 12;
  return {
    roles, precio, costo, fte, utilidad, iva, total: precio + iva,
    margenReal: precio > 0 ? utilidad / precio : 0,
    utilidadNeta: utilidad * (1 - (Number(g.renta) || 0) / 100),
    piezas: roles.reduce((t, r, i) => t + (r.modo === 'piezas' && datos.roles[i].sumaPiezas !== false ? r.totalPiezas : 0), 0),
    anual: precio * meses, horas: roles.reduce((s, r) => s + r.horas, 0),
    gastosFte: (Number(g.gastos) || 0) / reparto, reparto, crece: reparto > base + 1e-9,
  };
}
