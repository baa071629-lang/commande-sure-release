> **Mise à jour : le bug ci-dessous est CORRIGÉ et re-vérifié en direct — voir tout en bas du document.**

# Résultats du test en direct de Commande Sûre (Playwright, interaction réelle)

J'ai piloté moi-même l'application (clics, saisies, taps tactiles simulés sur Pixel 7) via Playwright
contre le serveur de développement tournant dans ce sandbox — pas une lecture de code, une vraie
exécution. Captures d'écran et scripts dans `scratch-e2e/`.

## 🔴 BUG CONFIRMÉ — soumission prématurée de commande à l'étape Livraison

**Reproductible à 100%, par 3 méthodes différentes.**

En créant une commande via l'assistant (Client → Produits → Livraison → Paiement), un tap normal
sur "Suivant" à l'étape **Livraison** ne mène PAS à l'étape **Paiement** : il **crée la commande
immédiatement**, sans jamais afficher l'écran de paiement (choix du moyen de paiement, montant déjà
reçu).

**Preuve** (`scratch-e2e/07d-after-suivant-from-livraison.png`) : après un seul tap sur "Suivant"
depuis Livraison, on atterrit directement sur la fiche "Commande #1", avec "Paiement : Non payée" —
l'écran Paiement n'a jamais été vu.

**Cause technique identifiée** : à cette transition précise, le bouton passe de
`type="button"` ("Suivant") à `type="submit"` ("Créer la commande") — **au même endroit exact à
l'écran**, dans le même rendu React déclenché par le clic. Si le relâchement du tap/clic tombe sur
l'image où le nouveau bouton "submit" vient d'apparaître à cette position, le navigateur active ce
nouveau bouton et soumet le formulaire.

**Vérifié avec** :
- Clic souris simple → reproduit
- Clic avec délai pression/relâchement de 0, 10, 50, 100, 300 ms → reproduit systématiquement (donc pas un simple problème de vitesse)
- Tap tactile réel (émulation Pixel 7) → reproduit
- Appel `.click()` JavaScript direct (sans simulation d'interaction réelle) → **ne reproduit PAS** (confirme que c'est bien lié à l'activation native du bouton, pas à la logique React elle-même)

**Impact réel** : toute nouvelle commande créée via l'assistant risque de se retrouver enregistrée
sans que le vendeur ait pu choisir le moyen de paiement ou saisir un paiement initial — ce n'est pas
une perte de données ni une erreur de calcul financier (le calcul après coup reste correct, vérifié
ci-dessous), mais une interruption confuse du parcours. Le même risque existe en **modification**
d'une commande existante (même mécanisme de bouton).

**Je n'ai PAS corrigé ce bug** — je le signale comme demandé, sans toucher à la logique métier sans
accord. Piste de correction raisonnable si vous voulez que je l'applique : ne plus jamais utiliser
`type="submit"` pour ce bouton ; appeler `handleSubmit()` directement via `onClick` à la dernière
étape, exactement comme les autres étapes utilisent déjà `onClick` pour avancer.

## ✅ Ce qui fonctionne correctement (vérifié en direct, pas supposé)

- Onboarding (choix du pays Sénégal → XOF/FCFA configuré automatiquement)
- Création de PIN obligatoire (**découverte** : aucun moyen de la sauter — voir note ci-dessous)
- Navigation entre tous les écrans principaux
- Création/modification client et produit
- Sélection d'un produit du catalogue dans une commande → prix et coût se remplissent automatiquement et correctement (10 000 / 4 000 FCFA)
- Paiements : avance de 3 000 puis 7 000 FCFA → "Reste à payer" passe bien à 0, statut "Payée"
- **Calculs financiers vérifiés exacts** (`scratch-e2e/04-fully-paid.png`) : Montant encaissé 10 000, Coût des produits 4 000, Profit net estimé 6 000, Profit réellement encaissé 6 000 — conforme à FINANCIAL_RULES.md
- Dépenses : création, apparaît immédiatement dans le total
- Statistiques : "Panier moyen" reflète exactement le montant de l'unique commande (10 000 FCFA), rentabilité produit cohérente
- Sauvegarde automatique : "Sauvegarder maintenant" fonctionne, toast de confirmation affiché

## 📝 Découverte annexe — PIN obligatoire non documentée dans mes propres flows Maestro

En testant, j'ai découvert qu'un écran **"Créez votre code PIN"** apparaît systématiquement après
le choix du pays, sans aucun moyen de le sauter (`PinGate.tsx` → `PinSetup.tsx`). Mes flows Maestro
créés lors de la tâche précédente ne prévoyaient pas cette étape — **ils auraient tous échoué dès
le premier lancement réel**. J'ai corrigé `.maestro/common/onboard.yaml`, `.maestro/flows/01_onboarding.yaml`
et `.maestro/README.md` en conséquence. C'est exactement le genre d'erreur qu'une exécution réelle
révèle et qu'une simple lecture de code ne révèle pas.

## ⚠️ Observation mineure, non confirmée comme un bug

Les notifications (toasts) sont restées visibles anormalement longtemps pendant mes tests (bien
au-delà des 4 secondes configurées). Explication la plus probable : Radix UI met en pause le minuteur
d'un toast quand la fenêtre perd le focus, et un navigateur piloté automatiquement par Playwright ne
génère pas toujours des événements de focus identiques à un vrai usage — c'est probablement un
artefact de mon environnement de test, pas un vrai bug. À vérifier sur un vrai téléphone si vous le jugez utile.

## Fichiers

- `scratch-e2e/run.mjs` — script Playwright principal du parcours testé
- `scratch-e2e/debug*.mjs` — scripts de diagnostic ayant permis d'isoler précisément la cause du bug
- `scratch-e2e/verify-fix.mjs` — vérification du correctif (5 tentatives réelles)
- `scratch-e2e/verify-calculations.mjs` — vérification exhaustive des calculs (13 vérifications)
- `scratch-e2e/*.png` — captures d'écran à chaque étape clé

---

## ✅ MISE À JOUR — correctif appliqué et vérifié en direct

**Correction appliquée** (`src/features/orders/OrderFormPage.tsx`) : le bouton de dernière étape
("Créer la commande" / "Enregistrer les modifications") n'est plus jamais `type="submit"` — il reste
`type="button"` comme tous les autres boutons du parcours, et appelle `handleSubmit()` directement
au clic. Plus aucun bouton ne change de `type` au même endroit à l'écran entre deux rendus : la
cause racine du bug (activation native d'un bouton "submit" qui vient d'apparaître sous le doigt)
est éliminée à la source, pas contournée.

**Vérifié avec Playwright (`verify-fix.mjs`)** : 5 commandes créées de zéro, avec de vrais taps
tactiles (émulation Pixel 7) sur "Suivant" à l'étape Livraison → **5/5 atteignent correctement
l'étape Paiement**. La création de commande continue de fonctionner normalement ensuite.

**521/521 tests unitaires/intégration toujours au vert**, build toujours propre.

## ✅ Vérification exhaustive des calculs en direct (`verify-calculations.mjs`, 13/13 OK)

Au-delà du simple "ça s'affiche", j'ai vérifié que **chaque valeur se recalcule correctement et
immédiatement** à chaque saisie, pas seulement au moment de l'enregistrement :

| Vérification | Résultat |
|---|---|
| Sous-total à 0 FCFA avant tout article | ✅ |
| Ajout Produit A (3000 × qté 2) → sous-total 6 000 FCFA | ✅ |
| Ajout Produit B (+1 500) → sous-total 7 500 FCFA | ✅ |
| Frais de livraison facturés (+500) → total 8 000 FCFA | ✅ |
| Coût des produits = 2 500 FCFA (1000×2 + 500×1) | ✅ |
| Profit net estimé = 5 500 FCFA (8000 − 2500) | ✅ |
| Paiement initial = total exact → Reste à payer 0 FCFA, statut "Payée" | ✅ |
| Remboursement partiel de 1 000 → Montant encaissé recalculé à 7 000 FCFA | ✅ |
| Modification du prix d'un produit catalogue → nouvelle valeur affichée, ancienne disparue | ✅ |
| Ajout de 2 dépenses successives → total général recalculé à chaque fois (1 000 puis 3 500) | ✅ |

Capture `scratch-e2e/calc-01-order-detail.png` : le détail "2 × Produit A = 6 000, 1 × Produit B =
1 500, Livraison facturée = 500, Total à payer = 8 000 (dont 7 500 de produits)" est exact au franc
près, conforme à FINANCIAL_RULES.md.

**Conclusion** : en plus d'avoir corrigé le bug de soumission prématurée, j'ai confirmé par
l'exécution réelle (pas par lecture de code) que le moteur financier réagit correctement et
exactement à chaque saisie, dans plusieurs écrans différents (commandes, paiements, remboursements,
catalogue, dépenses).
