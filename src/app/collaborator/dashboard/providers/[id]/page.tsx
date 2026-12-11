"use client";

import { useParams, useRouter, useSearchParams } from "next/navigation";
import { safeBackHref } from "@/lib/safe-back-href";
import { FleetManager } from "@/components/dashboard/fleet/fleet-manager";
import { CarrierPaymentDays } from "@/components/dashboard/users/carrier-payment-days";
import { useEffect, useRef, useState } from "react";
import { Lock, Mail, MapPin, Phone } from "lucide-react";
import { ProfileChip, ProfileColumns, ProfileField, ProfileHero, ProfileQuickFact, ProfileSection } from "@/components/dashboard/profile/profile-ui";
import { formatPhone } from "@/lib/utils";
import { ContactPersonsCards } from "@/components/dashboard/users/contact-persons-cards";
import { CarrierRoutesManager } from "@/components/dashboard/users/carrier-routes-manager";
import { ProviderTariffButton } from "@/components/dashboard/providers/provider-tariff-button";
import { ToggleCarrierPermissions } from "@/components/dashboard/users/toggle-carrier-permissions";
import { CarrierRouteUnlockRequests } from "@/components/dashboard/users/carrier-route-unlock-requests";
import { DeleteUserButton } from "@/components/dashboard/users/delete-user-button";
import { groupContactsByPerson } from "@/lib/contacts";
import { useCollaboratorPermissions } from "@/hooks/use-collaborator-permissions";
import { ResourceDetailSkeleton } from "@/components/ui/skeletons";
import { USER_ROLE_LABELS } from "@/lib/constants/user-role";
import type { UserRole } from "@/types/user.types";

function initials(name: string) {
  return name.split(" ").slice(0, 2).map((n) => n[0]).join("").toUpperCase();
}

interface ProviderContact {
  id: string;
  type: "phone" | "email";
  value: string;
  label: string | null;
  personName: string | null;
  position: string | null;
}

interface CarrierRouteItem {
  id: string;
  unitType: string;
  carrierTarget: number | null;
  /** Condición pactada para esta ruta; sale en la quinta columna del tarifario. */
  terms: string | null;
  editUnlockRequested: boolean;
  editUnlockApproved: boolean;
  route: {
    origin: string;
    destination: string;
    description: string | null;
    target: number | null;
  };
}

interface ProviderData {
  id: string;
  name: string;
  email: string;
  image: string | null;
  role: string;
  carrierNotes: string | null;
  canEditRoutes: boolean;
  carrierPaymentDays?: number | null;
  canEditTarget: boolean;
  canAddRoutes: boolean;
  carrierRoutes: CarrierRouteItem[];
  profile: {
    commercialName: string | null;
    legalName: string | null;
    rfc: string | null;
    address: string | null;
    contacts: ProviderContact[];
  } | null;
  createdAt: string;
  updatedAt: string;
}

export default function ProviderDetailPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const searchParams = useSearchParams();
  const { permissions, isLoaded: permissionsLoaded } = useCollaboratorPermissions();
  const [provider, setProvider] = useState<ProviderData | null>(null);
  const [isLoaded, setIsLoaded] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [unitTypes, setUnitTypes] = useState<{ value: string; label: string }[]>([]);
  const hasRedirected = useRef(false);

  const from = searchParams.get("from");
  const backHref = safeBackHref(from, "/collaborator/dashboard/providers");

  useEffect(() => {
    if (permissionsLoaded && !permissions?.canViewProviders && !hasRedirected.current) {
      hasRedirected.current = true;
      router.push("/collaborator/dashboard/profile");
    }
  }, [permissionsLoaded, permissions, router]);

  useEffect(() => {
    if (!permissionsLoaded || !permissions?.canViewProviders || !id) return;
    fetch(`/api/collaborator/users/${id}`)
      .then((r) => r.json())
      .then((data) => {
        if (data.error || data.role !== "carrier") {
          setError(data.error ?? "Proveedor no encontrado");
        } else {
          setProvider(data);
        }
        setIsLoaded(true);
      })
      .catch(() => {
        setError("Error al cargar");
        setIsLoaded(true);
      });

    fetch("/api/unit-types")
      .then((r) => (r.ok ? r.json() : []))
      .then(setUnitTypes)
      .catch(() => setUnitTypes([]));
  }, [permissionsLoaded, permissions, id]);

  if (!permissionsLoaded || !isLoaded) {
    return (
      <ResourceDetailSkeleton rows={6} />
    );
  }

  if (!permissions?.canViewProviders || error || !provider) {
    return (
      <div className="rounded-lg border border-dashed p-8 text-center">
        <p className="text-destructive text-sm">{error ?? "No autorizado"}</p>
      </div>
    );
  }

  const contacts = provider.profile?.contacts ?? [];
  const contactPersons = groupContactsByPerson(contacts);
  // Quien firma el tarifario por parte del proveedor: su primer contacto con
  // nombre. Si no hay ninguno, se deja el nombre del proveedor.
  const tariffPerson = contactPersons.find((p) => p.name);
  const tariffContact = tariffPerson?.name || provider.name;
  // Correo y teléfono de esa misma persona; si no los tiene, los primeros del
  // proveedor. El correo de la cuenta queda como último recurso.
  const tariffEmail =
    tariffPerson?.contacts.find((c) => c.type === "email")?.value ??
    contacts.find((c) => c.type === "email")?.value ??
    provider.email;
  const tariffPhone =
    tariffPerson?.contacts.find((c) => c.type === "phone")?.value ??
    contacts.find((c) => c.type === "phone")?.value ??
    null;
  const canManage = !!permissions?.canUpdateProviders;
  const canDelete = !!permissions?.canDeleteProviders;
  const pendingUnlockRequests = provider.carrierRoutes
    .filter((cr) => cr.editUnlockRequested && !cr.editUnlockApproved)
    .map((cr) => ({
      id: cr.id,
      origin: cr.route.origin,
      destination: cr.route.destination,
      unitType: cr.unitType,
    }));

  const displayName = provider.profile?.commercialName ?? provider.name;
  const day = (iso: string) => new Date(iso).toLocaleDateString("es-MX", { year: "numeric", month: "short", day: "numeric" });
  const mainPhone = contacts.find((c) => c.type === "phone")?.value ?? null;

  return (
    <div className="min-w-0 space-y-4 sm:space-y-5">
      <ProfileHero
        backHref={backHref}
        initials={initials(displayName)}
        title={displayName}
        subtitle={provider.profile?.legalName && provider.profile.legalName !== displayName ? provider.profile.legalName : provider.profile?.commercialName ? provider.name : undefined}
        chips={
          <>
            <ProfileChip>{USER_ROLE_LABELS[provider.role as UserRole]}</ProfileChip>
            {pendingUnlockRequests.length > 0 && (
              <ProfileChip tone="amber">
                {pendingUnlockRequests.length === 1 ? "1 solicitud de desbloqueo" : `${pendingUnlockRequests.length} solicitudes de desbloqueo`}
              </ProfileChip>
            )}
            {!canManage && !canDelete && (
              <ProfileChip tone="gray">
                <Lock className="mr-1 inline size-3" aria-hidden />
                Solo lectura
              </ProfileChip>
            )}
          </>
        }
        actions={
          <>
            {provider.carrierRoutes.length > 0 && (
              <ProviderTariffButton
                legalName={provider.profile?.legalName || provider.name}
                contact={tariffContact}
                email={tariffEmail}
                phone={tariffPhone}
                routes={provider.carrierRoutes}
                unitTypes={unitTypes}
              />
            )}
            {canDelete && <DeleteUserButton userId={provider.id} userName={displayName} redirectTo={backHref} />}
          </>
        }
        facts={
          <>
            {mainPhone && (
              <ProfileQuickFact icon={Phone} href={`tel:${mainPhone.replace(/[^\d+]/g, "")}`}>
                {formatPhone(mainPhone)}
              </ProfileQuickFact>
            )}
            <ProfileQuickFact icon={Mail} href={`mailto:${provider.email}`} isEmail>
              {provider.email}
            </ProfileQuickFact>
            {provider.profile?.address && <ProfileQuickFact icon={MapPin}>{provider.profile.address}</ProfileQuickFact>}
          </>
        }
      />

      <ProfileColumns
        main={
          <>
            {/* Contactos agrupados por persona */}
            {provider.profile && <ContactPersonsCards persons={contactPersons} />}

            {/* Expediente de Carta Porte: unidades y operadores */}
            <ProfileSection title="Expediente de Carta Porte">
              <FleetManager carrierId={provider.id} compact />
            </ProfileSection>

            {/* Rutas seleccionadas. Al final: es la lista más larga. */}
            <ProfileSection title={`Rutas seleccionadas (${provider.carrierRoutes.length})`} flush>
              {canManage && (
                <div className="space-y-3 px-4 pb-4 sm:px-6">
                  <CarrierRouteUnlockRequests carrierId={provider.id} initialRequests={pendingUnlockRequests} />
                  <ToggleCarrierPermissions
                    userId={provider.id}
                    initialCanEditRoutes={provider.canEditRoutes}
                    initialCanEditTarget={provider.canEditTarget}
                    initialCanAddRoutes={provider.canAddRoutes}
                  />
                </div>
              )}
              <CarrierRoutesManager routes={provider.carrierRoutes} readOnly={!canManage} />
            </ProfileSection>
          </>
        }
        side={
          <>
            <ProfileSection title="Datos fiscales">
              {provider.profile ? (
                <>
                  <ProfileField label="Nombre comercial" value={provider.profile.commercialName} />
                  <ProfileField label="Razón social" value={provider.profile.legalName} />
                  <ProfileField label="RFC" value={provider.profile.rfc} copy={provider.profile.rfc} />
                  <ProfileField label="Dirección" value={provider.profile.address} />
                </>
              ) : (
                <p className="text-muted-foreground rounded-lg border border-dashed p-4 text-center text-sm">Este proveedor no tiene perfil registrado.</p>
              )}
            </ProfileSection>

            <CarrierPaymentDays carrierId={provider.id} initial={provider.carrierPaymentDays ?? null} canEdit={canManage} />

            <ProfileSection title="Notas del transportista">
              <p className="text-sm font-medium whitespace-pre-wrap">{provider.carrierNotes ?? "- Estadías\n- Reparto"}</p>
            </ProfileSection>

            <ProfileSection title="Cuenta">
              <ProfileField label="Correo de acceso" value={provider.email} copy={provider.email} isEmail />
              <div className="grid grid-cols-2 gap-4">
                <ProfileField label="Registro" value={day(provider.createdAt)} />
                <ProfileField label="Última actualización" value={day(provider.updatedAt)} />
              </div>
            </ProfileSection>
          </>
        }
      />
    </div>
  );
}
