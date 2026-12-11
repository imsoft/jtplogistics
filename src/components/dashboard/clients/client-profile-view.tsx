"use client";

import { useState, useEffect, useCallback } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import { Mail, MapPin, Pencil, Phone, User } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { ClientAssignedRoutesCard } from "@/components/dashboard/clients/client-assigned-routes-card";
import { ClientLocationsCard } from "@/components/dashboard/clients/client-locations-card";
import { type AssignedRoute, clientRoutesEndpoint } from "@/components/dashboard/clients/client-routes";
import { ProfileChip, ProfileColumns, ProfileField, ProfileHero, ProfileQuickFact, ProfileSection, ProfileStat, ProfileStats } from "@/components/dashboard/profile/profile-ui";
import { useResourceEdit } from "@/hooks/use-resource-edit";
import { CFDI_USES, TAX_REGIMES, labelOf, missingFiscalData } from "@/lib/sat-catalogs";
import { formatPhone } from "@/lib/utils";
import type { Client } from "@/types/client.types";
import { ResourceDetailSkeleton } from "@/components/ui/skeletons";

function initials(name: string) {
  return name.split(" ").slice(0, 2).map((n) => n[0]).join("").toUpperCase();
}

/** Perfil de un cliente (solo consulta): lo usan el panel de admin y el de colaborador. */
export function ClientProfileView({ panel }: { panel: "admin" | "collaborator" }) {
  const base = `/${panel}/dashboard/clients`;
  const { id } = useParams<{ id: string }>();
  const { data: client, isLoaded, error } = useResourceEdit<Client>({
    endpoint: `/api/${panel}/clients`,
    redirectHref: base,
  });

  const [routes, setRoutes] = useState<AssignedRoute[]>([]);
  const [routesLoaded, setRoutesLoaded] = useState(false);
  const loadRoutes = useCallback(() => {
    if (!id) return;
    fetch(`${clientRoutesEndpoint(id)}?idsOnly=false`)
      .then((r) => (r.ok ? r.json() : []))
      .then((data: AssignedRoute[]) => { setRoutes(data); setRoutesLoaded(true); })
      .catch(() => setRoutesLoaded(true));
  }, [id]);

  useEffect(() => {
    loadRoutes();
  }, [loadRoutes]);

  if (!isLoaded) return <ResourceDetailSkeleton />;
  if (error || !client) return <p className="text-destructive py-6 text-sm">{error ?? "No encontrado"}</p>;

  const missing = missingFiscalData(client);

  return (
    <div className="min-w-0 space-y-4 sm:space-y-5">
      <ProfileHero
        backHref={base}
        backLabel="Volver a clientes"
        initials={initials(client.name)}
        title={client.name}
        subtitle={client.legalName}
        chips={
          <>
            <ProfileChip>Cliente</ProfileChip>
            {missing.length > 0 ? <ProfileChip tone="amber">Faltan datos para facturar</ProfileChip> : <ProfileChip tone="green">Listo para facturar</ProfileChip>}
          </>
        }
        actions={
          <Button asChild>
            <Link href={`${base}/${id}/edit`}>
              <Pencil className="size-4" />
              Editar
            </Link>
          </Button>
        }
        facts={
          client.contactName || client.phone || client.email || client.address ? (
            <>
              {client.contactName && <ProfileQuickFact icon={User}>{client.contactName}</ProfileQuickFact>}
              {client.phone && (
                <ProfileQuickFact icon={Phone} href={`tel:${client.phone.replace(/[^\d+]/g, "")}`}>
                  {formatPhone(client.phone)}
                </ProfileQuickFact>
              )}
              {client.email && (
                <ProfileQuickFact icon={Mail} href={`mailto:${client.email}`} isEmail>
                  {client.email}
                </ProfileQuickFact>
              )}
              {client.address && <ProfileQuickFact icon={MapPin}>{client.address}</ProfileQuickFact>}
            </>
          ) : undefined
        }
      />

      <ProfileStats>
        <ProfileStat label="Rutas asignadas" value={routesLoaded ? routes.length : "—"} hint="Con tarifa acordada" />
        <ProfileStat
          label="Días de crédito"
          value={client.creditDays ?? 30}
          hint={client.creditDays != null ? "Plazo para pagar sus facturas" : "Sin definir: se usan 30 días"}
        />
        <ProfileStat label="Tipos de producto" value={client.productTypes.length} hint={client.productTypes.length === 0 ? "Sin registrar" : "Que mueve con JTP"} />
        <ProfileStat
          label="Datos fiscales"
          value={<span className="text-2xl">{missing.length === 0 ? "Completos" : missing.length === 1 ? "Falta 1" : `Faltan ${missing.length}`}</span>}
          hint={missing.length === 0 ? "Se le puede facturar" : "Complétalos en Editar"}
        />
      </ProfileStats>

      <ProfileColumns
        main={
          <>
            {/* En el perfil solo se consultan; se agregan, quitan y editan en "Editar". */}
            <ClientAssignedRoutesCard
              routes={routes}
              loaded={routesLoaded}
              canAssign={false}
              client={{ id: client.id, name: client.name, contactName: client.contactName, phone: client.phone, email: client.email }}
            />

            <ClientLocationsCard clientId={id} routes={routes} loaded={routesLoaded} canEdit={false} />

            {(client.detentionConditions || client.notes) && (
              <ProfileSection title="Condiciones y notas">
                {client.detentionConditions && (
                  <ProfileField label="Condiciones de estadías" value={<span className="font-medium whitespace-pre-wrap">{client.detentionConditions}</span>} />
                )}
                {client.notes && <ProfileField label="Notas" value={<span className="font-medium whitespace-pre-wrap">{client.notes}</span>} />}
              </ProfileSection>
            )}
          </>
        }
        side={
          <>
            <ProfileSection title="Contacto">
              <ProfileField label="Nombre de contacto" value={client.contactName} />
              <ProfileField label="Puesto" value={client.position} />
              <ProfileField label="Correo" value={client.email} copy={client.email} isEmail />
              <ProfileField label="Teléfono" value={client.phone ? formatPhone(client.phone) : null} />
            </ProfileSection>

            <ProfileSection title="Datos fiscales">
              {missing.length > 0 && (
                <p className="rounded-md bg-amber-50 px-3 py-2 text-xs text-amber-800">Para facturarle falta: {missing.join(", ")}.</p>
              )}
              <ProfileField label="Razón social" value={client.legalName} />
              <ProfileField label="RFC" value={client.rfc} copy={client.rfc} />
              <ProfileField label="Régimen fiscal" value={labelOf(TAX_REGIMES, client.taxRegime)} />
              <ProfileField label="CP fiscal" value={client.fiscalZip ?? null} />
              <ProfileField label="Uso del CFDI" value={labelOf(CFDI_USES, client.cfdiUse)} />
            </ProfileSection>

            <ProfileSection title="General">
              <ProfileField label="Dirección" value={client.address} />
              <ProfileField
                label="Tipos de producto"
                value={
                  client.productTypes.length > 0 ? (
                    <span className="flex flex-wrap gap-1.5">
                      {client.productTypes.map((t) => (
                        <Badge key={t} variant="secondary" className="font-normal">
                          {t}
                        </Badge>
                      ))}
                    </span>
                  ) : null
                }
              />
              <ProfileField label="Registro" value={new Date(client.createdAt).toLocaleDateString("es-MX", { year: "numeric", month: "short", day: "numeric" })} />
            </ProfileSection>
          </>
        }
      />
    </div>
  );
}
