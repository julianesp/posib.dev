'use client';

// "Mostrar mi tienda en posib.dev": el tendero pide aparecer en la página de
// inicio ("Tiendas que ya confían en posib.dev"). El superadmin lo aprueba y le
// llega aviso por Telegram. Ver cloudflare-migration/src/routes/landing-listings.ts.

import { useEffect, useRef, useState } from 'react';
import { useAuth } from '@clerk/nextjs';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/config/collapsible-card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Globe, Loader2, Store, Upload, X } from 'lucide-react';
import { toast } from 'sonner';
import {
  getMyLandingListing,
  saveMyLandingListing,
  type LandingListing,
} from '@/lib/cloudflare-api';

const STATUS_TEXT: Record<string, { label: string; className: string; help: string }> = {
  pending: {
    label: 'En revisión',
    className: 'bg-amber-100 text-amber-800',
    help: 'Recibimos tu solicitud. Te avisaremos cuando tu tienda aparezca en posib.dev.',
  },
  approved: {
    label: 'Publicada',
    className: 'bg-green-100 text-green-800',
    help: 'Tu tienda aparece en la página de inicio de posib.dev.',
  },
  rejected: {
    label: 'No aprobada',
    className: 'bg-red-100 text-red-800',
    help: 'Revisa la foto y el municipio y vuelve a enviarla.',
  },
};

export function LandingListingConfig() {
  const { getToken } = useAuth();
  const [listing, setListing] = useState<LandingListing | null>(null);
  const [location, setLocation] = useState('');
  const [image, setImage] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    let cancelled = false;
    getMyLandingListing(getToken)
      .then((data) => {
        if (cancelled) return;
        setListing(data);
        setLocation(data.location || data.suggested_location || '');
        setImage(data.image_url || data.suggested_image_url || null);
      })
      .catch((error) => console.error('Error cargando publicación en posib.dev:', error));
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const upload = async (file: File) => {
    if (!file.type.startsWith('image/')) return toast.error('El archivo debe ser una foto');
    if (file.size > 5 * 1024 * 1024) return toast.error('La foto no debe superar 5MB');
    setUploading(true);
    try {
      const formData = new FormData();
      formData.append('file', file);
      const res = await fetch('/api/upload-image', { method: 'POST', body: formData });
      const data = await res.json();
      if (!res.ok || !data.secure_url) throw new Error(data.error || 'Error al subir la foto');
      setImage(data.secure_url);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Error al subir la foto');
    } finally {
      setUploading(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  const save = async (publish: boolean) => {
    if (publish && !location.trim()) return toast.error('Escribe el municipio de tu tienda');
    setSaving(true);
    try {
      const data = await saveMyLandingListing(
        publish ? { publish: true, location: location.trim(), image_url: image } : { publish: false },
        getToken,
      );
      setListing(data);
      toast.success(publish ? 'Solicitud enviada. Te avisaremos cuando esté publicada.' : 'Tu tienda ya no aparece en posib.dev');
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'No se pudo guardar');
    } finally {
      setSaving(false);
    }
  };

  if (!listing) return null;
  const status = listing.status ? STATUS_TEXT[listing.status] : null;
  const changed =
    (location.trim() || null) !== (listing.location || null) || (image || null) !== (listing.image_url || null);

  return (
    <Card defaultOpen>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Globe className="h-5 w-5 text-brand" />
          Mostrar mi tienda en posib.dev
          {status && (
            <span className={`ml-1 rounded-full px-2 py-0.5 text-xs font-medium ${status.className}`}>
              {status.label}
            </span>
          )}
        </CardTitle>
        <CardDescription>
          Tu tienda aparece en la página de inicio, en &ldquo;Tiendas que ya confían en posib.dev&rdquo;, con su
          nombre, foto y municipio. Es gratis y la puedes quitar cuando quieras.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-2">
        {status && <p className="text-sm text-gray-700">{status.help}</p>}

        <div className="flex flex-col sm:flex-row gap-3">
          {/* Vista previa de la tarjeta */}
          <div className="flex flex-col items-center text-center w-28 shrink-0 self-center sm:self-start">
            <div className="relative w-24 h-24 rounded-xl overflow-hidden bg-gray-800 border flex items-center justify-center">
              {image ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={image} alt="Foto de la tienda" className="h-full w-full object-cover" />
              ) : (
                <Store className="h-10 w-10 text-white" />
              )}
              {image && (
                <button
                  type="button"
                  onClick={() => setImage(null)}
                  aria-label="Quitar foto"
                  className="absolute right-1 top-1 rounded-full bg-black/60 p-1 text-white cursor-pointer"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
            <p className="mt-1.5 font-semibold text-sm leading-tight">{listing.store_name}</p>
            <p className="text-xs text-gray-600">{location || 'Municipio'}</p>
          </div>

          <div className="flex-1 space-y-2">
            <div className="space-y-1">
              <Label htmlFor="landing_location">Municipio</Label>
              <Input
                id="landing_location"
                value={location}
                onChange={(e) => setLocation(e.target.value)}
                placeholder="Ej: Sibundoy, Putumayo"
                maxLength={80}
              />
            </div>
            <div className="space-y-1">
              <Label>Foto de la tienda (la fachada se ve mejor)</Label>
              <input
                ref={fileRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => e.target.files?.[0] && upload(e.target.files[0])}
              />
              <Button type="button" variant="outline" onClick={() => fileRef.current?.click()} disabled={uploading}>
                {uploading ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Upload className="mr-2 h-4 w-4" />}
                {image ? 'Cambiar foto' : 'Subir foto'}
              </Button>
            </div>
            <p className="text-xs text-gray-500">
              El nombre es el de tu tienda en Configuración. Antes de publicarla la revisamos.
            </p>
            <div className="flex flex-wrap gap-2">
              {(!listing.status || listing.status === 'rejected' || changed) && (
                <Button className="bg-brand hover:bg-brand-hover" onClick={() => save(true)} disabled={saving || uploading}>
                  {saving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                  {listing.status && listing.status !== 'rejected' ? 'Enviar cambios' : 'Quiero aparecer en posib.dev'}
                </Button>
              )}
              {listing.status && listing.status !== 'rejected' && (
                <Button variant="outline" onClick={() => save(false)} disabled={saving}>
                  Quitar de posib.dev
                </Button>
              )}
            </div>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
