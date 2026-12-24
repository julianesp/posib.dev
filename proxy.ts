import { clerkMiddleware, createRouteMatcher } from '@clerk/nextjs/server'

const isPublicRoute = createRouteMatcher([
  '/sign-in(.*)',
  '/sign-up(.*)',
  '/',
  '/api/webhooks(.*)',
  '/api/public(.*)',
  // Ruta interna del cron de respaldo a Drive: la llama el Worker con
  // X-Cron-Secret (no hay sesión de Clerk). Se protege a sí misma con
  // CRON_SECRET. Solo /run — los de OAuth (connect/callback) sí usan sesión.
  '/api/backup/run',
  '/store(.*)',
  '/tienda(.*)',
  '/terminos(.*)',
  '/privacidad(.*)',
  // Enlace del correo de cuenta inactiva (eliminar o conservar sin iniciar sesión).
  '/cuenta/eliminar(.*)',
  '/acerca(.*)',
  '/contacto(.*)',
  '/funcionalidades(.*)',
  '/tienda-online(.*)',
  '/facturacion-electronica(.*)',
  '/precios(.*)',
  '/como-empezar(.*)',
  '/descargar(.*)',
  '/payment-confirmation(.*)',
  '/api/payments(.*)',
  '/manifest.webmanifest',
  '/robots.txt',
  // Sin esto el mapa del sitio redirigía a /sign-in y Google no podía leerlo.
  '/sitemap.xml',
  '/favicon.ico',
  '/sw.js',
  '/workbox-(.*)',
])

export default clerkMiddleware(async (auth, request) => {
  if (!isPublicRoute(request)) {
    await auth.protect({ unauthenticatedUrl: new URL('/sign-in', request.url).toString() })
  }
})

export const config = {
  matcher: [
    '/((?!_next|[^?]*\\.(?:html?|css|js(?!on)|jpe?g|webp|png|gif|svg|ttf|woff2?|ico|csv|docx?|xlsx?|zip|webmanifest)).*)',
    '/(api|trpc)(.*)',
  ],
}
