import { describe, expect, it } from "vitest";
import {
  photoRef,
  productActivity,
  settingsActivity,
  variantActivity,
} from "./activity";
import type { Product, StoreSettings, Variant } from "./schemas";

const product: Product = {
  id: "p1",
  name: "Blusa",
  category: "Tops",
  price: 10000,
  active: true,
  createdAt: "2026-01-01T00:00:00.000Z",
};
const variant: Variant = {
  id: "v1",
  productId: "p1",
  size: "M",
  color: "Azul",
  stock: 5,
};
const settings: StoreSettings = {
  storeName: "Tienda",
  currency: "NIO",
  locale: "es-NI",
  defaultDeliveryFee: 0,
  whatsappTemplate: "",
  reservationDays: 3,
  paymentInfo: "",
  catalogEnabled: false,
};

const actions = (list: { action: string }[]) => list.map((d) => d.action);

describe("historial · prendas (igual que el trigger de 0012)", () => {
  it("alta", () => {
    const [d] = productActivity(undefined, product);
    expect(d).toMatchObject({
      action: "product.created",
      entityType: "product",
      entityId: "p1",
      summary: "Blusa",
      details: { category: "Tops", price: 10000, wholesalePrice: null },
    });
  });

  it("guardar sin cambios no anota nada", () => {
    expect(productActivity(product, { ...product })).toEqual([]);
  });

  it("precio, publicar/ocultar, nombre y categoría", () => {
    expect(
      actions(
        productActivity(product, {
          ...product,
          price: 12000,
          active: false,
          name: "Blusa lino",
        }),
      ),
    ).toEqual(["product.price_changed", "product.hidden", "product.updated"]);
    expect(
      productActivity(product, { ...product, category: "Blusas" })[0].details,
    ).toEqual({ categoryFrom: "Tops", categoryTo: "Blusas" });
    expect(
      actions(productActivity({ ...product, active: false }, product)),
    ).toEqual(["product.published"]);
  });

  it("fotos: agregar, reemplazar y quitar", () => {
    const a = { ...product, photoUrl: "s/a.jpg" };
    const b = { ...product, photoUrl: "s/b.jpg" };
    expect(productActivity(product, a)[0]).toMatchObject({
      action: "product.photo_added",
      details: { from: null, to: "s/a.jpg" },
    });
    expect(actions(productActivity(a, b))).toEqual(["product.photo_replaced"]);
    expect(actions(productActivity(b, product))).toEqual([
      "product.photo_removed",
    ]);
  });

  it("las fotos locales del demo no se copian al historial", () => {
    expect(photoRef("data:image/jpeg;base64,AAAA")).toBe("(imagen local)");
    expect(photoRef(undefined)).toBeNull();
  });
});

describe("historial · variantes", () => {
  it("alta con su etiqueta", () => {
    expect(variantActivity(undefined, variant, "Blusa")[0]).toMatchObject({
      action: "variant.created",
      summary: "Blusa · M Azul",
      details: { productId: "p1", stock: 5 },
    });
  });

  it("stock manual, precio especial y talla/color", () => {
    const list = variantActivity(
      variant,
      { ...variant, stock: 8, priceOverride: 9000, color: "Rojo" },
      "Blusa",
    );
    expect(actions(list)).toEqual([
      "variant.stock_changed",
      "variant.price_changed",
      "variant.updated",
    ]);
    expect(list[0].details).toEqual({ productId: "p1", from: 5, to: 8 });
  });

  it("sin cambios no anota nada", () => {
    expect(variantActivity(variant, { ...variant }, "Blusa")).toEqual([]);
  });
});

describe("historial · ajustes y catálogo público", () => {
  it("activar el catálogo y cambiar el link", () => {
    const list = settingsActivity(
      settings,
      { ...settings, catalogEnabled: true, slug: "mi-tienda" },
      "s1",
    );
    expect(actions(list)).toEqual(["catalog.enabled", "catalog.link_changed"]);
    expect(list[1].details).toEqual({ from: null, to: "mi-tienda" });
  });

  it("otros ajustes: lista ordenada de campos", () => {
    const [d] = settingsActivity(
      settings,
      { ...settings, storeName: "Otra", reservationDays: 5 },
      "s1",
    );
    expect(d).toMatchObject({
      action: "settings.updated",
      summary: "Otra",
      details: { fields: ["reservationDays", "storeName"] },
    });
  });

  it("desactivar", () => {
    expect(
      actions(
        settingsActivity({ ...settings, catalogEnabled: true }, settings, "s1"),
      ),
    ).toEqual(["catalog.disabled"]);
  });
});
