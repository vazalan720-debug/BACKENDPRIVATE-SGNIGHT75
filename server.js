const express = require('express');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

// Tenta carregar .env (se não tiver dotenv instalado, não quebra)
try {
  require('dotenv').config();
} catch (e) {
  console.log('[AVISO] dotenv não instalado. Usando variáveis de ambiente do sistema.');
}

const app = express();
app.use(express.json({ limit: '5mb' }));

// Log de todas as requisições
app.use((req, res, next) => {
  console.log(`[REQ] ${req.method} ${req.originalUrl}`);
  if (req.body && Object.keys(req.body).length > 0) {
    console.log('      Body:', JSON.stringify(req.body));
  }
  next();
});

// Configurações do .env
const PORT = process.env.PORT || 5000;
const MONGO_URI = process.env.MONGO_URI || process.env.mongoUri || '';
const LOGIN_SALT = process.env.LOGIN_SALT || process.env.LoginSalt || 'StumbleNightSalt075';

// Carrega shared.json se existir na pasta do backend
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

// Fallback em memória caso Mongo não esteja configurado/disponível
const memoryUsers = new Map();

// MongoDB opcional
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
    console.log('[MONGO] Mongoose não instalado ou falhou. Usando memória:', err.message);
  }
} else {
  console.log('[MONGO] MONGO_URI não definida no .env — usando armazenamento em memória.');
}

// Gera ID numérico determinístico/aleatório seguro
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

// Login — AGORA RETORNA O FORMATO ESPERADO PELO JOGO: { User, RewardHash }
async function handleLogin(req, res) {
  try {
    const { deviceId, country, hash } = req.body || {};

    if (!deviceId) {
      return res.status(400).json({ error: 'deviceId obrigatório' });
    }

    const user = await getOrCreateUser(deviceId, country);
    console.log(`[LOGIN OK] ${user.username} (ID ${user.id}) | country=${user.country} | hashRecebido=${hash ? 'sim' : 'nao'}`);

    // Estrutura de resposta compatível com o cliente do Stumble Guys
    const userPayload = {
      Id: user.id,
      Username: user.username,
      Country: user.country,
      Trophys: user.trophys ?? 1000,
      Crowns: user.crowns ?? 10,
      Experience: user.experience ?? 500,
      Gems: user.gems ?? 50000,
      Coins: user.coins ?? 500000,
      Banned: !!user.banned,
      Level: user.level ?? 10,
      SkillRating: user.skillRating ?? 1000
    };

    return res.json({
      User: userPayload,
      RewardHash: crypto.createHash('sha256').update(deviceId + LOGIN_SALT).digest('hex')
    });

  } catch (err) {
    console.error('[LOGIN ERRO]', err);
    return res.status(500).json({ error: 'Erro interno no login' });
  }
}

app.post('/user/login/', handleLogin);
app.post('/user/login', handleLogin);

// Shared Data — o cliente costuma chamar /shared/:version/:type
app.get('/shared/:version/:type', (req, res) => {
  console.log(`[SHARED] Enviando shared para ${req.originalUrl}`);
  res.json(sharedData);
});

// Mantém as outras rotas de shared para compatibilidade
app.get('/shared.json', (req, res) => res.json(sharedData));
app.get('/shared', (req, res) => res.json(sharedData));

// Configurações de usuário / cliente (evita travar na tela de login)
app.get('/user/configuration', (req, res) => res.json({}));
app.get('/user/configuration/*', (req, res) => res.json({}));
app.post('/user/configuration', (req, res) => res.json({}));
app.get('/configuration', (req, res) => res.json({}));
app.get('/config', (req, res) => res.json({}));

// Health check (raiz)
app.get('/', (req, res) => {
  res.json({
    status: 'online',
    service: 'StumbleNight Backend',
    version: '0.75',
    mongo: useMongo,
    sharedLoaded: Object.keys(sharedData).length > 0
  });
});

// Fallback para outros endpoints não implementados ainda
app.use((req, res) => {
  console.log(`[UNHANDLED] ${req.method} ${req.originalUrl}`);
  res.status(200).json({});
});

app.listen(PORT, '0.0.0.0', () => {
  console.log(`StumbleNight Backend rodando na porta ${PORT}`);
});
