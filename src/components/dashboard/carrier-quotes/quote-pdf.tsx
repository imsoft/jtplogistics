"use client";

import { Document, Page, Text, View, Image, StyleSheet } from "@react-pdf/renderer";
import { BRAND as COLORS } from "@/lib/email-layout";
import type { QuoteData } from "@/types/carrier-quote.types";
import { renderLexicalContent } from "@/lib/utils/lexical-to-pdf";
import { pdfSentence, pdfTitle, pdfUpper } from "@/lib/pdf-text-case";

// Los mismos colores de la plataforma y de los correos.
const BRAND = COLORS.blue;
const BRAND_LIGHT = COLORS.background; // renglones alternos
const WHITE = "#FFFFFF";
const TEXT = COLORS.text;
const MUTED = COLORS.muted;
const LINE = COLORS.border;

const s = StyleSheet.create({
  page: { fontFamily: "Helvetica", fontSize: 8, color: TEXT, paddingTop: 18, paddingBottom: 30, paddingHorizontal: 36, textTransform: "uppercase" },
  // ── Header ──
  header: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: 2, paddingBottom: 0 },
  // El PNG del logo es cuadrado (3200x3200): con una caja apaisada, objectFit
  // "contain" lo encogía a la altura y dejaba el ancho vacío.
  logo: { width: 106, height: 106, objectFit: "contain" },
  headerDate: { fontSize: 8, color: MUTED, fontFamily: "Helvetica", textAlign: "right" },
  headerDateBlock: { alignItems: "flex-end", gap: 2 },
  // ── Page 1 title ──
  titleWrapper: { borderBottomWidth: 1, borderColor: BRAND, paddingVertical: 4, marginBottom: 6 },
  titleText: { color: BRAND, fontSize: 12, fontFamily: "Helvetica-Bold", textAlign: "center" },
  // ── Company info ──
  companyRow: { flexDirection: "row", marginBottom: 3 },
  companyLabel: { fontFamily: "Helvetica-Bold", fontSize: 9, width: 60 },
  companyValue: { fontSize: 9 },
  // ── Quote number ──
  quoteNumWrapper: { borderBottomWidth: 0.8, borderColor: BRAND, paddingVertical: 5, marginBottom: 0 },
  quoteNumText: { color: BRAND, fontSize: 10, fontFamily: "Helvetica-Bold", letterSpacing: 0.5, textAlign: "center" },
  // ── Table ──
  table: { marginBottom: 10 },
  tableHead: { flexDirection: "row", borderBottomWidth: 1.2, borderBottomColor: BRAND },
  tableHeadCell: { color: BRAND, fontFamily: "Helvetica-Bold", fontSize: 8, paddingVertical: 5, paddingHorizontal: 10, flex: 1, letterSpacing: 0.4 },
  tableHeadCellLast: { color: BRAND, fontFamily: "Helvetica-Bold", fontSize: 8, paddingVertical: 5, paddingHorizontal: 10, flex: 1.5, letterSpacing: 0.4 },
  tableRow: { flexDirection: "row", borderBottomWidth: 0.5, borderBottomColor: LINE },
  tableCell: { fontSize: 8.5, paddingVertical: 3, paddingHorizontal: 10, flex: 1, color: TEXT },
  tableCellLast: { fontSize: 8.5, paddingVertical: 3, paddingHorizontal: 10, flex: 1.5, color: TEXT },
  // ── Terms / misc ──
  termsTitle: { fontFamily: "Helvetica-Bold", fontSize: 10, textAlign: "center", textDecoration: "underline", marginBottom: 4, marginTop: 4 },
  validity: { fontFamily: "Helvetica-Bold", fontSize: 8, textAlign: "center", textDecoration: "underline", marginTop: 5, marginBottom: 4 },
  // ── Signatures ──
  sigBlock: { flexDirection: "row", justifyContent: "space-between", marginTop: 18, paddingTop: 0 },
  sigColumn: { width: "45%" },
  sigLabel: { fontFamily: "Helvetica-Bold", fontSize: 9, marginBottom: 6, textAlign: "center" },
  /**
   * El hueco donde se firma a mano. Sin esta altura la raya quedaba pegada al
   * rótulo y no cabía una firma: hay que imprimirla, firmarla y escanearla.
   */
  sigSpace: { height: 60 },
  sigLine: { borderBottomWidth: 0.8, borderBottomColor: TEXT, marginBottom: 4 },
  sigName: { fontFamily: "Helvetica-Bold", fontSize: 8, textAlign: "center" },
  // ── Page title (pages 2-4) ──
  pageTitle: { fontFamily: "Helvetica-Bold", fontSize: 10, textAlign: "center", marginBottom: 12, letterSpacing: 1 },
  // ── Footer ──
  footer: { position: "absolute", bottom: 20, left: 36, right: 36, borderTopWidth: 0.5, borderTopColor: LINE, paddingTop: 6 },
  footerText: { fontSize: 8, color: MUTED, textAlign: "center", fontFamily: "Helvetica" },
});

const lexStyles = {
  body: { fontSize: 7, color: TEXT, fontFamily: "Helvetica" },
  bold: { fontFamily: "Helvetica-Bold" },
  italic: { fontFamily: "Helvetica-Oblique" },
  heading: { fontSize: 9 },
  bulletRow: { flexDirection: "row" as const, marginBottom: 1 },
  bulletDot: { fontSize: 7, marginRight: 4, width: 10, fontFamily: "Helvetica" },
};

function formatDateEs(date: Date): string {
  const days = ["Domingo","Lunes","Martes","Miércoles","Jueves","Viernes","Sábado"];
  const months = ["enero","febrero","marzo","abril","mayo","junio","julio","agosto","septiembre","octubre","noviembre","diciembre"];
  return `${days[date.getDay()]} ${date.getDate()} de ${months[date.getMonth()]} del ${date.getFullYear()}`;
}

/** Dónde se emite: va en su propio renglón para que la esquina no se corte a media frase. */
const ISSUED_AT = "Guadalajara, Jalisco";

/** Hay texto en ese apartado (el internacional no trae aviso de privacidad ni límites). */
function hasContent(json: string | undefined): boolean {
  if (!json?.trim()) return false;
  try {
    const root = (JSON.parse(json) as { root?: { children?: unknown[] } }).root;
    return (root?.children?.length ?? 0) > 0;
  } catch {
    return false;
  }
}

/** Monto con formato; en el internacional se dice la moneda (4,666.70 USD). */
function money(cost: number, currency?: string): string {
  const n = "$" + Number(cost).toLocaleString("es-MX", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return currency ? n + " " + currency : n;
}

function formatValidUntilEs(iso: string): string {
  const [y, m, d] = iso.split("-").map(Number);
  const months = ["enero","febrero","marzo","abril","mayo","junio","julio","agosto","septiembre","octubre","noviembre","diciembre"];
  return `Vigencia al ${d} de ${months[m - 1]} del ${y}`;
}

function PageHeader({ logoUrl, date }: { logoUrl: string; date: string }) {
  return (
    <View style={s.header} fixed>
      {/* eslint-disable-next-line jsx-a11y/alt-text -- react-pdf no tiene alt */}
      <Image src={logoUrl} style={s.logo} />
      <View style={s.headerDateBlock}>
        <Text style={s.headerDate}>{date}</Text>
        <Text style={s.headerDate}>{ISSUED_AT}</Text>
      </View>
    </View>
  );
}

function PageFooter() {
  return (
    <View style={s.footer} fixed>
      <Text style={s.footerText}>jtp.com.mx</Text>
    </View>
  );
}

/**
 * Zona de firmas. A la izquierda firma JTP: el nombre y el puesto son SIEMPRE
 * los de quien creó la cotización, nunca se rellenan con los de otra persona.
 * A la derecha firma el cliente, con el nombre del contacto de la cotización.
 */
function Signatures({
  creatorName,
  creatorPosition,
  contactName,
  acceptLabel = "Aceptamos cotización",
}: {
  creatorName?: string;
  creatorPosition?: string;
  contactName?: string;
  acceptLabel?: string;
}) {
  return (
    // Las firmas viajan juntas: sin esto las líneas se quedan en una página
    // y los nombres saltan a la siguiente.
    <View wrap={false}>
      <View style={s.sigBlock}>
        <View style={s.sigColumn}>
          <Text style={s.sigLabel}>Atentamente</Text>
          <View style={s.sigSpace} />
          <View style={s.sigLine} />
          {creatorName ? (
            <Text style={s.sigName}>{pdfUpper(creatorName)}</Text>
          ) : null}
          {creatorPosition ? (
            <Text style={{ fontSize: 8, color: MUTED, textAlign: "center" }}>
              {/* El puesto se captura como sea; en la firma va en formato oración.
                  Se transforma en JS porque react-pdf no aplica text-transform. */}
              {pdfSentence(creatorPosition)}
            </Text>
          ) : null}
        </View>
        <View style={s.sigColumn}>
          <Text style={s.sigLabel}>{acceptLabel}</Text>
          <View style={s.sigSpace} />
          <View style={s.sigLine} />
          {contactName ? <Text style={s.sigName}>{pdfUpper(contactName)}</Text> : null}
        </View>
      </View>
    </View>
  );
}

export interface QuoteTermsJson {
  bulletsJson: string;
  contractJson: string;
  privacyJson: string;
  limitsJson: string;
}

interface Props {
  data: QuoteData;
  logoUrl: string;
  termsJson: QuoteTermsJson;
  /** Nombre de quien creó la cotización (aparece en la zona de firmas). */
  creatorName?: string;
  /** Puesto de quien creó la cotización (aparece bajo su nombre). */
  creatorPosition?: string;
  /** El internacional dice la moneda, lleva código postal y sus propios textos. */
  international?: boolean;
  /** Mismo formato para otros documentos (el tarifario del cliente): título, renglón del número y vigencia. */
  documentTitle?: string;
  numberText?: string;
  validityText?: string;
  /** Rótulo de la firma del cliente ("Aceptamos tarifario"). */
  acceptLabel?: string;
}

export function QuotePdf({ data, logoUrl, termsJson, creatorName, creatorPosition, international = false, documentTitle, numberText, validityText, acceptLabel }: Props) {
  const today = new Date();
  const dateStr = formatDateEs(today);
  const rowBg = (i: number) => (i % 2 === 0 ? BRAND_LIGHT : WHITE);

  return (
    <Document title={documentTitle ? `${documentTitle}-${data.quoteNumber}` : `Cotizacion-${data.quoteNumber}`}>
      {/* ── Página 1: Cotización ── */}
      <Page size="LETTER" style={s.page}>
        <PageHeader logoUrl={logoUrl} date={dateStr} />
        <PageFooter />
        <View style={s.titleWrapper}>
          <Text style={s.titleText}>{documentTitle ?? (international ? "Propuesta de servicio internacional" : "Propuesta de servicio Nacional / Internacional")}</Text>
        </View>
        <View style={[s.companyRow, { marginBottom: 2 }]}>
          <Text style={s.companyLabel}>Compañía:</Text>
          <Text style={s.companyValue}>{pdfUpper(data.company)}</Text>
        </View>
        <View style={[s.companyRow, { marginBottom: 2 }]}>
          <Text style={s.companyLabel}>Contacto:</Text>
          {/* Compañía, contacto, lugares y firmas pasan por pdfTitle/pdfSentence:
              la plataforma enseña todo en mayúsculas al capturar y nadie ve
              cómo se guarda. Lo que ya viene bien escrito se respeta. */}
          <Text style={s.companyValue}>{pdfTitle(data.contact)}</Text>
        </View>
        {data.phone ? (
          <View style={[s.companyRow, { marginBottom: 2 }]}>
            <Text style={s.companyLabel}>Teléfono:</Text>
            <Text style={s.companyValue}>{data.phone}</Text>
          </View>
        ) : null}
        {data.email ? (
          <View style={[s.companyRow, { marginBottom: 10 }]}>
            <Text style={s.companyLabel}>Correo:</Text>
            <Text style={s.companyValue}>{data.email}</Text>
          </View>
        ) : (
          <View style={{ marginBottom: 10 }} />
        )}
        <View style={s.quoteNumWrapper}>
          <Text style={s.quoteNumText}>{numberText ?? `No. de cotización ${data.quoteNumber}`}</Text>
        </View>
        <View style={s.table}>
          <View style={s.tableHead}>
            <Text style={s.tableHeadCell}>Origen</Text>
            <Text style={s.tableHeadCell}>Destino</Text>
            <Text style={s.tableHeadCell}>Estado</Text>
            {international && <Text style={s.tableHeadCell}>C.P.</Text>}
            <Text style={s.tableHeadCell}>Costo</Text>
            <Text style={s.tableHeadCellLast}>Unidad</Text>
          </View>
          {data.rows.map((row, i) => (
            <View key={i} wrap={false} style={[s.tableRow, { backgroundColor: rowBg(i) }]}>
              <Text style={s.tableCell}>{pdfTitle(row.origin)}{international && row.originZip ? " " + row.originZip : ""}</Text>
              <Text style={s.tableCell}>{pdfTitle(row.destination)}</Text>
              <Text style={s.tableCell}>{pdfTitle(row.destinationState)}</Text>
              {international && <Text style={s.tableCell}>{row.destinationZip || "—"}</Text>}
              <Text style={s.tableCell}>{money(row.cost, international ? row.currency ?? "USD" : undefined)}</Text>
              <Text style={s.tableCellLast}>{pdfSentence(row.unitLabel)}</Text>
            </View>
          ))}
        </View>
        <Text style={s.termsTitle}>Términos y condiciones</Text>
        {/* Las viñetas fluyen y se reparten entre páginas si hace falta: si se
            agrupan con las firmas, una tabla larga manda todo el bloque a la
            hoja siguiente y deja la primera a medias. */}
        {renderLexicalContent(termsJson.bulletsJson, lexStyles, { sentenceCase: true })}
        <Text style={s.validity}>{validityText ?? formatValidUntilEs(data.validUntil)}</Text>
        <Signatures
          creatorName={creatorName}
          creatorPosition={creatorPosition}
          contactName={data.contact}
          acceptLabel={acceptLabel}
        />
      </Page>

      {/* ── Página 2: Términos del contrato (en el internacional, notas y restricciones) ── */}
      {hasContent(termsJson.contractJson) && (
      <Page size="LETTER" style={s.page}>
        <PageHeader logoUrl={logoUrl} date={dateStr} />
        <PageFooter />
        <Text style={s.pageTitle}>{international ? "Notas y restricciones" : "Términos insertos en el contrato"}</Text>
        {renderLexicalContent(termsJson.contractJson, lexStyles, { sentenceCase: true })}
        <Signatures
          creatorName={creatorName}
          creatorPosition={creatorPosition}
          contactName={data.contact}
          acceptLabel={acceptLabel}
        />
      </Page>

      )}

      {/* ── Página 3: Aviso de privacidad ── */}
      {hasContent(termsJson.privacyJson) && (
      <Page size="LETTER" style={s.page}>
        <PageHeader logoUrl={logoUrl} date={dateStr} />
        <PageFooter />
        <Text style={s.pageTitle}>Aviso de privacidad</Text>
        {renderLexicalContent(termsJson.privacyJson, lexStyles, { sentenceCase: true })}
        <Signatures
          creatorName={creatorName}
          creatorPosition={creatorPosition}
          contactName={data.contact}
          acceptLabel={acceptLabel}
        />
      </Page>

      )}

      {/* ── Página 4: Límites de responsabilidad ── */}
      {hasContent(termsJson.limitsJson) && (
      <Page size="LETTER" style={s.page}>
        <PageHeader logoUrl={logoUrl} date={dateStr} />
        <PageFooter />
        {renderLexicalContent(termsJson.limitsJson, lexStyles, { sentenceCase: true })}
        <Signatures
          creatorName={creatorName}
          creatorPosition={creatorPosition}
          contactName={data.contact}
          acceptLabel={acceptLabel}
        />
      </Page>
      )}
    </Document>
  );
}
