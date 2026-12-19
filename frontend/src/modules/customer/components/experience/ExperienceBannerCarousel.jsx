import React from "react";
import { cn } from "@/lib/utils";
import { motion, useAnimationControls } from "framer-motion";
import {
  applyCloudinaryTransform,
  buildCloudinarySrcSet,
  isCloudinaryUrl,
} from "@/core/utils/imageUtils";

import { useNavigate } from "react-router-dom";
import { isMobileOrWebView } from "@/core/utils/deviceUtils";
import { ChevronLeft, ChevronRight } from "lucide-react";

const BANNER_CHUNK_SIZE = 20;

const ExperienceBannerCarousel = ({
  section,
  items,
  fullWidth = false,
  slideGap = 12,
  edgeToEdge = false,
  showDots = false,
  showContentOverlay = true,
  peekNext = true,
  stretchSingle = false,
  autoPlay = false,
  autoPlayInterval = 2500,
  isSectionBanner = false,
}) => {
  const navigate = useNavigate();
  const [activeIndex, setActiveIndex] = React.useState(0);
  const [visibleCount, setVisibleCount] = React.useState(() =>
    Math.min(items.length, BANNER_CHUNK_SIZE)
  );
  const visibleItems = items.slice(0, visibleCount);
  const totalItems = visibleItems.length;
  const currentSlideIsVideo = Boolean(visibleItems[activeIndex]?.isVideo);
  const viewportRef = React.useRef(null);
  const cardRef = React.useRef(null);
  const [cardStep, setCardStep] = React.useState(0);
  const [containerWidth, setContainerWidth] = React.useState(() =>
    typeof window !== "undefined" ? window.innerWidth : 380
  );
  const [mobileCardHeight, setMobileCardHeight] = React.useState(0);
  const [isPaused, setIsPaused] = React.useState(false);
  const [bannerAspectRatios, setBannerAspectRatios] = React.useState({});
  const [isMobile, setIsMobile] = React.useState(() => isMobileOrWebView());
  const resumeTimeoutRef = React.useRef(null);
  const hasMore = visibleCount < items.length;

  const loadMore = React.useCallback(() => {
    setVisibleCount((prev) => Math.min(items.length, prev + BANNER_CHUNK_SIZE));
  }, [items.length]);

  React.useEffect(() => {
    setVisibleCount(Math.min(items.length, BANNER_CHUNK_SIZE));
    setActiveIndex(0);
  }, [items.length]);

  // Compute number of cards visible simultaneously on desktop (Flipkart style)
  const getVisibleCardsCount = React.useCallback(() => {
    if (isMobile) return 1;
    const w = containerWidth || (typeof window !== "undefined" ? window.innerWidth : 1200);
    // Section banners keep the same small card size as the top slider, even when there is only one banner
    const cap = (n) => (isSectionBanner ? n : Math.min(n, Math.max(1, totalItems)));
    if (w >= 1400) return cap(4);
    if (w >= 900) return cap(3);
    return cap(2);
  }, [isMobile, containerWidth, totalItems, isSectionBanner]);

  const numVisible = getVisibleCardsCount();
  const maxActiveIndex = isMobile
    ? Math.max(0, totalItems - 1)
    : Math.max(0, totalItems - numVisible);

  const measureCardStep = React.useCallback(() => {
    const mobile = isMobileOrWebView();
    setIsMobile(mobile);
    if (viewportRef.current) {
      setContainerWidth(viewportRef.current.getBoundingClientRect().width);
    }
    if (cardRef.current) {
      const effectiveGap = (mobile && edgeToEdge && !peekNext) ? 0 : slideGap;
      setCardStep(cardRef.current.offsetWidth + effectiveGap);
    }
  }, [slideGap, edgeToEdge, peekNext]);

  React.useEffect(() => {
    measureCardStep();
    const observer = typeof ResizeObserver !== "undefined" ? new ResizeObserver(measureCardStep) : null;
    if (viewportRef.current) observer?.observe(viewportRef.current);
    if (cardRef.current) observer?.observe(cardRef.current);
    window.addEventListener("resize", measureCardStep);
    return () => {
      observer?.disconnect();
      window.removeEventListener("resize", measureCardStep);
    };
  }, [measureCardStep, visibleItems.length]);

  // The track takes the height of its tallest slide. On phones, keep the
  // viewport at the active slide's actual height so dots never drift down.
  React.useLayoutEffect(() => {
    if (!isMobile) return undefined;
    const activeCard = viewportRef.current?.querySelector(`[data-banner-index="${activeIndex}"]`);
    if (!activeCard) return undefined;

    const measureHeight = () => {
      const height = activeCard.getBoundingClientRect().height;
      if (height > 0) {
        setMobileCardHeight((previous) => Math.abs(previous - height) < 0.5 ? previous : height);
      }
    };
    measureHeight();
    const observer = typeof ResizeObserver !== "undefined" ? new ResizeObserver(measureHeight) : null;
    observer?.observe(activeCard);
    window.addEventListener("resize", measureHeight);
    return () => {
      observer?.disconnect();
      window.removeEventListener("resize", measureHeight);
    };
  }, [isMobile, activeIndex, visibleItems.length]);

  // Pause on user interaction and resume after delay
  const pauseAutoPlay = () => {
    setIsPaused(true);
    if (resumeTimeoutRef.current) clearTimeout(resumeTimeoutRef.current);
  };

  const resumeAutoPlay = () => {
    if (resumeTimeoutRef.current) clearTimeout(resumeTimeoutRef.current);
    resumeTimeoutRef.current = setTimeout(() => {
      setIsPaused(false);
    }, 2000);
  };

  // Auto-play logic: slide smoothly every interval
  React.useEffect(() => {
    if (!autoPlay || !autoPlayInterval || autoPlayInterval <= 0 || totalItems <= 1 || maxActiveIndex <= 0 || currentSlideIsVideo || isPaused) return;

    const intervalId = setInterval(() => {
      setActiveIndex((prev) => (prev >= maxActiveIndex ? 0 : prev + 1));
    }, autoPlayInterval); // only used when a page passes autoPlay={true}

    return () => clearInterval(intervalId);
  }, [totalItems, maxActiveIndex, currentSlideIsVideo, isPaused, autoPlay, autoPlayInterval]);

  React.useEffect(() => {
    if (!hasMore) return;
    if (activeIndex >= totalItems - 2) {
      loadMore();
    }
  }, [activeIndex, totalItems, hasMore, loadMore]);

  // Manual scrolling only. One swipe moves exactly ONE banner. On the last banner a swipe forward
  // does nothing (you swipe back), on the first banner a swipe back does nothing. No wrap-around.
  const controls = useAnimationControls();
  const xForIndex = React.useCallback(
    (index) =>
      !isMobile && maxActiveIndex === 0
        ? 0
        : cardStep
        ? -(index * cardStep)
        : isMobile && edgeToEdge && !peekNext
        ? `-${index * 100}%`
        : `-${(index / Math.max(1, totalItems)) * 100}%`,
    [isMobile, maxActiveIndex, cardStep, edgeToEdge, peekNext, totalItems],
  );
  // One banner at a time, gently: a plain ease-in-out over about 0.7 s. (The old spring was stiff and fast, so a
  // swipe shot across and wobbled.)
  const slideTransition = { type: "tween", duration: 0.7, ease: [0.45, 0, 0.2, 1] };

  // Keep the track on the active banner (also after a resize or when the banners load). It depends on the TARGET
  // POSITION itself, not on the function that computes it, so it only restarts when the target really moves
  // (loading more banners used to restart the slide half way).
  const targetX = xForIndex(Math.min(activeIndex, maxActiveIndex));
  React.useEffect(() => {
    controls.start({ x: targetX, transition: slideTransition });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [targetX, controls]);

  const goTo = (index) => {
    const next = Math.max(0, Math.min(maxActiveIndex, index));
    setActiveIndex(next);
    // A short drag that stays on the same banner changes no state, so snap it back by hand. A real change is
    // moved by the effect above (starting it here as well made the slide restart twice).
    if (next === activeIndex) controls.start({ x: targetX, transition: slideTransition });
  };

  const handleDragEnd = (_, info) => {
    resumeAutoPlay();
    if (maxActiveIndex <= 0) return;
    const distance = info.offset.x;
    const speed = info.velocity.x;
    if (distance < -40 || (distance < -12 && speed < -450)) goTo(activeIndex + 1); // swipe left -> next
    else if (distance > 40 || (distance > 12 && speed > 450)) goTo(activeIndex - 1); // swipe right -> previous
    else goTo(activeIndex);
  };

  const handleNext = (e) => {
    if (e) e.stopPropagation();
    pauseAutoPlay();
    goTo(activeIndex + 1);
  };

  const handlePrev = (e) => {
    if (e) e.stopPropagation();
    pauseAutoPlay();
    goTo(activeIndex - 1);
  };

  const getBannerOptimizedSrc = React.useCallback((url) => {
    if (!url) return url;
    if (!isCloudinaryUrl(url)) return url;
    return applyCloudinaryTransform(url, "f_auto,q_auto,c_scale,w_824");
  }, []);

  const handleBannerClick = (banner) => {
    const directLink = banner.buttonLink || banner.link;
    if (directLink) {
      if (directLink.startsWith('http://') || directLink.startsWith('https://')) {
        window.open(directLink, '_blank', 'noopener,noreferrer');
      } else {
        navigate(directLink);
      }
      return;
    }

    if (!banner.linkType || banner.linkType === 'none') return;
    
    if (banner.linkType === 'url' && banner.linkValue) {
      window.open(banner.linkValue, '_blank');
    } else if (banner.linkType === 'category' && banner.linkValue) {
      navigate(`/category/${banner.linkValue}`);
    } else if (banner.linkType === 'subcategory' && banner.linkValue) {
      let route = banner.linkValue.trim();
      if (route.startsWith('http://') || route.startsWith('https://')) {
        try {
          const urlObj = new URL(route);
          route = urlObj.pathname + urlObj.search;
        } catch {
          route = banner.linkValue.trim();
        }
      }
      if (route.startsWith('/') || route.startsWith('?')) {
        navigate(route);
      } else {
        navigate(`/category/sub/${route}`);
      }
    } else if (banner.linkType === 'product' && banner.linkValue) {
      let route = banner.linkValue.trim();
      if (route.startsWith('http://') || route.startsWith('https://')) {
        try {
          const urlObj = new URL(route);
          route = urlObj.pathname + urlObj.search;
        } catch {
          route = banner.linkValue.trim();
        }
      }
      if (route.startsWith('/') || route.startsWith('?')) {
        navigate(route);
      } else {
        navigate(`?product=${route}`);
      }
    } else if (banner.linkType === 'header' && banner.linkValue) {
      navigate(`/?header=${banner.linkValue}`);
    }
  };

  // Compute exact desktop card width based on measured container: compatible with "All" page
  const desktopCardWidth = React.useMemo(() => {
    if (isMobile || !containerWidth) return 0;
    
    // Section banners (desktop): always one small "slot" card like the top slider, starting from the left.
    // More banners than slots -> scroll to the right.
    if (isSectionBanner) {
      return Math.max(200, Math.floor((containerWidth - (numVisible - 1) * slideGap) / numVisible));
    }

    const standard3SlotWidth = Math.floor((containerWidth - 2 * slideGap) / 3);
    
    if (totalItems === 1) {
      if (stretchSingle) return containerWidth;
      // 1 banner: identical card size as "All" page, perfectly centered with zero crop
      return Math.min(standard3SlotWidth, 420);
    }
    
    if (totalItems === 2) {
      // 2 banners: maintain 2:1 ratio, placed side-by-side in middle
      return Math.min(standard3SlotWidth, 440);
    }
    
    // 3 or more banners: fill 3 slots (or 2 on tablet)
    const currentNumVisible = Math.min(numVisible, totalItems);
    const totalGaps = (currentNumVisible - 1) * slideGap;
    const slotWidth = Math.max(200, Math.floor((containerWidth - totalGaps) / currentNumVisible));
    return totalItems <= numVisible ? Math.min(slotWidth, 420) : slotWidth;
  }, [isMobile, containerWidth, totalItems, numVisible, slideGap, stretchSingle, isSectionBanner]);

  if (!items.length) return null;

  return (
    <div
      className="w-full select-none relative group"
      onMouseEnter={pauseAutoPlay}
      onMouseLeave={() => setIsPaused(false)}
      onTouchStart={pauseAutoPlay}
      onTouchEnd={resumeAutoPlay}
    >
      <div
        ref={viewportRef}
        style={
          isMobile
            ? {
                height: mobileCardHeight > 0 ? `${mobileCardHeight}px` : undefined,
                minHeight: isSectionBanner ? "115px" : "120px",
                transition: "height 0.4s ease",
              }
            : undefined
        }
        className={cn(
          "w-full min-w-0 overflow-hidden touch-pan-y",
          edgeToEdge || stretchSingle
            ? "px-0"
            : totalItems === 1
            ? "px-3.5 sm:px-4 md:px-0 flex justify-center"
            : !isMobile && totalItems === 2 && !isSectionBanner
            ? "px-4 md:px-0 flex justify-center"
            : "pl-3.5 sm:pl-4 md:pl-0"
        )}
      >
        <motion.div
          drag={!isMobile && totalItems <= 2 && !isSectionBanner ? false : (maxActiveIndex > 0 ? "x" : false)}
          dragConstraints={{ left: cardStep ? -(maxActiveIndex * cardStep) : 0, right: 0 }}
          dragElastic={0.12}
          dragMomentum={false}
          dragDirectionLock
          onDragStart={pauseAutoPlay}
          onDragEnd={handleDragEnd}
          initial={false}
          animate={controls}
          className={cn(
            "flex items-start",
            !isMobile && maxActiveIndex === 0 ? (isSectionBanner ? "w-full justify-start" : "w-full justify-center") : ""
          )}
          style={
            !isMobile && maxActiveIndex === 0
              ? { width: "100%", columnGap: `${slideGap}px` }
              : {
                  width: "max-content",
                  columnGap: (isMobile && edgeToEdge && !peekNext) ? "0px" : `${slideGap}px`,
                }
          }
        >
          {visibleItems.map((banner, idx) => {
            const bannerKey = banner.videoUrl || banner.imageUrl || String(idx);
            return (
            <div
              ref={idx === 0 ? cardRef : null}
              data-banner-index={idx}
              key={idx}
              onClick={() => handleBannerClick(banner)}
              style={
                !isMobile && desktopCardWidth > 0
                  ? {
                      width: `${desktopCardWidth}px`,
                      height: "auto",
                      aspectRatio: bannerAspectRatios[bannerKey] || (isSectionBanner ? "2.85/1" : "2.4/1"),
                    }
                  : (isMobile && (stretchSingle || (edgeToEdge && !peekNext)))
                  ? { width: containerWidth ? `${containerWidth}px` : "100vw", height: "auto", aspectRatio: bannerAspectRatios[bannerKey] || (isSectionBanner ? "2.85/1" : "2.4/1") }
                  : { height: "auto", aspectRatio: bannerAspectRatios[bannerKey] || (isSectionBanner ? "2.85/1" : "2.4/1") }
              }
              className={cn(
                "relative shrink-0 overflow-hidden flex items-center justify-center cursor-pointer transition-shadow",
                edgeToEdge
                  ? "rounded-none md:rounded-2xl border-0 shadow-none md:shadow-[0_4px_16px_rgba(0,0,0,0.06)] md:border md:border-slate-100/80 bg-slate-100"
                  : "rounded-2xl md:rounded-3xl bg-white shadow-[0_4px_16px_rgba(0,0,0,0.06)] border border-slate-100/80",
                isMobile
                  ? isSectionBanner
                    ? (edgeToEdge && !peekNext)
                      ? "aspect-[2.85/1] sm:aspect-[2.95/1]"
                      : totalItems === 1
                      ? stretchSingle
                        ? "w-full aspect-[2.85/1] sm:aspect-[2.95/1]"
                        : "w-full max-w-[360px] mx-auto aspect-[2.85/1] sm:aspect-[2.95/1]"
                      : peekNext
                      ? "w-[84vw] sm:w-[80vw] aspect-[2.85/1] sm:aspect-[2.95/1]"
                      : fullWidth
                      ? "w-[90vw] aspect-[2.85/1] sm:aspect-[2.95/1]"
                      : "w-[85vw] aspect-[2.85/1] sm:aspect-[2.95/1]"
                    : (edgeToEdge && !peekNext)
                    ? "aspect-[2/1] sm:aspect-[2.1/1]"
                    : totalItems === 1
                    ? stretchSingle
                      ? "w-full aspect-[2.9/1] sm:aspect-[3.2/1]"
                      : "w-full max-w-[360px] mx-auto aspect-[2.8/1] sm:aspect-[3/1]"
                    : peekNext
                    ? "w-[84vw] sm:w-[80vw] aspect-[2.2/1] sm:aspect-[2.4/1]"
                    : fullWidth
                    ? "w-[90vw] aspect-[2.5/1] sm:aspect-[2.8/1]"
                    : "w-[85vw] aspect-[2.5/1] sm:aspect-[2.8/1]"
                  : isSectionBanner
                  ? "h-auto"
                  : totalItems === 1
                  ? stretchSingle
                    ? isSectionBanner ? "w-full h-[135px] lg:h-[155px]" : "w-full h-[180px] lg:h-[220px] xl:h-[260px]"
                    : isSectionBanner ? "h-[135px] max-w-[420px] mx-auto" : "h-[180px] max-w-[420px] mx-auto"
                  : totalItems === 2
                  ? isSectionBanner ? "h-[135px] max-w-[440px]" : "h-[180px] max-w-[480px]"
                  : numVisible >= 4
                  ? isSectionBanner ? "w-[calc((100%-36px)/4)] h-[135px] lg:h-[145px]" : "w-[calc((100%-36px)/4)] h-[180px] lg:h-[200px]"
                  : numVisible >= 3
                  ? isSectionBanner ? "w-[calc((100%-24px)/3)] h-[135px] lg:h-[145px]" : "w-[calc((100%-24px)/3)] h-[180px] lg:h-[200px]"
                  : isSectionBanner ? "w-[calc((100%-12px)/2)] h-[135px] lg:h-[145px]" : "w-[calc((100%-12px)/2)] h-[180px] lg:h-[200px]"
              )}
            >
              {banner.isVideo ? (
                <video
                  ref={(el) => {
                    if (el) {
                      if (activeIndex === idx) el.play().catch(() => {});
                      else el.pause();
                    }
                  }}
                  src={banner.videoUrl}
                  muted
                  playsInline
                  autoPlay={activeIndex === idx}
                  className="w-full h-full object-cover object-center pointer-events-none"
                  onLoadedMetadata={(event) => {
                    const video = event.currentTarget;
                    if (video.videoHeight > 0) {
                      const ratio = video.videoWidth / video.videoHeight;
                      setBannerAspectRatios((previous) => previous[bannerKey] === ratio ? previous : { ...previous, [bannerKey]: ratio });
                    }
                  }}
                  onEnded={() => {
                    // a video never pushes the banner on by itself; the user swipes
                  }}
                />
              ) : (
                <img
                  src={getBannerOptimizedSrc(banner.imageUrl)}
                  srcSet={
                    isCloudinaryUrl(banner.imageUrl)
                      ? buildCloudinarySrcSet(
                          banner.imageUrl,
                          [{ w: 412 }, { w: 824 }, { w: 1248 }, { w: 1600 }],
                          "f_auto,q_auto,c_scale"
                        )
                      : undefined
                  }
                  sizes={stretchSingle && totalItems === 1
                    ? "(max-width: 768px) 100vw, 1280px"
                    : "(max-width: 768px) 85vw, 420px"}
                  className={cn(
                    "w-full h-full pointer-events-none",
                    "object-cover object-center"
                  )}
                  onLoad={(event) => {
                    if (event.currentTarget.naturalHeight > 0) {
                      const ratio = event.currentTarget.naturalWidth / event.currentTarget.naturalHeight;
                      setBannerAspectRatios((previous) => previous[bannerKey] === ratio ? previous : { ...previous, [bannerKey]: ratio });
                    }
                  }}
                  loading={idx <= activeIndex + 1 ? "eager" : "lazy"}
                  fetchPriority={idx === 0 ? "high" : "low"}
                  decoding="async"
                />
              )}

              {/* Title & Subtitle Overlay */}
              {showContentOverlay && (banner.title || banner.subtitle) && (
                <div className="absolute inset-0 flex flex-col justify-end bg-gradient-to-t from-black/70 via-black/20 to-transparent p-5 sm:p-7 pointer-events-none">
                  {banner.title && (
                    <h3 className="text-white font-black text-lg sm:text-2xl drop-shadow-md">
                      {banner.title}
                    </h3>
                  )}
                  {banner.subtitle && (
                    <p className="text-white/90 font-medium text-xs sm:text-base mt-1 drop-shadow-md">
                      {banner.subtitle}
                    </p>
                  )}
                </div>
              )}
            </div>
          ); })}
        </motion.div>
      </div>

      {/* Flipkart-style Desktop Navigation Arrows */}
      {!isMobile && maxActiveIndex > 0 && (
        <>
          {activeIndex > 0 && (
          <button
            type="button"
            onClick={handlePrev}
            className="hidden md:flex absolute left-2 top-1/2 -translate-y-1/2 z-30 w-10 h-10 rounded-full bg-white/95 hover:bg-white text-slate-800 shadow-[0_4px_16px_rgba(0,0,0,0.18)] border border-slate-100 items-center justify-center hover:scale-105 active:scale-95 transition-all cursor-pointer opacity-0 group-hover:opacity-100 focus:opacity-100"
            aria-label="Previous banner"
          >
            <ChevronLeft size={22} className="stroke-[2.5]" />
          </button>
          )}
          {activeIndex < maxActiveIndex && (
          <button
            type="button"
            onClick={handleNext}
            className="hidden md:flex absolute right-2 top-1/2 -translate-y-1/2 z-30 w-10 h-10 rounded-full bg-white/95 hover:bg-white text-slate-800 shadow-[0_4px_16px_rgba(0,0,0,0.18)] border border-slate-100 items-center justify-center hover:scale-105 active:scale-95 transition-all cursor-pointer opacity-0 group-hover:opacity-100 focus:opacity-100"
            aria-label="Next banner"
          >
            <ChevronRight size={22} className="stroke-[2.5]" />
          </button>
          )}
        </>
      )}

      {/* Indicator dots */}
      {(showDots || totalItems > 1) && (isMobile ? totalItems > 1 : maxActiveIndex > 0) && (
        <div className="mt-1 md:mt-2.5 flex items-center justify-center gap-1.5" role="tablist" aria-label="Home banners">
          {[...Array(isMobile ? totalItems : maxActiveIndex + 1)].map((_, index) => (
            <button
              key={index}
              type="button"
              onClick={() => goTo(index)}
              className={cn(
                "h-1.5 rounded-full transition-all duration-300 cursor-pointer",
                index === activeIndex ? "w-6 bg-slate-800" : "w-1.5 bg-slate-300 hover:bg-slate-400"
              )}
              aria-label={`Show banner ${index + 1}`}
              aria-selected={index === activeIndex}
              role="tab"
            />
          ))}
        </div>
      )}
    </div>
  );
};

export default ExperienceBannerCarousel;
