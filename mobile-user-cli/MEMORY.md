# MEMORY - mobile-user-cli (Anushka Connect customer app, React Native CLI - NO Expo)

## 1. What this is
Same customer app as `../mobile-user` (Expo), rebuilt as a plain React Native CLI project because the client's team wants no Expo / EAS. Screens, API layer and logic are unchanged; only native packages and the Android project changed. `../mobile-user` stays as the code source until the user says to delete it (it is uncommitted - confirm before deleting).

## 2. Inputs
- App name "Anushka Connect"; package `com.anushkastore.user`; versionName `1.1.0`, versionCode `100` (ASSUMED - confirm real code in Play Console; new one must be higher).
- API `https://anushkaconnect.com/api`, set in `src/env.js` (public values only; replaces `EXPO_PUBLIC_*`). Firebase project `anushkastore-3850b`; `android/app/google-services.json` is client config only.
- Never put secrets, keystore or passwords in this folder.

## 3. Expo -> community packages (nothing from Expo is kept)
| Was | Now | Where |
|---|---|---|
| expo-router | React Navigation (native-stack + bottom-tabs) behind `src/navigation/router.js` (same hooks: useRouter, useLocalSearchParams, usePathname, Redirect, useFocusEffect); route table `src/navigation/routes.js` generated from `src/app/**` | |
| expo-clipboard | @react-native-clipboard/clipboard | src/native/clipboard.js |
| expo-secure-store | react-native-keychain | src/native/secureStore.js |
| expo-location | @react-native-community/geolocation + PermissionsAndroid | src/native/location.js |
| expo-image-picker | react-native-image-picker | src/native/imagePicker.js |
| expo-notifications | @react-native-firebase/messaging + @notifee/react-native | src/native/notifications.js, index.js |
| expo-print | react-native-html-to-pdf | src/native/print.js |
| expo-sharing | react-native-share | src/native/sharing.js |
| expo-file-system | @dr.pogodin/react-native-fs | src/native/files.js |
| expo-speech-recognition | @react-native-voice/voice | src/native/speech.js |
| expo-splash-screen | react-native-bootsplash | src/native/splash.js |
| expo-image | RN Image wrapper | src/components/Img.js |
| expo-linear-gradient | react-native-linear-gradient | |
| expo-status-bar | RN StatusBar wrapper | src/components/AppStatusBar.js |
| @expo-google-fonts/inter | Inter TTFs in android/app/src/main/assets/fonts | |
Other libs kept as-is: axios, socket.io-client, firebase (JS, RTDB), lucide-react-native, react-native-svg, webview (Razorpay only), async-storage, reanimated 4 + worklets (Babel plugin `react-native-worklets/plugin`).

## 4. Deviations from the Expo app
- Reverse geocoding on device is gone (Expo had a native geocoder): `reverseGeocode` returns [] so the app uses the backend `/maps` endpoints (still not deployed - see old MEMORY).
- No Android dark mode (AppTheme is Light).
- Manifest permissions: INTERNET, location, camera, mic, notifications, vibrate only. Biometric / exact alarm / boot / foreground service / storage permissions that libraries add are removed with `tools:node="remove"`.

## 5. Android project facts
RN 0.88.2, Gradle 9.4.1, AGP 9 (legacy DSL flags in gradle.properties), Kotlin 2.2, compileSdk 36, minSdk 24, NDK 27.1.12297006, new architecture + Hermes. ABIs only `armeabi-v7a`, `arm64-v8a`. Fixes made while building: `@react-native-voice/voice` ships a Gradle-9-incompatible build.gradle -> fixed copy in `patches/react-native-voice.build.gradle`, applied by `npm install` via `scripts/fix-native-libs.js` (postinstall); `assets/empty-wishlist-box.png` was really a JPEG (renamed .jpg, Android refused it); FCM meta-data needs `tools:replace`.

## 6. Signing (release)
`android/app/build.gradle` reads `ANUSHKA_UPLOAD_STORE_FILE`, `ANUSHKA_UPLOAD_STORE_PASSWORD`, `ANUSHKA_UPLOAD_KEY_ALIAS`, `ANUSHKA_UPLOAD_KEY_PASSWORD` from `~/.gradle/gradle.properties` (user's own file, never committed). Without them the release build falls back to the debug key (NOT uploadable to Play).

## 7. Windows build gotcha
Project path is long -> CMake object path >250 chars. Map a short drive: `subst X: "<path to mobile-user-cli>"` and run Gradle from `X:\android` (redo after every reboot). C: needs ~8 GB free for a build (it failed once with "not enough space").

## 8. Commands
`npm install` (also runs the voice fix) | `npm start` | `npm run android` (needs phone/emulator) | `npm run lint` | release: `cd android && ./gradlew assembleRelease` / `./gradlew bundleRelease`.
Output: `android/app/build/outputs/apk/release/app-release.apk`, `android/app/build/outputs/bundle/release/app-release.aab`.

## 9. Status (16-17 Dec 2026)
- JS bundle compiles; ESLint 0 errors.
- `assembleRelease` (arm64 only native build, APK 61 MB, package/version/permissions checked with aapt2): SUCCESS.
- Both-ABI APK (63.4 MB) + AAB (48.8 MB): BUILD SUCCESSFUL (5m17s warm); aapt2 shows only INTERNET, location, camera, mic, notifications, vibrate, wake-lock, network-state, FCM permissions.
- NOT done: any run on a real Android device, upload-key signing, Firebase SHA-1, push test.
