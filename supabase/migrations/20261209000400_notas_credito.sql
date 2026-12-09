-- ============================================================
-- Notas crédito de Siigo: una factura anulada ya no cuenta como venta
-- ============================================================
-- La sincronización lee las notas crédito de Siigo (cada una trae la factura que anula)
-- y deja estas marcas en la factura. El Hub descuenta el valor sin IVA de la nota crédito.
alter table public.siigo_facturas
  add column if not exists anulada boolean not null default false,
  add column if not exists nota_credito text not null default '',
  add column if not exists nota_credito_fecha date,
  add column if not exists nota_credito_subtotal numeric(14,0) not null default 0, -- valor sin IVA que se descuenta
  add column if not exists nota_credito_total numeric(14,0) not null default 0;    -- valor de la nota crédito tal como sale en Siigo

-- Carga inicial: las 19 notas crédito que Siigo tenía al 8 dic 2026 (NC-2-1 a NC-2-19).
-- Cada una anula completa una factura. Si en el Hub aún no está la factura, simplemente no pasa nada.
update public.siigo_facturas f
   set anulada = true,
       nota_credito = v.nc,
       nota_credito_fecha = v.fecha::date,
       nota_credito_subtotal = v.sub,
       nota_credito_total = v.total
  from (values
    ('FV-2-3',   'NC-2-1',  '2025-03-12',  5050000,  5454000),
    ('FV-2-17',  'NC-2-2',  '2025-03-20',  2180000,  2594200),
    ('FV-2-30',  'NC-2-3',  '2025-03-28',  4430000,  5271700),
    ('FV-2-48',  'NC-2-4',  '2025-05-16', 13000000, 15470000),
    ('FV-2-49',  'NC-2-5',  '2025-05-16', 13000000, 15470000),
    ('FV-2-47',  'NC-2-6',  '2025-05-21',  3480000,  4141200),
    ('FV-2-71',  'NC-2-7',  '2025-06-19',  6380000,  7592200),
    ('FV-2-112', 'NC-2-8',  '2025-08-25',  6980000,  8306200),
    ('FV-2-93',  'NC-2-9',  '2025-08-29',  8100000,  9639000),
    ('FV-2-160', 'NC-2-10', '2025-11-24',  8100000,  9639000),
    ('FV-2-120', 'NC-2-11', '2025-12-02',  5000000,  5950000),
    ('FV-2-178', 'NC-2-12', '2025-12-03', 53100005, 63189006),
    ('FV-2-188', 'NC-2-13', '2025-12-11', 50000000, 59500000),
    ('FV-2-138', 'NC-2-14', '2025-12-11',  3400000,  4046000),
    ('FV-2-198', 'NC-2-15', '2025-12-17', 11510084, 13697000),
    ('FV-2-199', 'NC-2-16', '2025-12-18',  7687428,  9148039),
    ('FV-2-201', 'NC-2-17', '2025-12-18',  7687428,  9148039),
    ('FV-2-170', 'NC-2-18', '2025-12-19',  1600000,  1904000),
    ('FV-2-268', 'NC-2-19', '2026-06-23',  2000000,  2380000)
  ) as v(factura, nc, fecha, sub, total)
 where f.nombre = v.factura;
