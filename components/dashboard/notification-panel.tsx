'use client';

import { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@clerk/nextjs';
import { Bell, BellOff, Package, Award, TrendingUp, AlertCircle, Calendar, DollarSign, ShieldCheck, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Notification } from '@/lib/types';
import { getAllNotifications, getApprovalNotifications } from '@/lib/notification-helpers';
import {
  playBellSound,
  isNotificationSoundEnabled,
  setNotificationSoundEnabled,
} from '@/lib/notification-sound';
import {
  getSeenNotificationIds,
  markNotificationSeen,
  markNotificationsSeen,
} from '@/lib/seen-notifications';

/** Un empleado está esperando la respuesta: se revisa más seguido que el resto. */
const APPROVALS_POLL_MS = 60 * 1000;

interface NotificationPanelProps {
  /** Dueño de la tienda activa: ve lo que sus empleados le piden autorizar. */
  showApprovals?: boolean;
}

export function NotificationPanel({ showApprovals = false }: NotificationPanelProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [general, setGeneral] = useState<Notification[]>([]);
  const [approvals, setApprovals] = useState<Notification[]>([]);
  // Las autorizaciones van primero: hay un empleado esperando.
  const notifications = useMemo(
    () => (showApprovals ? [...approvals, ...general] : general),
    [showApprovals, approvals, general]
  );
  const [loading, setLoading] = useState(false);
  // Ids de notificaciones que el tendero ya abrió (vio individualmente). Se
  // persiste por dispositivo. El campaneo sigue mientras quede alguna sin ver;
  // abrir el panel NO marca nada: hay que hacer clic en cada notificación.
  const [seenIds, setSeenIds] = useState<Set<string>>(() => getSeenNotificationIds());
  // Clase de animación activa durante el campaneo (~900ms) y luego se limpia.
  const [ringing, setRinging] = useState(false);
  // Preferencia de sonido (por dispositivo). Lazy init: en SSR devuelve true.
  const [soundOn, setSoundOn] = useState(() => isNotificationSoundEnabled());
  const dropdownRef = useRef<HTMLDivElement>(null);
  const hasLoadedOnceRef = useRef(false);
  const router = useRouter();
  const { getToken } = useAuth();

  // Hay avisos sin ver si existe alguna notificación cuyo id no esté marcado.
  const unseenNotifications = notifications.filter((n) => !seenIds.has(n.id));
  const hasUnseen = unseenNotifications.length > 0;

  const loadNotifications = useCallback(async () => {
    if (!getToken) return;

    // Solo mostrar el spinner en la primera carga. Las recargas en segundo plano
    // (montaje, intervalo) son silenciosas para no parpadear el panel.
    if (!hasLoadedOnceRef.current) setLoading(true);
    try {
      const notifs = await getAllNotifications(getToken);
      setGeneral(notifs);
    } catch (error) {
      console.error('Error loading notifications:', error);
    } finally {
      hasLoadedOnceRef.current = true;
      setLoading(false);
    }
  }, [getToken]);

  const loadApprovals = useCallback(async () => {
    if (!showApprovals) return;
    try {
      setApprovals(await getApprovalNotifications(getToken));
    } catch {
      // Sin conexión: se conserva lo último y se reintenta en el siguiente ciclo.
    }
  }, [getToken, showApprovals]);

  useEffect(() => {
    if (!showApprovals) return;
    const check = () => {
      if (document.visibilityState === 'visible') loadApprovals();
    };
    check();
    const interval = setInterval(check, APPROVALS_POLL_MS);
    document.addEventListener('visibilitychange', check);
    return () => {
      clearInterval(interval);
      document.removeEventListener('visibilitychange', check);
    };
  }, [loadApprovals, showApprovals]);

  // Cargar notificaciones al montar (para que el badge de conteo aparezca sin
  // necesidad de abrir el panel) y refrescar periódicamente. Cada recarga hace
  // ~6 consultas a D1 (ventas, productos, clientes, etc.), así que un intervalo
  // corto multiplica el consumo de la base todo el día aunque nadie toque nada.
  // El aviso INSTANTÁNEO de pedidos web ya llega por Telegram; esta campana es un
  // respaldo dentro de la app, así que 5 minutos es más que suficiente. Además
  // recargamos al abrir el panel (efecto de abajo) para tener el dato fresco.
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    loadNotifications();
    const interval = setInterval(loadNotifications, 5 * 60 * 1000);
    return () => clearInterval(interval);
  }, [loadNotifications]);

  // Recargar al abrir, para tener el dato más fresco.
  useEffect(() => {
    if (isOpen) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      loadNotifications();
      loadApprovals();
    }
  }, [isOpen, loadNotifications, loadApprovals]);

  // Al abrir el panel, el tendero está VIENDO las notificaciones: marcamos todas
  // las actuales como vistas para que el campaneo y el sonido paren. Si más tarde
  // llega una notificación nueva (id distinto), volverá a sonar. Esto es lo que
  // el tendero espera: mirar el panel → dejar de sonar. (Antes había que hacer
  // clic en cada una, pero el clic navega fuera de la página, así que era
  // imposible marcarlas todas y el sonido nunca paraba.)
  useEffect(() => {
    if (isOpen && notifications.length > 0) {
      const ids = notifications.map((n) => n.id);
      markNotificationsSeen(ids);
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setSeenIds((prev) => {
        const next = new Set(prev);
        ids.forEach((id) => next.add(id));
        return next;
      });
    }
  }, [isOpen, notifications]);

  // Campaneo periódico: cada 10 segundos, mientras quede AL MENOS UNA
  // notificación sin ver, la campana "suena" (animación ~900ms) y reproduce el
  // tono. Sigue aunque el panel esté abierto: solo para cuando el tendero abre
  // (hace clic en) todas las notificaciones. Vuelve a sonar si llegan nuevas.
  useEffect(() => {
    if (!hasUnseen) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setRinging(false);
      return;
    }

    // Sonar una vez de inmediato al detectar avisos sin ver, y luego cada 10s.
    // NO suena al hacer clic en la campana, solo con el pulso periódico.
    const ring = () => {
      setRinging(true);
      playBellSound();
      setTimeout(() => setRinging(false), 950);
    };
    ring();
    const interval = setInterval(ring, 10 * 1000);
    return () => clearInterval(interval);
  }, [hasUnseen]);

  // Cerrar dropdown al hacer clic fuera
  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    }

    if (isOpen) {
      document.addEventListener('mousedown', handleClickOutside);
      return () => document.removeEventListener('mousedown', handleClickOutside);
    }
  }, [isOpen]);

  const markSeen = (id: string) => {
    markNotificationSeen(id);
    setSeenIds((prev) => new Set(prev).add(id));
  };

  const handleNotificationClick = (notification: Notification) => {
    // Abrir una notificación la marca como vista → detiene el campaneo si era
    // la última pendiente.
    markSeen(notification.id);
    if (notification.link) {
      router.push(notification.link);
      setIsOpen(false);
    }
  };

  const handleMarkAllSeen = () => {
    const ids = notifications.map((n) => n.id);
    markNotificationsSeen(ids);
    setSeenIds((prev) => {
      const next = new Set(prev);
      ids.forEach((id) => next.add(id));
      return next;
    });
  };

  const getNotificationIcon = (type: Notification['type']) => {
    switch (type) {
      case 'stock':
        return <Package className="h-5 w-5 text-brand" />;
      case 'expiration':
        return <Calendar className="h-5 w-5 text-brand" />;
      case 'debt':
        return <DollarSign className="h-5 w-5 text-brand" />;
      case 'loyalty':
        return <Award className="h-5 w-5 text-brand" />;
      case 'sale':
        return <TrendingUp className="h-5 w-5 text-brand" />;
      case 'approval':
        return <ShieldCheck className="h-5 w-5 text-brand" />;
      case 'system':
        return <AlertCircle className="h-5 w-5 text-brand" />;
      default:
        return <Bell className="h-5 w-5 text-gray-600" />;
    }
  };

  const getNotificationColor = (type: Notification['type']) => {
    switch (type) {
      case 'stock':
        return 'bg-brand-light/50 border-brand/40 hover:bg-brand-light';
      case 'expiration':
        return 'bg-brand-light/50 border-brand/40 hover:bg-brand-light';
      case 'debt':
        return 'bg-brand-light/50 border-brand/40 hover:bg-brand-light';
      case 'loyalty':
        return 'bg-brand-light/50 border-brand/40 hover:bg-brand-light';
      case 'sale':
        return 'bg-brand-light/50 border-brand/40 hover:bg-brand-light';
      case 'approval':
      case 'system':
        return 'bg-brand-light/50 border-brand/40 hover:bg-brand-light';
      default:
        return 'bg-gray-50 border-gray-200 hover:bg-gray-100';
    }
  };

  return (
    <div className="relative" ref={dropdownRef}>
      {/* Bell Button */}
      <Button
        variant="ghost"
        size="icon"
        className="relative"
        onClick={() => setIsOpen(!isOpen)}
      >
        <Bell className={`h-5 w-5 ${ringing ? 'bell-ring' : ''}`} />
        {/* El badge cuenta solo las notificaciones SIN VER; desaparece cuando el
            tendero ya las vio todas (abrió el panel). */}
        {unseenNotifications.length > 0 && (
          <span className="absolute -top-1 -right-1 bg-red-600 text-white text-xs rounded-full h-5 w-5 flex items-center justify-center font-semibold ring-2 ring-red-400/60">
            {unseenNotifications.length > 9 ? '9+' : unseenNotifications.length}
          </span>
        )}
      </Button>

      {/* Dropdown Panel.
          En móvil se fija al viewport (left/right con margen) para que quepa
          completo y no se salga por la izquierda. En desktop (sm+) se ancla a la
          campana como un dropdown normal. */}
      {isOpen && (
        <div className="fixed left-2 right-2 top-16 sm:absolute sm:left-auto sm:right-0 sm:top-auto sm:mt-2 sm:w-96 bg-white rounded-lg shadow-lg border border-gray-200 z-50">
          {/* Header */}
          <div className="flex items-center justify-between p-4 border-b">
            <h3 className="font-semibold text-gray-900">Notificaciones</h3>
            <div className="flex items-center gap-1">
              {/* Silenciar/activar el tono de campana (por dispositivo). */}
              <Button
                variant="ghost"
                size="sm"
                onClick={() => {
                  const next = !soundOn;
                  setSoundOn(next);
                  setNotificationSoundEnabled(next);
                  if (next) playBellSound(); // muestra cómo suena al activarlo
                }}
                className="h-6 w-6 p-0 text-gray-600"
                aria-label={soundOn ? 'Silenciar sonido' : 'Activar sonido'}
                title={soundOn ? 'Silenciar sonido de avisos' : 'Activar sonido de avisos'}
              >
                {soundOn ? <Bell className="h-4 w-4" /> : <BellOff className="h-4 w-4" />}
              </Button>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setIsOpen(false)}
                className="h-6 w-6 p-0"
              >
                <X className="h-4 w-4" />
              </Button>
            </div>
          </div>

          {/* Notifications List */}
          <div className="max-h-96 overflow-y-auto">
            {loading ? (
              <div className="p-8 text-center text-gray-500">
                <Bell className="h-8 w-8 mx-auto mb-2 opacity-50 animate-pulse" />
                <p className="text-sm">Cargando notificaciones...</p>
              </div>
            ) : notifications.length === 0 ? (
              <div className="p-8 text-center text-gray-500">
                <Bell className="h-12 w-12 mx-auto mb-3 opacity-30" />
                <p className="text-sm font-medium">No hay notificaciones</p>
                <p className="text-xs mt-1">Todo está en orden</p>
              </div>
            ) : (
              <div className="divide-y">
                {notifications.map((notification) => (
                  <button
                    key={notification.id}
                    onClick={() => handleNotificationClick(notification)}
                    className={`w-full p-4 text-left transition-colors border ${getNotificationColor(notification.type)}`}
                  >
                    <div className="flex gap-3">
                      <div className="flex-shrink-0 mt-0.5">
                        {getNotificationIcon(notification.type)}
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-start justify-between gap-2">
                          <p className="font-medium text-sm text-gray-900 flex items-center gap-1.5">
                            {!seenIds.has(notification.id) && (
                              <span
                                className="inline-block h-2 w-2 shrink-0 rounded-full bg-red-600"
                                aria-label="Sin ver"
                              />
                            )}
                            {notification.title}
                          </p>
                          {notification.count !== undefined && (
                            <span className="flex-shrink-0 bg-gray-900 text-white text-xs font-bold rounded-full px-2 py-0.5">
                              {notification.count}
                            </span>
                          )}
                        </div>
                        <p className="text-sm text-gray-600 mt-1 break-words">
                          {notification.message}
                        </p>
                        {notification.link && (
                          <p className="text-xs text-brand mt-2 font-medium">
                            Ver detalles →
                          </p>
                        )}
                      </div>
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Footer */}
          {notifications.length > 0 && (
            <div className="flex items-center gap-2 p-3 border-t bg-gray-50">
              {hasUnseen && (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={handleMarkAllSeen}
                  className="flex-1 text-sm text-brand hover:text-brand-hover"
                >
                  Marcar todas como vistas
                </Button>
              )}
              <Button
                variant="ghost"
                size="sm"
                onClick={() => {
                  loadNotifications();
                  loadApprovals();
                }}
                className="flex-1 text-sm"
              >
                Actualizar
              </Button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
