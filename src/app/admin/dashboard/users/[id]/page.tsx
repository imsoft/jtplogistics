import Link from "next/link";
import { safeBackHref } from "@/lib/safe-back-href";
import { notFound } from "next/navigation";
import { Mail, MapPin, Pencil, Phone } from "lucide-react";
import { FleetManager } from "@/components/dashboard/fleet/fleet-manager";
import { Button } from "@/components/ui/button";
import { prisma } from "@/lib/db";
import { requireAdminPage } from "@/lib/auth-server";
import { USER_ROLE_LABELS } from "@/lib/constants/user-role";
import { ProfileChip, ProfileColumns, ProfileField, ProfileHero, ProfileQuickFact, ProfileSection, ProfileStat, ProfileStats } from "@/components/dashboard/profile/profile-ui";
import { formatPhone } from "@/lib/utils";
import { ContactPersonsCards } from "@/components/dashboard/users/contact-persons-cards";
import { groupContactsByPerson } from "@/lib/contacts";
import { CarrierRoutesManager } from "@/components/dashboard/users/carrier-routes-manager";
import { ProviderTariffButton } from "@/components/dashboard/providers/provider-tariff-button";
import type { UserRole } from "@/types/user.types";
import { CarrierMembersManager } from "@/components/dashboard/users/carrier-members-manager";
import { StarRating } from "@/components/ui/star-rating";
import { evaluationsFor } from "@/lib/carrier-evaluation-server";

/** Alineado con el modelo Contact de Prisma (tipado explícito para el include del perfil). */
type ProfileContact = {
  id: string;
  profileId: string;
  type: "phone" | "email";
  value: string;
  label: string | null;
  position: string | null;
  personName: string | null;
  createdAt: Date;
};

type CarrierRouteListItem = {
  id: string;
  unitType: string;
  carrierTarget: number | null;
  /** Condición pactada para esta ruta; sale en la quinta columna del tarifario. */
  terms: string | null;
  editUnlockRequested: boolean;
  editUnlockApproved: boolean;
  /** Costo de cada año (el del año en curso es carrierTarget). */
  prices: { year: number; target: number }[];
  route: {
    origin: string;
    destination: string;
    description: string | null;
    target: number | null;
  };
};

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const user = await prisma.user.findUnique({ where: { id }, select: { name: true } });
  return {
    title: user ? `${user.name} | JTP Logistics` : "Usuario | JTP Logistics",
  };
}

export default async function UserProfilePage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ from?: string }>;
}) {
  await requireAdminPage();
  const { id } = await params;
  const { from } = await searchParams;
  const backHref = safeBackHref(from, "/admin/dashboard/users");

  const user = await prisma.user.findUnique({
    where: { id },
    include: {
      profile: {
        include: { contacts: { orderBy: { createdAt: "asc" } } },
      },
      carrierRoutes: {
        include: { route: true, prices: { select: { year: true, target: true }, orderBy: { year: "asc" } } },
        orderBy: { createdAt: "asc" },
      },
    },
  });

  if (!user) notFound();

  // Etiquetas de los tipos de unidad: el tarifario imprime "Caja seca", no "caja_seca".
  const unitTypeDefs = await prisma.unitTypeDef.findMany({
    orderBy: { sortOrder: "asc" },
    select: { value: true, name: true },
  });
  const unitTypes = unitTypeDefs.map((u) => ({ value: u.value, label: u.name }));

  // Las iniciales salen del nombre que encabeza el perfil (el comercial si lo hay).
  const initials = (user.profile?.commercialName?.trim() || user.name)
    .split(" ")
    .slice(0, 2)
    .map((n: string) => n[0])
    .join("")
    .toUpperCase();

  const isCarrier = user.role === "carrier";

  // La evaluación del proveedor (la de JTP si la ajustó; si no, la de sus embarques).
  const evaluations =
    isCarrier && !user.parentCarrierId && user.profile?.legalName?.trim() ? await evaluationsFor(user.profile.legalName) : null;
  const carrierStars = evaluations?.overall.stars ?? null;
  const isDeletable = user.role === "carrier" || user.role === "collaborator";

  const contacts = (user.profile?.contacts ?? []) as ProfileContact[];
  const contactPersons = groupContactsByPerson(contacts);
  const carrierRoutes = user.carrierRoutes as CarrierRouteListItem[];
  // Datos del contacto que firma el tarifario: los de su persona si los tiene,
  // si no los primeros del proveedor, y el correo de la cuenta como respaldo.
  const tariffPerson = contactPersons.find((p) => p.name);
  const tariffEmail =
    tariffPerson?.contacts.find((c) => c.type === "email")?.value ??
    contacts.find((c) => c.type === "email")?.value ??
    user.email;
  const tariffPhone =
    tariffPerson?.contacts.find((c) => c.type === "phone")?.value ??
    contacts.find((c) => c.type === "phone")?.value ??
    null;
  const pendingUnlockRequests = carrierRoutes
    .filter((cr) => cr.editUnlockRequested && !cr.editUnlockApproved)
    .map((cr) => ({
      id: cr.id,
      origin: cr.route.origin,
      destination: cr.route.destination,
      unitType: cr.unitType,
    }));

  const isMainCarrier = isCarrier && !user.parentCarrierId;
  const stats = evaluations?.overall.stats ?? null;
  const displayName = user.profile?.commercialName ?? user.name;
  const day = (d: Date) => d.toLocaleDateString("es-MX", { year: "numeric", month: "short", day: "numeric" });
  const mainPhone = contacts.find((c) => c.type === "phone")?.value ?? null;

  return (
    <div className="min-w-0 space-y-4 sm:space-y-5">
      <ProfileHero
        backHref={backHref}
        initials={initials}
        image={user.image}
        title={displayName}
        subtitle={user.profile?.legalName && user.profile.legalName !== displayName ? user.profile.legalName : user.profile?.commercialName ? user.name : undefined}
        chips={
          <>
            <ProfileChip>{USER_ROLE_LABELS[user.role as UserRole]}</ProfileChip>
            {pendingUnlockRequests.length > 0 && (
              <ProfileChip tone="amber">
                {pendingUnlockRequests.length === 1 ? "1 solicitud de desbloqueo" : `${pendingUnlockRequests.length} solicitudes de desbloqueo`}
              </ProfileChip>
            )}
          </>
        }
        actions={
          <>
            {isCarrier && carrierRoutes.length > 0 && (
              <ProviderTariffButton
                legalName={user.profile?.legalName || user.name}
                contact={tariffPerson?.name || user.name}
                email={tariffEmail}
                phone={tariffPhone}
                routes={carrierRoutes}
                unitTypes={unitTypes}
              />
            )}
            {(isDeletable || isMainCarrier) && (
              <Button asChild>
                <Link href={`/admin/dashboard/users/${id}/edit`}>
                  <Pencil className="size-4" />
                  Editar
                </Link>
              </Button>
            )}
          </>
        }
        facts={
          <>
            {mainPhone && (
              <ProfileQuickFact icon={Phone} href={`tel:${mainPhone.replace(/[^\d+]/g, "")}`}>
                {formatPhone(mainPhone)}
              </ProfileQuickFact>
            )}
            <ProfileQuickFact icon={Mail} href={`mailto:${user.email}`} isEmail>
              {user.email}
            </ProfileQuickFact>
            {user.profile?.address && <ProfileQuickFact icon={MapPin}>{user.profile.address}</ProfileQuickFact>}
          </>
        }
      />

      {isMainCarrier && (
        <ProfileStats>
          <ProfileStat
            label="Evaluación"
            value={carrierStars != null ? carrierStars.toFixed(1) : "—"}
            extra={carrierStars != null ? <StarRating stars={carrierStars} size="md" /> : undefined}
            hint={
              carrierStars == null
                ? "Sin embarques para evaluar"
                : evaluations?.overall.manualStars != null
                  ? "Calificación de JTP"
                  : evaluations?.overall.teamAverage != null
                    ? "Con evaluaciones del equipo"
                    : "Automática, de sus embarques"
            }
            href="/admin/dashboard/providers/ratings"
          />
          <ProfileStat
            label="Embarques"
            value={stats?.total ?? 0}
            hint={!stats ? "Aún sin embarques" : stats.withIncident === 1 ? "1 con incidencia" : `${stats.withIncident} con incidencia`}
          />
          <ProfileStat
            label="Puntualidad"
            value={stats?.punctualityScore != null ? `${Math.round(stats.punctualityScore)} %` : "—"}
            hint={
              stats?.punctualityScore == null
                ? "Sin entregas registradas"
                : stats.deliveredWithDelay === 1
                  ? "1 entrega con retraso"
                  : `${stats.deliveredWithDelay} entregas con retraso`
            }
          />
          <ProfileStat
            label="Rutas"
            value={carrierRoutes.length}
            hint="Seleccionadas por el proveedor"
          />
        </ProfileStats>
      )}

      <ProfileColumns
        main={
          <>
            {/* Contactos agrupados por persona (clic para ver toda la información) */}
            {user.profile && <ContactPersonsCards persons={contactPersons} />}

            {/* Expediente de Carta Porte: unidades y operadores */}
            {isMainCarrier && (
              <ProfileSection title="Expediente de Carta Porte">
                <FleetManager carrierId={id} compact readOnly />
              </ProfileSection>
            )}

            {/* Usuarios del proveedor: aquí solo se consultan (se administran en Editar). */}
            {isMainCarrier && (
              <ProfileSection title="Usuarios del proveedor">
                <CarrierMembersManager apiBase={`/api/admin/carriers/${id}/members`} mode="view" />
              </ProfileSection>
            )}

            {/* Rutas seleccionadas — solo para carriers. Al final: es la lista más larga. */}
            {isCarrier && (
              <ProfileSection title={`Rutas seleccionadas (${carrierRoutes.length})`} flush>
                {pendingUnlockRequests.length > 0 && (
                  <p className="mx-4 mb-3 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-800 sm:mx-6">
                    {pendingUnlockRequests.length === 1 ? "Hay 1 solicitud" : `Hay ${pendingUnlockRequests.length} solicitudes`} de desbloqueo de rutas. Atiéndelas en{" "}
                    <Link href={`/admin/dashboard/users/${id}/edit`} className="font-medium underline">
                      Editar
                    </Link>
                    .
                  </p>
                )}
                <CarrierRoutesManager routes={carrierRoutes} readOnly />
              </ProfileSection>
            )}
          </>
        }
        side={
          <>
            {/* Perfil: solo consulta (se edita en Editar). */}
            <ProfileSection title="Datos fiscales">
              {user.profile ? (
                <>
                  <ProfileField label="Nombre comercial" value={user.profile.commercialName} />
                  <ProfileField label="Razón social" value={user.profile.legalName} />
                  <ProfileField label="RFC" value={user.profile.rfc} copy={user.profile.rfc} />
                  <ProfileField label="Dirección" value={user.profile.address} />
                </>
              ) : (
                <p className="text-muted-foreground rounded-lg border border-dashed p-4 text-center text-sm">Este usuario no tiene perfil registrado.</p>
              )}
            </ProfileSection>

            {isCarrier && (
              <ProfileSection title="Condiciones de pago">
                {isMainCarrier && (
                  <div>
                    <p className="flex items-baseline gap-2">
                      <span className="text-3xl leading-tight font-bold tabular-nums">{user.carrierPaymentDays ?? 30}</span>
                      <span className="text-muted-foreground text-sm font-semibold">días de pago</span>
                    </p>
                    {user.carrierPaymentDays == null && <p className="text-muted-foreground mt-1 text-xs">Sin definir: se usan 30 días.</p>}
                  </div>
                )}
                <ProfileField
                  label="Notas del transportista"
                  value={<span className="font-medium whitespace-pre-wrap">{user.carrierNotes ?? "- Estadías\n- Reparto"}</span>}
                />
              </ProfileSection>
            )}

            <ProfileSection title="Cuenta">
              <ProfileField label="Correo de acceso" value={user.email} copy={user.email} isEmail />
              <div className="grid grid-cols-2 gap-4">
                <ProfileField label="Registro" value={day(user.createdAt)} />
                <ProfileField label="Última actualización" value={day(user.updatedAt)} />
              </div>
            </ProfileSection>
          </>
        }
      />
    </div>
  );
}
