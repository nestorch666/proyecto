import { describe, expect, it } from "vitest";
import { activityFromRow } from "./staffRepo";

const row = {
  id: 42,
  store_id: "s1",
  actor_id: null,
  actor_email: null,
  action: "product.price_changed",
  entity_type: "product",
  entity_id: "p1",
  summary: "Blusa",
  details: { from: 1000, to: 1200 },
  created_at: "2026-12-11T10:00:00+00:00",
};

describe("historial: fila de activity_log → dominio", () => {
  it("id como texto y detalles tal cual", () => {
    expect(activityFromRow(row)).toEqual({
      id: "42",
      actorId: null,
      actorEmail: null,
      action: "product.price_changed",
      entityType: "product",
      entityId: "p1",
      summary: "Blusa",
      details: { from: 1000, to: 1200 },
      createdAt: "2026-12-11T10:00:00+00:00",
    });
  });

  it("detalles que no son objeto quedan vacíos", () => {
    expect(activityFromRow({ ...row, details: [1, 2] }).details).toEqual({});
    expect(activityFromRow({ ...row, details: null }).details).toEqual({});
  });
});
