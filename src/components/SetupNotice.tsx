import { Window } from "./Window";

export function SetupNotice() {
  return (
    <Window title="Configuração pendente">
      <div className="stack">
        <p>
          O Supabase ainda não está configurado. Crie o arquivo <code>.env.local</code> com{" "}
          <code>NEXT_PUBLIC_SUPABASE_URL</code> e <code>NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY</code>.
        </p>
        <p className="muted">Passo a passo em SETUP.md.</p>
      </div>
    </Window>
  );
}
