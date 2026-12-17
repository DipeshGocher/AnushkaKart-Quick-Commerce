# CONVERSION CHECKLIST - seller app (React Native CLI, NO Expo)

> Ported from `../mobile-seller` (Expo). Screens/logic are the same; only native packages and the Android project changed (see MEMORY.md section 3). Rows below keep the original status wording. **Nothing has been run on a real Android phone yet** (user only has an iPhone; testing later on a friend's Android / Play Store track): "Built" = compiles, bundles, packaged into the APK; not tried on a device. Web-preview remarks come from the earlier Expo build.

## Native build
| Item | Status |
|---|---|
| `assembleRelease` (APK, arm64 native build) | Verified: BUILD SUCCESSFUL (59 MB, package com.anushkastore.seller, label "Anushka Seller", permissions only INTERNET/location/camera/notifications/vibrate + wake-lock/network-state/FCM) |
| both-ABI APK + `bundleRelease` (AAB) | Verified: BUILD SUCCESSFUL (APK 59 MB, AAB 46 MB; native-code arm64-v8a + armeabi-v7a) |
| order_alert ringtone packed as raw resource, Poppins fonts packed | Verified in the APK (aapt2 / unzip) |
| Release signing with user upload keystore | Blocked: needs the .jks path from the user (config reads ~/.gradle/gradle.properties); until then debug key, not uploadable to Play |
| Run on Android phone / emulator (`npm run android`) | Blocked: no Android device yet |
| Push, new-order sound + vibration, document picker (.xlsx / PDF), camera, GPS pin, share sheet, socket alerts | Built, not tested |
| Firebase SHA-1 (upload + Play signing keys) | Blocked: user must add in Firebase console |

Statuses: Not started | In progress | Verified (ran and saw it work) | Built, not tested | Blocked.
Nothing below was run on a phone or an emulator. "Verified" is only used for things that were really run (lint, export, web-preview screenshots).

## Discovered inputs
See MEMORY.md section 2.

## Screens in scope (web route -> native)
| Web route | Page file | Guard | Status |
|---|---|---|---|
| /seller/auth (login, register 4 steps, forgot password) | Auth.jsx -> src/auth/AuthScreen.js, ForgotPasswordFlow.js (+DocBox, ShopLocationPicker, utils/signupValidation.js) | public | Built, not tested (needs a test account; live backend sends real SMS). Documents picked with the native picker |
| /seller/pending-approval | ApplicationPending.jsx -> src/auth/PendingScreen.js | login | Built, not tested |
| /seller (dashboard) | Dashboard.jsx -> src/pages/Dashboard.js (+components/charts.js SVG charts, order sheet) | login | Built, not tested. Order sheet `height` prop removed after layout review |
| /seller/orders | Orders.jsx -> src/pages/Orders.js (+utils/orderStatus*, sellerOrderBreakdown, courierBooking, parcel; panel/Alerts.js new-order alert with sound + vibration) | login | Built, not tested. Courier booking, accept/reject/status writes, sound and vibration need a phone + test account |
| /seller/returns | Returns.jsx -> src/pages/Returns.js (+ProofImagePicker, ReturnMoneyCard, utils/returnQc) | login | Built, not tested. Approve / reject / pickup / QC writes need a test account |
| /seller/delivery-tracking | DeliveryTracking.jsx -> src/pages/DeliveryTracking.js (+realtime/firebase.js, trackingClient.js) | login | Built, not tested. DEVIATION: the live map is a bottom sheet with rider GPS numbers + "Open in Google Maps" (no maps SDK) |
| /seller/earnings | Earnings.jsx -> src/pages/Earnings.js (+utils/earningMoneyState) | login | Built, not tested |
| /seller/withdrawals | Withdrawals.jsx -> src/pages/Withdrawals.js | login | Built, not tested. Withdraw request is a money action: not run |
| /seller/profile | Profile.jsx -> src/pages/Profile.js (+ChangePasswordCard, ShopLocationPicker) | login | Built, not tested. Active/Inactive toggle, edit, bank, location, change password writes not run |
| /seller/inventory (Stock & Pricing) | StockManagement.jsx -> src/pages/StockManagement.js | login | Built, not tested. Stock/price writes need a test account. Pagination has no page-size picker (web had one) |
| /seller/products | ProductManagement.jsx -> src/pages/ProductManagement.js (+components/BulkUploadModal.js, utils/bulkReport) | login | Built, not tested. Excel template/report go through the share sheet; picking the .xlsx uses the document picker |
| /seller/products/add, /seller/products/:id | AddProduct.jsx -> src/pages/AddProduct.js (+src/product/BrandPicker, ParcelSizeFields, MobileDetailsForm, MobileVariantRows, VariantMatrixEditor; utils/productNumbers, productTemplates, variantMatrix, parcel, specIcons) | login | Built. Rendered in the web preview with mock categories/brands/product: stepper, category + brand, mobile details, mobile variants, normal variants, photos, packing, edit loading and the save payload (FormData fields) all looked right. Photo pickers, the real save/upload and the mobile photo ticks are NOT run (need a phone + test account) |
| /seller/terms*, /seller/privacy* | DynamicLegalPage.jsx -> src/legal/LegalScreen.js, HtmlText.js, defaultLegalPages.js (GET /legal, audience "seller"; PDF via react-native-html-to-pdf + share) | public | Built; the seller terms rendered in the web preview (built-in text) |
| /seller/support | SupportPage (customer page reused on web, not linked anywhere in the seller UI) | - | Not built on purpose: no link to it exists in the seller app |
| top bar, drawer, floating bottom nav | shared/layout/DashboardLayout.jsx -> src/panel/Shell.js, navigation/PanelLayout.js | login | Built, not tested on a phone |
| realtime (new order / return / OTP / notification) | socket.io -> src/realtime/orderSocket.js, src/panel/PanelContext.js | login | Built, not tested |
| push notifications | src/push/* (native FCM token via @react-native-firebase/messaging (+ notifee for banners), POST /push/register platform "app", removed on logout, tap opens the matching panel page) | login | Built, not tested (needs a real build + phone; SHA-1 of the upload / Play App Signing key must be added in Firebase|
| session | sliding refresh via X-Refreshed-Token; 401 logs out only when the token is really expired | - | Built, not tested |

## Checks (in order)
| Check | Result |
|---|---|
| `npx eslint src index.js` | Verified: 0 errors (1 existing no-alert warning in utils/parcel.js, only used with an injected question) |
| `npx react-native bundle --platform android --dev false` | Verified: all imports resolve, one Hermes bundle |
| API checks with a test login | Blocked: no seller test account / local backend run |
| Emulator / phone walkthrough | Blocked: no Android device |
