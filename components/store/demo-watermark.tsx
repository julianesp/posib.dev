/** Marca de agua "Página de ejemplo" sobre toda la tienda de demostración. */
export function DemoWatermark() {
  return (
    <>
      <div
        aria-hidden
        className="pointer-events-none fixed inset-0 z-[60] flex select-none items-center justify-center overflow-hidden"
      >
        <div className="flex -rotate-[30deg] flex-col gap-24">
          {Array.from({ length: 5 }).map((_, i) => (
            <p
              key={i}
              className="whitespace-nowrap text-5xl font-black uppercase tracking-widest text-gray-900/[0.07] sm:text-7xl"
            >
              Página de ejemplo · Página de ejemplo
            </p>
          ))}
        </div>
      </div>
      <div
        role="status"
        className="bg-gray-900 px-4 py-2 text-center text-sm font-medium text-white"
      >
        Página de ejemplo · no se pueden hacer pedidos ni pagos
      </div>
    </>
  );
}
