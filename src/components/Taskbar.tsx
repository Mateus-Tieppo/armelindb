"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Clock } from "./Clock";

const ITEMS = [
  { href: "/", label: "Times" },
  { href: "/importar", label: "Importar do EA" },
  { href: "/partidas/nova", label: "Registrar partida" },
  { href: "/membros", label: "Membros" },
];

export function Taskbar({ userName }: { userName: string }) {
  const pathname = usePathname();

  return (
    <nav className="taskbar" aria-label="Navegação principal">
      <Link
        href="/geral"
        className="start-button"
        aria-label="Armelin — visão geral"
        aria-current={pathname === "/geral" ? "page" : undefined}
      >
        <span aria-hidden="true">⚽</span>
        <span className="label">Armelin</span>
      </Link>
      <div className="taskbar-items">
        {ITEMS.map((item) => (
          <Link
            key={item.href}
            href={item.href}
            className="taskbar-item"
            aria-current={pathname === item.href ? "page" : undefined}
          >
            {item.label}
          </Link>
        ))}
      </div>
      <div className="tray">
        <span className="user">{userName}</span>
        <form action="/auth/signout" method="post">
          <button type="submit">Sair</button>
        </form>
        <Clock />
      </div>
    </nav>
  );
}
