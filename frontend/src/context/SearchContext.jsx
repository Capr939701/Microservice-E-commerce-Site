import { createContext, useContext, useMemo, useState } from "react";

const SearchContext = createContext(null);

const FALLBACK_SEARCH = {
  searchQuery: "",
  setSearchQuery: () => {},
};

export function SearchProvider({ children }) {
  const [searchQuery, setSearchQuery] = useState("");
  const value = useMemo(() => ({ searchQuery, setSearchQuery }), [searchQuery]);
  return <SearchContext.Provider value={value}>{children}</SearchContext.Provider>;
}

export function useShopSearch() {
  return useContext(SearchContext) || FALLBACK_SEARCH;
}
