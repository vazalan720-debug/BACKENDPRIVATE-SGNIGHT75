const express = require('express');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

let jwt = null;
try {
  jwt = require('jsonwebtoken');
} catch (e) {
  console.log('[AVISO] jsonwebtoken não instalado. Rode: npm install jsonwebtoken');
}

try { require('dotenv').config(); } catch (e) {
  console.log('[AVISO] dotenv não instalado.');
}

const app = express();
app.use(express.json({ limit: '5mb' }));

// Normaliza barras duplas (ex: //user/login/ -> /user/login/)
app.use((req, res, next) => {
  if (req.url.includes('//')) {
    req.url = req.url.replace(/\/+/g, '/');
  }
  next();
});

// Log de todas as requisições
app.use((req, res, next) => {
  console.log(`[REQ] ${req.method} ${req.originalUrl}`);
  if (req.body && Object.keys(req.body).length > 0) {
    console.log('      Body:', JSON.stringify(req.body));
  }
  next();
});

const PORT = process.env.PORT || 8080;
const MONGO_URI = process.env.MONGO_URI || process.env.mongoUri || '';
const LOGIN_SALT = process.env.LOGIN_SALT || process.env.LoginSalt || 'StumbleNightSalt075';
const PHOTON_SECRET = process.env.PHOTON_SECRET || 'StumbleNightPhotonSecret075';

// Carrega shared.json se existir
let sharedData = {};
const sharedPath = path.join(__dirname, 'shared.json');
if (fs.existsSync(sharedPath)) {
  try {
    sharedData = JSON.parse(fs.readFileSync(sharedPath, 'utf8'));
    console.log(`[SHARED] shared.json carregado (${Object.keys(sharedData).length} chaves).`);
  } catch (err) {
    console.error('[SHARED] Erro ao ler shared.json:', err.message);
  }
} else {
  console.log('[AVISO] shared.json não encontrado. Usando sharedData vazio.');
}

const memoryUsers = new Map();
let UserModel = null;
let useMongo = false;

if (MONGO_URI) {
  try {
    const mongoose = require('mongoose');
    mongoose.connect(MONGO_URI)
      .then(() => console.log('[MONGO] Conectado com sucesso.'))
      .catch(err => console.error('[MONGO] Erro ao conectar:', err.message));

    const userSchema = new mongoose.Schema({
      deviceId: { type: String, unique: true, required: true },
      id: { type: Number, required: true },
      username: String,
      country: { type: String, default: 'BR' },
      trophys: { type: Number, default: 1000 },
      crowns: { type: Number, default: 10 },
      experience: { type: Number, default: 500 },
      gems: { type: Number, default: 50000 },
      coins: { type: Number, default: 500000 },
      banned: { type: Boolean, default: false },
      level: { type: Number, default: 10 },
      skillRating: { type: Number, default: 1000 }
    }, { collection: 'users' });

    UserModel = mongoose.models.User || mongoose.model('User', userSchema);
    useMongo = true;
  } catch (err) {
    console.log('[MONGO] Falhou, usando memória:', err.message);
  }
} else {
  console.log('[MONGO] MONGO_URI ausente — usando memória.');
}

function generateUserId(deviceId) {
  const hash = crypto.createHash('sha256').update(deviceId + LOGIN_SALT).digest();
  return (hash.readUInt32BE(0) % 900000) + 10000;
}

async function getOrCreateUser(deviceId, country) {
  const cleanCountry = country || 'BR';

  if (useMongo && UserModel) {
    let user = await UserModel.findOne({ deviceId });
    if (!user) {
      user = await UserModel.create({
        deviceId,
        id: generateUserId(deviceId),
        username: 'Player_' + deviceId.slice(0, 6),
        country: cleanCountry
      });
    }
    return user.toObject();
  } else {
    if (!memoryUsers.has(deviceId)) {
      memoryUsers.set(deviceId, {
        deviceId,
        id: generateUserId(deviceId),
        username: 'Player_' + deviceId.slice(0, 6),
        country: cleanCountry,
        trophys: 1000,
        crowns: 10,
        experience: 500,
        gems: 50000,
        coins: 500000,
        banned: false,
        level: 10,
        skillRating: 1000
      });
    }
    return memoryUsers.get(deviceId);
  }
}

function makePhotonJwt(user) {
  if (!jwt) return 'no-jwt-lib';
  return jwt.sign(
    { sub: String(user.id), username: user.username, userId: user.id },
    PHOTON_SECRET,
    { expiresIn: '24h' }
  );
}

async function handleLogin(req, res) {
  try {
    const { deviceId, country, hash } = req.body || {};

    if (!deviceId) {
      return res.status(400).json({ error: 'deviceId obrigatório' });
    }

    const user = await getOrCreateUser(deviceId, country);
    console.log(`[LOGIN OK] ${user.username} (ID ${user.id}) | country=${user.country} | hash=${hash ? 'sim' : 'nao'}`);

    const gems = user.gems ?? 50000;
    const coins = user.coins ?? 500000;
    const balances = [
      { Name: 'gems', Amount: gems, name: 'gems', amount: gems },
      { Name: 'coins', Amount: coins, name: 'coins', amount: coins }
    ];

    const rewardHash = crypto.createHash('sha256').update(deviceId + LOGIN_SALT).digest('hex');
    const photonJwt = makePhotonJwt(user);

    const userObj = {
      Id: user.id,
      Username: user.username,
      Country: user.country,
      Trophys: user.trophys ?? 1000,
      Crowns: user.crowns ?? 10,
      Experience: user.experience ?? 500,
      Gems: gems,
      Coins: coins,
      Banned: !!user.banned,
      Level: user.level ?? 10,
      SkillRating: user.skillRating ?? 1000,
      Balances: balances,
      balances: balances
    };

    return res.json({
      // Raiz minúscula (Core.cs do mod)
      id: user.id,
      username: user.username,
      country: user.country,
      trophys: user.trophys ?? 1000,
      crowns: user.crowns ?? 10,
      experience: user.experience ?? 500,
      gems: gems,
      coins: coins,
      banned: !!user.banned,
      level: user.level ?? 10,
      skillRating: user.skillRating ?? 1000,
      Balances: balances,
      balances: balances,

      // Objeto User aninhado
      User: userObj,
      user: userObj,

      // Tokens e hashes
      RewardHash: rewardHash,
      rewardHash: rewardHash,
      photonJwt: photonJwt,
      PhotonJwt: photonJwt,
      photonToken: photonJwt,
      PhotonToken: photonJwt,
      token: photonJwt
    });
  } catch (err) {
    console.error('[LOGIN ERRO]', err);
    return res.status(500).json({ error: 'Erro interno no login' });
  }
}

app.post('/user/login/', handleLogin);
app.post('/user/login', handleLogin);

// Photon auth
app.post('/photon/auth', (req, res) => {
  try {
    const authHeader = req.headers.authorization || '';
    if (!authHeader) return res.status(401).json({ error: 'Token ausente' });
    const token = authHeader.replace('Bearer ', '');
    if (jwt) {
      const decoded = jwt.verify(token, PHOTON_SECRET);
      console.log(`[PHOTON AUTH] ${decoded.username}`);
      return res.json({ success: true, userId: decoded.sub });
    }
    return res.json({ success: true });
  } catch (err) {
    return res.status(401).json({ error: 'Token inválido' });
  }
});
app.post('/photon/auth/', (req, res) => res.json({ success: true }));

// Shared
app.get('/shared/:version/:type', (req, res) => {
  console.log(`[SHARED] ${req.originalUrl}`);
  res.json(sharedData);
});
app.get('/shared/*', (req, res) => {
  console.log(`[SHARED] ${req.originalUrl}`);
  res.json(sharedData);
});
app.get('/shared.json', (req, res) => res.json(sharedData));
app.get('/shared', (req, res) => res.json(sharedData));

// Bots / Servers / Matchmaking básicos (evita erro no cliente)
app.get('/bots', (req, res) => res.json([]));
app.post('/bots', (req, res) => res.json([]));
app.get('/servers', (req, res) => res.json([]));
app.get('/matchmaking/*', (req, res) => res.json({}));
app.post('/matchmaking/*', (req, res) => res.json({}));

// Configurações
app.get('/user/configuration', (req, res) => res.json({}));
app.get('/user/configuration/*', (req, res) => res.json({}));
app.post('/user/configuration', (req, res) => res.json({}));
app.get('/configuration', (req, res) => res.json({}));
app.get('/config', (req, res) => res.json({}));

// Health check
app.get('/', (req, res) => {
  res.json({
    status: 'online',
    service: 'StumbleNight Backend',
    version: '0.75',
    mongo: useMongo,
    sharedLoaded: Object.keys(sharedData).length > 0
  });
});

// Fallback
app.use((req, res) => {
  console.log(`[UNHANDLED] ${req.method} ${req.originalUrl}`);
  res.status(200).json({});
});

app.listen(PORT, '0.0.0.0', () => {
  console.log(`StumbleNight Backend rodando na porta ${PORT}`);
});
