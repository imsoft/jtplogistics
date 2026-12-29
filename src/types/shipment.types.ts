import type { CartaPorte } from "@/lib/carta-porte";

import type { ShipmentStatusValue } from "@/lib/shipment-statuses";

/** Ver src/lib/shipment-statuses.ts (nombres, colores y orden). */
export type ShipmentStatus = ShipmentStatusValue;

export interface Shipment {
  id: string;
  eco: string | null;
  client: string | null;
  origin: string | null;
  destination: string | null;
  product: string | null;
  pickupDate: string | null;
  deliveryDate: string | null;
  legalName: string | null;
  operatorName: string | null;
  truck: string | null;
  trailer: string | null;
  unit: string | null;
  phone: string | null;
  comments: string | null;
  originAddress?: string | null;
  /** Referencia del cliente (su pedido, orden u otro folio). */
  reference?: string | null;
  destinationAddress?: string | null;
  extraCosts?: { concept: string; sale: number | null; cost: number | null }[];
  /** Datos de la Carta Porte (ubicaciones, mercancías, autotransporte). */
  cartaPorte?: CartaPorte | null;
  incident: string | null;
  incidentType: string | null;
  incidentTypes: string[];
  status: ShipmentStatus;
  /** Tarifas en pesos. Ausentes si quien consulta no puede ver Finanzas. */
  sale?: number | null;
  cost?: number | null;
  /** Cómo terminó la entrega; se conserva al cerrar. */
  deliveryOutcome?: string | null;
  createdAt: string;
}

export interface ShipmentFormData {
  eco: string;
  client: string;
  origin: string;
  destination: string;
  product: string;
  pickupDate: string;
  deliveryDate: string;
  legalName: string;
  operatorName: string;
  truck: string;
  trailer: string;
  unit: string;
  phone: string;
  comments: string;
  originAddress: string;
  reference?: string;
  destinationAddress: string;
  incident: string;
  incidentType: string;
  /** Varios tipos; si viene, manda sobre incidentType. */
  incidentTypes?: string[];
  status: ShipmentStatus;
  /** Solo los manda quien puede capturar tarifas. */
  sale?: string;
  cost?: string;
  extraCosts?: { concept: string; sale: string; cost: string }[];
  cartaPorte?: CartaPorte;
}
