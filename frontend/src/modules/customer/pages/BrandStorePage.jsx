import React, { useState, useEffect, useCallback } from "react";
import { useParams, useNavigate, Link } from "react-router-dom";
import { ArrowLeft, ShoppingCart, Store, ChevronDown, Loader2, PackageX } from "lucide-react";
import axiosInstance from "@core/api/axios";
import ProductCard from "../components/shared/ProductCard";
import { useCart } from "../context/CartContext";

const PAGE_LIMIT = 30;
const TABS = [
  { id: "all", label: "All" },
  { id: "new", label: "New" },
  { id: "refurbished", label: "Refurbished" },
];

/**
 * Brand Store (/brand/<url>): the brand's banner, logo and description, then every product of the brand
 * (new and refurbished). One page per brand, made once by the admin in "Brands".
 */
export default function BrandStorePage() {
  const { slug } = useParams();
  const navigate = useNavigate();
  const { cartCount } = useCart();

  const [brand, setBrand] = useState(null);
  const [loadingBrand, setLoadingBrand] = useState(true);
  const [notFound, setNotFound] = useState(false);

  const [products, setProducts] = useState([]);
  const [loadingProducts, setLoadingProducts] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [tab, setTab] = useState("all");

  useEffect(() => {
    let alive = true;
    setLoadingBrand(true);
    setNotFound(false);
    axiosInstance
      .get(`/brands/store/${encodeURIComponent(slug || "")}`)
      .then((res) => {
        if (alive) setBrand(res.data?.result || null);
      })
      .catch(() => {
        if (alive) {
          setBrand(null);
          setNotFound(true);
        }
      })
      .finally(() => {
        if (alive) setLoadingBrand(false);
      });
    return () => {
      alive = false;
    };
  }, [slug]);

  const fetchProducts = useCallback(
    async (pageNum = 1, append = false) => {
      if (!brand?._id) return;
      if (append) setLoadingMore(true);
      else setLoadingProducts(true);
      try {
        const res = await axiosInstance.get("/products", {
          params: { brandId: brand._id, conditionType: tab, page: pageNum, limit: PAGE_LIMIT, sort: "newest" },
        });
        const data = res.data?.result || {};
        const items = Array.isArray(data.items) ? data.items : Array.isArray(data.products) ? data.products : Array.isArray(data) ? data : [];
        setProducts((prev) => (append ? [...prev, ...items] : items));
        setTotal(data.total ?? data.pagination?.total ?? items.length);
        setPage(pageNum);
      } catch {
        if (!append) setProducts([]);
      } finally {
        setLoadingProducts(false);
        setLoadingMore(false);
      }
    },
    [brand?._id, tab],
  );

  useEffect(() => {
    fetchProducts(1, false);
  }, [fetchProducts]);

  const hasMore = products.length < total;
  const storeName = brand?.storeName || (brand ? `${brand.name} Store` : "Brand Store");

  return (
    <div className="min-h-screen bg-[#F1F3F6] pb-24 font-outfit" data-testid="brand-store-page">
      <header className="sticky top-0 z-40 bg-white border-b border-slate-200/80 shadow-xs">
        <div className="max-w-7xl mx-auto px-3 sm:px-4 py-2.5 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <button
              onClick={() => (window.history.length > 1 ? navigate(-1) : navigate("/"))}
              aria-label="Back"
              className="p-1 -ml-1 text-slate-700 hover:text-slate-900 rounded-full hover:bg-slate-100 transition-colors"
            >
              <ArrowLeft size={20} />
            </button>
            <h1 className="text-sm sm:text-base font-bold text-slate-900 truncate">{loadingBrand ? "Loading…" : storeName}</h1>
          </div>
          <Link to="/cart" aria-label="Cart" className="p-2 text-slate-700 hover:bg-slate-100 rounded-full transition-colors relative">
            <ShoppingCart size={19} />
            {cartCount > 0 && (
              <span className="absolute top-1 right-1 bg-[#FF3E6C] text-white font-bold text-[9px] min-w-[16px] h-4 px-1 rounded-full flex items-center justify-center leading-none">
                {cartCount > 99 ? "99+" : cartCount}
              </span>
            )}
          </Link>
        </div>
      </header>

      <main className="max-w-7xl mx-auto">
        {notFound ? (
          <div className="text-center py-24 px-4" data-testid="brand-not-found">
            <div className="w-16 h-16 bg-slate-100 rounded-full flex items-center justify-center mx-auto mb-3 text-slate-400">
              <Store size={32} />
            </div>
            <h2 className="text-base font-bold text-slate-800">This brand store was not found</h2>
            <p className="text-xs text-slate-500 mt-1">The link may be old, or the brand is not available now.</p>
            <Link to="/" className="inline-block mt-4 rounded-lg bg-blue-600 px-5 py-2 text-sm font-bold text-white">
              Go to home
            </Link>
          </div>
        ) : (
          <>
            {brand?.banner && (
              <div className="w-full bg-slate-200 aspect-[21/9] sm:aspect-[24/6] overflow-hidden">
                <img src={brand.banner} alt={`${brand.name} banner`} className="w-full h-full object-cover" data-testid="brand-banner" />
              </div>
            )}

            <section className="bg-white px-4 py-3.5 border-b border-slate-200/80 mb-2">
              <div className="flex items-center gap-3">
                <div className="w-14 h-14 rounded-xl border border-slate-200 bg-white flex items-center justify-center overflow-hidden shrink-0">
                  {brand?.logo ? <img src={brand.logo} alt={brand.name} className="max-w-full max-h-full object-contain" data-testid="brand-logo" /> : <Store size={22} className="text-slate-300" />}
                </div>
                <div className="min-w-0">
                  <h2 className="text-lg font-extrabold text-slate-900 truncate" data-testid="brand-store-title">{storeName}</h2>
                  <p className="text-xs text-slate-500">Official brand store on Anushka Connect</p>
                </div>
              </div>
              {brand?.description && <p className="mt-3 text-sm text-slate-600 leading-relaxed" data-testid="brand-description">{brand.description}</p>}
            </section>

            <section className="bg-white rounded-t-xl sm:rounded-xl mx-0 sm:mx-4 border-t sm:border border-slate-200/80 p-3 sm:p-4">
              <div className="flex items-center justify-between mb-3 px-1 gap-2">
                <div className="flex gap-1.5" role="tablist">
                  {TABS.map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      role="tab"
                      aria-selected={tab === t.id}
                      onClick={() => setTab(t.id)}
                      data-testid={`brand-tab-${t.id}`}
                      className={`rounded-full px-3.5 py-1.5 text-xs font-bold cursor-pointer ${tab === t.id ? "bg-slate-900 text-white" : "bg-slate-100 text-slate-600"}`}
                    >
                      {t.label}
                    </button>
                  ))}
                </div>
                <span className="text-xs font-semibold text-slate-500" data-testid="brand-product-count">
                  {total} {total === 1 ? "Product" : "Products"}
                </span>
              </div>

              {loadingProducts || loadingBrand ? (
                <div className="grid grid-cols-2 gap-2 sm:gap-3 py-6">
                  {[1, 2, 3, 4].map((i) => (
                    <div key={i} className="bg-slate-100 animate-pulse rounded-xl aspect-[0.7] w-full" />
                  ))}
                </div>
              ) : products.length === 0 ? (
                <div className="text-center py-16 px-4" data-testid="brand-empty">
                  <div className="w-16 h-16 bg-slate-100 rounded-full flex items-center justify-center mx-auto mb-3 text-slate-400">
                    <PackageX size={32} />
                  </div>
                  <h4 className="text-sm font-bold text-slate-800">No products yet</h4>
                  <p className="text-xs text-slate-500 mt-1">Products of this brand will appear here.</p>
                </div>
              ) : (
                <>
                  <div className="grid grid-cols-2 gap-2 sm:gap-3" data-testid="brand-products">
                    {products.map((p) => (
                      <ProductCard key={p._id} product={p} />
                    ))}
                  </div>
                  {hasMore && (
                    <div className="py-6 px-2 flex justify-center">
                      <button
                        onClick={() => !loadingMore && fetchProducts(page + 1, true)}
                        disabled={loadingMore}
                        className="w-full max-w-sm py-2.5 px-6 bg-[#FFC200] hover:bg-[#e6b000] text-slate-900 font-bold text-xs sm:text-sm rounded-lg flex items-center justify-center gap-2 disabled:opacity-70"
                      >
                        {loadingMore ? (
                          <>
                            <Loader2 size={16} className="animate-spin" />
                            <span>Loading more products...</span>
                          </>
                        ) : (
                          <>
                            <span>View more</span>
                            <ChevronDown size={16} />
                          </>
                        )}
                      </button>
                    </div>
                  )}
                </>
              )}
            </section>
          </>
        )}
      </main>
    </div>
  );
}
