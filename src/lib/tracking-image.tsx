import { ImageResponse } from "next/og";
import { prisma } from "@/lib/db";
import { BRAND } from "@/lib/email-layout";
import { trackingCard, trackingFileName, type TrackingCard } from "@/lib/shipment-tracking";

/**
 * Imagen cuadrada de seguimiento (1080 × 1080, para WhatsApp) con la imagen de
 * JTP. La usan la descarga desde la tabla de embarques y la página de pruebas
 * de WhatsApp. Sin permisos aquí: los revisa quien la llama.
 */

const SIZE = 1080;

// Geist (la letra de la plataforma) normal y en negritas. Si no se pueden
// bajar, next/og usa su Geist normal (sin negritas).
type Fonts = { regular: ArrayBuffer; bold: ArrayBuffer };
let fontsPromise: Promise<Fonts | null> | null = null;

function googleFont(weight: number): Promise<ArrayBuffer> {
  return fetch(`https://fonts.googleapis.com/css2?family=Geist:wght@${weight}`)
    .then((r) => r.text())
    .then((css) => {
      const url = css.match(
        /src: url\((.+?)\) format\('(?:opentype|truetype)'\)/,
      )?.[1];
      if (!url) throw new Error("Sin fuente");
      return fetch(url).then((r) => r.arrayBuffer());
    });
}

function loadFonts(): Promise<Fonts | null> {
  fontsPromise ??= Promise.all([googleFont(400), googleFont(700)])
    .then(([regular, bold]) => ({ regular, bold }))
    .catch(() => null);
  return fontsPromise.then((f) => {
    if (!f) fontsPromise = null; // Se reintenta en la siguiente imagen.
    return f;
  });
}

// El logo se incrusta como data URL: next/og no deja cargar imágenes de la
// misma máquina (protección SSRF) y así tampoco depende de la red al dibujar.
let logoPromise: Promise<string> | null = null;
function loadLogo(requestUrl: string): Promise<string> {
  logoPromise ??= fetch(new URL("/images/logo/jtp-logistics.png", requestUrl))
    .then((r) =>
      r.ok ? r.arrayBuffer() : Promise.reject(new Error("Sin logo")),
    )
    .then(
      (buf) => `data:image/png;base64,${Buffer.from(buf).toString("base64")}`,
    )
    .catch((e) => {
      logoPromise = null;
      throw e;
    });
  return logoPromise;
}

function Field({
  label,
  value,
  wide,
}: {
  label: string;
  value: string;
  wide?: boolean;
}) {
  return (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        width: wide ? "100%" : "50%",
        padding: "14px 0",
        borderBottom: `2px solid ${BRAND.border}`,
      }}
    >
      <div style={{ fontSize: 20, color: BRAND.muted, letterSpacing: 1.5 }}>
        {label.toUpperCase()}
      </div>
      <div
        style={{
          fontSize: 32,
          fontWeight: 700,
          color: BRAND.text,
          marginTop: 4,
          paddingRight: 16,
        }}
      >
        {value.toUpperCase()}
      </div>
    </div>
  );
}

/** La imagen del embarque, o null si no existe. `requestUrl` sirve para leer el logo. */
export async function renderTrackingImage(
  shipmentId: string,
  requestUrl: string,
): Promise<ImageResponse | null> {
  const s = await prisma.shipment.findUnique({
    where: { id: shipmentId },
    select: {
      eco: true,
      reference: true,
      client: true,
      origin: true,
      destination: true,
      pickupDate: true,
      deliveryDate: true,
      operatorName: true,
      status: true,
      cartaPorte: true,
    },
  });
  if (!s) return null;

  const c = trackingCard(s);
  const logo = await loadLogo(requestUrl);
  const today = new Intl.DateTimeFormat("es-MX", {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "America/Mexico_City",
  }).format(new Date());
  const fonts = await loadFonts();

  return new ImageResponse(
    <div
      style={{
        width: "100%",
        height: "100%",
        display: "flex",
        flexDirection: "column",
        backgroundColor: "#FFFFFF",
        fontFamily: "Geist",
      }}
    >
      {/* Encabezado: logo y título */}
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          padding: "28px 56px 20px",
        }}
      >
        {/* eslint-disable-next-line @next/next/no-img-element -- next/og necesita <img> */}
        <img
          src={logo}
          width={190}
          height={190}
          style={{ margin: "-30px 0 -30px -20px" }}
          alt=""
        />
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            alignItems: "flex-end",
          }}
        >
          <div
            style={{
              fontSize: 56,
              fontWeight: 700,
              color: BRAND.blue,
              letterSpacing: 1,
            }}
          >
            SEGUIMIENTO JTP
          </div>
          <div style={{ fontSize: 24, color: BRAND.muted, marginTop: 4 }}>
            {today.toUpperCase()}
          </div>
        </div>
      </div>

      {/* Tarjeta del embarque */}
      <div
        style={{
          display: "flex",
          flexDirection: "column",
          margin: "0 56px",
          padding: "28px 36px",
          borderRadius: 24,
          backgroundColor: BRAND.background,
          flexGrow: 1,
        }}
      >
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
          }}
        >
          <div style={{ display: "flex", flexDirection: "column" }}>
            <div
              style={{ fontSize: 22, color: BRAND.muted, letterSpacing: 1.5 }}
            >
              CLIENTE
            </div>
            <div style={{ fontSize: 40, fontWeight: 700, color: BRAND.text }}>
              {c.client.toUpperCase()}
            </div>
          </div>
          <div
            style={{
              display: "flex",
              flexDirection: "column",
              alignItems: "flex-end",
            }}
          >
            <div
              style={{ fontSize: 22, color: BRAND.muted, letterSpacing: 1.5 }}
            >
              ECO
            </div>
            <div style={{ fontSize: 40, fontWeight: 700, color: BRAND.blue }}>
              {c.eco.toUpperCase()}
            </div>
          </div>
        </div>

        {/* Ruta */}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            marginTop: 22,
            padding: "20px 28px",
            borderRadius: 18,
            backgroundColor: "#FFFFFF",
          }}
        >
          <div
            style={{ display: "flex", flexDirection: "column", width: "44%" }}
          >
            <div
              style={{ fontSize: 20, color: BRAND.muted, letterSpacing: 1.5 }}
            >
              ORIGEN
            </div>
            <div style={{ fontSize: 36, fontWeight: 700, color: BRAND.text }}>
              {c.origin.toUpperCase()}
            </div>
          </div>
          <div
            style={{
              display: "flex",
              width: "12%",
              justifyContent: "center",
              fontSize: 44,
              color: BRAND.blue,
            }}
          >
            →
          </div>
          <div
            style={{
              display: "flex",
              flexDirection: "column",
              width: "44%",
              alignItems: "flex-end",
            }}
          >
            <div
              style={{ fontSize: 20, color: BRAND.muted, letterSpacing: 1.5 }}
            >
              DESTINO
            </div>
            <div
              style={{
                fontSize: 36,
                fontWeight: 700,
                color: BRAND.text,
                textAlign: "right",
              }}
            >
              {c.destination.toUpperCase()}
            </div>
          </div>
        </div>

        <div style={{ display: "flex", flexWrap: "wrap", marginTop: 8 }}>
          <Field label="Destino final cliente" value={c.finalDestination} />
          <Field label="Referencia" value={c.reference} />
          <Field label="Fecha de carga" value={c.pickupDate} />
          <Field label="Fecha de entrega" value={c.deliveryDate} />
          <Field label="Hora de entrega" value={c.deliveryTime} />
          <Field label="Operador" value={c.operator} />
        </div>

        {/* Comentario: el estado del embarque */}
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            marginTop: "auto",
            paddingTop: 20,
          }}
        >
          <div style={{ fontSize: 20, color: BRAND.muted, letterSpacing: 1.5 }}>
            ESTATUS
          </div>
          <div
            style={{
              display: "flex",
              justifyContent: "center",
              marginTop: 8,
              padding: "18px 24px",
              borderRadius: 16,
              // Sólido, para que resalte como el amarillo de su Excel.
              backgroundColor: c.status.fg,
              color: "#FFFFFF",
              fontSize: 40,
              fontWeight: 700,
              letterSpacing: 1,
            }}
          >
            {c.status.label.toUpperCase()}
          </div>
        </div>
      </div>

      {/* Pie */}
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          padding: "22px 56px 26px",
          fontSize: 22,
          color: BRAND.muted,
        }}
      >
        <div style={{ display: "flex" }}>
          JTP LOGISTICS · EL MEJOR SOCIO COMERCIAL
        </div>
        <div style={{ display: "flex", color: BRAND.blue, fontWeight: 700 }}>
          JTP.COM.MX
        </div>
      </div>
    </div>,
    {
      width: SIZE,
      height: SIZE,
      ...(fonts
        ? {
            fonts: [
              {
                name: "Geist",
                data: fonts.regular,
                weight: 400 as const,
                style: "normal" as const,
              },
              {
                name: "Geist",
                data: fonts.bold,
                weight: 700 as const,
                style: "normal" as const,
              },
            ],
          }
        : {}),
      headers: {
        "Content-Disposition": `attachment; filename="${trackingFileName(s.eco)}"`,
        "Cache-Control": "private, no-store",
      },
    },
  );
}

/** Máximo de embarques en un solo seguimiento (imagen o PDF). */
export const TRACKING_BOARD_MAX = 25;

/** Las tarjetas de varios embarques, en el orden en que se pidieron (los que no existen se omiten). */
export async function loadTrackingCards(ids: string[]): Promise<TrackingCard[]> {
  const rows = await prisma.shipment.findMany({
    where: { id: { in: ids } },
    select: {
      id: true,
      eco: true,
      reference: true,
      client: true,
      origin: true,
      destination: true,
      pickupDate: true,
      deliveryDate: true,
      operatorName: true,
      status: true,
      cartaPorte: true,
    },
  });
  const byId = new Map(rows.map((r) => [r.id, r]));
  return ids.flatMap((id) => {
    const r = byId.get(id);
    return r ? [trackingCard(r)] : [];
  });
}

const BOARD_WIDTH = 1800;
const BOARD_ROW = 112;
// Anchos de columna (suman el ancho útil: 1800 − 2 × 48).
const BOARD_COLS = [
  { key: "eco", label: "ECO", width: 230 },
  { key: "route", label: "Origen → destino", width: 340 },
  { key: "final", label: "Destino final", width: 230 },
  { key: "ref", label: "Referencia", width: 160 },
  { key: "pickup", label: "Carga", width: 170 },
  { key: "delivery", label: "Entrega", width: 170 },
  { key: "operator", label: "Operador", width: 220 },
  { key: "status", label: "Estatus", width: 124 },
] as const;

function BoardCell({ width, children }: { width: number; children: React.ReactNode }) {
  return <div style={{ display: "flex", flexDirection: "column", justifyContent: "center", width, paddingRight: 14 }}>{children}</div>;
}

const boardText = { fontSize: 22, fontWeight: 700, color: BRAND.text } as const;
const boardSub = { fontSize: 18, color: BRAND.muted, marginTop: 2 } as const;

/**
 * Un solo seguimiento con varios embarques (una fila por embarque), para
 * mandarle al cliente el estado de todos de una vez. Alto según las filas.
 */
export async function renderTrackingBoard(cards: TrackingCard[], requestUrl: string): Promise<ImageResponse> {
  const logo = await loadLogo(requestUrl);
  const fonts = await loadFonts();
  const today = new Intl.DateTimeFormat("es-MX", { day: "numeric", month: "long", year: "numeric", timeZone: "America/Mexico_City" }).format(new Date());
  // Si todos son del mismo cliente va en el encabezado; si no, bajo cada ECO.
  const clients = [...new Set(cards.map((c) => c.client))];
  const oneClient = clients.length === 1 ? clients[0] : null;
  const height = 230 + 64 + cards.length * BOARD_ROW + 96;

  return new ImageResponse(
    <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", backgroundColor: "#FFFFFF", fontFamily: "Geist" }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "28px 48px 20px", height: 230 }}>
        {/* eslint-disable-next-line @next/next/no-img-element -- next/og necesita <img> */}
        <img src={logo} width={190} height={190} style={{ margin: "-30px 0 -30px -20px" }} alt="" />
        <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-end" }}>
          <div style={{ fontSize: 56, fontWeight: 700, color: BRAND.blue, letterSpacing: 1 }}>SEGUIMIENTO JTP</div>
          <div style={{ fontSize: 24, color: BRAND.muted, marginTop: 4 }}>
            {`${oneClient && oneClient !== "—" ? `${oneClient} · ` : ""}${cards.length} embarques · ${today}`.toUpperCase()}
          </div>
        </div>
      </div>

      <div style={{ display: "flex", flexDirection: "column", margin: "0 48px", borderRadius: 20, backgroundColor: BRAND.background, overflow: "hidden" }}>
        <div style={{ display: "flex", alignItems: "center", height: 64, padding: "0 24px", backgroundColor: BRAND.blue }}>
          {BOARD_COLS.map((col) => (
            <div key={col.key} style={{ display: "flex", width: col.width, fontSize: 18, fontWeight: 700, color: "#FFFFFF", letterSpacing: 1.5 }}>
              {col.label.toUpperCase()}
            </div>
          ))}
        </div>
        {cards.map((c, i) => (
          <div
            key={i}
            style={{ display: "flex", alignItems: "center", height: BOARD_ROW, padding: "0 24px", backgroundColor: i % 2 === 0 ? "#FFFFFF" : BRAND.background, borderTop: `2px solid ${BRAND.border}` }}
          >
            <BoardCell width={BOARD_COLS[0].width}>
              <div style={{ ...boardText, color: BRAND.blue }}>{c.eco.toUpperCase()}</div>
              {!oneClient && <div style={boardSub}>{c.client.toUpperCase().slice(0, 34)}</div>}
            </BoardCell>
            <BoardCell width={BOARD_COLS[1].width}>
              <div style={boardText}>{c.origin.toUpperCase().slice(0, 24)}</div>
              <div style={{ ...boardSub, color: BRAND.text }}>{`→ ${c.destination.toUpperCase().slice(0, 28)}`}</div>
            </BoardCell>
            <BoardCell width={BOARD_COLS[2].width}>
              <div style={{ ...boardText, fontSize: 20 }}>{c.finalDestination.toUpperCase().slice(0, 40)}</div>
            </BoardCell>
            <BoardCell width={BOARD_COLS[3].width}>
              <div style={{ ...boardText, fontSize: 20 }}>{c.reference.toUpperCase().slice(0, 24)}</div>
            </BoardCell>
            <BoardCell width={BOARD_COLS[4].width}>
              <div style={boardText}>{c.pickupDate}</div>
            </BoardCell>
            <BoardCell width={BOARD_COLS[5].width}>
              <div style={boardText}>{c.deliveryDate}</div>
              {c.deliveryTime !== "—" && <div style={boardSub}>{c.deliveryTime.toUpperCase()}</div>}
            </BoardCell>
            <BoardCell width={BOARD_COLS[6].width}>
              <div style={{ ...boardText, fontSize: 20 }}>{c.operator.toUpperCase().slice(0, 34)}</div>
            </BoardCell>
            <div
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                textAlign: "center",
                width: BOARD_COLS[7].width + 12,
                minHeight: 56,
                padding: "8px 10px",
                borderRadius: 12,
                backgroundColor: c.status.bg,
                color: "#FFFFFF",
                fontSize: 17,
                fontWeight: 700,
              }}
            >
              {c.status.label.toUpperCase()}
            </div>
          </div>
        ))}
      </div>

      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "26px 48px", fontSize: 22, color: BRAND.muted, marginTop: "auto" }}>
        <div style={{ display: "flex" }}>JTP LOGISTICS · EL MEJOR SOCIO COMERCIAL</div>
        <div style={{ display: "flex", color: BRAND.blue, fontWeight: 700 }}>JTP.COM.MX</div>
      </div>
    </div>,
    {
      width: BOARD_WIDTH,
      height,
      ...(fonts
        ? {
            fonts: [
              { name: "Geist", data: fonts.regular, weight: 400 as const, style: "normal" as const },
              { name: "Geist", data: fonts.bold, weight: 700 as const, style: "normal" as const },
            ],
          }
        : {}),
      headers: { "Content-Disposition": `attachment; filename="seguimiento-embarques.png"`, "Cache-Control": "private, no-store" },
    },
  );
}
