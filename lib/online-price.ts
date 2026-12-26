// La regla vive junto al Worker para que el panel y la tienda online cobren igual.
export {
  MAX_ONLINE_MARKUP,
  ONLINE_PRICE_ROUNDING,
  normalizeOnlineMarkup,
  normalizeOnlinePriceOverride,
  onlinePrice,
} from "../cloudflare-migration/src/utils/online-price";
