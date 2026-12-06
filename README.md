# Commande Sûre

Application Android **offline-first** de gestion des commandes, livraisons, dépenses et rentabilité pour les vendeurs africains sur WhatsApp/Instagram/Facebook/TikTok. Code source React + TypeScript + Vite, empaqueté en APK Android via Capacitor.

Voir `ARCHITECTURE.md` pour la stack technique complète et `FINANCIAL_RULES.md` pour les règles de calcul financier.

## Développement

```bash
npm install
npm run dev        # serveur de développement web (aperçu du contenu, pas l'APK)
npm test           # suite de tests (Vitest)
npm run build      # build de production web + vérification des types (tsc -b)
npm run lint       # oxlint
```

## Construire l'APK Android

```bash
./scripts/setup-android-sdk.sh   # une fois par environnement : installe le JDK et le SDK Android
./scripts/build-android.sh       # build web -> cap sync -> gradlew assembleDebug
```

Produit `build-output/commande-sure-debug.apk`. Pour une build de production signée, voir `RELEASE.md`.

## Documentation

| Fichier | Contenu |
|---|---|
| `ARCHITECTURE.md` | Stack technique, modèle de données, migrations |
| `FINANCIAL_RULES.md` | Définitions et formules exactes de chaque indicateur financier |
| `SECURITY.md` | Protection par code PIN, chiffrement des sauvegardes, politique de sauvegarde Android |
| `RELEASE.md` | Signature et publication d'une build Android de production |
| `AUTOMATION_RULES.md` | Automatisations réellement implémentées dans l'application |
| `AUDIT.md` | Historique des audits et corrections |
| `CHANGELOG.md` | Journal des changements |
| `TEST_REPORT.md` | Résultats réels de la suite de tests |
| `WORKLOG.md` | Journal de développement détaillé, session par session |
