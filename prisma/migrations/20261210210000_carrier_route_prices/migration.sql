-- Costos por año de las rutas de cada proveedor. Los costos actuales quedan como 2026.
CREATE TABLE "carrier_route_prices" (
    "id" TEXT NOT NULL,
    "carrier_route_id" TEXT NOT NULL,
    "year" INTEGER NOT NULL,
    "target" DOUBLE PRECISION NOT NULL,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "carrier_route_prices_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "carrier_route_prices_carrier_route_id_year_key" ON "carrier_route_prices"("carrier_route_id", "year");
ALTER TABLE "carrier_route_prices" ADD CONSTRAINT "carrier_route_prices_carrier_route_id_fkey" FOREIGN KEY ("carrier_route_id") REFERENCES "carrier_routes"("id") ON DELETE CASCADE ON UPDATE CASCADE;

INSERT INTO "carrier_route_prices" ("id", "carrier_route_id", "year", "target", "updated_at")
SELECT 'cap' || md5(random()::text || "id"), "id", 2026, "carrier_target", CURRENT_TIMESTAMP
FROM "carrier_routes" WHERE "carrier_target" IS NOT NULL;
