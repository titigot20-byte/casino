require('dotenv').config();
const express = require('express');
const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const cors = require('cors');
const helmet = require('helmet');
const rateLimit = require('express-rate-limit');
const axios = require('axios');
const { v4: uuidv4 } = require('uuid');
const path = require('path');

const app = express();

// ─── Middleware ───────────────────────────────────────────────────────────────
app.use(helmet({ contentSecurityPolicy: false }));
app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

const limiter = rateLimit({ windowMs: 15 * 60 * 1000, max: 200 });
app.use('/api/', limiter);

// ─── MongoDB ──────────────────────────────────────────────────────────────────
mongoose.connect(process.env.MONGODB_URI || 'mongodb+srv://admin:uDec4FFq8au0TkIL@casoni.q5vii9t.mongodb.net/?appName=casoni')
  .then(() => console.log('✅ MongoDB connecté'))
  .catch(err => console.error('❌ MongoDB erreur:', err));

// ─── Schemas ──────────────────────────────────────────────────────────────────
const userSchema = new mongoose.Schema({
  username: { type: String, required: true, unique: true, trim: true, minlength: 3, maxlength: 20 },
  email: { type: String, required: true, unique: true, lowercase: true },
  password: { type: String, required: true },
  balance: { type: Number, default: 0, min: 0 },
  role: { type: String, enum: ['user', 'admin'], default: 'user' },
  totalDeposited: { type: Number, default: 0 },
  totalWithdrawn: { type: Number, default: 0 },
  totalWagered: { type: Number, default: 0 },
  totalWon: { type: Number, default: 0 },
  gamesPlayed: { type: Number, default: 0 },
  createdAt: { type: Date, default: Date.now },
  lastLogin: { type: Date },
  banned: { type: Boolean, default: false }
});

const transactionSchema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  type: { type: String, enum: ['deposit', 'withdrawal', 'win', 'bet', 'refund'], required: true },
  amount: { type: Number, required: true },
  currency: { type: String, default: 'EUR' },
  method: { type: String, enum: ['crypto_btc', 'crypto_eth', 'crypto_sol', 'paypal', 'game'] },
  status: { type: String, enum: ['pending', 'completed', 'failed', 'cancelled'], default: 'pending' },
  reference: { type: String },
  nowpaymentsId: { type: String },
  paypalEmail: { type: String },
  game: { type: String },
  metadata: { type: Object },
  createdAt: { type: Date, default: Date.now },
  updatedAt: { type: Date, default: Date.now }
});

const User = mongoose.model('User', userSchema);
const Transaction = mongoose.model('Transaction', transactionSchema);

// ─── Auth Middleware ──────────────────────────────────────────────────────────
const auth = async (req, res, next) => {
  try {
    const token = req.headers.authorization?.split(' ')[1];
    if (!token) return res.status(401).json({ error: 'Token manquant' });
    const decoded = jwt.verify(token, process.env.JWT_SECRET || 'casino_secret_2024');
    req.user = await User.findById(decoded.id).select('-password');
    if (!req.user || req.user.banned) return res.status(401).json({ error: 'Accès refusé' });
    next();
  } catch { res.status(401).json({ error: 'Token invalide' }); }
};

const adminAuth = async (req, res, next) => {
  await auth(req, res, () => {
    if (req.user.role !== 'admin') return res.status(403).json({ error: 'Admin requis' });
    next();
  });
};

// ─── Auth Routes ──────────────────────────────────────────────────────────────
app.post('/api/auth/register', async (req, res) => {
  try {
    const { username, email, password } = req.body;
    if (!username || !email || !password) return res.status(400).json({ error: 'Champs manquants' });
    if (password.length < 6) return res.status(400).json({ error: 'Mot de passe trop court (6 min)' });
    const existing = await User.findOne({ $or: [{ email }, { username }] });
    if (existing) return res.status(400).json({ error: 'Nom d\'utilisateur ou email déjà utilisé' });
    const hash = await bcrypt.hash(password, 12);
    const user = await User.create({ username, email, password: hash });
    const token = jwt.sign({ id: user._id }, process.env.JWT_SECRET || 'casino_secret_2024', { expiresIn: '7d' });
    res.json({ token, user: { id: user._id, username: user.username, email: user.email, balance: user.balance, role: user.role } });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

app.post('/api/auth/login', async (req, res) => {
  try {
    const { email, password } = req.body;
    const user = await User.findOne({ email });
    if (!user || !(await bcrypt.compare(password, user.password))) return res.status(400).json({ error: 'Email ou mot de passe incorrect' });
    if (user.banned) return res.status(403).json({ error: 'Compte banni' });
    user.lastLogin = new Date();
    await user.save();
    const token = jwt.sign({ id: user._id }, process.env.JWT_SECRET || 'casino_secret_2024', { expiresIn: '7d' });
    res.json({ token, user: { id: user._id, username: user.username, email: user.email, balance: user.balance, role: user.role } });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

app.get('/api/auth/me', auth, (req, res) => {
  const u = req.user;
  res.json({ id: u._id, username: u.username, email: u.email, balance: u.balance, role: u.role, totalWagered: u.totalWagered, totalWon: u.totalWon, gamesPlayed: u.gamesPlayed });
});

// ─── Wallet Routes ────────────────────────────────────────────────────────────
app.post('/api/wallet/deposit/crypto', auth, async (req, res) => {
  try {
    const { amount, currency } = req.body;
    if (!amount || amount < 10) return res.status(400).json({ error: 'Dépôt minimum 10€' });
    if (!['BTC', 'ETH', 'SOL'].includes(currency)) return res.status(400).json({ error: 'Crypto non supportée' });

    const nowKey = process.env.NOWPAYMENTS_API_KEY;
    if (!nowKey) return res.status(500).json({ error: 'NOWPayments non configuré' });

    const orderId = uuidv4();
    const npRes = await axios.post('https://api.nowpayments.io/v1/payment', {
      price_amount: amount,
      price_currency: 'eur',
      pay_currency: currency.toLowerCase(),
      order_id: orderId,
      order_description: `Dépôt Casino - ${req.user.username}`,
      ipn_callback_url: `${process.env.BASE_URL}/api/wallet/nowpayments/webhook`
    }, { headers: { 'x-api-key': nowKey } });

    const payment = npRes.data;
    await Transaction.create({
      userId: req.user._id,
      type: 'deposit',
      amount,
      method: `crypto_${currency.toLowerCase()}`,
      status: 'pending',
      nowpaymentsId: payment.payment_id,
      reference: orderId
    });

    res.json({
      paymentId: payment.payment_id,
      payAddress: payment.pay_address,
      payAmount: payment.pay_amount,
      payCurrency: payment.pay_currency,
      orderId
    });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

app.post('/api/wallet/nowpayments/webhook', async (req, res) => {
  try {
    const { payment_id, payment_status, price_amount } = req.body;
    if (payment_status === 'finished' || payment_status === 'confirmed') {
      const tx = await Transaction.findOne({ nowpaymentsId: payment_id });
      if (tx && tx.status === 'pending') {
        tx.status = 'completed';
        tx.updatedAt = new Date();
        await tx.save();
        await User.findByIdAndUpdate(tx.userId, {
          $inc: { balance: tx.amount, totalDeposited: tx.amount }
        });
      }
    }
    res.sendStatus(200);
  } catch (e) { res.status(500).json({ error: e.message }); }
});

app.post('/api/wallet/deposit/paypal', auth, async (req, res) => {
  try {
    const { amount, paypalEmail, proofNote } = req.body;
    if (!amount || amount < 10) return res.status(400).json({ error: 'Dépôt minimum 10€' });
    if (!paypalEmail) return res.status(400).json({ error: 'Email PayPal requis' });

    await Transaction.create({
      userId: req.user._id,
      type: 'deposit',
      amount,
      method: 'paypal',
      status: 'pending',
      paypalEmail,
      reference: uuidv4(),
      metadata: { proofNote }
    });

    res.json({ message: 'Demande enregistrée. Envoyez le paiement PayPal à ' + (process.env.PAYPAL_EMAIL || 'admin@casino.com') + ' et attendez la validation.' });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

app.post('/api/wallet/withdraw', auth, async (req, res) => {
  try {
    const { amount, method, address } = req.body;
    if (!amount || amount < 20) return res.status(400).json({ error: 'Retrait minimum 20€' });
    if (req.user.balance < amount) return res.status(400).json({ error: 'Solde insuffisant' });

    await User.findByIdAndUpdate(req.user._id, { $inc: { balance: -amount } });
    await Transaction.create({
      userId: req.user._id,
      type: 'withdrawal',
      amount,
      method,
      status: 'pending',
      reference: uuidv4(),
      metadata: { address }
    });

    res.json({ message: 'Demande de retrait enregistrée. Traitement sous 24h.' });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

app.get('/api/wallet/transactions', auth, async (req, res) => {
  try {
    const txs = await Transaction.find({ userId: req.user._id }).sort({ createdAt: -1 }).limit(50);
    res.json(txs);
  } catch (e) { res.status(500).json({ error: e.message }); }
});

// ─── Game Route ───────────────────────────────────────────────────────────────
app.post('/api/game/bet', auth, async (req, res) => {
  try {
    const { game, betAmount, outcome, multiplier } = req.body;
    if (!betAmount || betAmount <= 0) return res.status(400).json({ error: 'Mise invalide' });
    if (req.user.balance < betAmount) return res.status(400).json({ error: 'Solde insuffisant' });

    const winAmount = outcome === 'win' ? betAmount * multiplier : 0;
    const delta = winAmount - betAmount;

    await User.findByIdAndUpdate(req.user._id, {
      $inc: {
        balance: delta,
        totalWagered: betAmount,
        totalWon: winAmount,
        gamesPlayed: 1
      }
    });

    await Transaction.create({
      userId: req.user._id,
      type: outcome === 'win' ? 'win' : 'bet',
      amount: outcome === 'win' ? winAmount : betAmount,
      method: 'game',
      status: 'completed',
      game,
      metadata: { betAmount, outcome, multiplier }
    });

    const updatedUser = await User.findById(req.user._id);
    res.json({ balance: updatedUser.balance, winAmount, delta });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

// ─── Admin Routes ─────────────────────────────────────────────────────────────

// GET /api/admin/transactions — liste filtrée
app.get('/api/admin/transactions', adminAuth, async (req, res) => {
  try {
    const { status, type, method, limit = 100 } = req.query;
    const filter = {};
    if (status) filter.status = status;
    if (type) filter.type = type;
    if (method) {
      if (method === 'paypal') filter.method = 'paypal';
      else if (method === 'crypto') filter.method = { $in: ['crypto_btc', 'crypto_eth', 'crypto_sol'] };
    }
    const transactions = await Transaction.find(filter)
      .populate('userId', 'username email')
      .sort({ createdAt: -1 })
      .limit(parseInt(limit));
    res.json({ transactions });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

// POST /api/admin/transactions/:id/approve
app.post('/api/admin/transactions/:id/approve', adminAuth, async (req, res) => {
  try {
    const tx = await Transaction.findById(req.params.id);
    if (!tx) return res.status(404).json({ error: 'Transaction introuvable' });
    if (tx.status !== 'pending') return res.status(400).json({ error: 'Transaction déjà traitée' });
    tx.status = 'completed';
    tx.updatedAt = new Date();
    await tx.save();
    if (tx.type === 'deposit') {
      await User.findByIdAndUpdate(tx.userId, { $inc: { balance: tx.amount, totalDeposited: tx.amount } });
    }
    res.json({ message: 'Validé', tx });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

// POST /api/admin/transactions/:id/reject
app.post('/api/admin/transactions/:id/reject', adminAuth, async (req, res) => {
  try {
    const tx = await Transaction.findById(req.params.id);
    if (!tx) return res.status(404).json({ error: 'Transaction introuvable' });
    tx.status = 'rejected';
    tx.updatedAt = new Date();
    await tx.save();
    // Si retrait annulé avec restauration de solde
    if (req.body.restoreBalance && tx.type === 'withdrawal') {
      await User.findByIdAndUpdate(tx.userId, { $inc: { balance: Math.abs(tx.amount) } });
    }
    res.json({ message: 'Rejeté' });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

// GET /api/admin/users
app.get('/api/admin/users', adminAuth, async (req, res) => {
  try {
    const { search, limit = 50 } = req.query;
    const filter = {};
    if (search) filter.$or = [
      { email: { $regex: search, $options: 'i' } },
      { username: { $regex: search, $options: 'i' } }
    ];
    const users = await User.find(filter).select('-password').sort({ createdAt: -1 }).limit(parseInt(limit));
    res.json({ users });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

// POST /api/admin/users/balance — ajustement par email
app.post('/api/admin/users/balance', adminAuth, async (req, res) => {
  try {
    const { email, amount, reason } = req.body;
    if (!email || amount === undefined) return res.status(400).json({ error: 'Email et montant requis' });
    const user = await User.findOne({ email });
    if (!user) return res.status(404).json({ error: 'Utilisateur introuvable' });
    user.balance = Math.max(0, user.balance + parseFloat(amount));
    await user.save();
    await Transaction.create({
      userId: user._id, type: amount >= 0 ? 'deposit' : 'withdrawal',
      amount: Math.abs(amount), method: 'game', status: 'completed',
      metadata: { adminAdjustment: true, reason, adjustedBy: req.user.email }
    });
    res.json({ balance: user.balance });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

// POST /api/admin/users/:id/ban
app.post('/api/admin/users/:id/ban', adminAuth, async (req, res) => {
  try {
    const user = await User.findById(req.params.id);
    if (!user) return res.status(404).json({ error: 'Utilisateur introuvable' });
    if (user.role === 'admin') return res.status(400).json({ error: 'Impossible de bannir un admin' });
    user.banned = !user.banned;
    await user.save();
    res.json({ message: user.banned ? 'Banni' : 'Débanni', banned: user.banned });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

// GET /api/admin/stats
app.get('/api/admin/stats', adminAuth, async (req, res) => {
  try {
    const sevenDaysAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);

    const [totalUsers, newUsers7d, balanceSum, depositsAgg, withdrawalsAgg,
      pendingPaypal, pendingCrypto, pendingWithdrawals, topGames, recentTransactions] = await Promise.all([
      User.countDocuments(),
      User.countDocuments({ createdAt: { $gte: sevenDaysAgo } }),
      User.aggregate([{ $group: { _id: null, total: { $sum: '$balance' } } }]),
      Transaction.aggregate([{ $match: { type: 'deposit', status: 'completed' } }, { $group: { _id: null, total: { $sum: '$amount' } } }]),
      Transaction.aggregate([{ $match: { type: 'withdrawal', status: 'completed' } }, { $group: { _id: null, total: { $sum: '$amount' } } }]),
      Transaction.countDocuments({ type: 'deposit', method: 'paypal', status: 'pending' }),
      Transaction.countDocuments({ type: 'deposit', method: { $in: ['crypto_btc','crypto_eth','crypto_sol'] }, status: 'pending' }),
      Transaction.countDocuments({ type: 'withdrawal', status: 'pending' }),
      Transaction.aggregate([
        { $match: { type: { $in: ['bet','win'] }, game: { $exists: true } } },
        { $group: { _id: '$game', totalBets: { $sum: '$amount' } } },
        { $sort: { totalBets: -1 } }, { $limit: 8 }
      ]),
      Transaction.find().populate('userId','email').sort({ createdAt: -1 }).limit(10)
    ]);

    res.json({
      totalUsers,
      newUsers7d,
      totalBalance: balanceSum[0]?.total || 0,
      totalDeposits: depositsAgg[0]?.total || 0,
      totalWithdrawals: withdrawalsAgg[0]?.total || 0,
      pendingPaypal,
      pendingCrypto,
      pendingWithdrawals,
      topGames,
      recentTransactions
    });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

// ─── SPA Fallback ─────────────────────────────────────────────────────────────
app.get('*', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log(`🎰 Casino lancé sur le port ${PORT}`));
