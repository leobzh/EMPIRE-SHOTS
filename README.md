# 🏎 EMPIRE SHOTS

Galerie photo communautaire pour Driving Empire (Roblox).

## Structure des fichiers

```
empire-shots/
├── server.js          ← Serveur Node.js (zéro dépendance)
├── index.html         ← Interface web
├── Images/            ← Photos uploadées (créé automatiquement)
└── Infos/
    └── data.json      ← Toutes les infos : auteur, voiture, likes, type...
```

## Lancement

```bash
node server.js
```

Puis ouvre → http://localhost:3000

## Format du fichier Infos/data.json

```json
{
  "photos": [
    {
      "id": "uuid-unique",
      "filename": "uuid.jpg",          ← fichier dans Images/
      "car": "Lamborghini Urus",
      "author": "NightDrift_",
      "type": "shader",                ← vanilla | shader | ai
      "likes": 5,
      "likedBy": ["fp1abc...", "fp2def..."],  ← fingerprints anonymes
      "date": "2026-03-29T14:00:00.000Z"
    }
  ]
}
```

## Anti-double-like

Le système utilise un **fingerprint navigateur** basé sur :
- User-agent, langue, résolution écran, timezone
- Nombre de cœurs CPU, mémoire
- Canvas fingerprint (rendu graphique unique par machine/GPU)

Ce fingerprint est haché en SHA-256. Même en changeant de navigateur
sur la même machine, le canvas fingerprint reste identique → impossible
de re-liker la même photo.

## API

| Méthode | Route | Description |
|---------|-------|-------------|
| GET | /api/photos | Liste toutes les photos |
| POST | /api/photos | Upload une nouvelle photo |
| POST | /api/photos/:id/like | Like / unlike |
| DELETE | /api/photos/:id | Supprimer une photo |
