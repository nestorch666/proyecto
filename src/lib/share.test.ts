import { describe, expect, it, vi } from "vitest";
import {
  loadPhotoFile,
  photoFileName,
  type ShareEnv,
  shareProduct,
} from "./share";

const file = new File(["x"], "camisa.webp", { type: "image/webp" });

function env(over: Partial<ShareEnv> = {}) {
  const calls = {
    share: [] as ShareData[],
    opened: [] as string[],
  };
  const e: ShareEnv = {
    fetch: vi.fn(),
    share: async (d) => {
      calls.share.push(d);
    },
    canShare: () => true,
    openWhatsApp: (t) => calls.opened.push(t),
    ...over,
  };
  return { e, calls };
}

describe("10.1 · shareProduct", () => {
  it("con foto y soporte: comparte foto + texto", async () => {
    const { e, calls } = env();
    const out = await shareProduct({ text: "hola", file, hasPhoto: true }, e);
    expect(out).toEqual({ kind: "file" });
    expect(calls.share).toHaveLength(1);
    expect(calls.share[0]?.text).toBe("hola");
    expect(calls.share[0]?.files).toEqual([file]);
    expect(calls.opened).toEqual([]);
  });

  it("sin foto: solo texto y sin aviso (reason none)", async () => {
    const { e, calls } = env();
    const out = await shareProduct(
      { text: "hola", file: null, hasPhoto: false },
      e,
    );
    expect(out).toEqual({ kind: "text", reason: "none" });
    expect(calls.share).toEqual([{ text: "hola" }]);
  });

  it("la foto no cargó: texto y aviso (unavailable)", async () => {
    const { e, calls } = env();
    const out = await shareProduct(
      { text: "hola", file: null, hasPhoto: true },
      e,
    );
    expect(out).toEqual({ kind: "text", reason: "unavailable" });
    expect(calls.share).toEqual([{ text: "hola" }]);
  });

  it("el navegador no comparte archivos: texto y aviso (unsupported)", async () => {
    const { e, calls } = env({ canShare: () => false });
    const out = await shareProduct({ text: "hola", file, hasPhoto: true }, e);
    expect(out).toEqual({ kind: "text", reason: "unsupported" });
    expect(calls.share).toEqual([{ text: "hola" }]);
  });

  it("sin hoja de compartir: abre WhatsApp con el texto", async () => {
    const { e, calls } = env({ share: undefined, canShare: undefined });
    const out = await shareProduct({ text: "hola", file, hasPhoto: true }, e);
    expect(out).toEqual({ kind: "text", reason: "unsupported" });
    expect(calls.opened).toEqual(["hola"]);
  });

  it("cerrar la hoja no es un error ni abre otra cosa", async () => {
    const { e, calls } = env({
      share: async () => {
        throw new DOMException("cancel", "AbortError");
      },
    });
    const out = await shareProduct({ text: "hola", file, hasPhoto: true }, e);
    expect(out).toEqual({ kind: "cancelled" });
    expect(calls.opened).toEqual([]);
  });

  it("si compartir el archivo falla, cae al texto", async () => {
    let n = 0;
    const shared: ShareData[] = [];
    const { e } = env({
      share: async (d) => {
        n++;
        if (d.files) throw new DOMException("no", "NotAllowedError");
        shared.push(d);
      },
    });
    const out = await shareProduct({ text: "hola", file, hasPhoto: true }, e);
    expect(out).toEqual({ kind: "text", reason: "unsupported" });
    expect(n).toBe(2);
    expect(shared).toEqual([{ text: "hola" }]);
  });

  it("si todo falla, abre WhatsApp", async () => {
    const { e, calls } = env({
      share: async () => {
        throw new Error("boom");
      },
    });
    const out = await shareProduct({ text: "hola", file, hasPhoto: true }, e);
    expect(out.kind).toBe("text");
    expect(calls.opened).toEqual(["hola"]);
  });
});

describe("10.1 · loadPhotoFile", () => {
  const res = (body: BlobPart, type: string, ok = true) =>
    ({ ok, blob: async () => new Blob([body], { type }) }) as Response;

  it("descarga la imagen como archivo con nombre de la prenda", async () => {
    const f = await loadPhotoFile(
      "https://x/a.webp",
      "Camisa Ñandú",
      async () => res("img", "image/webp"),
    );
    expect(f?.name).toBe("camisa-nandu.webp");
    expect(f?.type).toBe("image/webp");
  });

  it("null si falla la red, responde error o no es una imagen", async () => {
    expect(
      await loadPhotoFile("u", "x", async () => {
        throw new Error("red");
      }),
    ).toBeNull();
    expect(
      await loadPhotoFile("u", "x", async () => res("", "image/png", false)),
    ).toBeNull();
    expect(
      await loadPhotoFile("u", "x", async () => res("<html>", "text/html")),
    ).toBeNull();
  });

  it("se rinde si la descarga se cuelga (timeout)", async () => {
    vi.useFakeTimers();
    try {
      const pending = loadPhotoFile(
        "u",
        "x",
        (_url, init) =>
          new Promise((_resolve, reject) => {
            init?.signal?.addEventListener("abort", () =>
              reject(new DOMException("abort", "AbortError")),
            );
          }),
      );
      await vi.advanceTimersByTimeAsync(8001);
      expect(await pending).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("10.1 · photoFileName", () => {
  it("sin acentos ni símbolos, y con extensión según el tipo", () => {
    expect(photoFileName("Blusa  lino & más!", "image/jpeg")).toBe(
      "blusa-lino-mas.jpg",
    );
    expect(photoFileName("!!!", "image/svg+xml")).toBe("prenda.svg");
  });
});
