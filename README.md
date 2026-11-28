# Awra9i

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

- v1.1 : PWA (manifest + service worker, installation sur l'écran d'accueil, mode hors ligne).
- v2 : synchronisation entre membres de la famille et vraies notifications push.
