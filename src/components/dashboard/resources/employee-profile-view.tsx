"use client";

import { useParams } from "next/navigation";
import Link from "next/link";
import { Pencil, Laptop, Smartphone, Mail, MapPin, Phone, ChevronRight, FileText } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ProfileChip, ProfileColumns, ProfileField, ProfileHero, ProfileQuickFact, ProfileSection, ProfileStat, ProfileStats } from "@/components/dashboard/profile/profile-ui";
import { InfoRow } from "@/components/dashboard/users/info-row";
import { SecretRow } from "@/components/dashboard/users/secret-row";
import { ResetPasswordButton } from "@/components/dashboard/resources/reset-password-button";
import { EmployeeHrCards } from "@/components/dashboard/hr/hr-records";
import { OffboardBanner, OffboardButton, assignedSummary } from "@/components/dashboard/resources/offboard-controls";
import { ChangeEmailButton } from "@/components/dashboard/resources/change-email-button";
import { useResourceEdit } from "@/hooks/use-resource-edit";
import type { Employee } from "@/types/resources.types";
import { formatPhone } from "@/lib/utils";
import { ResourceDetailSkeleton } from "@/components/ui/skeletons";

interface EmployeeProfileViewProps {
  /** De dónde se lee la ficha: cada panel tiene su endpoint. */
  apiEndpoint: string;
  /** Listado al que vuelve la flecha. */
  listPath: string;
  /**
   * Base de los paneles de activos, para enlazar la laptop o el correo. Si el
   * panel no tiene esas pantallas se pasa null y las tarjetas no enlazan.
   */
  resourcesBasePath: string | null;
  /** Enlace de edición; se omite en los paneles de solo lectura. */
  editPath?: string;
  /** Muestra el botón para restablecer la contraseña de acceso. */
  canResetPassword?: boolean;
  /** Muestra "Dar de baja" / "Reactivar". El servidor lo vuelve a revisar. */
  canOffboard?: boolean;
  /** Muestra el acceso al acta administrativa, que vive en `${listPath}/acta`. */
  canWriteActa?: boolean;
  /** Muestra el botón para cambiar el correo con el que inicia sesión. */
  canChangeEmail?: boolean;
}

function initials(name: string) {
  return name.split(" ").slice(0, 2).map((n) => n[0]).join("").toUpperCase();
}

function formatDate(iso: string) {
  return new Date(iso).toLocaleDateString("es-MX", {
    year: "numeric", month: "long", day: "numeric",
    timeZone: "UTC",
  });
}

function ageFromDate(iso: string): string {
  const birth = new Date(iso + "T00:00:00Z");
  const now = new Date();
  let years = now.getFullYear() - birth.getUTCFullYear();
  let months = now.getMonth() - birth.getUTCMonth();
  if (months < 0) { years--; months += 12; }
  if (years > 0 && months > 0) return `${years} años, ${months} mes${months !== 1 ? "es" : ""}`;
  if (years > 0) return `${years} año${years !== 1 ? "s" : ""}`;
  return `${months} mes${months !== 1 ? "es" : ""}`;
}

function ResourceCardHeader({
  name,
  imageUrl,
  href,
  isEmail = false,
}: {
  name: string;
  imageUrl: string | null;
  href: string | null;
  isEmail?: boolean;
}) {
  const content = (
    <>
      <span className="flex min-w-0 items-center gap-2">
        {imageUrl && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={imageUrl} alt={name} className="size-8 shrink-0 rounded object-cover" />
        )}
        <span className={`truncate text-sm font-medium${isEmail ? " text-email" : ""}`}>{name}</span>
      </span>
      {href && (
        <span className="flex shrink-0 items-center gap-1 text-xs text-muted-foreground">
          Ver ficha
          <ChevronRight className="size-4" />
        </span>
      )}
    </>
  );

  const className =
    "flex items-center justify-between gap-2 border-b px-3 py-2 sm:px-4" +
    (href ? " transition-colors hover:bg-muted/50" : "");

  return href ? (
    <Link href={href} className={className}>
      {content}
    </Link>
  ) : (
    <div className={className}>{content}</div>
  );
}

export function EmployeeProfileView({
  apiEndpoint,
  listPath,
  resourcesBasePath,
  editPath,
  canResetPassword = false,
  canChangeEmail = false,
  canOffboard = false,
  canWriteActa = false,
}: EmployeeProfileViewProps) {
  const { id } = useParams<{ id: string }>();
  const { data: employee, setData: setEmployee, isLoaded, error } = useResourceEdit<Employee>({
    endpoint: apiEndpoint,
    redirectHref: listPath,
  });

  const resourceHref = (kind: "laptops" | "phones" | "emails", resourceId: string) =>
    resourcesBasePath ? `${resourcesBasePath}/${kind}/${resourceId}` : null;

  if (!isLoaded) return <ResourceDetailSkeleton />;
  if (error || !employee) return <p className="text-destructive py-6 text-sm">{error ?? "No encontrado"}</p>;

  const laptops = employee.laptops ?? [];
  const phones = employee.phones ?? [];
  const emailAccounts = employee.emailAccounts ?? [];
  const hasLinks = laptops.length > 0 || phones.length > 0 || emailAccounts.length > 0;

  const assignedCount = laptops.length + phones.length + emailAccounts.length;

  return (
    <div className="min-w-0 space-y-4 sm:space-y-5">
      <ProfileHero
        backHref={listPath}
        backLabel="Volver a colaboradores"
        initials={initials(employee.name)}
        image={employee.image}
        title={employee.name}
        subtitle={employee.position}
        chips={
          <>
            {employee.department && <ProfileChip>{employee.department}</ProfileChip>}
            {employee.offboardedOn ? <ProfileChip tone="red">Dado de baja</ProfileChip> : <ProfileChip tone="green">Activo</ProfileChip>}
          </>
        }
        actions={
          <>
          {canChangeEmail && (
            <ChangeEmailButton
              employeeId={id}
              employeeName={employee.name}
              currentEmail={employee.email}
              onChanged={(email) => setEmployee((prev) => (prev ? { ...prev, email } : prev))}
            />
          )}
          {canWriteActa && !employee.offboardedOn && (
            <Button variant="outline" asChild>
              <Link href={`${listPath}/acta?employeeId=${id}`}>
                <FileText className="size-4" />
                Acta administrativa
              </Link>
            </Button>
          )}
          {/* Con la baja no hay contraseña que restablecer: se reactiva. */}
          {canResetPassword && !employee.offboardedOn && (
            <ResetPasswordButton employeeId={id} employeeName={employee.name} />
          )}
          {canOffboard && (
            <OffboardButton
              employeeId={id}
              employeeName={employee.name}
              state={employee}
              assigned={assignedSummary({ laptops: laptops.length, phones: phones.length, emails: emailAccounts.length })}
              onChanged={(next) => setEmployee((prev) => (prev ? { ...prev, ...next } : prev))}
            />
          )}
          {editPath && (
            <Button asChild>
              <Link href={editPath}>
                <Pencil className="size-4" />
                Editar
              </Link>
            </Button>
          )}
          </>
        }
        facts={
          <>
            <ProfileQuickFact icon={Mail} href={`mailto:${employee.email}`} isEmail>
              {employee.email}
            </ProfileQuickFact>
            {employee.phone && (
              <ProfileQuickFact icon={Phone} href={`tel:${employee.phone.replace(/[^\d+]/g, "")}`}>
                {formatPhone(employee.phone)}
              </ProfileQuickFact>
            )}
            {employee.address && <ProfileQuickFact icon={MapPin}>{employee.address}</ProfileQuickFact>}
          </>
        }
      />

      <OffboardBanner state={employee} />

      <ProfileStats>
        <ProfileStat
          label="Antigüedad"
          value={employee.hireDate ? ageFromDate(employee.hireDate) : "—"}
          hint={employee.hireDate ? `Ingresó el ${formatDate(employee.hireDate)}` : "Sin fecha de ingreso"}
        />
        <ProfileStat label="Laptops" value={laptops.length} hint="Asignadas" />
        <ProfileStat label="Celulares" value={phones.length} hint="Asignados" />
        <ProfileStat label="Correos" value={emailAccounts.length} hint="Cuentas asignadas" />
      </ProfileStats>

      <ProfileColumns
        side={
          <>
            <ProfileSection title="Datos personales">
              <ProfileField
                label="Fecha de nacimiento"
                value={employee.birthDate ? `${formatDate(employee.birthDate)} (${ageFromDate(employee.birthDate)})` : null}
              />
              <ProfileField label="Domicilio" value={employee.address} />
            </ProfileSection>
            <ProfileSection title="Datos laborales">
              <ProfileField label="Puesto" value={employee.position} />
              <ProfileField label="Departamento" value={employee.department} />
              <ProfileField label="Fecha de ingreso" value={employee.hireDate ? formatDate(employee.hireDate) : null} />
              <ProfileField label="NSS" value={employee.nss} copy={employee.nss} />
              <ProfileField label="RFC" value={employee.rfc} copy={employee.rfc} />
              <ProfileField label="CURP" value={employee.curp} copy={employee.curp} />
            </ProfileSection>
          </>
        }
        main={
          <>
      <ProfileSection title={`Recursos asignados (${assignedCount})`}>
        <div className="space-y-4">
          {!hasLinks && (
            <p className="text-muted-foreground rounded-lg border border-dashed p-4 text-center text-sm">
              Este colaborador no tiene laptops, celulares ni correos asignados. Asígnalos desde la
              ficha de cada equipo o correo.
            </p>
          )}
            {laptops.length > 0 && (
              <div className="space-y-2">
                <h4 className="flex items-center gap-2 text-sm font-medium">
                  <Laptop className="size-4" /> Laptops ({laptops.length})
                </h4>
                <div className="space-y-2">
                  {laptops.map((l) => (
                    <div key={l.id} className="rounded-lg border">
                      <ResourceCardHeader
                        name={l.name}
                        imageUrl={l.imageUrl}
                        href={resourceHref("laptops", l.id)}
                      />
                      <div className="grid grid-cols-1 gap-x-8 px-3 pb-3 sm:grid-cols-2 sm:px-4">
                        <InfoRow label="Código de equipo" value={l.equipmentCode} />
                        <InfoRow label="Tipo de equipo" value={l.equipmentType} />
                        <InfoRow label="Marca" value={l.brand} />
                        <InfoRow label="Modelo" value={l.model} />
                        <InfoRow label="Color" value={l.color} />
                        <InfoRow label="Número de serie" value={l.serialNumber} />
                        <SecretRow type="laptop" resourceId={l.id} hasPassword={l.hasPassword} />
                        <InfoRow label="Estado general" value={l.generalState} />
                        <InfoRow label="Accesorios" value={l.accessories} />
                        <InfoRow label="Software" value={l.software} />
                        <InfoRow label="Proveedor de mantenimiento" value={l.maintenanceProvider} />
                        <InfoRow
                          label="Correo vinculado"
                          value={
                            l.emailAccount ? (
                              resourcesBasePath ? (
                                <Link
                                  href={`${resourcesBasePath}/emails/${l.emailAccount.id}`}
                                  className="text-primary underline underline-offset-2 text-email"
                                >
                                  {l.emailAccount.email}
                                </Link>
                              ) : (
                                <span className="text-email">{l.emailAccount.email}</span>
                              )
                            ) : null
                          }
                        />
                        <InfoRow label="Observaciones" value={l.observations} />
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
            {phones.length > 0 && (
              <div className="space-y-2">
                <h4 className="flex items-center gap-2 text-sm font-medium">
                  <Smartphone className="size-4" /> Celulares ({phones.length})
                </h4>
                <div className="space-y-2">
                  {phones.map((p) => (
                    <div key={p.id} className="rounded-lg border">
                      <ResourceCardHeader
                        name={p.name}
                        imageUrl={p.imageUrl}
                        href={resourceHref("phones", p.id)}
                      />
                      <div className="grid grid-cols-1 gap-x-8 px-3 pb-3 sm:grid-cols-2 sm:px-4">
                        <InfoRow label="Código de equipo" value={p.equipmentCode} />
                        <InfoRow label="Número telefónico" value={formatPhone(p.phoneNumber)} />
                        <InfoRow label="IMEI" value={p.imei} />
                        <InfoRow label="Número de serie" value={p.serialNumber} />
                        <InfoRow label="Marca" value={p.brand} />
                        <InfoRow label="Modelo" value={p.model} />
                        <InfoRow label="Color" value={p.color} />
                        <SecretRow type="phone" resourceId={p.id} hasPassword={p.hasPassword} />
                        <InfoRow label="Proveedor de mantenimiento" value={p.maintenanceProvider} />
                        <InfoRow
                          label="Correo vinculado"
                          value={
                            p.emailAccount ? (
                              resourcesBasePath ? (
                                <Link
                                  href={`${resourcesBasePath}/emails/${p.emailAccount.id}`}
                                  className="text-primary underline underline-offset-2 text-email"
                                >
                                  {p.emailAccount.email}
                                </Link>
                              ) : (
                                <span className="text-email">{p.emailAccount.email}</span>
                              )
                            ) : null
                          }
                        />
                        <InfoRow label="Observaciones" value={p.observations} />
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
            {emailAccounts.length > 0 && (
              <div className="space-y-2">
                <h4 className="flex items-center gap-2 text-sm font-medium">
                  <Mail className="size-4" /> Correos ({emailAccounts.length})
                </h4>
                <div className="space-y-2">
                  {emailAccounts.map((ea) => (
                    <div key={ea.id} className="rounded-lg border">
                      <ResourceCardHeader
                        name={ea.email}
                        isEmail
                        imageUrl={null}
                        href={resourceHref("emails", ea.id)}
                      />
                      <div className="grid grid-cols-1 gap-x-8 px-3 pb-3 sm:grid-cols-2 sm:px-4">
                        <InfoRow label="Tipo" value={ea.type} />
                        <SecretRow type="email" resourceId={ea.id} hasPassword={ea.hasPassword} />
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
        </div>
      </ProfileSection>

      {/* RH: evaluaciones y actas (dirección y RH; el colaborador no las ve). */}
      {canWriteActa && id && <EmployeeHrCards employeeId={id} />}
          </>
        }
      />
    </div>
  );
}
