import { useEffect, useState } from 'react';
import { Navigate, Route, Routes, useLocation } from 'react-router-dom';
import AuthGate, { useAuth } from './auth/AuthGate.jsx';
import Sidebar from './components/Sidebar.jsx';
import Inicio from './pages/Inicio.jsx';
import Solicitudes from './pages/Solicitudes.jsx';
import Proximamente from './pages/Proximamente.jsx';
import Cronograma from './pages/Cronograma.jsx';
import Facturacion from './pages/Facturacion.jsx';
import Creditos, { PaqueteEditor, PropuestaEditor } from './pages/Creditos.jsx';
import Cotizaciones, { CotizacionEditor, Tarifas } from './pages/Cotizaciones.jsx';
import Tarifarios, { TarifarioEditor } from './pages/Tarifarios.jsx';
import Fte from './pages/Fte.jsx';
import Finanzas from './pages/Finanzas.jsx';
import Fees, { FeeDetalle, FeePublico } from './pages/Fees.jsx';
import EquipoDemo from './pages/EquipoDemo.jsx';
import { supabase } from './lib/supabase.js';

function SoloAdmin({ children }) {
  const { perfil } = useAuth();
  return perfil.esAdmin ? children : <Navigate to="/" replace />;
}

function SoloSolicitudes({ children }) {
  const { perfil } = useAuth();
  return perfil.verSolicitudes ? children : <Navigate to="/" replace />;
}

function Shell() {
  const { perfil } = useAuth();
  const [porRevisar, setPorRevisar] = useState(0);
  const [porFacturar, setPorFacturar] = useState(0);

  useEffect(() => {
    if (!perfil.verSolicitudes) return undefined;
    const contar = () => supabase.from('solicitudes').select('id', { count: 'exact', head: true })
      .eq('estado', 'revisar').then(({ count }) => setPorRevisar(count || 0));
    contar();
    const canal = supabase.channel('hub-solicitudes-contador')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'solicitudes' }, contar)
      .subscribe();
    return () => { supabase.removeChannel(canal); };
  }, [perfil.verSolicitudes]);

  useEffect(() => {
    if (!perfil.esAdmin) return undefined;
    const contar = () => supabase.from('cotizaciones').select('id, sin_factura, cotizacion_facturas(factura_id)').eq('estado', 'aceptada').limit(1000)
      .then(({ data }) => setPorFacturar((data || []).filter((c) => !c.sin_factura && !(c.cotizacion_facturas || []).length).length));
    contar();
    const canal = supabase.channel('hub-facturar-contador')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'cotizaciones' }, contar)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'cotizacion_facturas' }, contar)
      .subscribe();
    return () => { supabase.removeChannel(canal); };
  }, [perfil.esAdmin]);

  return (
    <div className="shell">
      <aside className="side"><Sidebar badges={{ solicitudes: porRevisar, facturacion: porFacturar }} /></aside>
      <main className="main">
        <Routes>
          <Route path="/" element={<Inicio porRevisar={porRevisar} />} />
          <Route path="/solicitudes" element={<SoloSolicitudes><Solicitudes /></SoloSolicitudes>} />
          <Route path="/cronograma" element={<Cronograma />} />
          <Route path="/fees" element={<SoloAdmin><Fees /></SoloAdmin>} />
          <Route path="/fte" element={<SoloAdmin><Fte /></SoloAdmin>} />
          <Route path="/fees/:id" element={<SoloAdmin><FeeDetalle /></SoloAdmin>} />
          <Route path="/finanzas" element={<SoloAdmin><Finanzas /></SoloAdmin>} />
          <Route path="/creditos" element={<SoloAdmin><Creditos /></SoloAdmin>} />
          <Route path="/creditos/propuesta/:id" element={<SoloAdmin><PropuestaEditor /></SoloAdmin>} />
          <Route path="/creditos/:id" element={<SoloAdmin><PaqueteEditor /></SoloAdmin>} />
          <Route path="/cotizaciones" element={<SoloAdmin><Cotizaciones /></SoloAdmin>} />
          <Route path="/cotizaciones/tarifas" element={<SoloAdmin><Tarifas /></SoloAdmin>} />
          <Route path="/cotizaciones/tarifarios" element={<SoloAdmin><Tarifarios /></SoloAdmin>} />
          <Route path="/cotizaciones/tarifarios/:id" element={<SoloAdmin><TarifarioEditor /></SoloAdmin>} />
          <Route path="/cotizaciones/:id" element={<SoloAdmin><CotizacionEditor /></SoloAdmin>} />
          <Route path="/facturacion" element={<SoloAdmin><Facturacion /></SoloAdmin>} />
          <Route path="/productividad" element={<SoloAdmin><Proximamente titulo="Productividad" /></SoloAdmin>} />
          <Route path="/recursos" element={<Proximamente titulo="Recursos" />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </main>
    </div>
  );
}

export default function App() {
  const { pathname } = useLocation();
  // Vista del cliente por enlace privado: no pide iniciar sesión
  if (pathname.startsWith('/fee/')) return <Routes><Route path="/fee/:token" element={<FeePublico />} /></Routes>;
  // Demo de la plataforma para la propuesta de equipo dedicado (FTE): datos de ejemplo, sin sesión
  if (pathname.startsWith('/equipo-demo')) return <EquipoDemo />;
  return (
    <AuthGate>
      <Shell />
    </AuthGate>
  );
}
