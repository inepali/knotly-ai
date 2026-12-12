// src/lib/phone.ts — phone display helpers (client-safe). Numbers are stored as E.164 (+17045550100).

/** "+17045550100" → "(704) 555-0100"; other formats are returned as stored. */
export function formatPhone(p: string | null | undefined): string {
  if (!p) return "";
  const m = /^\+1(\d{3})(\d{3})(\d{4})$/.exec(p.replace(/[^\d+]/g, ""));
  return m ? `(${m[1]}) ${m[2]}-${m[3]}` : p;
}

/** Digits and a leading + for tel: / sms: links. */
export const dialable = (p: string) => p.replace(/[^\d+]/g, "");
