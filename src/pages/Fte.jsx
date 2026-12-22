// Calculadora FTE: de las piezas que pide un cliente al equipo que se necesita, su costo y su precio.
// Es una herramienta interna; abajo muestra cómo lo vería el cliente (sin costos ni márgenes).
import { useEffect, useMemo, useState } from 'react';
import { supabase } from '../lib/supabase.js';
import { cop, fechaLarga } from '../lib/moneda.js';
import DineroInput from '../components/DineroInput.jsx';
import { CARGAS, calcular, equipoTexto, escenarioBase, nid, rolVacio } from '../lib/fte.js';

const f2 = (x) => (Math.round((Number(x) || 0) * 100) / 100).toLocaleString('es-CO', { maximumFractionDigits: 2 });
const pct = (x) => `${Math.round((Number(x) || 0) * 100)} %`;
const millones = (x) => `$ ${(Math.round((Number(x) || 0) / 100000) / 10).toLocaleString('es-CO')} M`;

function Num({ value, onChange, step = 1, label, min = 0, ancho, placeholder }) {
  return (
    <input type="number" inputMode="decimal" step={step} min={min} aria-label={label} placeholder={placeholder} style={ancho ? { width: ancho } : undefined}
      value={value === '' || value === null || value === undefined ? '' : value}
      onChange={(e) => onChange(e.target.value === '' ? '' : Number(e.target.value))} />
  );
}

export default function Fte() {
  const [lista, setLista] = useState(null);
  const [clientes, setClientes] = useState([]);
  const [actual, setActual] = useState(null); // { id?, nombre, cliente_id, datos }
  const [sucio, setSucio] = useState(false);
  const [error, setError] = useState('');
  const [aviso, setAviso] = useState('');
  const [guardando, setGuardando] = useState(false);

  useEffect(() => {
    if (!sucio) return undefined;
    const avisar = (e) => { e.preventDefault(); e.returnValue = ''; };
    window.addEventListener('beforeunload', avisar);
    return () => window.removeEventListener('beforeunload', avisar);
  }, [sucio]);
  useEffect(() => { if (!aviso) return undefined; const x = setTimeout(() => setAviso(''), 3500); return () => clearTimeout(x); }, [aviso]);

  const cargar = async (abrirId) => {
    const [e, c] = await Promise.all([
      supabase.from('fte_escenarios').select('*').order('updated_at', { ascending: false }),
      supabase.from('clientes').select('id, nombre').order('nombre'),
    ]);
    if (e.error || c.error) { setError((e.error || c.error).message); return; }
    setLista(e.data); setClientes(c.data);
    const abrir = e.data.find((x) => x.id === abrirId) || e.data[0];
    if (abrir) setActual({ ...abrir, datos: { ...escenarioBase(), ...abrir.datos } });
    else {
      const sura = c.data.find((x) => /seguros sura/i.test(x.nombre)) || c.data.find((x) => /sura/i.test(x.nombre));
      setActual({ nombre: 'Seguros SURA 2027 · FTE (borrador)', cliente_id: sura?.id || null, datos: escenarioBase() });
      setSucio(true);
    }
  };
  useEffect(() => { cargar(); }, []);

  const res = useMemo(() => (actual ? calcular(actual.datos) : null), [actual]);

  const cambiar = (fn) => { setActual((a) => ({ ...a, datos: fn(structuredClone(a.datos)) })); setSucio(true); };
  const setG = (k, v) => cambiar((d) => { d.general[k] = v; return d; });
  const setRol = (id, fn) => cambiar((d) => { d.roles = d.roles.map((r) => (r.id === id ? fn({ ...r }) : r)); return d; });

  const guardar = async () => {
    setGuardando(true); setError('');
    const fila = { nombre: actual.nombre.trim() || 'Sin nombre', cliente_id: actual.cliente_id || null, datos: actual.datos };
    const r = actual.id
      ? await supabase.from('fte_escenarios').update(fila).eq('id', actual.id).select().single()
      : await supabase.from('fte_escenarios').insert(fila).select().single();
    setGuardando(false);
    if (r.error) { setError(r.error.message); return; }
    setSucio(false); setAviso('Escenario guardado.');
    await cargar(r.data.id);
  };
  const abrir = (id) => {
    if (sucio && !window.confirm('Tienes cambios sin guardar en este escenario. ¿Abrir otro de todos modos?')) return;
    const e = lista.find((x) => x.id === id);
    setActual({ ...e, datos: { ...escenarioBase(), ...e.datos } }); setSucio(false);
  };
  const nuevo = () => {
    if (sucio && !window.confirm('Tienes cambios sin guardar. ¿Empezar uno nuevo de todos modos?')) return;
    setActual({ nombre: 'Nuevo escenario FTE', cliente_id: null, datos: escenarioBase() }); setSucio(true);
  };
  const duplicar = () => {
    const d = structuredClone(actual.datos);
    d.roles = d.roles.map((r) => ({ ...r, id: nid(), piezas: (r.piezas || []).map((p) => ({ ...p, id: nid() })) }));
    setActual({ nombre: `${actual.nombre} (copia)`, cliente_id: actual.cliente_id, datos: d }); setSucio(true);
    setAviso('Copia lista. Guárdala para no perderla.');
  };
  const eliminar = async () => {
    if (!actual.id) { setActual(null); cargar(); return; }
    if (!window.confirm(`¿Eliminar el escenario «${actual.nombre}»? No se puede deshacer.`)) return;
    const r = await supabase.from('fte_escenarios').delete().eq('id', actual.id);
    if (r.error) { setError(r.error.message); return; }
    setSucio(false); setAviso('Escenario eliminado.'); cargar();
  };

  const g = actual?.datos.general;
  const cliente = clientes.find((c) => c.id === actual?.cliente_id)?.nombre;

  return (
    <>
      <header className="page-head">
        <div>
          <span className="eyebrow">Clientes</span>
          <h1>Calculadora FTE</h1>
          <p>Escribe cuántas piezas pide el cliente al mes y cuántas hace una persona en un día. La calculadora te dice cuántas personas de tiempo completo (FTE) necesitas por rol, cuánto cuestan y en cuánto venderlas con tu margen.</p>
        </div>
      </header>
      {error && <div className="alert" role="alert">{error}</div>}
      {!actual && !error && <div className="empty">Cargando…</div>}
      {actual && res && (
        <>
          <section className="block card fte-escenario">
            <div className="row-inline wrap between">
              <div className="row-inline wrap" style={{ flex: 1 }}>
                {lista?.length > 0 && (
                  <label className="field" style={{ minWidth: 220 }}>Escenario
                    <select value={actual.id || ''} onChange={(e) => e.target.value && abrir(e.target.value)}>
                      {!actual.id && <option value="">(sin guardar)</option>}
                      {lista.map((e) => <option key={e.id} value={e.id}>{e.nombre}</option>)}
                    </select>
                  </label>
                )}
                <label className="field" style={{ flex: 2, minWidth: 240 }}>Nombre
                  <input value={actual.nombre} onChange={(e) => { setActual((a) => ({ ...a, nombre: e.target.value })); setSucio(true); }} />
                </label>
                <label className="field" style={{ flex: 1, minWidth: 180 }}>Cliente
                  <select value={actual.cliente_id || ''} onChange={(e) => { setActual((a) => ({ ...a, cliente_id: e.target.value || null })); setSucio(true); }}>
                    <option value="">Sin cliente</option>
                    {clientes.map((c) => <option key={c.id} value={c.id}>{c.nombre}</option>)}
                  </select>
                </label>
              </div>
            </div>
            <div className="row-inline wrap">
              <button type="button" className="btn btn-dark" disabled={guardando || !sucio} onClick={guardar}>{guardando ? 'Guardando…' : sucio ? 'Guardar escenario' : 'Guardado'}</button>
              <button type="button" className="btn btn-light" onClick={duplicar}>Duplicar</button>
              <button type="button" className="btn btn-light" onClick={nuevo}>Nuevo</button>
              <button type="button" className="btn btn-light" onClick={eliminar}>Eliminar</button>
              {actual.updated_at && !sucio && <small className="muted">Actualizado el {fechaLarga(String(actual.updated_at).slice(0, 10))}</small>}
            </div>
          </section>

          <section className="block card">
            <h3>Bases del cálculo</h3>
            <div className="fte-bases">
              <label className="field">Horas facturables de 1 FTE al mes<Num label="Horas al mes" value={g.horas} onChange={(v) => setG('horas', v)} /><em>Jornada 2027: 42 h a la semana. Dejamos 160 h productivas.</em></label>
              <label className="field">Días hábiles al mes<Num label="Días hábiles" value={g.dias ?? 20} onChange={(v) => setG('dias', v)} /><em>Ya sin festivos. Lo que hace cada persona al día se multiplica por estos días.</em></label>
              <label className="field">Colchón por ajustes y reprocesos<div className="con-unidad"><Num label="Colchón %" value={g.ajustes} onChange={(v) => setG('ajustes', v)} /><span>%</span></div><em>Tiempo extra que se va en rondas de ajustes. Sube los FTE de los roles por piezas.</em></label>
              <label className="field">Margen que quieres ganar<div className="con-unidad"><Num label="Margen %" value={g.margen} onChange={(v) => setG('margen', v)} /><span>%</span></div><em>Sobre el precio de venta. 30 % = de cada $100 que paga el cliente, $30 son utilidad.</em></label>
              <label className="field">Gastos generales del estudio al mes<DineroInput ariaLabel="Gastos generales al mes" value={g.gastos} onChange={(v) => setG('gastos', v)} /><em>Presupuesto 2027: administración, contabilidad, impuestos locales, 4×1000 y software (sin tu sueldo, que va en Dirección creativa).</em></label>
              <label className="field">FTE productivos del estudio<Num step={0.5} label="FTE del estudio" value={g.fteEstudio} onChange={(v) => setG('fteEstudio', v)} /><em>Entre cuántas personas de producción se reparten esos gastos. Si el equipo crece, cada FTE carga menos.</em></label>
              <label className="field">IVA<div className="con-unidad"><Num label="IVA %" value={g.iva} onChange={(v) => setG('iva', v)} /><span>%</span></div></label>
              <label className="field">Impuesto de renta<div className="con-unidad"><Num label="Renta %" value={g.renta} onChange={(v) => setG('renta', v)} /><span>%</span></div><em>Solo para ver lo que te queda después de renta.</em></label>
              <label className="field">Meses del contrato<Num label="Meses" value={g.meses} onChange={(v) => setG('meses', v)} /></label>
              <label className="field" style={{ gridColumn: '1 / -1' }}>Plus y regalos para el cliente<textarea rows={3} placeholder="Uno por línea. Ejemplo: Conversatorio de tendencias cada semestre" value={g.plus || ''} onChange={(e) => setG('plus', e.target.value)} /><em>Salen en la vista del cliente como «Incluido sin costo». Las horas de regalo de una bolsa ya salen solas.</em></label>
            </div>
            <p className="fte-nota">Cada FTE que lleva gastos generales carga <b>{cop(res.gastosFte)}</b> al mes ({cop(g.gastos)} ÷ {f2(res.reparto)} FTE).{res.crece ? ` Este cliente solo necesita ${f2(res.reparto)} FTE de producción, más que los ${f2(g.fteEstudio)} que tiene hoy el estudio: el equipo tendría que crecer, así que los gastos se reparten entre ${f2(res.reparto)}.` : ''}</p>
          </section>

          {actual.datos.roles.map((r, i) => {
            const c = res.roles[i];
            const tipo = CARGAS.find((x) => x.id === r.carga);
            return (
              <section key={r.id} className="block card fte-rol">
                <div className="row-inline wrap between">
                  <input className="fte-nombre" aria-label="Nombre del rol" value={r.nombre} onChange={(e) => setRol(r.id, (x) => ({ ...x, nombre: e.target.value }))} />
                  <div className="seg">
                    <button type="button" className={r.modo === 'piezas' ? 'on' : ''} onClick={() => setRol(r.id, (x) => ({ ...x, modo: 'piezas', piezas: x.piezas?.length ? x.piezas : [{ id: nid(), nombre: 'Piezas', pide: 0, hace: '' }] }))}>Por piezas</button>
                    <button type="button" className={r.modo === 'fijo' ? 'on' : ''} onClick={() => setRol(r.id, (x) => ({ ...x, modo: 'fijo' }))}>Dedicación fija</button>
                    <button type="button" className={r.modo === 'bolsa' ? 'on' : ''} onClick={() => setRol(r.id, (x) => ({ ...x, modo: 'bolsa', gastos: false, horasBolsa: x.horasBolsa ?? 20, horasRegalo: x.horasRegalo ?? 0, tarifaHora: x.tarifaHora ?? '' }))}>Bolsa de horas</button>
                  </div>
                </div>

                <div className="fte-bases">
                  <label className="field">{r.modo === 'bolsa' ? 'Lo que te cuesta al mes' : 'Valor mensual de la persona'}<DineroInput ariaLabel={`Valor mensual ${r.nombre}`} placeholder="Escríbelo" value={r.valor} onChange={(v) => setRol(r.id, (x) => ({ ...x, valor: v }))} /><em>{r.modo === 'bolsa' ? 'Lo que pagas por tenerlo disponible, lo use el cliente mucho o poco.' : 'Salario o lo que factura al mes, por 1 tiempo completo.'}</em></label>
                  {r.modo === 'bolsa' && (
                    <>
                      <label className="field">Horas incluidas al mes<Num label="Horas incluidas" value={r.horasBolsa} onChange={(v) => setRol(r.id, (x) => ({ ...x, horasBolsa: v }))} /><em>Las que el cliente puede usar con el fee.</em></label>
                      <label className="field">Horas de regalo al mes<Num label="Horas de regalo" value={r.horasRegalo} onChange={(v) => setRol(r.id, (x) => ({ ...x, horasRegalo: v }))} /><em>Plus sin costo para el cliente.</em></label>
                      <label className="field">Tarifa por hora de referencia<DineroInput ariaLabel="Tarifa por hora" value={r.tarifaHora} onChange={(v) => setRol(r.id, (x) => ({ ...x, tarifaHora: v }))} /><em>Lo que vale la hora por fuera del paquete. Sirve para mostrar el ahorro.</em></label>
                      <label className="field">Margen de este rol<div className="con-unidad"><Num label="Margen del rol" value={r.margen} onChange={(v) => setRol(r.id, (x) => ({ ...x, margen: v }))} /><span>%</span></div><em>0 % = el cliente paga lo mismo que te cuesta. Vacío = {g.margen} %.</em></label>
                    </>
                  )}
                  {r.modo !== 'bolsa' && (<>
                  <label className="field">Vinculación
                    <select value={r.carga} onChange={(e) => { const t = CARGAS.find((x) => x.id === e.target.value); setRol(r.id, (x) => ({ ...x, carga: t.id, cargaPct: t.pct, gastos: t.id === 'proveedor' ? false : x.gastos })); }}>
                      {CARGAS.map((t) => <option key={t.id} value={t.id}>{t.nombre}</option>)}
                    </select>
                    <em>{tipo?.ayuda}</em>
                  </label>
                  <label className="field">Prestaciones y seguridad social<div className="con-unidad"><Num step={0.01} label="Carga %" value={r.cargaPct} onChange={(v) => setRol(r.id, (x) => ({ ...x, cargaPct: v }))} /><span>%</span></div><em>Se suma al valor mensual.</em></label>
                  </>)}
                  {r.modo === 'fijo' && (
                    <label className="field">Dedicación (FTE)<Num step={0.05} label="FTE fijo" value={r.fteFijo} onChange={(v) => setRol(r.id, (x) => ({ ...x, fteFijo: v }))} /><em>1 = tiempo completo · 0,5 = medio tiempo · 0,25 = un cuarto.</em></label>
                  )}
                </div>

                {r.modo === 'piezas' && (
                  <div className="tabla-wrap">
                    <table className="tabla fte-piezas">
                      <thead><tr><th>Pieza</th><th className="num">El cliente pide al mes</th><th className="num">1 persona hace al día</th><th className="num">Días de trabajo</th><th className="num">FTE</th><th aria-label="Quitar" /></tr></thead>
                      <tbody>
                        {r.piezas.map((p, j) => (
                          <tr key={p.id}>
                            <td><input aria-label="Nombre de la pieza" value={p.nombre} onChange={(e) => setRol(r.id, (x) => ({ ...x, piezas: x.piezas.map((y) => (y.id === p.id ? { ...y, nombre: e.target.value } : y)) }))} /></td>
                            <td className="num"><Num label="Piezas que pide" ancho={90} value={p.pide} onChange={(v) => setRol(r.id, (x) => ({ ...x, piezas: x.piezas.map((y) => (y.id === p.id ? { ...y, pide: v } : y)) }))} /></td>
                            <td className="num"><Num step={0.25} label="Piezas que hace una persona al día" ancho={90} value={c.piezas[j]?.haceDia ? Math.round(c.piezas[j].haceDia * 100) / 100 : (p.haceDia ?? '')} onChange={(v) => setRol(r.id, (x) => ({ ...x, piezas: x.piezas.map((y) => (y.id === p.id ? { ...y, haceDia: v, hace: '' } : y)) }))} /></td>
                            <td className="num">{c.piezas[j]?.dias ? `${f2(c.piezas[j].dias)} días` : '—'}</td>
                            <td className="num">{f2(c.piezas[j]?.fte)}</td>
                            <td><button type="button" className="icon-btn" aria-label="Quitar pieza" onClick={() => setRol(r.id, (x) => ({ ...x, piezas: x.piezas.filter((y) => y.id !== p.id) }))}>×</button></td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                    <button type="button" className="chip-add" onClick={() => setRol(r.id, (x) => ({ ...x, piezas: [...x.piezas, { id: nid(), nombre: 'Otra pieza', pide: 0, haceDia: '' }] }))}>+ Tipo de pieza</button>
                    <p className="fte-ayuda">Cómo se lee: si el cliente pide 20 y una persona hace 4 al día, son 5 días de trabajo. Con {g.dias || 20} días hábiles al mes, 5 días son {f2(5 / (Number(g.dias) || 20))} FTE. Una pieza que toma un día entero se escribe 1; una que toma medio día, 2; una que toma dos días, 0,5.</p>
                  </div>
                )}

                {r.modo === 'bolsa' && (
                  <div className="fte-resultado">
                    <div><small>Horas al mes</small><b>{c.horasBolsa}{c.horasRegalo ? ` + ${c.horasRegalo}` : ''} h</b><span>{c.horasRegalo ? `${c.horasRegalo} h de regalo` : 'Sin horas de regalo'}</span></div>
                    <div><small>Te cuesta</small><b>{cop(c.costo)}</b><span>Utilidad: {cop(c.utilidad)}</span></div>
                    <div><small>A tarifa por hora serían</small><b>{cop(c.referencia)}</b><span>{c.horasBolsa} h × {cop(r.tarifaHora)}{c.valorRegalo ? ` · el regalo vale ${cop(c.valorRegalo)}` : ''}</span></div>
                    <div className="fte-precio"><small>Valor para el cliente</small><b>{cop(c.precio)}</b><span>{c.ahorro > 0 ? <>Se ahorra <b>{cop(c.ahorro)}</b> al mes</> : ''}</span></div>
                  </div>
                )}
                {r.modo !== 'bolsa' && (
                <div className="fte-resultado">
                  {r.modo === 'piezas' && (
                    <div><small>Se necesitan</small><b>{f2(c.necesario)} FTE</b><span>{f2(c.base)} por piezas + {g.ajustes || 0} % de ajustes</span></div>
                  )}
                  <div className="fte-cobrar">
                    <small>FTE a cobrar</small>
                    {r.modo === 'piezas' ? (
                      <Num step={0.05} label="FTE a cobrar" ancho={100} placeholder={String(Math.round(c.fte * 100) / 100)} value={r.fteManual} onChange={(v) => setRol(r.id, (x) => ({ ...x, fteManual: v }))} />
                    ) : <b>{f2(c.fte)}</b>}
                    <span>{r.modo === 'piezas' ? (r.fteManual === '' ? 'Redondeado hacia arriba. Escribe otro número si quieres.' : <button type="button" className="btn-link" onClick={() => setRol(r.id, (x) => ({ ...x, fteManual: '' }))}>Volver al calculado ({f2(Math.ceil(c.necesario / 0.05 - 1e-9) * 0.05)})</button>) : `${Math.round(c.horas)} h al mes`}</span>
                  </div>
                  <div><small>Equipo</small><b className="fte-equipo">{equipoTexto(c)}</b><span>{r.modo === 'piezas' && c.fte > 0 ? `${Math.round(c.horas)} h al mes · cada persona ≈ ${Math.round(c.totalPiezas / c.fte)} al mes (${f2(c.totalPiezas / c.fte / (Number(g.dias) || 20))} al día)` : ''}</span></div>
                  <div><small>Costo de 1 FTE</small><b>{cop(c.costoFte)}</b><span>{cop(c.costoPersona)} persona{c.gastosFte ? ` + ${cop(c.gastosFte)} gastos` : ''}</span></div>
                  <div className="fte-precio"><small>Tarifa de 1 FTE</small><b>{cop(c.tarifaFte)}</b><span>Valor del rol: <b>{cop(c.precio)}</b>{c.porPieza ? ` · ${cop(Math.round(c.porPieza / 1000) * 1000)} por pieza` : ''}</span></div>
                </div>
                )}
                {c.faltan.length > 0 && <p className="fte-falta">Falta: {c.faltan.join(' y ')}.</p>}

                <details className="fte-mas">
                  <summary>Más ajustes de este rol</summary>
                  <div className="row-inline wrap" style={{ gap: 16, marginTop: 10 }}>
                    <label className="field" style={{ width: 200 }}>Margen propio (vacío = {g.margen} %)<div className="con-unidad"><Num label="Margen propio" value={r.margen} onChange={(v) => setRol(r.id, (x) => ({ ...x, margen: v }))} /><span>%</span></div></label>
                    <label className="row-inline" style={{ fontSize: 14 }}><input type="checkbox" checked={r.sumaPiezas !== false} onChange={(e) => setRol(r.id, (x) => ({ ...x, sumaPiezas: e.target.checked }))} /> Sus piezas suman en el total que ve el cliente</label>
                    <label className="row-inline" style={{ fontSize: 14 }}><input type="checkbox" checked={!!r.gastos} onChange={(e) => setRol(r.id, (x) => ({ ...x, gastos: e.target.checked }))} /> Lleva su parte de gastos generales</label>
                    <div className="row-inline" style={{ marginLeft: 'auto' }}>
                      <button type="button" className="btn btn-light btn-sm" disabled={i === 0} onClick={() => cambiar((d) => { [d.roles[i - 1], d.roles[i]] = [d.roles[i], d.roles[i - 1]]; return d; })}>↑ Subir</button>
                      <button type="button" className="btn btn-light btn-sm" disabled={i === actual.datos.roles.length - 1} onClick={() => cambiar((d) => { [d.roles[i + 1], d.roles[i]] = [d.roles[i], d.roles[i + 1]]; return d; })}>↓ Bajar</button>
                      <button type="button" className="btn btn-light btn-sm" onClick={() => window.confirm(`¿Quitar el rol «${r.nombre}» de este escenario?`) && cambiar((d) => { d.roles = d.roles.filter((x) => x.id !== r.id); return d; })}>Quitar rol</button>
                    </div>
                  </div>
                </details>
              </section>
            );
          })}
          <button type="button" className="btn btn-light" style={{ alignSelf: 'flex-start' }} onClick={() => cambiar((d) => { d.roles.push(rolVacio()); return d; })}><span style={{ color: 'var(--blue)' }}>+</span> Agregar rol</button>

          <section className="block card">
            <h3>Resumen interno <small>· solo para ti</small></h3>
            <div className="tabla-wrap">
              <table className="tabla">
                <thead><tr><th>Rol</th><th className="num">FTE</th><th className="num">Costo al mes</th><th className="num">Tarifa por FTE</th><th className="num">Valor al mes</th><th className="num">Utilidad</th><th className="num">Margen</th></tr></thead>
                <tbody>
                  {res.roles.map((c) => (
                    <tr key={c.id} className={c.fte ? '' : 'apagada'}>
                      <td>{c.nombre}</td><td className="num">{f2(c.fte)}</td><td className="num">{cop(c.costo)}</td><td className="num">{cop(c.tarifaFte)}</td>
                      <td className="num"><b>{cop(c.precio)}</b></td><td className="num">{cop(c.utilidad)}</td><td className="num">{c.precio ? pct(c.utilidad / c.precio) : '—'}</td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr className="fila-total"><td>Total</td><td className="num">{f2(res.fte)}</td><td className="num">{cop(res.costo)}</td><td /><td className="num">{cop(res.precio)}</td><td className="num">{cop(res.utilidad)}</td><td className="num">{pct(res.margenReal)}</td></tr>
                </tfoot>
              </table>
            </div>
            <div className="fte-totales">
              <div><small>Fee mensual antes de IVA</small><b>{cop(res.precio)}</b></div>
              <div><small>IVA {g.iva} %</small><b>{cop(res.iva)}</b></div>
              <div><small>Total mensual con IVA</small><b>{cop(res.total)}</b></div>
              <div><small>Contrato {g.meses} meses, antes de IVA</small><b>{millones(res.anual)}</b></div>
              <div><small>Utilidad al mes</small><b>{cop(res.utilidad)}</b></div>
              <div><small>Utilidad al mes después de renta</small><b>{cop(res.utilidadNeta)}</b></div>
            </div>
          </section>

          <section className="block card fte-cliente">
            <span className="eyebrow">Así lo vería el cliente</span>
            <h3>Equipo dedicado{cliente ? ` para ${cliente}` : ''}</h3>
            <div className="fte-totales">
              <div><small>Piezas al mes</small><b>{res.piezas.toLocaleString('es-CO')}</b><small>Desde cero, adaptaciones y formatos, todo incluido</small></div>
              <div><small>Equipo dedicado</small><b>{f2(res.fte)} FTE</b><small>{Math.round(res.horas).toLocaleString('es-CO')} horas al mes</small></div>
              <div><small>Fee mensual antes de IVA</small><b>{cop(res.precio)}</b><small>Con IVA: {cop(res.total)}</small></div>
            </div>
            <p className="muted" style={{ margin: 0 }}>Un FTE es una persona de tiempo completo ({g.horas} horas al mes). El fee paga la capacidad del equipo, medida en FTE por rol; cada mes se reportan las horas usadas y las piezas entregadas. Las cantidades son una capacidad estimada: varían según la tipología y la complejidad de cada pieza.</p>
            <div className="tabla-wrap">
              <table className="tabla">
                <thead><tr><th>Rol</th><th>Equipo</th><th className="num">Horas al mes</th><th>Capacidad estimada</th><th>Una persona al mes</th><th className="num">Tarifa mensual por FTE</th><th className="num">Valor mensual</th></tr></thead>
                <tbody>
                  {res.roles.filter((c) => c.fte > 0 || (c.modo === 'bolsa' && c.precio > 0)).map((c) => (
                    <tr key={c.id}>
                      <td className="fte-rolnom"><b>{c.nombre}</b></td><td className="fte-capacidad">{c.modo === 'bolsa' ? <b>Bolsa de horas</b> : <><b>{equipoTexto(c)}</b><small>{f2(c.fte)} FTE</small></>}</td><td className="num">{c.modo === 'bolsa' ? `${c.horasBolsa}${c.horasRegalo ? ` + ${c.horasRegalo}` : ''}` : Math.round(c.horas)}</td>
                      <td className="fte-capacidad">{c.modo === 'piezas' && c.totalPiezas ? (
                        <>
                          <b>{c.totalPiezas.toLocaleString('es-CO')} {actual.datos.roles.find((x) => x.id === c.id)?.sumaPiezas === false ? 'textos al mes (para las mismas piezas)' : 'piezas al mes'}</b>
                          <small>{c.piezas.filter((p) => Number(p.pide) > 0).map((p) => `${p.pide} ${p.nombre.toLowerCase()}`).join(' · ')}</small>
                        </>
                      ) : c.modo === 'bolsa' ? (
                        <>
                          <b>Hasta {c.horasBolsa} h al mes{c.horasRegalo ? ` + ${c.horasRegalo} h de regalo` : ''}</b>
                          {c.referencia > 0 && <small>A tarifa por hora serían {cop(c.referencia)}{c.ahorro > 0 ? `: se ahorran ${cop(c.ahorro)} al mes` : ''}.</small>}
                        </>
                      ) : 'Disponibilidad'}</td>
                      <td className="fte-capacidad">{c.modo === 'bolsa' ? '—' : (
                        <>
                          <b>{Number(g.horas) || 0} h</b>
                          {c.modo === 'piezas' && c.fte > 0 && c.totalPiezas > 0 && <small>≈ {Math.round(c.totalPiezas / c.fte)} {actual.datos.roles.find((x) => x.id === c.id)?.sumaPiezas === false ? 'textos' : 'piezas'} · {f2(c.totalPiezas / c.fte / (Number(g.dias) || 20))} al día</small>}
                        </>
                      )}</td>
                      <td className="num">{c.modo === 'bolsa' ? '—' : cop(c.tarifaFte)}</td><td className="num">{cop(c.precio)}</td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr className="fila-total"><td>Total</td><td>{f2(res.fte)} FTE</td><td className="num">{Math.round(res.horas)}</td><td className="fte-capacidad"><b>{res.piezas.toLocaleString('es-CO')} piezas al mes</b></td><td /><td /><td className="num">{cop(res.precio)}</td></tr>
                </tfoot>
              </table>
            </div>
            {(() => {
              const lineas = [
                ...res.roles.filter((c) => c.modo === 'bolsa' && c.horasRegalo > 0).map((c) => `${c.horasRegalo} horas al mes de ${c.nombre.toLowerCase()}${c.valorRegalo ? ` (equivalen a ${cop(c.valorRegalo)})` : ''}`),
                ...String(g.plus || '').split('\n').map((x) => x.trim()).filter(Boolean),
              ];
              return lineas.length > 0 && (
                <div className="fte-plus"><b>Incluido sin costo</b><ul>{lineas.map((l) => <li key={l}>{l}</li>)}</ul></div>
              );
            })()}
            <p className="muted" style={{ margin: 0 }}>Valores mensuales antes de IVA. Con IVA: {cop(res.total)} al mes.</p>
          </section>
        </>
      )}
      {sucio && actual && (
        <div className="fte-sin-guardar" role="status">
          <span>Tienes cambios sin guardar</span>
          <button type="button" className="btn btn-dark btn-sm" disabled={guardando} onClick={guardar}>{guardando ? 'Guardando…' : 'Guardar escenario'}</button>
        </div>
      )}
      {aviso && <div className="toast" role="status">{aviso}</div>}
    </>
  );
}
