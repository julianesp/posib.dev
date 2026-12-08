import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Crear cuenta gratis",
  description: "Crea tu cuenta de posib y pruébalo gratis 30 días, sin tarjeta de crédito.",
};

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
