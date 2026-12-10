"use client";

import { useState } from "react";
import { createClient } from "@/lib/supabase/client";

export function LoginButton() {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function signIn() {
    setPending(true);
    setError(null);
    const { error } = await createClient().auth.signInWithOAuth({
      provider: "discord",
      options: { redirectTo: `${window.location.origin}/auth/callback` },
    });
    // On success the browser is already redirecting to Discord.
    if (error) {
      setError(error.message);
      setPending(false);
    }
  }

  return (
    <div className="stack">
      <button type="button" onClick={signIn} disabled={pending} autoFocus>
        {pending ? "Abrindo o Discord..." : "Entrar com Discord"}
      </button>
      {error && <p className="error-text">{error}</p>}
    </div>
  );
}
