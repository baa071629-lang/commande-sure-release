# AUTOMATION_RULES.md — Commande Sûre

Liste chaque automatisation réellement implémentée : ce qu'elle fait, quand elle se déclenche, et comment l'utilisateur peut la corriger. Aucune automatisation ne modifie une donnée financière déjà validée sans action explicite de l'utilisateur.

## 1. Configuration initiale par pays

**Déclencheur :** premier lancement (`settings.countryCode` vide), écran `CountrySetup`.
**Action :** sélectionner un pays configure automatiquement `currencyCode`, `whatsappCountryCode` (indicatif téléphonique) et `paymentMethods` (liste suggérée pour la zone).
**Modifiable :** oui, à tout moment dans Réglages. Changer le pays plus tard met à jour devise/indicatif mais **ne touche plus** à la liste des méthodes de paiement si elle a déjà été personnalisée (évite d'écraser un choix déjà fait).
**Fichiers :** `src/domain/countries.ts`, `src/features/onboarding/CountrySetup.tsx`, `src/features/settings/SettingsPage.tsx`.

## 2. Client déjà connu

**Déclencheur :** recherche par nom ou téléphone dans le formulaire de commande.
**Action :** sélectionner un résultat remplit nom, téléphone, ville, quartier, adresse, repère.
**Modifiable :** oui, tous les champs restent éditables après sélection (ils ne modifient pas la fiche client d'origine, seulement cette commande).
**Fichiers :** `src/features/orders/CustomerPicker.tsx`, `src/db/customersRepo.ts` (`searchCustomers`).

## 3. Produit du catalogue

**Déclencheur :** sélection d'un produit dans l'éditeur de lignes d'une commande.
**Action :** remplit automatiquement le prix de vente et le coût d'achat depuis la fiche produit. Si le produit a un coût d'emballage habituel et que le champ "Emballage" de la commande est encore à zéro, il est également suggéré.
**Modifiable :** oui, le prix et le coût restent modifiables ligne par ligne (vente exceptionnelle).
**Important :** ces valeurs sont **copiées** dans la commande au moment de sa création — modifier le produit plus tard dans le catalogue ne change jamais une commande déjà enregistrée.
**Fichiers :** `src/features/orders/ItemsEditor.tsx`, `src/features/orders/OrderFormPage.tsx`.

## 4. Tarif de livraison habituel par zone

**Déclencheur :** l'utilisateur renseigne une ville/quartier déjà utilisés sur une commande précédente.
**Action :** suggère automatiquement les frais de livraison facturés, les frais payés au livreur, et le livreur habituel pour cette zone (exemple : Pikine → 1 500 FCFA).
**Condition :** ne s'applique que si les champs correspondants sont encore à leur valeur par défaut (0 / vide) — ne remplace jamais une valeur déjà saisie par l'utilisateur pour cette commande.
**Mémorisation :** à chaque commande enregistrée avec une ville/quartier renseignés, le tarif utilisé est mémorisé (ou mis à jour) pour la prochaine fois.
**Fichiers :** `src/domain/deliveryPricing.ts`, `src/db/deliveryZonePricingRepo.ts`, `src/features/orders/OrderFormPage.tsx`.

## 5. Numéro de commande et identifiants

**Déclencheur :** création d'une commande.
**Action :** numéro séquentiel, date, heure et identifiant générés automatiquement — jamais demandés à l'utilisateur.
**Fichiers :** `src/db/schema.ts` (`nextOrderNumber`), `src/domain/id.ts`.

## 6. Calculs automatiques

Sous-total produits, coût des marchandises, total à payer, reste à payer, statut de paiement, profit estimé/réel : **jamais saisis manuellement**, toujours recalculés par `src/domain/profitability.ts` à partir des lignes de produits, frais et transactions. Voir `FINANCIAL_RULES.md` pour chaque formule.

## 7. Moyen de paiement le plus utilisé

**Déclencheur :** ouverture de l'étape "Paiement" d'une nouvelle commande, avec au moins une commande passée.
**Action :** pré-sélectionne automatiquement le moyen de paiement le plus utilisé parmi les commandes précédentes (parmi ceux encore configurés dans Réglages — un moyen supprimé n'est jamais suggéré).
**Modifiable :** oui ; dès que l'utilisateur change manuellement ce champ, la suggestion ne s'applique plus pour cette commande.
**Fichiers :** `src/domain/paymentMethodStats.ts`, `src/features/orders/OrderFormPage.tsx`.

## 8. Avertissement de doublon client

**Déclencheur :** saisie d'un numéro de téléphone déjà utilisé par un autre client (comparaison sur les chiffres uniquement, espaces/tirets ignorés), que ce soit le numéro principal ou secondaire, sur la fiche client ou lors de la création rapide depuis une commande.
**Action :** affiche un bandeau d'avertissement avec le nom du client existant (lien vers sa fiche, quand disponible) — **n'empêche jamais** la création, car un doublon peut être volontaire (ex : membre de la famille qui commande sur le même numéro).
**Fichiers :** `src/domain/duplicateCustomer.ts`, `src/features/customers/CustomerFormPage.tsx`, `src/features/orders/CustomerPicker.tsx`.

## Automatisations prévues mais pas encore implémentées (à faire dans une prochaine phase)

- Mémorisation du livreur habituel indépendamment de la zone (actuellement rattaché à la zone uniquement).
- Suggestion des produits vendus fréquemment en tête de liste du catalogue.

Je ne liste ces points que pour mémoire — ils ne sont pas encore codés, et ce document ne doit jamais prétendre le contraire.
