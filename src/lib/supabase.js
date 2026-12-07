import { createClient } from '@supabase/supabase-js';

// Acepta la dirección aunque venga con algo de más al final (por ejemplo /rest/v1/ o espacios):
// solo nos sirve https://xxxx.supabase.co
// Datos públicos del proyecto del Hub (la clave "publishable" está hecha para estar en el navegador).
// Si en Vercel se configura otra, se usa esa.
const URL_HUB = 'https://lsznhteicrfdoulpadyh.supabase.co';
const KEY_HUB = 'sb_publishable_1prgDuen8Adl2VolqeMuEg_Tqxjnp-p';

const urlCruda = (import.meta.env.VITE_SUPABASE_URL || URL_HUB).trim();
const url = urlCruda.replace(/\/(rest|auth)\/v1.*$/i, '').replace(/\/+$/, '');
const keyEnv = (import.meta.env.VITE_SUPABASE_ANON_KEY || '').trim();
const key = keyEnv.length >= 40 ? keyEnv : KEY_HUB;

export const configurado = Boolean(url && key);
export const DOMINIO = (import.meta.env.VITE_DOMINIO || 'oloverstudio.com').toLowerCase();

// La clave "anon" es pública por diseño: lo que protege los datos son las reglas RLS de la base,
// que solo dejan leer y escribir a quienes estén en la tabla "equipo".
export const supabase = configurado
  ? createClient(url, key, { auth: { persistSession: true, detectSessionInUrl: true } })
  : null;
