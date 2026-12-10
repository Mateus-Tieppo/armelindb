import "server-only";
import { createClient } from "@/lib/supabase/server";

export type Session =
  | { status: "anonymous" }
  | { status: "not_member"; name: string }
  | { status: "member"; name: string };

// Who is looking at the page. Membership comes from the database (public.is_member()), which is
// the same check the RLS policies use. A non-member couldn't read data even without this check.
export async function getSession(): Promise<Session> {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  if (!data?.claims) return { status: "anonymous" };

  const meta = (data.claims.user_metadata ?? {}) as Record<string, unknown>;
  const custom = (meta.custom_claims ?? {}) as Record<string, unknown>;
  const name = String(custom.global_name ?? meta.full_name ?? meta.name ?? "Jogador");

  const { data: isMember, error } = await supabase.rpc("is_member");
  if (error || !isMember) return { status: "not_member", name };
  return { status: "member", name };
}
