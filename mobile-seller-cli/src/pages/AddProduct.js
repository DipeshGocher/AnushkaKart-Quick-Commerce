import { useEffect, useMemo, useRef, useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";
import TextInput from "../components/TextInput";
import { useLocalSearchParams, useRouter } from "../navigation/router";
import { Image } from "../components/Img";
import { ArrowLeft, Plus, RefreshCw, Trash2, X } from "lucide-react-native";
import { sellerApi } from "../api/sellerApi";
import { apiErrorMessage } from "../api/client";
import Page from "../components/Page";
import { Button, Dialog, SelectField, TextField } from "../components/ui";
import BrandPicker from "../product/BrandPicker";
import MobileDetailsForm from "../product/MobileDetailsForm";
import GroceryDetailsForm from "../product/GroceryDetailsForm";
import CustomDetailsForm from "../product/CustomDetailsForm";
import GroceryVariantRows from "../product/GroceryVariantRows";
import ParcelSizeFields from "../product/ParcelSizeFields";
import VariantMatrixEditor from "../product/VariantMatrixEditor";
import { colors, fonts, radius } from "../theme";
import useLiveRefresh from "../live/useLiveRefresh";
import { pickImages, fileField } from "../utils/pickImages";
import { parcelConfirmQuestion, validateParcel } from "../utils/parcel";
import { checkVariantNumbers } from "../utils/productNumbers";
import { checkGroceryPhotos, checkGroceryVariants, packPhotoParts, packRowsFromProduct, checkMobileBrand, checkMobileDetails, checkMobilePhotos, checkMobileVariants, checkCustomDetails, checkCustomVariants, formTypeOfHeader, lockedAxesFor, templateOfHeader, titleWithBrand } from "../utils/productTemplates";
import { frontPhotoField, matrixSubmitParts, optionsStateFromProduct } from "../utils/variantMatrix";
import { toast } from "../utils/toast";

// The steps of the form, in the order the seller fills them.
const STEPS = [
  { id: "category", label: "Category & Brand", short: "Category" },
  { id: "general", label: "Product Details", short: "Details" },
  { id: "variants", label: "Variants & Price", short: "Price" },
  { id: "media", label: "Photos", short: "Photos" },
  { id: "packing", label: "Packing & Publish", short: "Publish" },
];

const SPEC_SUGGESTIONS = ["Brand", "Model Name", "Type", "Quantity", "Pack Of", "Tea Form", "Container Type", "Maximum Shelf Life", "FSSAI Number", "Usage Instructions", "Nutrient Content", "Ingredients", "Additives", "Net Quantity", "Country of Origin", "Weight"];

const RETURNABLE = [
  { value: "true", label: "✅ Yes (Returnable)" },
  { value: "false", label: "❌ No (Non-Returnable)" },
];
const DELIVERY_MODES = [
  { value: "inherit", label: "📁 Follow Category Default" },
  { value: "quick_only", label: "⚡ Quick Only (Local – 15 Mins)" },
  { value: "both", label: "🔄 Both (Local + Shiprocket)" },
];
const CONDITIONS = [
  { value: "new", label: "New (sealed box)" },
  { value: "refurbished", label: "Refurbished (used, checked)" },
];
const STATUSES = [
  { value: "active", label: "Yes, publish it" },
  { value: "inactive", label: "No, keep it as a draft" },
];

const makeSku = (name, index = 1) => {
  const prefix = String(name || "").toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 5) || "item";
  return `${prefix}-${String(index).padStart(3, "0")}`;
};
const isAutoSku = (sku, name, index = 1) => String(sku || "").toLowerCase() === makeSku(name, index);

const blankVariant = () => ({ id: Date.now(), name: "", price: "", salePrice: "", stock: "", sku: "" });

const INITIAL = () => ({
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
  mainImage: null, // saved photo URL
  mainPhoto: null, // mobile: a NEW variant photo ticked as the front photo { colour, n }
  galleryImages: [], // saved photo URLs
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
  variants: [blankVariant()],
});

function Field({ label, required, optional, children, hint }) {
  return (
    <View style={{ gap: 6 }}>
      <Text style={s.label}>
        {label}
        {required ? <Text style={{ color: colors.rose500 }}> *</Text> : null}
        {optional ? <Text style={{ color: colors.slate400, fontFamily: fonts.semibold }}> (optional)</Text> : null}
      </Text>
      {children}
      {hint ? <Text style={s.hint}>{hint}</Text> : null}
    </View>
  );
}

// Add / edit one product: the same step-by-step form as the web (route "products/add" and "products/<id>").
export default function AddProduct() {
  const router = useRouter();
  const params = useLocalSearchParams();
  const editId = params.id && params.id !== "add" ? String(Array.isArray(params.id) ? params.id[0] : params.id) : "";
  const isEdit = Boolean(editId);
  const scrollRef = useRef(null);

  const [loadingProduct, setLoadingProduct] = useState(isEdit);
  const [loadError, setLoadError] = useState("");
  const [modalTab, setModalTab] = useState("category");
  const [maxStep, setMaxStep] = useState(isEdit ? STEPS.length - 1 : 0); // the furthest step reached (editing: every step is open)
  const [stepError, setStepError] = useState("");
  const [brands, setBrands] = useState([]);
  const [brandsLoading, setBrandsLoading] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [variantImageFiles, setVariantImageFiles] = useState({}); // simple variants: { [index]: [{uri,name,type}] }
  const [groupFiles, setGroupFiles] = useState({}); // new photos per colour (Size/Color options)
  const [mainImageFile, setMainImageFile] = useState(null);
  const [galleryFiles, setGalleryFiles] = useState([]);
  const [groceryFrontId, setGroceryFrontId] = useState(null); // grocery: id of the pack photo ticked for the front
  const [parcelAsk, setParcelAsk] = useState("");
  const [formData, setFormData] = useState(INITIAL);
  const [dbCategories, setDbCategories] = useState([]);

  // ----- keep the automatic product code in step with the name
  useEffect(() => {
    setFormData((prev) => {
      if (!prev.name) return prev;
      const nextSku = !prev.sku || isAutoSku(prev.sku, prev.name, 1) ? makeSku(prev.name, 1) : prev.sku;
      const nextVariants = prev.variants.map((variant, idx) => {
        const shouldAuto = !variant.sku || isAutoSku(variant.sku, prev.name, idx + 1);
        return shouldAuto ? { ...variant, sku: makeSku(prev.name, idx + 1) } : variant;
      });
      const changed = nextSku !== prev.sku || nextVariants.some((variant, idx) => variant !== prev.variants[idx]);
      return changed ? { ...prev, sku: nextSku, variants: nextVariants } : prev;
    });
  }, [formData.name]);

  const loadCategories = async (quiet) => {
    try {
      const res = await sellerApi.getCategoryTree();
      if (res.data.success) setDbCategories((res.data.results || res.data.result || []).filter((h) => h.slug !== "all" && String(h.name || "").trim().toLowerCase() !== "all"));
    } catch {
      if (quiet !== true) toast.error("Failed to load categories");
    }
  };
  useEffect(() => {
    loadCategories();
  }, []);
  // a category or brand the admin added meanwhile appears in the lists
  useLiveRefresh(() => {
    loadCategories(true);
    const headerId = formData.header;
    if (!headerId) return;
    sellerApi
      .getBrands(headerId)
      .then((res) => Array.isArray(res.data?.results) && setBrands(res.data.results))
      .catch(() => {});
  });

  const categories = dbCategories;

  // ----- editing: fill the form with the saved product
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
            } catch {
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
        if (alive) setLoadError(apiErrorMessage(error, "Could not open this product. Please try again."));
      })
      .finally(() => {
        if (alive) setLoadingProduct(false);
      });
    return () => {
      alive = false;
    };
  }, [editId]);

  const selectedHeader = useMemo(() => categories.find((h) => String(h._id || h.id || "") === String(formData.header || "")), [categories, formData.header]);
  const availableCategories = useMemo(() => selectedHeader?.children || [], [selectedHeader]);
  const selectedCategory = useMemo(() => availableCategories.find((c) => String(c._id || c.id || "") === String(formData.category || "")), [availableCategories, formData.category]);
  const availableSubcategories = useMemo(() => selectedCategory?.children || selectedCategory?.subcategories || [], [selectedCategory]);

  // ----- form type (normal / mobile) and brands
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
      const same = prev.useOptions && prev.variantOptions.length === axes.length && axes.every((a, i) => prev.variantOptions[i]?.name === a.name);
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
      ...(template.lockedAxes && !nextTemplate.lockedAxes ? { useOptions: false, variantOptions: [], variants: [blankVariant()] } : {}),
      // from one fixed set of options to another (mobile -> laptop form): the old cards do not fit, start fresh
      ...(template.lockedAxes && nextTemplate.lockedAxes && template.lockedAxes.map((a) => a.name).join("|") !== nextTemplate.lockedAxes.map((a) => a.name).join("|") ? { variantOptions: [], variants: [] } : {}),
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
    scrollRef.current?.scrollTo?.({ y: 0, animated: true });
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
  const leave = () => {
    if (router.canGoBack()) router.back();
    else router.replace("/products");
  };

  const handleSave = async (parcelChecked = false) => {
    if (isSaving) return;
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
    if (!parcelChecked) {
      const question = parcelConfirmQuestion(formData);
      if (question) {
        setModalTab("packing");
        setParcelAsk(question);
        return;
      }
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

      // top-level price/stock from the first variant (for listing)
      data.append("price", firstVariant.price);
      data.append("salePrice", firstVariant.salePrice || 0);
      data.append("stock", firstVariant.stock);

      if (formData.header) data.append("headerId", formData.header);
      if (formData.category) data.append("categoryId", formData.category);
      if (formData.subcategory) data.append("subcategoryId", formData.subcategory);

      // grocery: the photos belong to the pack cards (front photo = a saved link, or the name of the new file);
      // other forms: the Photos step
      const sendMainFile = isGrocery ? null : mainImageFile;
      const sendMainUrl = isGrocery ? pack.mainUrl : formData.mainImage;
      const sendGalleryFiles = isGrocery ? [] : galleryFiles;
      const sendGalleryUrls = isGrocery ? [] : formData.galleryImages;

      // main image: the new photo if one was picked, otherwise the saved URL
      if (sendMainFile) data.append("mainImage", fileField(sendMainFile));
      else if (typeof sendMainUrl === "string" && sendMainUrl.trim()) data.append("mainImage", sendMainUrl.trim());

      if (isGrocery) {
        if (pack.mainField) data.append("mainPhotoField", pack.mainField);
        data.append("galleryImages", "[]"); // product photos now live in the packs
      }

      // mobile: the seller ticked one NEW variant photo as the front photo -> tell the server which upload it is
      if (photosInVariants && formData.useOptions) {
        const field = frontPhotoField({ axes: formData.variantOptions, variants: formData.variants, groupFiles, mainImage: formData.mainImage, mainPhoto: formData.mainPhoto });
        if (field) data.append("mainPhotoField", field);
      }

      // gallery: new photos as files, saved ones as URLs
      sendGalleryFiles.forEach((file) => data.append("galleryImages", fileField(file)));
      const existingUrls = (sendGalleryUrls || []).filter((img) => typeof img === "string" && img.startsWith("http"));
      if (existingUrls.length > 0) data.append("galleryImages", JSON.stringify(existingUrls));

      data.append("variants", JSON.stringify(vm.variants));
      data.append("variantOptions", vm.optionsJson);
      vm.files.forEach(({ field, file }) => data.append(field, fileField(file)));
      if (pack) pack.files.forEach(({ field, file }) => data.append(field, fileField(file)));
      if (!formData.useOptions) {
        Object.keys(variantImageFiles).forEach((vIndex) => {
          (variantImageFiles[vIndex] || []).forEach((file, imgIndex) => {
            if (file) data.append(`variantImage_${vIndex}_${imgIndex}`, fileField(file));
          });
        });
      }

      const cleanedHighlights = (formData.highlights || [])
        .filter((h) => h && ((typeof h.label === "string" && h.label.trim().length > 0) || (typeof h.icon === "string" && h.icon.trim().length > 0)))
        .map((h) => ({ icon: typeof h.icon === "string" ? h.icon.trim() : "", label: typeof h.label === "string" ? h.label.trim() : "" }));
      data.append("highlights", JSON.stringify(cleanedHighlights));

      const cleanedSpecs = (formData.specifications || [])
        .filter((sp) => sp && (String(sp.key || "").trim() || String(sp.value || "").trim()))
        .map((sp) => ({ key: String(sp.key || "").trim(), value: String(sp.value || "").trim() }));
      data.append("specifications", JSON.stringify(cleanedSpecs));

      data.append("conditionType", template.hasCondition ? formData.conditionType || "new" : "new");
      if (template.hasCondition && formData.conditionType === "refurbished") data.append("refurbishedDetails", JSON.stringify(formData.refurbishedDetails || {}));

      if (isEdit) {
        const response = await sellerApi.updateProduct(editId, data);
        toast.success(response?.data?.result?.approvalStatus === "pending" ? "Product changes submitted for admin approval" : response?.data?.message || "Product updated successfully");
      } else {
        const response = await sellerApi.createProduct(data);
        toast.success(response?.data?.message || "Product published successfully!");
      }
      router.replace("/products");
    } catch (error) {
      toast.error(apiErrorMessage(error, "Failed to save product"));
    } finally {
      setIsSaving(false);
    }
  };

  // ----- photos (Photos step, simple variants)
  const addMainPhoto = async () => {
    try {
      const picked = await pickImages({ limit: 1 });
      if (picked.tooBig?.length) toast.error("A photo must be smaller than 10 MB.");
      if (!picked[0]) return;
      setMainImageFile(picked[0]);
      setFormData((prev) => ({ ...prev, mainImage: null }));
    } catch {
      toast.error("Could not open your photos.");
    }
  };
  const addGalleryPhotos = async () => {
    try {
      const picked = await pickImages({ limit: 10 });
      if (picked.tooBig?.length) toast.error("A photo must be smaller than 10 MB.");
      if (picked.length) setGalleryFiles((prev) => [...prev, ...picked]);
    } catch {
      toast.error("Could not open your photos.");
    }
  };
  const addVariantPhotos = async (index) => {
    const have = (variantImageFiles[index] || []).length + (formData.variants[index]?.images || []).length;
    if (have >= 5) return toast.error("Maximum 5 photos per variant.");
    try {
      const picked = await pickImages({ limit: 5 - have });
      if (picked.tooBig?.length) toast.error("A photo must be smaller than 10 MB.");
      if (picked.length) setVariantImageFiles((prev) => ({ ...prev, [index]: [...(prev[index] || []), ...picked] }));
    } catch {
      toast.error("Could not open your photos.");
    }
  };

  const setVariantField = (index, patch) => setFormData((prev) => ({ ...prev, variants: prev.variants.map((v, i) => (i === index ? { ...v, ...patch } : v)) }));

  const removeVariant = (index) => {
    if (formData.variants.length <= 1) return;
    setFormData((prev) => {
      const remaining = prev.variants
        .map((variant, idx) => ({ variant, oldIndex: idx + 1 }))
        .filter((item) => item.oldIndex !== index + 1)
        .map((item, newIdx) => {
          const shouldAuto = !item.variant.sku || isAutoSku(item.variant.sku, prev.name, item.oldIndex);
          return { ...item.variant, sku: shouldAuto ? makeSku(prev.name, newIdx + 1) : item.variant.sku };
        });
      return { ...prev, variants: remaining };
    });
    // the photos of the later variants move up one place
    setVariantImageFiles((prev) => {
      const next = {};
      Object.keys(prev).forEach((key) => {
        const k = Number(key);
        if (k === index) return;
        next[k > index ? k - 1 : k] = prev[key];
      });
      return next;
    });
  };

  if (isEdit && (loadingProduct || loadError)) {
    return (
      <Page>
        <View style={{ alignItems: "center", paddingVertical: 64, gap: 16 }}>
          {loadError ? (
            <>
              <Text style={{ fontFamily: fonts.bold, fontSize: 14, color: "#B91C1C", textAlign: "center" }}>{loadError}</Text>
              <Button title="Back to Products" variant="outline" onPress={() => router.replace("/products")} />
            </>
          ) : (
            <>
              <ActivityIndicator size="large" color={colors.primary} />
              <Text style={{ fontFamily: fonts.semibold, fontSize: 14, color: colors.slate500 }}>Opening the product…</Text>
            </>
          )}
        </View>
      </Page>
    );
  }

  const categoryOptions = [{ value: "", label: "Select header category" }, ...categories.map((h) => ({ value: String(h._id || h.id), label: h.name }))];
  const mainOptions = [{ value: "", label: formData.header ? "Select main category" : "Choose the header category first" }, ...availableCategories.map((c) => ({ value: String(c._id || c.id), label: c.name }))];
  const subOptions = [
    { value: "", label: !formData.category ? "Choose the main category first" : availableSubcategories.length === 0 ? "No sub category here, skip this" : "Skip, no sub category" },
    ...availableSubcategories.map((sc) => ({ value: String(sc._id || sc.id), label: sc.name })),
  ];

  const mainPreview = mainImageFile?.uri || formData.mainImage || null;
  const savedGallery = formData.galleryImages || [];

  return (
    <Page scrollRef={scrollRef}>
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
        <Pressable onPress={leave} style={{ flexDirection: "row", alignItems: "center", gap: 8, paddingVertical: 4 }}>
          <ArrowLeft size={20} color={colors.slate700} />
          <Text style={{ fontFamily: fonts.semibold, fontSize: 14, color: colors.slate700 }}>Back to Products</Text>
        </Pressable>
        <Button title="Cancel" variant="outline" small onPress={leave} />
      </View>

      <View style={s.card}>
        {isEdit ? (
          <View style={{ paddingHorizontal: 16, paddingTop: 16 }}>
            <Text style={{ fontFamily: fonts.black, fontSize: 18, color: colors.slate900 }}>Edit product</Text>
            <Text style={{ fontFamily: fonts.semibold, fontSize: 12, color: colors.slate500 }}>{formData.name}</Text>
          </View>
        ) : null}

        {/* steps */}
        <View style={s.stepper}>
          <View style={{ flexDirection: "row", alignItems: "center" }}>
            {steps.map((step, i) => {
              const done = i < stepIndex;
              const current = i === stepIndex;
              const reachable = i <= maxStep;
              return [
                <Pressable key={step.id} disabled={!reachable} onPress={() => showStep(i)} style={{ opacity: reachable ? 1 : 0.6 }} accessibilityLabel={step.label}>
                  <View style={[s.dot, current ? { backgroundColor: colors.primary } : done ? { backgroundColor: colors.emerald500 } : { backgroundColor: colors.slate200 }]}>
                    <Text style={[s.dotText, (current || done) && { color: colors.white }]}>{done ? "✓" : i + 1}</Text>
                  </View>
                </Pressable>,
                i < steps.length - 1 ? <View key={step.id + "-line"} style={{ height: 1, flex: 1, backgroundColor: colors.slate200, marginHorizontal: 6 }} /> : null,
              ];
            })}
          </View>
          <Text style={s.stepTitle}>
            Step {stepIndex + 1} of {steps.length}: {steps[stepIndex]?.label}
          </Text>
        </View>

        <View style={{ padding: 16, gap: 24 }}>
          {/* ---------------- category */}
          {modalTab === "category" ? (
            <View style={{ gap: 24 }}>
              <Field label="1. Header category" required>
                <SelectField value={formData.header} options={categoryOptions} onChange={changeHeader} placeholder="Select header category" label="Header category" />
              </Field>
              <Field label="2. Main category" required>
                <SelectField
                  value={formData.category}
                  options={mainOptions}
                  disabled={!formData.header}
                  onChange={(v) => {
                    setStepError("");
                    setFormData((prev) => ({ ...prev, category: v, subcategory: "" }));
                  }}
                  placeholder="Select main category"
                  label="Main category"
                />
              </Field>
              <Field label="3. Sub category" optional>
                <SelectField value={formData.subcategory} options={subOptions} disabled={!formData.category || availableSubcategories.length === 0} onChange={(v) => setFormData((prev) => ({ ...prev, subcategory: v }))} placeholder="Skip, no sub category" label="Sub category" />
              </Field>
              {/* order: header > main > sub > New / Refurbished (phones) > brand */}
              {template.hasCondition && formData.header ? (
                <Field label="4. Is this phone New or Refurbished?" required hint="A new and a refurbished phone are two separate products. Add them one by one.">
                  <SelectField value={formData.conditionType || "new"} options={CONDITIONS} onChange={(v) => setFormData((prev) => ({ ...prev, conditionType: v }))} label="Condition" />
                </Field>
              ) : null}
              {formData.header ? (
                <Field label={`${template.hasCondition ? 5 : 4}. Brand`} required={template.needsBrandFromList} optional={!template.needsBrandFromList}>
                  <BrandPicker brands={brands} brandId={formData.brandId} brandText={formData.brandId ? "" : formData.brand} onChange={changeBrand} mustPickFromList={template.needsBrandFromList} loading={brandsLoading} />
                </Field>
              ) : null}
            </View>
          ) : null}

          {/* ---------------- details */}
          {modalTab === "general" ? (
            <View style={{ gap: 20 }}>
              <Field label={isMobile ? "Mobile name (brand + model)" : "Product Title"} required>
                <TextField
                  value={formData.name}
                  onChangeText={(nextName) =>
                    setFormData((prev) => ({
                      ...prev,
                      name: nextName,
                      sku: !prev.sku || isAutoSku(prev.sku, prev.name, 1) ? makeSku(nextName, 1) : prev.sku,
                      variants: prev.variants.map((variant, idx) => {
                        const shouldAuto = !variant.sku || isAutoSku(variant.sku, prev.name, idx + 1);
                        return shouldAuto ? { ...variant, sku: makeSku(nextName, idx + 1) } : variant;
                      }),
                    }))
                  }
                  placeholder={isMobile ? "e.g. Samsung Galaxy S24 5G" : isGrocery ? "e.g. Aashirvaad Atta (no pack size here)" : "e.g. Premium Basmati Rice"}
                />
              </Field>
              {/* grocery: the product code is made automatically, the seller does not need to see it */}
              {!isGrocery ? (
                <Field label="Product Code (optional)">
                  <TextField value={formData.sku} onChangeText={(t) => setFormData((prev) => ({ ...prev, sku: t }))} placeholder="AUTO-GENERATED" autoCapitalize="none" />
                </Field>
              ) : null}
              {isStandard ? (
                <>
                  <Field label="Shelf Life">
                    <TextField value={formData.shelfLife} onChangeText={(t) => setFormData((prev) => ({ ...prev, shelfLife: t }))} placeholder="e.g. 3 Days, 6 Months" />
                  </Field>
                  <Field label="Country of Origin">
                    <TextField value={formData.countryOfOrigin} onChangeText={(t) => setFormData((prev) => ({ ...prev, countryOfOrigin: t }))} placeholder="e.g. India" />
                  </Field>
                  <Field label="FSSAI License">
                    <TextField value={formData.fssaiLicense} onChangeText={(t) => setFormData((prev) => ({ ...prev, fssaiLicense: t }))} placeholder="e.g. 100123..." />
                  </Field>
                </>
              ) : null}
              {isMobile ? <MobileDetailsForm formData={formData} setFormData={setFormData} /> : null}
              {isGrocery ? <GroceryDetailsForm formData={formData} setFormData={setFormData} /> : null}
              {isCustom ? <CustomDetailsForm template={template} formData={formData} setFormData={setFormData} /> : null}

              {isStandard ? (
                <View style={s.more}>
                  <View style={{ gap: 4 }}>
                    <Text style={s.moreTitle}>More Details</Text>
                    <Text style={s.hint}>Add custom fields according to your product (e.g., Brand, Model Name, Tea Form, Shelf Life, etc.)</Text>
                    <Pressable onPress={() => setFormData((prev) => ({ ...prev, specifications: [...(prev.specifications || []), { key: "", value: "" }] }))} style={s.addField}>
                      <Plus size={16} color={colors.white} />
                      <Text style={s.addFieldText}>Add Field</Text>
                    </Pressable>
                  </View>
                  <View style={{ gap: 8 }}>
                    <Text style={s.quickTitle}>Quick Add Suggestions:</Text>
                    <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
                      {SPEC_SUGGESTIONS.map((key) => {
                        const exists = (formData.specifications || []).some((sp) => String(sp.key || "").trim().toLowerCase() === key.toLowerCase());
                        return (
                          <Pressable key={key} disabled={exists} onPress={() => setFormData((prev) => ({ ...prev, specifications: [...(prev.specifications || []), { key, value: "" }] }))} style={[s.sugg, exists && { opacity: 0.5 }]}>
                            <Text style={[s.suggText, exists && { color: colors.slate400 }]}>+ {key}</Text>
                          </Pressable>
                        );
                      })}
                    </View>
                  </View>
                  {!formData.specifications || formData.specifications.length === 0 ? (
                    <View style={s.noSpecs}>
                      <Text style={{ fontFamily: fonts.bold, fontSize: 12, color: colors.slate700 }}>No details added yet</Text>
                      <Text style={s.hint}>Click 'Add Field' above or select any quick suggestion to add attributes.</Text>
                      <Pressable onPress={() => setFormData((prev) => ({ ...prev, specifications: [{ key: "", value: "" }] }))} style={s.firstDetail}>
                        <Text style={{ fontFamily: fonts.bold, fontSize: 12, color: colors.slate700 }}>Add First Detail</Text>
                      </Pressable>
                    </View>
                  ) : (
                    formData.specifications.map((spec, index) => (
                      <View key={index} style={s.specRow}>
                        <View style={{ flex: 1, gap: 8 }}>
                          <TextField
                            value={spec.key}
                            onChangeText={(t) => setFormData((prev) => ({ ...prev, specifications: prev.specifications.map((x, i) => (i === index ? { ...x, key: t } : x)) }))}
                            placeholder="Field name, e.g. Brand, Model Name, Type"
                          />
                          <TextField
                            value={spec.value}
                            onChangeText={(t) => setFormData((prev) => ({ ...prev, specifications: prev.specifications.map((x, i) => (i === index ? { ...x, value: t } : x)) }))}
                            placeholder="Value, e.g. Tata Tea Premium, 1.5 kg, Pouch"
                          />
                        </View>
                        <Pressable onPress={() => setFormData((prev) => ({ ...prev, specifications: prev.specifications.filter((_, i) => i !== index) }))} style={{ padding: 8 }} accessibilityLabel="Remove field">
                          <Trash2 size={18} color={colors.slate400} />
                        </Pressable>
                      </View>
                    ))
                  )}
                </View>
              ) : null}
            </View>
          ) : null}

          {/* ---------------- photos */}
          {modalTab === "media" ? (
            <View style={{ gap: 20 }}>
              <View>
                <Text style={s.h4}>Product Images</Text>
                <Text style={s.hint}>Upload product photos. Images are automatically saved to your Cloudinary storage.</Text>
              </View>

              <View style={s.photoBox}>
                <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
                  <Text style={s.photoBoxTitle}>Main Product Image</Text>
                  {mainPreview ? (
                    <Pressable
                      onPress={() => {
                        setMainImageFile(null);
                        setFormData((prev) => ({ ...prev, mainImage: null }));
                      }}
                      style={{ flexDirection: "row", alignItems: "center", gap: 4 }}
                    >
                      <Trash2 size={14} color={colors.rose500} />
                      <Text style={{ fontFamily: fonts.bold, fontSize: 12, color: colors.rose500 }}>Remove</Text>
                    </Pressable>
                  ) : null}
                </View>
                <View style={{ flexDirection: "row", gap: 16, alignItems: "center" }}>
                  <View style={s.mainPreview}>
                    {mainPreview ? (
                      <Image source={{ uri: mainPreview }} style={{ height: "100%", width: "100%" }} contentFit="contain" />
                    ) : (
                      <Text style={{ fontFamily: fonts.bold, fontSize: 10, color: colors.slate400 }}>No Image</Text>
                    )}
                  </View>
                  <View style={{ flex: 1, gap: 8 }}>
                    <Button title={mainPreview ? "Change photo" : "Choose photo"} variant="dark" small onPress={addMainPhoto} />
                    <Text style={s.hint}>PNG, JPG, WEBP up to 10MB</Text>
                  </View>
                </View>
                <Field label="Or enter direct image URL">
                  <TextField
                    value={typeof formData.mainImage === "string" ? formData.mainImage : ""}
                    onChangeText={(val) => {
                      setMainImageFile(null);
                      setFormData((prev) => ({ ...prev, mainImage: val }));
                    }}
                    placeholder="https://res.cloudinary.com/..."
                    autoCapitalize="none"
                    autoCorrect={false}
                    keyboardType="url"
                  />
                </Field>
              </View>

              <View style={s.photoBox}>
                <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
                  <View style={{ flex: 1 }}>
                    <Text style={s.photoBoxTitle}>Gallery Images</Text>
                    <Text style={s.hint}>Add multiple additional images for customers to view</Text>
                  </View>
                  <Pressable onPress={addGalleryPhotos} style={s.uploadBtn}>
                    <Plus size={16} color={colors.primary} />
                    <Text style={{ fontFamily: fonts.bold, fontSize: 12, color: colors.primary }}>Upload Images</Text>
                  </Pressable>
                </View>
                <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 10 }}>
                  {savedGallery.map((u, idx) => (
                    <View key={`s-${u}-${idx}`} style={s.galleryThumb}>
                      <Image source={{ uri: u }} style={{ height: "100%", width: "100%" }} contentFit="contain" />
                      <Pressable onPress={() => setFormData((prev) => ({ ...prev, galleryImages: prev.galleryImages.filter((_, i) => i !== idx) }))} style={s.galleryX} accessibilityLabel="Remove image" hitSlop={6}>
                        <X size={12} color={colors.white} />
                      </Pressable>
                    </View>
                  ))}
                  {galleryFiles.map((f, idx) => (
                    <View key={`n-${f.uri}-${idx}`} style={s.galleryThumb}>
                      <Image source={{ uri: f.uri }} style={{ height: "100%", width: "100%" }} contentFit="contain" />
                      <Pressable onPress={() => setGalleryFiles((prev) => prev.filter((_, i) => i !== idx))} style={s.galleryX} accessibilityLabel="Remove image" hitSlop={6}>
                        <X size={12} color={colors.white} />
                      </Pressable>
                    </View>
                  ))}
                </View>
                {savedGallery.length + galleryFiles.length === 0 ? <Text style={s.noGallery}>No gallery images uploaded yet</Text> : null}
              </View>
            </View>
          ) : null}

          {/* ---------------- variants with options */}
          {modalTab === "variants" && formData.useOptions && isGrocery ? (
            <View style={{ gap: 20 }}>
              <GroceryVariantRows
                variants={formData.variants}
                frontId={groceryFrontId}
                onFrontChange={setGroceryFrontId}
                onChange={({ variantOptions, variants }) => { setStepError(""); setFormData((prev) => ({ ...prev, variantOptions, variants })); }}
              />
            </View>
          ) : null}
          {modalTab === "variants" && formData.useOptions && !isGrocery ? (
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
          ) : null}

          {/* ---------------- simple variants */}
          {modalTab === "variants" && !formData.useOptions ? (
            <View style={{ gap: 16 }}>
              <View style={{ gap: 4 }}>
                <Text style={s.h4}>Product Variants</Text>
                <Text style={s.hint}>Add different sizes, colors or weights.</Text>
                <Text onPress={() => setFormData((prev) => ({ ...prev, useOptions: true, variantOptions: [] }))} style={s.link}>
                  Product has Size / Color options? Use options instead
                </Text>
              </View>
              <Pressable
                onPress={() =>
                  setFormData((prev) => ({
                    ...prev,
                    variants: [...prev.variants, { id: Date.now(), name: "", price: "", salePrice: "", stock: "", sku: makeSku(prev.name, prev.variants.length + 1) }],
                  }))
                }
                style={s.addVariantBtn}
              >
                <Plus size={16} color={colors.primary} />
                <Text style={{ fontFamily: fonts.bold, fontSize: 11, color: colors.primary }}>ADD VARIANT</Text>
              </Pressable>

              {(formData.variants || []).map((variant, index) => {
                const fresh = variantImageFiles[index] || [];
                const savedImgs = variant.images || [];
                return (
                  <View key={variant.id} style={s.variantCard}>
                    <View style={{ flexDirection: "row", alignItems: "flex-end", gap: 8 }}>
                      <View style={{ flex: 1, gap: 6 }}>
                        <Text style={s.label}>Variant Name</Text>
                        <TextField value={variant.name} onChangeText={(t) => setVariantField(index, { name: t })} placeholder="e.g. 1kg, 1 pack, 1 liter..." />
                      </View>
                      <Pressable onPress={() => removeVariant(index)} disabled={formData.variants.length === 1} style={[{ padding: 10 }, formData.variants.length === 1 && { opacity: 0.4 }]} accessibilityLabel="Remove variant">
                        <Trash2 size={20} color={colors.slate400} />
                      </Pressable>
                    </View>
                    <View style={{ flexDirection: "row", gap: 8 }}>
                      <View style={{ flex: 1, gap: 6 }}>
                        <Text style={s.label}>Price</Text>
                        <TextField
                          keyboardType="decimal-pad"
                          value={String(variant.price ?? "")}
                          onChangeText={(raw) => {
                            const val = raw.replace(/[^0-9.]/g, "");
                            if (val !== "" && variant.salePrice && Number(val) < Number(variant.salePrice)) {
                              toast.error("Regular price cannot be less than sale price");
                              return;
                            }
                            setVariantField(index, { price: val });
                          }}
                          placeholder="500"
                          inputStyle={{ paddingHorizontal: 10 }}
                        />
                      </View>
                      <View style={{ flex: 1, gap: 6 }}>
                        <Text style={[s.label, { color: colors.brand500 }]}>Sale</Text>
                        <TextField
                          keyboardType="decimal-pad"
                          value={String(variant.salePrice ?? "")}
                          onChangeText={(raw) => {
                            const val = raw.replace(/[^0-9.]/g, "");
                            if (val !== "" && variant.price && Number(val) > Number(variant.price)) {
                              toast.error("Sale price cannot be greater than regular price");
                              return;
                            }
                            setVariantField(index, { salePrice: val });
                          }}
                          placeholder="450"
                          inputStyle={{ paddingHorizontal: 10 }}
                        />
                      </View>
                      <View style={{ flex: 1, gap: 6 }}>
                        <Text style={s.label}>Stock</Text>
                        <TextField keyboardType="number-pad" value={String(variant.stock ?? "")} onChangeText={(raw) => setVariantField(index, { stock: raw.replace(/[^0-9]/g, "") })} placeholder="10" inputStyle={{ paddingHorizontal: 10 }} />
                      </View>
                    </View>
                    <View style={{ gap: 6 }}>
                      <Text style={s.label}>Product Code</Text>
                      <TextField value={variant.sku || ""} onChangeText={(t) => setVariantField(index, { sku: t })} placeholder={makeSku(formData.name, index + 1)} autoCapitalize="none" />
                    </View>
                    <View style={{ gap: 8, borderTopWidth: 1, borderTopColor: colors.slate200, paddingTop: 12 }}>
                      <Text style={[s.label, { color: colors.slate500 }]}>Variant Images (Max 5)</Text>
                      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 10 }}>
                        {savedImgs.map((u, imgIdx) => (
                          <View key={`s-${u}-${imgIdx}`} style={s.vThumb}>
                            <Image source={{ uri: u }} style={{ height: "100%", width: "100%" }} contentFit="cover" />
                            <Pressable
                              onPress={() => setVariantField(index, { images: savedImgs.filter((_, i) => i !== imgIdx) })}
                              style={s.vThumbX}
                              accessibilityLabel="Remove image"
                              hitSlop={6}
                            >
                              <X size={12} color={colors.white} />
                            </Pressable>
                          </View>
                        ))}
                        {fresh.map((f, imgIdx) => (
                          <View key={`n-${f.uri}-${imgIdx}`} style={s.vThumb}>
                            <Image source={{ uri: f.uri }} style={{ height: "100%", width: "100%" }} contentFit="cover" />
                            <Pressable onPress={() => setVariantImageFiles((prev) => ({ ...prev, [index]: (prev[index] || []).filter((_, i) => i !== imgIdx) }))} style={s.vThumbX} accessibilityLabel="Remove image" hitSlop={6}>
                              <X size={12} color={colors.white} />
                            </Pressable>
                          </View>
                        ))}
                        {fresh.length + savedImgs.length < 5 ? (
                          <Pressable onPress={() => addVariantPhotos(index)} style={s.vAdd} accessibilityLabel="Add photos">
                            <Plus size={20} color={colors.slate300} />
                          </Pressable>
                        ) : null}
                      </View>
                    </View>
                  </View>
                );
              })}
            </View>
          ) : null}

          {/* ---------------- packing and publish */}
          {modalTab === "packing" ? (
            <View style={{ gap: 20 }}>
              <View>
                <Text style={s.h4}>Packing and delivery</Text>
                <Text style={s.hint}>The size of the parcel decides the courier charge. Pick the closest box below.</Text>
              </View>
              <ParcelSizeFields formData={formData} setFormData={setFormData} phone={isMobile} grocery={isGrocery} />

              <View style={s.policy}>
                <View style={{ gap: 4 }}>
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                    <RefreshCw size={16} color={colors.primary} />
                    <Text style={s.policyTitle}>{isMobile ? "Return Policy" : "Return Policy Settings (रिटर्न पॉलिसी सेटिंग्स)"}</Text>
                  </View>
                  {!isMobile ? <Text style={s.hint}>💡 Perishable (दूध, फल, ब्रेड) या Hygiene items के लिए रिटर्न बंद करें।</Text> : null}
                </View>
                <Field label={isMobile ? "Can the customer return this phone?" : "Is Product Returnable? (रिटर्न संभव है?)"}>
                  <SelectField value={formData.isReturnable ? "true" : "false"} options={RETURNABLE} onChange={(v) => setFormData((prev) => ({ ...prev, isReturnable: v === "true" }))} label="Returnable" />
                </Field>
                {!isMobile || !formData.isReturnable ? (
                  <Field label={isMobile ? "Note for the customer (why it cannot be returned)" : "Policy Note (Reason if Non-returnable)"}>
                    <TextField value={formData.returnPolicyNote} onChangeText={(t) => setFormData((prev) => ({ ...prev, returnPolicyNote: t }))} placeholder={isMobile ? "e.g. Refurbished phone, no return" : "e.g. Perishable dairy product"} />
                  </Field>
                ) : null}
              </View>

              <View style={s.policy}>
                <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
                  <Text style={s.policyTitle}>Delivery Mode</Text>
                  <Text style={s.engine}>Hybrid Rules Engine</Text>
                </View>
                <SelectField value={formData.deliveryMode || "inherit"} options={DELIVERY_MODES} onChange={(v) => setFormData((prev) => ({ ...prev, deliveryMode: v }))} label="Delivery Mode" />
                {!isMobile ? <Text style={s.hint}>'Follow Category' uses the category's default delivery rule. Set 'Quick Only' for perishables (milk/veggies) and 'Both' for electronics/fashion.</Text> : null}
              </View>

              <Field label="About this item">
                <TextInput
                  value={formData.description}
                  onChangeText={(t) => setFormData((prev) => ({ ...prev, description: t }))}
                  multiline
                  placeholder="Describe the item here..."
                  placeholderTextColor={colors.slate400}
                  style={s.about}
                />
              </Field>

              <View style={s.publish}>
                <Field label="Show this product to customers?">
                  <SelectField value={formData.status} options={STATUSES} onChange={(v) => setFormData((prev) => ({ ...prev, status: v }))} label="Publish" />
                </Field>
              </View>
            </View>
          ) : null}

          {stepError ? <Text style={s.error}>{stepError}</Text> : null}

          <View style={{ flexDirection: "row", gap: 12 }}>
            {stepIndex > 0 ? <Button title="Back" variant="outline" style={{ flex: 1 }} onPress={goBack} /> : null}
            {stepIndex < steps.length - 1 ? (
              <Button title={`Next: ${steps[stepIndex + 1].short}`} style={{ flex: 1.4 }} onPress={goNext} />
            ) : (
              <Button title={isSaving ? (isEdit ? "Saving..." : "Publishing...") : isEdit ? "Save Changes" : "Save & Publish"} style={{ flex: 1.4 }} loading={isSaving} onPress={() => handleSave(false)} />
            )}
          </View>
        </View>
      </View>

      {/* a number that looks like a mistake: ask once */}
      <Dialog
        visible={!!parcelAsk}
        title="Please check"
        message={parcelAsk}
        onClose={() => setParcelAsk("")}
        actions={
          <View style={{ flexDirection: "row", gap: 8, flex: 1 }}>
            <Button title="No, let me fix it" variant="soft" style={{ flex: 1 }} onPress={() => setParcelAsk("")} />
            <Button
              title="Yes, it is right"
              variant="dark"
              style={{ flex: 1 }}
              onPress={() => {
                setParcelAsk("");
                handleSave(true);
              }}
            />
          </View>
        }
      />
    </Page>
  );
}

const s = StyleSheet.create({
  card: { backgroundColor: colors.white, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.slate100, overflow: "hidden" },
  stepper: { borderBottomWidth: 1, borderBottomColor: colors.slate100, backgroundColor: "rgba(248,250,252,0.7)", paddingHorizontal: 16, paddingVertical: 14, gap: 10 },
  dot: { height: 28, width: 28, borderRadius: 14, alignItems: "center", justifyContent: "center" },
  dotText: { fontFamily: fonts.black, fontSize: 12, color: colors.slate600 },
  stepTitle: { textAlign: "center", fontFamily: fonts.extrabold, fontSize: 12, color: colors.slate700 },
  label: { fontFamily: fonts.extrabold, fontSize: 12, color: colors.slate800 },
  hint: { fontFamily: fonts.regular, fontSize: 11, color: colors.slate500, lineHeight: 16 },
  h4: { fontFamily: fonts.bold, fontSize: 14, color: colors.slate900 },
  link: { fontFamily: fonts.bold, fontSize: 11, color: colors.primary, textDecorationLine: "underline" },
  more: { gap: 16, borderTopWidth: 1, borderTopColor: colors.slate100, paddingTop: 20 },
  moreTitle: { fontFamily: fonts.bold, fontSize: 14, color: colors.slate800 },
  addField: { flexDirection: "row", alignItems: "center", gap: 6, alignSelf: "flex-start", marginTop: 6, backgroundColor: colors.primary, borderRadius: radius.lg, paddingHorizontal: 12, paddingVertical: 8 },
  addFieldText: { fontFamily: fonts.bold, fontSize: 12, color: colors.white },
  quickTitle: { fontFamily: fonts.bold, fontSize: 11, color: colors.slate500, textTransform: "uppercase", letterSpacing: 0.8 },
  sugg: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: radius.md, borderWidth: 1, borderColor: colors.slate200, backgroundColor: colors.slate50 },
  suggText: { fontFamily: fonts.medium, fontSize: 12, color: colors.slate700 },
  noSpecs: { alignItems: "center", gap: 8, padding: 24, borderWidth: 2, borderStyle: "dashed", borderColor: colors.slate200, borderRadius: radius.xl },
  firstDetail: { paddingHorizontal: 14, paddingVertical: 6, borderRadius: radius.lg, backgroundColor: colors.slate100 },
  specRow: { flexDirection: "row", alignItems: "center", gap: 8, padding: 12, backgroundColor: "rgba(248,250,252,0.7)", borderWidth: 1, borderColor: "rgba(226,232,240,0.8)", borderRadius: radius.xl },
  photoBox: { gap: 14, backgroundColor: colors.slate50, padding: 16, borderRadius: radius.xl, borderWidth: 1, borderColor: "rgba(226,232,240,0.8)" },
  photoBoxTitle: { fontFamily: fonts.extrabold, fontSize: 10, color: colors.slate600, textTransform: "uppercase", letterSpacing: 0.8 },
  mainPreview: { height: 112, width: 112, borderRadius: 16, borderWidth: 2, borderStyle: "dashed", borderColor: colors.slate200, backgroundColor: colors.white, padding: 4, alignItems: "center", justifyContent: "center", overflow: "hidden" },
  uploadBtn: { flexDirection: "row", alignItems: "center", gap: 6, backgroundColor: "rgba(102,102,255,0.1)", borderRadius: radius.lg, paddingHorizontal: 12, paddingVertical: 8 },
  galleryThumb: { height: 88, width: 88, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.slate200, backgroundColor: colors.white, padding: 4, overflow: "hidden" },
  galleryX: { position: "absolute", right: 4, top: 4, height: 20, width: 20, borderRadius: 10, backgroundColor: "#EF4444", alignItems: "center", justifyContent: "center" },
  noGallery: { textAlign: "center", paddingVertical: 24, fontFamily: fonts.medium, fontSize: 12, color: colors.slate400, borderWidth: 2, borderStyle: "dashed", borderColor: colors.slate200, borderRadius: radius.lg },
  addVariantBtn: { flexDirection: "row", alignItems: "center", gap: 6, alignSelf: "flex-start", backgroundColor: "rgba(102,102,255,0.1)", borderRadius: radius.lg, paddingHorizontal: 12, paddingVertical: 8 },
  variantCard: { gap: 14, padding: 14, backgroundColor: "rgba(248,250,252,0.5)", borderRadius: radius.xl, borderWidth: 1, borderColor: colors.slate100 },
  vThumb: { height: 64, width: 64, borderRadius: radius.lg, overflow: "hidden", borderWidth: 2, borderStyle: "dashed", borderColor: colors.slate200, backgroundColor: colors.white },
  vThumbX: { position: "absolute", right: 2, top: 2, height: 20, width: 20, borderRadius: 10, backgroundColor: colors.rose500, alignItems: "center", justifyContent: "center" },
  vAdd: { height: 64, width: 64, borderRadius: radius.lg, borderWidth: 2, borderStyle: "dashed", borderColor: colors.slate200, backgroundColor: colors.white, alignItems: "center", justifyContent: "center" },
  policy: { gap: 16, backgroundColor: "rgba(248,250,252,0.9)", padding: 16, borderRadius: radius.xl, borderWidth: 1, borderColor: "rgba(226,232,240,0.9)" },
  policyTitle: { flex: 1, fontFamily: fonts.bold, fontSize: 12, color: colors.slate800, textTransform: "uppercase", letterSpacing: 0.6 },
  engine: { fontFamily: fonts.semibold, fontSize: 9, color: colors.brand600, backgroundColor: colors.brand50, borderWidth: 1, borderColor: colors.brand200, paddingHorizontal: 8, paddingVertical: 2, borderRadius: radius.sm, overflow: "hidden", textTransform: "uppercase" },
  about: { minHeight: 160, maxHeight: 260, textAlignVertical: "top", backgroundColor: colors.slate100, borderRadius: 16, paddingHorizontal: 16, paddingVertical: 12, fontFamily: fonts.semibold, fontSize: 14, color: colors.slate800 },
  publish: { borderRadius: 16, borderWidth: 1, borderColor: colors.slate200, backgroundColor: colors.white, padding: 16 },
  error: { fontFamily: fonts.bold, fontSize: 14, color: "#B91C1C", backgroundColor: "#FEF2F2", borderWidth: 1, borderColor: "#FECACA", borderRadius: radius.xl, paddingHorizontal: 16, paddingVertical: 12 },
});
