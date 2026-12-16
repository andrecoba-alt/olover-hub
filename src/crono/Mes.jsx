import { DIAS, lunesDe } from './util.js';
import { iso, sumarDias } from '../lib/fechas.js';

// Vista mensual del cronograma: una cuadrícula de lunes a viernes con las tareas de cada día.
// Es de consulta: un clic en una tarea la abre y un clic en el número del día lleva a esa semana.
export default function Mes({ mes, hoy, personas, bloquesDe, onAbrir, onDia }) {
  const primero = new Date(mes.getFullYear(), mes.getMonth(), 1);
  const ultimo = new Date(mes.getFullYear(), mes.getMonth() + 1, 0);
  const semanas = [];
  for (let l = lunesDe(primero); l <= ultimo; l = sumarDias(l, 7)) semanas.push([0, 1, 2, 3, 4].map((i) => sumarDias(l, i)));
  const MAX = 5;

  const itemsDe = (fecha) => {
    const porTarea = new Map();
    personas.forEach((p) => {
      bloquesDe(p.id, fecha).forEach((b) => {
        if (b.evento) return;
        const k = `${b.tareaId}|${p.id}`;
        const x = porTarea.get(k) || { key: k, tareaId: b.tareaId, titulo: b.titulo, color: b.color, dot: b.dot, terminada: b.terminada, horas: 0, hora: b.hora, persona: p };
        x.horas += b.horas; x.hora = Math.min(x.hora, b.hora);
        porTarea.set(k, x);
      });
    });
    return [...porTarea.values()].sort((a, b) => a.hora - b.hora);
  };

  return (
    <div className="mes" role="grid" aria-label="Vista mensual">
      <div className="mes-cab" role="row">{DIAS.map((d) => <div key={d} role="columnheader">{d}</div>)}</div>
      {semanas.map((sem) => (
        <div key={iso(sem[0])} className="mes-fila" role="row">
          {sem.map((d) => {
            const fecha = iso(d);
            const fuera = d.getMonth() !== mes.getMonth();
            const items = fuera ? [] : itemsDe(fecha);
            return (
              <div key={fecha} role="gridcell" className={'mes-dia' + (fuera ? ' fuera' : '') + (fecha === hoy ? ' hoy' : '')}>
                <button type="button" className="mes-num" onClick={() => onDia(fecha)} title="Ver esa semana">{d.getDate()}</button>
                {items.slice(0, MAX).map((it) => (
                  <button type="button" key={it.key} className={'mes-item' + (it.terminada ? ' terminada' : '')} style={{ background: it.color }}
                    onClick={() => onAbrir(it.tareaId)} title={`${it.titulo} · ${it.persona.nombre} · ${it.horas} h`}>
                    <span className="mes-ini" style={{ background: it.persona.color }}>{it.persona.nombre[0]}</span>
                    <span className="mes-tit">{it.titulo}</span>
                    <small>{it.horas} h</small>
                  </button>
                ))}
                {items.length > MAX && <button type="button" className="mes-mas" onClick={() => onDia(fecha)}>+{items.length - MAX} más</button>}
              </div>
            );
          })}
        </div>
      ))}
    </div>
  );
}
