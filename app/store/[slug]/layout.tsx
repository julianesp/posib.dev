import { Metadata } from 'next';
import { getStoreConfig } from '@/lib/storefront-api';
import { StoreLayoutWrapper, DemoWatermark } from '@/components/store';
import { isDemoStore } from '@/lib/storefront-demo';

interface StoreLayoutProps {
  children: React.ReactNode;
  params: Promise<{ slug: string }>;
}

// Qué tiendas son públicas lo decide el Worker con store_enabled (el
// superadmin la enciende/apaga desde /dashboard/admin/users): una tienda
// apagada responde 404 y las páginas muestran "tienda no encontrada".
export async function generateMetadata({ params }: StoreLayoutProps): Promise<Metadata> {
  try {
    const { slug } = await params;
    const config = await getStoreConfig(slug);

    return {
      title: config.store_name || 'Tienda Online',
      description: config.store_description || 'Bienvenido a nuestra tienda online',
    };
  } catch {
    return {
      title: 'Tienda no encontrada',
      description: 'La tienda que buscas no existe o está inactiva',
    };
  }
}

export default async function StoreLayout({ children, params }: StoreLayoutProps) {
  const { slug } = await params;
  const demo = isDemoStore(slug);

  return (
    <>
      {demo && <DemoWatermark />}
      <StoreLayoutWrapper>{children}</StoreLayoutWrapper>
    </>
  );
}
