export interface Finance {
  id: string;
  eco: string | null;
  client: string | null;
  origin: string | null;
  destination: string | null;
  sale: number | null;
  product: string | null;
  pickupDate: string | null;
  deliveryDate: string | null;
  legalName: string | null;
  cost: number | null;
  operatorName: string | null;
  truck: string | null;
  trailer: string | null;
  unit: string | null;
  phone: string | null;
  comments: string | null;
  incident: string | null;
  incidentType: string | null;
  incidentTypes: string[];
  createdAt: string;
}

/** Fila de la tabla de finanzas: un embarque + tarifas del registro financiero si existe. `id` = id del embarque. */
export interface FinanceListRow extends Partial<FinanceRowExtras> {
  id: string;
  shipmentId: string;
  financeId: string | null;
  status: string;
  eco: string | null;
  client: string | null;
  origin: string | null;
  destination: string | null;
  sale: number | null;
  cost: number | null;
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
  incident: string | null;
  incidentType: string | null;
  incidentTypes: string[];
  createdAt: string;
}

/** Detalle en `/finances/[id]` donde `id` es el embarque. */
export type FinanceShipmentDetail = FinanceListRow;

/** Lo que trae cada fila además de lo de la tabla (lo usa la ficha). */
export interface FinanceRowExtras {
  /** Tarifas base, sin costos extra. */
  baseSale: number | null;
  baseCost: number | null;
  extraCosts: { concept: string; sale: number | null; cost: number | null }[];
  /** Incidencia financiera (aparte de la operativa): "si", "no" o null, y sus tipos. */
  financeIncident: string | null;
  financeIncidentTypes: string[];
  financeIncidentComments: string | null;
  /** Referencia del cliente (pedido, orden u otro folio). */
  reference: string | null;
  originAddress: string | null;
  destinationAddress: string | null;
  /** "YYYY-MM-DD" o null. */
  evidenceReceivedOn: string | null;
}

export interface FinanceFormData {
  eco: string;
  client: string;
  origin: string;
  destination: string;
  sale: string;
  product: string;
  pickupDate: string;
  deliveryDate: string;
  legalName: string;
  cost: string;
  operatorName: string;
  truck: string;
  trailer: string;
  unit: string;
  phone: string;
  comments: string;
  incident: string;
  incidentType: string;
}
