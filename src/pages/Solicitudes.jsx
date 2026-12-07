import { useEffect, useState } from 'react';
import { supabase } from '../lib/supabase.js';

const ESTADOS = [
  ['revisar', 'Por revisar'],
  ['cronograma', 'En cronograma'],
  ['cotizacion', 'Esperando cotización'],
  ['descartada', 'Descartadas'],
];
const COT = { fee: ['Dentro del fee', 'fee'], ajuste: ['Ajuste', 'fee'], nueva: ['Necesita cotización', 'nueva'] };

const cuando = (iso) => new Date(iso).toLocaleString('es-CO', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', timeZone: 'America/Bogota' });

export default function Solicitudes() {
  const [estado, setEstado] = useState('revisar');
  const [filas, setFilas] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    let vivo = true;
    const cargar = () => supabase.from('solicitudes')
      .select('id, recibido_at, remitente_nombre, asunto, cuerpo, cliente, titulo, piezas, entrega, prioridad_sugerida, razon_prioridad, cotizacion, adjuntos, actualizada, error_agente')
      .eq('estado', estado).order('recibido_at', { ascending: false }).limit(100)
      .then(({ data, error: e }) => { if (!vivo) return; if (e) setError(e.message); else { setError(''); setFilas(data); } });
    setFilas(null);
    cargar();
    const canal = supabase.channel('hub-solicitudes-lista-' + estado)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'solicitudes' }, cargar).subscribe();
    return () => { vivo = false; supabase.removeChannel(canal); };
  }, [estado]);

  return (
    <>
      <header className="page-head">
        <div>
          <span className="eyebrow">Conectado a solicitudes@oloverstudio.com</span>
          <h1>Solicitudes</h1>
          <p>El agente lee cada correo y propone cliente, piezas y prioridad. Revisar y enviar al cronograma llega en el siguiente paso.</p>
        </div>
      </header>

      <div role="tablist" aria-label="Estado" style={{ display: 'flex', flexWrap: 'wrap', gap: 4, background: 'var(--soft)', borderRadius: 14, padding: 4, alignSelf: 'flex-start' }}>
        {ESTADOS.map(([id, label]) => (
          <button key={id} type="button" role="tab" aria-selected={estado === id} onClick={() => setEstado(id)}
            style={{ height: 40, border: 0, borderRadius: 10, padding: '0 14px', fontSize: 13, fontWeight: 600, background: estado === id ? '#FFFFFF' : 'transparent', color: estado === id ? 'var(--ink)' : 'var(--muted)' }}>
            {label}
          </button>
        ))}
      </div>

      {error && <div className="alert" role="alert">{error}</div>}
      {filas === null && !error && <div className="empty">Cargando…</div>}
      {filas && filas.length === 0 && (
        <div className="empty">
          {estado === 'revisar'
            ? 'No hay solicitudes por revisar. Cuando llegue un correo a solicitudes@, aparece aquí en máximo 2 minutos.'
            : 'No hay solicitudes aquí.'}
        </div>
      )}
      {filas && filas.length > 0 && (
        <div className="list">
          {filas.map((f) => {
            const p = f.prioridad_sugerida;
            const c = COT[f.cotizacion];
            const piezas = Array.isArray(f.piezas) ? f.piezas : [];
            return (
              <article className="row" key={f.id}>
                <div className="meta"><b>{f.remitente_nombre}</b><span>{cuando(f.recibido_at)}</span>{f.cliente && <span>· {f.cliente}</span>}</div>
                <h3>{f.titulo || f.asunto}</h3>
                <p>{(f.cuerpo || '').slice(0, 220)}{(f.cuerpo || '').length > 220 ? '…' : ''}</p>
                <div className="chips">
                  {p && <span className={'chip ' + p.toLowerCase()}>Sugerida {p}</span>}
                  {c && <span className={'chip ' + c[1]}>{c[0]}</span>}
                  {piezas.length > 1 && <span className="chip">{piezas.length} piezas</span>}
                  {f.entrega && <span className="chip">Entrega {new Date(f.entrega + 'T12:00:00').toLocaleDateString('es-CO', { day: 'numeric', month: 'short' })}</span>}
                  {Array.isArray(f.adjuntos) && f.adjuntos.length > 0 && <span className="chip">{f.adjuntos.length} adjunto(s)</span>}
                  {f.actualizada && <span className="chip p2">Respuesta nueva</span>}
                  {f.error_agente && <span className="chip p1">Sin clasificar</span>}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </>
  );
}
