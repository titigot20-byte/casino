# 🎰 VelvetCasino

Casino en ligne professionnel — Node.js + Express + MongoDB + 20 jeux animés.

## Stack
- **Backend** : Node.js 18+ / Express
- **Base de données** : MongoDB Atlas (Mongoose)
- **Paiements** : NOWPayments (BTC/ETH/SOL auto) + PayPal (validation manuelle)
- **Front** : HTML/CSS/JS vanilla — 20 jeux canvas animés
- **Déploiement** : Render (Web Service)

## Structure
```
velvetcasino/
├── server.js           ← Backend Express (API + auth + wallet + jeux)
├── package.json
├── render.yaml         ← Config déploiement Render
├── .env.example        ← Variables d'env à copier
└── public/
    ├── index.html      ← Landing page + auth
    ├── app.html        ← Dashboard casino (iframe jeux)
    ├── admin.html      ← Panel admin
    ├── css/
    │   └── game-base.css
    ├── js/
    │   └── sdk.js      ← SDK partagé jeux
    └── games/          ← 20 jeux HTML autonomes
        ├── penalty.html
        ├── cases.html
        ├── mines.html
        ├── slots.html
        ├── roulette.html
        ├── crash.html
        ├── dice.html
        ├── blackjack.html
        ├── tower.html
        ├── target.html
        ├── coinflip.html
        ├── horses.html
        ├── plinko.html
        ├── hilo.html
        ├── combat.html
        ├── bowling.html
        ├── bomb.html
        ├── baccarat.html
        ├── wheel.html
        └── keno.html
```

---

## Déploiement sur Render

### 1. Préparer le repo GitHub

```bash
git init
git add .
git commit -m "Initial commit — VelvetCasino"
git remote add origin https://github.com/TON_USER/velvetcasino.git
git push -u origin main
```

### 2. Créer le service sur Render

1. Aller sur [render.com](https://render.com) → **New Web Service**
2. Connecter le repo GitHub
3. Paramètres :
   - **Build Command** : `npm install`
   - **Start Command** : `node server.js`
   - **Node version** : 18+

### 3. Variables d'environnement sur Render

Dans **Environment** → ajouter :

| Variable | Valeur |
|----------|--------|
| `MONGODB_URI` | `mongodb+srv://admin:uDec4FFq8au0TkIL@casoni.q5vii9t.mongodb.net/?appName=casoni` |
| `JWT_SECRET` | Générer : `openssl rand -base64 32` |
| `NOWPAYMENTS_API_KEY` | Clé API sur [nowpayments.io](https://nowpayments.io) |
| `PAYPAL_EMAIL` | Email PayPal admin pour recevoir les paiements |
| `BASE_URL` | `https://NOM-APP.onrender.com` |

### 4. Créer le premier compte admin

Après inscription normale sur le site :

**Option A — MongoDB Atlas :**
1. Atlas → Browse Collections → `users`
2. Trouver votre document → Edit → changer `"role": "user"` en `"role": "admin"`

**Option B — MongoDB Compass :**
```
Filtre : { "email": "votre@email.com" }
Update : { "$set": { "role": "admin" } }
```

---

## Accès

| URL | Description |
|-----|-------------|
| `/` | Landing page + inscription/connexion |
| `/app.html` | Dashboard casino (joueur connecté) |
| `/admin.html` | Panel administration |

---

## Fonctionnalités

### Joueur
- Inscription / Connexion JWT
- Dépôt crypto (BTC, ETH, SOL) via NOWPayments — **automatique**
- Dépôt PayPal — validation manuelle par admin
- Retrait minimum 20€
- Historique des transactions
- 20 jeux animés canvas

### Admin (`/admin.html`)
- Dashboard stats (solde total, dépôts, retraits, users)
- Validation/rejet dépôts PayPal
- Suivi dépôts crypto (NOWPayments auto)
- Gestion retraits (marquer traité / annuler + restituer solde)
- Gestion utilisateurs (ajustement solde, bannissement)
- Top jeux par mise

---

## Les 20 jeux

| Jeu | Méthode | Mult. max |
|-----|---------|-----------|
| Penalty | Clic dans la cage | ×2 |
| Cases | Pièges variables | ×1.15^n |
| Mines | Grille 5×5 | ×25 |
| Slots | 3 rouleaux | ×100 |
| Roulette | Européenne 37 | ×36 |
| Crash | Courbe expo | ∞ |
| Dés | 2 dés animés | ×6 |
| Blackjack | Deck complet | ×2.5 |
| Tower | 8 niveaux | ×20 |
| Cible | Mobile canvas | ×10 |
| Pile ou Face | Flip animé | ×2 |
| Chevaux | Course 4 chevaux | ×5 |
| Plinko | Physique pins | ×16 |
| HiLo | Cartes croissantes | ×1.5^n |
| Combat | Tour par tour | ×2 |
| Bowling | Physique quilles | ×10 |
| Bombe | Timer désamorçage | ×8 |
| Baccarat | Règles officielles | ×8 |
| Roue | 8 segments | ×10 |
| Keno | 40 numéros | ×50 |

---

## Développement local

```bash
cp .env.example .env
# Remplir les variables dans .env
npm install
node server.js
# → http://localhost:3000
```
