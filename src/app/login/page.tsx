import { Suspense } from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Window } from "@/components/Window";
import { SetupNotice } from "@/components/SetupNotice";
import { getSupabaseEnv } from "@/lib/supabase/env";
import { getSession } from "@/lib/auth";
import { LoginForm } from "./LoginForm";

export default function LoginPage() {
  if (!getSupabaseEnv()) {
    return (
      <main className="centered">
        <SetupNotice />
      </main>
    );
  }

  return (
    <main className="centered">
      <Window title="Armelin FC — Entrar" status={["Acesso restrito ao elenco"]}>
        <div className="stack">
          <p>
            <strong>Scout de adversários do Armelin FC.</strong>
          </p>
          <p className="muted">
            Primeira vez? Peça para alguém do time adicionar seu e-mail em Membros e{" "}
            <Link href="/login/criar-conta">crie sua conta</Link>.
          </p>
          <Suspense fallback={<p>Carregando...</p>}>
            <LoginGate />
          </Suspense>
        </div>
      </Window>
    </main>
  );
}

// Reads the session cookie (already logged in? go home), so it must stream behind Suspense.
async function LoginGate() {
  const session = await getSession();
  if (session.status !== "anonymous") redirect("/");
  return <LoginForm />;
}
