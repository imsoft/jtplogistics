-- Varios tipos de incidencia operativa por embarque. incident_type se conserva con el primero.
ALTER TABLE "shipments" ADD COLUMN "incident_types" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];

UPDATE "shipments"
SET "incident_types" = ARRAY["incident_type"]
WHERE "incident_type" IS NOT NULL AND btrim("incident_type") <> '';
