import { ImageResponse } from "next/og";
import type { NextRequest } from "next/server";

export const runtime = "edge";

export async function GET(req: NextRequest) {
  const sp = req.nextUrl.searchParams;
  const action = sp.get("action") === "SELL" ? "SELL" : "BUY";
  const tf = sp.get("tf") || "15m";
  const grade = sp.get("grade") || "A";
  const entry = sp.get("entry") || "—";
  const sl = sp.get("sl") || "—";
  const tp = sp.get("tp") || "—";
  const lot = sp.get("lot") || "0.01";

  const isBuy = action === "BUY";
  const accent = isBuy ? "#00C087" : "#F6465D";
  const accentSoft = isBuy ? "rgba(0, 192, 135, 0.14)" : "rgba(246, 70, 93, 0.14)";

  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          backgroundColor: "#09090B",
          padding: "36px 42px",
          color: "#FAFAFA",
          fontFamily: "sans-serif",
          border: "1px solid #27272A",
        }}
      >
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: "14px" }}>
            <div
              style={{
                width: "40px",
                height: "40px",
                borderRadius: "6px",
                backgroundColor: "#FAFAFA",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                color: "#09090B",
                fontSize: "18px",
                fontWeight: 800,
              }}
            >
              AU
            </div>
            <div style={{ display: "flex", flexDirection: "column" }}>
              <span style={{ fontSize: "22px", fontWeight: 700, letterSpacing: "0.04em" }}>
                XAU/USD · {tf}
              </span>
              <span style={{ fontSize: "14px", color: "#A1A1AA", marginTop: "2px" }}>
                AURUM · Grade {grade}
              </span>
            </div>
          </div>

          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: "10px",
              borderRadius: "6px",
              border: `1.5px solid ${accent}`,
              backgroundColor: accentSoft,
              padding: "8px 20px",
              fontSize: "24px",
              fontWeight: 800,
              color: accent,
              letterSpacing: "0.06em",
            }}
          >
            {action}
          </div>
        </div>

        <div
          style={{
            display: "flex",
            gap: "12px",
            marginTop: "24px",
          }}
        >
          {[
            { label: "ENTRY", val: entry, color: "#F0B90B" },
            { label: "STOP LOSS", val: sl, color: "#F6465D" },
            { label: "TAKE PROFIT", val: tp, color: "#00C087" },
            { label: "LOT MT5", val: lot, color: "#FAFAFA" },
          ].map((item) => (
            <div
              key={item.label}
              style={{
                flex: 1,
                display: "flex",
                flexDirection: "column",
                backgroundColor: "#111114",
                border: "1px solid #27272A",
                borderRadius: "6px",
                padding: "16px 18px",
              }}
            >
              <span
                style={{
                  fontSize: "12px",
                  color: "#71717A",
                  letterSpacing: "0.08em",
                  fontWeight: 600,
                }}
              >
                {item.label}
              </span>
              <span
                style={{
                  fontSize: "26px",
                  fontWeight: 700,
                  color: item.color,
                  marginTop: "8px",
                }}
              >
                {item.val}
              </span>
            </div>
          ))}
        </div>

        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            fontSize: "14px",
            color: "#71717A",
            marginTop: "20px",
          }}
        >
          <span>Ketuk untuk membuka rencana aktif di MT5</span>
          <span style={{ color: "#FAFAFA", fontWeight: 600 }}>Buka Rencana →</span>
        </div>
      </div>
    ),
    {
      width: 800,
      height: 360,
    }
  );
}
