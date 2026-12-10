-- Incidencias financieras: separadas de la operativa y con varios tipos.
ALTER TABLE "incident_types" ADD COLUMN "scope" TEXT NOT NULL DEFAULT 'operativa';

ALTER TABLE "shipments" ADD COLUMN "finance_incident" TEXT;
ALTER TABLE "shipments" ADD COLUMN "finance_incident_types" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];

-- Lista base de tipos financieros (se pueden editar en Tipos de incidencia).
INSERT INTO "incident_types" ("id", "name", "value", "color", "scope", "sort_order", "created_at", "updated_at") VALUES
  ('fin_factura_con_error',        'factura con error',                'factura_con_error',        'red',    'financiera', 0, NOW(), NOW()),
  ('fin_diferencia_de_tarifa',     'diferencia de tarifa',             'diferencia_de_tarifa',     'amber',  'financiera', 1, NOW(), NOW()),
  ('fin_cargo_extra_no_autorizado','cargo extra no autorizado',        'cargo_extra_no_autorizado','orange', 'financiera', 2, NOW(), NOW()),
  ('fin_evidencias_incompletas',   'evidencias incompletas',           'evidencias_incompletas',   'blue',   'financiera', 3, NOW(), NOW()),
  ('fin_pago_tardio_del_cliente',  'pago tardío del cliente',          'pago_tardio_del_cliente',  'violet', 'financiera', 4, NOW(), NOW()),
  ('fin_nota_de_credito',          'nota de crédito',                  'nota_de_credito',          'teal',   'financiera', 5, NOW(), NOW()),
  ('fin_retencion_o_descuento',    'retención o descuento',            'retencion_o_descuento',    'pink',   'financiera', 6, NOW(), NOW()),
  ('fin_documentacion_fiscal',     'documentación fiscal faltante',    'documentacion_fiscal_faltante', 'gray', 'financiera', 7, NOW(), NOW())
ON CONFLICT ("value") DO NOTHING;
