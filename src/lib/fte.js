// Calculadora FTE (equivalente de tiempo completo) — todo se mide por DEDICACIÓN.
// Cada persona del equipo tiene un costo de tiempo completo (valor + prestaciones y seguridad social).
// Al cliente se le dedica una fracción de esa persona (1 = tiempo completo, 0,5 = medio tiempo).
// Costo para OLOVER = costo de la persona × dedicación + la parte de gastos del estudio que le toca a este cliente.
// El costo se divide entre la tasa de utilización (p. ej. 90 %) para cubrir el tiempo no facturable.
// Valor para el cliente = costo ÷ (1 − margen). Utilidad = valor − costo.
// Las piezas son lo que esa dedicación alcanza a entregar: sirven para revisar que el tiempo alcance y para ver el valor por pieza.
// Los proveedores externos (como el productor audiovisual) van aparte: un valor fijo al mes por unas horas incluidas.

export const CARGAS = [
  { id: 'empleado', nombre: 'Empleado con prestaciones y seguridad social', corto: 'Con prestaciones (empleado)', pct: 38.35,
    ayuda: 'Prima 8,33 % + cesantías 8,33 % + intereses 1 % + vacaciones 4,17 % + pensión 12 % + caja 4 % + ARL 0,52 %. Supone que la empresa está exonerada de salud y parafiscales (sueldos de menos de 10 salarios mínimos). Si no lo está, súbelo a 51,85 %. Confírmalo con Manu.' },
  { id: 'contratista', nombre: 'Contratista (su seguridad social ya va en su valor)', corto: 'Contratista', pct: 0,
    ayuda: 'La persona paga su propia seguridad social con lo que factura.' },
  { id: 'incluido', nombre: 'El valor ya incluye todo', corto: 'El valor ya incluye todo', pct: 0,
    ayuda: 'Usa esto si el valor que escribiste ya es el costo total para la empresa.' },
];

let n = 0;
export const nid = () => `${Date.now().toString(36)}${(n++).toString(36)}`;

export const diasMes = (g) => Number(g.dias) || 20;
const num = (x) => (x === '' || x === null || x === undefined ? NaN : Number(x));
export const redondear = (x, a = 10000) => Math.round(x / a) * a;
const arriba = (x, paso = 0.05) => (x <= 0 ? 0 : Math.ceil(x / paso - 1e-9) * paso);

// Piezas que hace una persona en un día. Los escenarios viejos guardaban «al mes» (con 20 días).
export const haceAlDia = (p) => {
  if (p.haceDia !== undefined && p.haceDia !== '' && p.haceDia !== null) return Number(p.haceDia) || 0;
  const m = Number(p.hace);
  return m > 0 ? m / 20 : 0;
};

// Cada rol del equipo tiene una o varias personas, cada una con su dedicación, su valor y su vinculación
// (por ejemplo, 2 animadores con prestaciones y 1 contratista).
export function integrante(valor = '', carga = 'empleado', dedicacion = 1, nombre = '') {
  const t = CARGAS.find((x) => x.id === carga) || CARGAS[0];
  return { id: nid(), nombre, dedicacion, valor, carga: t.id, cargaPct: t.pct };
}
export const personasDe = (r) => (Array.isArray(r.personas) && r.personas.length
  ? r.personas
  : [{ id: `${r.id}-p`, nombre: '', dedicacion: Number(r.dedicacion) || 0, valor: r.valor, carga: r.carga || 'empleado', cargaPct: r.cargaPct ?? 38.35 }]);
export const dedicacionDe = (r) => personasDe(r).reduce((s, p) => s + (Number(p.dedicacion) || 0), 0);

export function personaVacia(nombre = 'Nueva persona') {
  return { id: nid(), tipo: 'equipo', nombre, personas: [integrante()], gastos: true, margen: '', sumaPiezas: true,
    piezas: [{ id: nid(), nombre: 'Piezas', pide: 0, haceDia: '' }] };
}
export function proveedorVacio(nombre = 'Proveedor') {
  return { id: nid(), tipo: 'proveedor', nombre, valor: '', horasBolsa: 0, horasRegalo: 0, tarifaHora: '', margen: 0, piezas: [] };
}

// Valores de partida: presupuesto 2027 (Finanzas) y la capacidad que ya conoces del equipo.
export function escenarioBase() {
  const P = (nombre, pide, haceDia) => ({ id: nid(), nombre, pide, haceDia });
  return {
    general: { horas: 160, dias: 20, ajustes: 15, utilizacion: 90, margen: 30, iva: 19, renta: 35, meses: 12, gastos: 23642347, fteEstudio: 6, parteGastos: '', plus: '' },
    roles: [
      { ...personaVacia('Diseño gráfico'), personas: [integrante(3794000, 'empleado'), integrante(3794000, 'contratista')], piezas: [P('Posts y piezas desde cero', 60, 4), P('Adaptaciones', 40, 12)] },
      { ...personaVacia('Animación y edición de video'), personas: [integrante(4878000, 'empleado'), integrante(4878000, 'empleado')], piezas: [P('Reels', 45, 2), P('Adaptaciones de video', 30, 6)] },
      { ...personaVacia('Copy y contenido digital'), personas: [integrante('', 'empleado')], sumaPiezas: false, piezas: [P('Copys y guiones', 60, 4)] },
      { ...proveedorVacio('Producción audiovisual'), valor: 6000000, horasBolsa: 20, horasRegalo: 4, tarifaHora: 450000 },
      { ...personaVacia('Dirección creativa y cuenta'), personas: [integrante(11547965, 'incluido', 0.5)], gastos: false, piezas: [] },
    ],
  };
}

// Pasa los escenarios de la versión anterior (por piezas / dedicación fija / bolsa) a la de dedicación.
export function normalizar(datos) {
  const d = structuredClone(datos);
  d.general = { ...escenarioBase().general, ...(d.general || {}) };
  d.roles = (d.roles || []).map((r0) => {
    const r = migrarModo(r0, d.general);
    if (r.tipo !== 'equipo') return r;
    return { ...r, personas: personasDe(r).map((p) => ({ ...p })) };
  });
  return d;
}

function migrarModo(r, general) {
  {
    if (r.tipo) return r;
    if (r.modo === 'bolsa') return { ...r, tipo: 'proveedor' };
    let ded = 1;
    if (r.modo === 'fijo') ded = Number(r.fteFijo) || 0;
    else if (Number.isFinite(num(r.fteManual))) ded = num(r.fteManual);
    else {
      const g = general;
      const base = (r.piezas || []).reduce((s, p) => { const dia = haceAlDia(p); return s + (dia > 0 ? (Number(p.pide) || 0) / dia : 0); }, 0) / diasMes(g);
      ded = arriba(base * (1 + (Number(g.ajustes) || 0) / 100));
    }
    const carga = r.carga === 'proveedor' ? 'incluido' : r.carga;
    return { ...r, tipo: 'equipo', dedicacion: Math.round(ded * 100) / 100, carga, piezas: r.piezas || [] };
  }
}

function piezasDe(r, g) {
  const piezas = (r.piezas || []).map((p) => {
    const dia = haceAlDia(p); const pide = Number(p.pide) || 0;
    return { ...p, haceDia: dia, dias: dia > 0 ? pide / dia : 0, falta: pide > 0 && !(dia > 0) };
  });
  const totalPiezas = piezas.reduce((s, p) => s + (Number(p.pide) || 0), 0);
  const diasUsados = piezas.reduce((s, p) => s + p.dias, 0);
  const sugerido = arriba((diasUsados / diasMes(g)) * (1 + (Number(g.ajustes) || 0) / 100));
  return { piezas, totalPiezas, diasUsados, sugerido };
}

export function equipoTexto(ded) {
  const d = Number(ded) || 0;
  if (!d) return '—';
  const personas = Math.floor(d + 1e-9);
  const apoyo = Math.round((d - personas) * 100);
  if (personas === 0) return `1 persona al ${apoyo} %`;
  const a = personas === 1 ? '1 persona de tiempo completo' : `${personas} personas de tiempo completo`;
  return apoyo > 0 ? `${a} + 1 al ${apoyo} %` : a;
}

export function calcular(datosCrudos) {
  const datos = normalizar(datosCrudos);
  const g = datos.general;
  const dias = diasMes(g);
  const margenDe = (r) => (Number.isFinite(num(r.margen)) ? num(r.margen) : Number(g.margen) || 0) / 100;

  // Gastos generales: este cliente asume una parte, según cuánto del equipo del estudio ocupa (o el % que escribas).
  const fteConGastos = datos.roles.reduce((s, r) => s + (r.tipo === 'equipo' && r.gastos ? dedicacionDe(r) : 0), 0);
  const fteEstudio = Number(g.fteEstudio) || 0;
  const parteAuto = fteEstudio > 0 ? Math.min(1, fteConGastos / fteEstudio) : 1;
  const parteManual = num(g.parteGastos);
  const parte = Number.isFinite(parteManual) ? Math.max(0, Math.min(100, parteManual)) / 100 : parteAuto;
  const gastosCliente = (Number(g.gastos) || 0) * parte;

  const roles = datos.roles.map((r) => {
    const m = margenDe(r);
    if (r.tipo === 'proveedor') {
      const valor = Number(r.valor) || 0;
      const inc = Number(r.horasBolsa) || 0; const regalo = Number(r.horasRegalo) || 0;
      const precio = m < 1 ? redondear(valor / (1 - m)) : 0;
      const referencia = inc * (Number(r.tarifaHora) || 0);
      return {
        id: r.id, nombre: r.nombre, tipo: 'proveedor', dedicacion: 0, horas: inc + regalo, horasBolsa: inc, horasRegalo: regalo,
        costoPersona: valor, gastosRol: 0, noFacturable: 0, costo: valor, precio, utilidad: precio - valor, margen: m,
        referencia, ahorro: referencia - precio, valorRegalo: regalo * (Number(r.tarifaHora) || 0),
        piezas: [], totalPiezas: 0, faltan: valor > 0 ? [] : ['lo que te cuesta al mes'],
      };
    }
    const personas = personasDe(r).map((p) => {
      const pd = Number(p.dedicacion) || 0; const v = Number(p.valor) || 0;
      const costo1 = v * (1 + (Number(p.cargaPct) || 0) / 100);
      return { ...p, dedicacion: pd, valor: v, costo1, costo: costo1 * pd };
    });
    const ded = personas.reduce((t, p) => t + p.dedicacion, 0);
    const costoPersona = personas.reduce((t, p) => t + p.costo, 0);
    const costoPersona1 = ded > 0 ? costoPersona / ded : 0; // promedio de una persona de tiempo completo
    const valor = ded > 0 ? personas.reduce((t, p) => t + p.valor * p.dedicacion, 0) / ded : 0;
    const gastosRol = r.gastos && fteConGastos > 0 ? gastosCliente * (ded / fteConGastos) : 0;
    // Tiempo no facturable: nadie trabaja el 100 % para el cliente (reuniones internas, incapacidades, tiempos muertos).
    // Con 90 % de utilización, el costo se divide entre 0,90 para cubrir ese 10 %.
    const util = Math.min(100, Math.max(50, Number(g.utilizacion) || 100)) / 100;
    const noFacturable = (costoPersona + gastosRol) * (1 / util - 1);
    const costo = costoPersona + gastosRol + noFacturable;
    const precio = m < 1 ? redondear(costo / (1 - m)) : 0;
    const pz = piezasDe(r, g);
    const diasDisponibles = ded * dias;
    const faltan = [];
    if (personas.some((p) => p.dedicacion > 0 && !(p.valor > 0))) faltan.push('el valor mensual de cada persona');
    pz.piezas.filter((p) => p.falta).forEach((p) => faltan.push(`cuántas ${p.nombre.toLowerCase()} hace una persona al día`));
    return {
      id: r.id, nombre: r.nombre, tipo: 'equipo', dedicacion: ded, personas, horas: ded * (Number(g.horas) || 0),
      costoPersona1, costoPersona, gastosRol, noFacturable, costo, precio, utilidad: precio - costo, margen: m,
      tarifaFte: ded > 0 ? precio / ded : 0,
      utilidadPorPersona: ded > 0 ? (precio - costo) / ded : 0,
      costoPorPersona: ded > 0 ? costo / ded : 0,
      tercios: valor * 3 * ded,
      ...pz, diasDisponibles,
      uso: diasDisponibles > 0 ? (pz.diasUsados * (1 + (Number(g.ajustes) || 0) / 100)) / diasDisponibles : 0,
      porPieza: pz.totalPiezas > 0 ? precio / pz.totalPiezas : 0,
      porPersonaMes: ded > 0 ? pz.totalPiezas / ded : 0,
      sumaPiezas: r.sumaPiezas !== false,
      faltan,
    };
  });

  const precio = roles.reduce((s, r) => s + r.precio, 0);
  const costo = roles.reduce((s, r) => s + r.costo, 0);
  const utilidad = precio - costo;
  const iva = Math.round(precio * (Number(g.iva) || 0) / 100);
  const meses = Number(g.meses) || 12;
  return {
    datos, roles, precio, costo, utilidad, iva, total: precio + iva,
    margenReal: precio > 0 ? utilidad / precio : 0,
    utilidadNeta: utilidad * (1 - (Number(g.renta) || 0) / 100),
    anual: precio * meses,
    fte: roles.reduce((s, r) => s + r.dedicacion, 0),
    horas: roles.reduce((s, r) => s + r.horas, 0),
    piezas: roles.reduce((s, r) => s + (r.tipo === 'equipo' && r.sumaPiezas ? r.totalPiezas : 0), 0),
    noFacturable: roles.reduce((s, r) => s + (r.noFacturable || 0), 0),
    fteConGastos, fteEstudio, parte, parteAuto, manual: Number.isFinite(parteManual), gastosCliente,
  };
}
