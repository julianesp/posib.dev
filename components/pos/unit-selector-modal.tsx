"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Product, tracksInventory } from "@/lib/types";
import { cn, formatCurrency } from "@/lib/utils";
import { formatStock, plural, sellableStock } from "@/lib/stock-format";
import { AlertTriangle, Package, Layers } from "lucide-react";

interface UnitSelectorModalProps {
  product: Product;
  isOpen: boolean;
  /** Unidades de este producto que ya están en el carrito (sueltas y en paquetes). */
  cartUnits?: number;
  onClose: () => void;
  onConfirm: (quantity: number, isUnitSale: boolean) => void;
}

export function UnitSelectorModal({
  product,
  isOpen,
  cartUnits = 0,
  onClose,
  onConfirm,
}: UnitSelectorModalProps) {
  const unitsPerPackage = product.units_per_package || 1;
  const pricePerUnit =
    product.price_per_unit || product.sale_price / unitsPerPackage;
  const packageName = product.package_name?.trim() || "paquete";
  const unitName = product.unit_name?.trim() || "unidad";

  // El stock está en PAQUETES para todos los productos. Sin control de
  // inventario se vende aunque no haya existencias.
  const tracked = tracksInventory(product);
  const unitsLeft = tracked
    ? Math.max(0, sellableStock(product).units - cartUnits)
    : Infinity;
  const packagesLeft = Math.floor(unitsLeft / unitsPerPackage);
  const canSellPackage = packagesLeft >= 1;
  const canSellUnit = unitsLeft >= 1;
  const missing = unitsPerPackage - unitsLeft;

  const [quantity, setQuantity] = useState(1);
  const [chosenType, setSaleType] = useState<"package" | "unit">("package");
  const [inputValue, setInputValue] = useState("1");
  // Si no alcanza para un paquete completo, queda elegida la venta suelta.
  const saleType = canSellPackage ? chosenType : "unit";
  const availableStock = saleType === "package" ? packagesLeft : unitsLeft;

  const chooseType = (type: "package" | "unit") => {
    setSaleType(type);
    const max = type === "package" ? packagesLeft : unitsLeft;
    if (quantity > max) {
      setQuantity(max);
      setInputValue(String(max));
    }
  };

  const calculateTotal = () =>
    (saleType === "package" ? product.sale_price : pricePerUnit) * quantity;

  const handleConfirm = () => {
    onConfirm(quantity, saleType === "unit");
    setQuantity(1);
    setInputValue("1");
    setSaleType("package");
  };

  const handleCancel = () => {
    setQuantity(1);
    setInputValue("1");
    setSaleType("package");
    onClose();
  };

  // Elegido: letra blanca sobre el color del sistema. Sin elegir: letra negra.
  const optionClass = (selected: boolean) =>
    cn(
      "h-auto flex flex-col items-center gap-2 p-4",
      selected ? "text-white" : "text-black",
    );

  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && handleCancel()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>¿Cómo deseas vender {product.name.trim()}?</DialogTitle>
          <DialogDescription>
            Puedes vender por {packageName.toLowerCase()} o por {unitName.toLowerCase()}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 py-4">
          {/* Selector de tipo de venta */}
          <div className="grid grid-cols-2 gap-3">
            <Button
              type="button"
              variant={saleType === "package" ? "default" : "outline"}
              className={optionClass(saleType === "package")}
              aria-pressed={saleType === "package"}
              aria-describedby={canSellPackage ? undefined : "falta-paquete"}
              disabled={!canSellPackage}
              onClick={() => chooseType("package")}
            >
              <Package className="h-6 w-6" />
              <div className="text-center">
                <div className="font-semibold">{packageName}</div>
                <div className="text-xs">{formatCurrency(product.sale_price)}</div>
                <div className="text-xs">
                  ({unitsPerPackage} {plural(unitName, unitsPerPackage)})
                </div>
              </div>
            </Button>

            <Button
              type="button"
              variant={saleType === "unit" ? "default" : "outline"}
              className={optionClass(saleType === "unit")}
              aria-pressed={saleType === "unit"}
              disabled={!canSellUnit}
              onClick={() => chooseType("unit")}
            >
              <Layers className="h-6 w-6" />
              <div className="text-center">
                <div className="font-semibold">{unitName} suelto</div>
                <div className="text-xs">{formatCurrency(pricePerUnit)}</div>
                <div className="text-xs">por {unitName}</div>
              </div>
            </Button>
          </div>

          {!canSellPackage && (
            <div
              id="falta-paquete"
              role="status"
              className="flex items-start gap-2 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900"
            >
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
              <p>
                {canSellUnit ? (
                  <>
                    <strong>
                      {missing === 1 ? "Falta" : "Faltan"} {missing}{" "}
                      {plural(unitName, missing).toLowerCase()} para poder vender por{" "}
                      {packageName.toLowerCase()}.
                    </strong>{" "}
                    {unitsLeft === 1 ? "Queda" : "Quedan"} {unitsLeft} para vender por{" "}
                    {unitName.toLowerCase()}.
                  </>
                ) : (
                  <strong>No quedan {plural(unitName, 0).toLowerCase()} para vender.</strong>
                )}
                {cartUnits > 0 && ` Ya hay ${cartUnits} en el carrito.`}
              </p>
            </div>
          )}

          {/* Input de cantidad */}
          <div className="space-y-2 text-black">
            <Label htmlFor="quantity">
              Cantidad de{" "}
              {plural(saleType === "package" ? packageName : unitName, 2)}
            </Label>
            <div className="flex items-center gap-2 cursor-pointer">
              <Button
                type="button"
                variant="outline"
                size="icon"
                onClick={() => {
                  const newQty = Math.max(1, quantity - 1);
                  setQuantity(newQty);
                  setInputValue(newQty.toString());
                }}
                disabled={quantity <= 1}
                className="text-[25px]"
              >
                -
              </Button>
              <Input
                id="quantity"
                type="text"
                inputMode="numeric"
                placeholder="0"
                value={inputValue}
                onFocus={(e) => {
                  // Limpiar el input al enfocar
                  setInputValue("");
                  e.target.select();
                }}
                onChange={(e) => {
                  const value = e.target.value;
                  // Solo permitir números
                  if (value === "" || /^\d+$/.test(value)) {
                    setInputValue(value);
                    const val = parseInt(value);
                    if (!isNaN(val) && val >= 1) {
                      setQuantity(Math.min(availableStock, val));
                    }
                  }
                }}
                onBlur={(e) => {
                  // Si el campo está vacío al perder el foco, establecer 1
                  if (!e.target.value || parseInt(e.target.value) < 1) {
                    setQuantity(1);
                    setInputValue("1");
                  } else {
                    setInputValue(quantity.toString());
                  }
                }}
                className="text-center text-lg font-semibold"
              />
              <Button
                type="button"
                variant="outline"
                size="icon"
                onClick={() => {
                  const newQty = Math.min(availableStock, quantity + 1);
                  setQuantity(newQty);
                  setInputValue(newQty.toString());
                }}
                disabled={quantity >= availableStock}
                className="cursor-pointer text-[25px]"
              >
                +
              </Button>
            </div>
            {tracked && (
              <p className="text-xs text-black">
                Disponible:{" "}
                {saleType === "package"
                  ? `${packagesLeft} ${plural(packageName, packagesLeft)}`
                  : formatStock({ ...product, stock: unitsLeft / unitsPerPackage })}
              </p>
            )}
          </div>

          {/* Resumen */}
          <div className="bg-brand-light/50 border border-brand/40 rounded-lg p-4">
            <div className="flex justify-between items-center mb-2">
              <span className="text-sm font-medium">Total:</span>
              <span className="text-2xl font-bold text-brand">
                {formatCurrency(calculateTotal())}
              </span>
            </div>
            <p className="text-xs text-gray-600">
              {quantity}{" "}
              {plural(saleType === "package" ? packageName : unitName, quantity)} ×{" "}
              {formatCurrency(
                saleType === "package" ? product.sale_price : pricePerUnit,
              )}
            </p>
          </div>
        </div>

        {/* Botones de acción */}
        <div className="flex gap-2 text-black">
          <Button
            type="button"
            variant="outline"
            className="flex-1 cursor-pointer"
            onClick={handleCancel}
          >
            Cancelar
          </Button>
          <Button
            type="button"
            className="flex-1 cursor-pointer"
            disabled={!canSellUnit}
            onClick={handleConfirm}
          >
            Agregar al carrito
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
