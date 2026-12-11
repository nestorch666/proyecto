import { describe, expect, it } from "vitest";
import { PermissionError, StaffError } from "../repositories";
import {
  createMemoryRepos,
  type MemoryRepos,
  type StorageLike,
} from "./memoryRepos";
import { DEMO_ACCOUNTS, DEMO_ROLE_KEY, STAFF_STORAGE_KEY } from "./staffMemory";

const NOW = new Date("2026-12-04T15:00:00.000Z");

function fakeStorage(): StorageLike & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return {
    data,
    getItem: (k) => data.get(k) ?? null,
    setItem: (k, v) => void data.set(k, v),
    removeItem: (k) => void data.delete(k),
  };
}

function make(storage: StorageLike | null = null): MemoryRepos {
  let n = 0;
  return createMemoryRepos({
    storage,
    latencyMs: 0,
    now: () => NOW,
    idFactory: () => `new_${++n}`,
  });
}

async function firstProduct(repos: MemoryRepos) {
  const [first] = await repos.products.list();
  return first;
}

const actions = async (repos: MemoryRepos) =>
  (await repos.activity.list()).map((e) => e.action);

describe("demo: acceso y selector de rol", () => {
  it("por defecto entra como dueña activa", async () => {
    const repos = make();
    expect(repos.demoRole()).toBe("owner");
    expect(await repos.staff.myAccess()).toMatchObject({
      status: "active",
      role: "owner",
    });
  });

  it("el rol elegido se recuerda en el dispositivo", async () => {
    const storage = fakeStorage();
    make(storage).setDemoRole("seller");
    expect(storage.data.get(DEMO_ROLE_KEY)).toBe("seller");
    const again = make(storage);
    expect(again.demoRole()).toBe("seller");
    expect(await again.staff.myAccess()).toMatchObject({ role: "seller" });
  });

  it("el personal del demo persiste aparte de los datos de la tienda", async () => {
    const storage = fakeStorage();
    const repos = make(storage);
    await repos.staff.invite("nueva@test.dev", "seller");
    expect(storage.data.get(STAFF_STORAGE_KEY)).toContain("nueva@test.dev");
    expect(await make(storage).staff.listInvitations()).toHaveLength(1);
  });
});

describe("matriz de permisos en el mock (igual que RLS de 0011)", () => {
  it("vendedora: ve catálogo, vende y atiende clientes; no edita catálogo ni ajustes", async () => {
    const repos = make();
    const { product, variants } = await firstProduct(repos);
    repos.setDemoRole("seller");
    expect((await repos.products.list()).length).toBeGreaterThan(0);
    await expect(
      repos.products.save({ product: { ...product, price: 1 }, variants }),
    ).rejects.toBeInstanceOf(PermissionError);
    await expect(
      repos.products.updateStock(variants[0].id, 99),
    ).rejects.toBeInstanceOf(PermissionError);
    await expect(
      repos.products.importCatalog({ products: [], variants: [] }),
    ).rejects.toBeInstanceOf(PermissionError);
    await expect(
      repos.settings.update({ storeName: "X" }),
    ).rejects.toBeInstanceOf(PermissionError);
    await expect(repos.staff.listMembers()).rejects.toBeInstanceOf(
      PermissionError,
    );
    await expect(repos.activity.list()).rejects.toBeInstanceOf(PermissionError);
    // Lo que sí puede.
    expect((await repos.settings.get()).currency).toBe("NIO");
    const order = await repos.orders.create({
      channel: "tienda",
      items: [{ variantId: variants[0].id, qty: 1 }],
    });
    expect(order.status).toBe("quoted");
    await repos.customers.save({
      name: "Ana",
      phone: "+50588887777",
      tags: [],
    });
    expect((await repos.metrics.counts()).orders).toBeGreaterThan(0);
  });

  it("administradora de catálogo: edita catálogo; no ajustes, personal ni historial", async () => {
    const repos = make();
    const { product, variants } = await firstProduct(repos);
    repos.setDemoRole("catalog_manager");
    await repos.products.save({
      product: { ...product, price: product.price + 100 },
      variants,
    });
    await repos.products.updateStock(variants[0].id, 42);
    await expect(
      repos.settings.update({ catalogEnabled: true }),
    ).rejects.toBeInstanceOf(PermissionError);
    await expect(
      repos.staff.invite("x@test.dev", "seller"),
    ).rejects.toBeInstanceOf(PermissionError);
    await expect(repos.activity.list()).rejects.toBeInstanceOf(PermissionError);
  });

  it("suspendida: pierde todo, pero el catálogo público sigue abierto", async () => {
    const repos = make();
    await repos.settings.update({ catalogEnabled: true, slug: "demo-tienda" });
    await repos.staff.suspend(DEMO_ACCOUNTS.seller.userId);
    repos.setDemoRole("seller");
    expect(await repos.staff.myAccess()).toMatchObject({ status: "suspended" });
    await expect(repos.products.list()).rejects.toBeInstanceOf(PermissionError);
    await expect(repos.orders.list()).rejects.toBeInstanceOf(PermissionError);
    await expect(repos.settings.get()).rejects.toBeInstanceOf(PermissionError);
    expect(
      (await repos.publicCatalog.getCatalog("demo-tienda")).products.length,
    ).toBeGreaterThan(0);
  });
});

describe("personal (reglas de 0011)", () => {
  it("invitar, re-invitar con otro rol, revocar", async () => {
    const repos = make();
    await repos.staff.invite("  Nueva@Test.dev ", "seller");
    await repos.staff.invite("nueva@test.dev", "catalog_manager");
    const [inv] = await repos.staff.listInvitations();
    expect(inv).toMatchObject({
      email: "nueva@test.dev",
      role: "catalog_manager",
    });
    expect(await repos.staff.listInvitations()).toHaveLength(1);
    await repos.staff.revokeInvitation(inv.id);
    expect(await repos.staff.listInvitations()).toEqual([]);
    expect(await actions(repos)).toEqual([
      "invitation.revoked",
      "invitation.updated",
      "member.invited",
    ]);
  });

  it("correo inválido o que ya es parte de la tienda", async () => {
    const repos = make();
    await expect(repos.staff.invite("no-es-correo", "seller")).rejects.toThrow(
      StaffError,
    );
    await expect(
      repos.staff.invite(DEMO_ACCOUNTS.seller.email, "seller"),
    ).rejects.toMatchObject({ code: "already_member" });
  });

  it("no cambia su propio acceso ni el de una dueña", async () => {
    const repos = make();
    await expect(
      repos.staff.suspend(DEMO_ACCOUNTS.owner.userId),
    ).rejects.toMatchObject({ code: "cannot_change_self" });
    await expect(repos.staff.remove("no-existe")).rejects.toMatchObject({
      code: "not_found",
    });
  });

  it("cambiar rol, suspender, reactivar y quitar (con historial)", async () => {
    const repos = make();
    const id = DEMO_ACCOUNTS.seller.userId;
    await repos.staff.setRole(id, "catalog_manager");
    await repos.staff.suspend(id);
    await repos.staff.reactivate(id);
    const member = (await repos.staff.listMembers()).find(
      (m) => m.userId === id,
    );
    expect(member).toMatchObject({ role: "catalog_manager", status: "active" });
    await repos.staff.remove(id);
    expect(
      (await repos.staff.listMembers()).map((m) => m.userId),
    ).not.toContain(id);
    expect(await actions(repos)).toEqual([
      "member.removed",
      "member.reactivated",
      "member.suspended",
      "member.role_changed",
    ]);
  });

  it("dueñas primero y marca a la persona con sesión", async () => {
    const members = await make().staff.listMembers();
    expect(members.map((m) => m.role)).toEqual([
      "owner",
      "catalog_manager",
      "seller",
    ]);
    expect(members.filter((m) => m.isMe).map((m) => m.role)).toEqual(["owner"]);
  });

  it("quitada y vuelta a invitar: entra al aceptar", async () => {
    const repos = make();
    await repos.staff.remove(DEMO_ACCOUNTS.seller.userId);
    await repos.staff.invite(DEMO_ACCOUNTS.seller.email, "seller");
    repos.setDemoRole("seller");
    expect(await repos.staff.myAccess()).toMatchObject({ status: "invited" });
    await repos.staff.acceptInvitation();
    expect(await repos.staff.myAccess()).toMatchObject({
      status: "active",
      role: "seller",
    });
    repos.setDemoRole("owner");
    expect((await repos.activity.list())[0]).toMatchObject({
      action: "member.joined",
      actorEmail: DEMO_ACCOUNTS.seller.email,
    });
  });

  it("sin invitación ni tienda: none", async () => {
    const repos = make();
    await repos.staff.remove(DEMO_ACCOUNTS.seller.userId);
    repos.setDemoRole("seller");
    expect(await repos.staff.myAccess()).toEqual({ status: "none" });
  });
});

describe("historial en el mock (igual que los triggers de 0012)", () => {
  it("cambios de catálogo con quién los hizo", async () => {
    const repos = make();
    const { product, variants } = await firstProduct(repos);
    repos.setDemoRole("catalog_manager");
    await repos.products.save({
      product: { ...product, price: product.price + 500, active: false },
      variants: [
        { ...variants[0], stock: variants[0].stock + 3 },
        ...variants.slice(1),
      ],
    });
    repos.setDemoRole("owner");
    const list = await repos.activity.list();
    expect(list.map((e) => e.action).sort()).toEqual([
      "product.hidden",
      "product.price_changed",
      "variant.stock_changed",
    ]);
    expect(new Set(list.map((e) => e.actorEmail))).toEqual(
      new Set([DEMO_ACCOUNTS.catalog_manager.email]),
    );
  });

  it("el stock que mueven los pedidos no se anota", async () => {
    const repos = make();
    const { variants } = await firstProduct(repos);
    const v = variants.find((x) => x.stock > 0);
    if (!v) throw new Error("seed sin stock");
    const order = await repos.orders.create({
      channel: "tienda",
      status: "reserved",
      items: [{ variantId: v.id, qty: 1 }],
    });
    await repos.orders.transition(order.id, "cancelled");
    expect(await repos.activity.list()).toEqual([]);
    await repos.products.updateStock(v.id, v.stock + 1);
    expect(await actions(repos)).toEqual(["variant.stock_changed"]);
  });

  it("importar: una sola entrada", async () => {
    const repos = make();
    await repos.products.importCatalog({
      products: [
        {
          id: "imp-p",
          name: "Jean",
          category: "Jeans",
          price: 1000,
          active: true,
          createdAt: NOW.toISOString(),
        },
      ],
      variants: [
        {
          id: "imp-v1",
          productId: "imp-p",
          size: "M",
          color: "Azul",
          stock: 1,
        },
        {
          id: "imp-v2",
          productId: "imp-p",
          size: "L",
          color: "Azul",
          stock: 1,
        },
      ],
    });
    const list = await repos.activity.list();
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({
      action: "catalog.imported",
      details: { products: 1, variants: 2 },
    });
  });

  it("ajustes y catálogo público", async () => {
    const repos = make();
    // El demo empieza con el catálogo activo en /c/tienda-demo.
    await repos.settings.update({ catalogEnabled: false });
    await repos.settings.update({ catalogEnabled: true, slug: "mi-tienda" });
    await repos.settings.update({ storeName: "Otra" });
    expect(await actions(repos)).toEqual([
      "settings.updated",
      "catalog.link_changed",
      "catalog.enabled",
      "catalog.disabled",
    ]);
  });

  it("filtros: grupo, persona y paginación", async () => {
    const repos = make();
    await repos.settings.update({ storeName: "A" });
    await repos.staff.invite("x@test.dev", "seller");
    await repos.settings.update({ storeName: "B" });
    expect(
      (await repos.activity.list({ groups: ["member"] })).map((e) => e.action),
    ).toEqual(["member.invited"]);
    const page1 = await repos.activity.list({ limit: 2 });
    expect(page1).toHaveLength(2);
    const page2 = await repos.activity.list({ before: page1[1].id });
    expect(page2.map((e) => e.summary)).toEqual(["A"]);
    expect(await repos.activity.list({ actorEmail: "otra@test.dev" })).toEqual(
      [],
    );
  });

  it("reiniciar la demo también reinicia el personal y el historial", async () => {
    const repos = make();
    await repos.staff.remove(DEMO_ACCOUNTS.seller.userId);
    await repos.reset();
    expect(await repos.staff.listMembers()).toHaveLength(3);
    expect(await repos.activity.list()).toEqual([]);
  });
});

describe("renombrar categoría (11.4)", () => {
  it("cambia todas las prendas de la categoría y anota cada una", async () => {
    const repos = make();
    const [{ product }] = await repos.products.list();
    const from = product.category;
    const count = (await repos.products.list()).filter(
      (i) => i.product.category === from,
    ).length;
    expect(await repos.products.renameCategory(from, "  Nueva  ")).toEqual({
      updated: count,
    });
    const after = await repos.products.list();
    expect(after.filter((i) => i.product.category === from)).toEqual([]);
    expect(after.filter((i) => i.product.category === "Nueva")).toHaveLength(
      count,
    );
    const log = await repos.activity.list();
    expect(log).toHaveLength(count);
    expect(log[0].details).toEqual({ categoryFrom: from, categoryTo: "Nueva" });
  });

  it("vacía no se permite y la vendedora no puede", async () => {
    const repos = make();
    const [{ product }] = await repos.products.list();
    await expect(
      repos.products.renameCategory(product.category, "  "),
    ).rejects.toThrow();
    repos.setDemoRole("seller");
    await expect(
      repos.products.renameCategory(product.category, "X"),
    ).rejects.toBeInstanceOf(PermissionError);
  });
});
