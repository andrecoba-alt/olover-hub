import { createContext, useContext, useEffect, useState } from 'react';
import { supabase, configurado, DOMINIO } from '../lib/supabase.js';

const AuthCtx = createContext(null);

// Lo que trae la dirección al volver de Google (se lee antes de que Supabase la limpie).
const URL_INICIAL = typeof window !== 'undefined' ? window.location.search + window.location.hash : '';
const DIAG = {
  volvio: /[?&#](code|access_token|error)=/.test(URL_INICIAL),
  tipo: /access_token=/.test(URL_INICIAL) ? 'token' : /[?&]code=/.test(URL_INICIAL) ? 'código' : /error=/.test(URL_INICIAL) ? 'error' : 'nada',
};
export const useAuth = () => useContext(AuthCtx);

function GoogleIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true">
      <path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z" />
      <path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" />
      <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z" />
      <path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z" />
    </svg>
  );
}

function Pantalla({ titulo, texto, children }) {
  return (
    <main className="login">
      <div className="login-card">
        <img src="/logo.svg" alt="OLOVER" />
        <h1>{titulo}</h1>
        {texto && <p>{texto}</p>}
        {children}
      </div>
    </main>
  );
}

function Login({ error }) {
  const [cargando, setCargando] = useState(false);
  const entrar = async () => {
    setCargando(true);
    const { error: e } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: {
        redirectTo: window.location.origin,
        // "hd" hace que Google muestre solo cuentas del dominio del estudio.
        queryParams: { hd: DOMINIO, prompt: 'select_account' },
      },
    });
    if (e) setCargando(false);
  };
  return (
    <Pantalla titulo="OLOVER Hub" texto="Centro de operaciones del estudio. Entra con tu correo del equipo.">
      {error && <div className="alert" role="alert">{error}</div>}
      <button type="button" className="btn btn-light" onClick={entrar} disabled={cargando}>
        <GoogleIcon />
        {cargando ? 'Abriendo Google…' : 'Entrar con Google'}
      </button>
      <span className="login-note">Solo correos @{DOMINIO} autorizados.</span>
    </Pantalla>
  );
}

export default function AuthGate({ children }) {
  const [session, setSession] = useState(undefined);
  const [perfil, setPerfil] = useState(undefined);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!configurado) return;
    // Si Google o Supabase rechazaron el ingreso, el motivo viene en la dirección: lo mostramos.
    const params = new URLSearchParams(window.location.search + '&' + window.location.hash.replace(/^#/, ''));
    const motivo = params.get('error_description') || params.get('error');
    if (motivo) {
      setError('No se pudo entrar: ' + motivo.replace(/\+/g, ' '));
      window.history.replaceState(null, '', window.location.pathname);
    }
    supabase.auth.initialize().then((r) => {
      if (r && r.error) setError('No se pudo entrar: ' + r.error.message);
      return supabase.auth.getSession();
    }).then(({ data, error: e }) => {
      if (e) setError('No se pudo entrar: ' + e.message);
      if (!data.session && DIAG.volvio && !motivo) {
        setError((prev) => prev || `Google respondió (${DIAG.tipo}), pero no se abrió la sesión. Mándale esta captura a Claude.`);
      }
      setSession(data.session);
    });
    const { data: sub } = supabase.auth.onAuthStateChange((_evento, s) => setSession(s));
    return () => sub.subscription.unsubscribe();
  }, []);

  useEffect(() => {
    if (!session) { setPerfil(session === null ? null : undefined); return; }
    const email = (session.user.email || '').toLowerCase();
    if (!email.endsWith('@' + DOMINIO)) {
      setError(`${email} no es un correo de @${DOMINIO}. Entra con tu cuenta del estudio.`);
      supabase.auth.signOut();
      return;
    }
    // La base confirma si este correo está en la tabla "equipo" y con qué rol.
    supabase.rpc('mi_perfil').then(({ data, error: e }) => {
      if (e) { setError('No pudimos verificar tu acceso. Intenta de nuevo.'); supabase.auth.signOut(); return; }
      const p = Array.isArray(data) ? data[0] : data;
      if (!p) { setPerfil(false); return; }
      setError('');
      setPerfil({
        ...p,
        foto: session.user.user_metadata?.avatar_url || '',
        esAdmin: p.rol === 'admin',
        esLider: p.rol === 'lider',
        verSolicitudes: p.rol === 'admin' || p.rol === 'lider',
      });
    });
  }, [session]);

  if (!configurado) {
    return (
      <Pantalla titulo="Falta configurar" texto="Crea el archivo .env.local con VITE_SUPABASE_URL y VITE_SUPABASE_ANON_KEY del proyecto de Supabase del Hub. Los pasos están en el LEEME." />
    );
  }
  if (session === undefined || (session && perfil === undefined)) {
    return <div className="loading">Cargando…</div>;
  }
  if (!session) return <Login error={error} />;
  if (perfil === false) {
    return (
      <Pantalla
        titulo="Aún no tienes acceso"
        texto={`Entraste como ${session.user.email}, pero ese correo no está en el equipo del Hub. Pídele a André que te agregue.`}
      >
        <button type="button" className="btn btn-light" onClick={() => supabase.auth.signOut()}>Usar otra cuenta</button>
      </Pantalla>
    );
  }

  const salir = () => supabase.auth.signOut();
  return <AuthCtx.Provider value={{ perfil, salir }}>{children}</AuthCtx.Provider>;
}
