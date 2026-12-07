import { createClient } from '@supabase/supabase-js';

// Acepta la dirección aunque venga con algo de más al final (por ejemplo /rest/v1/ o espacios):
// solo nos sirve https://xxxx.supabase.co
const urlCruda = (import.meta.env.VITE_SUPABASE_URL || '').trim();
const url = urlCruda.replace(/\/(rest|auth)\/v1.*$/i, '').replace(/\/+$/, '');
const key = (import.meta.env.VITE_SUPABASE_ANON_KEY || '').trim();

export const configurado = Boolean(url && key);
export const DOMINIO = (import.meta.env.VITE_DOMINIO || 'oloverstudio.com').toLowerCase();

// La clave "anon" es pública por diseño: lo que protege los datos son las reglas RLS de la base,
// que solo dejan leer y escribir a quienes estén en la tabla "equipo".
export const supabase = configurado
  ? createClient(url, key, { auth: { persistSession: true, detectSessionInUrl: true } })
  : null;
