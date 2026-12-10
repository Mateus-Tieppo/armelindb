import { Suspense } from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Window } from "@/components/Window";
import { SetupNotice } from "@/components/SetupNotice";
import { getSupabaseEnv } from "@/lib/supabase/env";
import { getSession } from "@/lib/auth";
import { SignUpForm } from "./SignUpForm";

export default function SignUpPage() {
  if (!getSupabaseEnv()) {
    return (
      <main className="centered">
        <SetupNotice />
      </main>
    );
  }

  return (
    <main className="centered">
      <Window title="Armelin FC — Criar conta" status={["Só para e-mails da lista do time"]}>
        <div className="stack">
          <p className="muted">
            Alguém do time precisa ter adicionado seu e-mail em <b>Membros</b> antes. Escolha sua senha aqui.
          </p>
          <Suspense fallback={<p>Carregando...</p>}>
            <SignUpGate />
          </Suspense>
          <p>
            <Link href="/login">Já tenho conta</Link>
          </p>
        </div>
      </Window>
    </main>
  );
}

// Reads the session cookie (already logged in? go home), so it must stream behind Suspense.
async function SignUpGate() {
  const session = await getSession();
  if (session.status !== "anonymous") redirect("/");
  return <SignUpForm />;
}
