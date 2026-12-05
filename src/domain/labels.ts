import type { OrderChannel, OrderStatus, PaymentMethod } from "./schemas";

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
};

export const PAYMENT_METHOD_LABELS: Record<PaymentMethod, string> = {
  efectivo: "Efectivo",
  transferencia: "Transferencia",
  pago_movil: "Pago móvil",
  otro: "Otro",
};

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
