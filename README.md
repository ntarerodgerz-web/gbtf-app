# GBTF App

Simple Android app that opens the GBTF JotForm in a full-screen WebView.

**Form URL:** https://app.jotform.com/242156829331558

## Run in development

```bash
npm install
npx expo start
```

Scan the QR code with **Expo Go** on your phone to preview.

## Build installable APK

One-time setup (free [expo.dev](https://expo.dev) account):

```bash
npm install -g eas-cli
eas login
```

Build APK (cloud build — download link when finished):

```bash
npm run build:apk
```

The APK installs directly on Android (no Play Store required).

## Google Play

Play Store needs an Android App Bundle, not the test APK:

```bash
npm run build:android
```

Store listing copy is in `store/listing.md`.
Privacy policy: https://ntarerodgerz-web.github.io/gbtf-app/privacy.html

Package name: `com.gbtf.app`
