"use client";

import { Info } from "lucide-react";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";

/**
 * Una "i" junto a un título o etiqueta que explica algo al pasar el mouse
 * (o al tocarla en celular). Para notas de ayuda que no deben ocupar espacio.
 */
export function InfoHint({ children, label = "Más información" }: { children: React.ReactNode; label?: string }) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <button type="button" aria-label={label} className="text-muted-foreground hover:text-foreground inline-flex align-middle transition-colors">
          <Info className="size-3.5" />
        </button>
      </TooltipTrigger>
      <TooltipContent side="top" className="max-w-72 text-xs normal-case">
        {children}
      </TooltipContent>
    </Tooltip>
  );
}
