import { Window } from "./Window";

// Suspense fallback for page content.
export function LoadingWindow({ title }: { title: string }) {
  return (
    <Window title={title}>
      <p className="muted">Carregando...</p>
    </Window>
  );
}
