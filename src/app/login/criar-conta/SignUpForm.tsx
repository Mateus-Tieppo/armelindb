"use client";

import { useActionState } from "react";
import { signUp, type LoginState } from "../actions";

export function SignUpForm() {
  const [state, action, pending] = useActionState<LoginState, FormData>(signUp, null);

  return (
    <form action={action} className="stack">
      <div className="field-row-stacked">
        <label htmlFor="email">E-mail</label>
        <input id="email" name="email" type="email" autoComplete="email" defaultValue={state?.email} required autoFocus />
      </div>
      <div className="field-row-stacked">
        <label htmlFor="password">Senha (mín. 8 caracteres)</label>
        <input id="password" name="password" type="password" autoComplete="new-password" minLength={8} required />
      </div>
      <div className="field-row-stacked">
        <label htmlFor="confirm">Repita a senha</label>
        <input id="confirm" name="confirm" type="password" autoComplete="new-password" minLength={8} required />
      </div>
      {state?.error && <p className="error-text">{state.error}</p>}
      <div>
        <button type="submit" disabled={pending}>
          {pending ? "Criando..." : "Criar conta"}
        </button>
      </div>
    </form>
  );
}
