// js/storage.js
// 统一封装 localStorage 读写，避免键名散落与大小写不一致

const STORAGE_KEYS = Object.freeze({
    DIFFICULTY: 'difficulty'
});

const VALID_DIFFICULTIES = Object.freeze([
    'simple',
    'normal',
    'difficult',
    'extreme'
]);

const StorageHelper = {

    saveDifficulty(difficulty) {
        if (!VALID_DIFFICULTIES.includes(difficulty)) {
            console.warn('[StorageHelper] 无效的难度值，已回退为 normal：', difficulty);
            difficulty = 'normal';
        }
        try {
            localStorage.setItem(STORAGE_KEYS.DIFFICULTY, difficulty);
            return true;
        } catch (err) {
            console.error('[StorageHelper] 保存难度失败：', err);
            return false;
        }
    },

    getDifficulty(fallback = 'normal') {
        const defaultKey = VALID_DIFFICULTIES.includes(fallback) ? fallback : 'normal';
        try {
            const raw = localStorage.getItem(STORAGE_KEYS.DIFFICULTY);
            if (!raw || !VALID_DIFFICULTIES.includes(raw)) {
                return defaultKey;
            }
            return raw;
        } catch (err) {
            console.error('[StorageHelper] 读取难度失败，使用默认值：', err);
            return defaultKey;
        }
    },

    clearDifficulty() {
        try {
            localStorage.removeItem(STORAGE_KEYS.DIFFICULTY);
        } catch (err) {
            console.error('[StorageHelper] 清除难度失败：', err);
        }
    }
};