"use server";

import { refresh } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import type { FormState } from "../partidas/actions";

// Authorization is RLS on public.members plus its delete trigger; these actions only validate input.

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const text = (formData: FormData, name: string) => String(formData.get(name) ?? "").trim();
const saved = (): FormState => ({ savedAt: new Date().toISOString() });

export async function addMember(_prev: FormState, formData: FormData): Promise<FormState> {
  const email = text(formData, "email").toLowerCase();
  const name = text(formData, "display_name");
  if (!EMAIL.test(email)) return { error: "E-mail inválido." };
  if (!name || name.length > 40) return { error: "Apelido de 1 a 40 caracteres." };

  const supabase = await createClient();
  const { error } = await supabase.from("members").insert({ email, display_name: name });
  if (error) {
    if (error.code === "23505") return { error: "Esse e-mail já está na lista." };
    return { error: `Erro ao adicionar: ${error.message}` };
  }
  refresh();
  return saved();
}

export async function removeMember(_prev: FormState, formData: FormData): Promise<FormState> {
  const email = text(formData, "email").toLowerCase();
  if (!EMAIL.test(email)) return { error: "E-mail inválido." };
  const supabase = await createClient();
  const { error } = await supabase.from("members").delete().eq("email", email);
  if (error) return { error: error.message };
  refresh();
  return saved();
}

export async function renameMe(_prev: FormState, formData: FormData): Promise<FormState> {
  const name = text(formData, "display_name");
  if (!name || name.length > 40) return { error: "Apelido de 1 a 40 caracteres." };
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  const email = typeof data?.claims?.email === "string" ? data.claims.email.toLowerCase() : null;
  if (!email) return { error: "Sessão expirada. Entre de novo." };
  const { error } = await supabase.from("members").update({ display_name: name }).eq("email", email);
  if (error) return { error: `Erro ao salvar: ${error.message}` };
  refresh();
  return saved();
}

export async function changePassword(_prev: FormState, formData: FormData): Promise<FormState> {
  const current = String(formData.get("current") ?? "");
  const next = String(formData.get("password") ?? "");
  const confirm = String(formData.get("confirm") ?? "");
  if (!current || !next) return { error: "Preencha as senhas." };
  if (next.length < 8) return { error: "A nova senha precisa ter pelo menos 8 caracteres." };
  if (next !== confirm) return { error: "As senhas novas não conferem." };

  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  const email = typeof data?.claims?.email === "string" ? data.claims.email : null;
  if (!email) return { error: "Sessão expirada. Entre de novo." };

  // Confirm the current password first, so an unattended open session can't be used to take the account.
  const check = await supabase.auth.signInWithPassword({ email, password: current });
  if (check.error) return { error: "Senha atual incorreta." };

  const { error } = await supabase.auth.updateUser({ password: next });
  if (error) {
    if (error.code === "same_password") return { error: "A nova senha é igual à atual." };
    if (error.code === "weak_password") return { error: "Senha fraca. Use uma senha maior ou com mais variedade." };
    return { error: `Erro ao trocar a senha: ${error.message}` };
  }
  return saved();
}
