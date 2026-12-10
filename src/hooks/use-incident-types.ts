"use client";

import { useState, useEffect } from "react";
import { INCIDENT_TYPE_FALLBACK } from "@/lib/constants/incident-type";

/** Tipos del catálogo operativo (por omisión) o del financiero. */
export function useIncidentTypes(scope: "operativa" | "financiera" = "operativa") {
  const [incidentTypes, setIncidentTypes] = useState(INCIDENT_TYPE_FALLBACK);

  useEffect(() => {
    fetch(scope === "financiera" ? "/api/incident-types?scope=financiera" : "/api/incident-types")
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (Array.isArray(data) && data.length > 0) setIncidentTypes(data);
      })
      .catch(() => {});
  }, [scope]);

  return incidentTypes;
}
