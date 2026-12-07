import { createClient } from '@supabase/supabase-js';

const url = import.meta.env.VITE_SUPABASE_URL;
const key = import.meta.env.VITE_SUPABASE_ANON_KEY;

export const configurado = Boolean(url && key);
export const DOMINIO = (import.meta.env.VITE_DOMINIO || 'oloverstudio.com').toLowerCase();

// La clave "anon" es pública por diseño: lo que protege los datos son las reglas RLS de la base,
// que solo dejan leer y escribir a quienes estén en la tabla "equipo".
export const supabase = configurado
  ? createClient(url, key, { auth: { persistSession: true, detectSessionInUrl: true } })
  : null;
