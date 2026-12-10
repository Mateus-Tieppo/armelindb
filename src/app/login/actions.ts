"use server";

import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

export type LoginState = { error: string; email: string } | null;

export async function signIn(_prev: LoginState, formData: FormData): Promise<LoginState> {
  const email = String(formData.get("email") ?? "").trim();
  const password = String(formData.get("password") ?? "");
  if (!email || !password) return { error: "Preencha e-mail e senha.", email };

  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) {
    const message =
      error.code === "invalid_credentials" ? "E-mail ou senha incorretos." : `Não foi possível entrar: ${error.message}`;
    return { error: message, email };
  }
  redirect("/");
}

export async function signUp(_prev: LoginState, formData: FormData): Promise<LoginState> {
  const email = String(formData.get("email") ?? "").trim().toLowerCase();
  const password = String(formData.get("password") ?? "");
  const confirm = String(formData.get("confirm") ?? "");
  if (!email || !password) return { error: "Preencha e-mail e senha.", email };
  if (password.length < 8) return { error: "A senha precisa ter pelo menos 8 caracteres.", email };
  if (password !== confirm) return { error: "As senhas não conferem.", email };

  const supabase = await createClient();
  const { data, error } = await supabase.auth.signUp({ email, password });
  if (error) {
    // The sign-up hook (supabase/migrations/20261211000300_member_signup.sql) refuses e-mails not on the list
    // with a pt-BR message, which Supabase passes through.
    const message =
      error.code === "user_already_exists"
        ? "Já existe uma conta com esse e-mail. Entre pela tela de login."
        : error.code === "weak_password"
          ? "Senha fraca. Use uma senha maior ou com mais variedade."
          : error.code === "signup_disabled"
            ? "Cadastro desligado no Supabase. Veja o passo 2 do SETUP.md."
            : error.message;
    return { error: message, email };
  }
  if (!data.session) {
    return { error: "Conta criada, mas o Supabase pediu confirmação por e-mail. Desligue \"Confirm email\" (SETUP.md, passo 2).", email };
  }
  redirect("/");
}
