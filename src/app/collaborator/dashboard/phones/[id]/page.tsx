"use client";

import { useEffect, useState } from "react";
import { useParams, useSearchParams } from "next/navigation";
import Link from "next/link";
import { Mail, Pencil, Smartphone, User } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ProfileChip, ProfileColumns, ProfileField, ProfileHero, ProfileQuickFact, ProfileSection } from "@/components/dashboard/profile/profile-ui";
import { SecretRow } from "@/components/dashboard/users/secret-row";
import { useCollaboratorPermissions } from "@/hooks/use-collaborator-permissions";
import { formatPhone, formatIMEI } from "@/lib/utils";
import type { PhoneDevice } from "@/types/resources.types";
import { ResourceDetailSkeleton } from "@/components/ui/skeletons";

export default function CollaboratorPhoneProfilePage() {
  const params = useParams<{ id: string }>();
  const searchParams = useSearchParams();
  const { permissions } = useCollaboratorPermissions();
  const [phone, setPhone] = useState<PhoneDevice | null>(null);
  const [isLoaded, setIsLoaded] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const phoneId = params.id;
  const employeeId = searchParams.get("employeeId");
  const backHref = employeeId
    ? `/collaborator/dashboard/employees/${employeeId}`
    : "/collaborator/dashboard/employees";

  useEffect(() => {
    const query = employeeId ? `?employeeId=${employeeId}` : "";
    fetch(`/api/collaborator/phones/${phoneId}${query}`)
      .then(async (r) => {
        const body = await r.json();
        if (!r.ok) {
          throw new Error(body?.error ?? "Error al cargar celular");
        }
        return body as PhoneDevice;
      })
      .then((data) => {
        setPhone(data);
        setIsLoaded(true);
      })
      .catch((e: Error) => {
        setError(e.message);
        setIsLoaded(true);
      });
  }, [employeeId, phoneId]);

  if (!isLoaded) return <ResourceDetailSkeleton />;
  if (error || !phone) return <p className="text-destructive py-6 text-sm">{error ?? "No encontrado"}</p>;

  return (
    <div className="min-w-0 space-y-4 sm:space-y-5">
      <ProfileHero
        backHref={backHref}
        backLabel="Volver al colaborador"
        icon={Smartphone}
        title={phone.name}
        subtitle={phone.phoneNumber ? formatPhone(phone.phoneNumber) : undefined}
        chips={
          <>
            <ProfileChip>Celular</ProfileChip>
            {phone.assignedTo ? <ProfileChip tone="green">Asignado</ProfileChip> : <ProfileChip tone="gray">Sin asignar</ProfileChip>}
          </>
        }
        actions={
          permissions?.canUpdatePhones ? (
            <Button asChild>
              <Link href={`/collaborator/dashboard/phones/${phoneId}/edit`}>
                <Pencil className="size-4" />
                Editar
              </Link>
            </Button>
          ) : undefined
        }
        facts={
          phone.assignedTo || phone.emailAccount ? (
            <>
              {phone.assignedTo && <ProfileQuickFact icon={User}>{phone.assignedTo.name}</ProfileQuickFact>}
              {phone.emailAccount && (
                <ProfileQuickFact icon={Mail} isEmail>
                  {phone.emailAccount.email}
                </ProfileQuickFact>
              )}
            </>
          ) : undefined
        }
      />

      <ProfileColumns
        main={
          <ProfileSection title="Equipo">
            <div className="grid gap-4 sm:grid-cols-2">
              <ProfileField label="Nombre" value={phone.name} />
              <ProfileField label="Número" value={phone.phoneNumber ? formatPhone(phone.phoneNumber) : null} copy={phone.phoneNumber} />
              <ProfileField label="IMEI" value={phone.imei ? formatIMEI(phone.imei) : null} copy={phone.imei} />
              <ProfileField label="Registro" value={new Date(phone.createdAt).toLocaleDateString("es-MX", { year: "numeric", month: "short", day: "numeric" })} />
            </div>
          </ProfileSection>
        }
        side={
          <>
            <ProfileSection title="Asignación">
              <ProfileField label="Asignado a" value={phone.assignedTo?.name ?? null} />
              <ProfileField label="Cuenta de correo" value={phone.emailAccount?.email ?? null} copy={phone.emailAccount?.email} isEmail />
            </ProfileSection>
            <ProfileSection title="Acceso">
              <SecretRow type="phone" resourceId={phone.id} hasPassword={phone.hasPassword} />
            </ProfileSection>
          </>
        }
      />
    </div>
  );
}
