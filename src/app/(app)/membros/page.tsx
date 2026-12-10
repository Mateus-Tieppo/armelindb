import { Suspense } from "react";
import { Window } from "@/components/Window";
import { LoadingWindow } from "@/components/LoadingWindow";
import { getSupabaseEnv } from "@/lib/supabase/env";
import { createClient } from "@/lib/supabase/server";
import { formatDate, formatDateTime } from "@/lib/format";
import { AddMemberForm, ChangePasswordForm, RemoveMemberButton, RenameMeForm } from "./MemberForms";

type Member = {
  email: string;
  display_name: string;
  added_at: string;
  has_account: boolean;
  last_sign_in_at: string | null;
  is_me: boolean;
};

export default function MembersPage() {
  return (
    <Suspense fallback={<LoadingWindow title="Membros do time" />}>
      <MembersView />
    </Suspense>
  );
}

async function MembersView() {
  const { members, demo } = await loadMembers();
  const me = members.find((m) => m.is_me);
  const waiting = members.filter((m) => !m.has_account).length;

  return (
    <>
      <Window
        title="Membros do time"
        status={[`${members.length} membro(s)`, waiting ? `${waiting} sem conta ainda` : "Todos com conta"]}
      >
        <div className="stack">
          <p className="muted">
            Só quem está nesta lista vê o site. Para adicionar alguém: coloque o e-mail aqui e peça para a pessoa abrir
            o site e clicar em <b>crie sua conta</b>, usando esse mesmo e-mail.
          </p>
          <AddMemberForm demo={demo} />
          <div className="sunken-panel">
            <table>
              <thead>
                <tr>
                  <th>Apelido</th>
                  <th>E-mail</th>
                  <th>Conta</th>
                  <th>Último acesso</th>
                  <th>Adicionado em</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {members.map((m) => (
                  <tr key={m.email}>
                    <td>
                      {m.display_name}
                      {m.is_me && <span className="muted"> (você)</span>}
                    </td>
                    <td>{m.email}</td>
                    <td>{m.has_account ? "criada" : <span className="muted">aguardando cadastro</span>}</td>
                    <td>{formatDateTime(m.last_sign_in_at)}</td>
                    <td>{formatDate(m.added_at)}</td>
                    <td>{!m.is_me && <RemoveMemberButton email={m.email} name={m.display_name} />}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {me && <RenameMeForm name={me.display_name} demo={demo} />}
        </div>
      </Window>

      <Window title="Trocar minha senha">
        <ChangePasswordForm demo={demo} />
      </Window>
    </>
  );
}

async function loadMembers(): Promise<{ members: Member[]; demo: boolean }> {
  if (!getSupabaseEnv()) {
    // Dev-only sample so the page can be worked on without Supabase (see README, "Quick start").
    if (process.env.NODE_ENV !== "development") return { members: [], demo: true };
    return {
      demo: true,
      members: [
        { email: "voce@exemplo.com", display_name: "Você", added_at: "2026-12-10T12:00:00Z", has_account: true, last_sign_in_at: "2026-12-11T20:30:00Z", is_me: true },
        { email: "zagueiro@exemplo.com", display_name: "Zagueiro", added_at: "2026-12-10T12:05:00Z", has_account: true, last_sign_in_at: "2026-12-10T23:10:00Z", is_me: false },
        { email: "novato@exemplo.com", display_name: "Novato", added_at: "2026-12-11T18:00:00Z", has_account: false, last_sign_in_at: null, is_me: false },
      ],
    };
  }
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("member_accounts");
  if (error) throw new Error(error.message);
  return { members: (data ?? []) as Member[], demo: false };
}
