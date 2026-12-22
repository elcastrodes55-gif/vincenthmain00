import crypto from "node:crypto";
import type { NextRequest } from "next/server";

export const PIN_COOKIE_NAME = "aurum_pin_session";

function computePinToken(pin: string): string {
  return crypto
    .createHmac("sha256", `aurum-v4-pin-salt:${pin}`)
    .update("aurum-authorized-owner")
    .digest("hex");
}

function safeEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

export function isPinEnabled(): boolean {
  return Boolean(process.env.AURUM_ACCESS_PIN && process.env.AURUM_ACCESS_PIN.trim().length > 0);
}

export function isRequestPinUnlocked(req: NextRequest): boolean {
  const configuredPin = process.env.AURUM_ACCESS_PIN?.trim();
  if (!configuredPin) return true;
  const cookieVal = req.cookies.get(PIN_COOKIE_NAME)?.value;
  if (!cookieVal) return false;
  return safeEqual(cookieVal, computePinToken(configuredPin));
}

export function verifyPinInput(candidate: string): { valid: boolean; token?: string } {
  const configuredPin = process.env.AURUM_ACCESS_PIN?.trim();
  if (!configuredPin) return { valid: true };
  const clean = candidate.trim();
  if (!safeEqual(clean, configuredPin)) return { valid: false };
  return { valid: true, token: computePinToken(configuredPin) };
}
