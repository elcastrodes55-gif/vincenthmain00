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
  const accent = isBuy ? "#10B981" : "#EF4444";
  const accentSoft = isBuy ? "rgba(16, 185, 129, 0.14)" : "rgba(239, 68, 68, 0.14)";

  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          backgroundColor: "#0B0D10",
          backgroundImage:
            "radial-gradient(circle at 85% 15%, rgba(212, 168, 83, 0.14), transparent 55%)",
          padding: "36px 42px",
          color: "#F8FAFC",
          fontFamily: "sans-serif",
          border: "1px solid #1E242E",
        }}
      >
        {/* Top Brand + Signal Pill */}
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
                width: "44px",
                height: "44px",
                borderRadius: "10px",
                border: "1.5px solid rgba(212,168,83,0.55)",
                backgroundColor: "rgba(212,168,83,0.12)",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                color: "#D4A853",
                fontSize: "20px",
                fontWeight: 700,
              }}
            >
              Au
            </div>
            <div style={{ display: "flex", flexDirection: "column" }}>
              <span style={{ fontSize: "22px", fontWeight: 700, letterSpacing: "0.08em" }}>
                XAU/USD · {tf}
              </span>
              <span style={{ fontSize: "14px", color: "#8F9AA9", marginTop: "2px" }}>
                AURUM · Grade {grade}
              </span>
            </div>
          </div>

          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: "10px",
              borderRadius: "10px",
              border: `1.5px solid ${accent}`,
              backgroundColor: accentSoft,
              padding: "10px 22px",
              fontSize: "24px",
              fontWeight: 800,
              color: accent,
              letterSpacing: "0.06em",
            }}
          >
            {action}
          </div>
        </div>

        {/* 4 Essential MT5 Levels */}
        <div
          style={{
            display: "flex",
            gap: "16px",
            marginTop: "24px",
          }}
        >
          {[
            { label: "ENTRY", val: entry, color: "#E7C374" },
            { label: "STOP LOSS", val: sl, color: "#F87171" },
            { label: "TAKE PROFIT", val: tp, color: "#34D399" },
            { label: "LOT MT5", val: lot, color: "#F8FAFC" },
          ].map((item) => (
            <div
              key={item.label}
              style={{
                flex: 1,
                display: "flex",
                flexDirection: "column",
                backgroundColor: "#101318",
                border: "1px solid #1E242E",
                borderRadius: "12px",
                padding: "18px 20px",
              }}
            >
              <span
                style={{
                  fontSize: "13px",
                  color: "#64748B",
                  letterSpacing: "0.08em",
                  fontWeight: 600,
                }}
              >
                {item.label}
              </span>
              <span
                style={{
                  fontSize: "28px",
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

        {/* Bottom Quiet Footer */}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            fontSize: "14px",
            color: "#64748B",
            marginTop: "20px",
          }}
        >
          <span>Ketuk untuk membuka rencana aktif di MT5</span>
          <span style={{ color: "#D4A853", fontWeight: 600 }}>Buka Rencana →</span>
        </div>
      </div>
    ),
    {
      width: 800,
      height: 360,
    }
  );
}
