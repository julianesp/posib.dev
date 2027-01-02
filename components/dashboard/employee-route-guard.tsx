"use client";

/**
 * Un cajero o ayudante no entra al Panel de control ni a las demás páginas
 * privadas de la tienda: se le lleva a la caja (o a lo primero que pueda usar).
 * Mientras se confirman sus permisos no se pinta nada de la página.
 */
import { useEffect, type ReactNode } from "react";
import { usePathname, useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { usePermissions } from "@/hooks/usePermissions";
import { canSeeMenuItem, employeeHome, privatePageRule, type MenuAccessItem } from "@/lib/menu-access";
import type { Permission } from "@/lib/types";

function PrivatePage({ rule, children }: { rule: MenuAccessItem; children: ReactNode }) {
  const router = useRouter();
  const { isOwner, isAdmin, can, loading } = usePermissions();
  const check = (permission: string) => can(permission as Permission);
  const allowed = !loading && canSeeMenuItem(rule, { isOwner, isAdmin, can: check });
  const home = loading || allowed ? null : employeeHome(check);

  useEffect(() => {
    if (home) router.replace(home);
  }, [home, router]);

  if (allowed) return <>{children}</>;
  if (loading || home) {
    return (
      <div className="flex justify-center py-24">
        <Loader2 className="h-8 w-8 animate-spin text-brand" aria-label="Cargando" />
      </div>
    );
  }
  return (
    <p className="py-24 text-center text-gray-700">
      No tienes permiso para ver esta página. Pídele acceso al dueño de la tienda.
    </p>
  );
}

export function EmployeeRouteGuard({ isTeamMember, children }: { isTeamMember: boolean; children: ReactNode }) {
  const rule = privatePageRule(usePathname());
  if (!isTeamMember || !rule) return <>{children}</>;
  return <PrivatePage rule={rule}>{children}</PrivatePage>;
}
