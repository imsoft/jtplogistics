"use client";

import Link from "next/link";
import { Package, Pencil, Truck, Building2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { ProfileColumns, ProfileField, ProfileHero, ProfileQuickFact, ProfileSection, ProfileStat, ProfileStats } from "@/components/dashboard/profile/profile-ui";
import { ShipmentMoneyCards } from "@/components/dashboard/resources/shipment-money-cards";
import { LOCK_TEXT, shipmentLockReason } from "@/lib/shipment-lock";
import { useResourceEdit } from "@/hooks/use-resource-edit";
import { useUnitTypes } from "@/hooks/use-unit-types";
import { useIncidentTypes } from "@/hooks/use-incident-types";
import { useCollaboratorPermissions } from "@/hooks/use-collaborator-permissions";
import { IncidentTypeBadges, shipmentIncidentTypes } from "@/components/dashboard/resources/incident-type-badge";
import { formatIncidentYesNo, incidentAllowsIncidentType } from "@/lib/incident-yes-no";
import { formatPhone } from "@/lib/utils";
import { SHIPMENT_STATUS_CONFIG, shipmentStatusDisplay } from "@/components/dashboard/resources/shipments-table";
import { ShipmentTimeline } from "@/components/dashboard/resources/shipment-timeline";
import { ShipmentBillingCard } from "@/components/dashboard/billing/shipment-billing-card";
import type { Shipment } from "@/types/shipment.types";
import { ResourceDetailSkeleton } from "@/components/ui/skeletons";

// La fecha se guarda a medianoche UTC: en hora de México sería el día anterior.
function fmtDate(iso: string | null, month: "long" | "short" = "long") {
  if (!iso) return null;
  return new Date(iso).toLocaleDateString("es-MX", { year: "numeric", month, day: "numeric", timeZone: "UTC" });
}

/** Perfil de un embarque (solo consulta): lo usan el panel de admin y el de colaborador. */
export function ShipmentProfileView({ panel }: { panel: "admin" | "collaborator" }) {
  const base = `/${panel}/dashboard/shipments`;
  const { data: shipment, isLoaded, error } = useResourceEdit<Shipment>({
    endpoint: `/api/${panel}/shipments`,
    redirectHref: base,
  });
  const unitTypes = useUnitTypes();
  const incidentTypes = useIncidentTypes();
  const { permissions } = useCollaboratorPermissions();

  const unitLabel = shipment?.unit?.trim()
    ? unitTypes.find((t) => t.value === shipment.unit)?.label ?? shipment.unit
    : null;

  if (!isLoaded) return <ResourceDetailSkeleton />;
  if (error || !shipment) return <p className="text-destructive py-6 text-sm">{error ?? "No encontrado"}</p>;

  const lock = shipmentLockReason(shipment);
  const status = shipmentStatusDisplay(shipment.status, shipment.incident);
  const hadIncident = incidentAllowsIncidentType(shipment.incident ?? "");
  // Admin siempre edita (bloqueado, primero desbloquea). Bloqueado, el
  // colaborador solo entra a capturar tarifas: desbloquear es de dirección.
  const canEdit = panel === "admin" || (!!permissions?.canUpdateShipments && (!lock || !!permissions.canViewFinances));
  const editLabel = !lock ? "Editar" : panel === "admin" ? LOCK_TEXT[lock].button : "Capturar tarifas";

  return (
    <div className="min-w-0 space-y-4 sm:space-y-5">
      <ProfileHero
        backHref={base}
        backLabel="Volver a embarques"
        icon={Truck}
        title={shipment.eco || "Embarque"}
        subtitle={[shipment.origin, shipment.destination].filter(Boolean).join(" → ") || undefined}
        chips={
          <Badge variant="outline" className={`shrink-0 border-0 px-3 py-1 text-xs font-bold whitespace-nowrap ${status.badgeClass}`}>
            {status.label}
          </Badge>
        }
        actions={
          canEdit ? (
            <Button asChild>
              <Link href={`${base}/${shipment.id}/edit`}>
                <Pencil className="size-4" />
                {editLabel}
              </Link>
            </Button>
          ) : undefined
        }
        facts={
          shipment.client || shipment.legalName || shipment.product ? (
            <>
              {shipment.client && <ProfileQuickFact icon={Building2}>{shipment.client}</ProfileQuickFact>}
              {shipment.legalName && <ProfileQuickFact icon={Truck}>{shipment.legalName}</ProfileQuickFact>}
              {shipment.product && <ProfileQuickFact icon={Package}>{shipment.product}</ProfileQuickFact>}
            </>
          ) : undefined
        }
      />

      <ProfileStats>
        <ProfileStat label="Recolección" value={<span className="text-2xl">{fmtDate(shipment.pickupDate, "short") ?? "—"}</span>} hint={shipment.origin ?? undefined} />
        <ProfileStat label="Entrega" value={<span className="text-2xl">{fmtDate(shipment.deliveryDate, "short") ?? "—"}</span>} hint={shipment.destination ?? undefined} />
        <ProfileStat label="Unidad" value={<span className="text-2xl">{unitLabel ?? "—"}</span>} hint={[shipment.truck, shipment.trailer].filter(Boolean).join(" · ") || undefined} />
        <ProfileStat
          label="Incidencia"
          value={<span className="text-2xl">{shipment.incident ? formatIncidentYesNo(shipment.incident) : "—"}</span>}
          extra={hadIncident && shipmentIncidentTypes(shipment).length > 0 ? <IncidentTypeBadges values={shipmentIncidentTypes(shipment)} types={incidentTypes} /> : undefined}
          hint={!shipment.incident ? "Sin registrar" : hadIncident ? undefined : "Sin incidencias"}
        />
      </ProfileStats>

      <ProfileColumns
        main={
          <>
            <ProfileSection title="Información del embarque">
              <div className="grid gap-4 sm:grid-cols-2">
                <ProfileField label="ECO" value={shipment.eco} copy={shipment.eco} />
                <ProfileField label="Referencia" value={shipment.reference} />
                <ProfileField label="Cliente" value={shipment.client} />
                <ProfileField label="Producto" value={shipment.product} />
                <ProfileField label="Origen" value={shipment.origin} />
                <ProfileField label="Destino" value={shipment.destination} />
                <ProfileField label="Recolección" value={fmtDate(shipment.pickupDate)} />
                <ProfileField label="Entrega" value={fmtDate(shipment.deliveryDate)} />
                {shipment.status === "returned" && (
                  <ProfileField
                    label="Resultado de la entrega"
                    value={
                      shipment.deliveryOutcome
                        ? SHIPMENT_STATUS_CONFIG[shipment.deliveryOutcome as keyof typeof SHIPMENT_STATUS_CONFIG]?.label ?? shipment.deliveryOutcome
                        : null
                    }
                  />
                )}
              </div>
            </ProfileSection>

            {/* Venta y compra por separado, cada una con sus costos extra (solo con Finanzas). */}
            <ShipmentMoneyCards shipment={shipment} />

            <ShipmentBillingCard shipmentId={shipment.id} panel={panel} />

            <ShipmentTimeline shipmentId={shipment.id} scope={panel} />
          </>
        }
        side={
          <>
            <ProfileSection title="Transportista y unidad">
              <ProfileField label="Proveedor (transportista)" value={shipment.legalName} />
              <ProfileField label="Operador" value={shipment.operatorName} />
              <ProfileField
                label="Celular"
                value={
                  shipment.phone ? (
                    <a href={`tel:${shipment.phone.replace(/[^\d+]/g, "")}`} className="hover:text-primary">
                      {formatPhone(shipment.phone)}
                    </a>
                  ) : null
                }
              />
              <div className="grid grid-cols-2 gap-4">
                <ProfileField label="Tracto" value={shipment.truck} />
                <ProfileField label="Caja" value={shipment.trailer} />
              </div>
              <ProfileField label="Unidad" value={unitLabel} />
            </ProfileSection>

            <ProfileSection title="Incidencia y comentarios">
              <ProfileField label="Incidencia" value={shipment.incident ? formatIncidentYesNo(shipment.incident) : null} />
              {shipmentIncidentTypes(shipment).length > 0 && <ProfileField label="Tipos de incidencia" value={<IncidentTypeBadges values={shipmentIncidentTypes(shipment)} types={incidentTypes} />} />}
              <ProfileField label="Comentarios" value={shipment.comments ? <span className="font-medium whitespace-pre-wrap">{shipment.comments}</span> : null} />
            </ProfileSection>
          </>
        }
      />
    </div>
  );
}
