const express = require('express');
const app = express();

app.use(express.json());

// Log de requisições
app.use((req, res, next) => {
  console.log(`[REQ] ${req.method} ${req.originalUrl}`);
  if (req.body && Object.keys(req.body).length > 0) {
    console.log('      Body:', JSON.stringify(req.body));
  }
  next();
});

const users = new Map();

function handleLogin(req, res) {
  const { deviceId, country } = req.body || {};

  if (!deviceId) {
    return res.status(400).json({ error: 'deviceId obrigatório' });
  }

  if (!users.has(deviceId)) {
    const id = Math.floor(Math.random() * 100000) + 1;
    users.set(deviceId, {
      id,
      username: 'Player_' + deviceId.slice(0, 6),
      country: country || 'BR',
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

  const user = users.get(deviceId);
  console.log(`[LOGIN OK] ${user.username} (ID ${user.id})`);
  return res.json(user);
}

// Rota raiz (health check — útil para o host e para testar no navegador)
app.get('/', (req, res) => {
  res.json({
    status: 'online',
    service: 'StumbleNight Backend',
    version: '0.75'
  });
});

// Login (com e sem barra)
app.post('/user/login/', handleLogin);
app.post('/user/login', handleLogin);

// Fallback: responde 200 com JSON vazio para não derrubar o cliente
app.use((req, res) => {
  console.log(`[UNHANDLED] ${req.method} ${req.originalUrl}`);
  res.status(200).json({});
});

// ⚠️ Porta dinâmica exigida por Render/Railway/Koyeb
const PORT = process.env.PORT || 5000;
app.listen(PORT, '0.0.0.0', () => {
  console.log(`StumbleNight Backend rodando na porta ${PORT}`);
});
