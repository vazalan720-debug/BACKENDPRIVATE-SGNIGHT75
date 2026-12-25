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

// Normaliza barras duplas
app.use((req, res, next) => {
  if (req.url.includes('//')) req.url = req.url.replace(/\/+/g, '/');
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
const PUBLIC_URL = process.env.PUBLIC_URL || 'https://backendprivate-sgnight75-production.up.railway.app';

function defaultShared() {
  return {
    Version: '0.75',
    SharedVersion: '0.75',
    Skins: [],
    Colors: [],
    Emotes: [],
    Animations: [],
    Footsteps: [],
    VictoryAnimations: [],
    DefeatAnimations: [],
    Splashes: [],
    Banners: [],
    Badges: [],
    Rarities: [],
    Bundles: [],
    Offers: [],
    Shop: [],
    Events: [],
    Missions: [],
    Abilities: [],
    GameModes: [],
    Maps: [],
    StumblePass: {},
    Ranked: {},
    Tournaments: []
  };
}

let sharedData = defaultShared();
const sharedPath = path.join(__dirname, 'shared.json');

if (fs.existsSync(sharedPath)) {
  try {
    const raw = fs.readFileSync(sharedPath, 'utf8').trim();
    if (raw.length > 0) {
      const parsed = JSON.parse(raw);
      if (parsed && Object.keys(parsed).length > 0) {
        sharedData = parsed;
        console.log(`[SHARED] shared.json carregado (${Object.keys(sharedData).length} chaves).`);
      } else {
        console.log('[AVISO] shared.json está vazio ({}). Usando fallback padrão.');
      }
    } else {
      console.log('[AVISO] shared.json está vazio. Usando fallback padrão.');
    }
  } catch (err) {
    console.error('[SHARED] Erro ao ler shared.json (usando fallback):', err.message);
  }
} else {
  console.log('[AVISO] shared.json não encontrado. Usando fallback padrão.');
}

const memoryUsers = new Map();
const equippedCosmeticsByUser = new Map();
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
  const hash = crypto.createHash('sha256').update(String(deviceId) + LOGIN_SALT).digest();
  return (hash.readUInt32BE(0) % 900000) + 10000;
}

function defaultEquipped() {
  return {
    Skin: 'SKIN1',
    Color: 'COLOR1',
    Animation: 'animation1',
    Footsteps: 'footsteps_smoke',
    Emote1: 'emote_cry',
    Emote2: 'emote_hi',
    Emote3: 'emote_gg',
    Emote4: 'emote_haha',
    ActionEmote1: null,
    ActionEmote2: null,
    ActionEmote3: null,
    ActionEmote4: null
  };
}

function getEquipped(deviceId, userId) {
  const key = String(deviceId || userId);
  if (!equippedCosmeticsByUser.has(key)) {
    equippedCosmeticsByUser.set(key, defaultEquipped());
  }
  return equippedCosmeticsByUser.get(key);
}

async function getOrCreateUser(deviceId, country, nativeId) {
  const cleanCountry = country || 'BR';
  const numNativeId = nativeId ? Number(nativeId) : null;

  if (useMongo && UserModel) {
    let query = { deviceId };
    if (numNativeId && !Number.isNaN(numNativeId)) {
      query = { $or: [{ deviceId }, { id: numNativeId }] };
    }
    let user = await UserModel.findOne(query);
    if (!user) {
      user = await UserModel.create({
        deviceId,
        id: (numNativeId && !Number.isNaN(numNativeId)) ? numNativeId : generateUserId(deviceId),
        username: 'Player_' + String(deviceId).slice(0, 6),
        country: cleanCountry
      });
    }
    return user.toObject();
  } else {
    let found = null;
    for (const u of memoryUsers.values()) {
      if (u.deviceId === deviceId || (numNativeId && u.id === numNativeId)) {
        found = u;
        break;
      }
    }
    if (!found) {
      found = {
        deviceId,
        id: (numNativeId && !Number.isNaN(numNativeId)) ? numNativeId : generateUserId(deviceId),
        username: 'Player_' + String(deviceId).slice(0, 6),
        country: cleanCountry,
        trophys: 1000,
        crowns: 10,
        experience: 500,
        gems: 50000,
        coins: 500000,
        banned: false,
        level: 10,
        skillRating: 1000
      };
      memoryUsers.set(deviceId, found);
    }
    return found;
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

function buildBalances(user) {
  const gems = user.gems ?? 50000;
  const coins = user.coins ?? 500000;
  return [
    { Name: 'gems', Amount: gems, name: 'gems', amount: gems },
    { Name: 'coins', Amount: coins, name: 'coins', amount: coins },
    { Name: 'shards', Amount: 0, name: 'shards', amount: 0 },
    { Name: 'tokens', Amount: 0, name: 'tokens', amount: 0 }
  ];
}

async function handleLogin(req, res) {
  try {
    const body = req.body || {};

    const deviceId =
      body.deviceId ||
      body.DeviceId ||
      body.StumbleId ||
      body.StumbleID ||
      body.ScopelyId ||
      body.scopelyId;

    const country = body.country || body.Country || 'BR';
    const nativeId = body.Id || body.id;
    const hash = body.hash || body.Hash;

    if (!deviceId) {
      console.log('[LOGIN 400] deviceId/DeviceId ausente:', JSON.stringify(body));
      return res.status(400).json({ error: 'deviceId obrigatório' });
    }

    const user = await getOrCreateUser(deviceId, country, nativeId);
    console.log(`[LOGIN OK] ${user.username} (ID ${user.id}) | deviceId=${deviceId} | country=${user.country} | hash=${hash ? 'sim' : 'nao'}`);

    const gems = user.gems ?? 50000;
    const coins = user.coins ?? 500000;
    const balances = buildBalances(user);
    const equipped = getEquipped(deviceId, user.id);

    const rewardHash = crypto.createHash('sha256').update(String(deviceId) + LOGIN_SALT).digest('hex');
    const photonJwt = makePhotonJwt(user);
    const sharedHash = crypto.createHash('sha256').update(JSON.stringify(sharedData)).digest('hex');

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
      balances: balances,
      AvatarId: 0,
      BannerId: 0,
      BadgeId: 0,
      EmoteId: 0,
      VictoryAnimationId: 0,
      DefeatAnimationId: 0,
      FootstepId: 0,
      SplashId: 0,
      StumblePass: {},
      Ranked: {},
      PhotonToken: photonJwt,
      PhotonJwt: photonJwt,
      photonJwt: photonJwt,
      EquippedCosmetics: equipped,
      equippedCosmetics: equipped,
      Skin: equipped.Skin,
      Color: equipped.Color,
      Animation: equipped.Animation,
      Footsteps: equipped.Footsteps,
      Emote1: equipped.Emote1,
      Emote2: equipped.Emote2,
      Emote3: equipped.Emote3,
      Emote4: equipped.Emote4,
      ActionEmote1: equipped.ActionEmote1,
      ActionEmote2: equipped.ActionEmote2,
      ActionEmote3: equipped.ActionEmote3,
      ActionEmote4: equipped.ActionEmote4
    };

    return res.json({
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

      User: userObj,
      user: userObj,

      RewardHash: rewardHash,
      rewardHash: rewardHash,
      SharedHash: sharedHash,
      sharedHash: sharedHash,
      ServerTime: Math.floor(Date.now() / 1000),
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

// Cosméticos equipados
app.put('/user-equipped-cosmetics/update', (req, res) => {
  const body = req.body || {};
  const key = String(body.DeviceId || body.deviceId || body.UserId || body.Id || 'default');
  const current = getEquipped(key, body.Id);
  const updated = {
    Skin: body.Skin ?? current.Skin,
    Color: body.Color ?? current.Color,
    Animation: body.Animation ?? current.Animation,
    Footsteps: body.Footsteps ?? current.Footsteps,
    Emote1: body.Emote1 ?? current.Emote1,
    Emote2: body.Emote2 ?? current.Emote2,
    Emote3: body.Emote3 ?? current.Emote3,
    Emote4: body.Emote4 ?? current.Emote4,
    ActionEmote1: body.ActionEmote1 ?? current.ActionEmote1,
    ActionEmote2: body.ActionEmote2 ?? current.ActionEmote2,
    ActionEmote3: body.ActionEmote3 ?? current.ActionEmote3,
    ActionEmote4: body.ActionEmote4 ?? current.ActionEmote4
  };
  equippedCosmeticsByUser.set(key, updated);
  console.log('[EQUIPPED UPDATE]', JSON.stringify(updated));
  return res.json({ ...updated, success: true });
});

app.get('/user-equipped-cosmetics', (req, res) => {
  const key = String(req.query.deviceId || req.query.DeviceId || req.query.userId || req.query.Id || 'default');
  return res.json(getEquipped(key));
});
app.get('/user-equipped-cosmetics/*', (req, res) => {
  return res.json(defaultEquipped());
});

// Photon
app.post('/photon/auth', (req, res) => {
  try {
    const authHeader = req.headers.authorization || '';
    if (!authHeader) return res.json({ success: true });
    const token = authHeader.replace('Bearer ', '');
    if (jwt) {
      const decoded = jwt.verify(token, PHOTON_SECRET);
      console.log(`[PHOTON AUTH] ${decoded.username}`);
      return res.json({
        success: true,
        UserId: decoded.sub,
        userId: decoded.sub,
        Username: decoded.username,
        username: decoded.username,
        PhotonUserId: decoded.sub
      });
    }
    return res.json({ success: true });
  } catch (err) {
    console.log('[PHOTON AUTH] Token inválido, retornando sucesso básico.');
    return res.json({ success: true });
  }
});
app.post('/photon/auth/', (req, res) => res.json({ success: true }));

app.get('/photon/get', (req, res) => {
  console.log(`[PHOTON GET] ${req.originalUrl}`);
  res.json({
    AppId: '00000000-0000-0000-0000-000000000000',
    appId: '00000000-0000-0000-0000-000000000000',
    PhotonAppId: '00000000-0000-0000-0000-000000000000',
    VoiceAppId: '00000000-0000-0000-0000-000000000000',
    FixedRegion: 'br',
    Region: 'br'
  });
});
app.get('/photon/get/*', (req, res) => {
  res.json({
    AppId: '00000000-0000-0000-0000-000000000000',
    appId: '00000000-0000-0000-0000-000000000000',
    PhotonAppId: '00000000-0000-0000-0000-000000000000'
  });
});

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

// Bots / Servers / Matchmaking
app.get('/bots', (req, res) => res.json([]));
app.post('/bots', (req, res) => res.json([]));
app.get('/servers', (req, res) => res.json([]));
app.get('/regions', (req, res) => res.json([{ Region: 'br', Name: 'Brazil', Ping: 20 }]));
app.get('/matchmaking/*', (req, res) => res.json({}));
app.post('/matchmaking/*', (req, res) => res.json({}));

// Configurações / perfil / lobby
app.get('/user/config', (req, res) => {
  res.json({
    Version: '0.75',
    Maintenance: false,
    ForceUpdate: false,
    MatchmakerHost: PUBLIC_URL,
    LocalizationHost: PUBLIC_URL,
    Features: {},
    Flags: {},
    Config: {}
  });
});
app.get('/user/config/*', (req, res) => res.json({}));
app.post('/user/config', (req, res) => res.json({}));
app.get('/user/configuration', (req, res) => res.json({}));
app.get('/user/configuration/*', (req, res) => res.json({}));
app.post('/user/configuration', (req, res) => res.json({}));
app.get('/configuration', (req, res) => res.json({}));
app.get('/config', (req, res) => res.json({}));

app.get('/user/profile', (req, res) => res.json({}));
app.get('/user/profile/*', (req, res) => res.json({}));
app.get('/profile', (req, res) => res.json({}));
app.get('/user/inventory', (req, res) => res.json({ Items: [], Skins: [], Emotes: [], Colors: [] }));
app.get('/user/inventory/*', (req, res) => res.json({ Items: [], Skins: [], Emotes: [], Colors: [] }));
app.get('/inventory', (req, res) => res.json({ Items: [], Skins: [], Emotes: [], Colors: [] }));
app.get('/offers', (req, res) => res.json([]));
app.get('/shop', (req, res) => res.json([]));
app.get('/events', (req, res) => res.json([]));
app.get('/missions', (req, res) => res.json([]));
app.get('/battlepass', (req, res) => res.json({}));
app.get('/battle-pass', (req, res) => res.json({}));
app.get('/ranked', (req, res) => res.json({}));
app.get('/friends', (req, res) => res.json([]));
app.get('/friends/*', (req, res) => res.json([]));
app.get('/notifications', (req, res) => res.json([]));
app.get('/notifications/*', (req, res) => res.json([]));
app.get('/tutorial', (req, res) => res.json({ Completed: true }));
app.post('/user/update', (req, res) => res.json({ success: true }));
app.post('/user/refresh', (req, res) => res.json({ success: true }));
app.get('/user/refresh', (req, res) => res.json({ success: true }));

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
