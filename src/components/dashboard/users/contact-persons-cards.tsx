"use client";

import { useState } from "react";
import { Phone, Mail } from "lucide-react";
import { ProfileSection } from "@/components/dashboard/profile/profile-ui";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { formatPhone } from "@/lib/utils";
// `groupContactsByPerson` y los tipos viven en "@/lib/contacts" (módulo sin
// "use client") para poder invocarse también desde server components.
import type { ContactPerson } from "@/lib/contacts";

/**
 * Personas de contacto: nombre, puesto y botones para llamar o escribir; al
 * hacer clic en la persona se abre un modal con todos sus teléfonos y correos.
 */
export function ContactPersonsCards({ persons }: { persons: ContactPerson[] }) {
  const [selected, setSelected] = useState<ContactPerson | null>(null);

  if (persons.length === 0) return null;

  return (
    <ProfileSection
      title="Contactos"
      aside={<span className="text-muted-foreground text-xs">{persons.length === 1 ? "1 persona" : `${persons.length} personas`}</span>}
    >
      <div className="grid gap-3 sm:grid-cols-2">
        {persons.map((p, i) => {
          const phone = p.contacts.find((c) => c.type === "phone");
          const email = p.contacts.find((c) => c.type === "email");
          const initials = (p.name || p.position || "?")
            .split(" ")
            .slice(0, 2)
            .map((w) => w[0])
            .join("");
          const linkClass =
            "text-primary hover:bg-hover inline-flex size-11 shrink-0 items-center justify-center rounded-lg border outline-none focus-visible:ring-2 focus-visible:ring-ring";
          return (
            <div key={i} className="flex min-w-0 items-center gap-2 rounded-xl border p-3">
              {/* Clic en la persona: todos sus teléfonos y correos. */}
              <button
                type="button"
                onClick={() => setSelected(p)}
                className="hover:bg-hover flex min-w-0 flex-1 items-center gap-3 rounded-lg p-1 text-left outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <span className="bg-primary/10 text-primary flex size-11 shrink-0 items-center justify-center rounded-full text-sm font-bold">{initials}</span>
                <span className="min-w-0">
                  {/* Sin nombre capturado, el puesto es el dato principal. */}
                  <span className="block truncate text-[15px] font-semibold">{p.name || p.position || "Sin nombre"}</span>
                  {p.name && <span className="text-muted-foreground block truncate text-xs">{p.position || "Sin puesto"}</span>}
                  {phone && <span className="text-muted-foreground block truncate text-xs">{formatPhone(phone.value)}</span>}
                </span>
              </button>
              {phone && (
                <a href={`tel:${phone.value.replace(/[^\d+]/g, "")}`} aria-label={`Llamar a ${p.name || p.position || "este contacto"}`} className={linkClass}>
                  <Phone className="size-4" aria-hidden />
                </a>
              )}
              {email && (
                <a href={`mailto:${email.value}`} aria-label={`Escribir a ${p.name || p.position || "este contacto"}`} className={linkClass}>
                  <Mail className="size-4" aria-hidden />
                </a>
              )}
            </div>
          );
        })}
      </div>

      <Dialog open={selected != null} onOpenChange={(open) => { if (!open) setSelected(null); }}>
        <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-md">
          {selected && (
            <>
              <DialogHeader>
                <DialogTitle>{selected.position || "Persona de contacto"}</DialogTitle>
                <DialogDescription>{selected.name || "Sin nombre registrado"}</DialogDescription>
              </DialogHeader>
              <div className="space-y-1">
                {selected.contacts.map((c) => (
                  <div
                    key={c.id}
                    className="flex flex-col gap-0.5 border-b py-3 last:border-0 sm:grid sm:grid-cols-[140px_1fr] sm:gap-2"
                  >
                    <span className="text-muted-foreground flex items-center gap-1.5 text-sm">
                      {c.type === "phone" ? <Phone className="size-3.5" /> : <Mail className="size-3.5" />}
                      {c.label ?? (c.type === "phone" ? "Teléfono" : "Correo")}
                    </span>
                    <span className={`text-sm font-medium break-all${c.type === "email" ? " text-email" : ""}`}>
                      {c.type === "phone" ? formatPhone(c.value) : c.value}
                    </span>
                  </div>
                ))}
                {selected.contacts.length === 0 && (
                  <p className="text-muted-foreground text-sm">Sin teléfonos ni correos.</p>
                )}
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>
    </ProfileSection>
  );
}
