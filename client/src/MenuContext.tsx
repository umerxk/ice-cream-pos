import { createContext, useContext, useState, useEffect, ReactNode } from "react";
import axios from "axios";
import { API_BASE } from "./api";
import * as fallbackMenu from "./Menu";

export type MenuItem = {
  _id?: string;
  label: string;
  value: string;
  price: number | { small?: number; large?: number };
  category: string;
  /** Display order within the same category (lower = first). */
  sortOrder?: number;
};

type MenuContextValue = {
  wholeMenu: MenuItem[];
  categories: { label: string }[];
  wholeMenuCategories: MenuItem[][];
  loading: boolean;
  error: string | null;
  refetch: () => Promise<void>;
};

const MenuContext = createContext<MenuContextValue | null>(null);

export function MenuProvider({ children }: { children: ReactNode }) {
  const [wholeMenu, setWholeMenu] = useState<MenuItem[]>([]);
  const [categories, setCategories] = useState<{ label: string }[]>([]);
  const [wholeMenuCategories, setWholeMenuCategories] = useState<MenuItem[][]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchMenu = async () => {
    setLoading(true);
    setError(null);
    try {
      const [itemsRes, catRes] = await Promise.all([
        axios.get<MenuItem[]>(`${API_BASE}/menu`),
        axios.get<string[]>(`${API_BASE}/menu/categories`),
      ]);
      const items = itemsRes.data || [];
      // Preserve server order (sortOrder from DB + extras). Do not .sort() — that would alphabetize and ignore display order.
      const catList = catRes.data || [];
      if (items.length === 0) {
        setWholeMenu(fallbackMenu.wholeMenu as MenuItem[]);
        setCategories(fallbackMenu.categories);
        setWholeMenuCategories(fallbackMenu.wholeMenuCategories as MenuItem[][]);
      } else {
        setWholeMenu(items);
        setCategories(catList.map((c) => ({ label: c })));
        setWholeMenuCategories(
          catList.map((cat) =>
            items
              .filter((i) => i.category === cat)
              .sort((a, b) => {
                // sortOrder 0 / unset = "no preference" → goes to the end (alphabetized).
                // Non-zero values are explicit priorities (lower = first).
                const ao = a.sortOrder ?? 0;
                const bo = b.sortOrder ?? 0;
                if (ao > 0 && bo > 0) return ao - bo;
                if (ao > 0) return -1;
                if (bo > 0) return 1;
                return String(a.label).localeCompare(b.label, undefined, { sensitivity: "base" });
              })
          )
        );
      }
    } catch (err) {
      setError((err as Error).message || "Failed to load menu");
      setWholeMenu(fallbackMenu.wholeMenu as MenuItem[]);
      setCategories(fallbackMenu.categories);
      setWholeMenuCategories(fallbackMenu.wholeMenuCategories as MenuItem[][]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchMenu();
  }, []);

  return (
    <MenuContext.Provider
      value={{
        wholeMenu,
        categories,
        wholeMenuCategories,
        loading,
        error,
        refetch: fetchMenu,
      }}
    >
      {children}
    </MenuContext.Provider>
  );
}

export function useMenu(): MenuContextValue {
  const ctx = useContext(MenuContext);
  if (!ctx) {
    return {
      wholeMenu: (fallbackMenu as any).wholeMenu || [],
      categories: (fallbackMenu as any).categories || [],
      wholeMenuCategories: (fallbackMenu as any).wholeMenuCategories || [],
      loading: false,
      error: null,
      refetch: async () => {},
    };
  }
  return ctx;
}
