import React, { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { PackageOpen } from "lucide-react";
import { customerApi } from "../../services/customerApi";
import { useSettings } from "@core/context/SettingsContext";
import { applyCloudinaryTransform, IMAGE_PRESETS } from "@/core/utils/imageUtils";
import { slugify } from "@/core/utils/productUrl";
import CategoryIcon from "@shared/components/CategoryIcon";
import ExperienceBannerCarousel from "../experience/ExperienceBannerCarousel";
import BrandStrip from "./BrandStrip";
import DealsOfTheDaySection from "./DealsOfTheDaySection";
import NewArrivalsSection from "./NewArrivalsSection";
import ForYouProductsSection from "./ForYouProductsSection";
import DeferredSection from "../shared/DeferredSection";
import { pickDealProducts } from "../../utils/dealProducts";

// The page of one header category (Mobile, Electronics, ...), same as the app:
// banners, main categories ("Select your Mobile"), Favourite Brands, Deals of the Day (the products the admin picked
// for this header), New Arrivals (this header's newest products), a promo banner and the product grid with one tab per
// main category. Nothing is shown for a part that has nothing in it; with no main category and no product at all the
// page says "No Products available" with a Home button.
const idOf = (c) => String(c?._id || c?.id || "");
const parentIdOf = (c) => String(c?.parentId?._id || c?.parentId || c?.headerId?._id || c?.headerId || "");
const getItems = (response) => {
  const data = response?.data || response;
  const result = data?.result;
  return Array.isArray(data?.results) ? data.results : Array.isArray(result?.items) ? result.items : Array.isArray(result) ? result : [];
};

function EmptyBlock({ compact, onHome }) {
  return (
    <div className={`mx-auto flex max-w-[1100px] flex-col items-center justify-center gap-2 px-8 text-center ${compact ? "py-9" : "py-20"}`} data-testid="header-empty">
      <PackageOpen size={compact ? 40 : 56} className="text-slate-400" />
      <p className="mt-1.5 text-[18px] font-bold text-slate-900">No Products available</p>
      <p className="text-[13px] text-slate-500">Nothing is added here yet. Please check back soon.</p>
      <button type="button" onClick={onHome} className="mt-3.5 rounded-xl bg-primary px-7 py-[11px] text-[14px] font-semibold text-white cursor-pointer" data-testid="header-empty-home">
        Go to Home
      </button>
    </div>
  );
}

export default function HeaderPageScreen({ headerCategory, categoryMap, currentLocation }) {
  const navigate = useNavigate();
  const { settings } = useSettings();
  const headerId = idOf(headerCategory);
  const [heroConfig, setHeroConfig] = useState(null);
  const [hasProducts, setHasProducts] = useState(null); // null = still checking

  const mains = useMemo(
    () =>
      Object.values(categoryMap || {})
        .filter((c) => c.type === "category" && parentIdOf(c) === headerId)
        .sort((a, b) => Number(a.sortOrder || 0) - Number(b.sortOrder || 0) || String(a.name).localeCompare(String(b.name))),
    [categoryMap, headerId],
  );

  useEffect(() => {
    if (!headerId) return undefined;
    let alive = true;
    setHeroConfig(null);
    customerApi
      .getHeroConfig({ pageType: "header", headerId })
      .then((res) => {
        const data = res?.data?.result || res?.data;
        if (alive && data) setHeroConfig(data);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [headerId]);

  // does this header have any product at all? (decides if the product sections are shown)
  const lat = currentLocation?.latitude;
  const lng = currentLocation?.longitude;
  useEffect(() => {
    if (!headerId) return undefined;
    let alive = true;
    setHasProducts(null);
    const params = { headerId, limit: 1, page: 1, conditionType: "all" };
    if (Number.isFinite(lat) && Number.isFinite(lng)) {
      params.lat = lat;
      params.lng = lng;
    }
    customerApi
      .getProducts(params)
      .then((res) => alive && setHasProducts(getItems(res).length > 0))
      .catch(() => alive && setHasProducts(true)); // could not check: show the sections, they handle an empty list themselves
    return () => {
      alive = false;
    };
  }, [headerId, lat, lng]);

  const hSlug = headerCategory?.slug || slugify(headerCategory?.name || "");
  const openMain = (cat) => {
    const mSlug = cat.slug || slugify(cat.name || "");
    if (!hSlug || !mSlug) return;
    navigate(`/category/${hSlug}/${mSlug}`, {
      state: { activeMainCategoryId: cat._id || cat.id, mainCategorySlug: mSlug, mainCategoryName: cat.name, headerSlug: hSlug, headerName: headerCategory?.name },
    });
  };
  const goHome = () => {
    window.scrollTo({ top: 0 });
    navigate("/");
  };

  // banners of this page (Banner Manager); none added -> no banner and no empty space
  const banners = useMemo(() => (heroConfig?.banners?.items || []).filter((b) => b && b.imageUrl && b.status !== "inactive"), [heroConfig]);

  const dealProducts = useMemo(() => pickDealProducts({ selected: heroConfig?.topDealsProductIds || [] }), [heroConfig]);
  const dealsTitle = useMemo(() => {
    if (heroConfig?.topDealsTitle?.trim()) return heroConfig.topDealsTitle.trim();
    return settings?.categoryTopDeals?.[headerCategory?.slug || ""]?.title?.trim() || settings?.categoryTopDeals?.[headerId]?.title?.trim() || "Deals Of The Day";
  }, [heroConfig, settings?.categoryTopDeals, headerCategory, headerId]);

  // promo banner (Banner Manager > this page > Below Top Deals): placed under New Arrivals
  const promo = useMemo(() => {
    if (!headerCategory || settings?.categoriesBanner?.isVisible === false) return null;
    const curSlug = String(headerCategory.slug || "").trim().toLowerCase();
    const curName = String(headerCategory.name || "").trim().toLowerCase();
    return (
      (settings?.categoriesBanner?.banners || []).find((b) => {
        if (!b || !b.image || b.status === "inactive") return false;
        const target = String(b.headerCategoryId || "").trim().toLowerCase();
        if (!target || target === "all") return false;
        return target === headerId.toLowerCase() || target === curSlug || target === curName;
      }) || null
    );
  }, [headerCategory, headerId, settings?.categoriesBanner]);
  const openPromo = () => {
    const link = promo?.buttonLink || promo?.link;
    if (!link) return;
    if (/^https?:\/\//.test(link)) window.open(link, "_blank", "noopener,noreferrer");
    else {
      window.scrollTo({ top: 0, behavior: "smooth" });
      navigate(link);
    }
  };

  const showProducts = !!hasProducts || dealProducts.length > 0;
  const noContent = hasProducts !== null && mains.length === 0 && !showProducts;

  return (
    <div className="flex w-full flex-col pb-20 animate-in fade-in duration-300" data-testid="header-page">
      {banners.length > 0 && (
        <div className="relative mx-auto mt-3 w-full max-w-[1100px] overflow-hidden px-2.5 sm:px-3">
          <div className="md:max-w-[760px]">
          <ExperienceBannerCarousel
            section={{ title: "" }}
            items={banners}
            fullWidth
            edgeToEdge={false}
            peekNext={banners.length > 1}
            stretchSingle={banners.length === 1}
            autoPlayInterval={0}
            showDots={banners.length > 1}
            showContentOverlay={false}
          />
          </div>
        </div>
      )}

      {hasProducts === null ? (
        <div className="flex justify-center py-16">
          <div className="h-7 w-7 animate-spin rounded-full border-2 border-slate-200 border-t-primary" />
        </div>
      ) : noContent ? (
        <EmptyBlock onHome={goHome} />
      ) : (
        <>
          {mains.length > 0 && (
            <section className="mx-auto mt-4 w-full max-w-[1100px]" data-testid="main-categories">
              <h2 className="px-4 text-[18px] font-bold leading-6 tracking-tight text-slate-900">{`Select your ${headerCategory?.name || "category"}`}</h2>
              <div className="mt-2.5 grid grid-cols-5 gap-x-2.5 gap-y-3 px-4 md:grid-cols-8 lg:grid-cols-10">
                {mains.map((cat) => {
                  const img = cat.image || cat.icon;
                  return (
                    <button key={idOf(cat)} type="button" onClick={() => openMain(cat)} aria-label={cat.name} data-testid={`main-tile-${cat.slug || idOf(cat)}`} className="min-w-0 text-center cursor-pointer">
                      <span className="flex aspect-[1/0.85] w-full items-center justify-center overflow-hidden rounded-lg bg-[#F6F5F1] p-1.5">
                        {img && typeof img === "string" ? (
                          <img src={applyCloudinaryTransform(img, IMAGE_PRESETS.CATEGORY_FILL)} alt="" loading="lazy" decoding="async" className="h-full w-full object-contain" />
                        ) : (
                          <CategoryIcon iconId={cat.iconId} alt={cat.name} className="h-6 w-6 text-slate-600" style={{ color: "#475569" }} />
                        )}
                      </span>
                      <span className="mt-1.5 line-clamp-2 block text-[10px] font-medium leading-[13px] text-slate-900 md:text-[12px] md:leading-4">{cat.name}</span>
                    </button>
                  );
                })}
              </div>
            </section>
          )}

          <BrandStrip headerId={headerId} />

          {showProducts ? (
            <>
              <DealsOfTheDaySection products={dealProducts} title={dealsTitle} />
              <DeferredSection id={`header-new-${headerId}`} minHeight={320}>
                <NewArrivalsSection latitude={lat} longitude={lng} headerId={headerId} />
              </DeferredSection>

              {promo && (
                <div className="mx-auto mt-3.5 w-full max-w-[720px] px-2.5">
                  <div className="cursor-pointer overflow-hidden rounded-xl border border-slate-100 bg-white shadow-sm" onClick={openPromo} role="button" tabIndex={0}>
                    <img src={applyCloudinaryTransform(promo.image, IMAGE_PRESETS.BANNER)} alt={promo.title || ""} className="block h-auto w-full" loading="lazy" decoding="async" />
                  </div>
                </div>
              )}

              <DeferredSection id={`header-grid-${headerId}`} minHeight={500}>
                <div className="mx-auto mt-4 w-full max-w-[1100px]">
                  <ForYouProductsSection key={headerId} categories={mains} scopeHeaderId={headerId} allLabel="All" latitude={lat} longitude={lng} />
                </div>
              </DeferredSection>
            </>
          ) : (
            <EmptyBlock compact onHome={goHome} />
          )}
        </>
      )}
    </div>
  );
}
