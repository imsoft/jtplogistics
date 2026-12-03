import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { InfoRow } from "@/components/dashboard/users/info-row";
import { formatMxn } from "@/lib/utils";
import type { Shipment } from "@/types/shipment.types";

const money = (v: number | null | undefined) => (v != null ? `$${formatMxn(v)}` : null);

/** Tarifa base, cada costo extra de ese lado y el total. */
function Side({ label, base, extras }: { label: string; base: number | null | undefined; extras: { concept: string; amount: number | null }[] }) {
  const withAmount = extras.filter((x) => x.amount != null && x.amount !== 0);
  const total = base == null && withAmount.length === 0 ? null : (base ?? 0) + withAmount.reduce((a, x) => a + (x.amount ?? 0), 0);
  return (
    <>
      <InfoRow label={withAmount.length ? `${label} (base)` : label} value={money(base)} />
      {withAmount.map((x, i) => (
        <InfoRow key={i} label={`+ ${x.concept || "Costo extra"}`} value={money(x.amount)} />
      ))}
      {withAmount.length > 0 && <InfoRow label={`${label} total`} value={<b>{money(total)}</b>} />}
    </>
  );
}

/**
 * Lo del cliente (venta) y lo del proveedor (compra) por separado, cada uno con
 * sus costos extra. Solo sale si quien consulta ve Finanzas: la API manda
 * `sale` y `cost` únicamente en ese caso.
 */
export function ShipmentMoneyCards({ shipment }: { shipment: Shipment }) {
  const showSale = "sale" in shipment;
  const showCost = "cost" in shipment;
  if (!showSale && !showCost) return null;
  const extras = shipment.extraCosts ?? [];
  const title = "text-sm font-semibold uppercase tracking-wider text-muted-foreground";
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      {showSale && (
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className={title}>Cliente</CardTitle>
          </CardHeader>
          <CardContent className="px-4 pb-4">
            <InfoRow label="Cliente" value={shipment.client} />
            <Side label="Tarifa de venta" base={shipment.sale} extras={extras.map((x) => ({ concept: x.concept, amount: x.sale }))} />
          </CardContent>
        </Card>
      )}
      {showCost && (
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className={title}>Proveedor</CardTitle>
          </CardHeader>
          <CardContent className="px-4 pb-4">
            <InfoRow label="Proveedor (transportista)" value={shipment.legalName} />
            <Side label="Tarifa de compra" base={shipment.cost} extras={extras.map((x) => ({ concept: x.concept, amount: x.cost }))} />
          </CardContent>
        </Card>
      )}
    </div>
  );
}
