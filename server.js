/**
 * CashBack Hub - Production Server
 * Telegram Mini App для кэшбэк-платформы
 */

require('dotenv').config();
const express = require('express');
const cors = require('cors');
const mongoose = require('mongoose');
const crypto = require('crypto');
const path = require('path');
const { Telegraf, Markup } = require('telegraf');

const app = express();
const PORT = process.env.PORT || 3001;

// ========== MIDDLEWARE ==========
app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname)));

// ========== MONGODB ==========
mongoose.connect(process.env.MONGODB_URI)
    .then(() => console.log('✅ MongoDB подключена'))
    .catch(err => console.error('❌ MongoDB ошибка:', err));

// ========== SCHEMAS ==========

// Пользователь
const userSchema = new mongoose.Schema({
    telegramId: { type: Number, required: true, unique: true },
    username: String,
    firstName: String,
    lastName: String,
    photoUrl: String,
    type: { type: String, enum: ['user', 'seller'], default: 'user' },
    balance: { type: Number, default: 0 },
    frozenBalance: { type: Number, default: 0 },
    totalEarned: { type: Number, default: 0 },
    totalWithdrawn: { type: Number, default: 0 },
    completedTasks: { type: Number, default: 0 },
    pendingTasks: { type: Number, default: 0 },
    level: { type: Number, default: 1 },
    cardNumber: String,
    rating: {
        average: { type: Number, default: 5 },
        count: { type: Number, default: 0 }
    },
    isBlocked: { type: Boolean, default: false },
    isAdmin: { type: Boolean, default: false },
    registeredAt: { type: Date, default: Date.now },
    lastActiveAt: { type: Date, default: Date.now }
});

// Задание/Листинг от продавца
const listingSchema = new mongoose.Schema({
    sellerId: { type: Number, required: true },
    sellerUsername: String,
    title: { type: String, required: true },
    description: String,
    category: { type: String, enum: ['all', 'clothes', 'electronics', 'beauty', 'home', 'food', 'other'], default: 'other' },
    imageUrl: String,
    productUrl: String, // Ссылка на товар
    originalPrice: { type: Number, required: true },
    discountPrice: { type: Number, required: true },
    cashbackAmount: { type: Number, required: true },
    taskDescription: { type: String, required: true },
    maxCompletions: { type: Number, required: true },
    completedCount: { type: Number, default: 0 },
    status: { type: String, enum: ['pending', 'active', 'paused', 'completed', 'rejected'], default: 'pending' },
    rejectionReason: String,
    createdAt: { type: Date, default: Date.now },
    approvedAt: Date
});

// Выполненное задание пользователем
const taskSchema = new mongoose.Schema({
    userId: { type: Number, required: true },
    username: String,
    listingId: { type: mongoose.Schema.Types.ObjectId, ref: 'WebListing_22' },
    sellerId: Number,
    cashbackAmount: Number,
    status: { type: String, enum: ['in_progress', 'submitted', 'approved', 'rejected', 'paid'], default: 'in_progress' },
    proofScreenshots: [String], // file_id скриншотов
    orderNumber: String, // Номер заказа
    userComment: String,
    sellerComment: String,
    adminComment: String,
    createdAt: { type: Date, default: Date.now },
    submittedAt: Date,
    processedAt: Date,
    paidAt: Date,
    autoPayDate: Date // Дата автовыплаты (через 15 дней)
});

// Транзакция
const transactionSchema = new mongoose.Schema({
    userId: { type: Number, required: true },
    type: { type: String, enum: ['earn', 'withdraw', 'bonus', 'refund', 'freeze', 'unfreeze'] },
    amount: Number,
    description: String,
    relatedId: mongoose.Schema.Types.ObjectId,
    status: { type: String, enum: ['pending', 'completed', 'rejected'], default: 'completed' },
    createdAt: { type: Date, default: Date.now }
});

// Заявка на вывод
const withdrawalSchema = new mongoose.Schema({
    userId: { type: Number, required: true },
    username: String,
    amount: Number,
    commission: Number,
    finalAmount: Number,
    cardNumber: String,
    status: { type: String, enum: ['pending', 'processing', 'completed', 'rejected'], default: 'pending' },
    adminNote: String,
    createdAt: { type: Date, default: Date.now },
    processedAt: Date
});

// Настройки системы
const settingsSchema = new mongoose.Schema({
    singletonId: { type: String, default: 'webapp_settings', unique: true },
    withdrawalCommission: { type: Number, default: 2 }, // %
    minWithdrawal: { type: Number, default: 500 },
    autoPayDays: { type: Number, default: 15 }
});

const User = mongoose.model('WebUser_22', userSchema);
const Listing = mongoose.model('WebListing_22', listingSchema);
const Task = mongoose.model('WebTask_22', taskSchema);
const Transaction = mongoose.model('WebTransaction_22', transactionSchema);
const Withdrawal = mongoose.model('WebWithdrawal_22', withdrawalSchema);
const Settings = mongoose.model('WebSettings_22', settingsSchema);

// Получить настройки
async function getSettings() {
    let settings = await Settings.findOne({ singletonId: 'webapp_settings' });
    if (!settings) {
        settings = new Settings();
        await settings.save();
    }
    return settings;
}

// ========== TELEGRAM BOT ==========
const bot = new Telegraf(process.env.BOT_TOKEN);
const ADMIN_IDS = (process.env.ADMIN_IDS || '').split(',').map(id => parseInt(id)).filter(id => !isNaN(id));

// Проверка админа
function isAdmin(userId) {
    return ADMIN_IDS.includes(userId);
}

// Главное меню
bot.start(async (ctx) => {
    const user = ctx.from;

    // Сохраняем/обновляем пользователя
    const dbUser = await User.findOneAndUpdate(
        { telegramId: user.id },
        {
            telegramId: user.id,
            username: user.username,
            firstName: user.first_name,
            lastName: user.last_name,
            lastActiveAt: new Date(),
            isAdmin: isAdmin(user.id)
        },
        { upsert: true, new: true }
    );

    const webAppUrl = process.env.WEBAPP_URL || `https://${process.env.REPL_SLUG}.${process.env.REPL_OWNER}.repl.co`;

    await ctx.reply(
        `👋 Привет, ${user.first_name}!\n\n` +
        `🎁 Добро пожаловать в **CashBack Hub**!\n\n` +
        `💰 Выполняй задания и получай реальные деньги!\n` +
        `🏪 Или стань продавцом и продвигай свои товары!\n\n` +
        `📱 Открой приложение:`,
        {
            parse_mode: 'Markdown',
            ...Markup.inlineKeyboard([
                [Markup.button.webApp('🚀 Открыть CashBack Hub', webAppUrl)],
                [Markup.button.callback('💰 Мой баланс', 'my_balance')],
                [Markup.button.callback('ℹ️ Как это работает?', 'how_it_works')],
                [Markup.button.callback('💬 Поддержка', 'support')]
            ])
        }
    );
});

bot.action('my_balance', async (ctx) => {
    await ctx.answerCbQuery();
    const user = await User.findOne({ telegramId: ctx.from.id });
    if (!user) {
        return ctx.reply('❌ Сначала откройте приложение через /start');
    }

    await ctx.reply(
        `💰 *Ваш баланс:*\n\n` +
        `💵 Доступно: ${user.balance} ₽\n` +
        `🔒 Заморожено: ${user.frozenBalance} ₽\n` +
        `📈 Всего заработано: ${user.totalEarned} ₽\n` +
        `💸 Выведено: ${user.totalWithdrawn} ₽\n\n` +
        `✅ Выполнено заданий: ${user.completedTasks}\n` +
        `⏳ На проверке: ${user.pendingTasks}`,
        { parse_mode: 'Markdown' }
    );
});

bot.action('how_it_works', async (ctx) => {
    await ctx.answerCbQuery();
    await ctx.reply(
        `📖 *Как работает CashBack Hub:*\n\n` +
        `*Для покупателей:*\n` +
        `1️⃣ Открой приложение\n` +
        `2️⃣ Выбери задание из списка\n` +
        `3️⃣ Купи товар по ссылке\n` +
        `4️⃣ Пришли скриншоты заказа\n` +
        `5️⃣ Получи кэшбэк на баланс!\n\n` +
        `*Для продавцов:*\n` +
        `1️⃣ Стань продавцом в профиле\n` +
        `2️⃣ Создай задание с кэшбэком\n` +
        `3️⃣ Пополни баланс\n` +
        `4️⃣ Подтверждай выполнения\n\n` +
        `💸 Вывод от 500₽ | Комиссия 2%`,
        { parse_mode: 'Markdown' }
    );
});

bot.action('support', async (ctx) => {
    await ctx.answerCbQuery();
    await ctx.reply(
        `💬 *Поддержка*\n\n` +
        `Если у вас есть вопросы, напишите нам или используйте раздел "Помощь" в приложении.`,
        { parse_mode: 'Markdown' }
    );
});

// Команда баланса
bot.command('balance', async (ctx) => {
    const user = await User.findOne({ telegramId: ctx.from.id });
    if (!user) {
        return ctx.reply('❌ Сначала откройте приложение через /start');
    }

    await ctx.reply(
        `💰 Баланс: ${user.balance} ₽\n` +
        `🔒 Заморожено: ${user.frozenBalance} ₽`
    );
});

// ========== ВАЛИДАЦИЯ TELEGRAM ==========
function validateTelegramData(initData) {
    if (!initData) return null;

    try {
        const params = new URLSearchParams(initData);
        const hash = params.get('hash');
        params.delete('hash');

        const dataCheckString = Array.from(params.entries())
            .sort(([a], [b]) => a.localeCompare(b))
            .map(([key, value]) => `${key}=${value}`)
            .join('\n');

        const secretKey = crypto
            .createHmac('sha256', 'WebAppData')
            .update(process.env.BOT_TOKEN)
            .digest();

        const calculatedHash = crypto
            .createHmac('sha256', secretKey)
            .update(dataCheckString)
            .digest('hex');

        if (calculatedHash !== hash) {
            console.log('Hash mismatch');
            return null;
        }

        const userParam = params.get('user');
        if (userParam) {
            return JSON.parse(userParam);
        }

        return null;
    } catch (e) {
        console.error('Telegram validation error:', e);
        return null;
    }
}

// Auth middleware
const authMiddleware = async (req, res, next) => {
    const initData = req.headers['x-telegram-init-data'];

    // Dev mode
    if (!initData && process.env.NODE_ENV !== 'production') {
        req.telegramUser = { id: 123456789, first_name: 'Dev', username: 'developer' };
        return next();
    }

    const user = validateTelegramData(initData);
    if (!user) {
        return res.status(401).json({ error: 'Не авторизован' });
    }

    req.telegramUser = user;
    next();
};

// ========== API: ПОЛЬЗОВАТЕЛЬ ==========
app.get('/api/user', authMiddleware, async (req, res) => {
    try {
        let user = await User.findOne({ telegramId: req.telegramUser.id });

        if (!user) {
            user = new User({
                telegramId: req.telegramUser.id,
                username: req.telegramUser.username,
                firstName: req.telegramUser.first_name,
                lastName: req.telegramUser.last_name,
                photoUrl: req.telegramUser.photo_url,
                isAdmin: isAdmin(req.telegramUser.id)
            });
            await user.save();
        } else {
            user.lastActiveAt = new Date();
            await user.save();
        }

        res.json({
            id: user.telegramId,
            username: user.username,
            firstName: user.firstName,
            lastName: user.lastName,
            photoUrl: user.photoUrl,
            type: user.type,
            balance: user.balance,
            frozenBalance: user.frozenBalance,
            totalEarned: user.totalEarned,
            totalWithdrawn: user.totalWithdrawn,
            completedTasks: user.completedTasks,
            pendingTasks: user.pendingTasks,
            level: user.level,
            rating: user.rating,
            isAdmin: user.isAdmin || isAdmin(user.telegramId)
        });
    } catch (error) {
        console.error('Get user error:', error);
        res.status(500).json({ error: 'Ошибка сервера' });
    }
});

// ========== API: LISTINGS (ЗАДАНИЯ) ==========

// Список активных заданий
app.get('/api/listings', authMiddleware, async (req, res) => {
    try {
        const { category } = req.query;

        const filter = { status: 'active' };
        if (category && category !== 'all') {
            filter.category = category;
        }

        const listings = await Listing.find(filter)
            .sort({ createdAt: -1 })
            .limit(50);

        // Добавляем информацию о продавцах
        const listingsWithSellers = await Promise.all(listings.map(async (listing) => {
            const seller = await User.findOne({ telegramId: listing.sellerId });
            return {
                ...listing.toObject(),
                seller: seller ? {
                    username: seller.username,
                    firstName: seller.firstName,
                    rating: seller.rating
                } : null
            };
        }));

        res.json(listingsWithSellers);
    } catch (error) {
        console.error('Get listings error:', error);
        res.status(500).json({ error: 'Ошибка сервера' });
    }
});

// Получить задание по ID
app.get('/api/listings/:id', authMiddleware, async (req, res) => {
    try {
        const listing = await Listing.findById(req.params.id);
        if (!listing) {
            return res.status(404).json({ error: 'Задание не найдено' });
        }

        const seller = await User.findOne({ telegramId: listing.sellerId });

        res.json({
            ...listing.toObject(),
            seller: seller ? {
                username: seller.username,
                firstName: seller.firstName,
                rating: seller.rating
            } : null
        });
    } catch (error) {
        console.error('Get listing error:', error);
        res.status(500).json({ error: 'Ошибка сервера' });
    }
});

// Создать задание (для продавцов)
app.post('/api/listings', authMiddleware, async (req, res) => {
    try {
        const user = await User.findOne({ telegramId: req.telegramUser.id });
        if (!user || user.type !== 'seller') {
            return res.status(403).json({ error: 'Только для продавцов' });
        }

        const { title, description, category, imageUrl, productUrl, originalPrice, discountPrice, cashbackAmount, taskDescription, maxCompletions } = req.body;

        // Валидация
        if (!title || !originalPrice || !discountPrice || !cashbackAmount || !taskDescription || !maxCompletions) {
            return res.status(400).json({ error: 'Заполните все обязательные поля' });
        }

        const totalCost = cashbackAmount * maxCompletions;
        if (user.balance < totalCost) {
            return res.status(400).json({ error: `Недостаточно средств. Нужно: ${totalCost}₽` });
        }

        // Замораживаем средства
        user.balance -= totalCost;
        user.frozenBalance += totalCost;
        await user.save();

        const listing = new Listing({
            sellerId: req.telegramUser.id,
            sellerUsername: user.username,
            title,
            description,
            category: category || 'other',
            imageUrl,
            productUrl,
            originalPrice,
            discountPrice,
            cashbackAmount,
            taskDescription,
            maxCompletions,
            status: 'pending' // На модерации
        });

        await listing.save();

        // Транзакция
        await new Transaction({
            userId: req.telegramUser.id,
            type: 'freeze',
            amount: -totalCost,
            description: `Заморозка для задания: ${title}`,
            relatedId: listing._id
        }).save();

        // Уведомляем админов
        for (const adminId of ADMIN_IDS) {
            try {
                await bot.telegram.sendMessage(adminId,
                    `📝 *Новое задание на модерации*\n\n` +
                    `📦 ${title}\n` +
                    `💰 Кэшбэк: ${cashbackAmount}₽\n` +
                    `👤 Продавец: @${user.username}\n\n` +
                    `Откройте админ-панель для проверки.`,
                    { parse_mode: 'Markdown' }
                );
            } catch (e) { }
        }

        res.json({ success: true, listingId: listing._id });
    } catch (error) {
        console.error('Create listing error:', error);
        res.status(500).json({ error: 'Ошибка сервера' });
    }
});

// Мои задания (продавец)
app.get('/api/listings/my/seller', authMiddleware, async (req, res) => {
    try {
        const listings = await Listing.find({ sellerId: req.telegramUser.id })
            .sort({ createdAt: -1 });
        res.json(listings);
    } catch (error) {
        console.error('Get my listings error:', error);
        res.status(500).json({ error: 'Ошибка сервера' });
    }
});

// ========== API: TASKS (ВЫПОЛНЕНИЯ) ==========

// Взять задание
app.post('/api/tasks/start', authMiddleware, async (req, res) => {
    try {
        const { listingId } = req.body;
        const userId = req.telegramUser.id;

        // Проверяем существующее
        const existingTask = await Task.findOne({
            userId,
            listingId,
            status: { $in: ['in_progress', 'submitted', 'approved'] }
        });

        if (existingTask) {
            return res.status(400).json({ error: 'Вы уже взяли это задание' });
        }

        const listing = await Listing.findById(listingId);
        if (!listing || listing.status !== 'active') {
            return res.status(404).json({ error: 'Задание не найдено или неактивно' });
        }

        if (listing.completedCount >= listing.maxCompletions) {
            return res.status(400).json({ error: 'Лимит выполнений исчерпан' });
        }

        // Нельзя выполнять своё задание
        if (listing.sellerId === userId) {
            return res.status(400).json({ error: 'Нельзя выполнять своё задание' });
        }

        const task = new Task({
            userId,
            username: req.telegramUser.username,
            listingId,
            sellerId: listing.sellerId,
            cashbackAmount: listing.cashbackAmount
        });

        await task.save();

        // Обновляем счётчик у пользователя
        await User.updateOne({ telegramId: userId }, { $inc: { pendingTasks: 1 } });

        res.json({ success: true, taskId: task._id });
    } catch (error) {
        console.error('Start task error:', error);
        res.status(500).json({ error: 'Ошибка сервера' });
    }
});

// Отправить на проверку
app.post('/api/tasks/:id/submit', authMiddleware, async (req, res) => {
    try {
        const task = await Task.findById(req.params.id);

        if (!task || task.userId !== req.telegramUser.id) {
            return res.status(404).json({ error: 'Задание не найдено' });
        }

        if (task.status !== 'in_progress') {
            return res.status(400).json({ error: 'Задание уже отправлено' });
        }

        const { proofScreenshots, orderNumber, userComment } = req.body;

        task.proofScreenshots = proofScreenshots || [];
        task.orderNumber = orderNumber;
        task.userComment = userComment;
        task.status = 'submitted';
        task.submittedAt = new Date();

        await task.save();

        // Уведомляем продавца
        try {
            const listing = await Listing.findById(task.listingId);
            await bot.telegram.sendMessage(task.sellerId,
                `📬 *Новое выполнение задания*\n\n` +
                `📦 ${listing?.title || 'Задание'}\n` +
                `👤 От: @${task.username || 'пользователь'}\n` +
                `📝 Номер заказа: ${orderNumber || 'не указан'}\n\n` +
                `Откройте приложение для проверки.`,
                { parse_mode: 'Markdown' }
            );
        } catch (e) { }

        res.json({ success: true });
    } catch (error) {
        console.error('Submit task error:', error);
        res.status(500).json({ error: 'Ошибка сервера' });
    }
});

// Мои выполнения (пользователь)
app.get('/api/tasks/my', authMiddleware, async (req, res) => {
    try {
        const tasks = await Task.find({ userId: req.telegramUser.id })
            .sort({ createdAt: -1 })
            .limit(50);

        // Добавляем информацию о листингах
        const tasksWithListings = await Promise.all(tasks.map(async (task) => {
            const listing = await Listing.findById(task.listingId);
            return {
                ...task.toObject(),
                listing: listing ? {
                    title: listing.title,
                    imageUrl: listing.imageUrl,
                    cashbackAmount: listing.cashbackAmount
                } : null
            };
        }));

        res.json(tasksWithListings);
    } catch (error) {
        console.error('Get my tasks error:', error);
        res.status(500).json({ error: 'Ошибка сервера' });
    }
});

// Задания на проверке (для продавца)
app.get('/api/tasks/pending', authMiddleware, async (req, res) => {
    try {
        const tasks = await Task.find({
            sellerId: req.telegramUser.id,
            status: 'submitted'
        }).sort({ submittedAt: -1 });

        const tasksWithListings = await Promise.all(tasks.map(async (task) => {
            const listing = await Listing.findById(task.listingId);
            return {
                ...task.toObject(),
                listing: listing ? {
                    title: listing.title,
                    imageUrl: listing.imageUrl
                } : null
            };
        }));

        res.json(tasksWithListings);
    } catch (error) {
        console.error('Get pending tasks error:', error);
        res.status(500).json({ error: 'Ошибка сервера' });
    }
});

// Одобрить/отклонить выполнение (продавец)
app.post('/api/tasks/:id/review', authMiddleware, async (req, res) => {
    try {
        const { action, comment } = req.body; // action: 'approve' | 'reject'
        const task = await Task.findById(req.params.id);

        if (!task || task.sellerId !== req.telegramUser.id) {
            return res.status(404).json({ error: 'Задание не найдено' });
        }

        if (task.status !== 'submitted') {
            return res.status(400).json({ error: 'Задание уже обработано' });
        }

        const listing = await Listing.findById(task.listingId);
        const settings = await getSettings();

        if (action === 'approve') {
            task.status = 'approved';
            task.processedAt = new Date();
            task.autoPayDate = new Date(Date.now() + settings.autoPayDays * 24 * 60 * 60 * 1000);
            task.sellerComment = comment;

            // Увеличиваем счётчик выполнений
            if (listing) {
                listing.completedCount += 1;
                if (listing.completedCount >= listing.maxCompletions) {
                    listing.status = 'completed';
                }
                await listing.save();
            }

            // Обновляем статистику пользователя
            await User.updateOne(
                { telegramId: task.userId },
                {
                    $inc: {
                        pendingTasks: -1,
                        frozenBalance: task.cashbackAmount // Замораживаем до автовыплаты
                    }
                }
            );

            // Уведомляем пользователя
            try {
                await bot.telegram.sendMessage(task.userId,
                    `✅ *Задание одобрено!*\n\n` +
                    `📦 ${listing?.title || 'Задание'}\n` +
                    `💰 Кэшбэк: ${task.cashbackAmount}₽\n\n` +
                    `Средства будут зачислены через ${settings.autoPayDays} дней.`,
                    { parse_mode: 'Markdown' }
                );
            } catch (e) { }

        } else if (action === 'reject') {
            task.status = 'rejected';
            task.processedAt = new Date();
            task.sellerComment = comment;

            await User.updateOne(
                { telegramId: task.userId },
                { $inc: { pendingTasks: -1 } }
            );

            // Уведомляем пользователя
            try {
                await bot.telegram.sendMessage(task.userId,
                    `❌ *Задание отклонено*\n\n` +
                    `📦 ${listing?.title || 'Задание'}\n` +
                    `💬 Причина: ${comment || 'не указана'}\n\n` +
                    `Вы можете оспорить решение в поддержке.`,
                    { parse_mode: 'Markdown' }
                );
            } catch (e) { }
        }

        await task.save();
        res.json({ success: true });
    } catch (error) {
        console.error('Review task error:', error);
        res.status(500).json({ error: 'Ошибка сервера' });
    }
});

// ========== API: ТРАНЗАКЦИИ ==========
app.get('/api/transactions', authMiddleware, async (req, res) => {
    try {
        const transactions = await Transaction.find({ userId: req.telegramUser.id })
            .sort({ createdAt: -1 })
            .limit(50);
        res.json(transactions);
    } catch (error) {
        console.error('Get transactions error:', error);
        res.status(500).json({ error: 'Ошибка сервера' });
    }
});

// ========== API: ВЫВОД СРЕДСТВ ==========
app.post('/api/withdraw', authMiddleware, async (req, res) => {
    try {
        const { amount, cardNumber } = req.body;
        const userId = req.telegramUser.id;

        const user = await User.findOne({ telegramId: userId });
        const settings = await getSettings();

        if (!user) {
            return res.status(404).json({ error: 'Пользователь не найден' });
        }

        if (amount < settings.minWithdrawal) {
            return res.status(400).json({ error: `Минимум: ${settings.minWithdrawal}₽` });
        }

        if (amount > user.balance) {
            return res.status(400).json({ error: 'Недостаточно средств' });
        }

        const commission = Math.ceil(amount * settings.withdrawalCommission / 100);
        const finalAmount = amount - commission;

        // Создаём заявку
        const withdrawal = new Withdrawal({
            userId,
            username: user.username,
            amount,
            commission,
            finalAmount,
            cardNumber
        });
        await withdrawal.save();

        // Списываем
        user.balance -= amount;
        user.cardNumber = cardNumber;
        await user.save();

        // Транзакция
        await new Transaction({
            userId,
            type: 'withdraw',
            amount: -amount,
            description: `Вывод на карту *${cardNumber.slice(-4)}`,
            relatedId: withdrawal._id,
            status: 'pending'
        }).save();

        // Уведомляем админов
        for (const adminId of ADMIN_IDS) {
            try {
                await bot.telegram.sendMessage(adminId,
                    `💸 *Заявка на вывод*\n\n` +
                    `👤 @${user.username}\n` +
                    `💰 Сумма: ${amount}₽\n` +
                    `💳 Карта: *${cardNumber.slice(-4)}\n` +
                    `✅ К выплате: ${finalAmount}₽`,
                    { parse_mode: 'Markdown' }
                );
            } catch (e) { }
        }

        res.json({ success: true, withdrawalId: withdrawal._id, finalAmount });
    } catch (error) {
        console.error('Withdraw error:', error);
        res.status(500).json({ error: 'Ошибка сервера' });
    }
});

// ========== API: СТАТЬ ПРОДАВЦОМ ==========
app.post('/api/become-seller', authMiddleware, async (req, res) => {
    try {
        const user = await User.findOneAndUpdate(
            { telegramId: req.telegramUser.id },
            { type: 'seller' },
            { new: true }
        );
        res.json({ success: true, type: user.type });
    } catch (error) {
        console.error('Become seller error:', error);
        res.status(500).json({ error: 'Ошибка сервера' });
    }
});

// ========== API: ПОПОЛНЕНИЕ БАЛАНСА (для продавцов) ==========
app.post('/api/deposit', authMiddleware, async (req, res) => {
    try {
        const { amount } = req.body;
        const userId = req.telegramUser.id;

        // В реальности здесь будет интеграция с платёжкой
        // Пока просто уведомляем админов

        const user = await User.findOne({ telegramId: userId });

        for (const adminId of ADMIN_IDS) {
            try {
                await bot.telegram.sendMessage(adminId,
                    `💳 *Заявка на пополнение*\n\n` +
                    `👤 @${user?.username}\n` +
                    `💰 Сумма: ${amount}₽\n\n` +
                    `ID пользователя: \`${userId}\``,
                    { parse_mode: 'Markdown' }
                );
            } catch (e) { }
        }

        res.json({ success: true, message: 'Заявка отправлена. Ожидайте подтверждения.' });
    } catch (error) {
        console.error('Deposit error:', error);
        res.status(500).json({ error: 'Ошибка сервера' });
    }
});

// ========== API: АДМИН ==========

// Статистика
app.get('/api/admin/stats', authMiddleware, async (req, res) => {
    try {
        if (!isAdmin(req.telegramUser.id)) {
            return res.status(403).json({ error: 'Нет доступа' });
        }

        const [
            totalUsers,
            totalSellers,
            totalListings,
            activeListings,
            pendingListings,
            totalTasks,
            pendingTasks,
            pendingWithdrawals
        ] = await Promise.all([
            User.countDocuments(),
            User.countDocuments({ type: 'seller' }),
            Listing.countDocuments(),
            Listing.countDocuments({ status: 'active' }),
            Listing.countDocuments({ status: 'pending' }),
            Task.countDocuments(),
            Task.countDocuments({ status: 'submitted' }),
            Withdrawal.countDocuments({ status: 'pending' })
        ]);

        res.json({
            users: { total: totalUsers, sellers: totalSellers },
            listings: { total: totalListings, active: activeListings, pending: pendingListings },
            tasks: { total: totalTasks, pending: pendingTasks },
            withdrawals: { pending: pendingWithdrawals }
        });
    } catch (error) {
        console.error('Admin stats error:', error);
        res.status(500).json({ error: 'Ошибка сервера' });
    }
});

// Модерация заданий
app.get('/api/admin/listings/pending', authMiddleware, async (req, res) => {
    try {
        if (!isAdmin(req.telegramUser.id)) {
            return res.status(403).json({ error: 'Нет доступа' });
        }

        const listings = await Listing.find({ status: 'pending' }).sort({ createdAt: -1 });
        res.json(listings);
    } catch (error) {
        res.status(500).json({ error: 'Ошибка сервера' });
    }
});

// Одобрить/Отклонить задание (админ)
app.post('/api/admin/listings/:id/review', authMiddleware, async (req, res) => {
    try {
        if (!isAdmin(req.telegramUser.id)) {
            return res.status(403).json({ error: 'Нет доступа' });
        }

        const { action, reason } = req.body;
        const listing = await Listing.findById(req.params.id);

        if (!listing) {
            return res.status(404).json({ error: 'Не найдено' });
        }

        if (action === 'approve') {
            listing.status = 'active';
            listing.approvedAt = new Date();

            try {
                await bot.telegram.sendMessage(listing.sellerId,
                    `✅ *Задание одобрено!*\n\n📦 ${listing.title}\n\nТеперь оно доступно пользователям.`,
                    { parse_mode: 'Markdown' }
                );
            } catch (e) { }

        } else if (action === 'reject') {
            listing.status = 'rejected';
            listing.rejectionReason = reason;

            // Возвращаем средства
            const totalCost = listing.cashbackAmount * listing.maxCompletions;
            await User.updateOne(
                { telegramId: listing.sellerId },
                { $inc: { balance: totalCost, frozenBalance: -totalCost } }
            );

            try {
                await bot.telegram.sendMessage(listing.sellerId,
                    `❌ *Задание отклонено*\n\n📦 ${listing.title}\n💬 Причина: ${reason || 'не указана'}\n\n💰 Средства возвращены на баланс.`,
                    { parse_mode: 'Markdown' }
                );
            } catch (e) { }
        }

        await listing.save();
        res.json({ success: true });
    } catch (error) {
        res.status(500).json({ error: 'Ошибка сервера' });
    }
});

// Заявки на вывод (админ)
app.get('/api/admin/withdrawals', authMiddleware, async (req, res) => {
    try {
        if (!isAdmin(req.telegramUser.id)) {
            return res.status(403).json({ error: 'Нет доступа' });
        }

        const withdrawals = await Withdrawal.find({ status: 'pending' }).sort({ createdAt: -1 });
        res.json(withdrawals);
    } catch (error) {
        res.status(500).json({ error: 'Ошибка сервера' });
    }
});

// Обработать вывод (админ)
app.post('/api/admin/withdrawals/:id/process', authMiddleware, async (req, res) => {
    try {
        if (!isAdmin(req.telegramUser.id)) {
            return res.status(403).json({ error: 'Нет доступа' });
        }

        const { action } = req.body;
        const withdrawal = await Withdrawal.findById(req.params.id);

        if (!withdrawal) {
            return res.status(404).json({ error: 'Не найдено' });
        }

        if (action === 'complete') {
            withdrawal.status = 'completed';
            withdrawal.processedAt = new Date();

            await User.updateOne(
                { telegramId: withdrawal.userId },
                { $inc: { totalWithdrawn: withdrawal.amount } }
            );

            await Transaction.updateOne(
                { relatedId: withdrawal._id },
                { status: 'completed' }
            );

            try {
                await bot.telegram.sendMessage(withdrawal.userId,
                    `✅ *Выплата выполнена!*\n\n💰 ${withdrawal.finalAmount}₽ отправлено на карту *${withdrawal.cardNumber.slice(-4)}`,
                    { parse_mode: 'Markdown' }
                );
            } catch (e) { }

        } else if (action === 'reject') {
            withdrawal.status = 'rejected';
            withdrawal.processedAt = new Date();

            // Возвращаем средства
            await User.updateOne(
                { telegramId: withdrawal.userId },
                { $inc: { balance: withdrawal.amount } }
            );

            await Transaction.updateOne(
                { relatedId: withdrawal._id },
                { status: 'rejected' }
            );

            try {
                await bot.telegram.sendMessage(withdrawal.userId,
                    `❌ *Заявка на вывод отклонена*\n\n💰 ${withdrawal.amount}₽ возвращено на баланс.`,
                    { parse_mode: 'Markdown' }
                );
            } catch (e) { }
        }

        await withdrawal.save();
        res.json({ success: true });
    } catch (error) {
        res.status(500).json({ error: 'Ошибка сервера' });
    }
});

// Пополнить баланс пользователю (админ)
app.post('/api/admin/users/:id/deposit', authMiddleware, async (req, res) => {
    try {
        if (!isAdmin(req.telegramUser.id)) {
            return res.status(403).json({ error: 'Нет доступа' });
        }

        const { amount } = req.body;
        const userId = parseInt(req.params.id);

        await User.updateOne(
            { telegramId: userId },
            { $inc: { balance: amount } }
        );

        await new Transaction({
            userId,
            type: 'bonus',
            amount,
            description: 'Пополнение от администратора'
        }).save();

        try {
            await bot.telegram.sendMessage(userId,
                `💰 *Баланс пополнен!*\n\n+${amount}₽ зачислено на ваш счёт.`,
                { parse_mode: 'Markdown' }
            );
        } catch (e) { }

        res.json({ success: true });
    } catch (error) {
        res.status(500).json({ error: 'Ошибка сервера' });
    }
});

// ========== HEALTH CHECK ==========
app.get('/health', (req, res) => {
    res.json({ status: 'ok', timestamp: new Date().toISOString() });
});

// ========== START ==========
async function start() {
    try {
        // Создаём настройки если нет
        await getSettings();

        // Запускаем бота
        if (process.env.BOT_TOKEN) {
            bot.launch();
            console.log('🤖 Telegram бот запущен');
        } else {
            console.log('⚠️ BOT_TOKEN не указан');
        }

        // Запускаем сервер
        app.listen(PORT, '0.0.0.0', () => {
            console.log(`🚀 Сервер запущен на порту ${PORT}`);
            console.log(`📱 WebApp URL: ${process.env.WEBAPP_URL || `http://localhost:${PORT}`}`);
        });

    } catch (error) {
        console.error('❌ Ошибка запуска:', error);
    }
}

start();

// Graceful shutdown
process.once('SIGINT', () => bot.stop('SIGINT'));
process.once('SIGTERM', () => bot.stop('SIGTERM'));
