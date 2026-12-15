// Portal de un fee mensual. Lo ven:
//  · el cliente por enlace (consulta: solo ver · gestión: pedir, priorizar, activar el regalo, dejar notas)
//  · OLOVER desde Fees (admin: además cambia estados, créditos, reprocesos, entregas, compañías y personas)
// Todo lo que pasa queda en la trazabilidad.
import { useEffect, useMemo, useState } from 'react';
import { supabase } from '../lib/supabase.js';
import {
  ACTIVOS, BOLSAS, ESTADOS, TIPOS, agrupar, diasEntrega, fechaCorta, fechaHora, mesesPlan, n1, nombreMes,
  regalo as calcRegalo, resumenMes, rodaje as calcRodaje, totalCr,
} from '../lib/feeMensual.js';
import '../fee-portal.css';

const LS_QUIEN = 'olover-fee-quien';

const IcoRegalo = ({ size = 22 }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" aria-hidden="true">
    <rect x="4" y="11" width="16" height="9" rx="1.6" /><rect x="3" y="7.5" width="18" height="3.5" rx="1" /><path d="M12 7.5V20" />
    <path d="M12 7.5c-1.6-3.6-5.6-3.6-5-1 .4 1.4 2.8 1 5 1zM12 7.5c1.6-3.6 5.6-3.6 5-1-.4 1.4-2.8 1-5 1z" />
  </svg>
);

const IcoTipo = ({ tipo }) => {
  const p = {
    diseno: <><rect x="5" y="5" width="14" height="14" rx="2.5" /><circle cx="10" cy="10" r="2" /><path d="M19 15l-4-4-8 8" /></>,
    animacion: <><circle cx="8" cy="15" r="3" /><path d="M11 13.5c2-4 5-7 8-8" strokeDasharray="1.5 2.5" /></>,
    video: <><rect x="3.5" y="6" width="12" height="12" rx="2" /><path d="M15.5 10.5l5-3v9l-5-3z" /></>,
    rodaje: <><path d="M5 9V5h4M19 9V5h-4M5 15v4h4M19 15v4h-4" /><circle cx="12" cy="12" r="2.4" /></>,
    copy: <><path d="M6 7h12M6 11h12M6 15h7" /><path d="M16 15v4" /></>,
    otro: <circle cx="12" cy="12" r="6" />,
  }[tipo] || <circle cx="12" cy="12" r="6" />;
  return <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{p}</svg>;
};

const Estado = ({ e }) => <span className={`fp-estado e-${e}`}>{ESTADOS[e]?.label || e}</span>;

function Modal({ titulo, onClose, children, ancho = 560 }) {
  useEffect(() => {
    const k = (ev) => ev.key === 'Escape' && onClose();
    window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k);
  }, [onClose]);
  return (
    <div className="fp-velo" role="presentation" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="fp-modal" role="dialog" aria-modal="true" aria-label={titulo} style={{ maxWidth: ancho }}>
        <div className="fp-modal-h"><h3>{titulo}</h3><button type="button" className="fp-x" aria-label="Cerrar" onClick={onClose}>×</button></div>
        {children}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- Portal
export default function FeePortal({ token, adminId, arriba }) {
  const [d, setD] = useState(null);
  const [error, setError] = useState('');
  const [aviso, setAviso] = useState('');
  const [mes, setMes] = useState(null);
  const [tab, setTab] = useState('trafico');
  const [abierta, setAbierta] = useState(null);
  const [nueva, setNueva] = useState(false);
  const [quien, setQuien] = useState(() => { try { return localStorage.getItem(LS_QUIEN) || ''; } catch { return ''; } });
  const [pendiente, setPendiente] = useState(null);
  const [ocupado, setOcupado] = useState(false);

  const cargar = async () => {
    const r = adminId ? await supabase.rpc('fee_portal_admin', { p_id: adminId }) : await supabase.rpc('fee_portal', { p_token: token });
    if (r.error) { setError(r.error.message); setD(false); return; }
    setD(r.data || false);
  };
  useEffect(() => { cargar(); }, [token, adminId]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (d && !mes) setMes(d.mes_actual); }, [d, mes]);
  useEffect(() => { if (!aviso) return undefined; const t = setTimeout(() => setAviso(''), 3800); return () => clearTimeout(t); }, [aviso]);

  const ejecutar = async (accion, datos, msg, nombre = quien) => {
    setOcupado(true); setError('');
    const r = adminId
      ? await supabase.rpc('fee_accion_admin', { p_id: adminId, p_accion: accion, p_datos: datos || {} })
      : await supabase.rpc('fee_accion', { p_token: token, p_quien: nombre, p_accion: accion, p_datos: datos || {} });
    setOcupado(false);
    if (r.error) { setError(r.error.message.replace(/^.*?ERROR:\s*/, '')); return false; }
    setD(r.data); if (msg) setAviso(msg);
    return true;
  };
  // En el enlace de gestión, cada cambio lleva el nombre de quien lo hace
  const act = (accion, datos, msg) => new Promise((resolve) => {
    if (adminId || quien) { ejecutar(accion, datos, msg).then(resolve); return; }
    setPendiente({ run: (nombre) => ejecutar(accion, datos, msg, nombre).then(resolve), cancel: () => resolve(false) });
  });

  if (d === null) return <div className="fp"><div className="fp-vacio">Cargando…</div></div>;
  if (d === false) return <div className="fp"><div className="fp-vacio">{error || 'Este enlace no está disponible. Pídele uno nuevo a OLOVER Studio.'}</div></div>;

  const gestiona = d.rol === 'gestion' || d.rol === 'admin';
  const admin = d.rol === 'admin';
  const mesSel = mes || d.mes_actual;
  const sol = abierta ? d.solicitudes.find((s) => s.id === abierta) : null;

  return (
    <div className="fp">
      <Encabezado d={d} gestiona={gestiona} act={act} quien={quien} cambiarQuien={() => setPendiente({ run: async () => true, cancel: () => {} })} />
      {arriba}
      <Resumen d={d} mes={mesSel} setMes={setMes} />
      <nav className="fp-tabs" aria-label="Secciones">
        {[['trafico', 'Tráfico', d.solicitudes.filter((s) => ACTIVOS.includes(s.estado)).length], ['entregas', 'Entregas'], ['metricas', 'Métricas'], ['actividad', 'Trazabilidad'], ...(admin ? [['equipo', 'Compañías y personas']] : [])]
          .map(([k, l, c]) => <button key={k} type="button" className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>{l}{c ? <span>{c}</span> : null}</button>)}
      </nav>
      {error && <div className="fp-error" role="alert">{error}</div>}
      {tab === 'trafico' && <Trafico d={d} gestiona={gestiona} abrir={setAbierta} nueva={() => setNueva(true)} act={act} ocupado={ocupado} />}
      {tab === 'entregas' && <Entregas d={d} abrir={setAbierta} />}
      {tab === 'metricas' && <Metricas d={d} mes={mesSel} />}
      {tab === 'actividad' && <Actividad d={d} abrir={setAbierta} />}
      {tab === 'equipo' && admin && <Equipo d={d} act={act} />}
      <footer className="fp-pie">
        <span><b>OLOVER Studio</b> · Ideas en movimiento</span>
        <span>{d.rol === 'consulta' ? 'Vista de consulta' : d.rol === 'gestion' ? 'Vista de gestión' : 'Vista de OLOVER'} · ¿Dudas? solicitudes@oloverstudio.com</span>
      </footer>

      {sol && <Detalle d={d} s={sol} rol={d.rol} act={act} cerrar={() => setAbierta(null)} />}
      {nueva && <Nueva d={d} admin={admin} act={act} cerrar={() => setNueva(false)} />}
      {pendiente && (
        <NombreModal inicial={quien} cerrar={() => { pendiente.cancel(); setPendiente(null); }}
          guardar={(n) => { try { localStorage.setItem(LS_QUIEN, n); } catch { /* sin almacenamiento */ } setQuien(n); const p = pendiente; setPendiente(null); p.run(n); }} />
      )}
      {aviso && <div className="fp-toast" role="status">{aviso}</div>}
    </div>
  );
}

function NombreModal({ inicial, guardar, cerrar }) {
  const [n, setN] = useState(inicial || '');
  return (
    <Modal titulo="¿Quién hace el cambio?" onClose={cerrar} ancho={420}>
      <p className="fp-sub">Queda en la trazabilidad de cada solicitud. Lo pedimos una sola vez en este navegador.</p>
      <form onSubmit={(e) => { e.preventDefault(); if (n.trim().length >= 2) guardar(n.trim()); }}>
        <label className="fp-campo">Tu nombre<input autoFocus value={n} onChange={(e) => setN(e.target.value)} placeholder="Nombre y apellido" /></label>
        <div className="fp-acciones"><button type="submit" className="fp-btn fp-btn-dark" disabled={n.trim().length < 2}>Continuar</button></div>
      </form>
    </Modal>
  );
}

// ---------------------------------------------------------------- Encabezado con el regalo arriba a la derecha
function Encabezado({ d, gestiona, act, quien, cambiarQuien }) {
  const g = calcRegalo(d);
  const [confirmar, setConfirmar] = useState(false);
  return (
    <header className="fp-top">
      <div className="fp-marca">
        <img src="/logo-olover.png" alt="OLOVER Studio" />
        <span className="fp-sep" />
        <div>
          <b>{d.cliente}</b>
          <small>Plan {d.plan || d.nombre} · {n1(d.creditos_mes)} créditos al mes{d.demo ? ' · demo' : ''}</small>
        </div>
      </div>
      <div className="fp-top-r">
        {d.rol === 'gestion' && quien && <button type="button" className="fp-quien" onClick={cambiarQuien} title="Cambiar el nombre">Gestionas como <b>{quien}</b></button>}
        {g.total > 0 && (
          <div className={`fp-regalo${g.activo ? ' activo' : ''}${g.puedeActivar ? ' listo' : ''}`}>
            <span className="fp-regalo-ico"><IcoRegalo /></span>
            <div>
              <small>Créditos de regalo</small>
              <b>{n1(g.disponibles)} <em>de {n1(g.total)}</em></b>
              <small>{g.activo ? 'Activos este mes' : g.puedeActivar ? 'Listos para usar' : 'Se activan cuando se acaben los del mes'}</small>
            </div>
            {gestiona && g.puedeActivar && <button type="button" className="fp-regalo-btn" onClick={() => setConfirmar(true)}>Usar</button>}
          </div>
        )}
      </div>
      {confirmar && (
        <Modal titulo="Usar los créditos de regalo" onClose={() => setConfirmar(false)} ancho={440}>
          <p className="fp-sub">Quedan {n1(Math.max(0, g.quedanMes))} créditos del mes. Al activar el regalo, las solicitudes nuevas de {nombreMes(d.mes_actual)} se cargan a los {n1(g.disponibles)} créditos de regalo{g.vence ? `, vigentes hasta ${nombreMes(g.vence)}` : ''}.</p>
          <div className="fp-acciones">
            <button type="button" className="fp-btn fp-btn-light" onClick={() => setConfirmar(false)}>Ahora no</button>
            <button type="button" className="fp-btn fp-btn-regalo" onClick={async () => { if (await act('regalo', {}, 'Créditos de regalo activados.')) setConfirmar(false); }}><IcoRegalo size={18} /> Activar regalo</button>
          </div>
        </Modal>
      )}
    </header>
  );
}

// ---------------------------------------------------------------- Resumen del mes
function Resumen({ d, mes, setMes }) {
  const r = resumenMes(d, mes);
  const rod = calcRodaje(d);
  const meses = mesesPlan(d);
  const activas = d.solicitudes.filter((s) => ACTIVOS.includes(s.estado));
  const revision = activas.filter((s) => s.estado === 'revision').length;
  const base = Math.max(r.total, r.usados) || 1;
  const pct = (v) => `${Math.max(0, (v / base) * 100)}%`;
  const actual = mes === d.mes_actual;
  return (
    <section className="fp-resumen">
      <div className="fp-meses" role="group" aria-label="Mes">
        {meses.map((m) => <button key={m} type="button" className={m === mes ? 'on' : ''} onClick={() => setMes(m)}>{nombreMes(m, true)}{m === d.mes_actual ? ' · hoy' : ''}</button>)}
      </div>
      <div className="fp-res-grid">
        <div className="fp-creditos">
          <div className="fp-cr-top">
            <img src="/olocoin-contorno.png" alt="" className="fp-coin" />
            <div>
              <small>{actual ? 'Créditos disponibles este mes' : `Créditos de ${nombreMes(mes)}`}</small>
              <b>{n1(actual ? Math.max(0, r.disponibles) : r.usados)}</b>
              <small>{actual
                ? (r.disponibles < 0 ? `Se pasaron ${n1(-r.disponibles)} créditos de los ${n1(r.total)} de ${nombreMes(mes)}` : `de ${n1(r.total)} créditos de ${nombreMes(mes)}`)
                : `usados de ${n1(r.total)} · los créditos del mes no se acumulan`}</small>
            </div>
          </div>
          <div className="fp-barra" role="img" aria-label={`${n1(r.entregados)} entregados, ${n1(r.enCurso)} en curso, ${n1(r.porConfirmar)} por confirmar de ${n1(r.total)}`}>
            <span className="b-ent" style={{ width: pct(r.entregados) }} />
            <span className="b-cur" style={{ width: pct(r.enCurso) }} />
            <span className="b-con" style={{ width: pct(r.porConfirmar) }} />
          </div>
          <div className="fp-leyenda">
            <span><i className="b-ent" />Entregados <b>{n1(r.entregados)}</b></span>
            <span><i className="b-cur" />En curso <b>{n1(r.enCurso)}</b></span>
            <span><i className="b-con" />Por confirmar <b>{n1(r.porConfirmar)}</b></span>
            <span><i />Disponibles <b>{n1(Math.max(0, r.disponibles))}</b></span>
          </div>
          {r.regaloMes > 0 && <p className="fp-nota-regalo"><IcoRegalo size={16} /> Además se usaron {n1(r.regaloMes)} créditos de regalo en {nombreMes(mes)}.</p>}
        </div>
        <div className="fp-mini">
          {rod && (
            <div className="fp-mini-c">
              <span className="fp-mini-ico" style={{ color: TIPOS.rodaje.color }}><IcoTipo tipo="rodaje" /></span>
              <small>Horas de rodaje disponibles</small>
              <b>{n1(rod.disponibles)} h</b>
              <small>{n1(rod.H)} h al mes · {rod.vencenEsteMes > 0 ? `${n1(rod.vencenEsteMes)} h vencen en ${nombreMes(d.mes_actual, true)}` : `duran ${rod.vence} meses`}</small>
            </div>
          )}
          {d.copy_incluido && (
            <div className="fp-mini-c">
              <span className="fp-mini-ico" style={{ color: TIPOS.copy.color }}><IcoTipo tipo="copy" /></span>
              <small>Copy e ideación</small>
              <b>{r.copy} <em>{r.copy === 1 ? 'solicitud' : 'solicitudes'}</em></b>
              <small>Incluido en el plan, sin créditos</small>
            </div>
          )}
          <div className="fp-mini-c">
            <span className="fp-mini-ico" style={{ color: '#007cdc' }}><IcoTipo tipo="otro" /></span>
            <small>En el tráfico</small>
            <b>{activas.length} <em>activas</em></b>
            <small>{revision ? `${revision} esperan tu revisión` : 'Nada pendiente de revisión'}</small>
          </div>
        </div>
      </div>
    </section>
  );
}

// ---------------------------------------------------------------- Tráfico (un solo orden para todas las compañías)
function Trafico({ d, gestiona, abrir, nueva, act, ocupado }) {
  const emp = useMemo(() => Object.fromEntries(d.empresas.map((e) => [e.id, e])), [d.empresas]);
  const per = useMemo(() => Object.fromEntries(d.personas.map((p) => [p.id, p])), [d.personas]);
  const activas = useMemo(() => d.solicitudes.filter((s) => ACTIVOS.includes(s.estado)).sort((a, b) => a.orden - b.orden || a.numero - b.numero), [d.solicitudes]);
  const [orden, setOrden] = useState(activas.map((s) => s.id));
  const [filtro, setFiltro] = useState('');
  const [arrastra, setArrastra] = useState(null);
  useEffect(() => { setOrden(activas.map((s) => s.id)); }, [activas]);
  const porId = Object.fromEntries(activas.map((s) => [s.id, s]));
  const lista = orden.map((id) => porId[id]).filter(Boolean).filter((s) => !filtro || s.empresa_id === filtro);
  const cambiado = orden.join() !== activas.map((s) => s.id).join();
  const mover = (id, a) => {
    const o = [...orden]; const i = o.indexOf(id); const j = typeof a === 'number' ? a : o.indexOf(a);
    if (i < 0 || j < 0 || i === j) return;
    o.splice(i, 1); o.splice(j, 0, id); setOrden(o);
  };
  const recientes = d.solicitudes.filter((s) => s.estado === 'entregada').sort((a, b) => (b.entregada_at || '').localeCompare(a.entregada_at || '')).slice(0, 4);

  return (
    <section className="fp-sec">
      <div className="fp-sec-h">
        <div>
          <h2>Tráfico de solicitudes</h2>
          <p className="fp-sub">{gestiona ? 'Un solo orden para todas las compañías. Arrastra o usa las flechas: la #1 es lo primero que atiende OLOVER.' : 'Un solo orden para todas las compañías: la #1 es lo primero que atiende OLOVER.'}</p>
        </div>
        {gestiona && <button type="button" className="fp-btn fp-btn-dark" onClick={nueva}>+ Nueva solicitud</button>}
      </div>
      <div className="fp-filtros" role="group" aria-label="Compañía">
        <button type="button" className={!filtro ? 'on' : ''} onClick={() => setFiltro('')}>Todas</button>
        {d.empresas.map((e) => <button key={e.id} type="button" className={filtro === e.id ? 'on' : ''} onClick={() => setFiltro(e.id)}><i style={{ background: e.color }} />{e.nombre}</button>)}
      </div>
      {filtro && gestiona && <p className="fp-sub" style={{ margin: '0 0 8px' }}>Para cambiar el orden, vuelve a «Todas».</p>}
      {lista.length ? (
        <ol className="fp-lista">
          {lista.map((s) => {
            const pos = orden.indexOf(s.id) + 1;
            const p = per[s.persona_id]; const e = emp[s.empresa_id];
            const puedeMover = gestiona && !filtro;
            return (
              <li key={s.id} className={`fp-row${arrastra === s.id ? ' arrastrando' : ''}`}
                draggable={puedeMover} onDragStart={() => setArrastra(s.id)} onDragEnd={() => setArrastra(null)}
                onDragOver={(ev) => { if (puedeMover && arrastra) { ev.preventDefault(); if (arrastra !== s.id) mover(arrastra, s.id); } }}>
                <span className={`fp-pos${pos <= 3 ? ' top' : ''}`} aria-label={`Prioridad ${pos}`}>{pos}</span>
                <button type="button" className="fp-row-main" onClick={() => abrir(s.id)}>
                  <b>{s.titulo}</b>
                  <span className="fp-row-meta">
                    <span className="fp-emp"><i style={{ background: e?.color || '#9aa3b2' }} />{e?.nombre || 'Sin compañía'}</span>
                    <span>{p?.nombre || '—'}{s.area ? ` · ${s.area}` : ''}</span>
                    <span className="fp-num">#{s.numero}</span>
                  </span>
                </button>
                <span className="fp-row-serv"><span style={{ color: TIPOS[s.tipo]?.color }}><IcoTipo tipo={s.tipo} /></span>{s.servicio}{s.cantidad ? ` × ${n1(s.cantidad)}` : ''}</span>
                <span className="fp-row-cr">{s.bolsa === 'rodaje' ? `${n1(s.horas)} h` : s.bolsa === 'copy' ? 'Incluido' : <>{n1(totalCr(s))}<small> cr.</small></>}{s.bolsa === 'regalo' && <span className="fp-mini-regalo" title="Créditos de regalo"><IcoRegalo size={13} /></span>}</span>
                <Estado e={s.estado} />
                <span className="fp-row-fecha">{s.fecha_deseada ? fechaCorta(s.fecha_deseada) : ''}</span>
                {puedeMover && (
                  <span className="fp-flechas">
                    <button type="button" aria-label="Subir prioridad" disabled={pos === 1} onClick={() => mover(s.id, pos - 2)}>↑</button>
                    <button type="button" aria-label="Bajar prioridad" disabled={pos === orden.length} onClick={() => mover(s.id, pos)}>↓</button>
                  </span>
                )}
              </li>
            );
          })}
        </ol>
      ) : <div className="fp-vacio">No hay solicitudes activas{filtro ? ' de esta compañía' : ''}.</div>}
      {cambiado && (
        <div className="fp-guardar">
          <span>Cambiaste el orden del tráfico.</span>
          <button type="button" className="fp-btn fp-btn-light" onClick={() => setOrden(activas.map((s) => s.id))}>Deshacer</button>
          <button type="button" className="fp-btn fp-btn-lima" disabled={ocupado} onClick={() => act('priorizar', { ids: orden }, 'Prioridades guardadas.')}>Guardar prioridades</button>
        </div>
      )}
      {recientes.length > 0 && (
        <>
          <h3 className="fp-h3 plano">Entregado hace poco</h3>
          <div className="fp-recientes">
            {recientes.map((s) => (
              <button key={s.id} type="button" className="fp-rec" onClick={() => abrir(s.id)}>
                <span className="fp-rec-ico" style={{ background: TIPOS[s.tipo]?.color }}><IcoTipo tipo={s.tipo} /></span>
                <span><b>{s.titulo}</b><small>{emp[s.empresa_id]?.nombre} · {fechaCorta(s.entregada_at)}</small></span>
              </button>
            ))}
          </div>
        </>
      )}
    </section>
  );
}

// ---------------------------------------------------------------- Entregas con buscador
function Entregas({ d, abrir }) {
  const [q, setQ] = useState('');
  const [fe, setFe] = useState('');
  const [ft, setFt] = useState('');
  const emp = Object.fromEntries(d.empresas.map((e) => [e.id, e]));
  const per = Object.fromEntries(d.personas.map((p) => [p.id, p]));
  const norm = (t) => (t || '').toString().toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
  const qq = norm(q.trim());
  const lista = d.solicitudes.filter((s) => s.estado === 'entregada')
    .filter((s) => !fe || s.empresa_id === fe).filter((s) => !ft || s.tipo === ft)
    .filter((s) => !qq || norm([s.titulo, s.servicio, s.area, `#${s.numero}`, emp[s.empresa_id]?.nombre, per[s.persona_id]?.nombre, s.detalle].join(' ')).includes(qq))
    .sort((a, b) => (b.entregada_at || '').localeCompare(a.entregada_at || ''));
  const grupos = [];
  lista.forEach((s) => {
    const m = `${(s.entregada_at || s.mes).slice(0, 7)}-01`;
    const g = grupos.find((x) => x.mes === m);
    if (g) g.items.push(s); else grupos.push({ mes: m, items: [s] });
  });
  return (
    <section className="fp-sec">
      <div className="fp-sec-h"><div><h2>Entregas</h2><p className="fp-sub">Todo lo entregado, con su link. Busca por pieza, compañía, persona, área o número.</p></div></div>
      <div className="fp-buscador">
        <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar: «testimoniales», «EPS», «#24», «Laura»…" aria-label="Buscar entregas" />
        <select value={fe} onChange={(e) => setFe(e.target.value)} aria-label="Compañía"><option value="">Todas las compañías</option>{d.empresas.map((e) => <option key={e.id} value={e.id}>{e.nombre}</option>)}</select>
        <select value={ft} onChange={(e) => setFt(e.target.value)} aria-label="Tipo"><option value="">Todos los tipos</option>{Object.entries(TIPOS).filter(([k]) => k !== 'otro').map(([k, t]) => <option key={k} value={k}>{t.label}</option>)}</select>
      </div>
      <p className="fp-sub" style={{ margin: '4px 0 0' }}>{lista.length} {lista.length === 1 ? 'entrega' : 'entregas'}</p>
      {grupos.map((g) => (
        <div key={g.mes}>
          <h3 className="fp-h3">{nombreMes(g.mes)}</h3>
          <div className="fp-galeria">
            {g.items.map((s) => (
              <article key={s.id} className="fp-card">
                <button type="button" className="fp-prev" style={{ '--c': TIPOS[s.tipo]?.color, backgroundImage: s.entregable_previa ? `url(${s.entregable_previa})` : undefined }} onClick={() => abrir(s.id)} aria-label={`Ver ${s.titulo}`}>
                  {!s.entregable_previa && <span className="fp-prev-ico"><IcoTipo tipo={s.tipo} /></span>}
                  <span className="fp-prev-tipo">{TIPOS[s.tipo]?.label}</span>
                  <span className="fp-prev-num">#{s.numero}</span>
                </button>
                <div className="fp-card-b">
                  <b>{s.titulo}</b>
                  <span className="fp-emp"><i style={{ background: emp[s.empresa_id]?.color }} />{emp[s.empresa_id]?.nombre}</span>
                  <small>{per[s.persona_id]?.nombre}{s.area ? ` · ${s.area}` : ''}</small>
                  <small>{s.servicio}{s.cantidad ? ` × ${n1(s.cantidad)}` : ''} · {s.bolsa === 'rodaje' ? `${n1(s.horas)} h` : s.bolsa === 'copy' ? 'incluido' : `${n1(totalCr(s))} cr.`} · {fechaCorta(s.entregada_at)}</small>
                </div>
                {/^https?:/i.test(s.entregable_url || '')
                  ? <a className="fp-abrir" href={s.entregable_url} target="_blank" rel="noreferrer">Abrir entrega ↗</a>
                  : <span className="fp-abrir off">{s.tipo === 'rodaje' ? 'Material en la edición' : 'Sin link'}</span>}
              </article>
            ))}
          </div>
        </div>
      ))}
      {!lista.length && <div className="fp-vacio">No encontramos entregas con esa búsqueda.</div>}
    </section>
  );
}

// ---------------------------------------------------------------- Métricas
function Barras({ items, max, color, valor = (g) => g.creditos, sufijo = 'cr.', sub = true }) {
  const m = max || Math.max(1, ...items.map(valor));
  return (
    <ul className="fp-barras">
      {items.map((g) => (
        <li key={g.clave}>
          <span className="fp-barras-l">{g.color && <i style={{ background: g.color }} />}{g.label}</span>
          <span className="fp-barras-t"><span style={{ width: `${(valor(g) / m) * 100}%`, background: g.color || color }} /></span>
          <span className="fp-barras-v"><b>{n1(valor(g))}</b> {sufijo}{sub && <small>{g.solicitudes} sol.</small>}</span>
        </li>
      ))}
    </ul>
  );
}

function Metricas({ d, mes }) {
  const [rango, setRango] = useState('mes');
  const emp = Object.fromEntries(d.empresas.map((e) => [e.id, e]));
  const per = Object.fromEntries(d.personas.map((p) => [p.id, p]));
  const base = d.solicitudes.filter((s) => s.estado !== 'cancelada' && (rango === 'todo' || s.mes === mes));
  const conCr = base.filter((s) => ['mes', 'regalo'].includes(s.bolsa));
  const cr = conCr.reduce((t, s) => t + totalCr(s), 0);
  const entregadas = base.filter((s) => s.estado === 'entregada');
  const tiempos = entregadas.map(diasEntrega).filter((x) => x != null);
  const prom = tiempos.length ? tiempos.reduce((a, b) => a + b, 0) / tiempos.length : 0;
  const repro = base.filter((s) => Number(s.creditos_extra) > 0);
  const motivos = Object.fromEntries(d.movimientos.filter((m) => m.accion === 'Reproceso').map((m) => [m.solicitud_id, m.detalle]));
  const porEmp = agrupar(base, (s) => s.empresa_id, (k) => emp[k]?.nombre || 'Sin compañía').map((g) => ({ ...g, color: emp[g.clave]?.color }));
  const porArea = agrupar(base, (s) => s.area || 'Sin área');
  const porPer = agrupar(base, (s) => s.persona_id, (k) => per[k]?.nombre || '—').map((g) => ({ ...g, label: `${g.label}${per[g.clave] ? ` · ${emp[per[g.clave].empresa_id]?.nombre?.replace(' SURA', '') || ''}` : ''}` })).slice(0, 8);
  const porTipo = agrupar(base, (s) => s.tipo, (k) => TIPOS[k]?.label || k).map((g) => ({ ...g, color: TIPOS[g.clave]?.color }));
  const meses = mesesPlan(d);
  const serie = meses.map((m) => ({ m, ...resumenMes(d, m) }));
  const tope = Math.max(Number(d.creditos_mes) || 0, ...serie.map((x) => x.usados + x.regaloMes)) || 1;
  return (
    <section className="fp-sec">
      <div className="fp-sec-h">
        <div><h2>Métricas</h2><p className="fp-sub">Quién pide, qué se pide y cómo se usa el plan.</p></div>
        <div className="fp-seg" role="group" aria-label="Periodo">
          <button type="button" className={rango === 'mes' ? 'on' : ''} onClick={() => setRango('mes')}>{nombreMes(mes)}</button>
          <button type="button" className={rango === 'todo' ? 'on' : ''} onClick={() => setRango('todo')}>Todo el plan</button>
        </div>
      </div>
      <div className="fp-kpis">
        <div><small>Créditos usados</small><b>{n1(cr)}</b><small>{rango === 'mes' ? `de ${n1(d.creditos_mes)} del mes` : `en ${meses.length} ${meses.length === 1 ? 'mes' : 'meses'}`}</small></div>
        <div><small>Solicitudes</small><b>{base.length}</b><small>{entregadas.length} entregadas</small></div>
        <div><small>Tiempo promedio de entrega</small><b>{tiempos.length ? `${n1(prom)} días` : '—'}</b><small>desde que se pide hasta que se entrega</small></div>
        <div><small>Reprocesos</small><b>{repro.length}</b><small>{n1(repro.reduce((t, s) => t + Number(s.creditos_extra), 0))} créditos extra</small></div>
      </div>
      <div className="fp-graf-grid">
        <div className="fp-panel"><h3>Por compañía</h3><Barras items={porEmp} /></div>
        <div className="fp-panel"><h3>Por área</h3><Barras items={porArea} color="#3d7bd9" /></div>
        <div className="fp-panel"><h3>Quiénes piden más</h3><Barras items={porPer} color="#007cdc" /></div>
        <div className="fp-panel"><h3>Por tipo de pieza</h3><Barras items={porTipo} valor={(g) => g.solicitudes} sufijo={'solicitudes'} sub={false} /></div>
      </div>
      <div className="fp-panel">
        <h3>Consumo por mes <small>· línea: {n1(d.creditos_mes)} créditos del plan</small></h3>
        <div className="fp-columnas" style={{ '--tope': `${(Number(d.creditos_mes) / tope) * 100}%` }}>
          <span className="fp-col-linea" />
          {serie.map((x) => (
            <div key={x.m} className={`fp-col${x.m === mes ? ' sel' : ''}`}>
              <div className="fp-col-b">
                <span className="c-mes" style={{ height: `${(x.usados / tope) * 100}%` }} title={`${n1(x.usados)} del mes`} />
                {x.regaloMes > 0 && <span className="c-reg" style={{ height: `${(x.regaloMes / tope) * 100}%` }} title={`${n1(x.regaloMes)} de regalo`} />}
              </div>
              <b>{n1(x.usados + x.regaloMes)}</b>
              <small>{nombreMes(x.m, true)}</small>
            </div>
          ))}
        </div>
        <div className="fp-leyenda"><span><i className="b-ent" />Créditos del mes</span><span><i className="b-reg" />Créditos de regalo</span></div>
      </div>
      {repro.length > 0 && (
        <div className="fp-panel">
          <h3>Reprocesos <small>· créditos extra por cambios después de aprobado</small></h3>
          <ul className="fp-repro">
            {repro.map((s) => <li key={s.id}><b>#{s.numero} {s.titulo}</b><span>{motivos[s.id] || 'Cambio después de aprobado'}</span><em>+{n1(s.creditos_extra)} cr.</em></li>)}
          </ul>
        </div>
      )}
    </section>
  );
}

// ---------------------------------------------------------------- Trazabilidad
function Linea({ m, s, abrir }) {
  return (
    <li className={`fp-mov ${m.lado}`}>
      <span className="fp-mov-av">{(m.quien || '?').replace('OLOVER · ', '').slice(0, 1).toUpperCase()}</span>
      <div>
        <p><b>{m.quien || 'Sin nombre'}</b> · {m.accion}{m.creditos ? <em> {m.creditos > 0 ? '+' : ''}{n1(m.creditos)} cr.</em> : null}</p>
        {m.detalle && <p className="fp-mov-d">{m.detalle}</p>}
        {s && abrir && <button type="button" className="fp-mov-s" onClick={() => abrir(s.id)}>#{s.numero} {s.titulo}</button>}
      </div>
      <time>{fechaHora(m.created_at)}</time>
    </li>
  );
}

function Actividad({ d, abrir }) {
  const [lado, setLado] = useState('');
  const [cuantos, setCuantos] = useState(40);
  const sol = Object.fromEntries(d.solicitudes.map((s) => [s.id, s]));
  const lista = d.movimientos.filter((m) => !lado || m.lado === lado);
  return (
    <section className="fp-sec">
      <div className="fp-sec-h">
        <div><h2>Trazabilidad</h2><p className="fp-sub">Cada solicitud, cambio de estado, nota, reproceso y prioridad, con quién y cuándo.</p></div>
        <div className="fp-seg" role="group" aria-label="Quién">
          {[['', 'Todo'], ['cliente', d.cliente || 'Cliente'], ['olover', 'OLOVER']].map(([k, l]) => <button key={k} type="button" className={lado === k ? 'on' : ''} onClick={() => setLado(k)}>{l}</button>)}
        </div>
      </div>
      <ul className="fp-movs">{lista.slice(0, cuantos).map((m) => <Linea key={m.id} m={m} s={sol[m.solicitud_id]} abrir={abrir} />)}</ul>
      {lista.length > cuantos && <button type="button" className="fp-btn fp-btn-light" style={{ alignSelf: 'center' }} onClick={() => setCuantos(cuantos + 60)}>Ver más</button>}
    </section>
  );
}

// ---------------------------------------------------------------- Detalle de una solicitud
function Detalle({ d, s, rol, act, cerrar }) {
  const emp = d.empresas.find((e) => e.id === s.empresa_id);
  const per = d.personas.find((p) => p.id === s.persona_id);
  const movs = d.movimientos.filter((m) => m.solicitud_id === s.id);
  const [nota, setNota] = useState('');
  const [ed, setEd] = useState(null);
  const [rep, setRep] = useState({ creditos: '', motivo: '' });
  useEffect(() => { setEd({ estado: s.estado, creditos: s.creditos, bolsa: s.bolsa, entregable_url: s.entregable_url, entregable_previa: s.entregable_previa, responsable_olover: s.responsable_olover, fecha_deseada: s.fecha_deseada || '' }); }, [s]);
  useEffect(() => { const k = (e) => e.key === 'Escape' && cerrar(); window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k); }, [cerrar]);
  const gestiona = rol !== 'consulta';
  const admin = rol === 'admin';
  const guardar = () => {
    const cambio = { solicitud_id: s.id };
    Object.entries(ed).forEach(([k, v]) => { if (String(v ?? '') !== String(s[k] ?? '')) cambio[k] = v; });
    if (Object.keys(cambio).length === 1) return;
    act('editar', cambio, 'Solicitud actualizada.');
  };
  return (
    <div className="fp-velo lado" role="presentation" onMouseDown={(e) => e.target === e.currentTarget && cerrar()}>
      <aside className="fp-cajon" role="dialog" aria-modal="true" aria-label={`Solicitud ${s.numero}`}>
        <div className="fp-cajon-h">
          <span className="fp-num">#{s.numero}</span>
          <button type="button" className="fp-x" aria-label="Cerrar" onClick={cerrar}>×</button>
        </div>
        <h2>{s.titulo}</h2>
        <div className="fp-chips"><Estado e={s.estado} /><span className="fp-emp"><i style={{ background: emp?.color }} />{emp?.nombre || 'Sin compañía'}</span><span className="fp-tag">{BOLSAS[s.bolsa]}</span></div>
        <dl className="fp-dl">
          <div><dt>Solicitó</dt><dd>{per?.nombre || '—'}{per?.cargo ? <small>{per.cargo}</small> : null}</dd></div>
          <div><dt>Área</dt><dd>{s.area || '—'}</dd></div>
          <div><dt>Servicio</dt><dd>{s.servicio || TIPOS[s.tipo]?.label}{s.cantidad ? ` × ${n1(s.cantidad)}` : ''}</dd></div>
          <div><dt>{s.bolsa === 'rodaje' ? 'Horas' : 'Créditos'}</dt><dd>{s.bolsa === 'rodaje' ? `${n1(s.horas)} h` : s.bolsa === 'copy' ? 'Incluido' : <>{n1(s.creditos)}{Number(s.creditos_extra) > 0 && <small className="fp-extra">+{n1(s.creditos_extra)} por reproceso</small>}</>}</dd></div>
          <div><dt>Fecha deseada</dt><dd>{s.fecha_deseada ? fechaCorta(s.fecha_deseada) : '—'}</dd></div>
          <div><dt>Pedida</dt><dd>{fechaHora(s.created_at)}</dd></div>
          {s.entregada_at && <div><dt>Entregada</dt><dd>{fechaHora(s.entregada_at)}</dd></div>}
          {s.responsable_olover && <div><dt>En OLOVER</dt><dd>{s.responsable_olover}</dd></div>}
        </dl>
        {s.detalle && <p className="fp-detalle">{s.detalle}</p>}
        {/^https?:/i.test(s.entregable_url || '') && <a className="fp-btn fp-btn-dark" href={s.entregable_url} target="_blank" rel="noreferrer">Abrir entrega ↗</a>}

        {admin && ed && (
          <div className="fp-admin">
            <h4>Gestión OLOVER</h4>
            <div className="fp-form2">
              <label className="fp-campo">Estado<select value={ed.estado} onChange={(e) => setEd({ ...ed, estado: e.target.value })}>{Object.entries(ESTADOS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}</select></label>
              <label className="fp-campo">Bolsa<select value={ed.bolsa} onChange={(e) => setEd({ ...ed, bolsa: e.target.value })}>{Object.entries(BOLSAS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
              <label className="fp-campo">Créditos<input type="number" step="0.1" min="0" value={ed.creditos} onChange={(e) => setEd({ ...ed, creditos: e.target.value })} /></label>
              <label className="fp-campo">Fecha deseada<input type="date" value={ed.fecha_deseada} onChange={(e) => setEd({ ...ed, fecha_deseada: e.target.value })} /></label>
              <label className="fp-campo full">Link de la entrega<input value={ed.entregable_url} onChange={(e) => setEd({ ...ed, entregable_url: e.target.value })} placeholder="https://drive.google.com/…" /></label>
              <label className="fp-campo full">Imagen de vista previa (opcional)<input value={ed.entregable_previa} onChange={(e) => setEd({ ...ed, entregable_previa: e.target.value })} placeholder="https://… .jpg" /></label>
              <label className="fp-campo full">Responsable en OLOVER<input value={ed.responsable_olover} onChange={(e) => setEd({ ...ed, responsable_olover: e.target.value })} /></label>
            </div>
            <button type="button" className="fp-btn fp-btn-dark" onClick={guardar}>Guardar cambios</button>
            <div className="fp-repro-f">
              <b>Reproceso</b>
              <p className="fp-sub">Créditos extra cuando cambian algo después de aprobado (formato, mensaje, guion). Queda con el motivo.</p>
              <div className="fp-form2">
                <label className="fp-campo">Créditos extra<input type="number" step="0.1" min="0" value={rep.creditos} onChange={(e) => setRep({ ...rep, creditos: e.target.value })} /></label>
                <label className="fp-campo">Motivo<input value={rep.motivo} onChange={(e) => setRep({ ...rep, motivo: e.target.value })} placeholder="Ej.: cambio de formato después de aprobado" /></label>
              </div>
              <button type="button" className="fp-btn fp-btn-light" disabled={!(Number(rep.creditos) > 0) || !rep.motivo.trim()} onClick={async () => { if (await act('reproceso', { solicitud_id: s.id, ...rep }, 'Reproceso registrado.')) setRep({ creditos: '', motivo: '' }); }}>Registrar reproceso</button>
            </div>
          </div>
        )}

        <h4>Trazabilidad</h4>
        <ul className="fp-movs compacto">{movs.map((m) => <Linea key={m.id} m={m} />)}</ul>
        {gestiona && (
          <form className="fp-nota" onSubmit={async (e) => { e.preventDefault(); if (nota.trim() && await act('comentar', { solicitud_id: s.id, texto: nota }, 'Nota agregada.')) setNota(''); }}>
            <textarea rows={2} value={nota} onChange={(e) => setNota(e.target.value)} placeholder="Deja una nota: cambios, aclaraciones, aprobaciones…" aria-label="Nota" />
            <button type="submit" className="fp-btn fp-btn-dark" disabled={!nota.trim()}>Agregar nota</button>
          </form>
        )}
        {gestiona && (admin ? !['cancelada', 'entregada'].includes(s.estado) : s.estado === 'recibida') && (
          <button type="button" className="fp-cancelar" onClick={() => window.confirm('¿Cancelar esta solicitud? Sus créditos vuelven a quedar disponibles.') && act('cancelar', { solicitud_id: s.id }, 'Solicitud cancelada.')}>Cancelar solicitud</button>
        )}
      </aside>
    </div>
  );
}

// ---------------------------------------------------------------- Nueva solicitud
function Nueva({ d, admin, act, cerrar }) {
  const tipos = ['diseno', 'animacion', 'video', ...(d.rodaje_horas_mes > 0 ? ['rodaje'] : []), ...(d.copy_incluido ? ['copy'] : [])];
  const [f, setF] = useState({ empresa_id: d.empresas[0]?.id || '', persona_id: '', tipo: 'diseno', servicio: '', cantidad: '1', horas: '4', titulo: '', detalle: '', fecha_deseada: '' });
  const personas = d.personas.filter((p) => p.activo && (!f.empresa_id || p.empresa_id === f.empresa_id));
  const servicios = d.servicios.filter((x) => x.tipo === f.tipo);
  useEffect(() => { if (!servicios.find((x) => x.concepto === f.servicio)) setF((v) => ({ ...v, servicio: servicios[0]?.concepto || '' })); }, [f.tipo]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (!personas.find((p) => p.id === f.persona_id)) setF((v) => ({ ...v, persona_id: personas[0]?.id || '' })); }, [f.empresa_id]); // eslint-disable-line react-hooks/exhaustive-deps
  const sv = d.servicios.find((x) => x.concepto === f.servicio);
  const est = f.tipo === 'rodaje' || f.tipo === 'copy' ? 0 : Math.round((Number(sv?.creditos) || 0) * (Number(f.cantidad) || 1) * 10) / 10;
  const r = resumenMes(d, d.mes_actual);
  const g = calcRegalo(d);
  const rod = calcRodaje(d);
  const bolsa = f.tipo === 'rodaje' ? 'rodaje' : f.tipo === 'copy' ? 'copy' : g.activo ? 'regalo' : 'mes';
  const enviar = async (e) => {
    e.preventDefault();
    const ok = await act('nueva', { ...f, horas: f.tipo === 'rodaje' ? f.horas : '', cantidad: f.tipo === 'rodaje' ? f.horas : f.cantidad, ...(admin ? { creditos: est } : {}) }, 'Solicitud enviada al tráfico.');
    if (ok) cerrar();
  };
  return (
    <Modal titulo="Nueva solicitud" onClose={cerrar} ancho={620}>
      <form onSubmit={enviar} className="fp-form">
        <div className="fp-form2">
          <label className="fp-campo">Compañía<select value={f.empresa_id} onChange={(e) => setF({ ...f, empresa_id: e.target.value })}>{d.empresas.map((x) => <option key={x.id} value={x.id}>{x.nombre}</option>)}</select></label>
          <label className="fp-campo">Quién la pide<select value={f.persona_id} onChange={(e) => setF({ ...f, persona_id: e.target.value })}>{personas.map((p) => <option key={p.id} value={p.id}>{p.nombre}{p.area ? ` · ${p.area}` : ''}</option>)}{!personas.length && <option value="">Sin personas en esta compañía</option>}</select></label>
        </div>
        <div className="fp-campo">Tipo
          <div className="fp-tipos" role="group" aria-label="Tipo de solicitud">
            {tipos.map((t) => <button key={t} type="button" className={f.tipo === t ? 'on' : ''} onClick={() => setF({ ...f, tipo: t })}><span style={{ color: TIPOS[t].color }}><IcoTipo tipo={t} /></span>{TIPOS[t].label}</button>)}
          </div>
        </div>
        <div className="fp-form2">
          {f.tipo !== 'rodaje' && f.tipo !== 'copy' && <label className="fp-campo">Pieza<select value={f.servicio} onChange={(e) => setF({ ...f, servicio: e.target.value })}>{servicios.map((x) => <option key={x.concepto} value={x.concepto}>{x.concepto} · {n1(x.creditos)} cr.</option>)}</select></label>}
          {f.tipo !== 'rodaje' && f.tipo !== 'copy' && <label className="fp-campo">Cantidad<input type="number" min="0.5" step="0.5" value={f.cantidad} onChange={(e) => setF({ ...f, cantidad: e.target.value })} /></label>}
          {f.tipo === 'rodaje' && <label className="fp-campo">Horas de rodaje<input type="number" min="1" step="1" value={f.horas} onChange={(e) => setF({ ...f, horas: e.target.value, servicio: 'Hora de rodaje' })} /></label>}
          <label className="fp-campo">Fecha deseada<input type="date" value={f.fecha_deseada} onChange={(e) => setF({ ...f, fecha_deseada: e.target.value })} /></label>
        </div>
        <label className="fp-campo">Qué se necesita<input value={f.titulo} onChange={(e) => setF({ ...f, titulo: e.target.value })} placeholder="Ej.: Reels campaña Vacaciones" required /></label>
        <label className="fp-campo">Detalles (opcional)<textarea rows={3} value={f.detalle} onChange={(e) => setF({ ...f, detalle: e.target.value })} placeholder="Objetivo, mensajes, formatos, links de referencia…" /></label>
        <div className={`fp-estimado b-${bolsa}`}>
          {bolsa === 'rodaje' && <span>Sale de las horas de rodaje: {n1(f.horas)} h de {n1(rod?.disponibles || 0)} h disponibles.</span>}
          {bolsa === 'copy' && <span>El copy está incluido en el plan: no consume créditos.</span>}
          {bolsa === 'mes' && <span><b>≈ {n1(est)} créditos</b> de los {n1(Math.max(0, r.disponibles))} disponibles del mes. OLOVER confirma los créditos y la fecha.</span>}
          {bolsa === 'regalo' && <span><IcoRegalo size={16} /> <b>≈ {n1(est)} créditos de regalo</b> de {n1(g.disponibles)} disponibles.</span>}
        </div>
        {bolsa === 'mes' && est > r.disponibles && <p className="fp-aviso">No alcanzan los créditos del mes.{g.disponibles > 0 ? ' Puedes activar los créditos de regalo arriba a la derecha.' : ''}</p>}
        <div className="fp-acciones">
          <button type="button" className="fp-btn fp-btn-light" onClick={cerrar}>Cancelar</button>
          <button type="submit" className="fp-btn fp-btn-dark" disabled={!f.titulo.trim() || (f.tipo !== 'rodaje' && f.tipo !== 'copy' && !f.servicio)}>Enviar al tráfico</button>
        </div>
      </form>
    </Modal>
  );
}

// ---------------------------------------------------------------- Compañías y personas (solo OLOVER)
function Equipo({ d, act }) {
  const [emp, setEmp] = useState({ nombre: '', color: '#007cdc' });
  const [per, setPer] = useState({ empresa_id: d.empresas[0]?.id || '', nombre: '', area: '', cargo: '', correo: '' });
  const cuenta = (pid) => d.solicitudes.filter((s) => s.persona_id === pid).length;
  return (
    <section className="fp-sec">
      <div className="fp-sec-h"><div><h2>Compañías y personas</h2><p className="fp-sub">Cada solicitud es de una compañía y tiene un responsable. Las áreas alimentan las métricas.</p></div></div>
      <div className="fp-graf-grid">
        <div className="fp-panel">
          <h3>Compañías</h3>
          <ul className="fp-ed-lista">
            {d.empresas.map((e) => (
              <li key={e.id}>
                <input type="color" value={e.color} aria-label={`Color de ${e.nombre}`} onChange={(ev) => act('empresa', { id: e.id, color: ev.target.value })} />
                <input defaultValue={e.nombre} aria-label="Nombre de la compañía" onBlur={(ev) => ev.target.value.trim() && ev.target.value !== e.nombre && act('empresa', { id: e.id, nombre: ev.target.value }, 'Compañía actualizada.')} />
                <small>{d.solicitudes.filter((s) => s.empresa_id === e.id).length} sol.</small>
              </li>
            ))}
          </ul>
          <form className="fp-ed-nueva" onSubmit={async (ev) => { ev.preventDefault(); if (emp.nombre.trim() && await act('empresa', emp, 'Compañía agregada.')) setEmp({ nombre: '', color: '#007cdc' }); }}>
            <input type="color" value={emp.color} onChange={(e) => setEmp({ ...emp, color: e.target.value })} aria-label="Color" />
            <input value={emp.nombre} onChange={(e) => setEmp({ ...emp, nombre: e.target.value })} placeholder="Nueva compañía" aria-label="Nueva compañía" />
            <button type="submit" className="fp-btn fp-btn-light" disabled={!emp.nombre.trim()}>Agregar</button>
          </form>
        </div>
        <div className="fp-panel">
          <h3>Agregar persona</h3>
          <form className="fp-form" onSubmit={async (ev) => { ev.preventDefault(); if (per.nombre.trim() && await act('persona', per, 'Persona agregada.')) setPer({ ...per, nombre: '', area: '', cargo: '', correo: '' }); }}>
            <div className="fp-form2">
              <label className="fp-campo">Compañía<select value={per.empresa_id} onChange={(e) => setPer({ ...per, empresa_id: e.target.value })}>{d.empresas.map((x) => <option key={x.id} value={x.id}>{x.nombre}</option>)}</select></label>
              <label className="fp-campo">Nombre<input value={per.nombre} onChange={(e) => setPer({ ...per, nombre: e.target.value })} /></label>
              <label className="fp-campo">Área<input value={per.area} onChange={(e) => setPer({ ...per, area: e.target.value })} placeholder="Redes sociales, Mercadeo…" list="fp-areas" /></label>
              <label className="fp-campo">Cargo<input value={per.cargo} onChange={(e) => setPer({ ...per, cargo: e.target.value })} /></label>
              <label className="fp-campo full">Correo<input type="email" value={per.correo} onChange={(e) => setPer({ ...per, correo: e.target.value })} /></label>
            </div>
            <datalist id="fp-areas">{[...new Set(d.personas.map((p) => p.area).filter(Boolean))].map((a) => <option key={a} value={a} />)}</datalist>
            <button type="submit" className="fp-btn fp-btn-dark" disabled={!per.nombre.trim()}>Agregar persona</button>
          </form>
        </div>
      </div>
      <div className="fp-panel">
        <h3>Personas</h3>
        <div className="fp-tabla-w">
          <table className="fp-tabla">
            <thead><tr><th>Nombre</th><th>Compañía</th><th>Área</th><th>Cargo</th><th>Solicitudes</th><th>Activa</th></tr></thead>
            <tbody>
              {d.personas.map((p) => (
                <tr key={p.id} className={p.activo ? '' : 'off'}>
                  <td><b>{p.nombre}</b>{p.correo && <small>{p.correo}</small>}</td>
                  <td><select value={p.empresa_id || ''} aria-label={`Compañía de ${p.nombre}`} onChange={(e) => act('persona', { id: p.id, empresa_id: e.target.value })}>{d.empresas.map((x) => <option key={x.id} value={x.id}>{x.nombre}</option>)}</select></td>
                  <td><input defaultValue={p.area} aria-label={`Área de ${p.nombre}`} onBlur={(e) => e.target.value !== p.area && act('persona', { id: p.id, area: e.target.value })} /></td>
                  <td><input defaultValue={p.cargo} aria-label={`Cargo de ${p.nombre}`} onBlur={(e) => e.target.value !== p.cargo && act('persona', { id: p.id, cargo: e.target.value })} /></td>
                  <td>{cuenta(p.id)}</td>
                  <td><input type="checkbox" checked={p.activo} aria-label={`${p.nombre} activa`} onChange={(e) => act('persona', { id: p.id, activo: e.target.checked })} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </section>
  );
}
