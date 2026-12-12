import {
  CATALOG_PACK_UNITS,
  type CatalogPack,
  type OrderChannel,
  type OrderStatus,
  type PaymentMethod,
} from "./schemas";
import type { MemberRole, MemberStatus } from "./staff";

export const ORDER_STATUS_LABELS: Record<OrderStatus, string> = {
  inquiry: "Preguntó",
  quoted: "Cotizado",
  reserved: "Apartado",
  delivered: "Entregado",
  cancelled: "Cancelado",
};

export const ORDER_CHANNEL_LABELS: Record<OrderChannel, string> = {
  whatsapp: "WhatsApp",
  instagram: "Instagram",
  facebook: "Facebook",
  tienda: "Tienda",
  catalogo: "Catálogo",
};

export const PAYMENT_METHOD_LABELS: Record<PaymentMethod, string> = {
  efectivo: "Efectivo",
  transferencia: "Transferencia",
  pago_movil: "Pago móvil",
  otro: "Otro",
};

/** Presentaciones del catálogo público: [singular, plural, unidades]. */
export const CATALOG_PACK_LABELS: Record<
  CatalogPack,
  { singular: string; plural: string; units: number }
> = {
  unit: {
    singular: "unidad",
    plural: "unidades",
    units: CATALOG_PACK_UNITS.unit,
  },
  third: {
    singular: "tercio",
    plural: "tercios",
    units: CATALOG_PACK_UNITS.third,
  },
  half_dozen: {
    singular: "media docena",
    plural: "medias docenas",
    units: CATALOG_PACK_UNITS.half_dozen,
  },
  dozen: {
    singular: "docena",
    plural: "docenas",
    units: CATALOG_PACK_UNITS.dozen,
  },
};

/** Nota junto al precio del catálogo público (el mayorista se aplica al cotizar). */
export const CATALOG_PRICE_NOTE = "Por cantidad te damos precio especial";

export const CUSTOMER_TAG_LABELS: Record<string, string> = {
  minorista: "Minorista",
  mayorista: "Mayorista",
  frecuente: "Frecuente",
  vip: "VIP",
  envio_nacional: "Envío nacional",
};

/** Etiqueta legible para una etiqueta de cliente (las libres se muestran tal cual). */
export function customerTagLabel(tag: string): string {
  return CUSTOMER_TAG_LABELS[tag] ?? tag;
}

/** Glosario de métricas del panel. */
export const GLOSSARY = {
  closedSale: "Venta cerrada",
  reservedMoney: "Dinero en apartados",
  receivable: "Por cobrar",
  topSizes: "Tallas más consultadas",
  lowStock: "Stock bajo",
} as const;

/** Roles del personal (11.3). */
export const MEMBER_ROLE_LABELS: Record<MemberRole, string> = {
  owner: "Dueña",
  catalog_manager: "Administra catálogo",
  seller: "Vendedora",
};

export const MEMBER_ROLE_DESCRIPTIONS: Record<MemberRole, string> = {
  owner: "Todo: catálogo, ventas, ajustes, personal e historial.",
  catalog_manager:
    "Prendas, fotos, tallas, precios, existencias y publicación. También vende.",
  seller:
    "Cotiza, aparta, cobra y atiende clientes. Ve el catálogo sin editarlo.",
};

export const MEMBER_STATUS_LABELS: Record<MemberStatus, string> = {
  active: "Activa",
  suspended: "Suspendida",
};
