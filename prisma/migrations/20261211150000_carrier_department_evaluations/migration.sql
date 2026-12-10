-- Evaluación mensual de proveedores por persona (y su departamento).
CREATE TABLE "carrier_department_evaluations" (
    "id" TEXT NOT NULL,
    "legal_name" TEXT NOT NULL,
    "month" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "department" TEXT NOT NULL,
    "stars" DOUBLE PRECISION NOT NULL,
    "comment" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "carrier_department_evaluations_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "carrier_department_evaluations_legal_name_month_user_id_key" ON "carrier_department_evaluations"("legal_name", "month", "user_id");
CREATE INDEX "carrier_department_evaluations_month_idx" ON "carrier_department_evaluations"("month");
ALTER TABLE "carrier_department_evaluations" ADD CONSTRAINT "carrier_department_evaluations_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
