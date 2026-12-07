-- OLOVER Hub · Noticias con imagen de portada e idioma del artículo
alter table public.noticias add column if not exists imagen text;
alter table public.noticias add column if not exists idioma text not null default 'es';
