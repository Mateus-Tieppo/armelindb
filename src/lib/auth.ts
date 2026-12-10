import "server-only";
import { createClient } from "@/lib/supabase/server";

export type Session =
  | { status: "anonymous" }
  | { status: "not_member"; email: string }
  | { status: "member"; email: string; name: string };

// Who is looking at the page. RLS only returns rows from public.members to members, so finding our own
// row is the membership check itself, the same rule the database applies to every table.
export async function getSession(): Promise<Session> {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  const email = typeof data?.claims?.email === "string" ? data.claims.email.toLowerCase() : null;
  if (!data?.claims || !email) return { status: "anonymous" };

  const { data: member } = await supabase
    .from("members")
    .select("display_name")
    .eq("email", email)
    .maybeSingle();

  if (!member) return { status: "not_member", email };
  return { status: "member", email, name: member.display_name as string };
}
