# CONVERSION CHECKLIST - customer app (React Native CLI, NO Expo)

> Ported from `../mobile-user` (Expo). Screens/logic are the same; only native packages changed (see MEMORY.md section 3). Rows below keep the original status wording; **what is new in the CLI app:** the Android release APK (arm64-v8a + armeabi-v7a) and AAB build with Gradle; JS bundle compiles; ESLint 0 errors. **Nothing has been run on a real Android phone yet** (user only has an iPhone; testing later on a friend's Android / Play Store internal track). Every row marked "Built" therefore means: compiles and bundles, not yet tried on a device. Web-preview screenshots mentioned below were taken from the earlier Expo build.

## Native build
| Item | Status |
|---|---|
| `assembleRelease` (APK) | Verified: built (BUILD SUCCESSFUL) |
| `bundleRelease` (AAB) | Verified: built (48.8 MB; APK both ABIs 63.4 MB; native-code arm64-v8a + armeabi-v7a, no x86) |
| Release signing with user upload keystore | Blocked: needs the .jks path from the user (config is in android/app/build.gradle, reads ~/.gradle/gradle.properties); until then the APK is signed with the debug key and cannot go to Play |
| Run on Android phone / emulator (`npm run android`) | Blocked: no Android device available yet |
| Push notification on a phone | Built, not tested |
| Firebase SHA-1 (upload + Play signing keys) | Blocked: user must add in Firebase console |

Statuses: Not started | In progress | Verified (ran and saw it work) | Built, not tested | Blocked.

## Discovered inputs
See MEMORY.md section 2.

## Screens in scope (web route -> native, guard)
| Web route | Page file | Guard | Status |
|---|---|---|---|
| /login, /signup | CustomerAuth.jsx | public | Built, not tested |
| /verify-otp | VerifyOtpPage.jsx | public | Built, not tested |
| / ("All" tab) | Home.jsx: header, hero banners, greeting, Top Category Deals, Best Selling, header-category sections, New Arrivals, categories banner, For You | public | Built, web-preview screenshots compared (not run on a phone) |
| / (other header tabs) | HeaderCategoryPageView.jsx (1034 lines) | public | Built, web-preview screenshots compared (not run on a phone) |
| /categories | CategoriesPage.jsx -> src/categories/CategoriesScreen.js (sidebar + 3-column tiles, sub categories, search box) | public | Built; rendered in the web preview and looked right. Voice mic opens /search (speech-to-text not decided) |
| /category/:header/:main?sub=, /category/sub/:sub, /category/:name | CategoryProductsPage.jsx -> src/categories/CategoryProductsScreen.js (round sub-category filter, search in category, infinite list). Routes sit inside tabs as hidden tabs so the bottom bar stays like the web | public | Built; three route forms loaded real products in the web preview; not run on a phone. Desktop sort tabs not ported (desktop only) |
| /products | ProductsPage.jsx -> src/categories/ProductsScreen.js (header chips, Sort sheet, infinite list) | public | Built; products loaded in the web preview; not run on a phone |
| /search + voice | SearchPage.jsx -> src/search/SearchScreen.js; VoiceSearchModal -> src/components/VoiceSearchModal.js (@react-native-voice/voice, Android recogniser, permission on first use); also used by Home header and Categories | public | Built; live suggestions + recent searches rendered in the web preview; voice NOT tested (needs a phone) |
| /product/:id | ProductDetailPage.jsx -> ProductDetailSheet.jsx phone layout: carousel, zoom viewer, phone/size/colour variant pickers, price, stock, trust badges, More Details, description, reviews, similar products, sticky Add/Buy bar | public | Built; a real phone product and a plain product rendered in the web preview and looked right; Android bundle compiles; not run on a phone. Buy Now opens /checkout (not built yet) |
| EMI / finance calculator | FinanceCalculatorModal.jsx + emiForm/emiPdf/whatsappLink | public view, login for quote | Built; calculator rendered with real EMI numbers in the preview; WhatsApp open and PDF (react-native-html-to-pdf + share sheet) not run on a phone |
| /store/:sellerId, /brand/:slug | StorePage.jsx, BrandStorePage.jsx -> src/store/StoreScreen.js, BrandStoreScreen.js (hidden tabs, bottom bar stays like web) | public | Built; real seller store (banner, 5 products) and brand store (2 products) rendered in the web preview. Brand page font: web uses Outfit there, app uses Inter (Outfit not installed) |
| /offers | OffersPage.jsx -> src/offers/OffersScreen.js | public | Built; empty state rendered (no active offers in live data) |
| /cart | CartPage.jsx phone layout -> src/cart/CartScreen.js (stack screen, tab bar hidden like web; middle tab button opens it): address bar, undeliverable banner, qty stepper with stock/10 rules, Remove / Move to Wishlist / Buy Now, price details, sticky Proceed bar, empty-cart animation | public (guest cart) | Built; rendered in the web preview with a guest cart (2 items) and looked right; Proceed/Buy Now open /checkout (not built yet); writes not tested on a phone |
| /wishlist | WishlistPage.jsx -> src/account/WishlistScreen.js + src/auth/RequireAuth.js | login | Built; guest redirected to /login in the preview; signed-in list not tested |
| /checkout | CheckoutPage.jsx -> src/checkout/CheckoutScreen.js (+CouponSheet): address, items + delivery estimate, coupons, server price preview, Buy Now back rule, Continue to /payment | login | Built, not tested (needs a logged-in session; Android bundle compiles) |
| /payment, /payment-pending/:id, /payment-status | PaymentPage.jsx, PaymentPendingPage.jsx, PaymentStatusPage.jsx -> src/checkout/PaymentScreen.js, PaymentPendingScreen.js, PaymentStatusScreen.js (+CheckoutOrderSuccess, src/payment/RazorpayCheckout.js = the one allowed WebView, qrShare.js): Pay With QR + 12-digit UTR, Pay Online (Razorpay), Cash on Delivery (+COD fee), Contact for Finance (WhatsApp), 6 s approval polling, 3 s status polling | login | Built; the payment page (with seeded test data), the QR box and the status page were rendered in the web preview and looked right; no order was created. Razorpay WebView, UPI app opening, QR share, and every write are Built, not tested (need a real phone + test account) |
| /orders | OrdersPage.jsx -> src/orders/OrdersScreen.js (+ReviewSubmissionModal, utils/pickImages.js native photo picker): search, header chips, Filters sheet, rows, refund strip, Rate & Review strip; reloads when it comes to the front | login | Built; rendered in the web preview with 4 sample orders (mock data, not saved) and looked right; real orders not tested; photo picker not tested on a phone |
| /orders/:id | OrderDetailPage.jsx -> src/orders/OrderDetailScreen.js (+OrderProgressTracker, ReturnProgressTracker, DeliveryOtpDisplay, InvoiceModal (PDF via react-native-html-to-pdf + share sheet), HelpModal, OrderUtrModal, ReturnModals, ProofImagePicker; src/realtime/ = socket.io + Firebase RTDB rider position): status tracker, live delivery OTP (hidden when app is in background), courier card, addresses, items, bill, payment/UPI UTR, return & refund + QC + dispute, Pay Now (Razorpay WebView), review. Live map is not shown (removed on the web too); Call Us in Help opens the phone dialer (the web button did nothing) | login | Built; rendered in the web preview with sample orders (delivered, out for delivery, UTR rejected) and the Request Return box looked right (mock data). Socket.io live updates, Firebase rider position, Razorpay retry, PDF share, photo upload, return submit are Built, not tested (need phone + test account) |
| /transactions | OrderTransactionsPage.jsx -> src/account/TransactionsScreen.js | login | Built; rendered in web preview with sample orders (mock data); real data not tested |
| /wallet | WalletPage.jsx -> src/account/WalletScreen.js (+utils/walletWithdraw.js): balance, in-process note, history, withdraw sheet (bank/UPI, saved account, amount checks, double-submit blocked) | login | Built; balance, history and the withdraw sheet rendered in web preview with sample data; the real withdraw request is Built, not tested (money action, needs test account) |
| /addresses | AddressesPage.jsx -> src/account/AddressesScreen.js (add = existing AddAddressModal, edit/delete dialogs, ?add=1) | login | Built; list + edit dialog rendered in web preview with sample data; save/delete Built, not tested |
| /profile, /profile/edit | ProfilePage.jsx, EditProfilePage.jsx -> src/account/ProfileScreen.js, EditProfileScreen.js (+i18n/index.js = English texts of the web LanguageContext): menu, sign out + delete account dialogs, edit name/email/bio (phone locked) | login | Built; profile menu rendered in web preview; sign out, delete account and save are Built, not tested |
| /settings | SettingsPage.jsx -> src/account/SettingsScreen.js (static like the web: rows do nothing there either; not linked from anywhere) | login | Built; rendered in web preview |
| /chat, /support, /help | ChatPage.jsx, SupportPage.jsx -> src/account/ChatScreen.js (socket.io ticket room, image attach via camera/gallery, emoji), SupportScreen.js (contact cards, FAQs, Raise Ticket dialog, legal links) | chat: login | Built; chat and support rendered in web preview (sample ticket); socket live messages, camera, upload, ticket submit are Built, not tested (phone + test account) |
| /notifications | NotificationsPage.jsx -> src/account/NotificationsScreen.js | login | Built; rendered in web preview with sample data; mark-as-read call not tested |
| /about, /terms*, /privacy* | AboutPage, TermsPage, PrivacyPage -> src/account/AboutScreen.js, LegalScreen.js (+legal/defaultLegalPages.js, legal/HtmlText.js own small HTML renderer; GET /legal, fallback to built-in text; PDF via react-native-html-to-pdf + share) | public | Built; terms, privacy and the delivery text rendered in web preview (admin-saved text not present on live: it showed the built-in text) |
| push notifications | core/firebase/pushClient.js -> src/push/pushClient.js, usePushNotifications.js, notificationLink.js (native FCM token via @react-native-firebase/messaging (+ notifee for banners), POST /push/register platform "app", remove on sign-out, tap opens order/page of our own site only) + AndroidManifest meta-data (icon, colour, channel) + https deep-link intent filters for anushkaconnect.com | login | Built, not tested (needs a real build + phone; google-services.json already in project; SHA-1 of the upload key / Play App Signing key must be added in Firebase) |
| bottom tab bar | BottomNav.jsx | - | Built (exact SVG icons of the web), cart badge wired to CartContext; not run on a phone |
| location header | MainLocationHeader (logo, bell, location pill, delivery badge, search, header tabs) | - | Built, preview compared (pill opens /location - not built yet) |
| location drawer / address pick | LocationDrawer, AddAddressModal, LocationContext (GPS via @react-native-community/geolocation, place search via new backend /maps/autocomplete + /maps/place) | - | Built, Android bundle compiles; not run on a phone; new backend endpoints not deployed/tested live (app falls back to single geocode result) |
| product card, variant sheet | ProductCard.jsx, VariantSelectionSheet.jsx | - | Built (preview compared); add-to-cart not run against a real backend |
| cart + wishlist state | CartContext, WishlistContext | - | Built, not tested (guest cart in AsyncStorage, signed-in cart on server) |

Left out (reason): all `/admin`, `/seller`, `/delivery` screens (other apps / web panel); `kit/:id` (web redirects to /); desktop layouts (AccountDesktopLayout, Footer).

## APIs (from customerApi.js + direct calls)
All endpoints are ported in `src/api/customerApi.js` (auth, profile, wallet, categories, products, cart, wishlist, orders, returns, payments, EMI, reviews, tickets, experience/hero, offers, coupons, maps, notifications, push, shipping, store, media upload, faqs). "Integrated into screens" is tracked per screen above.
Web-only helpers still to handle: `/translate/batch` (web translation service) - decide with the language feature.

## Auth (how the web does it) - see MEMORY.md section 5

## Wrapper capabilities (from appZetoBridge.js; no wrapper source available)
camera (open_camera), location (get_location), file picking (pick_file), FCM token (get_fcm_token), status bar colour, Android back button. Status: Built, not tested on a phone — push (src/push), location (@react-native-community/geolocation, LocationContext), image picker + camera (utils/pickImages.js), status bar (light on Home/Products/category pages, dark elsewhere), Android back (modals/menus close first via BackHandler; tabs use history back; back never logs out).

## Web-only libraries to replace
leaflet/@react-google-maps (maps) -> native map; socket.io-client (order/return OTP realtime) -> same library; react-qr-code -> react-native-svg QR; jspdf/html2canvas (invoice) -> native print/share; lottie-react -> lottie-react-native; framer-motion -> Animated/Reanimated; react-quill (not used by customer); tesseract.js (check usage); recharts (not used by customer).

## State management / data fetching (web)
React Context providers: Auth, Settings, Language, Location, Wishlist, Cart, CartAnimation, ProductDetail, VariantSelection; data via `customerApi` + `getWithDedupe` cache (TTL 30 s / 2 min / 5 min). No Redux/React-Query. Keep the same approach.

## Device test list
To be written when the screens are done (login, logout, session expiry, no-network, uploads, downloads, back button, release APK on clean phone, icon/splash, close/reopen still logged in, background/foreground, offline start).
