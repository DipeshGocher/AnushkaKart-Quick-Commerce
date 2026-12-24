import React, { useState, useMemo, useEffect } from "react";
import ThemedSelect from "@shared/components/ThemedSelect";
import Button from "@shared/components/ui/Button";
import Badge from "@shared/components/ui/Badge";
import {
  HiOutlineArrowLeft,
  HiOutlineCube,
  HiOutlineTag,
  HiOutlineCurrencyDollar,
  HiOutlineSwatch,
  HiOutlineFolderOpen,
  HiOutlinePhoto,
  HiOutlineScale,
  HiOutlineArrowPath,
  HiOutlineTrash,
  HiOutlinePlus,
  HiOutlineSquaresPlus,
  HiOutlineXMark,
} from "react-icons/hi2";
import { HiOutlinePhotograph } from "react-icons/hi";
import { useNavigate, useParams } from "react-router-dom";
import { cn } from "@/lib/utils";
import { toast } from "sonner";
import { sellerApi } from "../services/sellerApi";
import VariantMatrixEditor from "@shared/components/VariantMatrixEditor";
import ParcelSizeFields from "@shared/components/ParcelSizeFields";
import { confirmParcelNumbers, validateParcel } from "@shared/utils/parcel";
import { checkVariantNumbers } from "@shared/utils/productNumbers";
import { frontPhotoField, matrixSubmitParts, optionsStateFromProduct } from "@shared/utils/variantMatrix";
import BrandPicker from "@shared/components/BrandPicker";
import MobileDetailsForm from "@shared/components/MobileDetailsForm";
import GroceryVariantRows from "@shared/components/GroceryVariantRows";
import GroceryDetailsForm from "@shared/components/GroceryDetailsForm";
import CustomDetailsForm from "@shared/components/CustomDetailsForm";
import {
  checkMobileBrand,
  checkMobileDetails,
  checkMobileVariants,
  checkMobilePhotos,
  checkCustomDetails,
  checkCustomVariants,
  checkGroceryVariants,
  checkGroceryPhotos,
  packPhotoParts,
  packRowsFromProduct,
  formTypeOfHeader,
  lockedAxesFor,
  templateOfHeader,
  titleWithBrand,
} from "@shared/utils/productTemplates";

// The steps of the form, in the order the seller fills them.
const STEPS = [
  { id: "category", label: "Category & Brand", short: "Category" },
  { id: "general", label: "Product Details", short: "Details" },
  { id: "variants", label: "Variants & Price", short: "Price" },
  { id: "media", label: "Photos", short: "Photos" },
  { id: "packing", label: "Packing & Publish", short: "Publish" },
];

const stepLabelCls = "text-xs sm:text-sm font-extrabold text-slate-800";
const stepSelectCls =
  "w-full px-4 py-3 bg-slate-100 border-none rounded-xl text-sm font-bold outline-none cursor-pointer focus:ring-2 focus:ring-primary/10 transition-all disabled:opacity-50 disabled:cursor-not-allowed";

export const PRESET_HIGHLIGHT_ICONS = [
  // Organic & Food
  { id: "leaf", emoji: "🌿", name: "Natural / Organic" },
  { id: "avocado", emoji: "🥑", name: "Farm Fresh" },
  { id: "zap", emoji: "⚡", name: "High Protein" },
  { id: "sprout", emoji: "🌱", name: "Source of Fiber" },
  { id: "wheat", emoji: "🌾", name: "Whole Grain / Pure" },
  { id: "sugarfree", emoji: "🍬", name: "Sugar Free" },
  { id: "sun", emoji: "☀️", name: "Sun Dried" },
  { id: "smile", emoji: "🚫", name: "Chemical Free" },
  { id: "apple", emoji: "🍎", name: "100% Fresh Produce" },
  { id: "milk", emoji: "🥛", name: "Pure Dairy" },

  // Beauty & Personal Care
  { id: "sparkles", emoji: "✨", name: "Dermatologically Tested" },
  { id: "droplet", emoji: "💧", name: "100% Hydrating" },
  { id: "flower", emoji: "🌸", name: "Cruelty & Paraben Free" },
  { id: "lotion", emoji: "🧴", name: "UV Protection" },
  { id: "mirror", emoji: "🪞", name: "Glow & Radiance" },
  { id: "leaf2", emoji: "🍃", name: "100% Herbal" },

  // Trust & Quality
  { id: "shield", emoji: "🛡️", name: "100% Original / Authentic" },
  { id: "star", emoji: "⭐", name: "Premium Quality" },
  { id: "heart", emoji: "❤️", name: "Healthy / Low Fat" },
  { id: "trophy", emoji: "🏆", name: "Best Seller / Top Rated" },
  { id: "badge", emoji: "🏅", name: "Certified Quality" },

  // Delivery & Service
  { id: "truck", emoji: "🚚", name: "Fast Express Delivery" },
  { id: "repeat", emoji: "🔄", name: "Easy Returns / Warranty" },
  { id: "gift", emoji: "🎁", name: "Gift Pack Eligible" },

  // Electronics & Tech
  { id: "battery", emoji: "🔋", name: "Long Battery Life" },
  { id: "wireless", emoji: "📶", name: "Bluetooth / Wireless" },
  { id: "cpu", emoji: "💻", name: "High Speed Performance" },
  { id: "plug", emoji: "🔌", name: "Fast Charging" },
  { id: "snowflake", emoji: "❄️", name: "Energy Efficient" },
  { id: "volume", emoji: "🔊", name: "Premium Sound" },

  // Fashion & Apparel
  { id: "cotton", emoji: "🧵", name: "100% Pure Fabric" },
  { id: "shirt", emoji: "👕", name: "Breathable Material" },
  { id: "scissors", emoji: "✂️", name: "Custom Tailored" },
  { id: "wash", emoji: "🧼", name: "Color Fast & Washable" },

  // Sports & Fitness
  { id: "fitness", emoji: "🏋️", name: "Durable / Pro Grade" },
  { id: "fire", emoji: "🔥", name: "High Energy Boost" },
  { id: "water", emoji: "💧", name: "Sweat & Water Resistant" },

  // Monthly Kits & Packs
  { id: "box", emoji: "📦", name: "Monthly Supply" },
  { id: "family", emoji: "👨‍👩‍👧‍👦", name: "Family Pack" },
  { id: "value", emoji: "💰", name: "Best Value" },
];

const AddProduct = () => {
  const navigate = useNavigate();
  // /seller/products/:id/edit opens this same form with the product filled in
  const { id: editId } = useParams();
  const isEdit = Boolean(editId);
  const [loadingProduct, setLoadingProduct] = useState(isEdit);
  const [loadError, setLoadError] = useState("");
  const [modalTab, setModalTab] = useState("category");
  const [maxStep, setMaxStep] = useState(isEdit ? STEPS.length - 1 : 0); // the furthest step the seller reached (editing: every step is open)
  const [stepError, setStepError] = useState("");
  const [brands, setBrands] = useState([]);
  const [brandsLoading, setBrandsLoading] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [variantImageFiles, setVariantImageFiles] = useState({});
  const [groupFiles, setGroupFiles] = useState({}); // new photos per colour (Size/Color options)
  // Separate state for actual File objects (used in FormData submission)
  const [mainImageFile, setMainImageFile] = useState(null);
  const [galleryFiles, setGalleryFiles] = useState([]);
  // Object URL for local preview - must be revoked when changed
  const [mainImagePreview, setMainImagePreview] = useState(null);
  const [groceryFrontId, setGroceryFrontId] = useState(null); // grocery: id of the pack photo ticked for the front

  const makeSku = (name, index = 1) => {
    const prefix =
      String(name || "")
        .toLowerCase()
        .replace(/[^a-z0-9]/g, "")
        .slice(0, 5) || "item";
    return `${prefix}-${String(index).padStart(3, "0")}`;
  };

  const isAutoSku = (sku, name, index = 1) =>
    String(sku || "").toLowerCase() === makeSku(name, index);

  const [formData, setFormData] = useState({
    name: "",
    slug: "",
    sku: "",
    description: "",
    price: "",
    salePrice: "",
    stock: "",
    lowStockAlert: 5,
    category: "",
    subcategory: "",
    header: "",
    status: "active",
    isFeatured: false,
    isTopDeal: false,
    deliveryMode: "inherit",
    tags: "",
    weight: "",
    length: "",
    breadth: "",
    height: "",
    brand: "",
    brandId: "",
    refurbishedDetails: { grade: "", warrantyMonths: "", batteryHealth: "", imeiNumber: "" },
    shelfLife: "",
    countryOfOrigin: "",
    fssaiLicense: "",
    isReturnable: true,
    returnPolicyNote: "",
    mainImage: null,   // Cloudinary URL string (for existing/URL-input images)
    mainPhoto: null,   // mobile: a NEW variant photo ticked as the front photo { colour, n }
    galleryImages: [], // Array of Cloudinary URL strings (existing images)
    highlights: [
      { icon: "", label: "" },
      { icon: "", label: "" },
      { icon: "", label: "" },
      { icon: "", label: "" },
    ],
    specifications: [],
    conditionType: "new",
    useOptions: false,
    variantOptions: [],
    variants: [
      {
        id: Date.now(),
        name: "",
        price: "",
        salePrice: "",
        stock: "",
        sku: "",
      },
    ],
  });

  const [dbCategories, setDbCategories] = useState([]);
  const [isLoadingCats, setIsLoadingCats] = useState(true);

  useEffect(() => {
    setFormData((prev) => {
      if (!prev.name) return prev;

      const nextSku =
        !prev.sku || isAutoSku(prev.sku, prev.name, 1)
          ? makeSku(prev.name, 1)
          : prev.sku;

      const nextVariants = prev.variants.map((variant, idx) => {
        const variantIndex = idx + 1;
        const shouldAuto =
          !variant.sku || isAutoSku(variant.sku, prev.name, variantIndex);
        return shouldAuto
          ? { ...variant, sku: makeSku(prev.name, variantIndex) }
          : variant;
      });

      const changed =
        nextSku !== prev.sku ||
        nextVariants.some((variant, idx) => variant !== prev.variants[idx]);

      return changed ? { ...prev, sku: nextSku, variants: nextVariants } : prev;
    });
  }, [formData.name]);

  React.useEffect(() => {
    const fetchCats = async () => {
      try {
        const res = await sellerApi.getCategoryTree();
        if (res.data.success) {
          const list = (res.data.results || res.data.result || [])
            .filter((h) => h.slug !== "all" && String(h.name || "").trim().toLowerCase() !== "all");
          setDbCategories(list);
        }
      } catch (error) {
        toast.error("Failed to load categories");
      } finally {
        setIsLoadingCats(false);
      }
    };
    fetchCats();
  }, []);

  const categories = dbCategories;

  // ------------------------------------------------------------------ editing: fill the form with the saved product
  useEffect(() => {
    if (!editId) return undefined;
    let alive = true;
    setLoadingProduct(true);
    setLoadError("");
    sellerApi
      .getProductById(editId)
      .then((res) => {
        const item = res?.data?.result;
        if (!alive) return;
        if (!item) {
          setLoadError("This product could not be found.");
          return;
        }
        const asList = (raw) => {
          let list = raw;
          if (typeof list === "string") {
            try {
              list = JSON.parse(list);
            } catch (e) {
              list = [];
            }
          }
          return Array.isArray(list) ? list : [];
        };
        const rawHighlights = asList(item.highlights);
        const highlights = [0, 1, 2, 3].map((i) => {
          const h = rawHighlights[i];
          if (!h) return { icon: "", label: "" };
          if (typeof h === "string") return { icon: "", label: h };
          return { icon: h.icon || h.id || "", label: h.label || h.name || h.title || "" };
        });
        const idOf = (v) => (v ? String(v._id || v) : "");
        setFormData((prev) => ({
          ...prev,
          name: item.name || "",
          slug: item.slug || "",
          sku: item.sku || "",
          description: item.description || "",
          price: item.price || "",
          salePrice: item.salePrice || "",
          stock: item.stock || "",
          lowStockAlert: item.lowStockAlert || 5,
          header: idOf(item.headerId),
          category: idOf(item.categoryId),
          subcategory: idOf(item.subcategoryId),
          status: item.status === "inactive" ? "inactive" : "active",
          isFeatured: Boolean(item.isFeatured),
          isTopDeal: Boolean(item.isTopDeal),
          deliveryMode: item.deliveryMode || "inherit",
          tags: Array.isArray(item.tags) ? item.tags.join(", ") : item.tags || "",
          weight: item.weight || "",
          length: item.length || "",
          breadth: item.breadth || "",
          height: item.height || "",
          brand: item.brand || "",
          brandId: idOf(item.brandId),
          conditionType: item.conditionType === "refurbished" ? "refurbished" : "new",
          refurbishedDetails: {
            grade: item.refurbishedDetails?.grade || "",
            warrantyMonths: item.refurbishedDetails?.warrantyMonths ?? "",
            batteryHealth: item.refurbishedDetails?.batteryHealth ?? "",
            imeiNumber: item.refurbishedDetails?.imeiNumber || "",
          },
          shelfLife: item.shelfLife || "",
          countryOfOrigin: item.countryOfOrigin || "",
          fssaiLicense: item.fssaiLicense || "",
          isReturnable: item.isReturnable !== false,
          returnPolicyNote: item.returnPolicyNote || "",
          mainImage: item.mainImage || null,
          mainPhoto: null,
          galleryImages: Array.isArray(item.galleryImages) ? item.galleryImages : [],
          highlights,
          specifications: asList(item.specifications).map((sp) => ({ key: sp?.key || "", value: sp?.value || "" })),
          ...optionsStateFromProduct(item),
          variants:
            Array.isArray(item.variants) && item.variants.length > 0
              ? item.variants.map((v, vi) => ({ ...v, id: v._id || `${Date.now()}-${vi}` }))
              : [{ id: Date.now(), name: "", price: item.price || "", salePrice: item.salePrice || "", stock: item.stock || "", sku: item.sku || "" }],
        }));
      })
      .catch((error) => {
        if (alive) setLoadError(error.response?.data?.message || "Could not open this product. Please try again.");
      })
      .finally(() => {
        if (alive) setLoadingProduct(false);
      });
    return () => {
      alive = false;
    };
  }, [editId]);

  const selectedHeader = useMemo(() => {
    return categories.find((h) => String(h._id || h.id || "") === String(formData.header || ""));
  }, [categories, formData.header]);

  const availableCategories = useMemo(() => {
    return selectedHeader?.children || [];
  }, [selectedHeader]);

  const selectedCategory = useMemo(() => {
    return availableCategories.find((c) => String(c._id || c.id || "") === String(formData.category || ""));
  }, [availableCategories, formData.category]);

  const availableSubcategories = useMemo(() => {
    return selectedCategory?.children || selectedCategory?.subcategories || [];
  }, [selectedCategory]);

  // ------------------------------------------------------------------ form type (normal / mobile) and brands
  const formType = formTypeOfHeader(selectedHeader);
  const template = useMemo(() => templateOfHeader(selectedHeader), [selectedHeader]);
  const isMobile = formType === "mobile";
  const isGrocery = formType === "grocery";
  const isCustom = formType === "custom"; // a form the admin built in the Form Builder
  const isStandard = !isMobile && !isGrocery && !isCustom;
  // the photos of the variants are added inside the variant cards (mobile, or a custom form with a photo option like Color)
  const photosInVariants = isMobile || (isCustom && template.photosInVariants === true);

  // grocery: every pack card shows its own photos. Saved packs (links in "images") are turned into photo tiles once.
  useEffect(() => {
    if (!isGrocery || !Array.isArray(formData.variants) || !formData.variants.length) return;
    if (!formData.variants.some((v) => v.photos === undefined)) return;
    const { rows, frontId } = packRowsFromProduct(formData.variants, formData.mainImage, formData.galleryImages);
    setFormData((prev) => ({ ...prev, variants: rows }));
    setGroceryFrontId(frontId);
  }, [isGrocery, formData.variants, formData.mainImage, formData.galleryImages]);

  useEffect(() => {
    const headerId = formData.header;
    if (!headerId) {
      setBrands([]);
      return undefined;
    }
    let alive = true;
    setBrandsLoading(true);
    sellerApi
      .getBrands(headerId)
      .then((res) => {
        if (alive) setBrands(Array.isArray(res.data?.results) ? res.data.results : []);
      })
      .catch(() => {
        if (alive) setBrands([]);
      })
      .finally(() => {
        if (alive) setBrandsLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [formData.header]);

  // a mobile always has the three options RAM / Storage / Color
  useEffect(() => {
    if (!template.lockedAxes) return;
    setFormData((prev) => {
      const axes = lockedAxesFor(template, prev.variantOptions);
      const same =
        prev.useOptions &&
        prev.variantOptions.length === axes.length &&
        axes.every((a, i) => prev.variantOptions[i]?.name === a.name);
      if (same) return prev;
      return { ...prev, useOptions: true, variantOptions: axes, variants: prev.variants.filter((v) => v.options) };
    });
  }, [template]);

  const changeHeader = (headerId) => {
    const nextHeader = categories.find((h) => String(h._id || h.id || "") === String(headerId));
    const nextTemplate = templateOfHeader(nextHeader);
    setStepError("");
    setFormData((prev) => ({
      ...prev,
      header: headerId,
      category: "",
      subcategory: "",
      brandId: "",
      brand: "",
      conditionType: "new",
      // grocery items are not returnable unless the seller says so; other forms start returnable again
      ...(nextTemplate.defaultReturnable === false && template.defaultReturnable !== false ? { isReturnable: false } : {}),
      ...(nextTemplate.defaultReturnable !== false && template.defaultReturnable === false ? { isReturnable: true } : {}),
      // leaving a mobile: its fixed options are not wanted on a normal product
      ...(template.lockedAxes && !nextTemplate.lockedAxes
        ? {
            useOptions: false,
            variantOptions: [],
            variants: [{ id: Date.now(), name: "", price: "", salePrice: "", stock: "", sku: "" }],
          }
        : {}),
      // from one fixed set of options to another (mobile -> laptop form): the old cards do not fit, start fresh
      ...(template.lockedAxes && nextTemplate.lockedAxes && template.lockedAxes.map((a) => a.name).join("|") !== nextTemplate.lockedAxes.map((a) => a.name).join("|")
        ? { variantOptions: [], variants: [] }
        : {}),
    }));
  };

  const changeBrand = ({ brandId, brand }) => {
    setStepError("");
    setFormData((prev) => {
      const next = { ...prev, brandId: brandId || "", brand: brand || "" };
      // a mobile title is "Brand + model": start it with the brand so the seller types only the model
      if (isMobile && brandId) {
        const oldBrand = String(prev.brand || "").trim();
        const startsWithOld = oldBrand && prev.name.trim().toLowerCase() === oldBrand.toLowerCase();
        if (!prev.name.trim() || startsWithOld) next.name = titleWithBrand(brand, "") + " ";
      }
      return next;
    });
  };

  /** The first thing the seller must fix on a step (plain words), or null. */
  const validateStep = (stepId) => {
    if (stepId === "category") {
      if (!formData.header) return "Please choose the header category first.";
      if (!formData.category) return "Please choose the main category.";
      if (isMobile) return checkMobileBrand(formData);
      return null;
    }
    if (stepId === "general") {
      if (!formData.name.trim()) return isMobile ? "Please write the mobile name (brand and model)." : "Please write the product name.";
      if (isCustom) return checkCustomDetails(template, formData.specifications);
      return isMobile ? checkMobileDetails(formData) : null;
    }
    if (stepId === "variants") {
      if (isMobile) return checkMobileVariants(formData) || checkMobilePhotos(formData, groupFiles);
      if (isCustom) return checkCustomVariants(template, formData) || (photosInVariants ? checkMobilePhotos(formData, groupFiles, "product") : null) || matrixSubmitParts(formData, groupFiles).error;
      if (isGrocery) return checkGroceryVariants(formData) || matrixSubmitParts(formData, groupFiles).error || checkGroceryPhotos(formData.variants);
      const matrix = matrixSubmitParts(formData, groupFiles);
      if (matrix.error) return matrix.error;
      if (!formData.useOptions) {
        const numbersError = formData.variants.map((v, i) => checkVariantNumbers(v, i === 0 ? "" : v.name || `Variant ${i + 1}`)).find(Boolean);
        if (numbersError) return numbersError;
        const bad = formData.variants.find((v) => v.salePrice && Number(v.salePrice) > Number(v.price));
        if (bad) return `Sale price can not be more than the price (${bad.name || "main variant"}).`;
      }
      return null;
    }
    if (stepId === "packing") return validateParcel(formData) || null;
    return null;
  };

  // a mobile has no separate Photos step: its photos are added inside each variant card
  const steps = photosInVariants
    ? STEPS.filter((st) => st.id !== "media")
    : isGrocery
      ? STEPS.filter((st) => st.id !== "media").map((st) => (st.id === "variants" ? { ...st, label: "Pack Sizes, Price & Photos", short: "Packs" } : st))
      : STEPS;
  const stepIndex = steps.findIndex((st) => st.id === modalTab);
  const showStep = (index) => {
    setStepError("");
    setModalTab(steps[index].id);
    setMaxStep((m) => Math.max(m, index));
    if (typeof window !== "undefined") window.scrollTo({ top: 0, behavior: "smooth" });
  };
  const goNext = () => {
    const message = validateStep(modalTab);
    if (message) {
      setStepError(message);
      return;
    }
    showStep(Math.min(stepIndex + 1, steps.length - 1));
  };
  const goBack = () => showStep(Math.max(stepIndex - 1, 0));

  const handleSave = async () => {
    // check every step in order; open the first one that has a problem
    for (const st of steps) {
      const message = validateStep(st.id);
      if (message) {
        setModalTab(st.id);
        setStepError(message);
        toast.error(message);
        return;
      }
    }
    // a number that looks like a mistake (e.g. 500 kg instead of 500 g): ask once
    if (!confirmParcelNumbers(formData)) {
      setModalTab("packing");
      return;
    }
    // grocery: the photos of every pack (new files + saved links) and the front photo
    const pack = isGrocery ? packPhotoParts(formData.variants, groceryFrontId) : null;
    const vm = matrixSubmitParts(pack ? { ...formData, variants: pack.variants } : formData, groupFiles);
    if (vm.error) {
      toast.error(vm.error);
      return;
    }
    const firstVariant = formData.variants[0] || {};
    setStepError("");
    setIsSaving(true);
    try {
      const data = new FormData();

      // Basic fields
      data.append("name", formData.name);
      data.append("slug", formData.slug);
      data.append("sku", formData.sku);
      data.append("description", formData.description);
      data.append("tags", formData.tags);
      data.append("weight", formData.weight);
      data.append("length", formData.length);
      data.append("breadth", formData.breadth);
      data.append("height", formData.height);
      data.append("brand", formData.brand);
      data.append("brandId", formData.brandId || "");
      data.append("shelfLife", formData.shelfLife);
      // grocery: the country is India unless an old product already says something else
      data.append("countryOfOrigin", isGrocery ? formData.countryOfOrigin || "India" : formData.countryOfOrigin);
      data.append("fssaiLicense", formData.fssaiLicense);
      data.append("status", formData.status);
      data.append("isFeatured", String(formData.isFeatured));
      data.append("isTopDeal", String(formData.isTopDeal));
      data.append("deliveryMode", formData.deliveryMode || "inherit");
      data.append("isReturnable", String(formData.isReturnable ?? true));
      data.append("returnPolicyNote", formData.returnPolicyNote || "");

      // Map top-level price/stock from first variant for indexing/listing
      data.append("price", firstVariant.price);
      data.append("salePrice", firstVariant.salePrice || 0);
      data.append("stock", firstVariant.stock);

      // Category IDs
      if (formData.header) data.append("headerId", formData.header);
      if (formData.category) data.append("categoryId", formData.category);
      if (formData.subcategory) data.append("subcategoryId", formData.subcategory);

      // Grocery: the photos belong to the pack cards (front photo = a saved link, or the name of the new file);
      // other forms: the Photos step
      const sendMainFile = isGrocery ? null : mainImageFile;
      const sendMainUrl = isGrocery ? pack.mainUrl : formData.mainImage;
      const sendGalleryFiles = isGrocery ? [] : galleryFiles;
      const sendGalleryUrls = isGrocery ? [] : formData.galleryImages;

      // Main image: send the actual File object if one was selected, otherwise send URL string
      if (sendMainFile instanceof File) {
        data.append("mainImage", sendMainFile);
      } else if (typeof sendMainUrl === "string" && sendMainUrl.trim() && !sendMainUrl.startsWith("data:")) {
        data.append("mainImage", sendMainUrl.trim());
      }

      if (isGrocery) {
        if (pack.mainField) data.append("mainPhotoField", pack.mainField);
        data.append("galleryImages", "[]"); // product photos now live in the packs
      }

      // Mobile: the seller ticked one NEW variant photo as the front photo -> tell the server which upload it is
      if (photosInVariants && formData.useOptions) {
        const field = frontPhotoField({ axes: formData.variantOptions, variants: formData.variants, groupFiles, mainImage: formData.mainImage, mainPhoto: formData.mainPhoto });
        if (field) data.append("mainPhotoField", field);
      }

      // Gallery images: send actual File objects for newly selected files
      if (sendGalleryFiles.length > 0) {
        sendGalleryFiles.forEach((file) => {
          if (file instanceof File) data.append("galleryImages", file);
        });
      }
      // Also send any existing gallery URLs (not files)
      if (Array.isArray(sendGalleryUrls) && sendGalleryUrls.length > 0) {
        const existingUrls = sendGalleryUrls.filter(
          (img) => typeof img === "string" && img.startsWith("http") && !img.startsWith("data:")
        );
        if (existingUrls.length > 0) {
          data.append("galleryImages", JSON.stringify(existingUrls));
        }
      }

      // Variants
      data.append("variants", JSON.stringify(vm.variants));
      data.append("variantOptions", vm.optionsJson);

      // Append variant image files
      vm.files.forEach(({ field, file }) => data.append(field, file));
      if (pack) pack.files.forEach(({ field, file }) => data.append(field, file));
      Object.keys(formData.useOptions ? {} : variantImageFiles).forEach((vIndex) => {
        const filesArray = variantImageFiles[vIndex];
        if (Array.isArray(filesArray)) {
           filesArray.forEach((file, imgIndex) => {
              if (file) {
                 data.append(`variantImage_${vIndex}_${imgIndex}`, file);
              }
           });
        } else if (filesArray instanceof File || (filesArray && typeof filesArray === 'object' && filesArray.name)) {
           data.append(`variantImage_${vIndex}_0`, filesArray);
        }
      });

      // Highlights
      const cleanedHighlights = (formData.highlights || [])
        .filter((h) => h && ((typeof h.label === "string" && h.label.trim().length > 0) || (typeof h.icon === "string" && h.icon.trim().length > 0)))
        .map((h) => ({
          icon: typeof h.icon === "string" ? h.icon.trim() : "",
          label: typeof h.label === "string" ? h.label.trim() : "",
        }));
      data.append("highlights", JSON.stringify(cleanedHighlights));

      // Specifications
      const cleanedSpecs = (formData.specifications || [])
        .filter((s) => s && (String(s.key || "").trim() || String(s.value || "").trim()))
        .map((s) => ({
          key: String(s.key || "").trim(),
          value: String(s.value || "").trim(),
        }));
      data.append("specifications", JSON.stringify(cleanedSpecs));

      data.append("conditionType", template.hasCondition ? formData.conditionType || "new" : "new");
      if (template.hasCondition && formData.conditionType === "refurbished") {
        data.append("refurbishedDetails", JSON.stringify(formData.refurbishedDetails || {}));
      }

      if (isEdit) {
        const response = await sellerApi.updateProduct(editId, data);
        toast.success(
          response?.data?.result?.approvalStatus === "pending"
            ? "Product changes submitted for admin approval"
            : response?.data?.message || "Product updated successfully",
        );
      } else {
        const response = await sellerApi.createProduct(data);
        toast.success(response?.data?.message || "Product published successfully!");
      }
      navigate("/seller/products");
    } catch (error) {
      toast.error(error.response?.data?.message || "Failed to save product");
    } finally {
      setIsSaving(false);
    }
  };

  const handleImageUpload = (e, type) => {
    if (e.target.files && e.target.files[0]) {
      const file = e.target.files[0];
      const previewUrl = URL.createObjectURL(file);
      if (type === "main") {
        // Revoke previous object URL to avoid memory leak
        if (mainImagePreview && mainImagePreview.startsWith("blob:")) {
          URL.revokeObjectURL(mainImagePreview);
        }
        setMainImageFile(file);
        setMainImagePreview(previewUrl);
        // Keep mainImage as null so we know it's a new file (not a URL string)
        setFormData({ ...formData, mainImage: null });
      } else {
        setGalleryFiles((prev) => [...prev, file]);
        setFormData({
          ...formData,
          galleryImages: [...formData.galleryImages, previewUrl],
        });
      }
    }
  };

  if (isEdit && (loadingProduct || loadError)) {
    return (
      <div className="max-w-6xl mx-auto py-16 text-center space-y-4" data-testid="edit-loading">
        {loadError ? (
          <>
            <p className="text-sm font-bold text-red-700">{loadError}</p>
            <Button variant="outline" onClick={() => navigate("/seller/products")}>
              Back to Products
            </Button>
          </>
        ) : (
          <p className="text-sm font-semibold text-slate-500">Opening the product…</p>
        )}
      </div>
    );
  }

  return (
    <div className="max-w-6xl mx-auto space-y-6 pb-12 px-1 sm:px-0 overflow-x-hidden">
      {/* Header */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3">
        <Button
          variant="ghost"
          className="pl-0 hover:bg-transparent hover:text-primary-600 shrink-0"
          onClick={() => navigate(-1)}>
          <HiOutlineArrowLeft className="mr-2 h-5 w-5" />
          Back to Products
        </Button>
        <div className="flex gap-2 sm:gap-3 w-full sm:w-auto">
          <Button variant="outline" className="flex-1 sm:flex-none" onClick={() => navigate(-1)}>
            Cancel
          </Button>
        </div>
      </div>

      <div className="bg-white rounded-lg shadow-xl overflow-hidden flex flex-col min-h-[600px] border border-slate-100">
        {isEdit && (
          <div className="px-4 pt-4 sm:px-6" data-testid="edit-title">
            <h1 className="text-lg font-black text-slate-900">Edit product</h1>
            <p className="text-xs font-semibold text-slate-500 break-words">{formData.name}</p>
          </div>
        )}
        {/* Steps */}
        <div className="border-b border-slate-100 bg-slate-50/70 px-3 py-3 sm:px-5" data-testid="stepper">
          <ol className="flex items-center justify-between gap-1 sm:gap-2">
            {steps.map((step, i) => {
              const done = i < stepIndex;
              const current = i === stepIndex;
              const reachable = i <= maxStep;
              return (
                <li key={step.id} className="flex flex-1 items-center gap-1 sm:gap-2 min-w-0">
                  <button
                    type="button"
                    disabled={!reachable}
                    onClick={() => showStep(i)}
                    data-testid={"stepbtn-" + step.id}
                    aria-current={current ? "step" : undefined}
                    className={cn(
                      "flex items-center gap-1.5 sm:gap-2 min-w-0 rounded-xl px-1.5 py-1.5 text-left",
                      reachable ? "cursor-pointer" : "cursor-not-allowed opacity-60",
                    )}>
                    <span
                      className={cn(
                        "flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-black",
                        current ? "bg-primary text-white" : done ? "bg-emerald-500 text-white" : "bg-slate-200 text-slate-600",
                      )}>
                      {done ? "✓" : i + 1}
                    </span>
                    <span className={cn("hidden md:block truncate text-xs font-bold", current ? "text-slate-900" : "text-slate-500")}>{step.label}</span>
                  </button>
                  {i < steps.length - 1 && <span className="h-px flex-1 bg-slate-200" />}
                </li>
              );
            })}
          </ol>
          <p className="mt-2 text-center text-xs font-extrabold text-slate-700 md:hidden" data-testid="step-title">
            Step {stepIndex + 1} of {steps.length}: {steps[stepIndex]?.label}
          </p>
        </div>

        {/* Content Area */}
        <div className="flex-1 p-4 sm:p-6 md:p-8 overflow-y-auto pb-24 sm:pb-16">
          {modalTab === "general" && (
            <div className="space-y-6 animate-in fade-in slide-in-from-right-2 duration-300">
              <div className="space-y-1.5 flex flex-col" data-testid="step-details">
                <label className="text-[10px] sm:text-xs font-bold text-slate-600 uppercase tracking-widest ml-1">
                  {isMobile ? "Mobile name (brand + model)" : "Product Title"} <span className="text-rose-500">*</span>
                </label>
                <input
                  value={formData.name}
                  onChange={(e) => {
                    const nextName = e.target.value;
                    setFormData((prev) => ({
                      ...prev,
                      name: nextName,
                      sku:
                        !prev.sku || isAutoSku(prev.sku, prev.name, 1)
                          ? makeSku(nextName, 1)
                          : prev.sku,
                      variants: prev.variants.map((variant, idx) => {
                        const variantIndex = idx + 1;
                        const shouldAuto =
                          !variant.sku ||
                          isAutoSku(variant.sku, prev.name, variantIndex);
                        return shouldAuto
                          ? { ...variant, sku: makeSku(nextName, variantIndex) }
                          : variant;
                      }),
                    }));
                  }}
                  className="w-full px-4 py-2.5 bg-slate-100 border-none rounded-md text-sm font-semibold outline-none ring-primary/5 focus:ring-2 transition-all"
                  placeholder={isMobile ? "e.g. Samsung Galaxy S24 5G" : isGrocery ? "e.g. Aashirvaad Atta (no pack size here)" : "e.g. Premium Basmati Rice"}
                  data-testid="product-title"
                />
              </div>
              {/* grocery: the product code is made automatically, the seller does not need to see it */}
              {!isGrocery && (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                <div className="space-y-1.5 flex flex-col">
                  <label className="text-[10px] sm:text-xs font-bold text-slate-600 uppercase tracking-widest ml-1">
                    Product Code (optional)
                  </label>
                  <input
                    value={formData.sku}
                    onChange={(e) =>
                      setFormData({ ...formData, sku: e.target.value })
                    }
                    className="w-full px-4 py-2.5 bg-slate-100 border-none rounded-md text-sm font-mono font-bold outline-none ring-primary/5 focus:ring-2 transition-all"
                    placeholder="AUTO-GENERATED"
                  />
                </div>
              </div>
              )}
              {isStandard && (
              <div className="grid grid-cols-1 md:grid-cols-3 gap-6 mt-6">
                <div className="space-y-1.5 flex flex-col">
                  <label className="text-[10px] sm:text-xs font-bold text-slate-600 uppercase tracking-widest ml-1">
                    Shelf Life
                  </label>
                  <input
                    value={formData.shelfLife}
                    onChange={(e) => setFormData({ ...formData, shelfLife: e.target.value })}
                    className="w-full px-4 py-2.5 bg-slate-100 border-none rounded-md text-sm font-semibold outline-none ring-primary/5 focus:ring-2 transition-all"
                    placeholder="e.g. 3 Days, 6 Months"
                  />
                </div>
                <div className="space-y-1.5 flex flex-col">
                  <label className="text-[10px] sm:text-xs font-bold text-slate-600 uppercase tracking-widest ml-1">
                    Country of Origin
                  </label>
                  <input
                    value={formData.countryOfOrigin}
                    onChange={(e) => setFormData({ ...formData, countryOfOrigin: e.target.value })}
                    className="w-full px-4 py-2.5 bg-slate-100 border-none rounded-md text-sm font-semibold outline-none ring-primary/5 focus:ring-2 transition-all"
                    placeholder="e.g. India"
                  />
                </div>
                <div className="space-y-1.5 flex flex-col">
                  <label className="text-[10px] sm:text-xs font-bold text-slate-600 uppercase tracking-widest ml-1">
                    FSSAI License
                  </label>
                  <input
                    value={formData.fssaiLicense}
                    onChange={(e) => setFormData({ ...formData, fssaiLicense: e.target.value })}
                    className="w-full px-4 py-2.5 bg-slate-100 border-none rounded-md text-sm font-semibold outline-none ring-primary/5 focus:ring-2 transition-all"
                    placeholder="e.g. 100123..."
                  />
                </div>
              </div>
              )}

{isMobile && <MobileDetailsForm formData={formData} setFormData={setFormData} />}
{isGrocery && <GroceryDetailsForm formData={formData} setFormData={setFormData} />}
{isCustom && <CustomDetailsForm template={template} formData={formData} setFormData={setFormData} />}
            </div>
          )}

          {modalTab === "media" && (
            <div className="space-y-6 animate-in fade-in slide-in-from-right-2 duration-300">
              <div>
                <h4 className="text-sm font-bold text-slate-900 mb-1">Product Images</h4>
                <p className="text-xs text-slate-500 font-medium">
                  Upload product photos. Images are automatically saved to your Cloudinary storage.
                </p>
              </div>

              {/* Main Product Image Section */}
              <div className="bg-slate-50 p-5 rounded-2xl border border-slate-200/80 space-y-3">
                <div className="flex items-center justify-between">
                  <label className="text-[10px] font-extrabold uppercase text-slate-600 tracking-wider">
                    Main Product Image
                  </label>
                  {(mainImagePreview || formData.mainImage) && (
                    <button
                      type="button"
                      onClick={() => {
                        if (mainImagePreview && mainImagePreview.startsWith("blob:")) {
                          URL.revokeObjectURL(mainImagePreview);
                        }
                        setMainImageFile(null);
                        setMainImagePreview(null);
                        setFormData({ ...formData, mainImage: null });
                      }}
                      className="text-xs text-rose-500 hover:text-rose-700 font-bold flex items-center gap-1 cursor-pointer"
                    >
                      <HiOutlineTrash className="h-3.5 w-3.5" /> Remove
                    </button>
                  )}
                </div>

                <div className="flex flex-col sm:flex-row gap-5 items-start sm:items-center">
                  <div className="h-32 w-32 shrink-0 rounded-2xl border-2 border-dashed border-slate-200 bg-white overflow-hidden flex items-center justify-center relative p-1 shadow-sm">
                    {mainImagePreview ? (
                      <img
                        src={mainImagePreview}
                        alt="Main Product Preview"
                        className="w-full h-full object-contain"
                      />
                    ) : formData.mainImage ? (
                      <img
                        src={formData.mainImage}
                        alt="Main Product"
                        className="w-full h-full object-contain"
                      />
                    ) : (
                      <div className="text-center p-2 text-slate-400">
                        <HiOutlinePhoto className="h-8 w-8 mx-auto text-slate-300" />
                        <span className="text-[10px] font-bold">No Image</span>
                      </div>
                    )}
                  </div>
                  <div className="flex-1 space-y-3 w-full">
                    <div>
                      <input
                        type="file"
                        accept="image/*"
                        id="main-image-upload"
                        onChange={(e) => handleImageUpload(e, "main")}
                        className="text-xs text-slate-500 file:mr-3 file:py-2 file:px-4 file:rounded-xl file:border-0 file:text-xs file:font-bold file:bg-slate-900 file:text-white hover:file:bg-slate-800 cursor-pointer"
                      />
                      <p className="text-[11px] text-slate-400 mt-1">PNG, JPG, WEBP up to 10MB</p>
                    </div>
                    <div>
                      <label className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block mb-1">
                        Or enter direct image URL
                      </label>
                      <input
                        type="text"
                        value={typeof formData.mainImage === "string" ? formData.mainImage : ""}
                        onChange={(e) => {
                          const val = e.target.value;
                          if (mainImagePreview && mainImagePreview.startsWith("blob:")) {
                            URL.revokeObjectURL(mainImagePreview);
                          }
                          setMainImageFile(null);
                          setMainImagePreview(null);
                          setFormData({ ...formData, mainImage: val });
                        }}
                        placeholder="https://res.cloudinary.com/..."
                        className="w-full px-4 py-2 bg-white border border-slate-200 rounded-xl text-xs font-semibold outline-none focus:ring-2 focus:ring-primary/10"
                      />
                    </div>
                  </div>
                </div>
              </div>

              {/* Gallery Images Section */}
              <div className="bg-slate-50 p-5 rounded-2xl border border-slate-200/80 space-y-3">
                <div className="flex items-center justify-between">
                  <div>
                    <label className="text-[10px] font-extrabold uppercase text-slate-600 tracking-wider block">
                      Gallery Images
                    </label>
                    <p className="text-[11px] text-slate-400">Add multiple additional images for customers to view</p>
                  </div>
                  <label className="cursor-pointer bg-primary/10 text-primary hover:bg-primary/20 px-3 py-1.5 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5">
                    <HiOutlinePlus className="h-4 w-4" />
                    <span>Upload Images</span>
                    <input
                      type="file"
                      accept="image/*"
                      multiple
                      className="hidden"
                      onChange={(e) => {
                        if (e.target.files && e.target.files.length > 0) {
                          const newFiles = Array.from(e.target.files);
                          const newPreviews = newFiles.map((f) => URL.createObjectURL(f));
                          setGalleryFiles((prev) => [...prev, ...newFiles]);
                          setFormData((prev) => ({
                            ...prev,
                            galleryImages: [...(prev.galleryImages || []), ...newPreviews],
                          }));
                        }
                      }}
                    />
                  </label>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-5 gap-3 pt-2">
                  {(formData.galleryImages || []).map((imgUrl, idx) => (
                    <div key={idx} className="relative h-24 rounded-xl border border-slate-200 bg-white overflow-hidden p-1 group shadow-xs">
                      <img
                        src={imgUrl}
                        alt={`Gallery ${idx + 1}`}
                        className="w-full h-full object-contain"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          if (imgUrl.startsWith("blob:")) {
                            URL.revokeObjectURL(imgUrl);
                          }
                          setFormData((prev) => ({
                            ...prev,
                            galleryImages: prev.galleryImages.filter((_, i) => i !== idx),
                          }));
                          setGalleryFiles((prev) => prev.filter((_, i) => i !== idx));
                        }}
                        className="absolute top-1 right-1 p-1 bg-red-500 text-white rounded-full opacity-0 group-hover:opacity-100 transition-opacity cursor-pointer"
                        aria-label="Remove image"
                      >
                        <HiOutlineXMark className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ))}
                  {(!formData.galleryImages || formData.galleryImages.length === 0) && (
                    <div className="col-span-full py-6 text-center text-slate-400 text-xs font-medium border-2 border-dashed border-slate-200 rounded-xl">
                      No gallery images uploaded yet
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {modalTab === "variants" && formData.useOptions && (
            <div className="space-y-6 animate-in fade-in slide-in-from-right-2 duration-300" data-testid="step-variants">
              {isGrocery ? (
                <div className="space-y-6">
                  <GroceryVariantRows
                    variants={formData.variants}
                    frontId={groceryFrontId}
                    onFrontChange={setGroceryFrontId}
                    onChange={({ variantOptions, variants }) => { setStepError(""); setFormData((prev) => ({ ...prev, variantOptions, variants })); }}
                  />
                </div>
              ) : (
              <VariantMatrixEditor
                locked={Boolean(template.lockedAxes)}
                suggestions={isCustom ? template.suggestions : null}
                priceLabel={isMobile || isCustom ? "Actual price (MRP)" : "Price"}
                saleLabel={isMobile || isCustom ? "Selling price" : "Sale price"}
                title={isMobile ? "Phone variants" : isCustom ? "Variants" : "Product Options"}
                subtitle={
                  isMobile
                    ? "Fill one card for each version of the phone you sell. For another RAM, Storage or Color, press Add another variant."
                    : isCustom
                      ? `Fill one card for each version you sell. For another ${template.lockedAxes.map((a) => a.name).join(", ").replace(/, ([^,]*)$/, " or $1")}, press Add another variant.`
                      : "Tap what changes (Size, Color...), add the values, then fill price and stock. Combinations appear by themselves."
                }
                axes={formData.variantOptions}
                variants={formData.variants}
                groupFiles={groupFiles}
                setGroupFiles={setGroupFiles}
                mainImage={formData.mainImage || ""}
                mainPhoto={formData.mainPhoto}
                onFrontChange={photosInVariants ? (patch) => setFormData((prev) => ({ ...prev, ...patch })) : undefined}
                onChange={({ variantOptions, variants }) => setFormData((prev) => ({ ...prev, variantOptions, variants }))}
                onSwitchToSimple={() => setFormData((prev) => ({ ...prev, useOptions: false, variantOptions: [] }))}
              />
              )}
            </div>
          )}

          {modalTab === "variants" && !formData.useOptions && (
            <div className="space-y-6 animate-in fade-in slide-in-from-right-2 duration-300">
              <div className="flex items-center justify-between">
                <div>
                  <h4 className="text-sm font-bold text-slate-900">
                    Product Variants
                  </h4>
                  <p className="text-xs text-slate-600 font-medium">
                    Add different sizes, colors or weights.
                  </p>
                  <button
                    type="button"
                    data-testid="use-options-btn"
                    onClick={() => setFormData((prev) => ({ ...prev, useOptions: true, variantOptions: [] }))}
                    className="mt-1 text-[11px] font-bold text-primary underline"
                  >
                    Product has Size / Color options? Use options instead
                  </button>
                </div>
                <button
                  onClick={() =>
                    setFormData((prev) => ({
                      ...prev,
                      variants: [
                        ...prev.variants,
                        {
                          id: Date.now(),
                          name: "",
                          price: "",
                          salePrice: "",
                          stock: "",
                          sku: makeSku(prev.name, prev.variants.length + 1),
                        },
                      ],
                    }))
                  }
                  className="flex items-center space-x-2 px-3 py-1.5 bg-primary/10 text-primary rounded-lg text-[10px] font-bold hover:bg-primary/20 transition-all">
                  <HiOutlineSquaresPlus className="h-4 w-4" />
                  <span>ADD VARIANT</span>
                </button>
              </div>

              <div className="space-y-3">
                {(formData.variants || []).map((variant, index) => (
                  <div key={variant.id} className="grid grid-cols-12 gap-3 p-4 bg-slate-50/50 rounded-2xl border border-slate-100 relative group">
                    <div className="col-span-12 md:col-span-3 space-y-1 flex flex-col justify-end">
                      <label className="text-xs font-bold text-slate-600 uppercase tracking-widest ml-1">
                        Variant Name
                      </label>
                      <input
                        value={variant.name}
                        onChange={(e) => {
                          setFormData((prev) => {
                            const newVariants = [...prev.variants];
                            newVariants[index].name = e.target.value;
                            return {
                              ...prev,
                              variants: newVariants,
                            };
                          });
                        }}
                        placeholder="e.g. 1kg, 1 pack, 1 liter..."
                        className="w-full px-3 py-2 bg-white ring-1 ring-slate-200 border-none rounded-xl text-xs font-semibold outline-none focus:ring-2 focus:ring-primary/10"
                      />
                    </div>
                    <div className="col-span-6 md:col-span-2 space-y-1 flex flex-col justify-end">
                      <label className="text-xs font-bold text-slate-600 uppercase tracking-widest ml-1">
                        Price
                      </label>
                      <input
                        type="number"
                        min="0"
                        onKeyDown={(e) => {
                          if (['-', '+', 'e', 'E'].includes(e.key)) {
                            e.preventDefault();
                          }
                        }}
                        value={variant.price}
                        onChange={(e) => {
                          const val = e.target.value;
                          if (val !== '' && Number(val) < 0) return;

                          if (val !== '' && variant.salePrice && Number(val) < Number(variant.salePrice)) {
                            toast.error("Regular price cannot be less than sale price");
                            return;
                          }

                          const newVariants = [...formData.variants];
                          newVariants[index].price = val;
                          setFormData({ ...formData, variants: newVariants });
                        }}
                        placeholder="500"
                        className="w-full px-3 py-2 bg-white ring-1 ring-slate-200 border-none rounded-xl text-xs font-bold outline-none focus:ring-2 focus:ring-primary/10"
                      />
                    </div>
                    <div className="col-span-6 md:col-span-2 space-y-1 flex flex-col justify-end">
                      <label className="text-[8px] font-bold text-brand-500 uppercase tracking-widest ml-1">
                        Sale
                      </label>
                      <input
                        type="number"
                        min="0"
                        onKeyDown={(e) => {
                          if (['-', '+', 'e', 'E'].includes(e.key)) {
                            e.preventDefault();
                          }
                        }}
                        value={variant.salePrice}
                        onChange={(e) => {
                          const val = e.target.value;
                          if (val !== '' && Number(val) < 0) return;

                          if (val !== '' && variant.price && Number(val) > Number(variant.price)) {
                            toast.error("Sale price cannot be greater than regular price");
                            return;
                          }

                          const newVariants = [...formData.variants];
                          newVariants[index].salePrice = val;
                          setFormData({ ...formData, variants: newVariants });
                        }}
                        placeholder="450"
                        className="w-full px-3 py-2 bg-brand-50 ring-1 ring-brand-100 border-none rounded-xl text-xs font-bold text-brand-700 outline-none focus:ring-2 focus:ring-brand-200"
                      />
                    </div>
                    <div className="col-span-6 md:col-span-2 space-y-1 flex flex-col justify-end">
                      <label className="text-xs font-bold text-slate-600 uppercase tracking-widest ml-1">
                        Stock
                      </label>
                      <input
                        type="number"
                        min="0"
                        onKeyDown={(e) => {
                          if (['-', '+', 'e', 'E'].includes(e.key)) {
                            e.preventDefault();
                          }
                        }}
                        value={variant.stock}
                        onChange={(e) => {
                          const val = e.target.value;
                          if (val !== '' && Number(val) < 0) return;
                          const newVariants = [...formData.variants];
                          newVariants[index].stock = val;
                          setFormData({ ...formData, variants: newVariants });
                        }}
                        placeholder="10"
                        className="w-full px-3 py-2 bg-white ring-1 ring-slate-200 border-none rounded-xl text-xs font-bold outline-none focus:ring-2 focus:ring-primary/10"
                      />
                    </div>
                    <div className="col-span-5 md:col-span-2 space-y-1 flex flex-col justify-end">
                      <label className="text-xs font-bold text-slate-600 uppercase tracking-widest ml-1">
                        Product Code
                      </label>
                      <input
                        value={variant.sku}
                        onChange={(e) => {
                          const newVariants = [...formData.variants];
                          newVariants[index].sku = e.target.value;
                          setFormData({ ...formData, variants: newVariants });
                        }}
                        placeholder={makeSku(formData.name, index + 1)}
                        className="w-full px-3 py-2 bg-white ring-1 ring-slate-200 border-none rounded-xl text-xs font-mono font-bold outline-none focus:ring-2 focus:ring-primary/10"
                      />
                    </div>
                    <div className="col-span-1 flex justify-end pb-1 flex-col pb-2">
                      <button
                        onClick={() => {
                          if (formData.variants.length > 1) {
                            setFormData((prev) => {
                              const remaining = prev.variants
                                .map((variant, idx) => ({ variant, oldIndex: idx + 1 }))
                                .filter((item) => item.oldIndex !== index + 1)
                                .map((item, newIdx) => {
                                  const shouldAuto =
                                    !item.variant.sku ||
                                    isAutoSku(item.variant.sku, prev.name, item.oldIndex);
                                  return {
                                    ...item.variant,
                                    sku: shouldAuto ? makeSku(prev.name, newIdx + 1) : item.variant.sku,
                                  };
                                });

                              const newFiles = { ...variantImageFiles };
                              delete newFiles[index];
                              
                              // Re-index variant images
                              const reindexedFiles = {};
                              Object.keys(newFiles).forEach(key => {
                                 const numKey = Number(key);
                                 if (numKey > index) {
                                    reindexedFiles[numKey - 1] = newFiles[key];
                                 } else {
                                    reindexedFiles[numKey] = newFiles[key];
                                 }
                              });
                              setVariantImageFiles(reindexedFiles);

                              return { ...prev, variants: remaining };
                            });
                          }
                        }}
                        className={`p-2 rounded-xl text-slate-400 hover:text-red-500 hover:bg-red-50 transition-colors ${formData.variants.length === 1 ? "opacity-50 cursor-not-allowed" : ""
                          }`}>
                        <HiOutlineTrash className="h-5 w-5" />
                      </button>
                    </div>

                    {/* Variant Images Row */}
                    <div className="col-span-12 mt-2 pt-3 border-t border-slate-200">
                        <label className="text-[10px] font-bold uppercase tracking-widest text-slate-500 mb-2 block ml-1">Variant Images (Max 5)</label>
                        <div className="flex gap-3 w-full overflow-x-auto pb-2 custom-scrollbar">
                           {[0, 1, 2, 3, 4].map(imgIdx => {
                              const hasFile = Boolean(variantImageFiles[index]?.[imgIdx]);
                              const hasUrl = Boolean(variant.images?.[imgIdx]);
                              const hasImage = hasFile || hasUrl;
                              return (
                                <div key={imgIdx} className="relative h-16 w-16 shrink-0 rounded-xl border-2 border-dashed border-slate-200 bg-white hover:border-primary/50 overflow-hidden flex items-center justify-center transition-colors group">
                                   {hasFile ? (
                                       <img src={URL.createObjectURL(variantImageFiles[index][imgIdx])} alt="" className="h-full w-full object-cover" />
                                   ) : hasUrl ? (
                                       <img src={variant.images[imgIdx]} alt="" className="h-full w-full object-cover" />
                                   ) : (
                                       <HiOutlinePhotograph className="h-5 w-5 text-slate-300" />
                                   )}

                                   {hasImage && (
                                     <button
                                       type="button"
                                       onClick={(e) => {
                                         e.stopPropagation();
                                         e.preventDefault();
                                         if (hasFile) {
                                           const newFiles = [...(variantImageFiles[index] || [])];
                                           delete newFiles[imgIdx];
                                           setVariantImageFiles({ ...variantImageFiles, [index]: newFiles });
                                         }
                                         if (hasUrl) {
                                           setFormData((prev) => {
                                             const updatedVariants = [...(prev.variants || [])];
                                             if (updatedVariants[index] && Array.isArray(updatedVariants[index].images)) {
                                               const updatedImages = [...updatedVariants[index].images];
                                               updatedImages.splice(imgIdx, 1);
                                               updatedVariants[index] = { ...updatedVariants[index], images: updatedImages };
                                             }
                                             return { ...prev, variants: updatedVariants };
                                           });
                                         }
                                       }}
                                       className="absolute top-1 right-1 z-20 p-1 bg-rose-500 hover:bg-rose-600 text-white rounded-full shadow-md transition-all cursor-pointer"
                                       title="Remove image"
                                     >
                                       <HiOutlineXMark className="w-3 h-3" />
                                     </button>
                                   )}

                                   {!hasImage && (
                                     <input
                                         type="file"
                                         accept="image/*"
                                         className="absolute inset-0 opacity-0 cursor-pointer z-10"
                                         onChange={e => {
                                             if (e.target.files?.[0]) {
                                                 const newFiles = [...(variantImageFiles[index] || [])];
                                                 newFiles[imgIdx] = e.target.files[0];
                                                 setVariantImageFiles({ ...variantImageFiles, [index]: newFiles });
                                             }
                                         }}
                                     />
                                   )}
                                </div>
                              );
                           })}
                        </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {modalTab === "category" && (
            <div className="space-y-7 animate-in fade-in slide-in-from-right-2 duration-300" data-testid="step-category">
              <div className="space-y-1.5 flex flex-col">
                <label className={stepLabelCls}>
                  1. Header category <span className="text-rose-500">*</span>
                </label>
                <ThemedSelect
                  value={formData.header}
                  onChange={(e) => changeHeader(e.target.value)}
                  data-testid="sel-header"
                  className={stepSelectCls}>
                  <option value="">Select header category</option>
                  {categories.map((h) => (
                    <option key={h._id || h.id} value={h._id || h.id}>
                      {h.name}
                    </option>
                  ))}
                </ThemedSelect>
              </div>

              <div className="space-y-1.5 flex flex-col">
                <label className={stepLabelCls}>
                  2. Main category <span className="text-rose-500">*</span>
                </label>
                <ThemedSelect
                  value={formData.category}
                  onChange={(e) => {
                    setStepError("");
                    setFormData({ ...formData, category: e.target.value, subcategory: "" });
                  }}
                  disabled={!formData.header}
                  data-testid="sel-category"
                  className={stepSelectCls}>
                  <option value="">{formData.header ? "Select main category" : "Choose the header category first"}</option>
                  {availableCategories.map((c) => (
                    <option key={c._id || c.id} value={c._id || c.id}>
                      {c.name}
                    </option>
                  ))}
                </ThemedSelect>
              </div>

              <div className="space-y-1.5 flex flex-col">
                <label className={stepLabelCls}>
                  3. Sub category <span className="font-semibold text-slate-400">(optional)</span>
                </label>
                <ThemedSelect
                  value={formData.subcategory}
                  onChange={(e) => setFormData({ ...formData, subcategory: e.target.value })}
                  disabled={!formData.category || availableSubcategories.length === 0}
                  data-testid="sel-subcategory"
                  className={stepSelectCls}>
                  <option value="">
                    {!formData.category
                      ? "Choose the main category first"
                      : availableSubcategories.length === 0
                        ? "No sub category here, skip this"
                        : "Skip, no sub category"}
                  </option>
                  {availableSubcategories.map((sc) => (
                    <option key={sc._id || sc.id} value={sc._id || sc.id}>
                      {sc.name}
                    </option>
                  ))}
                </ThemedSelect>
              </div>

              {template.hasCondition && formData.header && (
                <div className="space-y-2" data-testid="condition-section">
                  <label className={stepLabelCls}>
                    4. Is this phone New or Refurbished? <span className="text-rose-500">*</span>
                  </label>
                  <ThemedSelect
                    value={formData.conditionType || "new"}
                    onChange={(e) => setFormData({ ...formData, conditionType: e.target.value })}
                    data-testid="condition-select"
                    className={stepSelectCls}>
                    <option value="new">New (sealed box)</option>
                    <option value="refurbished">Refurbished (used, checked)</option>
                  </ThemedSelect>
                  <p className="text-[11px] text-slate-500">A new and a refurbished phone are two separate products. Add them one by one.</p>
                </div>
              )}

              {formData.header && (
                <div className="space-y-2" data-testid="brand-section">
                  <label className={stepLabelCls}>
                    {template.hasCondition ? 5 : 4}. Brand{" "}
                    {template.needsBrandFromList ? (
                      <span className="text-rose-500">*</span>
                    ) : (
                      <span className="font-semibold text-slate-400">(optional)</span>
                    )}
                  </label>
                  <BrandPicker
                    brands={brands}
                    brandId={formData.brandId}
                    brandText={formData.brandId ? "" : formData.brand}
                    onChange={changeBrand}
                    mustPickFromList={template.needsBrandFromList}
                    loading={brandsLoading}
                  />
                </div>
              )}
            </div>
          )}



          {modalTab === "general" && isStandard && (
            <div className="mt-8 pt-6 border-t border-slate-100 space-y-6">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-100">
                <div>
                  <h3 className="text-sm font-bold text-slate-800">More Details</h3>
                  <p className="text-xs text-slate-400 mt-0.5">
                    Add custom fields according to your product (e.g., Brand, Model Name, Tea Form, Shelf Life, etc.)
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setFormData((prev) => ({
                      ...prev,
                      specifications: [...(prev.specifications || []), { key: "", value: "" }],
                    }));
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-2 bg-primary text-white rounded-lg text-xs font-bold shadow-sm hover:bg-primary/90 transition-all self-start"
                >
                  <HiOutlinePlus className="w-4 h-4" />
                  <span>Add Field</span>
                </button>
              </div>

              {/* Quick suggestion tags */}
              <div>
                <label className="text-[11px] font-bold text-slate-500 uppercase tracking-wider block mb-2">
                  Quick Add Suggestions:
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {[
                    "Brand",
                    "Model Name",
                    "Type",
                    "Quantity",
                    "Pack Of",
                    "Tea Form",
                    "Container Type",
                    "Maximum Shelf Life",
                    "FSSAI Number",
                    "Usage Instructions",
                    "Nutrient Content",
                    "Ingredients",
                    "Additives",
                    "Net Quantity",
                    "Country of Origin",
                    "Weight",
                  ].map((suggestedKey) => {
                    const alreadyExists = (formData.specifications || []).some(
                      (s) => String(s.key || "").trim().toLowerCase() === suggestedKey.toLowerCase()
                    );
                    return (
                      <button
                        key={suggestedKey}
                        type="button"
                        disabled={alreadyExists}
                        onClick={() => {
                          setFormData((prev) => ({
                            ...prev,
                            specifications: [
                              ...(prev.specifications || []),
                              { key: suggestedKey, value: "" },
                            ],
                          }));
                        }}
                        className={cn(
                          "px-2.5 py-1 rounded-md text-xs font-medium transition-all border",
                          alreadyExists
                            ? "bg-slate-100 text-slate-400 border-slate-200 cursor-not-allowed opacity-60"
                            : "bg-slate-50 hover:bg-primary/10 hover:border-primary/30 text-slate-700 border-slate-200"
                        )}
                      >
                        + {suggestedKey}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Dynamic Specifications List */}
              <div className="space-y-3">
                {(!formData.specifications || formData.specifications.length === 0) ? (
                  <div className="p-8 border-2 border-dashed border-slate-200 rounded-xl text-center space-y-3">
                    <div className="w-10 h-10 rounded-full bg-slate-100 flex items-center justify-center mx-auto text-slate-400">
                      <HiOutlineCube className="w-5 h-5" />
                    </div>
                    <div>
                      <p className="text-xs font-bold text-slate-700">No details added yet</p>
                      <p className="text-[11px] text-slate-400 mt-0.5">
                        Click &apos;Add Field&apos; above or select any quick suggestion to add attributes.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setFormData((prev) => ({
                          ...prev,
                          specifications: [{ key: "", value: "" }],
                        }));
                      }}
                      className="px-3.5 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold rounded-lg transition-all"
                    >
                      Add First Detail
                    </button>
                  </div>
                ) : (
                  formData.specifications.map((spec, index) => (
                    <div
                      key={index}
                      className="flex items-center gap-3 p-3 bg-slate-50/70 border border-slate-200/80 rounded-xl hover:border-slate-300 transition-all"
                    >
                      <div className="flex-1">
                        <label className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block mb-1">
                          Field Name / Title
                        </label>
                        <input
                          type="text"
                          value={spec.key}
                          onChange={(e) => {
                            const next = [...(formData.specifications || [])];
                            next[index] = { ...next[index], key: e.target.value };
                            setFormData({ ...formData, specifications: next });
                          }}
                          placeholder="e.g. Brand, Model Name, Type"
                          className="w-full px-3 py-2 bg-white border border-slate-200 rounded-lg text-xs font-semibold text-slate-800 placeholder-slate-400 outline-none focus:ring-2 focus:ring-primary/10"
                        />
                      </div>

                      <div className="flex-[1.5]">
                        <label className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block mb-1">
                          Value
                        </label>
                        <input
                          type="text"
                          value={spec.value}
                          onChange={(e) => {
                            const next = [...(formData.specifications || [])];
                            next[index] = { ...next[index], value: e.target.value };
                            setFormData({ ...formData, specifications: next });
                          }}
                          placeholder="e.g. Tata Tea Premium, 1.5 kg, Pouch"
                          className="w-full px-3 py-2 bg-white border border-slate-200 rounded-lg text-xs font-semibold text-slate-800 placeholder-slate-400 outline-none focus:ring-2 focus:ring-primary/10"
                        />
                      </div>

                      <div className="pt-4">
                        <button
                          type="button"
                          onClick={() => {
                            const next = (formData.specifications || []).filter((_, i) => i !== index);
                            setFormData({ ...formData, specifications: next });
                          }}
                          className="p-2 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition-all"
                          title="Remove field"
                        >
                          <HiOutlineTrash className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}
          {modalTab === "packing" && (
            <div className="space-y-6 animate-in fade-in slide-in-from-right-2 duration-300" data-testid="step-packing">
              <div>
                <h4 className="text-sm font-bold text-slate-900">Packing and delivery</h4>
                <p className="text-xs text-slate-500 mt-0.5">The size of the parcel decides the courier charge. Pick the closest box below.</p>
              </div>
              <ParcelSizeFields formData={formData} setFormData={setFormData} grocery={isGrocery} />
              {/* Return Policy & Non-Returnable Flag */}
              <div className="bg-slate-50/90 p-5 rounded-2xl border border-slate-200/90 space-y-4">
                <div>
                  <h4 className="text-xs font-bold text-slate-800 uppercase tracking-wider flex items-center gap-2">
                    <HiOutlineArrowPath className="h-4 w-4 text-primary" />
                    Return Policy Settings (रिटर्न पॉलिसी सेटिंग्स)
                  </h4>
                  <p className="text-[11px] text-slate-500 font-medium mt-0.5">
                    💡 Perishable (दूध, फल, ब्रेड) या Hygiene items के लिए रिटर्न बंद करें।
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="space-y-1.5 flex flex-col">
                    <label className="text-[10px] font-bold text-slate-600 uppercase tracking-wider">
                      Is Product Returnable? (रिटर्न संभव है?)
                    </label>
                    <ThemedSelect
                      value={formData.isReturnable ? "true" : "false"}
                      onChange={(e) => setFormData({ ...formData, isReturnable: e.target.value === "true" })}
                      className="w-full px-3.5 py-2.5 bg-white border border-slate-200 rounded-xl text-xs font-semibold outline-none focus:ring-2 focus:ring-primary/20"
                    >
                      <option value="true">✅ Yes (Returnable)</option>
                      <option value="false">❌ No (Non-Returnable)</option>
                    </ThemedSelect>
                  </div>

                  <div className="space-y-1.5 flex flex-col sm:col-span-1">
                    <label className="text-[10px] font-bold text-slate-600 uppercase tracking-wider">
                      Policy Note (Reason if Non-returnable)
                    </label>
                    <input
                      value={formData.returnPolicyNote}
                      onChange={(e) => setFormData({ ...formData, returnPolicyNote: e.target.value })}
                      className="w-full px-3.5 py-2.5 bg-white border border-slate-200 rounded-xl text-xs font-semibold outline-none focus:ring-2 focus:ring-primary/20"
                      placeholder="e.g. Perishable dairy product"
                    />
                  </div>
                </div>
              </div>
              {/* Delivery Mode Override */}
              <div className="space-y-2 flex flex-col p-3 sm:p-4 rounded-xl bg-slate-50 border border-slate-200">
                <label className="text-[10px] sm:text-xs font-bold text-slate-700 uppercase tracking-wider flex flex-wrap items-center justify-between gap-2">
                  <span>Delivery Mode</span>
                  <span className="text-[9px] text-brand-600 font-semibold bg-brand-50 px-2 py-0.5 rounded border border-brand-200 uppercase whitespace-nowrap">Hybrid Rules Engine</span>
                </label>
                <ThemedSelect
                  value={formData.deliveryMode || "inherit"}
                  onChange={(e) => setFormData({ ...formData, deliveryMode: e.target.value })}
                  className="w-full px-3 sm:px-4 py-2.5 bg-white border border-slate-200 rounded-md text-xs sm:text-sm font-semibold outline-none cursor-pointer focus:ring-2 focus:ring-primary/5 transition-all"
                >
                  <option value="inherit">📁 Follow Category Default</option>
                  <option value="quick_only">⚡ Quick Only (Local – 15 Mins)</option>
                  <option value="both">🔄 Both (Local + Shiprocket)</option>
                </ThemedSelect>
                <p className="text-[11px] text-slate-500 break-words">
                  &apos;Follow Category&apos; uses the category&apos;s default delivery rule. Set &apos;Quick Only&apos; for perishables (milk/veggies) and &apos;Both&apos; for electronics/fashion.
                </p>
              </div>

              <div className="space-y-1.5 flex flex-col" data-testid="about-item">
                <label className={stepLabelCls}>About this item</label>
                <textarea
                  value={formData.description}
                  onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                  onWheel={(e) => e.stopPropagation()}
                  onTouchMove={(e) => e.stopPropagation()}
                  data-testid="about-textarea"
                  className="w-full px-4 py-3 bg-slate-100 border-none rounded-2xl text-sm font-semibold min-h-[160px] max-h-[260px] outline-none transition-all focus:ring-2 focus:ring-primary/5 resize-none overflow-y-auto custom-scrollbar"
                  placeholder="Describe the item here..."
                />
              </div>

              <div className="rounded-2xl border border-slate-200 bg-white p-4">
                <label className={stepLabelCls}>Show this product to customers?</label>
                <ThemedSelect
                  value={formData.status}
                  onChange={(e) => setFormData({ ...formData, status: e.target.value })}
                  data-testid="sel-status"
                  className={stepSelectCls + " mt-2"}>
                  <option value="active">Yes, publish it</option>
                  <option value="inactive">No, keep it as a draft</option>
                </ThemedSelect>
              </div>
            </div>
          )}

          {stepError && (
            <p role="alert" data-testid="step-error" className="mt-6 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-bold text-red-700">
              {stepError}
            </p>
          )}

          {/* Back / Next */}
          <div className="mt-8 flex gap-3" data-testid="step-nav">
            {stepIndex > 0 && (
              <Button variant="outline" className="flex-1 sm:flex-none sm:min-w-[130px]" onClick={goBack} data-testid="step-back">
                Back
              </Button>
            )}
            {stepIndex < steps.length - 1 ? (
              <Button className="flex-1 sm:flex-none sm:min-w-[160px]" onClick={goNext} data-testid="step-next">
                Next: {steps[stepIndex + 1].short}
              </Button>
            ) : (
              <Button onClick={handleSave} disabled={isSaving} className="flex-1 sm:flex-none sm:min-w-[180px]" data-testid="step-publish">
                {isSaving ? (
                  <>
                    <HiOutlineArrowPath className="mr-2 h-5 w-5 animate-spin" />
                    {isEdit ? "Saving..." : "Publishing..."}
                  </>
                ) : isEdit ? (
                  "Save Changes"
                ) : (
                  "Save & Publish"
                )}
              </Button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

export default AddProduct;
