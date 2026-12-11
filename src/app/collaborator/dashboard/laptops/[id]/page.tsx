"use client";

import { useEffect, useState } from "react";
import { useParams, useSearchParams } from "next/navigation";
import Link from "next/link";
import { Laptop as LaptopIcon, Mail, Pencil, User } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ProfileChip, ProfileColumns, ProfileField, ProfileHero, ProfileQuickFact, ProfileSection } from "@/components/dashboard/profile/profile-ui";
import { SecretRow } from "@/components/dashboard/users/secret-row";
import { useCollaboratorPermissions } from "@/hooks/use-collaborator-permissions";
import type { Laptop } from "@/types/resources.types";
import { ResourceDetailSkeleton } from "@/components/ui/skeletons";

export default function CollaboratorLaptopProfilePage() {
  const params = useParams<{ id: string }>();
  const searchParams = useSearchParams();
  const { permissions } = useCollaboratorPermissions();
  const [laptop, setLaptop] = useState<Laptop | null>(null);
  const [isLoaded, setIsLoaded] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const laptopId = params.id;
  const employeeId = searchParams.get("employeeId");
  const backHref = employeeId
    ? `/collaborator/dashboard/employees/${employeeId}`
    : "/collaborator/dashboard/employees";

  useEffect(() => {
    const query = employeeId ? `?employeeId=${employeeId}` : "";
    fetch(`/api/collaborator/laptops/${laptopId}${query}`)
      .then(async (r) => {
        const body = await r.json();
        if (!r.ok) throw new Error(body?.error ?? "Error al cargar laptop");
        return body as Laptop;
      })
      .then((data) => {
        setLaptop(data);
        setIsLoaded(true);
      })
      .catch((e: Error) => {
        setError(e.message);
        setIsLoaded(true);
      });
  }, [employeeId, laptopId]);

  if (!isLoaded) return <ResourceDetailSkeleton />;
  if (error || !laptop) return <p className="text-destructive py-6 text-sm">{error ?? "No encontrado"}</p>;

  return (
    <div className="min-w-0 space-y-4 sm:space-y-5">
      <ProfileHero
        backHref={backHref}
        backLabel="Volver al colaborador"
        icon={LaptopIcon}
        title={laptop.name}
        subtitle={[laptop.brand, laptop.model].filter(Boolean).join(" · ") || undefined}
        chips={
          <>
            <ProfileChip>{laptop.equipmentType || "Laptop"}</ProfileChip>
            {laptop.assignedTo ? <ProfileChip tone="green">Asignada</ProfileChip> : <ProfileChip tone="gray">Sin asignar</ProfileChip>}
          </>
        }
        actions={
          permissions?.canUpdateLaptops ? (
            <Button asChild>
              <Link href={`/collaborator/dashboard/laptops/${laptopId}/edit`}>
                <Pencil className="size-4" />
                Editar
              </Link>
            </Button>
          ) : undefined
        }
        facts={
          laptop.assignedTo || laptop.emailAccount ? (
            <>
              {laptop.assignedTo && <ProfileQuickFact icon={User}>{laptop.assignedTo.name}</ProfileQuickFact>}
              {laptop.emailAccount && (
                <ProfileQuickFact icon={Mail} isEmail>
                  {laptop.emailAccount.email}
                </ProfileQuickFact>
              )}
            </>
          ) : undefined
        }
      />

      <ProfileColumns
        main={
          <>
            <ProfileSection title="Equipo">
              <div className="grid gap-4 sm:grid-cols-2">
                <ProfileField label="Nombre" value={laptop.name} />
                <ProfileField label="Tipo de equipo" value={laptop.equipmentType} />
                <ProfileField label="Marca" value={laptop.brand} />
                <ProfileField label="Modelo" value={laptop.model} />
                <ProfileField label="No. de serie" value={laptop.serialNumber} copy={laptop.serialNumber} />
                <ProfileField label="Estado general" value={laptop.generalState} />
              </div>
            </ProfileSection>
            <ProfileSection title="Accesorios y software">
              <ProfileField label="Accesorios" value={laptop.accessories ? <span className="font-medium whitespace-pre-wrap">{laptop.accessories}</span> : null} />
              <ProfileField label="Software" value={laptop.software ? <span className="font-medium whitespace-pre-wrap">{laptop.software}</span> : null} />
            </ProfileSection>
          </>
        }
        side={
          <>
            <ProfileSection title="Asignación">
              <ProfileField label="Asignado a" value={laptop.assignedTo?.name ?? null} />
              <ProfileField label="Cuenta de correo" value={laptop.emailAccount?.email ?? null} copy={laptop.emailAccount?.email} isEmail />
              <ProfileField label="Registro" value={new Date(laptop.createdAt).toLocaleDateString("es-MX", { year: "numeric", month: "short", day: "numeric" })} />
            </ProfileSection>
            <ProfileSection title="Acceso">
              <SecretRow type="laptop" resourceId={laptop.id} hasPassword={laptop.hasPassword} />
            </ProfileSection>
          </>
        }
      />
    </div>
  );
}
