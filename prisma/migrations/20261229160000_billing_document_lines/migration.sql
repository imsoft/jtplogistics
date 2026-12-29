-- Conceptos de la factura (varios renglones con su importe y su IVA). Nulo en las de un solo concepto.
ALTER TABLE "billing_documents" ADD COLUMN "lines" JSONB;
