# 🚀 CashBack Hub - Telegram Mini App

Telegram Mini App (WebApp) для кэшбэк-платформы.

## ⚡ Быстрый старт

### 1. Установка зависимостей
```bash
cd webapp
npm install
```

### 2. Создание бота
1. Напишите [@BotFather](https://t.me/BotFather) в Telegram
2. Отправьте `/newbot`
3. Скопируйте токен

### 3. Настройка
```bash
copy .env.example .env
```

Отредактируйте `.env`:
```env
BOT_TOKEN=ваш_токен_бота
MONGODB_URI=mongodb://localhost:27017/cashback_webapp
PORT=3001
WEBAPP_URL=http://localhost:3001
```

### 4. Запуск
```bash
npm start
```

Сервер запустится на http://localhost:3001

### 5. Настройка WebApp в BotFather
1. Напишите `/mybots` → выберите бота → Bot Settings → Menu Button
2. Или: `/setmenubutton` → укажите URL вашего сервера

## 📁 Структура

```
webapp/
├── index.html      # Главная страница
├── style.css       # Стили
├── app.js          # Frontend логика
├── server.js       # Express сервер + Telegram бот
├── package.json    # Зависимости
└── .env.example    # Пример конфигурации
```

## 🔧 API Endpoints

| Метод | Endpoint | Описание |
|-------|----------|----------|
| GET | `/api/user` | Данные пользователя |
| GET | `/api/listings` | Список заданий |
| GET | `/api/listings/:id` | Задание по ID |
| POST | `/api/tasks/start` | Взять задание |
| GET | `/api/tasks/my` | Мои задания |
| GET | `/api/transactions` | История транзакций |
| POST | `/api/withdraw` | Заявка на вывод |
| POST | `/api/become-seller` | Стать продавцом |

## 🌐 Деплой

Для работы Mini App нужен HTTPS. Варианты:

1. **ngrok** (для разработки):
   ```bash
   ngrok http 3001
   ```

2. **Vercel/Railway/Render** (бесплатно)

3. **VPS + nginx + Let's Encrypt**

## 💎 Особенности

- ✅ Интеграция с Telegram WebApp SDK
- ✅ Авторизация через Telegram
- ✅ Адаптивная тема Telegram
- ✅ Haptic Feedback
- ✅ Back Button handling
- ✅ Демо-данные для тестирования
