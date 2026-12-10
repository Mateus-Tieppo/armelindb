"use client";

import { useActionState } from "react";
import { addMember, changePassword, removeMember, renameMe } from "./actions";
import type { FormState } from "../partidas/actions";

function Feedback({ state, ok }: { state: FormState; ok: string }) {
  if (state?.error) return <span className="error-text">{state.error}</span>;
  if (state?.savedAt) return <span className="muted">{ok}</span>;
  return null;
}

export function AddMemberForm({ demo = false }: { demo?: boolean }) {
  const [state, action, pending] = useActionState<FormState, FormData>(addMember, null);
  return (
    <form action={action} className="field-row member-add" key={state?.savedAt}>
      <label htmlFor="new-email">E-mail:</label>
      <input id="new-email" name="email" type="email" required placeholder="jogador@exemplo.com" />
      <label htmlFor="new-name">Apelido:</label>
      <input id="new-name" name="display_name" maxLength={40} required />
      <button type="submit" disabled={pending || demo}>
        {pending ? "Adicionando..." : "Adicionar"}
      </button>
      <Feedback state={state} ok="Adicionado. Agora a pessoa cria a conta em Entrar → crie sua conta." />
    </form>
  );
}

export function RemoveMemberButton({ email, name }: { email: string; name: string }) {
  const [state, action, pending] = useActionState<FormState, FormData>(removeMember, null);
  return (
    <form
      action={action}
      onSubmit={(e) => {
        if (!confirm(`Remover ${name} (${email}) do time? A conta continua existindo, mas não vê mais nada.`)) {
          e.preventDefault();
        }
      }}
    >
      <input type="hidden" name="email" value={email} />
      <button type="submit" className="link-button" disabled={pending}>
        remover
      </button>
      {state?.error && <span className="error-text">{state.error}</span>}
    </form>
  );
}

export function RenameMeForm({ name, demo = false }: { name: string; demo?: boolean }) {
  const [state, action, pending] = useActionState<FormState, FormData>(renameMe, null);
  return (
    <form action={action} className="field-row">
      <label htmlFor="my-name">Meu apelido:</label>
      <input id="my-name" name="display_name" defaultValue={name} maxLength={40} required />
      <button type="submit" disabled={pending || demo}>
        Salvar
      </button>
      <Feedback state={state} ok="Salvo." />
    </form>
  );
}

export function ChangePasswordForm({ demo = false }: { demo?: boolean }) {
  const [state, action, pending] = useActionState<FormState, FormData>(changePassword, null);
  return (
    <form action={action} className="stack password-form" key={state?.savedAt}>
      <div className="field-row-stacked">
        <label htmlFor="current">Senha atual</label>
        <input id="current" name="current" type="password" autoComplete="current-password" required />
      </div>
      <div className="field-row-stacked">
        <label htmlFor="new-password">Nova senha (mín. 8 caracteres)</label>
        <input id="new-password" name="password" type="password" autoComplete="new-password" minLength={8} required />
      </div>
      <div className="field-row-stacked">
        <label htmlFor="confirm-password">Repita a nova senha</label>
        <input id="confirm-password" name="confirm" type="password" autoComplete="new-password" minLength={8} required />
      </div>
      <div className="field-row">
        <button type="submit" disabled={pending || demo}>
          {pending ? "Trocando..." : "Trocar senha"}
        </button>
        <Feedback state={state} ok="Senha trocada." />
      </div>
    </form>
  );
}
