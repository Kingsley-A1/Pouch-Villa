import {
  getBrandBySlug,
  getCategoryBySlug,
  getPublishedProductBySlug,
} from "@pv/backend/services/catalogue";
import { getStaticSocialPage } from "@/lib/social-pages";
import { renderSocialCard } from "@/server/social-card";

export const runtime = "nodejs";

type SocialRoute = { params: Promise<{ page: string[] }> };

export async function GET(_request: Request, { params }: SocialRoute) {
  const { page } = await params;
  const path = page.length === 1 && page[0] === "home" ? "/" : `/${page.join("/")}`;
  const card = getStaticSocialPage(path);
  if (card) return renderSocialCard(card.title, card.layout);

  const [section, slug, brandSlug] = page;
  if (slug && page.length === 2 && section === "products") {
    const product = await getPublishedProductBySlug(slug);
    if (product) return renderSocialCard(product.name, "catalogue");
  }
  if (slug && section === "browse" && (page.length === 2 || page.length === 3)) {
    const [category, brand] = await Promise.all([
      getCategoryBySlug(slug),
      brandSlug ? getBrandBySlug(brandSlug) : null,
    ]);
    if (category && (!brandSlug || brand)) {
      return renderSocialCard(
        brand ? `${brand.name} ${category.name}` : category.name,
        "catalogue",
      );
    }
  }
  return new Response(null, { status: 404 });
}
