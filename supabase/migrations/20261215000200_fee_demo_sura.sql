-- Fee de PRUEBA: Seguros SURA con el Plan Crecimiento de la propuesta 2027, como si ya lo hubieran aprobado.
-- 350 créditos al mes · 24 h de rodaje al mes (vencen a los 3 meses) · copy incluido · 120 créditos de regalo al año.
-- Arranca en octubre de 2026 para que se vea historia (octubre y noviembre cerrados, diciembre en curso).
-- Personas y piezas inventadas para la demo. Marcado como demo: no cuenta como prepagado.
-- Se puede ejecutar más de una vez: si ya existe la demo, no hace nada.
do $$
declare
  v_cliente uuid; v_p uuid; e uuid[]; pe uuid[]; r record; v_id uuid; n int := 0; v_ord int := 0;
  v_creada timestamptz; v_entregada timestamptz;
begin
  if exists (select 1 from paquetes where demo and plan_nombre = 'Crecimiento') then return; end if;

  select id into v_cliente from clientes where nombre ilike '%seguros sura%' order by activo desc limit 1;
  if v_cliente is null then select id into v_cliente from clientes where nombre ilike '%sura%' order by activo desc limit 1; end if;
  if v_cliente is null then insert into clientes (nombre, tiene_fee) values ('Seguros SURA', true) returning id into v_cliente; end if;

  insert into paquetes (nombre, plan_nombre, cliente_id, estado, creditos, creditos_mes, valor_credito, descuento, precio, meses, inicio,
                        regalo_creditos, regalo_meses, rodaje_horas_mes, rodaje_vence_meses, copy_incluido, prepagado, demo,
                        token, token_gestion, enlace_activo, notas)
  values ('Plan Crecimiento 2027 (prueba)', 'Crecimiento', v_cliente, 'activo', 4200, 350, 100000, 0, 609600000, 12, '2026-10-01',
          120, 12, 24, 3, true, false, true,
          '68bca82ce54e182194a6bdc512c4f085761f29714bf21338', '81f8acf01299053550e04c6ccaced6111c5fe3e62c31cb21', true,
          'Prueba del portal con la propuesta 2027. Datos inventados.')
  returning id into v_p;

  -- Servicios del plan con sus créditos (1 crédito = $100.000)
  insert into paquete_items (paquete_id, posicion, concepto, cantidad, creditos_unidad, horas_unidad, area, tipo, descripcion) values
    (v_p, 1,  'Post para redes', 1, 1.5, 0, 'diseno', 'diseno', 'Pieza estática para orgánico o pauta'),
    (v_p, 2,  'Carrusel (4 piezas)', 1, 3.3, 0, 'diseno', 'diseno', 'Carrusel de 4 piezas'),
    (v_p, 3,  'Adaptación de formato', 1, 0.5, 0, 'diseno', 'diseno', 'Una pieza llevada a otro formato'),
    (v_p, 4,  'Banner display (set)', 1, 2.0, 0, 'diseno', 'diseno', 'Set de banners para display o nativos'),
    (v_p, 5,  'Infografía', 1, 3.0, 0, 'diseno', 'diseno', 'Infografía para redes o presentaciones'),
    (v_p, 6,  'Diapositiva de presentación', 1, 0.6, 0, 'diseno', 'diseno', 'Por diapositiva'),
    (v_p, 7,  'Imagen con IA', 1, 0.5, 0, 'diseno', 'diseno', 'Imagen o escenario creado con IA'),
    (v_p, 8,  'Reel animado', 1, 7.0, 0, 'animacion', 'animacion', 'Reel o historia animada'),
    (v_p, 9,  'Minuto de animación', 1, 12.0, 0, 'animacion', 'animacion', 'Motion graphics, por minuto'),
    (v_p, 10, 'Adaptación de formato animado', 1, 2.7, 0, 'animacion', 'animacion', 'Versión de una animación en otro formato o duración'),
    (v_p, 11, 'Video editado', 1, 4.95, 0, 'audiovisual', 'video', 'Edición de video para redes o pauta, hasta 1 minuto'),
    (v_p, 12, 'Hora de rodaje', 1, 0, 1, 'audiovisual', 'rodaje', 'Sale de la bolsa de horas de rodaje del mes'),
    (v_p, 13, 'Copy y guiones', 1, 0, 0, 'externo', 'copy', 'Incluido en el plan, sin créditos');

  insert into fee_empresas (paquete_id, nombre, color, orden) values (v_p, 'Seguros SURA', '#007cdc', 1) returning id into v_id; e[1] := v_id;
  insert into fee_empresas (paquete_id, nombre, color, orden) values (v_p, 'EPS SURA', '#3d7bd9', 2) returning id into v_id; e[2] := v_id;
  insert into fee_empresas (paquete_id, nombre, color, orden) values (v_p, 'ARL SURA', '#8fb31c', 3) returning id into v_id; e[3] := v_id;
  insert into fee_empresas (paquete_id, nombre, color, orden) values (v_p, 'Salud SURA', '#1e5a78', 4) returning id into v_id; e[4] := v_id;
  insert into fee_empresas (paquete_id, nombre, color, orden) values (v_p, 'Ayudas Diagnósticas SURA', '#7a8a9e', 5) returning id into v_id; e[5] := v_id;

  for r in select * from (values
    (1, 1, 'Laura Gómez', 'Redes sociales', 'Líder de contenido'),
    (2, 1, 'Andrés Restrepo', 'Performance', 'Analista de pauta'),
    (3, 1, 'Camila Ochoa', 'Mercadeo', 'Gerente de marca'),
    (4, 2, 'Valentina Arango', 'Mercadeo', 'Profesional de mercadeo'),
    (5, 2, 'Mateo Zapata', 'Redes sociales', 'Community manager'),
    (6, 2, 'Daniela Cardona', 'Performance', 'Analista digital'),
    (7, 3, 'Juliana Mesa', 'Comunicaciones', 'Comunicadora'),
    (8, 3, 'Santiago Ruiz', 'Talento humano', 'Coordinador'),
    (9, 4, 'Natalia Vélez', 'Experiencia del cliente', 'Líder de experiencia'),
    (10, 4, 'Felipe Duque', 'Comunicaciones', 'Comunicador'),
    (11, 5, 'Mariana Toro', 'Mercadeo', 'Profesional de mercadeo')
  ) t(k, emp, nom, area, cargo) loop
    insert into fee_personas (paquete_id, empresa_id, nombre, area, cargo) values (v_p, e[r.emp], r.nom, r.area, r.cargo) returning id into v_id;
    pe[r.k] := v_id;
  end loop;

  -- mes, día, persona, título, servicio, tipo, cantidad, créditos, extra, motivo del extra, horas, bolsa, estado, días de producción, responsable
  for r in select * from (values
    ('2026-10-01'::date, 1, 1, 'Parrilla de octubre: campaña Hogar', 'Post para redes', 'diseno', 12, 18, 0, '', 0, 'mes', 'entregada', 6, 'Eliza'),
    ('2026-10-01', 2, 2, 'Bajada de campaña Autos a formatos de pauta', 'Adaptación de formato', 'diseno', 24, 12, 2, 'Llegaron 4 formatos nuevos después de entregado', 0, 'mes', 'entregada', 3, 'Jessi'),
    ('2026-10-01', 3, 1, 'Reels animados lanzamiento Seguro de Viaje', 'Reel animado', 'animacion', 2, 14, 0, '', 0, 'mes', 'entregada', 7, 'Julián'),
    ('2026-10-01', 3, 7, 'Video instructivo pausas activas', 'Minuto de animación', 'animacion', 2, 24, 0, '', 0, 'mes', 'entregada', 10, 'Jota'),
    ('2026-10-01', 4, 7, 'Infografías prevención de caídas', 'Infografía', 'diseno', 2, 6, 0, '', 0, 'mes', 'entregada', 3, 'Eliza'),
    ('2026-10-01', 6, 4, 'Videos testimoniales de afiliados', 'Video editado', 'video', 4, 19.8, 0, '', 0, 'mes', 'entregada', 8, 'Mauro'),
    ('2026-10-01', 6, 4, 'Rodaje testimoniales de afiliados', 'Hora de rodaje', 'rodaje', 8, 0, 0, '', 8, 'rodaje', 'entregada', 1, 'Mauro'),
    ('2026-10-01', 7, 5, 'Carruseles salud mental', 'Carrusel (4 piezas)', 'diseno', 6, 19.8, 0, '', 0, 'mes', 'entregada', 5, 'Jessi'),
    ('2026-10-01', 8, 9, 'Piezas para pantallas de salas de espera', 'Post para redes', 'diseno', 10, 15, 0, '', 0, 'mes', 'entregada', 4, 'Eliza'),
    ('2026-10-01', 9, 11, 'Video explicativo toma de muestras', 'Minuto de animación', 'animacion', 1.5, 18, 0, '', 0, 'mes', 'entregada', 9, 'Julián'),
    ('2026-10-01', 10, 2, 'Banners display campaña Vida', 'Banner display (set)', 'diseno', 8, 16, 0, '', 0, 'mes', 'entregada', 4, 'Jessi'),
    ('2026-10-01', 10, 1, 'Videos editados para TikTok campaña Hogar', 'Video editado', 'video', 6, 29.7, 4.9, 'Cambio de formato después de aprobado: de 9:16 a 1:1', 0, 'mes', 'entregada', 7, 'Jota'),
    ('2026-10-01', 13, 8, 'Presentación resultados semestrales', 'Diapositiva de presentación', 'diseno', 30, 18, 0, '', 0, 'mes', 'entregada', 5, 'Eliza'),
    ('2026-10-01', 14, 6, 'Adaptaciones animadas campaña Vacunación', 'Adaptación de formato animado', 'animacion', 8, 21.6, 0, '', 0, 'mes', 'entregada', 6, 'Julián'),
    ('2026-10-01', 15, 1, 'Imágenes con IA campaña Mascotas', 'Imagen con IA', 'diseno', 20, 10, 0, '', 0, 'mes', 'entregada', 3, 'Jessi'),
    ('2026-10-01', 16, 10, 'Reels jornada de salud', 'Reel animado', 'animacion', 2, 14, 0, '', 0, 'mes', 'entregada', 6, 'Jota'),
    ('2026-10-01', 17, 3, 'Animación Seguro de Hogar', 'Minuto de animación', 'animacion', 3, 36, 0, '', 0, 'mes', 'entregada', 12, 'Julián'),
    ('2026-10-01', 17, 3, 'Rodaje campaña Autos', 'Hora de rodaje', 'rodaje', 8, 0, 0, '', 8, 'rodaje', 'entregada', 1, 'Mauro'),
    ('2026-10-01', 20, 5, 'Copys parrilla de octubre', 'Copy y guiones', 'copy', null, 0, 0, '', 0, 'copy', 'entregada', 3, 'Equipo de copy'),
    ('2026-10-01', 21, 1, 'Posts fechas especiales Halloween', 'Post para redes', 'diseno', 8, 12, 0, '', 0, 'mes', 'entregada', 4, 'Eliza'),

    ('2026-11-01', 2, 1, 'Parrilla de noviembre: campaña Autos', 'Post para redes', 'diseno', 14, 21, 0, '', 0, 'mes', 'entregada', 6, 'Eliza'),
    ('2026-11-01', 3, 2, 'Bajada de Black Friday a formatos de pauta', 'Adaptación de formato', 'diseno', 40, 20, 0, '', 0, 'mes', 'entregada', 4, 'Jessi'),
    ('2026-11-01', 3, 1, 'Reels animados Black Friday', 'Reel animado', 'animacion', 3, 21, 0, '', 0, 'mes', 'entregada', 7, 'Jota'),
    ('2026-11-01', 4, 7, 'Serie de videos instructivos trabajo en alturas', 'Minuto de animación', 'animacion', 4, 48, 0, '', 0, 'mes', 'entregada', 14, 'Julián'),
    ('2026-11-01', 5, 4, 'Videos editados campaña Afíliate', 'Video editado', 'video', 8, 39.6, 4.9, 'El guion cambió después de la grabación', 0, 'mes', 'entregada', 9, 'Mauro'),
    ('2026-11-01', 5, 4, 'Rodaje campaña Afíliate', 'Hora de rodaje', 'rodaje', 12, 0, 0, '', 12, 'rodaje', 'entregada', 1, 'Mauro'),
    ('2026-11-01', 6, 5, 'Carruseles prevención de diabetes', 'Carrusel (4 piezas)', 'diseno', 5, 16.5, 0, '', 0, 'mes', 'entregada', 5, 'Jessi'),
    ('2026-11-01', 9, 9, 'Videos para pantallas de sedes', 'Video editado', 'video', 4, 19.8, 0, '', 0, 'mes', 'entregada', 6, 'Jota'),
    ('2026-11-01', 9, 11, 'Infografías resultados en línea', 'Infografía', 'diseno', 4, 12, 0, '', 0, 'mes', 'entregada', 4, 'Eliza'),
    ('2026-11-01', 10, 3, 'Animación explicativa Seguro de Vida', 'Minuto de animación', 'animacion', 2, 24, 0, '', 0, 'mes', 'entregada', 10, 'Julián'),
    ('2026-11-01', 11, 2, 'Banners display Black Friday', 'Banner display (set)', 'diseno', 10, 20, 0, '', 0, 'mes', 'entregada', 4, 'Jessi'),
    ('2026-11-01', 12, 8, 'Presentación plan 2027', 'Diapositiva de presentación', 'diseno', 25, 15, 0, '', 0, 'mes', 'entregada', 5, 'Eliza'),
    ('2026-11-01', 13, 6, 'Adaptaciones animadas campaña Afíliate', 'Adaptación de formato animado', 'animacion', 10, 27, 0, '', 0, 'mes', 'entregada', 6, 'Jota'),
    ('2026-11-01', 16, 1, 'Videos testimoniales campaña Autos', 'Video editado', 'video', 5, 24.8, 0, '', 0, 'mes', 'entregada', 7, 'Mauro'),
    ('2026-11-01', 17, 10, 'Reels jornada de vacunación', 'Reel animado', 'animacion', 2, 14, 0, '', 0, 'mes', 'entregada', 6, 'Julián'),
    ('2026-11-01', 18, 5, 'Copys campaña Afíliate', 'Copy y guiones', 'copy', null, 0, 0, '', 0, 'copy', 'entregada', 2, 'Equipo de copy'),
    ('2026-11-01', 19, 1, 'Posts de Navidad anticipados', 'Post para redes', 'diseno', 9, 13.5, 0, '', 0, 'mes', 'entregada', 4, 'Eliza'),
    ('2026-11-01', 20, 5, 'Historias campaña Afíliate', 'Post para redes', 'diseno', 5, 7.5, 0, '', 0, 'mes', 'entregada', 3, 'Jessi'),
    ('2026-11-01', 24, 2, 'Adaptaciones extra de Black Friday', 'Adaptación de formato', 'diseno', 30, 15, 0, '', 0, 'regalo', 'entregada', 3, 'Jessi'),
    ('2026-11-01', 25, 8, 'Reel animado cierre de año', 'Reel animado', 'animacion', 1, 7, 0, '', 0, 'regalo', 'entregada', 5, 'Jota'),

    ('2026-12-01', 1, 1, 'Parrilla de diciembre: campaña Navidad', 'Post para redes', 'diseno', 12, 18, 0, '', 0, 'mes', 'entregada', 5, 'Eliza'),
    ('2026-12-01', 2, 2, 'Bajada campaña Navidad a formatos de pauta', 'Adaptación de formato', 'diseno', 30, 15, 0, '', 0, 'mes', 'entregada', 4, 'Jessi'),
    ('2026-12-01', 2, 5, 'Copys parrilla de diciembre', 'Copy y guiones', 'copy', null, 0, 0, '', 0, 'copy', 'entregada', 2, 'Equipo de copy'),
    ('2026-12-01', 3, 5, 'Carruseles autocuidado en vacaciones', 'Carrusel (4 piezas)', 'diseno', 4, 13.2, 0, '', 0, 'mes', 'entregada', 6, 'Jessi'),
    ('2026-12-01', 4, 9, 'Piezas para pantallas: horario de festivos', 'Post para redes', 'diseno', 6, 9, 0, '', 0, 'mes', 'entregada', 3, 'Eliza'),
    ('2026-12-01', 4, 4, 'Rodaje mensajes de directivos', 'Hora de rodaje', 'rodaje', 6, 0, 0, '', 6, 'rodaje', 'entregada', 1, 'Mauro'),
    ('2026-12-01', 5, 3, 'Reels animados Seguro de Viaje temporada', 'Reel animado', 'animacion', 2, 14, 3.5, 'Cambio de mensaje después de aprobado el guion', 0, 'mes', 'ajustes', 0, 'Jota'),
    ('2026-12-01', 7, 4, 'Videos editados mensajes de fin de año', 'Video editado', 'video', 6, 29.7, 0, '', 0, 'mes', 'revision', 0, 'Mauro'),
    ('2026-12-01', 9, 7, 'Video instructivo prevención de riesgo eléctrico', 'Minuto de animación', 'animacion', 3, 36, 0, '', 0, 'mes', 'produccion', 0, 'Julián'),
    ('2026-12-01', 10, 8, 'Presentación cierre de año', 'Diapositiva de presentación', 'diseno', 20, 12, 0, '', 0, 'mes', 'produccion', 0, 'Eliza'),
    ('2026-12-01', 11, 11, 'Video explicativo resultados en la app', 'Minuto de animación', 'animacion', 1.5, 18, 0, '', 0, 'mes', 'en_cola', 0, ''),
    ('2026-12-01', 11, 2, 'Banners display campaña Vacaciones', 'Banner display (set)', 'diseno', 8, 16, 0, '', 0, 'mes', 'en_cola', 0, ''),
    ('2026-12-01', 12, 3, 'Rodaje campaña Vacaciones', 'Hora de rodaje', 'rodaje', 8, 0, 0, '', 8, 'rodaje', 'en_cola', 0, 'Mauro'),
    ('2026-12-01', 11, 1, 'Videos editados de Navidad para TikTok', 'Video editado', 'video', 4, 19.8, 0, '', 0, 'mes', 'recibida', 0, ''),
    ('2026-12-01', 12, 6, 'Adaptaciones animadas campaña Navidad', 'Adaptación de formato animado', 'animacion', 6, 16.2, 0, '', 0, 'mes', 'recibida', 0, '')
  ) t(mes, dia, per, titulo, servicio, tipo, cantidad, creditos, extra, motivo, horas, bolsa, estado, dias, resp) loop
    n := n + 1;
    v_creada := (((r.mes + (r.dia - 1)) + time '09:30') at time zone 'America/Bogota') + (n % 5) * interval '47 minutes';
    v_entregada := case when r.estado = 'entregada' then v_creada + make_interval(days => greatest(r.dias, 1)) + interval '6 hours' end;
    if r.estado not in ('entregada', 'cancelada') then v_ord := v_ord + 1; end if;
    insert into fee_solicitudes (paquete_id, numero, empresa_id, persona_id, area, titulo, detalle, servicio, tipo, cantidad, creditos, creditos_extra, horas, bolsa, mes,
                                 estado, orden, fecha_deseada, entregada_at, entregable_url, responsable_olover, created_at, updated_at)
    select v_p, n, x.empresa_id, x.id, x.area, r.titulo, '', r.servicio, r.tipo, r.cantidad, r.creditos, r.extra, r.horas, r.bolsa, r.mes,
           r.estado, case when r.estado in ('entregada', 'cancelada') then 0 else v_ord end,
           (r.mes + (r.dia - 1) + 10), v_entregada,
           case when r.estado = 'entregada' and r.tipo <> 'rodaje' then 'https://drive.google.com/' else '' end,
           r.resp, v_creada, coalesce(v_entregada, v_creada)
      from fee_personas x where x.id = pe[r.per]
    returning id into v_id;

    insert into fee_movimientos (paquete_id, solicitud_id, quien, lado, accion, detalle, creditos, created_at)
    select v_p, v_id, x.nombre, 'cliente', 'Solicitud creada',
           case r.bolsa when 'rodaje' then r.horas || ' h de rodaje' when 'copy' then 'Copy incluido en el plan' when 'regalo' then 'Se carga a los créditos de regalo' else 'Créditos estimados del mes' end,
           nullif(r.creditos, 0), v_creada
      from fee_personas x where x.id = pe[r.per];
    if r.estado <> 'recibida' then
      insert into fee_movimientos (paquete_id, solicitud_id, quien, lado, accion, detalle, created_at)
      values (v_p, v_id, 'OLOVER · Andrea', 'olover', 'Estado: En cola', 'Recibida → En cola', v_creada + interval '2 hours');
    end if;
    if r.estado in ('produccion', 'revision', 'ajustes', 'entregada') then
      insert into fee_movimientos (paquete_id, solicitud_id, quien, lado, accion, detalle, created_at)
      values (v_p, v_id, 'OLOVER · ' || coalesce(nullif(r.resp, ''), 'Andrea'), 'olover', 'Estado: En producción', 'En cola → En producción', v_creada + interval '1 day');
    end if;
    if r.extra > 0 then
      insert into fee_movimientos (paquete_id, solicitud_id, quien, lado, accion, detalle, creditos, created_at)
      values (v_p, v_id, 'OLOVER · Andrea', 'olover', 'Reproceso', r.motivo, r.extra, v_creada + interval '2 days');
    end if;
    if r.estado in ('revision', 'ajustes') then
      insert into fee_movimientos (paquete_id, solicitud_id, quien, lado, accion, detalle, created_at)
      values (v_p, v_id, 'OLOVER · ' || coalesce(nullif(r.resp, ''), 'Andrea'), 'olover', 'Estado: En revisión', 'En producción → En revisión', v_creada + interval '3 days');
    end if;
    if r.estado = 'ajustes' then
      insert into fee_movimientos (paquete_id, solicitud_id, quien, lado, accion, detalle, created_at)
      select v_p, v_id, x.nombre, 'cliente', 'Nota', 'Ajustamos el mensaje final: ahora va "Viaja tranquilo estas vacaciones".', v_creada + interval '4 days' from fee_personas x where x.id = pe[r.per];
    end if;
    if r.estado = 'entregada' then
      insert into fee_movimientos (paquete_id, solicitud_id, quien, lado, accion, detalle, created_at)
      values (v_p, v_id, 'OLOVER · ' || coalesce(nullif(r.resp, ''), 'Andrea'), 'olover', 'Estado: Entregada', 'En producción → Entregada', v_entregada);
    end if;
  end loop;

  insert into fee_movimientos (paquete_id, quien, lado, accion, detalle, created_at)
  values (v_p, 'Andrés Restrepo', 'cliente', 'Créditos de regalo activados', 'Las solicitudes nuevas de este mes se cargan a los créditos de regalo', '2026-11-24 08:40-05'),
         (v_p, 'Laura Gómez', 'cliente', 'Prioridades actualizadas', 'Primero: #47 · #48 · #49', '2026-12-10 10:15-05');
end $$;

select id, plan_nombre, creditos_mes, (select count(*) from fee_solicitudes s where s.paquete_id = p.id) solicitudes, token, token_gestion
  from paquetes p where demo and plan_nombre = 'Crecimiento';
