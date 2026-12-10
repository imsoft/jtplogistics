/**
 * Cuándo un embarque queda de solo lectura. Puro, para probarlo y para que
 * pantalla y servidor apliquen exactamente la misma regla.
 *
 * Solo cerrado (decisión del cliente): pendiente, en ruta o marcado "sin
 * incidencias" se edita normal, sin pedir autorización. Para editar uno
 * cerrado, dirección lo desbloquea confirmando su correo.
 */

export type ShipmentLockReason = "closed" | null;

export function shipmentLockReason(s: { status?: string | null; incident?: string | null }): ShipmentLockReason {
  return s.status === "returned" ? "closed" : null;
}

export const LOCK_TEXT: Record<Exclude<ShipmentLockReason, null>, { title: string; body: string; button: string }> = {
  closed: {
    title: "Embarque cerrado",
    body: "Este embarque está cerrado. Escribe tu correo electrónico para verificar que quieres editarlo.",
    button: "Reabrir para editar",
  },
};

/**
 * Si un cambio que solo toca el estado se permite con este bloqueo. Cerrado,
 * no: hay que desbloquearlo primero. (Antes "sin incidencias" también
 * bloqueaba y dejaba cambiar solo el estado; ya no se bloquea.)
 */
export function statusChangeAllowed(lock: ShipmentLockReason, body: Record<string, unknown>): boolean {
  void body;
  return lock === null;
}

/**
 * Por qué no se puede eliminar un embarque (null = sí se puede). Abierto lo
 * elimina quien tenga permiso; cerrado, solo dirección y confirmando su
 * correo, igual que para desbloquearlo.
 */
export function shipmentDeleteBlock(
  s: { status?: string | null; incident?: string | null },
  who: { isAdmin: boolean; emailConfirmed: boolean }
): string | null {
  const lock = shipmentLockReason(s);
  if (!lock) return null;
  if (!who.isAdmin) return `${LOCK_TEXT[lock].title}: solo dirección puede eliminarlo.`;
  if (!who.emailConfirmed) return `${LOCK_TEXT[lock].title}: confirma tu correo para eliminarlo.`;
  return null;
}
