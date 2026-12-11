import type { Product, StoreSettings, Variant } from "./schemas";

/**
 * Qué anota el historial ante cada cambio. Es la especificación que siguen los triggers
 * de `0012_activity_log.sql` (mismas acciones, mismos detalles); el mock la usa tal cual.
 */
export type ActivityDraft = {
  action: string;
  entityType: string;
  entityId: string | null;
  summary: string | null;
  details: Record<string, unknown>;
};

const draft = (
  action: string,
  entityType: string,
  entityId: string | null,
  summary: string | null,
  details: Record<string, unknown> = {},
): ActivityDraft => ({ action, entityType, entityId, summary, details });

/** Las fotos del modo demo pueden ser `data:` enormes: se anota solo que había una. */
export function photoRef(url: string | undefined): string | null {
  if (!url) return null;
  return url.startsWith("data:") ? "(imagen local)" : url;
}

export function productActivity(
  before: Product | undefined,
  after: Product,
): ActivityDraft[] {
  const e = (action: string, details?: Record<string, unknown>) =>
    draft(action, "product", after.id, after.name, details);
  if (!before) {
    return [
      e("product.created", {
        category: after.category,
        price: after.price,
        wholesalePrice: after.wholesalePrice ?? null,
        active: after.active,
        photo: after.photoUrl !== undefined,
      }),
    ];
  }
  const out: ActivityDraft[] = [];
  if (
    before.price !== after.price ||
    before.wholesalePrice !== after.wholesalePrice
  ) {
    out.push(
      e("product.price_changed", {
        from: before.price,
        to: after.price,
        wholesaleFrom: before.wholesalePrice ?? null,
        wholesaleTo: after.wholesalePrice ?? null,
      }),
    );
  }
  if (before.active !== after.active) {
    out.push(e(after.active ? "product.published" : "product.hidden"));
  }
  if (before.photoUrl !== after.photoUrl) {
    const action = !before.photoUrl
      ? "product.photo_added"
      : !after.photoUrl
        ? "product.photo_removed"
        : "product.photo_replaced";
    out.push(
      e(action, {
        from: photoRef(before.photoUrl),
        to: photoRef(after.photoUrl),
      }),
    );
  }
  if (before.name !== after.name || before.category !== after.category) {
    const details: Record<string, unknown> = {};
    if (before.name !== after.name) details.nameFrom = before.name;
    if (before.category !== after.category) {
      details.categoryFrom = before.category;
      details.categoryTo = after.category;
    }
    out.push(e("product.updated", details));
  }
  return out;
}

export function variantLabel(productName: string, v: Variant): string {
  return `${productName} · ${v.size} ${v.color}`;
}

/** Cambios de una variante. El stock que mueven los pedidos NO pasa por aquí. */
export function variantActivity(
  before: Variant | undefined,
  after: Variant,
  productName: string,
): ActivityDraft[] {
  const e = (action: string, details: Record<string, unknown>) =>
    draft(action, "variant", after.id, variantLabel(productName, after), {
      productId: after.productId,
      ...details,
    });
  if (!before) return [e("variant.created", { stock: after.stock })];
  const out: ActivityDraft[] = [];
  if (before.stock !== after.stock) {
    out.push(
      e("variant.stock_changed", { from: before.stock, to: after.stock }),
    );
  }
  if (before.priceOverride !== after.priceOverride) {
    out.push(
      e("variant.price_changed", {
        from: before.priceOverride ?? null,
        to: after.priceOverride ?? null,
      }),
    );
  }
  if (before.size !== after.size || before.color !== after.color) {
    out.push(
      e("variant.updated", { sizeFrom: before.size, colorFrom: before.color }),
    );
  }
  return out;
}

const SETTINGS_FIELDS = [
  "currency",
  "defaultDeliveryFee",
  "locale",
  "paymentInfo",
  "reservationDays",
  "storeName",
  "whatsappPhone",
  "whatsappTemplate",
] as const satisfies readonly (keyof StoreSettings)[];

export function settingsActivity(
  before: StoreSettings,
  after: StoreSettings,
  storeId: string,
): ActivityDraft[] {
  const out: ActivityDraft[] = [];
  const slug = after.slug ?? null;
  if (before.catalogEnabled !== after.catalogEnabled) {
    out.push(
      draft(
        after.catalogEnabled ? "catalog.enabled" : "catalog.disabled",
        "settings",
        storeId,
        slug,
      ),
    );
  }
  if (before.slug !== after.slug) {
    out.push(
      draft("catalog.link_changed", "settings", storeId, slug, {
        from: before.slug ?? null,
        to: slug,
      }),
    );
  }
  const fields = SETTINGS_FIELDS.filter((f) => before[f] !== after[f]);
  if (fields.length > 0) {
    out.push(
      draft("settings.updated", "settings", storeId, after.storeName, {
        fields,
      }),
    );
  }
  return out;
}
