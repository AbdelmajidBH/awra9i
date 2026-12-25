# أوراقي – Awraqi

Petite application web pour suivre les dates d'expiration des papiers de la famille : titres de séjour, passeports, CNI, permis, etc.

## Fonctionnalités (v1)

- Ajouter, modifier ou supprimer un document : membre, type, date d'expiration, délai d'alerte, note.
- Tableau de bord par couleur :
  - 🔴 **Expiré**
  - 🟠 **À renouveler** : on est dans le délai d'alerte (par exemple 4 mois avant pour un titre de séjour)
  - 🟡 **Bientôt** : 3 mois avant le délai d'alerte
  - 🟢 **Valide**
- Filtres par membre et par statut.
- Export **.ics** : ajoute les rappels dans Google Agenda, l'agenda de l'iPhone ou Outlook. C'est l'agenda qui envoie les notifications.
- Sauvegarde et restauration en **JSON**.
- 📷 **Scan d'un document** (prototype) : lecture de la bande MRZ des passeports, titres de séjour et nouvelles CNI. Le type de document, le membre et la date d'expiration sont proposés automatiquement, puis on vérifie avant d'enregistrer. La lecture se fait **sur le téléphone** grâce à [Tesseract.js](https://github.com/naptha/tesseract.js) (Apache-2.0), hébergé dans `vendor/tesseract/`. La photo n'est ni envoyée ni enregistrée.

## Confidentialité

Le code est public, **les données ne le sont pas**. Tout est enregistré dans le `localStorage` du navigateur. Rien n'est envoyé sur Internet et rien n'est enregistré dans ce dépôt. Ne commitez jamais de fichier de sauvegarde (`*.json` exporté).

## Lancer en local

Il suffit d'ouvrir `index.html` dans un navigateur, ou de lancer :

```sh
python3 -m http.server 8000
```

## Déploiement

L'app est publiée avec GitHub Pages depuis la branche `main`, à la racine.

## Prochaines étapes

- ✅ PWA : installable sur l'écran d'accueil, fonctionne hors ligne.
- v2 : synchronisation entre membres de la famille et vraies notifications push.
