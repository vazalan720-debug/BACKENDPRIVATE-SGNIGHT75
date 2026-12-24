require('dotenv').config();
const express = require('express');
const mongoose = require('mongoose');
const cors = require('cors');

const app = express();
app.use(cors());
app.use(express.json());

// Conexão segura usando variável de ambiente
const MONGO_URI = process.env.MONGODB_URI;
if (MONGO_URI) {
  mongoose.connect(MONGO_URI)
    .then(() => console.log('Conectado ao MongoDB'))
    .catch(err => console.error('Erro ao conectar no MongoDB:', err));
}

// Modelo simples de jogador
const PlayerSchema = new mongoose.Schema({
  deviceId: { type: String, required: true, unique: true },
  username: { type: String, default: 'Jogador' },
  coins: { type: Number, default: 100 },
  crowns: { type: Number, default: 0 },
  createdAt: { type: Date, default: Date.now }
});

const Player = mongoose.model('Player', PlayerSchema);

// Rota de status (útil para testar se o servidor está online)
app.get('/', (req, res) => {
  res.json({ status: 'online', version: '1.0.0' });
});

// Rota básica de login/cadastro do jogo
app.post('/api/login', async (req, res) => {
  try {
    const { deviceId, username } = req.body;
    if (!deviceId) {
      return res.status(400).json({ error: 'deviceId é obrigatório' });
    }

    let player = await Player.findOne({ deviceId });
    if (!player) {
      player = await Player.create({
        deviceId,
        username: username || `Player_${Math.floor(Math.random() * 10000)}`
      });
    }

    res.json({
      ok: true,
      player: {
        id: player._id,
        username: player.username,
        coins: player.coins,
        crowns: player.crowns
      }
    });
  } catch (err) {
    res.status(500).json({ error: 'Erro interno no servidor' });
  }
});

// A hospedagem define a variável PORT automaticamente
const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
  console.log(`Servidor rodando na porta ${PORT}`);
});
