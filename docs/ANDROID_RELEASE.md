# Android Release (Signature, APK & AAB)

Ce guide explique comment signer et générer les artefacts Android (`app-release.apk` et `app-release.aab` pour Google Play) sans jamais stocker le keystore ni ses mots de passe dans Git.

## 1. Créer le keystore de production (une seule fois)

À faire par le responsable release (conserver une sauvegarde chiffrée hors dépôt — la perte du keystore empêche les mises à jour sur Google Play si Play App Signing n'est pas configuré) :

```bash
keytool -genkeypair -v \
  -keystore edufaso-release.jks \
  -keyalg RSA -keysize 2048 -validity 10000 \
  -alias edufaso
```

Les fichiers `*.jks`, `*.keystore` et `android/keystore.properties` sont ignorés par `.gitignore` et `android/.gitignore`.

## 2. Build local (APK / AAB signé)

### Option A — via `android/keystore.properties`

1. Copier le modèle :

```bash
cp android/keystore.properties.example android/keystore.properties
```

2. Renseigner `storeFile` (chemin absolu ou relatif à `android/`), `storePassword`, `keyAlias`, `keyPassword`.

### Option B — via variables d'environnement

```bash
export ANDROID_KEYSTORE_PATH="/chemin/absolu/vers/edufaso-release.jks"
export ANDROID_KEYSTORE_PASSWORD="..."
export ANDROID_KEY_ALIAS="edufaso"
export ANDROID_KEY_PASSWORD="..."
```

Les variables d'environnement sont prioritaires sur `android/keystore.properties`.

### Commandes Gradle

```bash
# 1. Compiler le front-end Android et synchroniser Capacitor
npm run build:android

# 2. Générer l'APK release signé (distribution directe / tests)
cd android
./gradlew assembleRelease

# 3. Générer l'AAB release signé (Google Play Console)
./gradlew bundleRelease
```

Artefacts produits :
- APK release : `android/app/build/outputs/apk/release/app-release.apk`
- AAB release : `android/app/build/outputs/bundle/release/app-release.aab`
- APK debug : `android/app/build/outputs/apk/debug/app-debug.apk` (`./gradlew assembleDebug`, ne nécessite pas de keystore)

Sans keystore configuré, `assembleDebug` fonctionne normalement et les tâches release produisent des artefacts non signés (`app-release-unsigned.apk`).

## 3. Build automatique via GitHub Actions

Le workflow `.github/workflows/android-ci.yml` s'exécute sur chaque push et PR vers `version-android` :
- Vérifie `tsc -b`, `oxlint`, `npm run build:android` et produit toujours l'artefact `edufaso-android-debug-apk`.
- Produit automatiquement les artefacts signés `app-release.apk` + `app-release.aab` (`edufaso-android-release`) dès que les 4 secrets GitHub Actions suivants sont configurés dans **Settings → Secrets and variables → Actions** :

| Secret | Contenu |
|--------|---------|
| `ANDROID_KEYSTORE_BASE64` | Contenu du `.jks` encodé en base64 (`base64 -w 0 edufaso-release.jks` sous Linux, `base64 -i edufaso-release.jks` sous macOS) |
| `ANDROID_KEYSTORE_PASSWORD` | Mot de passe du keystore |
| `ANDROID_KEY_ALIAS` | Alias de la clé (ex. `edufaso`) |
| `ANDROID_KEY_PASSWORD` | Mot de passe de la clé |

## 4. Avant chaque nouvelle release

Incrémenter de manière synchronisée :
- `version` dans `package.json` (ex. `1.0.2`)
- `versionCode` (+1 à chaque upload Play Store) et `versionName` dans `android/app/build.gradle`
