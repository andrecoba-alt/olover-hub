export default function Proximamente({ titulo, texto }) {
  return (
    <>
      <header className="page-head">
        <div>
          <span className="eyebrow">OLOVER Hub</span>
          <h1>{titulo}</h1>
        </div>
      </header>
      <div className="empty">{texto || 'Este módulo está en diseño. Lo iremos construyendo por partes.'}</div>
    </>
  );
}
