"use client";

import { useEffect } from "react";

/**
 * Hace que las tarjetas marcadas con `data-slide-in` entren por los lados
 * (ver globals.css) la primera vez que aparecen al bajar por la página.
 * Las que ya están en pantalla al cargar se muestran sin animación. Si el
 * navegador no tiene IntersectionObserver, no se esconde nada.
 */
export default function SlideInCards() {
  useEffect(() => {
    if (typeof IntersectionObserver === "undefined") return;
    const cards = Array.from(document.querySelectorAll<HTMLElement>("[data-slide-in]"));
    if (cards.length === 0) return;

    const viewport = window.innerHeight;
    for (const card of cards) {
      const r = card.getBoundingClientRect();
      if (r.top < viewport && r.bottom > 0) card.classList.add("is-in");
    }

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            entry.target.classList.add("is-in");
            observer.unobserve(entry.target);
          }
        }
      },
      // Se dispara cuando la tarjeta ya subió un poco dentro de la pantalla,
      // para que la entrada se alcance a ver.
      { threshold: 0, rootMargin: "0px 0px -12% 0px" },
    );
    for (const card of cards) {
      if (!card.classList.contains("is-in")) observer.observe(card);
    }

    const root = document.documentElement;
    root.classList.add("slide-in-ready");

    return () => {
      observer.disconnect();
      root.classList.remove("slide-in-ready");
    };
  }, []);

  return null;
}
