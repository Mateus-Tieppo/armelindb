import { Suspense, type ReactNode } from "react";
import { redirect } from "next/navigation";
import { Taskbar } from "@/components/Taskbar";
import { Window } from "@/components/Window";
import { SetupNotice } from "@/components/SetupNotice";
import { getSupabaseEnv } from "@/lib/supabase/env";
import { getSession } from "@/lib/auth";

// Every page in (app) requires a logged-in squad member.
// With Cache Components the session can only be read behind <Suspense>. The static shell is just the
// desktop and a loading window; the gate and the page stream in.
export default function AppLayout({ children }: LayoutProps<"/">) {
  if (!getSupabaseEnv()) {
    // In development, still render the pages so the layout can be worked on before Supabase exists.
    return (
      <Suspense fallback={<Loading />}>
        <main className="workspace">
          <SetupNotice />
          {process.env.NODE_ENV === "development" && children}
        </main>
        <Taskbar userName="Visitante" />
      </Suspense>
    );
  }

  return (
    <Suspense fallback={<Loading />}>
      <MemberGate>{children}</MemberGate>
    </Suspense>
  );
}

function Loading() {
  return (
    <main className="centered">
      <Window title="Armelin FC">
        <p>Carregando...</p>
      </Window>
    </main>
  );
}

async function MemberGate({ children }: { children: ReactNode }) {
  const session = await getSession();
  if (session.status === "anonymous") redirect("/login");

  if (session.status === "not_member") {
    return (
      <main className="centered">
        <Window title="Acesso negado">
          <div className="stack">
            <p>
              A conta <strong>{session.email}</strong> não está na lista do elenco.
            </p>
            <p className="muted">Peça para alguém do time adicionar o seu e-mail.</p>
            <form action="/auth/signout" method="post">
              <button type="submit">Sair</button>
            </form>
          </div>
        </Window>
      </main>
    );
  }

  return (
    <>
      <main className="workspace">{children}</main>
      <Taskbar userName={session.name} />
    </>
  );
}
