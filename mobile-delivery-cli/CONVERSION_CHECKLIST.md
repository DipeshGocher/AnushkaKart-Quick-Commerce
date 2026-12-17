# CONVERSION CHECKLIST - delivery app (React Native CLI, NO Expo)

> Ported from `../mobile-delivery` (Expo). Screens/logic are the same; only native packages and the Android project changed (see MEMORY.md section 3). **Nothing has been run on a real Android phone yet** (user only has an iPhone; testing later on a friend's Android / Play Store track). "Built" = compiles, bundles, packaged into the APK. The earlier Expo web-preview screenshots (17 pages, mock data) are mentioned where they existed; they were NOT repeated for the CLI app.

## Native build
| Item | Status |
|---|---|
| `assembleRelease` + `bundleRelease`, both ABIs | Verified: BUILD SUCCESSFUL (APK 58 MB, AAB 45 MB) |
| order_alert ringtone raw resource, Poppins fonts packed | Verified in the APK (aapt2 / unzip); Lottie json + pin images are in the JS bundle (bundle compiles), not seen on screen |
| Release signing with user upload keystore | Blocked: needs the .jks path from the user (config reads ~/.gradle/gradle.properties); until then debug key, not uploadable to Play |
| Run on Android phone / emulator (`npm run android`) | Blocked: no Android device yet |
| Location while online (foreground), offer alert sound + vibration, camera/gallery/PDF upload, push, share sheet, socket | Built, not tested (Android phone needed; **background/closed-app location is not done, same as the Expo app**) |
| Firebase SHA-1 (upload + Play signing keys) | Blocked: user must add in Firebase console |


## Screens in scope (web route -> native)
| Web route | Page file -> native | Status |
|---|---|---|
| /delivery/auth (login OTP, signup with documents) | DeliveryAuth.jsx -> src/auth/DeliveryAuth.js, app/auth.js (+OtpBoxes, DocBox) | Built, not tested (live backend sends real SMS; needs a test rider). Signup draft is not kept if the app is killed |
| / (Dashboard) | Dashboard.jsx -> src/pages/Dashboard.js | Built; looked right in the earlier Expo web preview with mock data (online toggle, earnings card, stats, waiting state). Online toggle / accept writes not run |
| global new-order alert, polling, online heartbeat | DeliveryLayout.jsx -> src/panel/DeliveryContext.js, OfferAlert.js | Built; alert looked right in the earlier Expo web preview. Ringtone, vibration, accept/reject, location heartbeat not run |
| /history | OrderHistory.jsx -> src/pages/OrderHistory.js | Built; looked right in the earlier Expo web preview (mock data) |
| /order-details/:id (normal + return flow, OTP steps, route) | OrderDetails.jsx -> src/pages/OrderDetails.js (+src/order/*) | Built; looked right in the earlier Expo web preview: normal order and return task rendered. Every step write, OTP, return proof upload: Built, not tested. DEVIATION: route is an SVG view + "Open in Google Maps", no tile map |
| /confirm-delivery/:id | DeliveryConfirmation.jsx -> src/pages/ConfirmDelivery.js | Built; looked right in the earlier Expo web preview (render only). "Upload Photo Proof" button was a non-working stub in web: not ported |
| /earnings | Earnings.jsx -> src/pages/Earnings.js (SVG bars) | Built; looked right in the earlier Expo web preview (daily + weekly chart) |
| /cod-cash | CodCash.jsx -> src/pages/CodCash.js | Built; looked right in the earlier Expo web preview (render). Handover request is a money action: not run |
| /notifications | Notifications.jsx -> src/pages/Notifications.js | Built; looked right in the earlier Expo web preview (render). Mark-read writes not run |
| /profile | Profile.jsx -> src/pages/Profile.js | Built; looked right in the earlier Expo web preview (render). Logout, delete account not run |
| /profile/personal-details | src/pages/profile/PersonalDetails.js | Built; looked right in the earlier Expo web preview (render). Photo pick + save not run |
| /profile/vehicle-info | src/pages/profile/VehicleInfo.js | Built; looked right in the earlier Expo web preview (render) |
| /profile/bank-account | src/pages/profile/BankAccount.js | Built; looked right in the earlier Expo web preview (render). Save not run |
| /profile/documents | src/pages/profile/Documents.js | Built; looked right in the earlier Expo web preview (render). Camera / gallery / PDF upload not run |
| /profile/withdrawals | src/pages/profile/Withdrawals.js | Built; looked right in the earlier Expo web preview (render). Withdraw request is a money action: not run |
| /profile/safety-privacy | src/pages/profile/SafetyPrivacy.js | Built; looked right in the earlier Expo web preview (render). SOS (hold 1.5 s) and contacts writes not run - SOS alerts the admin desk, never trigger for testing |
| /profile/help-support | src/pages/profile/HelpSupport.js | Built; looked right in the earlier Expo web preview (FAQ list, ticket list, chat view with mock tickets). Create ticket / reply / call not run |
| /terms, /privacy | app/terms.js, privacy.js -> src/legal/* (audience "delivery") | Built, not tested |
| /navigation | Navigation.jsx - static mock with fake data, not linked anywhere | Not ported on purpose |
| bottom bar, header | src/panel/BottomNav.js, navigation/PanelLayout.js | Built; looked right in the earlier Expo web preview |
| realtime (offers, withdrawn offers, order status, tickets) | src/realtime/orderSocket.js | Built, not tested |
| push notifications | src/push/* (FCM token via @react-native-firebase/messaging + notifee, POST /push/register, tap -> matching page) | Built, not tested (needs a real build + phone; SHA-1 of the upload / Play App Signing key in Firebase) |
| session | sliding refresh via X-Refreshed-Token; 401 logs out only when really expired | Built, not tested |

## Checks (in order)
| Check | Result |
|---|---|
| `npx eslint src index.js` | Verified: 0 errors, 0 warnings |
| `npx react-native bundle --platform android --dev false` | Verified: all imports resolve, one Hermes bundle |
| API checks with a test login | Blocked: no rider test account / local backend run |
| Emulator / phone walkthrough | Blocked: no Android device |
