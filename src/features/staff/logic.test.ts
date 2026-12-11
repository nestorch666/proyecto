import { describe, expect, it } from "vitest";
import type { ActivityEntry } from "../../domain/staff";
import {
  actorLabel,
  buildInviteMessage,
  dayLabel,
  describeActivity,
  groupByDay,
} from "./logic";

const money = (c: number) => `$${(c / 100).toFixed(2)}`;
const e = (
  action: string,
  details: Record<string, unknown> = {},
  summary: string | null = "Blusa",
  createdAt = "2026-12-11T15:00:00.000Z",
): ActivityEntry => ({
  id: "1",
  actorId: "u1",
  actorEmail: "a@test.dev",
  action,
  entityType: action.split(".")[0],
  entityId: "x",
  summary,
  details,
  createdAt,
});
const view = (entry: ActivityEntry) => describeActivity(entry, money);

describe("describeActivity: cada acción de 0012 tiene texto", () => {
  it("prendas", () => {
    expect(view(e("product.created")).title).toBe("Creó la prenda “Blusa”");
    expect(
      view(
        e("product.price_changed", {
          from: 1000,
          to: 1200,
          wholesaleFrom: null,
          wholesaleTo: null,
        }),
      ),
    ).toEqual({
      title: "Cambió el precio de “Blusa”",
      detail: "$10.00 → $12.00",
      group: "catalog",
    });
    expect(
      view(
        e("product.price_changed", {
          from: 1000,
          to: 1000,
          wholesaleFrom: null,
          wholesaleTo: 800,
        }),
      ).detail,
    ).toBe("$10.00 → $10.00 · Mayorista: sin precio → $8.00");
    expect(view(e("product.hidden")).title).toBe("Ocultó “Blusa”");
    expect(view(e("product.published")).title).toBe("Publicó “Blusa”");
    expect(view(e("product.photo_added")).title).toBe("Agregó foto a “Blusa”");
    expect(view(e("product.photo_replaced")).title).toBe(
      "Cambió la foto de “Blusa”",
    );
    expect(view(e("product.photo_removed")).title).toBe(
      "Quitó la foto de “Blusa”",
    );
    expect(
      view(
        e("product.updated", {
          nameFrom: "Blusita",
          categoryFrom: "Tops",
          categoryTo: "Blusas",
        }),
      ).detail,
    ).toBe("Antes se llamaba “Blusita” · Categoría: Tops → Blusas");
  });

  it("variantes e importación", () => {
    const label = "Blusa · M Azul";
    expect(
      view(e("variant.stock_changed", { from: 5, to: 8 }, label)),
    ).toMatchObject({
      title: "Ajustó el stock de Blusa · M Azul",
      detail: "5 → 8",
    });
    expect(view(e("variant.created", { stock: 3 }, label)).detail).toBe(
      "Stock inicial: 3",
    );
    expect(
      view(e("variant.price_changed", { from: null, to: 900 }, label)).detail,
    ).toBe("sin precio → $9.00");
    expect(
      view(e("variant.updated", { sizeFrom: "S", colorFrom: "Rojo" }, label))
        .detail,
    ).toBe("Antes: S Rojo");
    expect(
      view(e("catalog.imported", { products: 1, variants: 4 }, null)).detail,
    ).toBe("1 prenda nueva, 4 variantes");
  });

  it("ajustes y catálogo público", () => {
    expect(view(e("catalog.enabled")).title).toBe("Activó el catálogo público");
    expect(view(e("catalog.disabled")).group).toBe("settings");
    expect(
      view(e("catalog.link_changed", { from: null, to: "mi-tienda" })).detail,
    ).toBe("sin link → /c/mi-tienda");
    expect(
      view(e("settings.updated", { fields: ["reservationDays", "storeName"] }))
        .detail,
    ).toBe("Cambió: días de apartado, nombre");
  });

  it("personal", () => {
    const who = "n@test.dev";
    expect(view(e("member.invited", { role: "seller" }, who))).toEqual({
      title: "Invitó a n@test.dev",
      detail: "Como Vendedora",
      group: "staff",
    });
    expect(
      view(
        e(
          "member.role_changed",
          { from: "seller", to: "catalog_manager" },
          who,
        ),
      ).detail,
    ).toBe("Vendedora → Administra catálogo");
    expect(view(e("member.joined", { role: "seller" }, who)).title).toBe(
      "n@test.dev entró a la tienda",
    );
    expect(view(e("member.suspended", {}, who)).title).toBe(
      "Suspendió a n@test.dev",
    );
    expect(view(e("member.reactivated", {}, who)).title).toBe(
      "Reactivó a n@test.dev",
    );
    expect(view(e("member.removed", {}, who)).title).toBe(
      "Quitó a n@test.dev de la tienda",
    );
    expect(view(e("invitation.revoked", {}, who)).title).toBe(
      "Revocó la invitación de n@test.dev",
    );
    expect(
      view(
        e("invitation.updated", { from: "seller", to: "catalog_manager" }, who),
      ).detail,
    ).toBe("Vendedora → Administra catálogo");
  });

  it("acción desconocida o detalles raros no rompen", () => {
    expect(view(e("future.thing")).group).toBe("other");
    expect(view(e("variant.stock_changed", { from: "x" })).detail).toBe(
      "? → ?",
    );
    expect(
      view(e("settings.updated", { fields: "nope" })).detail,
    ).toBeUndefined();
  });
});

describe("quién y cuándo", () => {
  it("correo, Tú o Sistema", () => {
    expect(actorLabel(e("product.created"))).toBe("a@test.dev");
    expect(actorLabel(e("product.created"), "A@test.dev")).toBe("Tú");
    expect(actorLabel({ ...e("product.created"), actorEmail: null })).toBe(
      "Sistema",
    );
  });

  it("agrupa por día local conservando el orden", () => {
    const list = [
      e("a.b", {}, "1", "2026-12-11T18:00:00"),
      e("a.b", {}, "2", "2026-12-11T09:00:00"),
      e("a.b", {}, "3", "2026-12-10T20:00:00"),
    ];
    expect(groupByDay(list).map((g) => [g.day, g.items.length])).toEqual([
      ["2026-12-11", 2],
      ["2026-12-10", 1],
    ]);
  });

  it("Hoy, Ayer o la fecha", () => {
    const now = new Date(2026, 11, 11, 10);
    expect(dayLabel("2026-12-11", now)).toBe("Hoy");
    expect(dayLabel("2026-12-10", now)).toBe("Ayer");
    expect(dayLabel("2026-12-01", now)).toMatch(/1 de diciembre/);
  });
});

describe("mensaje de invitación", () => {
  it("explica cómo entrar con el correo invitado", () => {
    const text = buildInviteMessage({
      storeName: "Casa Urbana",
      email: "n@test.dev",
      role: "catalog_manager",
      appUrl: "https://crm.example/acceso",
    });
    expect(text).toContain("Casa Urbana como Administra catálogo");
    expect(text).toContain("https://crm.example/acceso");
    expect(text).toContain("n@test.dev");
    expect(text).toContain("código de 6 dígitos");
  });
});
