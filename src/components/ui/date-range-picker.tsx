"use client";

import * as React from "react";
import { CalendarIcon, X } from "lucide-react";
import { es } from "react-day-picker/locale";
import { Button } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { formatDateValue, parseDateValue } from "@/components/ui/date-picker";
import { cn } from "@/lib/utils";

const fmt = (d: Date, withYear: boolean) =>
  new Intl.DateTimeFormat("es-MX", { day: "numeric", month: "short", ...(withYear ? { year: "numeric" } : {}) }).format(d);

/** "14 nov – 20 nov 2026"; un solo día, "14 nov 2026"; solo un extremo, "Desde 14 nov 2026". */
function rangeLabel(from?: Date, to?: Date): string | null {
  if (from && to) {
    if (from.getTime() === to.getTime()) return fmt(from, true);
    return `${fmt(from, from.getFullYear() !== to.getFullYear())} – ${fmt(to, true)}`;
  }
  if (from) return `Desde ${fmt(from, true)}`;
  if (to) return `Hasta ${fmt(to, true)}`;
  return null;
}

export interface DateRangePickerProps {
  id?: string;
  /** "YYYY-MM-DD" o cadena vacía. */
  from: string;
  to: string;
  onChange: (from: string, to: string) => void;
  className?: string;
  emptyLabel?: string;
}

/**
 * Un solo calendario para elegir un rango: el primer clic marca el inicio y el
 * segundo el fin (en cualquier orden). Un mismo día dos veces = ese día.
 */
export function DateRangePicker({ id, from, to, onChange, className, emptyLabel = "Elegir fechas" }: DateRangePickerProps) {
  const [open, setOpen] = React.useState(false);
  /** Inicio elegido mientras falta el segundo clic. */
  const [start, setStart] = React.useState<Date | null>(null);
  const fromDate = parseDateValue(from);
  const toDate = parseDateValue(to);
  const label = rangeLabel(fromDate, toDate);
  const currentYear = new Date().getFullYear();

  function onDayClick(day: Date) {
    if (!start) {
      setStart(day);
      return;
    }
    const [a, b] = start <= day ? [start, day] : [day, start];
    onChange(formatDateValue(a), formatDateValue(b));
    setStart(null);
    setOpen(false);
  }

  const selected = start ? { from: start, to: undefined } : fromDate || toDate ? { from: fromDate, to: toDate } : undefined;

  return (
    <Popover
      open={open}
      onOpenChange={(o) => {
        setOpen(o);
        if (!o) setStart(null);
      }}
    >
      <PopoverTrigger asChild>
        <Button
          id={id}
          type="button"
          variant="outline"
          className={cn("w-full justify-start gap-2 font-normal tracking-normal", !label && "text-muted-foreground", className)}
        >
          <CalendarIcon className="size-4 shrink-0 opacity-60" />
          <span className="truncate">{label ?? emptyLabel}</span>
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-auto p-0" align="start">
        <Calendar
          mode="range"
          selected={selected}
          onSelect={(_range, day) => onDayClick(day)}
          // Sin fechas: el mes pasado y el actual, que es lo que más se filtra.
          defaultMonth={fromDate ?? toDate ?? new Date(new Date().getFullYear(), new Date().getMonth() - 1, 1)}
          numberOfMonths={2}
          captionLayout="dropdown"
          startMonth={new Date(currentYear - 10, 0)}
          endMonth={new Date(currentYear + 2, 11)}
          locale={es}
          autoFocus
        />
        <div className="flex items-center justify-between gap-3 border-t px-3 py-2">
          <p className="text-muted-foreground text-xs">{start ? "Ahora elige la fecha final." : "Elige la fecha inicial y luego la final."}</p>
          {(label || start) && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => {
                setStart(null);
                onChange("", "");
                setOpen(false);
              }}
            >
              <X className="size-3.5" />
              Limpiar
            </Button>
          )}
        </div>
      </PopoverContent>
    </Popover>
  );
}
