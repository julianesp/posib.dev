import type { ComponentProps } from 'react';
import type { SignIn } from '@clerk/nextjs';

type Appearance = NonNullable<ComponentProps<typeof SignIn>['appearance']>;

/**
 * Apariencia común de <SignIn> y <SignUp>.
 *
 * Los botones de Google/Facebook van como cuadros grandes lado a lado (ícono
 * arriba, nombre abajo) en vez de filas alargadas: son más fáciles de tocar
 * en el celular y se distinguen de un vistazo. Se usan objetos de estilo (no
 * clases de Tailwind) para que ganen sobre los estilos internos de Clerk.
 */
export const clerkAppearance: Appearance = {
  layout: {
    socialButtonsVariant: 'blockButton',
    socialButtonsPlacement: 'top',
  },
  elements: {
    formButtonPrimary: 'bg-brand hover:bg-brand-hover text-sm normal-case',
    // Clerk separa el último método usado en su propio contenedor, así que la
    // cuadrícula de dos columnas va en la raíz y no en cada grupo.
    socialButtonsRoot: {
      display: 'grid',
      // auto-fit: con un solo proveedor (producción solo tiene Google) ocupa todo
      // el ancho; con dos quedan lado a lado.
      gridTemplateColumns: 'repeat(auto-fit, minmax(8rem, 1fr))',
      gap: '0.75rem',
    },
    socialButtons: { display: 'contents' },
    socialButtonsBlockButton: {
      minHeight: '6.5rem',
      padding: '0.875rem 0.5rem',
      borderRadius: '0.875rem',
      // Ícono arriba y nombre abajo
      '& *:has(> .cl-socialButtonsBlockButtonText)': {
        flexDirection: 'column',
        gap: '0.5rem',
      },
    },
    socialButtonsBlockButton__google: { order: -1 },
    socialButtonsBlockButtonArrow: { display: 'none' },
    socialButtonsProviderIcon: {
      width: '2rem',
      height: '2rem',
    },
    socialButtonsBlockButtonText: {
      fontSize: '0.9375rem',
      fontWeight: 600,
      whiteSpace: 'normal',
      textAlign: 'center',
    },
  },
};
