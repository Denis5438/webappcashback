/**
 * CashBack Hub - Production Frontend
 * Telegram Mini App
 */

// ========== TELEGRAM WEBAPP ==========
const tg = window.Telegram?.WebApp;
const API_URL = ''; // Тот же сервер

// Инициализация
if (tg) {
    tg.ready();
    tg.expand();
    tg.enableClosingConfirmation();

    // Цвета темы
    document.documentElement.style.setProperty('--tg-theme-bg-color', tg.themeParams.bg_color || '#0a0a0f');
    document.documentElement.style.setProperty('--tg-theme-text-color', tg.themeParams.text_color || '#ffffff');
    document.documentElement.style.setProperty('--tg-theme-button-color', tg.themeParams.button_color || '#6c5ce7');

    tg.BackButton.onClick(() => {
        if (document.querySelector('.modal.active')) {
            closeAllModals();
        } else {
            tg.close();
        }
    });
}

// ========== СОСТОЯНИЕ ==========
let currentUser = null;
let listings = [];
let myTasks = [];
let currentListing = null;
let currentPage = 'tasks';

// ========== API ==========
async function apiRequest(endpoint, options = {}) {
    try {
        const headers = {
            'Content-Type': 'application/json',
            ...options.headers
        };

        if (tg?.initData) {
            headers['X-Telegram-Init-Data'] = tg.initData;
        }

        const response = await fetch(API_URL + endpoint, {
            ...options,
            headers
        });

        const data = await response.json();

        if (!response.ok) {
            throw new Error(data.error || 'Ошибка сервера');
        }

        return data;
    } catch (error) {
        console.error('API Error:', error);
        showNotification(error.message, 'error');
        throw error;
    }
}

// ========== ЗАГРУЗКА ДАННЫХ ==========
async function loadUserData() {
    try {
        showLoading('user-avatar', true);
        currentUser = await apiRequest('/api/user');
        updateUserUI();
    } catch (error) {
        console.error('Failed to load user:', error);
        if (tg?.initDataUnsafe?.user) {
            currentUser = {
                id: tg.initDataUnsafe.user.id,
                firstName: tg.initDataUnsafe.user.first_name,
                username: tg.initDataUnsafe.user.username,
                balance: 0,
                level: 1
            };
            updateUserUI();
        }
    }
}

async function loadListings(category = 'all') {
    try {
        const container = document.getElementById('tasks-list');
        container.innerHTML = `<div class="loading-spinner"><div class="spinner"></div><p>Загрузка заданий...</p></div>`;

        const params = category !== 'all' ? `?category=${category}` : '';
        listings = await apiRequest('/api/listings' + params);
        renderListings();
    } catch (error) {
        document.getElementById('tasks-list').innerHTML = `
            <div class="empty-state">
                <span class="empty-icon">😔</span>
                <p>Не удалось загрузить задания</p>
                <button class="btn-retry" onclick="loadListings()">Попробовать снова</button>
            </div>
        `;
    }
}

async function loadMyTasks() {
    try {
        myTasks = await apiRequest('/api/tasks/my');
        return myTasks;
    } catch (error) {
        return [];
    }
}

async function loadTransactions() {
    try {
        const container = document.getElementById('transactions-list');
        container.innerHTML = `<div class="loading-spinner"><div class="spinner"></div></div>`;

        const transactions = await apiRequest('/api/transactions');
        renderTransactions(transactions);
    } catch (error) {
        document.getElementById('transactions-list').innerHTML = `
            <div class="empty-state">
                <span class="empty-icon">📋</span>
                <p>Нет транзакций</p>
            </div>
        `;
    }
}

async function loadPendingTasks() {
    try {
        return await apiRequest('/api/tasks/pending');
    } catch (error) {
        return [];
    }
}

async function loadMySellerListings() {
    try {
        return await apiRequest('/api/listings/my/seller');
    } catch (error) {
        return [];
    }
}

// ========== ОБНОВЛЕНИЕ UI ==========
function updateUserUI() {
    if (!currentUser) return;

    // Имя и аватар
    const nameEl = document.getElementById('user-name');
    const usernameEl = document.getElementById('user-username');
    const levelEl = document.getElementById('user-level');
    const avatarEl = document.getElementById('user-avatar');

    if (nameEl) nameEl.textContent = currentUser.firstName || 'Пользователь';
    if (usernameEl) usernameEl.textContent = currentUser.username ? `@${currentUser.username}` : '';
    if (levelEl) levelEl.textContent = `Уровень ${currentUser.level || 1}`;
    if (avatarEl) {
        avatarEl.src = currentUser.photoUrl ||
            `https://api.dicebear.com/7.x/avataaars/svg?seed=${currentUser.id || 'default'}`;
    }

    // Баланс
    const balanceEl = document.getElementById('user-balance');
    const frozenEl = document.getElementById('frozen-balance');
    const withdrawAvailable = document.getElementById('withdraw-available');

    if (balanceEl) balanceEl.textContent = `${formatNumber(currentUser.balance || 0)} ₽`;
    if (frozenEl) frozenEl.textContent = `🔒 Заморожено: ${formatNumber(currentUser.frozenBalance || 0)} ₽`;
    if (withdrawAvailable) withdrawAvailable.textContent = `${formatNumber(currentUser.balance || 0)} ₽`;

    // Статистика
    const totalEarned = document.getElementById('total-earned');
    const totalWithdrawn = document.getElementById('total-withdrawn');
    const completedTasks = document.getElementById('completed-tasks');
    const pendingTasksEl = document.getElementById('pending-tasks-count');

    if (totalEarned) totalEarned.textContent = `${formatNumber(currentUser.totalEarned || 0)} ₽`;
    if (totalWithdrawn) totalWithdrawn.textContent = `${formatNumber(currentUser.totalWithdrawn || 0)} ₽`;
    if (completedTasks) completedTasks.textContent = currentUser.completedTasks || 0;
    if (pendingTasksEl) pendingTasksEl.textContent = currentUser.pendingTasks || 0;

    // Режим продавца
    const sellerSection = document.getElementById('seller-section');
    const becomeSellerBtn = document.getElementById('become-seller-btn');

    if (currentUser.type === 'seller') {
        if (sellerSection) sellerSection.style.display = 'block';
        if (becomeSellerBtn) becomeSellerBtn.style.display = 'none';
    } else {
        if (sellerSection) sellerSection.style.display = 'none';
        if (becomeSellerBtn) becomeSellerBtn.style.display = 'flex';
    }

    // Админ
    const adminSection = document.getElementById('admin-section');
    if (adminSection) {
        adminSection.style.display = currentUser.isAdmin ? 'block' : 'none';
    }

    // Достижения
    renderAchievements();
}

function renderListings() {
    const container = document.getElementById('tasks-list');

    if (!listings || listings.length === 0) {
        container.innerHTML = `
            <div class="empty-state">
                <span class="empty-icon">📭</span>
                <p>Нет доступных заданий</p>
                <p class="empty-hint">Загляните позже!</p>
            </div>
        `;
        document.getElementById('tasks-count').textContent = '0 заданий';
        return;
    }

    const activeCount = listings.filter(l => l.completedCount < l.maxCompletions).length;
    document.getElementById('tasks-count').textContent = `${activeCount} ${pluralize(activeCount, 'задание', 'задания', 'заданий')}`;

    container.innerHTML = listings.map((listing, index) => {
        const isHot = listing.cashbackAmount >= 1000;
        const remaining = listing.maxCompletions - listing.completedCount;
        const isUrgent = remaining <= 3;

        return `
            <div class="task-card ${isHot ? 'hot' : ''}" onclick="openTaskModal('${listing._id}')" style="animation-delay: ${index * 0.05}s">
                <div class="task-image">
                    <img src="${listing.imageUrl || 'https://via.placeholder.com/200x150?text=Товар'}" alt="${listing.title}" loading="lazy" onerror="this.src='https://via.placeholder.com/200x150?text=Товар'">
                    <span class="cashback-badge ${isHot ? 'hot' : ''}">+${listing.cashbackAmount}₽${isHot ? ' 🔥' : ''}</span>
                </div>
                <div class="task-info">
                    <h3>${listing.title}</h3>
                    <p class="task-desc">${listing.description || ''}</p>
                    <div class="task-prices">
                        <span class="price-old">${formatNumber(listing.originalPrice)}₽</span>
                        <span class="price-new">${formatNumber(listing.discountPrice)}₽</span>
                    </div>
                    <div class="task-meta">
                        <span class="seller">@${listing.sellerUsername || 'продавец'}</span>
                        <span class="spots ${isUrgent ? 'urgent' : ''}">Осталось: ${remaining}</span>
                    </div>
                </div>
            </div>
        `;
    }).join('');
}

function renderTransactions(transactions) {
    const container = document.getElementById('transactions-list');

    if (!transactions || transactions.length === 0) {
        container.innerHTML = `
            <div class="empty-state">
                <span class="empty-icon">📋</span>
                <p>Нет транзакций</p>
            </div>
        `;
        return;
    }

    container.innerHTML = transactions.map(tx => {
        const icons = {
            earn: '💰',
            withdraw: '💳',
            bonus: '🎁',
            refund: '↩️',
            freeze: '🔒',
            unfreeze: '🔓'
        };
        const icon = icons[tx.type] || '💵';
        const isPositive = tx.amount > 0;
        const statusClass = tx.status === 'pending' ? 'pending' : (isPositive ? 'income' : 'withdraw');

        return `
            <div class="transaction-item ${statusClass}">
                <div class="transaction-icon">${icon}</div>
                <div class="transaction-info">
                    <span class="transaction-title">${tx.description}</span>
                    <span class="transaction-date">${formatDate(tx.createdAt)}</span>
                </div>
                <span class="transaction-amount ${isPositive ? 'positive' : 'negative'}">${isPositive ? '+' : ''}${formatNumber(tx.amount)} ₽</span>
            </div>
        `;
    }).join('');
}

function renderAchievements() {
    const achievements = [
        { id: 'first', icon: '🎯', name: 'Первое задание', unlocked: (currentUser?.completedTasks || 0) >= 1 },
        { id: 'five', icon: '⚡', name: '5 заданий', unlocked: (currentUser?.completedTasks || 0) >= 5 },
        { id: 'ten', icon: '🔥', name: '10 заданий', unlocked: (currentUser?.completedTasks || 0) >= 10 },
        { id: 'twenty', icon: '💎', name: '25 заданий', unlocked: (currentUser?.completedTasks || 0) >= 25 },
        { id: 'fifty', icon: '👑', name: '50 заданий', unlocked: (currentUser?.completedTasks || 0) >= 50 },
        { id: 'rating', icon: '⭐', name: '5.0 рейтинг', unlocked: (currentUser?.rating?.average || 0) >= 5 }
    ];

    const container = document.getElementById('achievements-grid');
    if (!container) return;

    container.innerHTML = achievements.map(a => `
        <div class="achievement ${a.unlocked ? 'unlocked' : 'locked'}">
            <span class="achievement-icon">${a.icon}</span>
            <span class="achievement-name">${a.name}</span>
        </div>
    `).join('');
}

// ========== МОДАЛЬНЫЕ ОКНА ==========
function openTaskModal(listingId) {
    currentListing = listings.find(l => l._id === listingId);
    if (!currentListing) return;

    const modal = document.getElementById('task-modal');

    document.getElementById('modal-img').src = currentListing.imageUrl || 'https://via.placeholder.com/400x300?text=Товар';
    document.getElementById('modal-cashback').textContent = `Кэшбэк: +${currentListing.cashbackAmount}₽`;
    document.getElementById('modal-title').textContent = currentListing.title;
    document.getElementById('modal-desc').textContent = currentListing.description || '';
    document.getElementById('modal-old-price').textContent = `${formatNumber(currentListing.originalPrice)}₽`;
    document.getElementById('modal-new-price').textContent = `${formatNumber(currentListing.discountPrice)}₽`;

    const discount = Math.round((1 - currentListing.discountPrice / currentListing.originalPrice) * 100);
    document.getElementById('modal-discount').textContent = `-${discount}%`;

    document.getElementById('modal-seller-name').textContent = `@${currentListing.sellerUsername || 'продавец'}`;
    document.getElementById('modal-seller-avatar').src = `https://api.dicebear.com/7.x/avataaars/svg?seed=${currentListing.sellerUsername || 'seller'}`;

    if (currentListing.seller?.rating) {
        document.getElementById('modal-seller-rating').textContent =
            `⭐ ${currentListing.seller.rating.average} (${currentListing.seller.rating.count})`;
    } else {
        document.getElementById('modal-seller-rating').textContent = '⭐ Новый продавец';
    }

    // Описание задания
    const taskSteps = (currentListing.taskDescription || '').split('\n')
        .filter(s => s.trim())
        .map(step => `<li>${step.replace(/^\d+\.\s*/, '')}</li>`)
        .join('');
    document.getElementById('modal-task-desc').innerHTML = taskSteps ? `<ol>${taskSteps}</ol>` : '<p>Инструкция будет предоставлена</p>';

    // Ссылка на товар
    const productLink = document.getElementById('modal-product-link');
    if (productLink) {
        if (currentListing.productUrl) {
            productLink.href = currentListing.productUrl;
            productLink.style.display = 'flex';
        } else {
            productLink.style.display = 'none';
        }
    }

    modal.classList.add('active');
    document.body.style.overflow = 'hidden';
    if (tg) tg.BackButton.show();
    hapticFeedback('impact');
}

function closeTaskModal() {
    const modal = document.getElementById('task-modal');
    modal.classList.remove('active');
    document.body.style.overflow = '';
    currentListing = null;

    // Сбрасываем кнопку
    const btn = document.getElementById('modal-btn');
    btn.innerHTML = '🚀 Взять задание';
    btn.disabled = false;
    btn.style.background = '';

    if (tg && !document.querySelector('.modal.active')) tg.BackButton.hide();
}

function closeWithdrawModal() {
    document.getElementById('withdraw-modal').classList.remove('active');
    document.body.style.overflow = '';
    if (tg && !document.querySelector('.modal.active')) tg.BackButton.hide();
}

function closeAllModals() {
    closeTaskModal();
    closeWithdrawModal();
    document.querySelectorAll('.modal').forEach(m => m.classList.remove('active'));
    document.body.style.overflow = '';
    if (tg) tg.BackButton.hide();
}

// ========== ДЕЙСТВИЯ ==========
async function startTask() {
    if (!currentListing) return;

    const btn = document.getElementById('modal-btn');
    btn.innerHTML = '<div class="btn-spinner"></div>';
    btn.disabled = true;

    try {
        await apiRequest('/api/tasks/start', {
            method: 'POST',
            body: JSON.stringify({ listingId: currentListing._id })
        });

        btn.innerHTML = '✅ Задание принято!';
        btn.style.background = 'linear-gradient(135deg, #00b894, #55efc4)';

        hapticFeedback('success');
        showNotification('Задание добавлено! Перейдите в "Мои задания"');

        // Обновляем данные
        loadUserData();

        setTimeout(() => {
            closeTaskModal();
        }, 1500);

    } catch (error) {
        btn.innerHTML = '🚀 Взять задание';
        btn.disabled = false;
        hapticFeedback('error');
    }
}

function requestWithdraw() {
    if (!currentUser) return;

    if (currentUser.balance < 500) {
        showNotification('Минимум для вывода: 500₽', 'error');
        hapticFeedback('error');
        return;
    }

    document.getElementById('withdraw-modal').classList.add('active');
    document.getElementById('withdraw-available').textContent = `${formatNumber(currentUser.balance)} ₽`;
    document.body.style.overflow = 'hidden';
    if (tg) tg.BackButton.show();
}

async function submitWithdraw() {
    const amountInput = document.getElementById('withdraw-amount');
    const cardInput = document.getElementById('withdraw-card');
    const amount = parseInt(amountInput.value);
    const cardNumber = cardInput.value.replace(/\s/g, '');

    if (!amount || amount < 500) {
        showNotification('Минимум: 500₽', 'error');
        return;
    }

    if (amount > currentUser.balance) {
        showNotification('Недостаточно средств', 'error');
        return;
    }

    if (!cardNumber || cardNumber.length !== 16) {
        showNotification('Введите номер карты (16 цифр)', 'error');
        return;
    }

    const btn = document.querySelector('#withdraw-modal .btn-primary');
    btn.innerHTML = '<div class="btn-spinner"></div>';
    btn.disabled = true;

    try {
        const result = await apiRequest('/api/withdraw', {
            method: 'POST',
            body: JSON.stringify({ amount, cardNumber })
        });

        hapticFeedback('success');
        showNotification(`Заявка создана! К выплате: ${result.finalAmount}₽`);

        closeWithdrawModal();
        amountInput.value = '';
        cardInput.value = '';

        loadUserData();
        loadTransactions();

    } catch (error) {
        hapticFeedback('error');
    } finally {
        btn.innerHTML = '💸 Вывести';
        btn.disabled = false;
    }
}

async function becomeSeller() {
    if (tg) {
        tg.showConfirm('Стать продавцом? Вы сможете создавать задания для других.', async (confirmed) => {
            if (confirmed) {
                try {
                    await apiRequest('/api/become-seller', { method: 'POST' });
                    showNotification('🏪 Вы теперь продавец!');
                    hapticFeedback('success');
                    loadUserData();
                } catch (error) { }
            }
        });
    } else {
        try {
            await apiRequest('/api/become-seller', { method: 'POST' });
            showNotification('🏪 Вы теперь продавец!');
            loadUserData();
        } catch (error) { }
    }
}

// ========== МЕНЮ ==========
async function openMyTasks() {
    const tasks = await loadMyTasks();
    if (tasks.length === 0) {
        showNotification('У вас пока нет заданий');
        return;
    }
    // TODO: Показать модальное окно с заданиями
    showNotification(`У вас ${tasks.length} ${pluralize(tasks.length, 'задание', 'задания', 'заданий')}`);
}

function openReviews() {
    showNotification('Раздел в разработке');
}

function openCards() {
    showNotification('Раздел в разработке');
}

function openNotifications() {
    showNotification('Раздел в разработке');
}

function showHistory() {
    loadTransactions();
    showNotification('История обновлена');
}

function openSupport() {
    if (tg) {
        tg.openTelegramLink('https://t.me/' + (window.SUPPORT_USERNAME || 'cashback_support'));
    } else {
        showNotification('Напишите в поддержку в Telegram');
    }
}

function switchToSeller() {
    becomeSeller();
}

// Продавец: создание задания
function openCreateListing() {
    showNotification('Создание заданий — скоро в приложении!');
    // TODO: Модальное окно создания
}

// Продавец: мои задания
async function openMyListings() {
    const listings = await loadMySellerListings();
    showNotification(`У вас ${listings.length} ${pluralize(listings.length, 'задание', 'задания', 'заданий')}`);
}

// Продавец: проверка выполнений
async function openPendingReviews() {
    const tasks = await loadPendingTasks();
    showNotification(`На проверке: ${tasks.length} ${pluralize(tasks.length, 'выполнение', 'выполнения', 'выполнений')}`);
}

// Пополнение баланса продавца
async function openDeposit() {
    const amount = prompt('Сумма пополнения (₽):');
    if (!amount || isNaN(parseInt(amount))) return;

    try {
        await apiRequest('/api/deposit', {
            method: 'POST',
            body: JSON.stringify({ amount: parseInt(amount) })
        });
        showNotification('Заявка отправлена админу');
    } catch (error) { }
}

// ========== УТИЛИТЫ ==========
function formatNumber(num) {
    return (num || 0).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
}

function formatDate(date) {
    const d = new Date(date);
    const now = new Date();
    const diff = now - d;

    if (diff < 60000) return 'Только что';
    if (diff < 3600000) return `${Math.floor(diff / 60000)} мин назад`;
    if (diff < 86400000) return 'Сегодня, ' + d.toLocaleTimeString('ru', { hour: '2-digit', minute: '2-digit' });
    if (diff < 172800000) return 'Вчера';
    return d.toLocaleDateString('ru');
}

function pluralize(n, one, few, many) {
    const mod10 = n % 10;
    const mod100 = n % 100;
    if (mod100 >= 11 && mod100 <= 19) return many;
    if (mod10 === 1) return one;
    if (mod10 >= 2 && mod10 <= 4) return few;
    return many;
}

function hapticFeedback(type = 'impact') {
    if (tg?.HapticFeedback) {
        switch (type) {
            case 'success':
                tg.HapticFeedback.notificationOccurred('success');
                break;
            case 'error':
                tg.HapticFeedback.notificationOccurred('error');
                break;
            default:
                tg.HapticFeedback.impactOccurred('medium');
        }
    } else if (navigator.vibrate) {
        navigator.vibrate(type === 'error' ? [50, 30, 50] : 20);
    }
}

function showLoading(elementId, show) {
    const el = document.getElementById(elementId);
    if (!el) return;
    if (show) {
        el.classList.add('loading');
    } else {
        el.classList.remove('loading');
    }
}

function showNotification(message, type = 'success') {
    // Удаляем старые
    document.querySelectorAll('.notification').forEach(n => n.remove());

    const notification = document.createElement('div');
    notification.className = `notification ${type}`;

    const icon = type === 'error' ? '❌' : '✅';
    const bgColor = type === 'error'
        ? 'linear-gradient(135deg, #e17055, #d63031)'
        : 'linear-gradient(135deg, #00b894, #55efc4)';

    notification.innerHTML = `
        <span class="notification-icon">${icon}</span>
        <span class="notification-text">${message}</span>
    `;

    notification.style.cssText = `
        position: fixed;
        top: 20px;
        left: 50%;
        transform: translateX(-50%) translateY(-100px);
        background: ${bgColor};
        color: white;
        padding: 14px 24px;
        border-radius: 50px;
        display: flex;
        align-items: center;
        gap: 10px;
        font-size: 14px;
        font-weight: 600;
        box-shadow: 0 10px 40px rgba(0, 0, 0, 0.3);
        z-index: 3000;
        transition: transform 0.5s cubic-bezier(0.68, -0.55, 0.265, 1.55);
        max-width: 90%;
        text-align: center;
    `;

    document.body.appendChild(notification);

    requestAnimationFrame(() => {
        notification.style.transform = 'translateX(-50%) translateY(0)';
    });

    setTimeout(() => {
        notification.style.transform = 'translateX(-50%) translateY(-100px)';
        setTimeout(() => notification.remove(), 500);
    }, 3000);
}

// ========== НАВИГАЦИЯ ==========
document.querySelectorAll('.nav-item').forEach(item => {
    item.addEventListener('click', () => {
        const page = item.dataset.page;
        if (page === currentPage) return;

        document.querySelectorAll('.nav-item').forEach(i => i.classList.remove('active'));
        document.querySelectorAll('.page').forEach(p => p.classList.remove('active'));

        item.classList.add('active');
        document.getElementById(page + '-page').classList.add('active');
        currentPage = page;

        // Загружаем данные
        if (page === 'wallet') {
            loadTransactions();
        } else if (page === 'profile') {
            loadUserData();
        }

        hapticFeedback();
    });
});

// Категории
document.querySelectorAll('.category-btn').forEach(btn => {
    btn.addEventListener('click', () => {
        document.querySelectorAll('.category-btn').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        loadListings(btn.dataset.category);
        hapticFeedback();
    });
});

// Форма вывода
document.getElementById('withdraw-amount')?.addEventListener('input', (e) => {
    const amount = parseInt(e.target.value) || 0;
    const commission = Math.ceil(amount * 0.02);
    const final = Math.max(0, amount - commission);
    const finalEl = document.getElementById('withdraw-final');
    if (finalEl) finalEl.textContent = `${formatNumber(final)} ₽`;
});

document.getElementById('withdraw-card')?.addEventListener('input', (e) => {
    let value = e.target.value.replace(/\D/g, '').slice(0, 16);
    value = value.replace(/(.{4})/g, '$1 ').trim();
    e.target.value = value;
});

// ========== ИНИЦИАЛИЗАЦИЯ ==========
async function init() {
    console.log('🚀 CashBack Hub загружается...');

    try {
        await loadUserData();
        await loadListings();

        if (tg) {
            console.log('📱 Telegram WebApp: OK');
        } else {
            console.log('🖥️ Браузерный режим');
        }

        console.log('✅ CashBack Hub готов!');
    } catch (error) {
        console.error('Init error:', error);
    }
}

// Запуск
if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
} else {
    init();
}
