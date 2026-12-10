"use client";

import { Suspense, useState } from "react";
import { AppSelect } from "@/components/ui/app-select";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { ArrowLeft, Plus } from "lucide-react";
import { toast } from "sonner";

export default function NewIncidentTypePage() {
  // useSearchParams pide un Suspense alrededor.
  return (
    <Suspense>
      <NewIncidentTypeForm />
    </Suspense>
  );
}

function NewIncidentTypeForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [name, setName] = useState("");
  // Viene en la liga desde el catálogo que estaba abierto.
  const [scope, setScope] = useState(searchParams.get("scope") === "financiera" ? "financiera" : "operativa");
  const [isCreating, setIsCreating] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setIsCreating(true);
    try {
      const res = await fetch("/api/admin/incident-types", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, scope }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error ?? "Error al crear.");
      }
      toast.success("Tipo de incidencia creado.");
      router.push(`/admin/dashboard/incident-types?scope=${scope}`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Error al crear.");
    } finally {
      setIsCreating(false);
    }
  }

  return (
    <div className="min-w-0 space-y-6">
      <div className="flex items-center gap-3">
        <Button variant="ghost" size="icon" asChild className="-ml-1">
          <Link href="/admin/dashboard/incident-types" aria-label="Volver">
            <ArrowLeft className="size-4" />
          </Link>
        </Button>
        <div>
          <h1 className="page-heading">Nuevo tipo de incidencia</h1>
          <p className="text-muted-foreground mt-0.5 text-xs sm:text-sm">
            El identificador interno se genera automáticamente a partir del nombre.
          </p>
        </div>
      </div>
      <Separator />
      <Card className="w-full">
        <CardHeader className="space-y-1">
          <CardTitle className="text-base sm:text-lg">Datos del tipo</CardTitle>
          <CardDescription className="text-xs sm:text-sm">
            Ingresa el nombre. El valor (slug) se asignará de forma automática.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="name">Nombre</Label>
              <Input
                id="name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                required
                disabled={isCreating}
                autoFocus
              />
            </div>
            <div className="space-y-2">
              <p className="text-sm font-medium">Catálogo</p>
              <AppSelect
                value={scope}
                onValueChange={setScope}
                options={[
                  { value: "operativa", label: "Operativa (embarques)" },
                  { value: "financiera", label: "Financiera (Finanzas)" },
                ]}
                className="w-full sm:w-72"
              />
              <p className="text-muted-foreground text-xs">Las operativas cuentan en la calificación del transportista; las financieras no.</p>
            </div>
            <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
              <Button variant="outline" asChild disabled={isCreating} className="w-full sm:w-auto">
                <Link href="/admin/dashboard/incident-types">Cancelar</Link>
              </Button>
              <Button type="submit" disabled={isCreating} className="gap-2 w-full sm:w-auto">
                <Plus className="size-4" />
                {isCreating ? "Creando…" : "Crear tipo"}
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
