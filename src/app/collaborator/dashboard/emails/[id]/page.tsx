"use client";

import { useEffect, useState } from "react";
import { useParams, useSearchParams } from "next/navigation";
import { Mail } from "lucide-react";
import { ProfileChip, ProfileColumns, ProfileField, ProfileHero, ProfileSection } from "@/components/dashboard/profile/profile-ui";
import { Badge } from "@/components/ui/badge";
import type { EmailAccount } from "@/types/resources.types";
import { ResourceDetailSkeleton } from "@/components/ui/skeletons";

const EMAIL_TYPE_LABELS: Record<string, string> = {
  administrative: "Administrativo / Qweb360",
  gmail: "Gmail",
  icloud: "iCloud",
  hotmail: "Hotmail",
  outlook: "Outlook",
  hosting: "Hosting",
  yahoo: "Yahoo",
};

function emailTypeLabel(type: string) {
  return EMAIL_TYPE_LABELS[type.toLowerCase()] ?? type;
}

export default function CollaboratorEmailProfilePage() {
  const params = useParams<{ id: string }>();
  const searchParams = useSearchParams();
  const [account, setAccount] = useState<EmailAccount | null>(null);
  const [isLoaded, setIsLoaded] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const accountId = params.id;
  const employeeId = searchParams.get("employeeId");
  const backHref = employeeId
    ? `/collaborator/dashboard/employees/${employeeId}`
    : "/collaborator/dashboard/employees";

  useEffect(() => {
    const query = employeeId ? `?employeeId=${employeeId}` : "";
    fetch(`/api/collaborator/emails/${accountId}${query}`)
      .then(async (r) => {
        const body = await r.json();
        if (!r.ok) throw new Error(body?.error ?? "Error al cargar correo");
        return body as EmailAccount;
      })
      .then((data) => {
        setAccount(data);
        setIsLoaded(true);
      })
      .catch((e: Error) => {
        setError(e.message);
        setIsLoaded(true);
      });
  }, [accountId, employeeId]);

  if (!isLoaded) return <ResourceDetailSkeleton />;
  if (error || !account) return <p className="text-destructive py-6 text-sm">{error ?? "No encontrado"}</p>;

  return (
    <div className="min-w-0 space-y-4 sm:space-y-5">
      <ProfileHero
        backHref={backHref}
        backLabel="Volver al colaborador"
        icon={Mail}
        title={<span className="text-email">{account.email}</span>}
        chips={
          <>
            <ProfileChip>{emailTypeLabel(account.type)}</ProfileChip>
            {account.assignees.length > 0 ? (
              <ProfileChip tone="green">{account.assignees.length === 1 ? "1 persona asignada" : `${account.assignees.length} personas asignadas`}</ProfileChip>
            ) : (
              <ProfileChip tone="gray">Sin asignar</ProfileChip>
            )}
          </>
        }
      />

      <ProfileColumns
        main={
          <ProfileSection title="Personas asignadas">
            {account.assignees.length > 0 ? (
              <div className="flex flex-wrap gap-2">
                {account.assignees.map((a) => (
                  <Badge key={a.id} variant="secondary" className="px-3 py-1 text-sm font-medium">
                    {a.name}
                  </Badge>
                ))}
              </div>
            ) : (
              <p className="text-muted-foreground rounded-lg border border-dashed p-4 text-center text-sm">Esta cuenta no está asignada a nadie.</p>
            )}
          </ProfileSection>
        }
        side={
          <ProfileSection title="Cuenta">
            <ProfileField label="Correo" value={account.email} copy={account.email} isEmail />
            <ProfileField label="Tipo" value={emailTypeLabel(account.type)} />
            <ProfileField label="Registro" value={new Date(account.createdAt).toLocaleDateString("es-MX", { year: "numeric", month: "short", day: "numeric" })} />
          </ProfileSection>
        }
      />
    </div>
  );
}
