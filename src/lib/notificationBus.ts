"use client";

export interface InAppNotificationEvent {
  id?: string;
  kind: "SIGNAL" | "SL_PLUS" | "BE_PLUS" | "HIT" | "INFO";
  title: string;
  subtitle?: string;
  actionHref?: string;
  actionLabel?: string;
  playSound?: boolean;
}

const EVENT_NAME = "aurum:in-app-notification";

export function emitInAppNotification(detail: InAppNotificationEvent): void {
  if (typeof window === "undefined") return;
  window.dispatchEvent(
    new CustomEvent<InAppNotificationEvent>(EVENT_NAME, {
      detail: {
        id: detail.id ?? `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        ...detail,
      },
    })
  );
}

export function subscribeInAppNotifications(
  handler: (event: InAppNotificationEvent) => void
): () => void {
  if (typeof window === "undefined") return () => {};
  const listener = (ev: Event) => {
    const ce = ev as CustomEvent<InAppNotificationEvent>;
    if (ce.detail) handler(ce.detail);
  };
  window.addEventListener(EVENT_NAME, listener);
  return () => window.removeEventListener(EVENT_NAME, listener);
}
