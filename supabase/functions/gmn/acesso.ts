// Libera a chamada como o `google-token`: ID token do Google de um e-mail permitido OU a chave do swipe file.
import { PRAZO } from "./prazo.ts";

async function verificarIdToken(idToken: string, clientId: string, permitidos: string[]): Promise<boolean> {
  if (!idToken || !clientId || permitidos.length === 0) return false;
  try {
    const r = await fetch("https://oauth2.googleapis.com/tokeninfo?id_token=" + encodeURIComponent(idToken), {
      signal: AbortSignal.timeout(PRAZO.google),
    });
    if (!r.ok) return false;
    const c = await r.json();
    const issOk = c.iss === "accounts.google.com" || c.iss === "https://accounts.google.com";
    const verificado = c.email_verified === true || c.email_verified === "true";
    return issOk && c.aud === clientId && verificado && Number(c.exp) * 1000 > Date.now() &&
      permitidos.includes(String(c.email || "").toLowerCase());
  } catch {
    return false;
  }
}

async function verificarTokenSupabase(token: string, permitidos: string[]): Promise<string | null> {
  try {
    const p = JSON.parse(atob(token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/")));
    if (!String(p.iss || "").endsWith("/auth/v1")) return null;
    const r = await fetch(`${Deno.env.get("SUPABASE_URL")}/auth/v1/user`, {
      headers: { apikey: Deno.env.get("SUPABASE_ANON_KEY") || "", Authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(PRAZO.google),
    });
    if (!r.ok) return null;
    const email = String((await r.json()).email || "").toLowerCase();
    return permitidos.includes(email) ? email : null;
  } catch {
    return null;
  }
}

function iguais(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}

export function acessoConfigurado(): boolean {
  return !!Deno.env.get("SWIPE_KEY") || !!Deno.env.get("ALLOWED_GOOGLE_EMAILS");
}

export async function acessoLiberado(req: Request): Promise<boolean> {
  const chave = Deno.env.get("SWIPE_KEY") || "";
  const enviada = req.headers.get("x-swipe-key") || "";
  if (chave && enviada && iguais(enviada, chave)) return true;
  const permitidos = (Deno.env.get("ALLOWED_GOOGLE_EMAILS") || "")
    .split(",").map((e) => e.trim().toLowerCase()).filter(Boolean);
  const token = req.headers.get("x-google-id-token") || "";
  return (await verificarIdToken(token, Deno.env.get("GOOGLE_CLIENT_ID") || "", permitidos)) ||
    !!(await verificarTokenSupabase(token, permitidos));
}
