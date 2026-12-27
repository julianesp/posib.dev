'use client';

/**
 * Tarjetas desplegables y compactas de Configuración.
 *
 * Tienen la misma interfaz que components/ui/card (Card, CardHeader, CardTitle,
 * CardDescription, CardContent), así que una tarjeta existente solo cambia el
 * `import`. Cerrada ocupa una sola fila (ícono + título + estado + flecha); al
 * abrirla aparece la descripción y el contenido. El contenido sigue montado
 * mientras está cerrado, así que no pierde lo que el usuario ya escribió.
 *
 *  - `defaultOpen`: abierta al cargar (por defecto, cerrada). En Configuración
 *    no se usa: todas abren plegadas para ahorrar espacio (pedido del usuario).
 *  - `summary`: texto corto a la derecha del título (p. ej. «Conectado»).
 *  - Se abre sola si la dirección termina en el id de un contenedor que la
 *    envuelve (p. ej. /dashboard/config#google-drive).
 */
import {
  Children,
  createContext,
  forwardRef,
  isValidElement,
  useContext,
  useEffect,
  useId,
  useRef,
  useState,
  type HTMLAttributes,
  type ReactElement,
  type ReactNode,
} from 'react';
import { ChevronDown } from 'lucide-react';
import { cn } from '@/lib/utils';

// Marcadores: no pintan nada por sí solos, Card los lee para armar la tarjeta.
const CardHeader = ({ children }: HTMLAttributes<HTMLDivElement>) => <>{children}</>;
CardHeader.displayName = 'CollapsibleCardHeader';

const CardTitle = ({ children }: HTMLAttributes<HTMLHeadingElement>) => <>{children}</>;
CardTitle.displayName = 'CollapsibleCardTitle';

const CardDescription = forwardRef<HTMLParagraphElement, HTMLAttributes<HTMLParagraphElement>>(
  ({ className, ...props }, ref) => (
    <p ref={ref} className={cn('mb-3 text-sm leading-snug text-gray-500', className)} {...props} />
  )
);
CardDescription.displayName = 'CollapsibleCardDescription';

const CardContent = forwardRef<HTMLDivElement, HTMLAttributes<HTMLDivElement>>(
  ({ className, ...props }, ref) => <div ref={ref} className={className} {...props} />
);
CardContent.displayName = 'CollapsibleCardContent';

const OpenContext = createContext(true);
/** Para los hijos que necesiten saber si la tarjeta está abierta. */
export const useCardOpen = () => useContext(OpenContext);

interface CardProps extends HTMLAttributes<HTMLDivElement> {
  defaultOpen?: boolean;
  summary?: ReactNode;
}

const Card = forwardRef<HTMLDivElement, CardProps>(function Card(
  { defaultOpen = false, summary, className, children, ...props },
  forwardedRef
) {
  const [open, setOpen] = useState(defaultOpen);
  const innerRef = useRef<HTMLDivElement | null>(null);
  const panelId = useId();

  // Abrir (y mostrar) la tarjeta si la dirección apunta al contenedor que la envuelve.
  useEffect(() => {
    const openIfTargeted = () => {
      const hash = window.location.hash;
      if (!hash || hash.length < 2) return;
      let target: Element | null = null;
      try {
        target = innerRef.current?.closest(`[id="${CSS.escape(hash.slice(1))}"]`) ?? null;
      } catch {
        return;
      }
      if (target) {
        setOpen(true);
        requestAnimationFrame(() => target?.scrollIntoView({ block: 'start' }));
      }
    };
    openIfTargeted();
    window.addEventListener('hashchange', openIfTargeted);
    return () => window.removeEventListener('hashchange', openIfTargeted);
  }, []);

  const kids = Children.toArray(children);
  const header = kids.find(
    (k): k is ReactElement<HTMLAttributes<HTMLDivElement>> => isValidElement(k) && k.type === CardHeader
  );
  const headerKids = header ? Children.toArray(header.props.children) : [];
  const title = headerKids.find(
    (k): k is ReactElement<HTMLAttributes<HTMLHeadingElement>> => isValidElement(k) && k.type === CardTitle
  );
  const setRef = (node: HTMLDivElement | null) => {
    innerRef.current = node;
    if (typeof forwardedRef === 'function') forwardedRef(node);
    else if (forwardedRef) forwardedRef.current = node;
  };
  const frame = cn('card-paper rounded-xl border bg-white text-gray-950', className);

  // Sin encabezado reconocible: se muestra tal cual, sin desplegar.
  if (!header || !title) {
    return (
      <div ref={setRef} className={frame} {...props}>
        {children}
      </div>
    );
  }

  const rest = kids.filter((k) => k !== header);
  const extras = headerKids.filter((k) => k !== title); // descripción y lo que haya

  return (
    <div ref={setRef} className={frame} {...props}>
      <h3 className="m-0 text-base font-semibold leading-none tracking-tight">
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          aria-expanded={open}
          aria-controls={panelId}
          className={cn(
            'flex w-full min-w-0 flex-wrap items-center gap-x-2 gap-y-1 rounded-xl px-4 py-3 text-left',
            'focus:outline-none focus-visible:ring-2 focus-visible:ring-brand/60',
            // Las clases del título original (p. ej. «flex items-center gap-2») siguen valiendo.
            title.props.className
          )}
        >
          {title.props.children}
          {summary && <span className="ml-auto text-xs font-normal text-gray-500">{summary}</span>}
          <ChevronDown
            aria-hidden
            className={cn(
              'h-4 w-4 shrink-0 text-gray-400 transition-transform duration-200 motion-reduce:transition-none',
              !summary && 'ml-auto',
              open && 'rotate-180'
            )}
          />
        </button>
      </h3>
      <div id={panelId} hidden={!open} className="px-4 pb-4">
        <OpenContext.Provider value={open}>
          {extras}
          {rest}
        </OpenContext.Provider>
      </div>
    </div>
  );
});
Card.displayName = 'CollapsibleCard';

export { Card, CardHeader, CardTitle, CardDescription, CardContent };
