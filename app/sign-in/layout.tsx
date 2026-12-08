import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Entrar",
  description: "Entra a posib, el sistema POS para tiendas en Colombia: ventas, inventario, fiados y tienda online.",
};

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
