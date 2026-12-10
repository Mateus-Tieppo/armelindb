import { Suspense } from "react";
import { redirect } from "next/navigation";
import { Window } from "@/components/Window";
import { SetupNotice } from "@/components/SetupNotice";
import { getSupabaseEnv } from "@/lib/supabase/env";
import { getSession } from "@/lib/auth";
import { LoginButton } from "./LoginButton";

export default function LoginPage({ searchParams }: PageProps<"/login">) {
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
          <p className="muted">Entre com a sua conta do Discord. Só membros do time têm acesso.</p>
          <Suspense fallback={<button disabled>Entrar com Discord</button>}>
            <LoginActions searchParams={searchParams} />
          </Suspense>
        </div>
      </Window>
    </main>
  );
}

// Reads the cookie (already logged in? go home) and ?erro, so it must stream behind Suspense.
async function LoginActions({ searchParams }: Pick<PageProps<"/login">, "searchParams">) {
  const session = await getSession();
  if (session.status !== "anonymous") redirect("/");
  const { erro } = await searchParams;

  return (
    <>
      {erro && <p className="error-text">Não foi possível entrar. Tente de novo.</p>}
      <LoginButton />
    </>
  );
}
