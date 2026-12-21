// GENERATED from the page files in src/app (same paths the Expo Router version used). Do not edit by hand.
import S0 from "../app/cart";
import S1 from "../app/chat";
import S2 from "../app/checkout";
import S3 from "../app/location";
import S4 from "../app/login";
import S5 from "../app/payment-pending/[orderId]";
import S6 from "../app/payment-status";
import S7 from "../app/payment";
import S8 from "../app/product/[id]";
import S9 from "../app/search";
import S10 from "../app/signup";
import S11 from "../app/tabs/about";
import S12 from "../app/tabs/addresses";
import S13 from "../app/tabs/brand/[slug]";
import S14 from "../app/tabs/categories";
import S15 from "../app/tabs/category/sub/[sub]";
import S16 from "../app/tabs/category/[header]/[main]";
import S17 from "../app/tabs/category/[header]";
import S18 from "../app/tabs/help";
import S19 from "../app/tabs/index";
import S20 from "../app/tabs/notifications";
import S21 from "../app/tabs/offers";
import S22 from "../app/tabs/orders/index";
import S23 from "../app/tabs/orders/[id]";
import S24 from "../app/tabs/privacy-policy";
import S25 from "../app/tabs/privacy";
import S26 from "../app/tabs/products";
import S27 from "../app/tabs/profile/edit";
import S28 from "../app/tabs/profile";
import S29 from "../app/tabs/settings";
import S30 from "../app/tabs/store/[id]";
import S31 from "../app/tabs/support";
import S32 from "../app/tabs/term-and-conditions";
import S33 from "../app/tabs/terms-and-conditions";
import S34 from "../app/tabs/terms-conditions";
import S35 from "../app/tabs/terms";
import S36 from "../app/tabs/transactions";
import S37 from "../app/tabs/wallet";
import S38 from "../app/tabs/wishlist";
import S39 from "../app/verify-otp";
import S40 from "../app/order-updates/[id]";
import S41 from "../app/tabs/header/[slug]";

// tab: true = lives inside the bottom-tab group (the bottom bar stays visible); false = full-screen stack page.
export const ROUTES = [
  { name: "cart", path: "/cart", tab: false, component: S0 },
  { name: "chat", path: "/chat", tab: false, component: S1 },
  { name: "checkout", path: "/checkout", tab: false, component: S2 },
  { name: "location", path: "/location", tab: false, component: S3 },
  { name: "login", path: "/login", tab: false, component: S4 },
  { name: "order-updates/[id]", path: "/order-updates/[id]", tab: false, component: S40 },
  { name: "payment-pending/[orderId]", path: "/payment-pending/[orderId]", tab: false, component: S5 },
  { name: "payment-status", path: "/payment-status", tab: false, component: S6 },
  { name: "payment", path: "/payment", tab: false, component: S7 },
  { name: "product/[id]", path: "/product/[id]", tab: false, component: S8 },
  { name: "search", path: "/search", tab: false, component: S9 },
  { name: "signup", path: "/signup", tab: false, component: S10 },
  { name: "about", path: "/about", tab: true, component: S11 },
  { name: "addresses", path: "/addresses", tab: true, component: S12 },
  { name: "brand/[slug]", path: "/brand/[slug]", tab: true, component: S13 },
  { name: "categories", path: "/categories", tab: true, component: S14 },
  { name: "category/sub/[sub]", path: "/category/sub/[sub]", tab: true, component: S15 },
  { name: "category/[header]/[main]", path: "/category/[header]/[main]", tab: true, component: S16 },
  { name: "category/[header]", path: "/category/[header]", tab: true, component: S17 },
  { name: "header/[slug]", path: "/header/[slug]", tab: true, component: S41 },
  { name: "help", path: "/help", tab: true, component: S18 },
  { name: "index", path: "/", tab: true, component: S19 },
  { name: "notifications", path: "/notifications", tab: true, component: S20 },
  { name: "offers", path: "/offers", tab: true, component: S21 },
  { name: "orders/index", path: "/orders", tab: true, component: S22 },
  { name: "orders/[id]", path: "/orders/[id]", tab: true, component: S23 },
  { name: "privacy-policy", path: "/privacy-policy", tab: true, component: S24 },
  { name: "privacy", path: "/privacy", tab: true, component: S25 },
  { name: "products", path: "/products", tab: true, component: S26 },
  { name: "profile/edit", path: "/profile/edit", tab: true, component: S27 },
  { name: "profile", path: "/profile", tab: true, component: S28 },
  { name: "settings", path: "/settings", tab: true, component: S29 },
  { name: "store/[id]", path: "/store/[id]", tab: true, component: S30 },
  { name: "support", path: "/support", tab: true, component: S31 },
  { name: "term-and-conditions", path: "/term-and-conditions", tab: true, component: S32 },
  { name: "terms-and-conditions", path: "/terms-and-conditions", tab: true, component: S33 },
  { name: "terms-conditions", path: "/terms-conditions", tab: true, component: S34 },
  { name: "terms", path: "/terms", tab: true, component: S35 },
  { name: "transactions", path: "/transactions", tab: true, component: S36 },
  { name: "wallet", path: "/wallet", tab: true, component: S37 },
  { name: "wishlist", path: "/wishlist", tab: true, component: S38 },
  { name: "verify-otp", path: "/verify-otp", tab: false, component: S39 },
];
