# Versión para móvil (Android)

- `src/mobile.ts`: puente del móvil (red, compartir copias, botón Atrás). `src/mobile.css`: diseño de teléfono.
- Solo entran al compilar con `vite build --mode mobile`; dentro del código se distinguen con `__MOBILE__`.
- `mobile/puzzles.json`: 12.500 problemas de Lichess (CC0), hechos con `scripts/build-puzzles-mobile.mjs`.
- `android/`: proyecto nativo. Lo que se genera (assets, plugins de Cordova, build) no se guarda aquí.

Compilar (con `npm install` hecho, en una carpeta fuera de OneDrive):

    npm run mobile
    cd android
    ./gradlew assembleDebug

Hace falta Android Studio (`JAVA_HOME` apuntando a su carpeta `jbr`) y `android/local.properties` con `sdk.dir`.
El APK queda en `android/app/build/outputs/apk/debug/`. Está firmado con la clave de pruebas: no vale para Google Play.

En cada versión nueva hay que subir `versionCode` en `android/app/build.gradle`; si no, el teléfono no la reconoce como actualización.

## Versión firmada

1. `./gradlew assembleRelease bundleRelease` y copiar `app-release-unsigned.apk` y `app-release.aab` a `release/android-sin-firmar/` como `entrenador.apk` y `entrenador.aab`.
2. Ejecutar `release/firmar-android.ps1` (ajustar `$version`). Pide la contraseña; la primera vez crea la clave en `clave-android/`, fuera de esta carpeta. Nunca publicar esa clave.
