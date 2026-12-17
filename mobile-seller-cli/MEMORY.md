# MEMORY - mobile-seller-cli (Anushka Seller app, React Native CLI - NO Expo)

## 1. What this is
Same seller app as `../mobile-seller` (Expo), rebuilt as a plain React Native CLI project (no Expo / EAS). Screens, API layer and logic are unchanged; only native packages and the Android project changed. `../mobile-seller` stays as code source until the user says to delete it (it is uncommitted - confirm first). Full feature notes (screens, auth, API rules, deviations from the web): see `../mobile-seller/MEMORY.md` sections 4-8, they still apply.

## 2. Inputs
- App name "Anushka Seller" (ASSUMPTION: confirm Play Store title); package `com.anushkastore.seller`; version `1.1.0`, versionCode `100` (ASSUMED - confirm the real code in Play Console; new one must be higher).
- API `https://anushkaconnect.com/api` + Firebase web values in `src/env.js` (public only; replaces `EXPO_PUBLIC_*`). `android/app/google-services.json` = client config for all three apps of the Firebase project (no secrets).
- Scheme `anushkaseller` only (no https deep links).

## 3. Expo -> community packages (nothing from Expo is kept)
Router, clipboard, secure-store (keychain), location (geolocation + PermissionsAndroid), image-picker, notifications (firebase messaging + notifee), print (html-to-pdf), sharing (react-native-share), file-system (@dr.pogodin/react-native-fs), splash (bootsplash), expo-image (RN Image wrapper), linear-gradient, status bar: same replacements as the customer CLI app (see `../mobile-user-cli/MEMORY.md` section 3); shims are in `src/native/`. New for the seller:
| Was | Now | Where |
|---|---|---|
| expo-document-picker | @react-native-documents/picker (+ keepLocalCopy to cache) | src/native/documentPicker.js |
| expo-audio (new-order ringtone) | react-native-sound, file `android/app/src/main/res/raw/order_alert.mp3` | src/native/audio.js |
| expo-file-system (File/Paths) | RNFS shim; bytes -> base64 | src/utils/shareFile.js |
| @expo-google-fonts/poppins | Poppins TTFs in android/app/src/main/assets/fonts (400/500/600/700/800) | |
| @react-native-community/datetimepicker | same package, kept | |

## 4. Navigation
`src/navigation/router.js` keeps the expo-router style API (useRouter, useLocalSearchParams, usePathname, Redirect) on top of React Navigation. Root stack: `Panel` + full-screen pages (auth, pending-approval, terms, privacy). `Panel` = `navigation/PanelLayout.js` (login guard, PanelProvider, Topbar, Drawer, BottomNav, Alerts) with its own stack of panel pages (`src/app/panel/*`). router.navigate() inside the panel goes back to the page if it is already open (popTo), push() stacks, replace() replaces. From a full-screen page into the panel (login success) the full-screen page is replaced so Back never returns to it. Route table is generated: `node scripts/gen-routes.js` after adding/renaming a file in `src/app`.

## 5. Android project facts
Same as customer CLI app: RN 0.88.2, Gradle 9.4.1, AGP 9 (legacy DSL flags), Kotlin 2.2, compileSdk 36, minSdk 24, NDK 27.1.12297006, new architecture, Hermes, ABIs `armeabi-v7a` + `arm64-v8a` only. Permissions: INTERNET, location, camera, notifications, vibrate (no mic; library extras removed with `tools:node="remove"`). FCM meta-data uses `tools:replace`. No `@react-native-voice/voice` here, so no postinstall patch is needed.

## 6. Signing (release)
`android/app/build.gradle` reads `ANUSHKA_UPLOAD_STORE_FILE`, `_STORE_PASSWORD`, `_KEY_ALIAS`, `_KEY_PASSWORD` from the user's `~/.gradle/gradle.properties` (never committed). Without them: debug key (NOT uploadable to Play). Same package + same upload key as the live app = update of the existing listing.

## 7. Windows build gotcha
Long project path breaks CMake (250 chars): `subst Y: "<path to mobile-seller-cli>"` and run Gradle from `Y:\android` (redo after reboot). A build needs ~6 GB free on C:. `node_modules` of `mobile-user-cli` was deleted on 17 Dec to free disk: run `npm install` there before working on it again (its postinstall re-applies the voice fix).

## 8. Commands
`npm install` | `npm start` | `npm run android` (needs phone/emulator) | `npm run lint` | `npx react-native bundle --platform android --dev false --entry-file index.js --bundle-output <file>` | release: `cd android && ./gradlew assembleRelease` / `./gradlew bundleRelease`.
Output: `android/app/build/outputs/apk/release/app-release.apk`, `android/app/build/outputs/bundle/release/app-release.aab`.

## 9. Status (17 Dec 2026)
- JS bundle compiles; ESLint 0 errors.
- `assembleRelease` (arm64 native build): SUCCESS, 59 MB, aapt2 checked (package, label, permissions, ringtone resource, fonts).
- Both-ABI APK + AAB: BUILD SUCCESSFUL (sizes in CONVERSION_CHECKLIST.md).
- NOT done: any run on a real Android device, upload-key signing, Firebase SHA-1, push/ringtone/picker tests, backend `/maps` deploy (shop location search needs it).
