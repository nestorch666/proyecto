import { z } from "zod";
import { ProductSchema, VariantSchema } from "../../domain/schemas";
import { getSupabase } from "../../lib/supabase";
import {
  NotFoundError,
  type ProductsRepo,
  type ProductWithVariants,
} from "../repositories";
import { getActiveStoreId } from "./context";
import {
  productFromRow,
  productToInsert,
  productToUpdate,
  variantFromRow,
  variantToInsert,
  variantToUpdate,
} from "./mappers";
import { deleteProductPhoto, isLocalPhoto, uploadProductPhoto } from "./photos";
import type { Json, Tables } from "./types";

const ImportResultSchema = z.object({
  products: z.number().int().min(0),
  variants: z.number().int().min(0),
});

type ProductRow = Tables<"products"> & { variants: Tables<"variants">[] };

function fromRow(row: ProductRow): ProductWithVariants {
  const { variants, ...product } = row;
  return {
    product: productFromRow(product),
    variants: variants.map(variantFromRow),
  };
}

const SELECT = "*, variants(*)";

export function createSupabaseProductsRepo(): ProductsRepo {
  return {
    async list() {
      const { data, error } = await getSupabase()
        .from("products")
        .select(SELECT)
        .order("created_at", { ascending: false })
        .order("created_at", { referencedTable: "variants", ascending: true })
        .returns<ProductRow[]>();
      if (error) throw error;
      return data.map(fromRow);
    },

    async get(id) {
      const { data, error } = await getSupabase()
        .from("products")
        .select(SELECT)
        .eq("id", id)
        .order("created_at", { referencedTable: "variants", ascending: true })
        .returns<ProductRow[]>()
        .maybeSingle();
      if (error) throw error;
      if (!data) throw new NotFoundError("Producto", id);
      return fromRow(data);
    },

    /**
     * Alta o edición de producto y variantes (como el mock: no borra variantes que no
     * vengan). Una foto nueva (URL local) se comprime y sube antes de guardar; si
     * falla algo después, repetir el guardado converge (mismos ids).
     */
    async save(input) {
      const sb = getSupabase();
      const storeId = await getActiveStoreId();
      let product = ProductSchema.parse(input.product);
      const variants = input.variants.map((v) =>
        VariantSchema.parse({ ...v, productId: product.id }),
      );

      const existing = await sb
        .from("products")
        .select("id, photo_url")
        .eq("id", product.id)
        .maybeSingle();
      if (existing.error) throw existing.error;
      const previousPhoto = existing.data?.photo_url ?? undefined;

      if (product.photoUrl && isLocalPhoto(product.photoUrl)) {
        product = {
          ...product,
          photoUrl: await uploadProductPhoto(storeId, product.photoUrl),
        };
      }

      if (existing.data) {
        const { error } = await sb
          .from("products")
          .update(productToUpdate(product))
          .eq("id", product.id);
        if (error) throw error;
      } else {
        const { error } = await sb
          .from("products")
          .insert(productToInsert(product, storeId));
        if (error) throw error;
      }

      const current = await sb
        .from("variants")
        .select("id")
        .eq("product_id", product.id);
      if (current.error) throw current.error;
      const known = new Set(current.data.map((v) => v.id));
      for (const v of variants) {
        const { error } = known.has(v.id)
          ? await sb.from("variants").update(variantToUpdate(v)).eq("id", v.id)
          : await sb.from("variants").insert(variantToInsert(v, storeId));
        if (error) throw error;
      }

      if (previousPhoto && previousPhoto !== product.photoUrl) {
        await deleteProductPhoto(previousPhoto).catch(() => undefined);
      }
      return this.get(product.id);
    },

    async updateStock(variantId, stock) {
      const checked = VariantSchema.shape.stock.parse(stock);
      const { data, error } = await getSupabase()
        .from("variants")
        .update({ stock: checked })
        .eq("id", variantId)
        .select()
        .maybeSingle();
      if (error) throw error;
      if (!data) throw new NotFoundError("Variante", variantId);
      return variantFromRow(data);
    },

    /** Un solo UPDATE (atómico); RLS exige `can_manage_catalog` y el trigger de 0012 anota cada prenda. */
    async renameCategory(from, to) {
      const storeId = await getActiveStoreId();
      const category = ProductSchema.shape.category.parse(to);
      const { data, error } = await getSupabase()
        .from("products")
        .update({ category })
        .eq("store_id", storeId)
        .eq("category", from)
        .select("id");
      if (error) throw error;
      return { updated: data.length };
    },

    /** Una sola RPC (una transacción): si algo falla no entra nada. */
    async importCatalog(plan) {
      const storeId = await getActiveStoreId();
      const products = plan.products.map((p) => ProductSchema.parse(p));
      const variants = plan.variants.map((v) => VariantSchema.parse(v));
      const { data, error } = await getSupabase().rpc("import_catalog", {
        p_store_id: storeId,
        p_products: products.map((p) => ({
          id: p.id,
          name: p.name,
          category: p.category,
          price: p.price,
          wholesalePrice: p.wholesalePrice ?? null,
          active: p.active,
        })) as Json,
        p_variants: variants.map((v) => ({
          id: v.id,
          productId: v.productId,
          size: v.size,
          color: v.color,
          stock: v.stock,
          priceOverride: v.priceOverride ?? null,
        })) as Json,
      });
      if (error) throw error;
      return ImportResultSchema.parse(data);
    },
  };
}
