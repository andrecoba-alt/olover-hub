import { jsPDF } from 'jspdf';
import { miles, cop, fechaLarga, totales } from './moneda.js';

// Colores de OLOVER
const NAVY = [32, 42, 66]; // #202a42, el azul del logo
const LIME = [186, 219, 28];
const GRIS = [95, 95, 102];
const LINEA = [226, 226, 230];
const SUAVE = [245, 245, 247];
const CELESTE = [229, 242, 251]; // fondo del ejemplo de créditos
const AZUL = [21, 101, 192];

const W = 210;
const H = 297;
const M = 18;            // margen
const DER = W - M;       // borde derecho del contenido
const PIE = 282;         // línea del pie de página

const cantidad = (n) => (Number.isInteger(Number(n)) ? String(Number(n)) : String(Number(n)).replace('.', ','));

export const cargarMarca = () => cargarLogo('/marca-olo.png');
export const cargarOlocoin = () => cargarLogo('/olocoin.png');

export async function cargarLogo(url = '/logo-olover.png') {
  const r = await fetch(url);
  const blob = await r.blob();
  return new Promise((ok, fallo) => {
    const fr = new FileReader();
    fr.onload = () => ok(fr.result);
    fr.onerror = fallo;
    fr.readAsDataURL(blob);
  });
}

export const nombreArchivoPdf = (cot) =>
  `${cot.consecutivo}${cot.titulo ? ' ' + cot.titulo : ''}`.replace(/[^\p{L}\p{N} ._-]/gu, '').replace(/\s+/g, ' ').trim().slice(0, 80) + '.pdf';

/**
 * Arma el PDF de la cotización.
 * cot: { consecutivo, fecha, titulo, atencion, prioridad_urgente, recargo, iva, notas }
 * items: [{ concepto, precio, cantidad, notas, link }]
 * ajustes: datos de OLOVER (empresa_*, condiciones, validez_dias)
 */
export function generarCotizacionPdf({ cot, items, clienteNombre, ajustes, logo, marca, etiquetaDoc = 'Cotización', creditos = null, olocoin = null, ejemplo = null, paginaExtra = null, ahorro = null }) {
  const doc = new jsPDF({ unit: 'mm', format: 'a4', compress: true });
  doc.setProperties({ title: `${etiquetaDoc} ${cot.consecutivo}`, author: ajustes.empresa_nombre || 'OLOVER Studio' });

  const fijar = (color) => doc.setTextColor(color[0], color[1], color[2]);
  const rell = (color) => doc.setFillColor(color[0], color[1], color[2]);
  const trazo = (color) => doc.setDrawColor(color[0], color[1], color[2]);
  const texto = (t, x, y, o = {}) => doc.text(Array.isArray(t) ? t : String(t), x, y, o);
  const etiqueta = (t, x, y, o = {}) => { doc.setFont('helvetica', 'bold'); doc.setFontSize(7.5); fijar(GRIS); doc.setCharSpace(0.4); texto(String(t).toUpperCase(), x, y, o); doc.setCharSpace(0); };

  // ---------- Encabezado ----------
  if (logo) {
    const pr = doc.getImageProperties(logo);
    const lw = 44;
    const lh = lw * pr.height / pr.width;
    // La parte visible del logo termina al ~95,5 % de la imagen: se alinea con la línea base del consecutivo (28,5 mm).
    doc.addImage(logo, 'PNG', M, 28.5 + 0.4 - lh * 0.955, lw, lh);
  }
  else { doc.setFont('helvetica', 'bold'); doc.setFontSize(18); fijar(NAVY); texto('OLOVER', M, 26); }

  etiqueta(etiquetaDoc, DER, 19, { align: 'right' });
  doc.setFont('helvetica', 'bold'); doc.setFontSize(21); fijar(NAVY); texto(cot.consecutivo, DER, 28.5, { align: 'right' });
  doc.setFont('helvetica', 'normal'); doc.setFontSize(9); fijar(GRIS);
  texto(`${fechaLarga(cot.fecha)}  ·  Válida por ${ajustes.validez_dias} días`, DER, 34, { align: 'right' });

  trazo(LINEA); doc.setLineWidth(0.25); doc.line(M, 40, DER, 40);
  rell(LIME); doc.rect(M, 39.4, 22, 1.3, 'F');

  // ---------- Para / Proyecto / De ----------
  const colW = 54;
  const xs = [M, M + colW + 6, M + (colW + 6) * 2];
  let yInfo = 49;
  etiqueta('Para', xs[0], yInfo);
  etiqueta('Proyecto', xs[1], yInfo);
  etiqueta('De', xs[2], yInfo);

  let y0 = yInfo + 6;
  doc.setFont('helvetica', 'bold'); doc.setFontSize(11); fijar(NAVY);
  const lPara = doc.splitTextToSize(clienteNombre || 'Cliente', colW);
  texto(lPara, xs[0], y0);
  let hPara = lPara.length * 4.8;
  if (cot.atencion) { doc.setFont('helvetica', 'normal'); doc.setFontSize(9); fijar(GRIS); texto(`Atención: ${cot.atencion}`, xs[0], y0 + hPara); hPara += 4.5; }

  doc.setFont('helvetica', 'bold'); doc.setFontSize(11); fijar(NAVY);
  const lProy = doc.splitTextToSize(cot.titulo || 'Servicios creativos', colW);
  texto(lProy, xs[1], y0);
  const hProy = lProy.length * 4.8;

  doc.setFont('helvetica', 'bold'); doc.setFontSize(11); fijar(NAVY);
  texto(ajustes.empresa_nombre || 'OLOVER Studio', xs[2], y0);
  doc.setFont('helvetica', 'normal'); doc.setFontSize(8.5); fijar(GRIS);
  const datos = [ajustes.empresa_nit && `NIT ${ajustes.empresa_nit}`, ajustes.empresa_ciudad, ajustes.empresa_correo, ajustes.empresa_telefono && `Tel. ${ajustes.empresa_telefono}`, ajustes.empresa_web].filter(Boolean);
  datos.forEach((d, i) => texto(doc.splitTextToSize(d, colW)[0], xs[2], y0 + 5 + i * 4.2));
  const hDe = 5 + datos.length * 4.2;

  let y = y0 + Math.max(hPara, hProy, hDe) + 9;

  // Tira "antes → en el plan · ahorras" debajo de un ítem
  const tiraAhorro = (yS, cmp, ahora) => {
    const antes = Number(cmp.antes);
    const x0 = M + 1.5;
    const x1 = DER - 1.5;
    const alto = 7.4;
    rell([244, 249, 225]); doc.roundedRect(x0, yS, x1 - x0, alto, 1.8, 1.8, 'F');
    const yb = yS + 4.9;
    let x = x0 + 3;
    doc.setFont('helvetica', 'bold'); doc.setFontSize(6.3); fijar(GRIS); doc.setCharSpace(0.3);
    const et1 = String(cmp.etiqueta || 'Fuera del plan').toUpperCase();
    texto(et1, x, yb); x += doc.getTextWidth(et1) + 0.3 * et1.length + 2.2;
    doc.setCharSpace(0);
    doc.setFont('helvetica', 'normal'); doc.setFontSize(8.5); fijar([140, 140, 148]);
    const tAntes = cop(antes); texto(tAntes, x, yb);
    const wA = doc.getTextWidth(tAntes);
    trazo([140, 140, 148]); doc.setLineWidth(0.3); doc.line(x - 0.3, yb - 1.1, x + wA + 0.3, yb - 1.1);
    x += wA + 3;
    // flecha
    trazo(NAVY); doc.setLineWidth(0.45); doc.line(x, yb - 1.1, x + 5, yb - 1.1);
    rell(NAVY); doc.triangle(x + 5.8, yb - 1.1, x + 4.4, yb - 2.1, x + 4.4, yb - 0.1, 'F');
    x += 8.5;
    doc.setFont('helvetica', 'bold'); doc.setFontSize(6.3); fijar(NAVY); doc.setCharSpace(0.3);
    texto('EN EL PLAN', x, yb); x += doc.getTextWidth('EN EL PLAN') + 0.3 * 10 + 2.2;
    doc.setCharSpace(0);
    doc.setFont('helvetica', 'bold'); doc.setFontSize(9.5); fijar(NAVY);
    texto(cop(ahora), x, yb);
    // píldora de ahorro
    const pc = Math.round((1 - ahora / antes) * 100);
    const tP = `AHORRAS ${pc} % · ${cop(antes - ahora)}${cmp.porUnidad === false ? '' : ' c/u'}`;
    doc.setFont('helvetica', 'bold'); doc.setFontSize(7.2); doc.setCharSpace(0.2);
    const wP = doc.getTextWidth(tP) + 0.2 * tP.length + 6;
    rell(LIME); doc.roundedRect(x1 - 1.6 - wP, yS + 1.4, wP, alto - 2.8, 2.3, 2.3, 'F');
    fijar(NAVY); texto(tP, x1 - 1.6 - wP + 3, yb - 0.1);
    doc.setCharSpace(0);
  };

  // ---------- Tabla de ítems ----------
  const X = { desc: M + 3, cant: 124, unit: 154, total: DER - 3 };
  const cabeceraTabla = () => {
    rell(SUAVE); doc.roundedRect(M, y, DER - M, 8, 1.5, 1.5, 'F');
    doc.setFont('helvetica', 'bold'); doc.setFontSize(7.5); fijar(GRIS); doc.setCharSpace(0.4);
    texto('DESCRIPCIÓN', X.desc, y + 5.2);
    texto('CANT.', X.cant, y + 5.2, { align: 'right' });
    texto('VALOR UNITARIO', X.unit, y + 5.2, { align: 'right' });
    texto('TOTAL', X.total, y + 5.2, { align: 'right' });
    doc.setCharSpace(0);
    y += 8;
  };
  cabeceraTabla();

  const filas = items.filter((i) => String(i.concepto || '').trim());
  filas.forEach((it) => {
    doc.setFont('helvetica', 'bold'); doc.setFontSize(9.5);
    const lConcepto = doc.splitTextToSize(it.concepto.trim(), 92);
    doc.setFont('helvetica', 'normal'); doc.setFontSize(8);
    const lNotas = it.notas ? doc.splitTextToSize(it.notas.trim(), 92) : [];
    const lLink = it.link ? doc.splitTextToSize(it.link.trim(), 92) : [];
    const unitCmp = Number(it.precio) || 0;
    const cmp = it.comparar && Number(it.comparar.antes) > unitCmp && unitCmp > 0 ? it.comparar : null;
    const alto = 4 + lConcepto.length * 4.4 + lNotas.length * 3.6 + lLink.length * 3.6 + 3.5 + (cmp ? 8.2 : 0);

    if (y + alto > PIE - 8) { doc.addPage(); y = 20; cabeceraTabla(); }

    let yy = y + 6.3;
    doc.setFont('helvetica', 'bold'); doc.setFontSize(9.5); fijar(NAVY);
    texto(lConcepto, X.desc, yy);
    yy += lConcepto.length * 4.4 - 0.6;
    doc.setFont('helvetica', 'normal'); doc.setFontSize(8); fijar(GRIS);
    if (lNotas.length) { texto(lNotas, X.desc, yy); yy += lNotas.length * 3.6; }
    if (lLink.length) {
      fijar(AZUL);
      lLink.forEach((l, i) => doc.textWithLink(l, X.desc, yy + i * 3.6, { url: it.link.trim() }));
    }
    if (cmp) tiraAhorro(yy + (lLink.length ? lLink.length * 3.6 : 0) - 1.6, cmp, unitCmp);

    const unit = Number(it.precio) || 0;
    const cant = Number(it.cantidad) || 0;
    doc.setFont('helvetica', 'normal'); doc.setFontSize(9.5); fijar(NAVY);
    texto(it.soloReferencia ? '—' : cantidad(cant), X.cant, y + 6.3, { align: 'right' });
    texto(it.unidadTexto || cop(unit), X.unit, y + 6.3, { align: 'right' }); // en planes de créditos va en créditos
    doc.setFont('helvetica', 'bold');
    texto(it.soloReferencia ? '—' : cop(unit * cant), X.total, y + 6.3, { align: 'right' });

    y += alto;
    trazo(LINEA); doc.setLineWidth(0.2); doc.line(M, y, DER, y);
  });

  // ---------- Ahorro total del plan ----------
  if (ahorro && Number(ahorro.total) > 0) {
    const altoB = 16;
    if (y + 6 + altoB > PIE - 8) { doc.addPage(); y = 20; }
    y += 6;
    rell(NAVY); doc.roundedRect(M, y, DER - M, altoB, 2.6, 2.6, 'F');
    doc.setFont('helvetica', 'bold'); doc.setFontSize(7.2); fijar(LIME); doc.setCharSpace(0.4);
    texto('CON ESTE PLAN AHORRAS', M + 6, y + 6); doc.setCharSpace(0);
    doc.setFontSize(17); fijar([255, 255, 255]);
    const tT = cop(ahorro.total); texto(tT, M + 6, y + 12.6);
    if (ahorro.pct > 0) {
      const xP = M + 8 + doc.getTextWidth(tT);
      doc.setFontSize(9); fijar(LIME); texto(`${Math.round(ahorro.pct * 100)} % menos`, xP, y + 12.4);
    }
    if (ahorro.texto) {
      doc.setFont('helvetica', 'normal'); doc.setFontSize(8.2); fijar([255, 255, 255]);
      const lT = doc.splitTextToSize(ahorro.texto, 78);
      texto(lT, DER - 6, y + altoB / 2 + 1.3 - (lT.length - 1) * 1.8, { align: 'right' });
    }
    y += altoB;
  }

  // ---------- Totales ----------
  const recargo = cot.prioridad_urgente ? Number(cot.recargo) || 0 : 0;
  const t = totales(filas, recargo, Number(cot.iva));
  if (y + 66 > PIE - 4) { doc.addPage(); y = 20; }
  y += 7;
  const yTotales = y;
  const xL = 118;
  const fila = (rotulo, valor) => {
    doc.setFont('helvetica', 'normal'); doc.setFontSize(9.5); fijar(GRIS); texto(rotulo, xL, y);
    fijar(NAVY); texto(valor, DER - 3, y, { align: 'right' });
    y += 6.2;
  };
  if (recargo > 0) {
    fila('Suma de ítems', cop(t.base));
    fila(`Recargo por prioridad (${Math.round(recargo * 100)} %)`, cop(t.recargoValor));
  }
  fila('Subtotal', cop(t.subtotal));
  if (Number(cot.iva) === 0) fila('IVA', 'No aplica');
  else fila(`IVA (${Math.round(Number(cot.iva) * 100)} %)`, cop(t.ivaValor));
  const conCreditos = !!(creditos && creditos.total > 0);
  y += conCreditos ? 9.3 : 14; // más aire debajo del IVA
  const altoCaja = 11;
  const yCaja = y - 4;
  rell(NAVY); doc.roundedRect(xL - 4, yCaja, DER - xL + 4, altoCaja, 2.2, 2.2, 'F');
  doc.setFont('helvetica', 'bold'); doc.setFontSize(8.5); fijar([255, 255, 255]); doc.setCharSpace(0.4);
  texto('TOTAL', xL, yCaja + 6.6);
  fijar(LIME); texto('COP', xL + 13, yCaja + 6.6);
  doc.setCharSpace(0);
  doc.setFontSize(14); fijar([255, 255, 255]);
  texto(cop(t.total), DER - 3, yCaja + 7.3, { align: 'right' });
  let finTotales = yCaja + altoCaja;

  // Créditos que compra el cliente: OLOcoin a la izquierda, en la misma línea del total
  if (conCreditos) {
    const coinH = 18.7;
    const yCoin = yCaja - 5.6;
    if (olocoin) {
      const cw = coinH * doc.getImageProperties(olocoin).width / doc.getImageProperties(olocoin).height;
      doc.addImage(olocoin, 'PNG', M + 2.3, yCoin, cw, coinH);
    }
    const xTxt = M + 25.4;
    doc.setFont('helvetica', 'bold'); doc.setFontSize(7.5); fijar(GRIS); doc.setCharSpace(0.4);
    texto('CRÉDITOS QUE COMPRAS', xTxt, yCaja - 0.4); doc.setCharSpace(0);
    doc.setFont('helvetica', 'bold'); doc.setFontSize(17); fijar(NAVY);
    texto(`${creditos.total.toLocaleString('es-CO', { maximumFractionDigits: 1 })} créditos`, xTxt, yCaja + 6.0);
    if (creditos.detalle) { doc.setFont('helvetica', 'normal'); doc.setFontSize(8); fijar(GRIS); texto(creditos.detalle, xTxt, yCaja + 10.2); }
    finTotales = Math.max(finTotales, yCoin + coinH);
  }

  // Marca de agua OLO (azul muy claro) a la izquierda de los totales, apoyada en la base de la caja del total
  if (marca && !conCreditos) {
    const mw = 86.4;
    const mh = mw * doc.getImageProperties(marca).height / doc.getImageProperties(marca).width;
    doc.addImage(marca, 'PNG', M - 1, Math.max(yTotales - 4, finTotales - 1.3 - mh), mw, mh);
  }
  y = finTotales + (conCreditos ? 20.2 : 9);

  // ---------- Notas y condiciones ----------
  const bloque = (titulo, cuerpo, alPie = false) => {
    doc.setFont('helvetica', 'normal'); doc.setFontSize(8.5);
    const l = doc.splitTextToSize(cuerpo, DER - M);
    const alto = 7 + l.length * 3.8;
    if (alPie) y = Math.max(y, PIE - 7 - alto); // pegado al pie de página si hay espacio
    if (y + alto > PIE - 2) { doc.addPage(); y = alPie ? PIE - 7 - alto : 20; }
    etiqueta(titulo, M, y);
    doc.setFont('helvetica', 'normal'); doc.setFontSize(8.5); fijar(GRIS);
    texto(l, M, y + 4.6);
    y += alto;
  };
  // Ejemplo de lo que el cliente puede obtener con sus créditos (líneas con puntos guía).
  // Si no cabe con el aire normal, se compacta para que todo quede en la misma hoja.
  if (ejemplo && ejemplo.length) {
    doc.setFont('helvetica', 'normal'); doc.setFontSize(8.5);
    const altoTexto = (t) => 7 + doc.splitTextToSize(t, DER - M).length * 3.8;
    const condTxt = [ajustes.condiciones, `Esta ${etiquetaDoc.toLowerCase()} tiene una validez de ${ajustes.validez_dias} días calendario desde su fecha de emisión.`].filter(Boolean).join(' ');
    const resto = (cot.notas && cot.notas.trim() ? altoTexto(cot.notas.trim()) : 0) + altoTexto(condTxt);
    const medidas = (compacto) => {
      const paso = compacto ? 5.6 : 6.4;
      const caja = (compacto ? 4.5 : 5.5) + ejemplo.length * paso;
      const antes = conCreditos ? (compacto ? 10 : 20.2) : 9;
      const despues = compacto ? 6 : 19.1;
      return { paso, caja, antes, despues, total: antes + 4.3 + caja + despues + resto, primera: compacto ? 6.5 : 7.4 };
    };
    // 1) todo en la hoja con aire normal; 2) todo compacto; 3) el ejemplo se queda con el plan y notas/condiciones pasan a la otra hoja
    let m = medidas(false);
    if (finTotales + m.total > PIE - 2) m = medidas(true);
    y = finTotales + m.antes;
    if (y + 4.3 + m.caja > PIE - 4) { doc.addPage(); m = medidas(false); y = 20; }
    etiqueta('Ejemplo de lo que puedes obtener con tus créditos', M, y);
    y += 4.3;
    rell(CELESTE); doc.roundedRect(M, y, DER - M, m.caja, 2.5, 2.5, 'F');
    let yy = y + m.primera;
    ejemplo.forEach((e) => {
      const xNum = M + 6;
      doc.setFont('helvetica', 'bold'); doc.setFontSize(9.5); fijar(NAVY);
      const nTxt = e.cantidad.toLocaleString('es-CO', { maximumFractionDigits: 1 });
      texto(nTxt, xNum, yy);
      const xNom = xNum + doc.getTextWidth(nTxt) + 1.8;
      doc.setFont('helvetica', 'normal'); fijar(NAVY);
      const nombre = doc.splitTextToSize(e.nombre, 112)[0];
      texto(nombre, xNom, yy);
      const crTxt = `${e.creditos.toLocaleString('es-CO', { maximumFractionDigits: 1 })} ${Number(e.creditos) === 1 ? 'crédito' : 'créditos'}`;
      doc.setFont('helvetica', 'bold'); texto(crTxt, DER - 6, yy, { align: 'right' });
      // puntos guía azules entre el nombre y los créditos
      const x1 = xNom + doc.getTextWidth(nombre) + 2.5;
      const x2 = DER - 6 - doc.getTextWidth(crTxt) - 2.5;
      if (x2 > x1) { doc.setLineDashPattern([0.9, 0.9], 0); trazo(AZUL); doc.setLineWidth(0.25); doc.line(x1, yy - 0.6, x2, yy - 0.6); doc.setLineDashPattern([], 0); }
      yy += m.paso;
    });
    y += m.caja + m.despues;
  }
  if (cot.notas && cot.notas.trim()) bloque('Notas', cot.notas.trim());
  const condiciones = [ajustes.condiciones, `Esta ${etiquetaDoc.toLowerCase()} tiene una validez de ${ajustes.validez_dias} días calendario desde su fecha de emisión.`].filter(Boolean).join(' ');
  bloque('Condiciones', condiciones, doc.getNumberOfPages() === 1); // en una segunda hoja va seguido de las notas

  // Páginas adicionales (p. ej. "Dónde está el ahorro" en los planes de créditos)
  if (paginaExtra) paginaExtra(doc, { fijar, rell, trazo, texto, etiqueta, M, DER, PIE, W, NAVY, LIME, GRIS, LINEA, SUAVE, CELESTE, AZUL, logo });

  // ---------- Pie de página ----------
  const paginas = doc.getNumberOfPages();
  for (let p = 1; p <= paginas; p += 1) {
    doc.setPage(p);
    trazo(LINEA); doc.setLineWidth(0.25); doc.line(M, PIE, DER, PIE);
    const nombreEmpresa = ajustes.empresa_nombre || 'OLOVER Studio';
    doc.setFont('helvetica', 'bold'); doc.setFontSize(8); fijar(NAVY);
    texto(nombreEmpresa, M, PIE + 5.5);
    const xFin = M + doc.getTextWidth(nombreEmpresa);
    rell(LIME); doc.circle(xFin + 3, PIE + 4.7, 0.75, 'F');
    doc.setFont('helvetica', 'normal'); fijar(GRIS);
    texto('Ideas en movimiento', xFin + 5.5, PIE + 5.5);
    texto(`${cot.consecutivo}  ·  Página ${p} de ${paginas}`, DER, PIE + 5.5, { align: 'right' });
  }
  return doc;
}

export const pdfBase64 = (doc) => doc.output('datauristring').split(',')[1];
export const pdfBlobUrl = (doc) => URL.createObjectURL(doc.output('blob'));
export { miles };
