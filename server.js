const express = require('express');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const app = express();
const PORT = process.env.PORT || 3000;
const DB_FILE = path.join(__dirname, 'forkplay_data.json');
const SALT = 'ForkPlay_Server_Secret_2026';

app.use(express.json({ limit: '15mb' }));
app.use(express.static(path.join(__dirname, 'public')));

function hashSecret(str) {
  return crypto.createHash('sha256').update(SALT + String(str)).digest('hex');
}

const FOUNDER_NICK = 'форкинбатя☠';
const BANNED_WORDS = [
  'дурак', 'идиот', 'лох', 'сука', 'бля', 'хуй', 'пизд', 'ебат', 'мразь', 'чит', 'взлом', 'вирус', 'скам'
];

const DEFAULT_GAME_CODE = `<!DOCTYPE html>
<html lang="ru">
<head>
<meta charset="UTF-8">
<style>
  body { margin: 0; background: #120608; color: #fff; font-family: sans-serif; display: flex; flex-direction: column; align-items: center; justify-content: center; height: 100vh; overflow: hidden; user-select: none; }
  h1 { color: #ff3347; margin-bottom: 6px; }
  p { color: #bfa3a6; margin-top: 0; }
  canvas { border: 2px solid #d92638; background: #1c0a0d; border-radius: 8px; cursor: crosshair; }
</style>
</head>
<body>
  <h1>МЕСТО</h1>
  <p>Тестовая игра в песочнице ForkPlay. Кликай по красным целям! Счет: <span id="score">0</span></p>
  <canvas id="c" width="500" height="320"></canvas>
  <script>
    const canvas = document.getElementById('c');
    const ctx = canvas.getContext('2d');
    const scoreEl = document.getElementById('score');
    let score = 0;
    let target = { x: 250, y: 160, r: 24 };
    function move() {
      target.x = 40 + Math.random() * (canvas.width - 80);
      target.y = 40 + Math.random() * (canvas.height - 80);
    }
    canvas.addEventListener('mousedown', (e) => {
      const r = canvas.getBoundingClientRect();
      if (Math.hypot(e.clientX - r.left - target.x, e.clientY - r.top - target.y) <= target.r) {
        score++;
        scoreEl.textContent = score;
        move();
      }
    });
    function draw() {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.beginPath();
      ctx.arc(target.x, target.y, target.r, 0, Math.PI * 2);
      ctx.fillStyle = '#d92638';
      ctx.fill();
      ctx.lineWidth = 3;
      ctx.strokeStyle = '#ff8a96';
      ctx.stroke();
      requestAnimationFrame(draw);
    }
    draw();
  <\/script>
</body>
</html>`;

function loadDB() {
  if (fs.existsSync(DB_FILE)) {
    try {
      return JSON.parse(fs.readFileSync(DB_FILE, 'utf8'));
    } catch (e) {}
  }
  const initial = {
    founderPassHash: hashSecret('1234'),
    founderKeyHash: hashSecret('FORK-777'),
    users: {
      [FOUNDER_NICK]: {
        nick: FOUNDER_NICK,
        passHash: hashSecret('1234'),
        isAdmin: true,
        tokens: 5000,
        banned: false,
        streak: 1,
        lastClaimDate: null,
        publishedCount: 1,
        library: ['game_mesto']
      }
    },
    games: [
      {
        id: 'game_mesto',
        title: 'место',
        desc: 'Стартовая тестовая игра для проверки работы песочницы ForkPlay.',
        price: 0,
        author: FOUNDER_NICK,
        code: DEFAULT_GAME_CODE
      }
    ]
  };
  saveDB(initial);
  return initial;
}

function saveDB(data) {
  fs.writeFileSync(DB_FILE, JSON.stringify(data, null, 2), 'utf8');
}

let db = loadDB();

function containsBannedWords(text) {
  const lower = String(text || '').toLowerCase();
  return BANNED_WORDS.some(w => lower.includes(w));
}

function isFounderNick(nick) {
  return String(nick || '').toLowerCase().replace(/☠/g, '').trim() === 'форкинбатя';
}

function getTodayStr() {
  return new Date().toISOString().slice(0, 10);
}

function getYesterdayStr() {
  return new Date(Date.now() - 86400000).toISOString().slice(0, 10);
}

function authMiddleware(req, res, next) {
  const { nick, pass, secretKey } = req.body || {};
  if (!nick || !pass) return res.status(401).json({ ok: false, error: 'Требуется авторизация.' });

  const key = Object.keys(db.users).find(k => k.toLowerCase() === String(nick).trim().toLowerCase());
  if (!key) return res.status(401).json({ ok: false, error: 'Пользователь не найден.' });

  const user = db.users[key];
  if (user.banned) return res.status(403).json({ ok: false, error: 'Ваш аккаунт заблокирован.' });

  if (user.isAdmin) {
    if (hashSecret(pass) !== db.founderPassHash || hashSecret(secretKey || '') !== db.founderKeyHash) {
      return res.status(403).json({ ok: false, error: 'Ошибка двойной защиты Основателя.' });
    }
  } else {
    if (user.passHash !== hashSecret(pass)) {
      return res.status(401).json({ ok: false, error: 'Неверный пароль.' });
    }
  }

  req.user = user;
  next();
}

app.post('/api/register', (req, res) => {
  const nick = String(req.body.nick || '').trim();
  const pass = String(req.body.pass || '').trim();

  if (nick.length < 2 || pass.length < 3) {
    return res.json({ ok: false, error: 'Ник от 2 символов, пароль от 3 символов.' });
  }
  if (isFounderNick(nick)) {
    return res.json({ ok: false, error: 'Ник «форкинбатя☠» закреплен за создателем платформы.' });
  }
  if (containsBannedWords(nick)) {
    return res.json({ ok: false, error: 'Никнейм содержит запрещенные слова.' });
  }
  const exists = Object.keys(db.users).find(k => k.toLowerCase() === nick.toLowerCase());
  if (exists) {
    return res.json({ ok: false, error: `Никнейм «${exists}» уже занят! Выберите другой.` });
  }

  db.users[nick] = {
    nick,
    passHash: hashSecret(pass),
    isAdmin: false,
    tokens: 0,
    banned: false,
    streak: 0,
    lastClaimDate: null,
    publishedCount: 0,
    library: []
  };
  saveDB(db);
  res.json({ ok: true });
});

app.post('/api/login', (req, res) => {
  const nick = String(req.body.nick || '').trim();
  const pass = String(req.body.pass || '').trim();
  const secretKey = String(req.body.secretKey || '').trim();

  if (isFounderNick(nick)) {
    if (hashSecret(pass) !== db.founderPassHash) {
      return res.json({ ok: false, error: 'Неверный пароль Основателя.' });
    }
    if (!secretKey) {
      return res.json({ ok: false, require2fa: true });
    }
    if (hashSecret(secretKey) !== db.founderKeyHash) {
      return res.json({ ok: false, require2fa: true, error: 'Неверный секретный мастер-ключ!' });
    }
    const founder = db.users[FOUNDER_NICK];
    return res.json({
      ok: true,
      user: {
        nick: founder.nick,
        isAdmin: true,
        tokens: founder.tokens,
        streak: founder.streak,
        lastClaimDate: founder.lastClaimDate,
        library: founder.library
      },
      games: db.games
    });
  }

  const key = Object.keys(db.users).find(k => k.toLowerCase() === nick.toLowerCase());
  if (!key) return res.json({ ok: false, error: 'Аккаунт не найден.' });

  const user = db.users[key];
  if (user.passHash !== hashSecret(pass)) {
    return res.json({ ok: false, error: 'Неверный пароль.' });
  }
  if (user.banned) {
    return res.json({ ok: false, error: 'Ваш аккаунт заблокирован создателем ForkPlay.' });
  }

  res.json({
    ok: true,
    user: {
      nick: user.nick,
      isAdmin: false,
      tokens: user.tokens,
      streak: user.streak,
      lastClaimDate: user.lastClaimDate,
      library: user.library
    },
    games: db.games
  });
});

app.post('/api/state', authMiddleware, (req, res) => {
  const u = req.user;
  res.json({
    ok: true,
    user: {
      nick: u.nick,
      isAdmin: u.isAdmin,
      tokens: u.tokens,
      streak: u.streak,
      lastClaimDate: u.lastClaimDate,
      library: u.library
    },
    games: db.games
  });
});

app.post('/api/claim-daily', authMiddleware, (req, res) => {
  const u = req.user;
  const today = getTodayStr();
  if (u.lastClaimDate === today) {
    return res.json({ ok: false, error: 'Сегодня награда уже получена!' });
  }

  if (u.lastClaimDate === getYesterdayStr()) {
    u.streak += 1;
  } else {
    u.streak = 1;
  }

  let gained = 49;
  if (u.streak >= 7) {
    gained += 100;
    u.streak = 0;
  }

  u.tokens += gained;
  u.lastClaimDate = today;
  saveDB(db);
  res.json({ ok: true, gained });
});

app.post('/api/publish', authMiddleware, (req, res) => {
  const u = req.user;
  const title = String(req.body.title || '').trim();
  const desc = String(req.body.desc || '').trim();
  const price = Math.floor(Number(req.body.price));
  const fileName = String(req.body.fileName || '').toLowerCase();
  const code = String(req.body.code || '');

  if (!title || !desc || !code) {
    return res.json({ ok: false, error: 'Заполните все поля и выберите файл игры.' });
  }
  if (!fileName.endsWith('.html') && !fileName.endsWith('.htm')) {
    return res.json({ ok: false, error: 'Недопустимый формат файла! Разрешены только .html и .htm.' });
  }
  if (containsBannedWords(title) || containsBannedWords(desc)) {
    return res.json({ ok: false, error: 'Обнаружены запрещенные слова!' });
  }
  if (isNaN(price) || price < 0 || price > 20000) {
    return res.json({ ok: false, error: 'Цена должна быть от 0 до 20 000 токенов.' });
  }

  const newGame = {
    id: 'game_' + Date.now(),
    title,
    desc,
    price,
    author: u.nick,
    code
  };

  db.games.unshift(newGame);
  u.library.push(newGame.id);

  let bonus = 0;
  if (u.publishedCount === 0) {
    bonus = 200;
    u.tokens += 200;
  }
  u.publishedCount += 1;
  saveDB(db);

  res.json({ ok: true, bonus });
});

app.post('/api/buy', authMiddleware, (req, res) => {
  const u = req.user;
  const game = db.games.find(g => g.id === req.body.gameId);
  if (!game) return res.json({ ok: false, error: 'Игра не найдена.' });
  if (u.library.includes(game.id)) return res.json({ ok: false, error: 'Игра уже в библиотеке.' });
  if (u.tokens < game.price) return res.json({ ok: false, error: 'Недостаточно токенов!' });

  u.tokens -= game.price;
  u.library.push(game.id);

  if (db.users[game.author] && game.author !== u.nick) {
    db.users[game.author].tokens += game.price;
  }
  saveDB(db);
  res.json({ ok: true });
});

app.post('/api/admin/users', authMiddleware, (req, res) => {
  if (!req.user.isAdmin) return res.status(403).json({ ok: false });
  const list = Object.values(db.users).map(u => ({
    nick: u.nick,
    isAdmin: u.isAdmin,
    tokens: u.tokens,
    banned: u.banned,
    streak: u.streak
  }));
  res.json({ ok: true, users: list });
});

app.post('/api/admin/give-tokens', authMiddleware, (req, res) => {
  if (!req.user.isAdmin) return res.status(403).json({ ok: false });
  const target = db.users[req.body.targetNick];
  const amount = Math.floor(Number(req.body.amount));
  if (!target || isNaN(amount)) return res.json({ ok: false });

  target.tokens = Math.max(0, target.tokens + amount);
  saveDB(db);
  res.json({ ok: true });
});

app.post('/api/admin/toggle-ban', authMiddleware, (req, res) => {
  if (!req.user.isAdmin) return res.status(403).json({ ok: false });
  const target = db.users[req.body.targetNick];
  if (!target || target.isAdmin) return res.json({ ok: false });

  target.banned = !target.banned;
  saveDB(db);
  res.json({ ok: true });
});

app.post('/api/admin/delete-game', authMiddleware, (req, res) => {
  if (!req.user.isAdmin) return res.status(403).json({ ok: false });
  const gameId = req.body.gameId;
  db.games = db.games.filter(g => g.id !== gameId);
  Object.values(db.users).forEach(u => {
    u.library = u.library.filter(id => id !== gameId);
  });
  saveDB(db);
  res.json({ ok: true });
});

app.post('/api/admin/security', authMiddleware, (req, res) => {
  if (!req.user.isAdmin) return res.status(403).json({ ok: false });
  const newPass = String(req.body.newPass || '').trim();
  const newKey = String(req.body.newKey || '').trim();
  if (!newPass || !newKey) return res.json({ ok: false, error: 'Заполните оба поля.' });

  db.founderPassHash = hashSecret(newPass);
  db.founderKeyHash = hashSecret(newKey);
  db.users[FOUNDER_NICK].passHash = db.founderPassHash;
  saveDB(db);
  res.json({ ok: true });
});

app.listen(PORT, () => {
  console.log(`ForkPlay Server running on port ${PORT}`);
});
