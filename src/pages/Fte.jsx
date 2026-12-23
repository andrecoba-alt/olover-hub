// Calculadora FTE: cuánta capacidad de cada persona del equipo se le dedica a un cliente,
// cuánto le cuesta eso a OLOVER (con prestaciones, seguridad social y su parte de los gastos del estudio),
// en cuánto se vende, cuánta utilidad deja y cuántas piezas alcanza a entregar.
// Es una herramienta interna; abajo muestra cómo lo vería el cliente (sin costos ni márgenes).
import { useEffect, useMemo, useState } from 'react';
import { supabase } from '../lib/supabase.js';
import { cop, fechaLarga } from '../lib/moneda.js';
import DineroInput from '../components/DineroInput.jsx';
import { CARGAS, calcular, equipoTexto, escenarioBase, integrante, nid, normalizar, personaVacia, proveedorVacio } from '../lib/fte.js';

const f2 = (x) => (Math.round((Number(x) || 0) * 100) / 100).toLocaleString('es-CO', { maximumFractionDigits: 2 });
const pct = (x) => `${Math.round((Number(x) || 0) * 100)} %`;
const millones = (x) => `$ ${(Math.round((Number(x) || 0) / 100000) / 10).toLocaleString('es-CO')} M`;
const mil = (x) => cop(Math.round((Number(x) || 0) / 1000) * 1000);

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

  const abrirFila = (e) => ({ ...e, datos: normalizar(e.datos || escenarioBase()) });
  const cargar = async (abrirId) => {
    const [e, c] = await Promise.all([
      supabase.from('fte_escenarios').select('*').order('updated_at', { ascending: false }),
      supabase.from('clientes').select('id, nombre').order('nombre'),
    ]);
    if (e.error || c.error) { setError((e.error || c.error).message); return; }
    setLista(e.data); setClientes(c.data);
    const abrir = e.data.find((x) => x.id === abrirId) || e.data[0];
    if (abrir) setActual(abrirFila(abrir));
    else {
      const sura = c.data.find((x) => /seguros sura/i.test(x.nombre)) || c.data.find((x) => /sura/i.test(x.nombre));
      setActual({ nombre: 'Nuevo escenario FTE', cliente_id: sura?.id || null, datos: escenarioBase() });
      setSucio(true);
    }
  };
  useEffect(() => { cargar(); }, []);

  const res = useMemo(() => (actual ? calcular(actual.datos) : null), [actual]);

  const cambiar = (fn) => { setActual((a) => ({ ...a, datos: fn(structuredClone(a.datos)) })); setSucio(true); };
  const setG = (k, v) => cambiar((d) => { d.general[k] = v; return d; });
  const setRol = (id, fn) => cambiar((d) => { d.roles = d.roles.map((r) => (r.id === id ? fn({ ...r }) : r)); return d; });
  const setPersona = (rid, pid, campos) => setRol(rid, (x) => ({ ...x, personas: x.personas.map((y) => (y.id === pid ? { ...y, ...campos } : y)) }));
  const setPieza = (rid, pid, campos) => setRol(rid, (x) => ({ ...x, piezas: x.piezas.map((y) => (y.id === pid ? { ...y, ...campos } : y)) }));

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
    setActual(abrirFila(lista.find((x) => x.id === id))); setSucio(false);
  };
  const nuevo = () => {
    if (sucio && !window.confirm('Tienes cambios sin guardar. ¿Empezar uno nuevo de todos modos?')) return;
    setActual({ nombre: 'Nuevo escenario FTE', cliente_id: null, datos: escenarioBase() }); setSucio(true);
  };
  const duplicar = () => {
    const d = structuredClone(actual.datos);
    d.roles = d.roles.map((r) => ({ ...r, id: nid(), personas: (r.personas || []).map((p) => ({ ...p, id: nid() })), piezas: (r.piezas || []).map((p) => ({ ...p, id: nid() })) }));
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
  const dias = Number(g?.dias) || 20;

  return (
    <>
      <header className="page-head">
        <div>
          <span className="eyebrow">Clientes</span>
          <h1>Calculadora FTE</h1>
          <p>Cuánto tiempo de cada persona del equipo le dedicas a un cliente, cuánto te cuesta, en cuánto lo vendes, cuánta utilidad te deja y cuántas piezas alcanza a entregar.</p>
        </div>
      </header>
      {error && <div className="alert" role="alert">{error}</div>}
      {!actual && !error && <div className="empty">Cargando…</div>}
      {actual && res && (
        <>
          <section className="block card fte-escenario">
            <div className="row-inline wrap">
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
              <label className="field">Horas de una persona al mes<Num label="Horas al mes" value={g.horas} onChange={(v) => setG('horas', v)} /><em>Tiempo completo. Dejamos 160 h productivas.</em></label>
              <label className="field">Días hábiles al mes<Num label="Días hábiles" value={g.dias} onChange={(v) => setG('dias', v)} /><em>Ya sin festivos.</em></label>
              <label className="field">Margen que quieres ganar<div className="con-unidad"><Num label="Margen %" value={g.margen} onChange={(v) => setG('margen', v)} /><span>%</span></div><em>Sobre el precio. 30 % = de cada $100 que paga el cliente, $30 son utilidad.</em></label>
              <label className="field">Tasa de utilización<div className="con-unidad"><Num label="Utilización %" value={g.utilizacion ?? 100} onChange={(v) => setG('utilizacion', v)} /><span>%</span></div><em>Parte del tiempo que de verdad se trabaja para el cliente. Con 90 %, el costo se divide entre 0,90 para cubrir reuniones internas, incapacidades y tiempos muertos. 100 % = sin ajuste.</em></label>
              <label className="field">Colchón para ajustes<div className="con-unidad"><Num label="Colchón %" value={g.ajustes} onChange={(v) => setG('ajustes', v)} /><span>%</span></div><em>Tiempo extra que se va en rondas de ajustes al revisar si las piezas caben.</em></label>
              <label className="field">IVA<div className="con-unidad"><Num label="IVA %" value={g.iva} onChange={(v) => setG('iva', v)} /><span>%</span></div></label>
              <label className="field">Impuesto de renta<div className="con-unidad"><Num label="Renta %" value={g.renta} onChange={(v) => setG('renta', v)} /><span>%</span></div><em>Para ver lo que te queda después de renta.</em></label>
              <label className="field">Meses del contrato<Num label="Meses" value={g.meses} onChange={(v) => setG('meses', v)} /></label>
            </div>
          </section>

          <section className="block card">
            <h3>Gastos generales del estudio</h3>
            <p className="muted" style={{ margin: 0 }}>Es lo que cuesta mantener OLOVER abierto, haya o no proyectos: administración, contabilidad, impuestos locales, 4×1000 y software (sin tu sueldo, que va en Dirección creativa). <b>Cada cliente aporta una parte, no todo</b>: la parte depende de cuánto del equipo ocupa.</p>
            <div className="fte-bases">
              <label className="field">Gastos generales al mes<DineroInput ariaLabel="Gastos generales al mes" value={g.gastos} onChange={(v) => setG('gastos', v)} /><em>Presupuesto 2027.</em></label>
              <label className="field">Personas de producción en todo el estudio<Num step={0.5} label="Personas del estudio" value={g.fteEstudio} onChange={(v) => setG('fteEstudio', v)} /><em>Todas, también las que atienden a otros clientes (en tiempo completo).</em></label>
              <label className="field">Parte que asume este cliente<div className="con-unidad"><Num label="Parte de los gastos %" placeholder={String(Math.round(res.parteAuto * 100))} value={g.parteGastos} onChange={(v) => setG('parteGastos', v)} /><span>%</span></div><em>{res.manual ? <>La escribiste tú. <button type="button" className="btn-link" onClick={() => setG('parteGastos', '')}>Volver al cálculo ({Math.round(res.parteAuto * 100)} %)</button></> : 'Vacío = se calcula solo con las personas que ocupa.'}</em></label>
            </div>
            <p className="fte-nota">
              Este cliente ocupa <b>{f2(res.fteConGastos)}</b> de <b>{f2(res.fteEstudio)}</b> personas del estudio ({pct(res.parteAuto)}).
              {' '}Asume el <b>{pct(res.parte)}</b> de los gastos: <b>{cop(res.gastosCliente)}</b> al mes de {cop(g.gastos)}. El resto lo aportan los demás clientes.
            </p>
          </section>

          {actual.datos.roles.map((r, i) => {
            const c = res.roles.find((x) => x.id === r.id);
            const mover = (
              <details className="fte-mas">
                <summary>Más ajustes</summary>
                <div className="row-inline wrap" style={{ gap: 16, marginTop: 10 }}>
                  {r.tipo === 'equipo' && <label className="field" style={{ width: 200 }}>Margen propio (vacío = {g.margen} %)<div className="con-unidad"><Num label="Margen propio" value={r.margen} onChange={(v) => setRol(r.id, (x) => ({ ...x, margen: v }))} /><span>%</span></div></label>}
                  {r.tipo === 'equipo' && <label className="row-inline" style={{ fontSize: 14 }}><input type="checkbox" checked={!!r.gastos} onChange={(e) => setRol(r.id, (x) => ({ ...x, gastos: e.target.checked }))} /> Carga parte de los gastos del estudio</label>}
                  {r.tipo === 'equipo' && <label className="row-inline" style={{ fontSize: 14 }}><input type="checkbox" checked={r.sumaPiezas !== false} onChange={(e) => setRol(r.id, (x) => ({ ...x, sumaPiezas: e.target.checked }))} /> Sus piezas suman en el total (no marcar en copy: son textos de las mismas piezas)</label>}
                  <div className="row-inline" style={{ marginLeft: 'auto' }}>
                    <button type="button" className="btn btn-light btn-sm" disabled={i === 0} onClick={() => cambiar((d) => { [d.roles[i - 1], d.roles[i]] = [d.roles[i], d.roles[i - 1]]; return d; })}>↑ Subir</button>
                    <button type="button" className="btn btn-light btn-sm" disabled={i === actual.datos.roles.length - 1} onClick={() => cambiar((d) => { [d.roles[i + 1], d.roles[i]] = [d.roles[i], d.roles[i + 1]]; return d; })}>↓ Bajar</button>
                    <button type="button" className="btn btn-light btn-sm" onClick={() => window.confirm(`¿Quitar «${r.nombre}» de este escenario?`) && cambiar((d) => { d.roles = d.roles.filter((x) => x.id !== r.id); return d; })}>Quitar</button>
                  </div>
                </div>
              </details>
            );

            if (r.tipo === 'proveedor') {
              return (
                <section key={r.id} className="block card fte-rol">
                  <div className="row-inline wrap between">
                    <input className="fte-nombre" aria-label="Nombre" value={r.nombre} onChange={(e) => setRol(r.id, (x) => ({ ...x, nombre: e.target.value }))} />
                    <span className="chip">Proveedor externo · valor fijo al mes</span>
                  </div>
                  <div className="fte-bases">
                    <label className="field">Lo que te cuesta al mes<DineroInput ariaLabel="Costo al mes" value={r.valor} onChange={(v) => setRol(r.id, (x) => ({ ...x, valor: v }))} /><em>Lo que pagas por tenerlo disponible, lo use el cliente mucho o poco.</em></label>
                    <label className="field">Horas para el cliente al mes<Num label="Horas incluidas" value={r.horasBolsa} onChange={(v) => setRol(r.id, (x) => ({ ...x, horasBolsa: v }))} /></label>
                    <label className="field">Horas de regalo al mes<Num label="Horas de regalo" value={r.horasRegalo} onChange={(v) => setRol(r.id, (x) => ({ ...x, horasRegalo: v }))} /></label>
                    <label className="field">Tarifa por hora de referencia<DineroInput ariaLabel="Tarifa por hora" value={r.tarifaHora} onChange={(v) => setRol(r.id, (x) => ({ ...x, tarifaHora: v }))} /><em>Lo que vale la hora por fuera del paquete; sirve para mostrar el ahorro.</em></label>
                    <label className="field">Margen<div className="con-unidad"><Num label="Margen" value={r.margen} onChange={(v) => setRol(r.id, (x) => ({ ...x, margen: v }))} /><span>%</span></div><em>0 % = el cliente paga lo mismo que te cuesta.</em></label>
                  </div>
                  <div className="fte-resultado">
                    <div><small>Horas al mes</small><b>{c.horasBolsa}{c.horasRegalo ? ` + ${c.horasRegalo}` : ''} h</b><span>{c.horasRegalo ? `${c.horasRegalo} h de regalo` : ''}</span></div>
                    <div><small>Te cuesta</small><b>{cop(c.costo)}</b></div>
                    <div className="fte-precio"><small>Valor para el cliente</small><b>{cop(c.precio)}</b><span>{c.ahorro > 0 ? <>A tarifa por hora serían {cop(c.referencia)}: se ahorra <b>{cop(c.ahorro)}</b></> : ''}</span></div>
                    <div className="fte-util"><small>Utilidad</small><b>{cop(c.utilidad)}</b><span>{c.precio ? pct(c.utilidad / c.precio) : ''}</span></div>
                  </div>
                  {mover}
                </section>
              );
            }

            const lleno = c.uso > 1.001;
            return (
              <section key={r.id} className="block card fte-rol">
                <div className="row-inline wrap between">
                  <input className="fte-nombre" aria-label="Nombre del rol" value={r.nombre} onChange={(e) => setRol(r.id, (x) => ({ ...x, nombre: e.target.value }))} />
                  <span className="chip">{equipoTexto(c.dedicacion)}{(() => { const em = c.personas.filter((p) => p.carga === 'empleado').reduce((t, p) => t + p.dedicacion, 0); const co = c.personas.filter((p) => p.carga === 'contratista').reduce((t, p) => t + p.dedicacion, 0); return em && co ? ` · ${f2(em)} con prestaciones, ${f2(co)} contratista` : ''; })()}</span>
                </div>

                <div className="tabla-wrap">
                  <table className="tabla fte-piezas fte-personas">
                    <thead><tr><th>Persona</th><th className="num">Dedicación</th><th className="num">Valor mensual (tiempo completo)</th><th>Vinculación</th><th className="num">Prestaciones</th><th className="num">Te cuesta</th><th aria-label="Quitar" /></tr></thead>
                    <tbody>
                      {(r.personas || []).map((p, k) => {
                        const cp = c.personas?.find((x) => x.id === p.id);
                        return (
                          <tr key={p.id}>
                            <td><input aria-label="Nombre o etiqueta" placeholder={`Persona ${k + 1}`} value={p.nombre || ''} onChange={(e) => setPersona(r.id, p.id, { nombre: e.target.value })} /></td>
                            <td className="num"><Num step={0.05} label="Dedicación" ancho={80} value={p.dedicacion} onChange={(v) => setPersona(r.id, p.id, { dedicacion: v })} /></td>
                            <td className="num"><DineroInput ariaLabel="Valor mensual" placeholder="Escríbelo" value={p.valor} onChange={(v) => setPersona(r.id, p.id, { valor: v })} /></td>
                            <td>
                              <select aria-label="Vinculación" value={p.carga} onChange={(e) => { const t = CARGAS.find((x) => x.id === e.target.value); setPersona(r.id, p.id, { carga: t.id, cargaPct: t.pct }); }}>
                                {CARGAS.map((t) => <option key={t.id} value={t.id}>{t.corto}</option>)}
                              </select>
                            </td>
                            <td className="num"><div className="con-unidad"><Num step={0.01} label="Prestaciones %" ancho={80} value={p.cargaPct} onChange={(v) => setPersona(r.id, p.id, { cargaPct: v })} /><span>%</span></div></td>
                            <td className="num">{cp ? cop(cp.costo) : '—'}</td>
                            <td><button type="button" className="icon-btn" aria-label="Quitar persona" disabled={(r.personas || []).length < 2} onClick={() => setRol(r.id, (x) => ({ ...x, personas: x.personas.filter((y) => y.id !== p.id) }))}>×</button></td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
                <div className="row-inline wrap" style={{ gap: 10 }}>
                  <button type="button" className="chip-add" onClick={() => setRol(r.id, (x) => { const u = x.personas?.[x.personas.length - 1]; return { ...x, personas: [...(x.personas || []), integrante(u?.valor ?? '', u?.carga ?? 'empleado')] }; })}>+ Persona</button>
                  <small className="muted">Dedicación: 1 = tiempo completo · 0,5 = medio tiempo. Prestaciones: con «empleado» se suman prima, cesantías, vacaciones, pensión, caja y ARL (38,35 % si la empresa está exonerada de salud y parafiscales; 51,85 % si no). Confírmalo con Manu.</small>
                </div>

                <div className="fte-resultado">
                  <div><small>Te cuesta al mes</small><b>{cop(c.costo)}</b><span>{cop(c.costoPersona)} personas{c.gastosRol ? ` + ${cop(c.gastosRol)} gastos del estudio` : ''}{c.noFacturable ? ` + ${cop(c.noFacturable)} tiempo no facturable` : ''}</span></div>
                  <div className="fte-precio"><small>Valor para el cliente</small><b>{cop(c.precio)}</b><span>{c.dedicacion > 0 ? `${cop(c.tarifaFte)} por persona de tiempo completo` : ''}</span></div>
                  <div className="fte-util"><small>Utilidad</small><b>{cop(c.utilidad)}</b><span>{c.dedicacion > 0 ? `${cop(c.utilidadPorPersona)} por persona · ${pct(c.margen)}` : ''}</span></div>
                  <div><small>Piezas al mes</small><b>{c.totalPiezas ? c.totalPiezas.toLocaleString('es-CO') : '—'}</b><span>{c.totalPiezas ? `${mil(c.porPieza)} cada una · ${Math.round(c.porPersonaMes)} por persona (${f2(c.porPersonaMes / dias)} al día)` : 'Sin piezas: es disponibilidad'}</span></div>
                </div>

                {(r.piezas || []).length > 0 && (
                  <div className="tabla-wrap">
                    <table className="tabla fte-piezas">
                      <thead><tr><th>Lo que entrega</th><th className="num">Piezas al mes</th><th className="num">1 persona hace al día</th><th className="num">Días de trabajo</th><th aria-label="Quitar" /></tr></thead>
                      <tbody>
                        {r.piezas.map((p) => {
                          const cp = c.piezas.find((x) => x.id === p.id);
                          return (
                            <tr key={p.id}>
                              <td><input aria-label="Nombre de la pieza" value={p.nombre} onChange={(e) => setPieza(r.id, p.id, { nombre: e.target.value })} /></td>
                              <td className="num"><Num label="Piezas al mes" ancho={90} value={p.pide} onChange={(v) => setPieza(r.id, p.id, { pide: v })} /></td>
                              <td className="num"><Num step={0.25} label="Piezas que hace una persona al día" ancho={90} value={cp?.haceDia ? Math.round(cp.haceDia * 100) / 100 : (p.haceDia ?? '')} onChange={(v) => setPieza(r.id, p.id, { haceDia: v, hace: '' })} /></td>
                              <td className="num">{cp?.dias ? `${f2(cp.dias)} días` : '—'}</td>
                              <td><button type="button" className="icon-btn" aria-label="Quitar pieza" onClick={() => setRol(r.id, (x) => ({ ...x, piezas: x.piezas.filter((y) => y.id !== p.id) }))}>×</button></td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
                <div className="row-inline wrap" style={{ gap: 10 }}>
                  <button type="button" className="chip-add" onClick={() => setRol(r.id, (x) => ({ ...x, piezas: [...(x.piezas || []), { id: nid(), nombre: 'Otra pieza', pide: 0, haceDia: '' }] }))}>+ Pieza</button>
                  {c.totalPiezas > 0 && (
                    <p className={`fte-cabe ${lleno ? 'no' : ''}`}>
                      Estas piezas ocupan <b>{f2(c.diasUsados)}</b> días{g.ajustes ? ` (+${g.ajustes} % de ajustes)` : ''} de <b>{f2(c.diasDisponibles)}</b> disponibles: <b>{pct(c.uso)}</b> del tiempo.
                      {lleno ? ` No alcanza: se necesitan ${f2(c.sugerido)} FTE.` : ''}
                      {Math.abs(c.sugerido - c.dedicacion) > 0.001 && <> <button type="button" className="btn-link" onClick={() => setRol(r.id, (x) => ({ ...x, dedicacion: c.sugerido }))}>Usar {f2(c.sugerido)} FTE</button></>}
                    </p>
                  )}
                </div>
                {c.faltan.length > 0 && <p className="fte-falta">Falta: {c.faltan.join(' y ')}.</p>}
                {mover}
              </section>
            );
          })}
          <div className="row-inline wrap">
            <button type="button" className="btn btn-light" onClick={() => cambiar((d) => { d.roles.push(personaVacia()); return d; })}><span style={{ color: 'var(--blue)' }}>+</span> Persona del equipo</button>
            <button type="button" className="btn btn-light" onClick={() => cambiar((d) => { d.roles.push(proveedorVacio()); return d; })}><span style={{ color: 'var(--blue)' }}>+</span> Proveedor externo</button>
          </div>

          <section className="block card">
            <h3>Costos y utilidad, uno por uno <small>· solo para ti</small></h3>
            <div className="tabla-wrap">
              <table className="tabla">
                <thead><tr><th>Rol</th><th className="num">Dedicación</th><th className="num">Personas</th><th className="num">Gastos del estudio</th><th className="num">Tiempo no facturable</th><th className="num">Te cuesta</th><th className="num">Valor al cliente</th><th className="num">Utilidad</th><th className="num">Utilidad por persona</th><th className="num">Margen</th></tr></thead>
                <tbody>
                  {res.roles.map((c) => (
                    <tr key={c.id}>
                      <td>{c.nombre}</td>
                      <td className="num">{c.tipo === 'proveedor' ? `${c.horasBolsa} h` : `${f2(c.dedicacion)} FTE`}</td>
                      <td className="num">{cop(c.costoPersona)}</td>
                      <td className="num">{c.gastosRol ? cop(c.gastosRol) : '—'}</td>
                      <td className="num">{c.noFacturable ? cop(c.noFacturable) : '—'}</td>
                      <td className="num">{cop(c.costo)}</td>
                      <td className="num"><b>{cop(c.precio)}</b></td>
                      <td className="num">{cop(c.utilidad)}</td>
                      <td className="num">{c.tipo === 'equipo' && c.dedicacion ? cop(c.utilidadPorPersona) : '—'}</td>
                      <td className="num">{c.precio ? pct(c.utilidad / c.precio) : '—'}</td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr className="fila-total"><td>Total</td><td className="num">{f2(res.fte)} FTE</td><td className="num">{cop(res.roles.reduce((t, r) => t + (r.costoPersona || 0), 0))}</td><td className="num">{cop(res.roles.reduce((t, r) => t + (r.gastosRol || 0), 0))}</td><td className="num">{cop(res.noFacturable)}</td><td className="num">{cop(res.costo)}</td><td className="num">{cop(res.precio)}</td><td className="num">{cop(res.utilidad)}</td><td /><td className="num">{pct(res.margenReal)}</td></tr>
                </tfoot>
              </table>
            </div>
            <div className="fte-totales">
              <div><small>Fee mensual antes de IVA</small><b>{cop(res.precio)}</b></div>
              <div><small>Total mensual con IVA</small><b>{cop(res.total)}</b></div>
              <div><small>Te cuesta al mes</small><b>{cop(res.costo)}</b></div>
              <div><small>Utilidad al mes</small><b>{cop(res.utilidad)}</b><small>Después de renta: {cop(res.utilidadNeta)}</small></div>
              <div><small>Contrato {g.meses} meses, antes de IVA</small><b>{millones(res.anual)}</b></div>
            </div>

            <h3 style={{ marginTop: 10 }}>Comparación con la regla de los tercios</h3>
            <p className="muted" style={{ margin: 0 }}>Regla usada en agencias para saber si una tarifa es sana: lo que paga el cliente por una persona se reparte en <b>un tercio para su sueldo, un tercio para gastos y un tercio para utilidad</b>. O sea, la tarifa de referencia es <b>sueldo × 3</b>. Si tu valor queda muy por debajo, estás cobrando poco; si queda muy por encima, puedes estar caro frente al mercado.</p>
            <div className="tabla-wrap">
              <table className="tabla">
                <thead><tr><th>Rol</th><th className="num">Dedicación</th><th className="num">Tu valor al cliente</th><th className="num">Regla de los tercios</th><th className="num">Diferencia</th></tr></thead>
                <tbody>
                  {res.roles.filter((c) => c.tipo === 'equipo' && c.dedicacion > 0 && c.tercios > 0).map((c) => {
                    const dif = c.precio / c.tercios - 1;
                    return (
                      <tr key={c.id}>
                        <td>{c.nombre}</td><td className="num">{f2(c.dedicacion)} FTE</td><td className="num">{cop(c.precio)}</td><td className="num">{cop(c.tercios)}</td>
                        <td className={`num ${dif < -0.15 ? 'fte-dif-bajo' : dif > 0.15 ? 'fte-dif-alto' : ''}`}>{dif > 0 ? '+' : ''}{Math.round(dif * 100)} %</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>

          <section className="block card">
            <h3>Plus y regalos para el cliente</h3>
            <textarea rows={3} aria-label="Plus y regalos" placeholder="Uno por línea. Ejemplo: Conversatorio de tendencias cada semestre" value={g.plus || ''} onChange={(e) => setG('plus', e.target.value)} style={{ width: '100%' }} className="fte-textarea" />
            <small className="muted">Salen en la vista del cliente como «Incluido sin costo». Las horas de regalo de un proveedor ya salen solas.</small>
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
                <thead><tr><th>Rol</th><th>Equipo</th><th className="num">Horas al mes</th><th>Capacidad estimada</th><th>Una persona al mes</th><th className="num">Valor mensual</th></tr></thead>
                <tbody>
                  {res.roles.filter((c) => c.precio > 0).map((c) => (
                    <tr key={c.id}>
                      <td className="fte-rolnom"><b>{c.nombre}</b></td>
                      <td className="fte-capacidad">{c.tipo === 'proveedor' ? <b>Bolsa de horas</b> : <><b>{equipoTexto(c.dedicacion)}</b><small>{f2(c.dedicacion)} FTE</small></>}</td>
                      <td className="num">{c.tipo === 'proveedor' ? `${c.horasBolsa}${c.horasRegalo ? ` + ${c.horasRegalo}` : ''}` : Math.round(c.horas)}</td>
                      <td className="fte-capacidad">
                        {c.tipo === 'proveedor' ? (
                          <><b>Hasta {c.horasBolsa} h al mes{c.horasRegalo ? ` + ${c.horasRegalo} h de regalo` : ''}</b>{c.referencia > 0 && <small>A tarifa por hora serían {cop(c.referencia)}{c.ahorro > 0 ? `: se ahorran ${cop(c.ahorro)} al mes` : ''}.</small>}</>
                        ) : c.totalPiezas ? (
                          <><b>{c.totalPiezas.toLocaleString('es-CO')} {c.sumaPiezas ? 'piezas' : 'textos'} al mes</b><small>{c.piezas.filter((p) => Number(p.pide) > 0).map((p) => `${p.pide} ${p.nombre.toLowerCase()}`).join(' · ')}</small></>
                        ) : 'Disponibilidad'}
                      </td>
                      <td className="fte-capacidad">{c.tipo === 'proveedor' ? '—' : <><b>{Number(g.horas) || 0} h</b>{c.totalPiezas > 0 && <small>≈ {Math.round(c.porPersonaMes)} {c.sumaPiezas ? 'piezas' : 'textos'} · {f2(c.porPersonaMes / dias)} al día</small>}</>}</td>
                      <td className="num">{cop(c.precio)}</td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr className="fila-total"><td>Total</td><td>{f2(res.fte)} FTE</td><td className="num">{Math.round(res.horas)}</td><td className="fte-capacidad"><b>{res.piezas.toLocaleString('es-CO')} piezas al mes</b></td><td /><td className="num">{cop(res.precio)}</td></tr>
                </tfoot>
              </table>
            </div>
            {(() => {
              const lineas = [
                ...res.roles.filter((c) => c.tipo === 'proveedor' && c.horasRegalo > 0).map((c) => `${c.horasRegalo} horas al mes de ${c.nombre.toLowerCase()}${c.valorRegalo ? ` (equivalen a ${cop(c.valorRegalo)})` : ''}`),
                ...String(g.plus || '').split('\n').map((x) => x.trim()).filter(Boolean),
              ];
              return lineas.length > 0 && <div className="fte-plus"><b>Incluido sin costo</b><ul>{lineas.map((l) => <li key={l}>{l}</li>)}</ul></div>;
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
