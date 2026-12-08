'use client';

import { useState, useEffect } from 'react';
import { useParams } from 'next/navigation';
import Image from 'next/image';
import Link from 'next/link';
import {
  getStoreConfig,
  getStoreProducts,
  getStoreCategories,
  StoreConfig,
  StoreProduct,
  StoreCategory,
  calculateDiscountedPrice,
  parseProductImages,
} from '@/lib/storefront-api';
import { formatCurrency } from '@/lib/utils';
import { useStoreCart } from '@/lib/storefront-cart';
import { matchesStoreSearch } from '@/lib/storefront-search';
import { AddToCartControl } from '@/components/store/add-to-cart-control';
import { flyToCart } from '@/lib/fly-to-cart';
import {
  Search,
  MapPin,
  Mail,
  Facebook,
  Instagram,
  Package,
  Filter,
  Truck,
  Shield,
  CreditCard,
  Clock,
  Tag,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Card, CardContent } from '@/components/ui/card';
import { StoreCarousel } from '@/components/store';
import { RemesaIA } from '@/components/store/remesa-ia';

import { storeTheme } from '@/lib/store-theme';
export default function StorefrontPage() {
  const params = useParams();
  const slug = params.slug as string;

  const [config, setConfig] = useState<StoreConfig | null>(null);
  const [products, setProducts] = useState<StoreProduct[]>([]);
  const [categories, setCategories] = useState<StoreCategory[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Filtros y búsqueda
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string | null>(null);
  const [showFilters, setShowFilters] = useState(false);

  // Todo el catálogo (para la sección "En oferta", aunque se filtre por categoría).
  const [allProducts, setAllProducts] = useState<StoreProduct[]>([]);

  // Carrito en vivo: cada tarjeta muestra "Agregar" o − cantidad +.
  const cart = useStoreCart(slug);
  const qtyInCart = (id: string) => cart.find((item) => item.id === id)?.quantity ?? 0;

  // Cuántos productos se muestran de golpe. El botón "Ver más" agrega otro
  // bloque. Se reinicia al buscar o cambiar de categoría.
  const PRODUCTS_PER_PAGE = 12;
  const [visibleCount, setVisibleCount] = useState(PRODUCTS_PER_PAGE);

  useEffect(() => {
    loadStore();
  }, [slug]);

  const loadStore = async () => {
    try {
      setLoading(true);
      setError(null);

      // Cargar configuración, productos y categorías en paralelo
      const [configData, productsData, categoriesData] = await Promise.all([
        getStoreConfig(slug),
        getStoreProducts(slug),
        getStoreCategories(slug),
      ]);

      setConfig(configData);
      setProducts(productsData);
      setAllProducts(productsData);
      setCategories(categoriesData);
    } catch (err) {
      console.error('Error loading store:', err);
      setError(err instanceof Error ? err.message : 'Error al cargar la tienda');
    } finally {
      setLoading(false);
    }
  };

  const loadProductsByCategory = async (categoryId: string | null) => {
    try {
      const productsData = await getStoreProducts(slug, categoryId || undefined);
      setProducts(productsData);
      setSelectedCategory(categoryId);
      setVisibleCount(PRODUCTS_PER_PAGE);
      // En móvil, cerrar el panel de categorías y llevar al usuario a la lista
      setShowFilters(false);
      // Scroll a la sección de productos con offset
      setTimeout(() => scrollToProducts(), 100);
    } catch (err) {
      console.error('Error loading products:', err);
    }
  };

  // Baja suavemente hacia la sección de productos. Deja un margen arriba para
  // que la barra fija de la tienda (68 px) no tape el título ni el buscador.
  const scrollToProducts = () => {
    requestAnimationFrame(() => {
      const section = document.getElementById('productos');
      if (!section) return;
      const headerOffset = 76; // barra de la tienda (68 px) + un respiro
      const top =
        section.getBoundingClientRect().top + window.scrollY - headerOffset;
      window.scrollTo({ top, behavior: 'smooth' });
    });
  };

  const handleSearchChange = (value: string) => {
    const wasEmpty = searchTerm.length === 0;
    setSearchTerm(value);
    // Cada búsqueda nueva vuelve a mostrar solo el primer bloque de resultados.
    setVisibleCount(PRODUCTS_PER_PAGE);
    // Si el buscador está fijo arriba y la grilla quedó más abajo, la trae.
    if (wasEmpty && value.length > 0) {
      const section = document.getElementById('productos');
      if (section && section.getBoundingClientRect().top > window.innerHeight * 0.6) scrollToProducts();
    }
  };

  // Filtrar y eliminar duplicados
  const filteredProducts = products
    .filter((product) => matchesStoreSearch(product, searchTerm))
    .filter((product, index, self) =>
      index === self.findIndex((p) => p.id === product.id)
    );

  // Lo que realmente se pinta en el grid (el tope actual).
  const visibleProducts = filteredProducts.slice(0, visibleCount);
  const hasMoreProducts = visibleCount < filteredProducts.length;

  // Productos en oferta con unidades disponibles (máx. 12, mayor descuento primero).
  const offerProducts = allProducts
    .filter((p) => (p.discount_percentage ?? 0) > 0 && p.stock >= 1)
    .filter((p, i, self) => self.findIndex((x) => x.id === p.id) === i)
    .sort((a, b) => (b.discount_percentage ?? 0) - (a.discount_percentage ?? 0))
    .slice(0, 12);


  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gray-50">
        <div className="text-center">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-brand mx-auto mb-4"></div>
          <p className="text-black">Cargando tienda...</p>
        </div>
      </div>
    );
  }

  if (error || !config) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gray-50">
        <div className="text-center max-w-md p-8">
          <Package className="h-16 w-16 text-black mx-auto mb-4" />
          <h1 className="text-2xl font-bold text-black mb-2">Tienda no encontrada</h1>
          <p className="text-black mb-4">
            {error || 'La tienda que buscas no existe o está inactiva'}
          </p>
          <Link href="/">
            <Button>Volver al inicio</Button>
          </Link>
        </div>
      </div>
    );
  }

  const primaryColor = storeTheme(config).primary;
  const secondaryColor = storeTheme(config).hover;

  return (
    <div className="relative bg-gray-50">
      {/* Hero con las imágenes de presentación */}
      <div className="relative">
        {/* Hero Section: carrusel si hay imágenes, banner único, o fallback */}
        {(() => {
        const carouselImages: string[] = (() => {
          try {
            const parsed = config.store_banner_images ? JSON.parse(config.store_banner_images) : [];
            return Array.isArray(parsed) ? parsed.filter(Boolean) : [];
          } catch { return []; }
        })();
        const allImages = carouselImages.length > 0
          ? carouselImages
          : config.store_banner_url
            ? [config.store_banner_url]
            : [];

        if (allImages.length > 0) {
          return (
            <StoreCarousel
              images={allImages}
              storeName={config.store_name || ''}
              storeDescription={config.store_description}
              primaryColor={primaryColor}
              secondaryColor={secondaryColor}
              onExploreClick={() => document.getElementById('productos')?.scrollIntoView({ behavior: 'smooth' })}
            />
          );
        }

        return (
          <div
            className="relative w-full py-14 md:py-20 lg:py-24 overflow-hidden"
            style={{ background: `linear-gradient(135deg, ${primaryColor}15 0%, ${secondaryColor}15 100%)` }}
          >
            <div className="absolute inset-0 opacity-10">
              <div className="absolute top-10 left-10 w-72 h-72 bg-brand/80 rounded-full blur-3xl"></div>
              <div className="absolute bottom-10 right-10 w-96 h-96 bg-brand/60 rounded-full blur-3xl"></div>
            </div>

            <div className="max-w-7xl mx-auto px-4 text-center relative z-10">
              <h1 className="text-4xl md:text-6xl font-bold mb-4 bg-gradient-to-r from-gray-900 to-gray-700 bg-clip-text text-transparent">
                {config.store_name}
              </h1>
              {config.store_description && (
                <p className="text-lg md:text-2xl text-gray-700 max-w-2xl mx-auto mb-8">
                  {config.store_description}
                </p>
              )}
              <Button
                size="lg"
                style={{ backgroundColor: primaryColor }}
                className="text-white hover:opacity-90 font-semibold shadow-xl px-8"
                onClick={() => document.getElementById('productos')?.scrollIntoView({ behavior: 'smooth' })}
              >
                Explorar Productos
              </Button>
            </div>
          </div>
        );
      })()}
      </div>

      {/* Sección de confianza */}
      <div className="max-w-7xl mx-auto px-4 py-6">
        <div className="grid grid-cols-1 lg:grid-cols-4 gap-6">
          {/* Sidebar - Categorías y filtros */}
          <div className="lg:col-span-1">
            
            <Button
              size="lg"
              className="w-full lg:hidden mb-4 bg-brand hover:bg-brand-hover text-white font-semibold shadow-md text-base"
              onClick={() => setShowFilters(!showFilters)}
            >
              <Filter className="h-5 w-5 mr-2" />
              {showFilters ? 'Ocultar categorías' : 'Filtrar por categorías'}
            </Button>

            <div className={`${showFilters ? 'block' : 'hidden'} lg:block space-y-4`}>
              {/* Categorías */}
              <Card>
                <CardContent className="pt-6">
                  <h2 className="font-bold text-lg mb-4">Categorías</h2>
                  <div className="space-y-2">
                    <button
                      onClick={() => loadProductsByCategory(null)}
                      className={`w-full text-left px-3 py-2 rounded-lg transition-colors ${
                        selectedCategory === null
                          ? 'font-semibold'
                          : 'text-black hover:bg-gray-100'
                      }`}
                      style={{
                        backgroundColor: selectedCategory === null ? primaryColor : 'transparent',
                        color: selectedCategory === null ? 'white' : 'inherit',
                      }}
                    >
                      Todos los productos
                    </button>
                    {categories.map((category) => (
                      <button
                        key={category.id}
                        onClick={() => loadProductsByCategory(category.id)}
                        className={`w-full text-left px-3 py-2 rounded-lg transition-colors flex justify-between items-center ${
                          selectedCategory === category.id
                            ? 'font-semibold'
                            : 'text-black hover:bg-gray-100'
                        }`}
                        style={{
                          backgroundColor:
                            selectedCategory === category.id ? primaryColor : 'transparent',
                          color: selectedCategory === category.id ? 'white' : 'inherit',
                        }}
                      >
                        <span>{category.name}</span>
                        <span className="text-sm">({category.product_count})</span>
                      </button>
                    ))}
                  </div>
                </CardContent>
              </Card>

              {/* Información de contacto */}
              {(config.store_phone || config.store_email || config.store_address) && (
                <Card id="info">
                  <CardContent className="pt-6">
                    <h2 className="font-bold text-lg mb-4">Información de la tienda</h2>
                    <div className="space-y-3 text-sm">
                      {config.store_email && (
                        <div className="flex items-start gap-2">
                          <Mail className="h-4 w-4 mt-0.5" style={{ color: primaryColor }} />
                          <span className="break-all">{config.store_email}</span>
                        </div>
                      )}
                      {config.store_address && (
                        <div className="flex items-start gap-2">
                          <MapPin className="h-4 w-4 mt-0.5" style={{ color: primaryColor }} />
                          <div>
                            <p>{config.store_address}</p>
                            {config.store_city && <p className="text-black">{config.store_city}</p>}
                          </div>
                        </div>
                      )}

                      {/* Cómo llegar: enlace de Maps del tendero, o búsqueda
                          por dirección si no configuró el enlace */}
                      {(config.store_maps_url || config.store_address) && (
                        <a
                          href={
                            config.store_maps_url ||
                            `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
                              `${config.store_address || ''} ${config.store_city || ''}`.trim()
                            )}`
                          }
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-2 px-3 py-2 rounded-lg text-sm font-medium text-white transition-opacity hover:opacity-90"
                          style={{ backgroundColor: primaryColor }}
                        >
                          <MapPin className="h-4 w-4" />
                          Cómo llegar
                        </a>
                      )}
                    </div>

                    {/* Redes sociales */}
                    {(config.store_facebook || config.store_instagram) && (
                      <div className="mt-4 pt-4 border-t">
                        <div className="flex gap-3">
                          {config.store_facebook && (
                            <a
                              href={config.store_facebook}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="p-2 rounded-full hover:bg-gray-100 transition-colors"
                              style={{ color: primaryColor }}
                            >
                              <Facebook className="h-5 w-5" />
                            </a>
                          )}
                          {config.store_instagram && (
                            <a
                              href={config.store_instagram}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="p-2 rounded-full hover:bg-gray-100 transition-colors"
                              style={{ color: primaryColor }}
                            >
                              <Instagram className="h-5 w-5" />
                            </a>
                          )}
                        </div>
                      </div>
                    )}
                  </CardContent>
                </Card>
              )}
            </div>
          </div>

          {/* Productos */}
          <div className="lg:col-span-3" id="productos">
            {config.ai_remesa_enabled && (
              <RemesaIA slug={slug} primaryColor={primaryColor} />
            )}

            {/* Título + buscador en la misma fila. Queda fijo justo debajo de la
                barra de la tienda (64 px + línea de 4 px) mientras se recorren
                los productos, así el buscador siempre se ve. */}
            <div className="sticky top-[68px] z-30 -mx-4 mb-6 flex flex-col gap-3 bg-gray-50/95 px-4 py-3 backdrop-blur-sm sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-baseline gap-3">
                <h2 className="text-2xl font-bold text-gray-900">
                  {selectedCategory
                    ? categories.find((c) => c.id === selectedCategory)?.name
                    : 'Todos los productos'}
                </h2>
                <p className="text-sm text-gray-600">{filteredProducts.length} productos</p>
              </div>
              <div className="relative w-full sm:w-72">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-5 w-5 -translate-y-1/2 text-gray-500" />
                <Input
                  type="search"
                  placeholder="Buscar productos..."
                  aria-label="Buscar productos"
                  value={searchTerm}
                  onChange={(e) => handleSearchChange(e.target.value)}
                  className="h-11 bg-white pl-10 text-gray-800"
                />
              </div>
            </div>

            {/* En oferta: solo en "Todos los productos" y sin búsqueda. */}
            {!selectedCategory && !searchTerm && offerProducts.length > 0 && (
              <section aria-labelledby="ofertas-titulo" className="mb-8">
                <div className="mb-3 flex items-center gap-2">
                  <Tag className="h-5 w-5 text-brand" />
                  <h2 id="ofertas-titulo" className="text-lg font-bold text-gray-900">
                    En oferta
                  </h2>
                </div>
                <div className="-mx-4 flex snap-x gap-3 overflow-x-auto px-4 pb-2">
                  {offerProducts.map((product) => {
                    const img = parseProductImages(product.images)[0];
                    const finalPrice = calculateDiscountedPrice(product.sale_price, product.discount_percentage!);
                    return (
                      <Link
                        key={product.id}
                        href={`/store/${slug}/product/${product.id}`}
                        className="w-40 shrink-0 snap-start overflow-hidden rounded-xl border bg-white sm:w-44"
                      >
                        <div data-product-image className="relative aspect-square bg-gray-50">
                          {img ? (
                            <Image src={img} alt={product.name} fill sizes="176px" className="object-cover" />
                          ) : (
                            <div className="flex h-full items-center justify-center">
                              <Package className="h-10 w-10 text-gray-300" />
                            </div>
                          )}
                          <span className="absolute right-2 top-2 rounded-md bg-brand px-2 py-0.5 text-xs font-bold text-white">
                            -{product.discount_percentage}%
                          </span>
                        </div>
                        <div className="p-3">
                          <p className="line-clamp-2 min-h-[2.5rem] text-sm font-medium text-gray-900">{product.name}</p>
                          <p className="mt-1 text-xs text-gray-400 line-through">{formatCurrency(product.sale_price)}</p>
                          <p className="text-base font-bold text-brand">{formatCurrency(finalPrice)}</p>
                          <AddToCartControl
                            slug={slug}
                            product={product}
                            quantity={qtyInCart(product.id)}
                            compact
                            className="mt-2"
                            onFirstAdd={(e) => {
                              const card = e.currentTarget.closest('a');
                              flyToCart(card?.querySelector<HTMLElement>('[data-product-image]') ?? null);
                            }}
                          />
                        </div>
                      </Link>
                    );
                  })}
                </div>
              </section>
            )}

            {filteredProducts.length === 0 ? (
              <div className="text-center py-12">
                <Package className="h-16 w-16 text-black mx-auto mb-4" />
                <p className="text-black text-lg">No hay productos disponibles</p>
                {(searchTerm || selectedCategory) && (
                  <Button
                    variant="outline"
                    className="mt-4 text-black"
                    onClick={() => {
                      setSearchTerm('');
                      loadProductsByCategory(null);
                    }}
                  >
                    Ver todos los productos
                  </Button>
                )}
              </div>
            ) : (
              <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4 md:gap-6">
                {visibleProducts.map((product) => {
                  const images = parseProductImages(product.images);
                  const hasOffer = Boolean(product.discount_percentage && product.discount_percentage > 0);
                  const originalPrice = product.sale_price;
                  const finalPrice = hasOffer
                    ? calculateDiscountedPrice(originalPrice, product.discount_percentage!)
                    : originalPrice;
                  const isLowStock = product.stock > 0 && product.stock <= 5;

                  return (
                    <Link key={product.id} href={`/store/${slug}/product/${product.id}`}>
                      <Card className="group hover:shadow-2xl hover:-translate-y-1 transition-all duration-300 cursor-pointer h-full overflow-hidden border-2 hover:border-gray-300">
                        <CardContent className="p-0">
                          {/* Imagen */}
                          <div
                            data-product-image
                            className="relative aspect-square bg-gradient-to-br from-gray-50 to-gray-100 overflow-hidden"
                          >
                            {hasOffer && (
                              <div className="absolute top-3 right-3 z-10 flex flex-col gap-1">
                                <div
                                  className="text-white px-3 py-1.5 rounded-lg text-xs md:text-sm font-bold shadow-lg flex items-center gap-1"
                                  style={{ backgroundColor: secondaryColor }}
                                >
                                  <Tag className="h-3 w-3" />
                                  -{product.discount_percentage}%
                                </div>
                              </div>
                            )}
                            {isLowStock && (
                              <div className="absolute top-3 left-3 z-10 bg-gray-900/80 text-white px-2 py-1 rounded-md text-xs font-semibold shadow-lg">
                                ¡Últimas unidades!
                              </div>
                            )}
                            {images.length > 0 ? (
                              <Image
                                src={images[0]}
                                alt={product.name}
                                fill
                                sizes="(max-width: 768px) 50vw, (max-width: 1024px) 33vw, 25vw"
                                className="object-cover group-hover:scale-110 transition-transform duration-500"
                              />
                            ) : (
                              <div className="w-full h-full flex items-center justify-center">
                                <Package className="h-16 w-16 text-gray-300 group-hover:scale-110 transition-transform" />
                              </div>
                            )}

                            {/* Overlay hover */}
                            <div className="absolute inset-0 bg-black/0 group-hover:bg-black/10 transition-all duration-300" />
                          </div>

                          {/* Info */}
                          <div className="p-4">
                            <h3 className="font-semibold text-sm md:text-base mb-3 line-clamp-2 text-gray-900 group-hover:text-gray-700 transition-colors">
                              {product.name}
                            </h3>

                            <div className="space-y-2">
                              {hasOffer && (
                                <div className="flex items-center gap-2">
                                  <p className="text-xs md:text-sm text-gray-400 line-through">
                                    {formatCurrency(originalPrice)}
                                  </p>
                                  <span className="text-xs bg-brand-light text-brand px-2 py-0.5 rounded-full font-medium">
                                    Ahorra {formatCurrency(originalPrice - finalPrice)}
                                  </span>
                                </div>
                              )}
                              <p
                                className="text-xl md:text-2xl font-bold"
                                style={{ color: hasOffer ? secondaryColor : primaryColor }}
                              >
                                {formatCurrency(finalPrice)}
                              </p>
                            </div>

                            <div className="mt-3 pt-3 border-t border-gray-100">
                              {product.stock > 0 ? (
                                <div className="flex items-center gap-1.5 text-xs">
                                  <div className={`w-2 h-2 rounded-full ${isLowStock ? 'bg-gray-400' : 'bg-brand'}`} />
                                  <span className={isLowStock ? 'text-gray-800 font-medium' : 'text-gray-600'}>
                                    {/* El stock está en paquetes; la tienda vende paquetes completos. */}
                                    {Math.floor(product.stock)} disponibles
                                  </span>
                                </div>
                              ) : (
                                <div className="flex items-center gap-1.5 text-xs">
                                  <div className="w-2 h-2 rounded-full bg-gray-300" />
                                  <span className="text-gray-500 font-medium">Agotado</span>
                                </div>
                              )}
                            </div>

                            <AddToCartControl

                              slug={slug}

                              product={product}

                              quantity={qtyInCart(product.id)}

                              className="mt-3"

                              onFirstAdd={(e) => {

                                // Recuadro de imagen de esta tarjeta → vuela al carrito

                                const card = e.currentTarget.closest('a');

                                flyToCart(card?.querySelector<HTMLElement>('[data-product-image]') ?? null);

                              }}

                            />
                          </div>
                        </CardContent>
                      </Card>
                    </Link>
                  );
                })}
              </div>
            )}

            {/* Ver más: revela otro bloque de productos sin recargar */}
            {hasMoreProducts && (
              <div className="mt-8 flex flex-col items-center gap-2">
                <Button
                  variant="outline"
                  size="lg"
                  className="px-8 text-gray-900"
                  onClick={() =>
                    setVisibleCount((prev) => prev + PRODUCTS_PER_PAGE)
                  }
                >
                  Ver más productos
                </Button>
                <p className="text-sm text-gray-500">
                  Mostrando {visibleProducts.length} de {filteredProducts.length}
                </p>
              </div>
            )}
          </div>
        </div>
      </div>

    </div>
  );
}
