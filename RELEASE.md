# Blasto — Cómo publicar una versión

Versión actual: **2.0.1** (versionCode **14**).

## 1. Antes de empezar
- Working tree limpio en `main`, con todo commiteado.
- JDK 21 instalado (`java -version`); Capacitor 8 lo requiere.
- Android SDK instalado y `android/local.properties` con `sdk.dir`.
- Keystore en `android/app/blasto-release.jks` y credenciales en `android/app/release-signing.properties`. Ninguno de los dos se commitea.

## 2. Versión
- `android/app/build.gradle`:
  - `versionCode`: entero que **siempre** debe ser mayor que el último subido a Play Console;
  - `versionName`: semver.
- La misma `versionName` va en:
  - `package.json` (`version`);
  - `src/core/constants.ts` (`GAME_VERSION`);
  - `index.html` (`#game-version`).

## 3. Build web + sincronizar con Android
```powershell
pnpm install
pnpm exec tsc --noEmit     # sin errores
pnpm run build             # dist/game.min.js + copia a www/
pnpm exec cap sync android # copia www/ a android/app/src/main/assets/public
```

## 4. Generar binarios firmados
```powershell
cd android
.\gradlew assembleRelease  # APK: app/build/outputs/apk/release/app-release.apk
.\gradlew bundleRelease    # AAB para Play Console: app/build/outputs/bundle/release/app-release.aab
```

Verificar la firma:
```powershell
& "$env:JAVA_HOME\bin\jarsigner.exe" -verify "android/app/build/outputs/bundle/release/app-release.aab"
```

## 5. Commit y tag
```powershell
git add -A
git commit -m "chore: release v2.0.0"
git tag -a v2.0.0 -m "Release v2.0.0"
git push origin main --tags
```

## 6. Play Console
1. Abrir **Blasto** en Play Console, elegir el track y **Create new release**.
2. Subir `app-release.aab`.
3. Pegar las notas de `RELEASE_NOTES_v2.0.0.md`.
4. Revisar la versión y publicar.

## Problemas comunes
- **`SDK location not found`**: crear `android/local.properties` con `sdk.dir=C:\\Users\\<user>\\AppData\\Local\\Android\\Sdk`.
- **`release-signing.properties not found`**: restaurarlo desde el backup seguro.
- **Play Console rechaza el AAB**: el `versionCode` tiene que ser mayor que el último subido.
