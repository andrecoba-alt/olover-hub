-- Servicios asignados a los tipos de pieza que Andrea creó en Capacidad del equipo
update public.servicios s set familia = v.f, equivalencia = v.e from (values
('Carrusel (2 piezas)','f_68c2f8f5',0.5),('Carrusel (3 piezas)','f_68c2f8f5',0.75),('Carrusel (4 piezas)','f_68c2f8f5',1.0),('Carrusel (5 piezas)','f_68c2f8f5',1.25),('Carrusel (6 piezas)','f_68c2f8f5',1.5),
('Adaptación formato estático','f_b08910c7',1.0),('Adaptación de idioma Estática','f_b08910c7',0.5),
('Diseño Email Maquetados','f_6fd192a9',1.0),
('adaptación video grabado','f_d3d2f675',1.0),('Adaptación formato animado','f_d3d2f675',1.0),('Adaptación formato animado con IA','f_d3d2f675',1.3),
('Edición de video básica','f_988c92d7',1.0),('Edición (minuto)','f_988c92d7',0.43),('Edición de video Mínima','f_988c92d7',0.39),('Edición videos rotoscopia','f_988c92d7',1.75),
('Animación i.a (minuto)','anim1',1.33),('Animación i.a (2 minutos)','anim1',2.67)
) as v(n, f, e) where s.nombre = v.n;
