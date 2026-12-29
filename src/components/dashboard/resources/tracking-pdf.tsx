import { Document, Font, Image, Page, StyleSheet, Text, View } from "@react-pdf/renderer";
import { BRAND as COLORS } from "@/lib/email-layout";
import type { TrackingCard } from "@/lib/shipment-tracking";

// Sin cortar palabras con guion.
Font.registerHyphenationCallback((word) => [word]);

const s = StyleSheet.create({
  page: { paddingTop: 24, paddingBottom: 44, paddingHorizontal: 32, fontFamily: "Helvetica", fontSize: 8.5, color: COLORS.text, textTransform: "uppercase" },
  bar: { position: "absolute", top: 0, left: 0, right: 0, height: 6, backgroundColor: COLORS.blue },
  header: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: 10 },
  // Logo cuadrado con aire: grande y recortado con márgenes negativos.
  logo: { width: 140, height: 140, objectFit: "contain", marginTop: -36, marginBottom: -36, marginLeft: -10 },
  headRight: { alignItems: "flex-end" },
  title: { fontSize: 16, fontFamily: "Helvetica-Bold", color: COLORS.blue },
  muted: { fontSize: 8.5, color: COLORS.muted, marginTop: 3 },
  table: { borderWidth: 0.6, borderColor: COLORS.border, borderRadius: 4 },
  th: { flexDirection: "row", backgroundColor: COLORS.blue, paddingVertical: 6, paddingHorizontal: 6 },
  thText: { fontSize: 7.5, fontFamily: "Helvetica-Bold", color: "#FFFFFF", paddingRight: 4 },
  tr: { flexDirection: "row", alignItems: "center", paddingVertical: 6, paddingHorizontal: 6, borderTopWidth: 0.5, borderTopColor: COLORS.border },
  alt: { backgroundColor: COLORS.background },
  cell: { paddingRight: 4 },
  bold: { fontFamily: "Helvetica-Bold" },
  sub: { fontSize: 7.5, color: COLORS.muted, marginTop: 1 },
  status: { borderRadius: 3, paddingVertical: 3, paddingHorizontal: 4, color: "#FFFFFF", fontFamily: "Helvetica-Bold", fontSize: 7.5, textAlign: "center" },
  footer: { position: "absolute", bottom: 16, left: 32, right: 32, borderTopWidth: 0.5, borderTopColor: COLORS.border, paddingTop: 5, flexDirection: "row", justifyContent: "space-between", fontSize: 7.5, color: COLORS.muted },
});

// Porcentajes del ancho de la tabla.
const W = { eco: "9%", client: "13%", route: "20%", final: "14%", ref: "9%", pickup: "8%", delivery: "9%", operator: "10%", status: "8%" } as const;

/** Seguimiento de varios embarques en una hoja horizontal: una fila por embarque. */
export function TrackingPdf({ cards, logoUrl }: { cards: TrackingCard[]; logoUrl: string }) {
  const today = new Intl.DateTimeFormat("es-MX", { day: "numeric", month: "long", year: "numeric", timeZone: "America/Mexico_City" }).format(new Date());
  const head = (label: string, width: string) => <Text style={[s.thText, { width }]}>{label}</Text>;
  return (
    <Document title="Seguimiento JTP">
      <Page size="LETTER" orientation="landscape" style={s.page}>
        <View style={s.bar} fixed />
        <View style={s.header}>
          {/* eslint-disable-next-line jsx-a11y/alt-text -- react-pdf no usa alt */}
          <Image src={logoUrl} style={s.logo} />
          <View style={s.headRight}>
            <Text style={s.title}>Seguimiento JTP</Text>
            <Text style={s.muted}>
              {cards.length} {cards.length === 1 ? "embarque" : "embarques"} · {today}
            </Text>
          </View>
        </View>

        <View style={s.table}>
          <View style={s.th} fixed>
            {head("ECO", W.eco)}
            {head("Cliente", W.client)}
            {head("Origen y destino", W.route)}
            {head("Destino final", W.final)}
            {head("Referencia", W.ref)}
            {head("Carga", W.pickup)}
            {head("Entrega", W.delivery)}
            {head("Operador", W.operator)}
            {head("Estatus", W.status)}
          </View>
          {cards.map((c, i) => (
            <View key={i} style={[s.tr, i % 2 === 1 ? s.alt : {}]} wrap={false}>
              <Text style={[s.cell, s.bold, { width: W.eco, color: COLORS.blue }]}>{c.eco}</Text>
              <Text style={[s.cell, { width: W.client }]}>{c.client}</Text>
              <View style={[s.cell, { width: W.route }]}>
                <Text style={s.bold}>{c.origin}</Text>
                <Text style={s.sub}>a {c.destination}</Text>
              </View>
              <Text style={[s.cell, { width: W.final }]}>{c.finalDestination}</Text>
              <Text style={[s.cell, { width: W.ref }]}>{c.reference}</Text>
              <Text style={[s.cell, { width: W.pickup }]}>{c.pickupDate}</Text>
              <View style={[s.cell, { width: W.delivery }]}>
                <Text>{c.deliveryDate}</Text>
                {c.deliveryTime !== "—" && <Text style={s.sub}>{c.deliveryTime}</Text>}
              </View>
              <Text style={[s.cell, { width: W.operator }]}>{c.operator}</Text>
              <View style={{ width: W.status }}>
                <Text style={[s.status, { backgroundColor: c.status.bg }]}>{c.status.label}</Text>
              </View>
            </View>
          ))}
        </View>

        <View style={s.footer} fixed>
          <Text>JTP Logistics · El mejor socio comercial</Text>
          <Text>jtp.com.mx</Text>
        </View>
      </Page>
    </Document>
  );
}
