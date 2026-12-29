import Link from "next/link";
import { notFound } from "next/navigation";
import { ChevronLeft } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { prisma } from "@/lib/db";
import { requireAdminPage } from "@/lib/auth-server";
import { FleetManager } from "@/components/dashboard/fleet/fleet-manager";
import { CarrierPaymentDays } from "@/components/dashboard/users/carrier-payment-days";
import { ToggleCarrierPermissions } from "@/components/dashboard/users/toggle-carrier-permissions";
import { CarrierRouteUnlockRequests } from "@/components/dashboard/users/carrier-route-unlock-requests";
import { CarrierRoutesManager } from "@/components/dashboard/users/carrier-routes-manager";
import { CarrierRouteAdder } from "@/components/dashboard/users/carrier-route-adder";
import { CarrierMembersManager } from "@/components/dashboard/users/carrier-members-manager";
import { CarrierCompanyEditor } from "@/components/dashboard/users/carrier-company-editor";
import { AvatarUpload } from "@/components/ui/avatar-upload";
import { DeleteUserButton } from "@/components/dashboard/users/delete-user-button";

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await prisma.user.findUnique({ where: { id }, select: { name: true } });
  return { title: user ? `Editar ${user.name} | JTP Logistics` : "Editar usuario | JTP Logistics" };
}

const sectionTitle = "text-sm font-semibold uppercase tracking-wider text-muted-foreground";

/**
 * Todo lo que se cambia de un proveedor (decisión del cliente): datos,
 * accesos, permisos, rutas y costos, flota y usuarios. Su perfil es solo de
 * consulta.
 */
export default async function EditUserPage({ params }: { params: Promise<{ id: string }> }) {
  await requireAdminPage();
  const { id } = await params;
  const profileHref = `/admin/dashboard/users/${id}`;

  const user = await prisma.user.findUnique({
    where: { id },
    include: {
      profile: { select: { commercialName: true } },
      carrierRoutes: {
        include: { route: true, prices: { select: { year: true, target: true }, orderBy: { year: "asc" } } },
        orderBy: { createdAt: "asc" },
      },
    },
  });
  if (!user) notFound();

  const isCarrierCompany = user.role === "carrier" && !user.parentCarrierId;
  const isDeletable = user.role === "carrier" || user.role === "collaborator";
  const displayName = user.profile?.commercialName ?? user.name;
  const carrierRoutes = user.carrierRoutes;
  const pendingUnlockRequests = carrierRoutes
    .filter((cr) => cr.editUnlockRequested && !cr.editUnlockApproved)
    .map((cr) => ({ id: cr.id, origin: cr.route.origin, destination: cr.route.destination, unitType: cr.unitType }));

  return (
    <div className="min-w-0 space-y-6">
      <div className="flex items-center gap-2 min-w-0">
        <Button variant="ghost" size="icon" asChild className="shrink-0">
          <Link href={profileHref} aria-label="Volver al perfil">
            <ChevronLeft className="size-4" />
          </Link>
        </Button>
        <div className="min-w-0">
          <h1 className="page-heading truncate">Editar {displayName}</h1>
          <p className="text-muted-foreground text-xs sm:text-sm">Datos, accesos, rutas y costos. El perfil es solo para consultar.</p>
        </div>
      </div>

      {isCarrierCompany && (
        <>
          <section className="space-y-2">
            <h2 className={sectionTitle}>Foto de perfil</h2>
            <div className="flex items-center gap-4">
              <AvatarUpload currentImage={user.image} name={displayName} endpoint={`/api/admin/carriers/${id}/avatar`} size={72} />
              <p className="text-muted-foreground text-xs">Haz clic en la foto para cambiarla. Es la que se ve en el perfil del proveedor.</p>
            </div>
          </section>

          <section className="space-y-2">
            <h2 className={sectionTitle}>Datos de la empresa y contactos</h2>
            <CarrierCompanyEditor carrierId={id} backHref={profileHref} embedded />
          </section>

          <CarrierPaymentDays carrierId={id} initial={user.carrierPaymentDays} canEdit />

          <Card>
            <CardHeader className="pb-2">
              <CardTitle className={sectionTitle}>Rutas y costos ({carrierRoutes.length})</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3 px-4 pb-4 pt-0">
              <CarrierRouteUnlockRequests carrierId={id} initialRequests={pendingUnlockRequests} />
              <ToggleCarrierPermissions
                userId={id}
                initialCanEditRoutes={user.canEditRoutes}
                initialCanEditTarget={user.canEditTarget}
                initialCanAddRoutes={user.canAddRoutes}
              />
              <CarrierRouteAdder carrierId={id} />
            </CardContent>
            <CardContent className="px-0 pb-0">
              {/* La llave cambia al agregar o cambiar rutas: así la tabla toma los datos nuevos. */}
              <CarrierRoutesManager
                key={carrierRoutes.map((r) => `${r.id}:${r.carrierTarget ?? ""}:${r.prices.map((p) => `${p.year}=${p.target}`).join(",")}`).join("|")}
                routes={carrierRoutes}
                carrierId={id}
              />
            </CardContent>
          </Card>

          <section className="space-y-2">
            <h2 className={sectionTitle}>Usuarios del proveedor (accesos)</h2>
            <CarrierMembersManager apiBase={`/api/admin/carriers/${id}/members`} mode="admin" />
          </section>

          <section className="space-y-2">
            <h2 className={sectionTitle}>Expediente de Carta Porte</h2>
            <FleetManager carrierId={id} compact />
          </section>
        </>
      )}

      {isDeletable && (
        <Card className="border-destructive/30">
          <CardHeader className="pb-2">
            <CardTitle className={sectionTitle}>Eliminar</CardTitle>
          </CardHeader>
          <CardContent className="flex flex-wrap items-center justify-between gap-3 px-4 pb-4">
            <p className="text-muted-foreground text-sm">Quita la cuenta de {displayName} de la plataforma. Pide confirmación.</p>
            <DeleteUserButton userId={id} userName={displayName} redirectTo={user.role === "carrier" ? "/admin/dashboard/providers" : "/admin/dashboard/users"} />
          </CardContent>
        </Card>
      )}

      {!isCarrierCompany && !isDeletable && <p className="text-muted-foreground text-sm">Este usuario no tiene nada que editar aquí.</p>}
    </div>
  );
}
