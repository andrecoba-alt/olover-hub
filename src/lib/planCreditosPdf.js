// PDF de un solo plan de créditos (formato de la cotización) y unión de varios PDF en uno.
import { generarCotizacionPdf } from './cotizacionPdf.js';
import { cop, fechaLarga, hoyBogota } from './moneda.js';
import { bolsaRodaje } from './rodaje.js';
import { mezclaEjemplo } from './ejemploMezcla.js';

const num1 = (n) => (Math.round((Number(n) || 0) * 10) / 10).toLocaleString('es-CO', { maximumFractionDigits: 1 });
const crTxt = (n) => `${num1(n)} ${Number(n) === 1 ? 'crédito' : 'créditos'}`;

const finVigencia = (inicio, meses) => {
  if (!inicio) return '';
  const f = new Date(inicio + 'T12:00:00');
  f.setMonth(f.getMonth() + (Number(meses) || 12)); f.setDate(f.getDate() - 1);
  return f.toISOString().slice(0, 10);
};

/** Líneas del ejemplo con sus créditos calculados desde el servicio elegido. */
export function lineasEjemplo(ejemplo, items) {
  return (ejemplo || []).filter((e) => Number(e.cantidad) > 0 && (e.texto || '').trim()).map((e) => {
    const it = (items || []).find((x) => x.concepto === e.concepto);
    const creditos = it
      ? Math.round(Number(e.cantidad) * (Number(e.unidades) || 1) * Number(it.creditos_unidad) * 10) / 10
      : Number(e.creditos) || 0;
    return { ...e, cantidad: Number(e.cantidad), unidades: Number(e.unidades) || 1, texto: e.texto.trim(), creditos };
  });
}

/**
 * pq: paquete con creditos, precio, presupuesto, valor_credito, descuento, meses, inicio, notas, nombre, ejemplo
 * items: [{ concepto, descripcion, cantidad, creditos_unidad }]
 */
export function generarPlanCreditosPdf({ pq, items, cliente, ajCot, logo, marca, olocoin, servicios = [], tarifasRodaje = null }) {
  const validos = (items || []).filter((it) => (it.concepto || '').trim());
  const creditos = Number(pq.creditos) || 0;
  const precio = Math.round(Number(pq.precio) || 0);
  const vc = Number(pq.valor_credito) || 1;
  const desc = Number(pq.descuento) || 0;
  const valorCreditoReal = creditos > 0 ? precio / creditos : vc * (1 - desc);
  const valorDe = (cr) => Math.round(Number(cr) * valorCreditoReal);
  const creditosPiezas = validos.reduce((t, it) => t + Number(it.cantidad || 0) * Number(it.creditos_unidad || 0), 0);
  const restantes = creditos - creditosPiezas;
  const porPresupuesto = Number(pq.presupuesto) > 0;

  // Precio de cada pieza fuera del plan: el "antes" escrito a mano o el valor del servicio en Tarifas
  const svDe = Object.fromEntries((servicios || []).map((x) => [x.id, x]));
  const etAntes = (pq.ahorro_etiqueta || '').trim() || 'Fuera del plan';
  const antesDe = (it) => (Number(it.precio_antes) > 0 ? Number(it.precio_antes) : Number(svDe[it.servicio_id]?.valor) || 0);
  const filas = validos.map((it) => ({
    concepto: it.concepto,
    notas: it.descripcion || '',
    precio: valorDe(it.creditos_unidad),
    unidadTexto: crTxt(it.creditos_unidad), // el valor unitario se muestra en créditos; el total sigue en pesos
    cantidad: Number(it.cantidad) || 0,
    soloReferencia: !(Number(it.cantidad) > 0),
    _antes: { antes: antesDe(it), etiqueta: etAntes },
  }));
  if (porPresupuesto && restantes > 0.05) {
    filas.push({ concepto: 'Créditos libres para otros servicios del plan', notas: 'Se usan en lo que necesites, según los créditos de cada servicio.', precio: Math.round(valorCreditoReal), cantidad: Math.round(restantes * 10) / 10 });
  }
  // Ajuste de redondeo para que la suma cuadre exacto con el precio del plan
  const suma = filas.reduce((t, f) => t + f.precio * f.cantidad, 0);
  if (Math.abs(precio - suma) >= 1 && Math.abs(precio - suma) < 1000 * filas.length) filas.push({ concepto: 'Ajuste por redondeo', precio: precio - suma, cantidad: 1 });

  // Bolsa de producción audiovisual: renglones aparte, fuera de los créditos
  const b = bolsaRodaje({ ...pq, valor_credito: vc }, tarifasRodaje);
  const cmpR = { etiqueta: 'Fuera del plan' };
  if (b.medias > 0) filas.push({ concepto: 'Producción audiovisual · media jornada (4 h)', notas: `Bolsa de rodaje, aparte de los créditos · ${cop(b.t.media_plan / 4)} la hora. Pedidas como 4 horas sueltas costarían ${cop(4 * b.t.hora)}.`, precio: b.t.media_plan, cantidad: b.medias, _antes: { ...cmpR, antes: b.t.media_normal } });
  if (b.completas > 0) filas.push({ concepto: 'Producción audiovisual · jornada completa (8 h)', notas: `Bolsa de rodaje, aparte de los créditos · ${cop(b.t.completa_plan / 8)} la hora. Pedidas como 8 horas sueltas costarían ${cop(8 * b.t.hora)}.`, precio: b.t.completa_plan, cantidad: b.completas, _antes: { ...cmpR, antes: b.t.completa_normal } });
  if (b.valor > 0 || b.sueltas > 0) filas.push({
    concepto: 'Producción audiovisual · hora de grabación', notas: b.sueltas > 0 ? 'Horas sueltas incluidas en la bolsa de rodaje, aparte de los créditos.' : 'Horas adicionales de rodaje durante el plan, aparte de los créditos.',
    precio: b.t.hora_plan, cantidad: b.sueltas, soloReferencia: !(b.sueltas > 0), _antes: { ...cmpR, antes: b.t.hora },
  });

  // Ahorro total: lo que costarían las mismas piezas y jornadas pedidas por separado
  const antesTotal = filas.reduce((t, f) => t + (f.soloReferencia || !f._antes ? f.precio * (Number(f.cantidad) || 0) : Math.max(Number(f._antes.antes) || 0, f.precio) * (Number(f.cantidad) || 0)), 0);
  const ahoraTotal = filas.reduce((t, f) => t + (f.soloReferencia ? 0 : f.precio * (Number(f.cantidad) || 0)), 0);
  const ahorroTotal = Math.max(0, antesTotal - ahoraTotal);

  const meses = Number(pq.meses) || 12;
  const fin = finVigencia(pq.inicio, meses);
  const notas = [
    `Plan de ${crTxt(creditos)} con vigencia de ${meses} ${meses === 1 ? 'mes' : 'meses'}${pq.inicio ? ` (del ${fechaLarga(pq.inicio)} al ${fechaLarga(fin)})` : ''}. Los créditos se descuentan según el servicio que pidas; las cantidades son una guía.`,
    b.valor > 0 ? `Bolsa de rodaje: ${b.horas} horas (${[b.medias ? `${b.medias} media${b.medias > 1 ? 's' : ''} jornada${b.medias > 1 ? 's' : ''}` : '', b.completas ? `${b.completas} jornada${b.completas > 1 ? 's' : ''} completa${b.completas > 1 ? 's' : ''}` : '', b.sueltas ? `${num1(b.sueltas)} hora${b.sueltas === 1 ? '' : 's'} suelta${b.sueltas === 1 ? '' : 's'}` : ''].filter(Boolean).join(', ').replace(/, ([^,]*)$/, ' y $1')}), facturada en ${meses} cuotas mensuales. Lo no grabado pasa al mes siguiente${Number(pq.rodaje_tope_meses) > 0 ? ` (hasta el equivalente a ${pq.rodaje_tope_meses} meses)` : ''} y vence al terminar el plan. Las horas adicionales de rodaje durante el plan cuestan ${cop(b.t.hora_plan)} (fuera del plan ${cop(b.t.hora)}) y no se descuentan de los créditos.` : '',
    pq.notas,
  ].filter(Boolean).join('\n');

  // Ejemplo: el escrito a mano; si no hay, se arma con las piezas del paquete.
  const propio = lineasEjemplo(pq.ejemplo, validos);
  // Si no hay ejemplo escrito ni cantidades, se reparte el plan entre los servicios cotizados (ejemplo combinado).
  const conCant = validos.filter((it) => Number(it.cantidad) > 0);
  const ejemplo = propio.length
    ? propio.map((e) => ({ cantidad: e.cantidad, nombre: e.texto, creditos: e.creditos }))
    : conCant.length
      ? conCant.map((it) => ({ cantidad: Number(it.cantidad), nombre: it.concepto, creditos: Math.round(Number(it.cantidad) * Number(it.creditos_unidad) * 10) / 10 }))
      : mezclaEjemplo(creditos, validos).map((m) => ({ cantidad: m.cantidad, nombre: m.concepto, creditos: m.creditos }));

  const cot = { consecutivo: 'Plan de créditos', fecha: hoyBogota(), titulo: pq.nombre, atencion: '', prioridad_urgente: false, recargo: 0, iva: Number(ajCot?.iva ?? 0.19), notas };
  const ajustes = { ...(ajCot || {}), condiciones: (ajCot?.condiciones || '').replace(/esta cotización/gi, 'este plan') };
  const doc = generarCotizacionPdf({
    cot, items: filas, clienteNombre: cliente, ajustes, logo, marca, etiquetaDoc: 'Propuesta', olocoin,
    creditos: { total: creditos, detalle: meses > 1 ? `${num1(creditos / meses)} créditos al mes durante ${meses} meses` : '' },
    ejemplo,
    ahorro: ahorroTotal > 0 ? { total: ahorroTotal, pct: antesTotal > 0 ? ahorroTotal / antesTotal : 0, texto: `frente a pedir las mismas piezas${b.valor > 0 ? ' y rodajes' : ''} por separado. Planear y agrupar las solicitudes es lo que hace rendir el presupuesto.` } : null,
  });
  const nombre = `Plan de créditos ${cliente} ${pq.nombre}`.replace(/[^\p{L}\p{N} ._-]/gu, '').replace(/\s+/g, ' ').trim().slice(0, 80) + '.pdf';
  return { doc, nombre };
}

/** Une varios documentos jsPDF en un solo PDF (cada uno conserva su numeración de páginas). */
export async function unirPdfs(docs, titulo = 'Propuesta') {
  const { PDFDocument } = await import('pdf-lib');
  const final = await PDFDocument.create();
  for (const d of docs) {
    const src = await PDFDocument.load(d.output('arraybuffer'));
    const paginas = await final.copyPages(src, src.getPageIndices());
    paginas.forEach((pg) => final.addPage(pg));
  }
  final.setTitle(titulo); final.setAuthor('OLOVER STUDIO S.A.S');
  return new Blob([await final.save()], { type: 'application/pdf' });
}

// ---------- "Dónde está el ahorro" (página aparte, ya no se usa: el ahorro va debajo de cada ítem): eficiencias del plan frente a cotizar suelto ----------
export function paginaAhorro(doc, h, { validos, servicios, valorCreditoReal, b, meses, etiqueta: etAntes }) {
  const svDe = Object.fromEntries((servicios || []).map((x) => [x.id, x]));
  const piezas = validos.map((it) => {
    const sv = svDe[it.servicio_id];
    const suelta = Number(it.precio_antes) > 0 ? Number(it.precio_antes) : Number(sv?.valor) || 0;
    const plan = Math.round(Number(it.creditos_unidad) * valorCreditoReal);
    const cant = Number(it.cantidad) || 0;
    return { concepto: it.concepto, suelta, plan, cant, ahorro: suelta - plan, ahorroTot: (suelta - plan) * cant };
  }).filter((p) => p.suelta > 0 && p.ahorro > 0);
  const ahorroPiezas = piezas.reduce((t, p) => t + p.ahorroTot, 0);
  const hayRodaje = b.valor > 0;
  if (!piezas.length && !hayRodaje) return;

  const { fijar, rell, trazo, texto, etiqueta, M, DER, NAVY, LIME, GRIS, LINEA, SUAVE, CELESTE, AZUL } = h;
  doc.addPage();
  let y = 22;
  etiqueta('Eficiencias del plan', M, y);
  y += 9;
  doc.setFont('helvetica', 'bold'); doc.setFontSize(20); fijar(NAVY); texto('Dónde está el ahorro', M, y);
  rell(LIME); doc.rect(M, y + 3, 22, 1.3, 'F');
  y += 11;
  doc.setFont('helvetica', 'normal'); doc.setFontSize(9.5); fijar(GRIS);
  const intro = doc.splitTextToSize('Trabajar con un plan de créditos y una bolsa de rodaje planeada cuesta menos que pedir cada pieza o cada hora por separado. Así se ve la diferencia:', DER - M);
  texto(intro, M, y); y += intro.length * 4.6 + 4;

  // Resumen grande
  const total = ahorroPiezas + (hayRodaje ? b.ahorroHoras : 0);
  if (total > 0) {
    rell(NAVY); doc.roundedRect(M, y, DER - M, 20, 3, 3, 'F');
    doc.setFont('helvetica', 'bold'); doc.setFontSize(8); fijar([255, 255, 255]); doc.setCharSpace(0.4);
    texto('AHORRO ESTIMADO DEL PLAN', M + 7, y + 8); doc.setCharSpace(0);
    doc.setFont('helvetica', 'normal'); doc.setFontSize(8.5); fijar([200, 206, 220]);
    texto(etAntes ? `Frente a ${etAntes}${meses > 1 ? `, en ${meses} meses` : ''}` : (meses > 1 ? `Frente a cotizar suelto durante ${meses} meses` : 'Frente a cotizar suelto'), M + 7, y + 14);
    doc.setFont('helvetica', 'bold'); doc.setFontSize(19); fijar(LIME);
    texto(cop(Math.round(total)), DER - 7, y + 13.2, { align: 'right' });
    y += 28;
  }

  const tabla = (cols, filas, anchos, alinear) => {
    const xs = []; let x = M; anchos.forEach((a) => { xs.push(x); x += a; });
    doc.setFont('helvetica', 'bold'); doc.setFontSize(7.5); fijar(GRIS); doc.setCharSpace(0.3);
    cols.forEach((c, i) => texto(c.toUpperCase(), alinear[i] === 'r' ? xs[i] + anchos[i] - 2 : xs[i] + 2, y, alinear[i] === 'r' ? { align: 'right' } : {}));
    doc.setCharSpace(0);
    y += 2.5; trazo(LINEA); doc.setLineWidth(0.25); doc.line(M, y, DER, y); y += 5.2;
    filas.forEach((f) => {
      const resalta = f._resalta;
      if (resalta) { rell(CELESTE); doc.rect(M, y - 4.2, DER - M, 6.6, 'F'); }
      f.celdas.forEach((c, i) => {
        doc.setFont('helvetica', i === 0 || (f._bold && f._bold.includes(i)) ? 'bold' : 'normal'); doc.setFontSize(9); fijar(f._verde && f._verde.includes(i) ? [77, 100, 7] : NAVY);
        const txt = doc.splitTextToSize(String(c), anchos[i] - 4)[0];
        texto(txt, alinear[i] === 'r' ? xs[i] + anchos[i] - 2 : xs[i] + 2, y, alinear[i] === 'r' ? { align: 'right' } : {});
      });
      y += 6.6;
      trazo(LINEA); doc.line(M, y - 4.2, DER, y - 4.2);
    });
    y += 3;
  };

  if (hayRodaje) {
    doc.setFont('helvetica', 'bold'); doc.setFontSize(12); fijar(NAVY); texto('Producción audiovisual', M, y); y += 7;
    const t = b.t;
    const pc = (x) => `${Math.round(x * 100)} %`;
    tabla(['Modalidad', 'Precio', 'Por hora', 'Ahorro', 'Créditos'], [
      { celdas: ['Horas sueltas (antes)', `${cop(t.hora)} / h`, cop(t.hora), '—', `${(t.hora / b.vc).toLocaleString('es-CO', { maximumFractionDigits: 1 })} / h`] },
      { celdas: ['Media jornada (4 h) en bolsa', cop(t.media_plan), cop(t.media_plan / 4), pc(1 - t.media_plan / 4 / t.hora), `${(t.media_plan / b.vc).toLocaleString('es-CO', { maximumFractionDigits: 1 })}`], _resalta: true, _verde: [3], _bold: [3] },
      { celdas: ['Jornada completa (8 h) en bolsa', cop(t.completa_plan), cop(t.completa_plan / 8), pc(1 - t.completa_plan / 8 / t.hora), `${(t.completa_plan / b.vc).toLocaleString('es-CO', { maximumFractionDigits: 1 })}`], _verde: [3], _bold: [3] },
    ], [56, 30, 30, 30, 28], ['l', 'r', 'r', 'r', 'r']);
    // Mensaje de planeación
    const cr4 = (4 * t.hora) / b.vc; const crM = t.media_plan / b.vc;
    rell(SUAVE); doc.roundedRect(M, y - 2, DER - M, 19, 2.5, 2.5, 'F');
    doc.setFont('helvetica', 'bold'); doc.setFontSize(9.5); fijar(NAVY);
    texto('Planear rinde más', M + 6, y + 4);
    doc.setFont('helvetica', 'normal'); doc.setFontSize(9); fijar(GRIS);
    const msg = doc.splitTextToSize(`Pedir 4 horas sueltas por falta de planeación cuesta ${cop(4 * t.hora)} (${cr4.toLocaleString('es-CO', { maximumFractionDigits: 1 })} créditos). La misma media jornada agendada cuesta ${cop(t.media_plan)} (${crM.toLocaleString('es-CO', { maximumFractionDigits: 1 })} créditos): ${cop(4 * t.hora - t.media_plan)} menos por cada rodaje. La media jornada es la medida ideal para contenido de redes.`, DER - M - 12);
    texto(msg, M + 6, y + 9); y += 24;
    doc.setFont('helvetica', 'normal'); doc.setFontSize(9); fijar(NAVY);
    const tuya = doc.splitTextToSize(`Esta bolsa: ${b.horas} horas de rodaje por ${cop(b.valor)} (${cop(Math.round(b.cuota))} al mes). Pedidas por horas sueltas costarían ${cop(b.valorHoras)}: ahorro de ${cop(b.ahorroHoras)}. Lo que no se grabe en un mes pasa al siguiente.`, DER - M);
    texto(tuya, M, y); y += tuya.length * 4.4 + 7;
  }

  if (piezas.length) {
    doc.setFont('helvetica', 'bold'); doc.setFontSize(12); fijar(NAVY); texto(`Piezas: ${etAntes || 'tarifa suelta'} frente al plan`, M, y); y += 7;
    const filas = piezas.slice(0, 12).map((p) => ({ celdas: [p.concepto, cop(p.suelta), cop(p.plan), `${Math.round((p.ahorro / p.suelta) * 100)} %`, p.cant ? cop(p.ahorroTot) : '—'], _verde: [3, 4], _bold: [3] }));
    tabla(['Servicio', etAntes || 'Pieza suelta', 'En el plan', 'Ahorro', 'Ahorro total'], filas, [66, 28, 28, 20, 32], ['l', 'r', 'r', 'r', 'r']);
    if (ahorroPiezas > 0) {
      doc.setFont('helvetica', 'bold'); doc.setFontSize(9.5); fijar(NAVY);
      texto(`Ahorro en piezas con las cantidades de referencia: ${cop(Math.round(ahorroPiezas))}`, DER, y, { align: 'right' }); y += 8;
    }
  }

  // Cómo sacarle más rendimiento
  if (y < 230) {
    doc.setFont('helvetica', 'bold'); doc.setFontSize(12); fijar(NAVY); texto('Cómo sacarle más rendimiento a cada crédito', M, y); y += 6;
    const tips = [
      'Agrupar los rodajes en medias jornadas y grabar material para varias piezas a la vez.',
      'Enviar las solicitudes con tiempo: lo planeado cuesta menos que lo urgente.',
      'Reutilizar el material grabado en piezas animadas y adaptaciones de formato.',
      'Ver en línea, en todo momento, cuántos créditos y horas de rodaje quedan disponibles.',
    ];
    doc.setFont('helvetica', 'normal'); doc.setFontSize(9); fijar(GRIS);
    tips.forEach((t) => {
      if (y > 270) return;
      rell(LIME); doc.circle(M + 1.5, y - 1.1, 0.9, 'F');
      const l = doc.splitTextToSize(t, DER - M - 6); texto(l, M + 5, y); y += l.length * 4.4 + 1.6;
    });
  }
}
