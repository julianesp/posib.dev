import { redirect } from "next/navigation";

// La reemplazó «Lo que más usan»: esta página nunca llegó a tener datos.
export default function AnalyticsPage() {
  redirect("/dashboard/admin/uso");
}
