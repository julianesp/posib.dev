"use client";

// Reporte de ventas de hoy en Excel (Configuración).
//
// Antes esta tarjeta se llamaba "Reportes Automáticos" y pedía una hora y un
// correo que no se usaban: el Excel nunca se generaba solo y el correo
// "(próximamente)" no existía. Además, al guardar, sobrescribía la hora y el
// interruptor de Email Marketing y apagaba los avisos de ofertas. Ahora solo
// descarga el Excel del día; el resumen diario por correo se configura en un
// único lugar: Email Marketing > Reportes Diarios.

import Link from "next/link";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  CardDescription,
} from "@/components/config/collapsible-card";
import { Button } from "@/components/ui/button";
import { FileSpreadsheet, Download, Mail } from "lucide-react";
import Swal from "sweetalert2";
import { localDateString } from "@/lib/local-date";

export function AutoReportsConfig() {
  const downloadManualReport = async () => {
    Swal.fire({
      title: "Generando reporte...",
      text: "Por favor espera un momento",
      allowOutsideClick: false,
      allowEscapeKey: false,
      didOpen: () => {
        Swal.showLoading();
      },
    });

    try {
      // Fecha del equipo (Colombia), no la de UTC: después de las 7 p. m. la de
      // UTC ya es mañana y salía "Sin ventas".
      const today = localDateString(new Date());
      const response = await fetch(`/api/reports/daily?date=${today}`);

      if (response.ok) {
        const blob = await response.blob();
        const url = window.URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = `Ventas_${today}.xlsx`;
        document.body.appendChild(a);
        a.click();
        window.URL.revokeObjectURL(url);
        document.body.removeChild(a);

        Swal.fire({
          icon: "success",
          title: "¡Reporte descargado!",
          text: `El reporte de ventas del ${today} se descargó correctamente`,
          confirmButtonColor: "#2563eb",
          timer: 3000,
          timerProgressBar: true,
          showConfirmButton: false,
        });
      } else {
        const error = await response.json().catch(() => ({}));

        if (response.status === 404) {
          Swal.fire({
            icon: "info",
            title: "Sin ventas",
            text: error.error || "No hay ventas registradas para el día de hoy",
            confirmButtonColor: "#2563eb",
          });
        } else {
          Swal.fire({
            icon: "error",
            title: "Error al generar reporte",
            text: error.error || "No se pudo generar el reporte",
            confirmButtonColor: "#2563eb",
          });
        }
      }
    } catch (error) {
      console.error("Error downloading report:", error);
      Swal.fire({
        icon: "error",
        title: "Error de conexión",
        text: "No se pudo conectar con el servidor para generar el reporte",
        confirmButtonColor: "#2563eb",
      });
    }
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <FileSpreadsheet className="h-5 w-5 text-brand" />
          Reporte de ventas en Excel
        </CardTitle>
        <CardDescription>
          Descarga cuando quieras lo que has vendido hoy
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div>
          <Button
            onClick={downloadManualReport}
            variant="outline"
            className="w-full sm:w-auto"
          >
            <Download className="h-4 w-4 mr-2" />
            Descargar Reporte de Hoy
          </Button>
          <p className="text-xs text-gray-500 mt-2">
            Trae fecha, producto, cantidad, valores, cliente y teléfono de las
            ventas de hoy. Las ventas anuladas no salen.
          </p>
        </div>

        <div className="flex items-start gap-2 rounded-lg bg-gray-50 p-3 text-sm text-gray-700">
          <Mail className="h-4 w-4 mt-0.5 shrink-0 text-brand" />
          <p>
            ¿Quieres recibir un resumen de tus ventas por correo cada día? Actívalo
            en{" "}
            <Link href="/dashboard/email-settings" className="font-medium text-brand underline">
              Email Marketing
            </Link>
            , en la tarjeta Reportes Diarios.
          </p>
        </div>
      </CardContent>
    </Card>
  );
}
