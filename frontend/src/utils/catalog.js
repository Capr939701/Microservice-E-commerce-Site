export const SORT_OPTIONS = [
  { value: "featured", label: "Featured" },
  { value: "price-asc", label: "Price: Low to High" },
  { value: "price-desc", label: "Price: High to Low" },
  { value: "name-asc", label: "Name: A–Z" },
];

export function filterProducts(products, query, category = "All") {
  const list = Array.isArray(products) ? products : [];
  const activeCat = String(category || "").trim();
  const byCategory =
    activeCat && activeCat !== "All"
      ? list.filter((p) => String(p?.category || "") === activeCat)
      : list;

  const q = String(query || "").trim().toLowerCase();
  if (!q) return byCategory;
  return byCategory.filter((p) => String(p?.name || "").toLowerCase().includes(q));
}

export function sortProducts(products, sortBy = "featured") {
  const list = Array.isArray(products) ? [...products] : [];
  switch (sortBy) {
    case "price-asc":
      return list.sort((a, b) => Number(a.price) - Number(b.price));
    case "price-desc":
      return list.sort((a, b) => Number(b.price) - Number(a.price));
    case "name-asc":
      return list.sort((a, b) =>
        String(a.name || "").localeCompare(String(b.name || ""), undefined, {
          sensitivity: "base",
        })
      );
    case "featured":
    default:
      return list;
  }
}

export function filterAndSortProducts(products, query, sortBy, category = "All") {
  return sortProducts(filterProducts(products, query, category), sortBy);
}
