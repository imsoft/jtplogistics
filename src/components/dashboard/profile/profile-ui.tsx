/**
 * Piezas de los perfiles de solo consulta (transportista, colaborador,
 * cotización…): encabezado con identidad, resumen en números y datos con la
 * etiqueta arriba. Sin "use client": sirven en server y en client components.
 */
import * as React from "react";
import Link from "next/link";
import { ChevronLeft } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { CopyButton } from "./copy-button";

const CHIP_TONES = {
  primary: "bg-primary/10 text-primary",
  green: "bg-green-100 text-green-800",
  amber: "bg-amber-100 text-amber-800",
  red: "bg-red-100 text-red-800",
  gray: "bg-muted text-muted-foreground",
} as const;

/** Etiqueta de estado del encabezado. */
export function ProfileChip({ tone = "primary", children }: { tone?: keyof typeof CHIP_TONES; children: React.ReactNode }) {
  return <span className={cn("rounded-full px-3 py-1 text-xs font-bold whitespace-nowrap", CHIP_TONES[tone])}>{children}</span>;
}

/** Dato rápido bajo el encabezado (teléfono, correo, dirección) con su ícono. */
export function ProfileQuickFact({ icon: Icon, href, isEmail, children }: { icon: React.ElementType; href?: string; isEmail?: boolean; children: React.ReactNode }) {
  const body = (
    <>
      <Icon className="text-primary size-4 shrink-0" aria-hidden />
      <span className={cn("min-w-0 break-words", isEmail && "text-email")}>{children}</span>
    </>
  );
  const cls = "inline-flex min-w-0 items-center gap-2 text-sm font-medium text-foreground/80";
  return href ? (
    <a href={href} className={cn(cls, "hover:text-primary")}>
      {body}
    </a>
  ) : (
    <span className={cls}>{body}</span>
  );
}

/** Encabezado del perfil: iniciales, nombre, etiquetas, acciones y datos rápidos. */
export function ProfileHero({
  backHref,
  backLabel = "Volver",
  initials,
  image,
  icon: Icon,
  title,
  subtitle,
  chips,
  actions,
  facts,
}: {
  backHref: string;
  backLabel?: string;
  initials?: string;
  /** Ícono en lugar de iniciales (embarques, documentos). */
  icon?: React.ElementType;
  /** Foto o logotipo; sin ella se muestran las iniciales. */
  image?: string | null;
  title: React.ReactNode;
  subtitle?: React.ReactNode;
  chips?: React.ReactNode;
  actions?: React.ReactNode;
  facts?: React.ReactNode;
}) {
  return (
    <header className="bg-card overflow-hidden rounded-xl border">
      <div className="flex flex-wrap items-center gap-4 p-4 sm:gap-5 sm:p-6">
        <Button variant="ghost" size="icon" asChild className="-ml-2 shrink-0 self-start sm:self-center">
          <Link href={backHref} aria-label={backLabel}>
            <ChevronLeft className="size-4" />
          </Link>
        </Button>
        {image ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={image} alt="" className="size-16 shrink-0 rounded-2xl object-cover sm:size-[4.75rem]" />
        ) : (
          <div className="bg-primary text-primary-foreground flex size-16 shrink-0 items-center justify-center rounded-2xl text-xl font-bold sm:size-[4.75rem] sm:text-2xl">
            {Icon ? <Icon className="size-7 sm:size-8" aria-hidden /> : initials}
          </div>
        )}
        <div className="min-w-0 flex-[1_1_16rem] space-y-2">
          <h1 className="text-foreground text-xl leading-tight font-bold tracking-wide break-words sm:text-[1.75rem]">{title}</h1>
          {subtitle && <p className="text-muted-foreground text-sm font-medium break-words">{subtitle}</p>}
          {chips && <div className="flex flex-wrap gap-2">{chips}</div>}
        </div>
        {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
      </div>
      {facts && <div className="flex flex-wrap gap-x-8 gap-y-3 border-t px-4 py-3.5 sm:px-6">{facts}</div>}
    </header>
  );
}

/** Tarjeta de número del resumen. */
export function ProfileStat({ label, value, hint, extra, href }: { label: string; value: React.ReactNode; hint?: React.ReactNode; extra?: React.ReactNode; href?: string }) {
  const body = (
    <>
      <span className="text-muted-foreground text-[11px] font-semibold tracking-wider">{label}</span>
      <span className="flex flex-wrap items-center gap-2">
        <span className="text-foreground text-3xl leading-tight font-bold tabular-nums">{value}</span>
        {extra}
      </span>
      {hint && <span className="text-muted-foreground text-xs">{hint}</span>}
    </>
  );
  const cls = "bg-card flex min-w-0 flex-col gap-1.5 rounded-xl border p-5";
  return href ? (
    <Link href={href} className={cn(cls, "hover:border-primary/40 transition-colors")}>
      {body}
    </Link>
  ) : (
    <div className={cls}>{body}</div>
  );
}

/** Fila de tarjetas de número: 2 por renglón en teléfono, hasta 4 en escritorio. */
export function ProfileStats({ children }: { children: React.ReactNode }) {
  return (
    <section aria-label="Resumen" className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
      {children}
    </section>
  );
}

/** Tarjeta de sección con su título y, si aplica, algo a la derecha. */
export function ProfileSection({ title, aside, children, className, flush }: { title: React.ReactNode; aside?: React.ReactNode; children: React.ReactNode; className?: string; flush?: boolean }) {
  return (
    <section className={cn("bg-card min-w-0 rounded-xl border", className)}>
      <div className="flex flex-wrap items-center justify-between gap-2 px-4 pt-5 sm:px-6">
        <h2 className="text-foreground text-[13px] font-bold tracking-wider">{title}</h2>
        {aside}
      </div>
      <div className={flush ? "pt-4" : "space-y-4 px-4 pt-4 pb-5 sm:px-6"}>{children}</div>
    </section>
  );
}

/** Dato con la etiqueta arriba. Vacío se muestra como «Sin registrar». */
export function ProfileField({ label, value, copy, isEmail }: { label: string; value: React.ReactNode; copy?: string | null; isEmail?: boolean }) {
  const empty = value == null || value === "";
  return (
    <div className="min-w-0 space-y-1">
      <p className="text-muted-foreground text-[11px] font-semibold tracking-wider">{label}</p>
      <div className={cn("flex items-center gap-1 text-[15px] font-semibold break-words", empty && "text-muted-foreground font-normal", isEmail && "text-email text-sm break-all")}>
        <span className="min-w-0">{empty ? "Sin registrar" : value}</span>
        {copy && <CopyButton value={copy} label={label.toLowerCase()} />}
      </div>
    </div>
  );
}

/** Dos columnas: lo de uso diario a la izquierda, los datos de referencia a la derecha. */
export function ProfileColumns({ main, side }: { main: React.ReactNode; side: React.ReactNode }) {
  return (
    <div className="grid items-start gap-4 sm:gap-5 lg:grid-cols-[minmax(0,1fr)_22rem]">
      <div className="min-w-0 space-y-4 sm:space-y-5">{main}</div>
      <aside className="min-w-0 space-y-4 sm:space-y-5">{side}</aside>
    </div>
  );
}
