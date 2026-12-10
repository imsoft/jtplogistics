-- Tarifas por año de las rutas de cada cliente. Las tarifas actuales quedan como 2026.
CREATE TABLE "client_route_prices" (
    "id" TEXT NOT NULL,
    "client_route_id" TEXT NOT NULL,
    "year" INTEGER NOT NULL,
    "target" DOUBLE PRECISION NOT NULL,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "client_route_prices_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "client_route_prices_client_route_id_year_key" ON "client_route_prices"("client_route_id", "year");
ALTER TABLE "client_route_prices" ADD CONSTRAINT "client_route_prices_client_route_id_fkey" FOREIGN KEY ("client_route_id") REFERENCES "client_routes"("id") ON DELETE CASCADE ON UPDATE CASCADE;

INSERT INTO "client_route_prices" ("id", "client_route_id", "year", "target", "updated_at")
SELECT 'crp' || md5(random()::text || "id"), "id", 2026, "target", CURRENT_TIMESTAMP
FROM "client_routes" WHERE "target" IS NOT NULL;
