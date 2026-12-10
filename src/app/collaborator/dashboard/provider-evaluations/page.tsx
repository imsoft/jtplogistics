import { MonthlyEvaluationBoard } from "@/components/dashboard/evaluations/monthly-evaluation-board";

export const metadata = {
  title: "Evaluación de transportistas | JTP Logistics",
};

export default function ProviderEvaluationsPage() {
  return (
    <div className="min-w-0 space-y-6">
      <div>
        <h1 className="page-heading">Evaluación de transportistas</h1>
        <p className="mt-0.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground sm:text-sm">
          Cada mes, evalúa a los proveedores que movieron embarques. El promedio junta la calificación automática con la de cada departamento.
        </p>
      </div>
      <MonthlyEvaluationBoard />
    </div>
  );
}
