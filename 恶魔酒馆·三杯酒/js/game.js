// js/game.js
// 核心回合状态机、手牌结算、DOM 渲染与事件绑定

(function () {
    const PHASES = Object.freeze({
        REFRESH: 'refresh',
        CARD_PLAY: 'card_play',
        CUP_SELECT: 'cup_select',
        DISCARD: 'discard',
        ROUND_END: 'round_end',
        GAME_OVER: 'game_over'
    });

    const CARD_MAP = new Map(CARD_CONFIG.map((card) => [card.id, card]));
    const SPECIAL_CARD_SET = new Set(GAME_CONSTANTS.SPECIAL_CARD_IDS);
    const NORMAL_CARD_IDS = CARD_CONFIG.filter((card) => !card.isSpecial).map((card) => card.id);

    const state = {
        diffConfig: DIFFICULTY_CONFIG.normal,
        maxHp: GAME_CONSTANTS.INITIAL_MAX_HP,
        playerHp: GAME_CONSTANTS.INITIAL_MAX_HP,
        aiHp: GAME_CONSTANTS.INITIAL_MAX_HP,
        round: 1,
        phase: PHASES.REFRESH,

        cups: [],
        refreshCount: 0,
        selectedCupIndices: [],
        stolenCupIndex: null,

        playerHand: [],
        pendingCardIndex: null,
        discardSelections: [],

        stealDisabled: false,
        playerExtraDrink: 0,
        aiExtraDrink: 0,
        playerSkipped: false,
        brokenCount: 0,
        roundDrunkSummary: ''
    };

    const dom = {};
    let aiToastTimer = null;

    function cacheDom() {
        dom.playerHpFill = document.getElementById('player-hp-fill');
        dom.playerHpText = document.getElementById('player-hp-text');
        dom.aiHpFill = document.getElementById('ai-hp-fill');
        dom.aiHpText = document.getElementById('ai-hp-text');
        dom.roundIndicator = document.getElementById('round-indicator');
        dom.diffName = document.getElementById('diff-name');
        dom.phaseBanner = document.getElementById('phase-banner');
        dom.tableSummary = document.getElementById('table-summary');
        dom.cupSlots = Array.from(document.querySelectorAll('.cup-slot'));
        dom.btnRefresh = document.getElementById('btn-refresh');
        dom.btnLockCups = document.getElementById('btn-lock-cups');
        dom.btnEndCardPhase = document.getElementById('btn-end-card-phase');
        dom.btnConfirmCup = document.getElementById('btn-confirm-cup');
        dom.btnConfirmDiscard = document.getElementById('btn-confirm-discard');
        dom.btnNextRound = document.getElementById('btn-next-round');
        dom.battleLog = document.getElementById('battle-log');
        dom.handCountText = document.getElementById('hand-count-text');
        dom.handList = document.getElementById('hand-list');
        dom.aiToast = document.getElementById('ai-toast');
        dom.aiActionModal = document.getElementById('ai-action-modal');
        dom.aiActionTitle = document.getElementById('ai-action-title');
        dom.aiActionList = document.getElementById('ai-action-list');
        dom.btnAiActionClose = document.getElementById('btn-ai-action-close');
        dom.resultModal = document.getElementById('result-modal');
        dom.resultTitle = document.getElementById('result-title');
        dom.resultSummary = document.getElementById('result-summary');
        dom.btnRestart = document.getElementById('btn-restart');
        dom.btnBackDifficulty = document.getElementById('btn-back-difficulty');
    }

    function showAiToast(message) {
        if (!dom.aiToast) return;
        dom.aiToast.textContent = message;
        dom.aiToast.classList.add('is-visible');
        if (aiToastTimer) {
            clearTimeout(aiToastTimer);
        }
        aiToastTimer = setTimeout(() => {
            dom.aiToast.classList.remove('is-visible');
            aiToastTimer = null;
        }, 2600);
    }

    function showAiActionModal(title, messages) {
        if (!dom.aiActionModal || !messages || messages.length === 0) return;
        dom.aiActionTitle.textContent = title;
        dom.aiActionList.innerHTML = '';
        messages.forEach((msg) => {
            const li = document.createElement('li');
            li.textContent = `• ${msg}`;
            dom.aiActionList.appendChild(li);
        });
        dom.aiActionModal.classList.add('is-open');
        dom.aiActionModal.setAttribute('aria-hidden', 'false');
    }

    function closeAiActionModal() {
        if (!dom.aiActionModal) return;
        dom.aiActionModal.classList.remove('is-open');
        dom.aiActionModal.setAttribute('aria-hidden', 'true');
    }

    function pickWeighted(items, weightFn) {
        const total = items.reduce((sum, item) => sum + weightFn(item), 0);
        let roll = Math.random() * total;
        for (const item of items) {
            roll -= weightFn(item);
            if (roll <= 0) {
                return item;
            }
        }
        return items[items.length - 1];
    }

    function rollCupDamage() {
        const tiers = GAME_CONSTANTS.CUP_DAMAGE_TIERS;
        const probs = GAME_CONSTANTS.CUP_BASE_PROBABILITIES;
        let roll = Math.random();
        for (let i = 0; i < tiers.length; i += 1) {
            roll -= probs[i];
            if (roll <= 0) {
                return tiers[i];
            }
        }
        return tiers[tiers.length - 1];
    }

    function shuffleCups(cups) {
        for (let i = cups.length - 1; i > 0; i -= 1) {
            const j = Math.floor(Math.random() * (i + 1));
            const temp = cups[i];
            cups[i] = cups[j];
            cups[j] = temp;
        }
        cups.forEach((cup, idx) => {
            cup.index = idx;
        });
    }

    function generateCups() {
        const cups = [];
        for (let i = 0; i < GAME_CONSTANTS.CUPS_PER_ROUND; i += 1) {
            cups.push({
                index: i,
                damage: rollCupDamage(),
                broken: false,
                revealedToPlayer: false,
                revealedToAI: Math.random() < state.diffConfig.cupVision,
                drunkBy: null
            });
        }
        return cups;
    }

    function drawSingleCard() {
        // 4/5/6 号牌归为同组按 [0.5, 0.3, 0.2] 权重抽取，其余非增伤牌等权抽取
        const nonBoostIds = [1, 2, 3, 7, 8, 9, 10];
        const boostGroupWeight = 2.0;
        const totalWeight = nonBoostIds.length + boostGroupWeight;
        const roll = Math.random() * totalWeight;

        let chosenId;
        if (roll < nonBoostIds.length) {
            chosenId = nonBoostIds[Math.floor(roll)];
        } else {
            const picked = pickWeighted(GAME_CONSTANTS.BOOST_CARD_POOL, (item) => item.weight);
            chosenId = picked.cardId;
        }
        return { ...CARD_MAP.get(chosenId) };
    }

    function drawNormalCard() {
        const chosenId = NORMAL_CARD_IDS[Math.floor(Math.random() * NORMAL_CARD_IDS.length)];
        return { ...CARD_MAP.get(chosenId) };
    }

    function clearHandNewFlags() {
        state.playerHand.forEach((card) => {
            delete card.isNew;
        });
    }

    function drawCardsToHand(count, markNew = false) {
        let drawn = 0;
        for (let i = 0; i < count; i += 1) {
            const card = drawSingleCard();
            if (markNew) {
                card.isNew = true;
            }
            state.playerHand.push(card);
            drawn += 1;
        }
        return drawn;
    }

    function addLog(text, type = 'normal') {
        const li = document.createElement('li');
        li.textContent = text;
        if (type !== 'normal') {
            li.classList.add(`log--${type}`);
        }
        dom.battleLog.appendChild(li);
        dom.battleLog.scrollTop = dom.battleLog.scrollHeight;
    }

    function getIntactCups() {
        return state.cups.filter((cup) => !cup.broken);
    }

    function getMaxTotalDrinks() {
        return state.brokenCount > 0
            ? GAME_CONSTANTS.MAX_TOTAL_DRINK_BROKEN_CUP
            : GAME_CONSTANTS.MAX_TOTAL_DRINK_NORMAL;
    }

    function getPlannedDrinks() {
        const playerNeed = state.playerSkipped ? 0 : 1 + state.playerExtraDrink;
        const aiNeed = 1 + state.aiExtraDrink;
        return playerNeed + aiNeed;
    }

    function formatCupValue(damage) {
        if (damage < 0) {
            return `升血 +${Math.abs(damage)}`;
        }
        return `扣血 ${damage}`;
    }

    function formatCompositionText() {
        const counts = new Map();
        state.cups.forEach((cup) => {
            if (cup.broken) return;
            const label = cup.damage < 0 ? `+${Math.abs(cup.damage)}血` : `${cup.damage}伤`;
            counts.set(label, (counts.get(label) || 0) + 1);
        });
        const parts = Array.from(counts.entries()).map(([label, cnt]) => `${label}×${cnt}`);
        const extras = [];
        if (state.stealDisabled) extras.push('本回合禁抢酒');
        if (state.playerSkipped) extras.push('你已跳过饮酒');
        if (state.playerExtraDrink > 0) extras.push(`你多饮 ${state.playerExtraDrink} 杯`);
        if (state.aiExtraDrink > 0) extras.push(`恶魔多饮 ${state.aiExtraDrink} 杯`);

        const prefix = state.phase === PHASES.REFRESH
            ? `当前初始酒组（确认后将打乱位置）：${parts.join('、') || '无'}`
            : `当前酒桌酒液分布（位置未知）：${parts.join('、') || '无'}`;
        return extras.length > 0 ? `${prefix} ｜ 状态：${extras.join('，')}` : prefix;
    }

    function getNextRefreshCost() {
        const nextN = state.refreshCount + 1;
        return state.diffConfig.refreshFormula(nextN);
    }

    function canRefreshCups() {
        if (state.phase !== PHASES.REFRESH) return false;
        if (state.refreshCount >= 1 && !state.diffConfig.canSecondRefresh) return false;
        const cost = getNextRefreshCost();
        return state.playerHp > cost;
    }

    function canPlayCard(card) {
        if (state.phase !== PHASES.CARD_PLAY) return false;
        const intactCount = getIntactCups().length;

        if (card.id === 2) {
            if (state.playerSkipped) return false;
            return getPlannedDrinks() + 1 <= getMaxTotalDrinks()
                && intactCount >= getPlannedDrinks() + 1;
        }
        if (card.id === 3) {
            return getPlannedDrinks() + 1 <= getMaxTotalDrinks()
                && intactCount >= getPlannedDrinks() + 1;
        }
        if (card.id === 8) {
            // 破坏酒杯后累计饮酒上限降至 2，需保证剩余完好酒杯足够双方饮用
            const requiredAfterBreak = Math.max(getPlannedDrinks(), state.playerSkipped ? 1 : 2);
            return state.brokenCount === 0
                && getPlannedDrinks() <= GAME_CONSTANTS.MAX_TOTAL_DRINK_BROKEN_CUP
                && intactCount - 1 >= requiredAfterBreak;
        }
        if (card.id === 9) {
            return !state.playerSkipped;
        }
        return true;
    }

    function startNewGame() {
        const diffKey = typeof StorageHelper !== 'undefined'
            ? StorageHelper.getDifficulty('normal')
            : 'normal';
        state.diffConfig = DIFFICULTY_CONFIG[diffKey] || DIFFICULTY_CONFIG.normal;

        state.maxHp = GAME_CONSTANTS.INITIAL_MAX_HP;
        state.playerHp = state.maxHp;
        state.aiHp = state.maxHp;
        state.round = 1;
        state.playerHand = [];
        dom.battleLog.innerHTML = '';
        closeAiActionModal();
        dom.resultModal.classList.remove('is-open');
        dom.resultModal.setAttribute('aria-hidden', 'true');

        drawCardsToHand(GAME_CONSTANTS.INITIAL_HAND_COUNT);
        addLog(`对局开始！当前难度：${state.diffConfig.name}，已发放 ${state.playerHand.length} 张初始手牌。`, 'warn');
        startRound();
    }

    function startRound() {
        state.phase = PHASES.REFRESH;
        state.cups = generateCups();
        state.refreshCount = 0;
        state.selectedCupIndices = [];
        state.stolenCupIndex = null;
        state.pendingCardIndex = null;
        state.discardSelections = [];
        clearHandNewFlags();
        state.stealDisabled = false;
        state.playerExtraDrink = 0;
        state.aiExtraDrink = 0;
        state.playerSkipped = false;
        state.brokenCount = 0;
        state.roundDrunkSummary = '';

        addLog(`—— 第 ${state.round} 回合开始 ——`);
        render();
    }

    function handleRefreshCups() {
        if (!canRefreshCups()) return;
        const cost = getNextRefreshCost();
        state.refreshCount += 1;
        if (cost > 0) {
            state.playerHp = Math.max(0, state.playerHp - cost);
            addLog(`第 ${state.refreshCount} 次刷新酒杯，扣除 ${cost} HP。`, 'danger');
        } else {
            addLog('使用了本回合首次免费刷新。', 'warn');
        }
        state.cups = generateCups();
        render();
    }

    function handleLockCups() {
        if (state.phase !== PHASES.REFRESH) return;
        shuffleCups(state.cups);
        addLog('已确认酒杯组合，三杯酒位置已打乱并盖牌。');
        runAIPreOperation();
        state.phase = PHASES.CARD_PLAY;
        render();
    }

    function runAIPreOperation() {
        const cupDamages = state.cups.map((c) => c.damage);
        const decision = AIDecisionEngine.decidePreOperation({
            aiHp: state.aiHp,
            aiMaxHp: state.maxHp,
            cupDamages,
            playerHand: state.playerHand,
            difficultyConfig: state.diffConfig
        });

        const notices = [];
        if (decision.shouldReplaceCups) {
            state.cups = generateCups();
            addLog(`恶魔发动预操作（概率 ${Math.round(decision.replaceCupsProb * 100)}%）：替换了桌上的酒杯组合！`, 'ai');
            notices.push('恶魔替换了桌上的酒杯组合！');
        }
        const specialIndices = [];
        state.playerHand.forEach((card, idx) => {
            if (SPECIAL_CARD_SET.has(card.id)) {
                specialIndices.push(idx);
            }
        });
        if (decision.shouldReplaceHand && specialIndices.length > 0) {
            const rolledObj = pickWeighted(AI_WEIGHT_CONFIG.handReplaceCountPool, (item) => item.weight);
            const rolledCount = rolledObj.count;
            const actualCount = Math.min(rolledCount, specialIndices.length);

            // 打乱特殊手牌索引后抽取 actualCount 张进行替换
            for (let i = specialIndices.length - 1; i > 0; i -= 1) {
                const j = Math.floor(Math.random() * (i + 1));
                const tmp = specialIndices[i];
                specialIndices[i] = specialIndices[j];
                specialIndices[j] = tmp;
            }
            const targetSet = new Set(specialIndices.slice(0, actualCount));
            const replacedNames = [];
            state.playerHand = state.playerHand.map((card, idx) => {
                if (targetSet.has(idx)) {
                    const normalCard = drawNormalCard();
                    replacedNames.push(`【${card.name}】→【${normalCard.name}】`);
                    return normalCard;
                }
                return card;
            });
            addLog(
                `恶魔发动预操作（概率 ${Math.round(decision.replaceHandProb * 100)}%，抽中替换 ${rolledCount} 张）：实际将 ${replacedNames.length} 张特殊手牌替换为一般手牌（${replacedNames.join('、')}）！`,
                'ai'
            );
            notices.push(`恶魔抽中替换 ${rolledCount} 张牌，将你的 ${replacedNames.length} 张特殊手牌替换为了一般手牌：${replacedNames.join('、')}`);
        }
        if (notices.length > 0) {
            showAiActionModal('恶魔发动预操作！', notices);
        }
    }

    function consumeCard(handIndex) {
        state.playerHand.splice(handIndex, 1);
        state.pendingCardIndex = null;
    }

    function getRequiredDiscardCount() {
        return Math.max(0, state.playerHand.length - GAME_CONSTANTS.MAX_HAND_COUNT);
    }

    function toggleDiscardSelection(handIndex) {
        const required = getRequiredDiscardCount();
        if (required <= 0) return;

        const existingPos = state.discardSelections.indexOf(handIndex);
        if (existingPos !== -1) {
            state.discardSelections.splice(existingPos, 1);
        } else if (required === 1) {
            state.discardSelections = [handIndex];
        } else if (state.discardSelections.length < required) {
            state.discardSelections.push(handIndex);
        }
        render();
    }

    function handleConfirmDiscard() {
        if (state.phase !== PHASES.DISCARD) return;
        const required = getRequiredDiscardCount();
        if (state.discardSelections.length !== required) return;

        const discardSet = new Set(state.discardSelections);
        const discardedNames = [];
        state.playerHand = state.playerHand.filter((card, idx) => {
            if (discardSet.has(idx)) {
                discardedNames.push(`【${card.name}】`);
                return false;
            }
            return true;
        });

        state.discardSelections = [];
        clearHandNewFlags();
        addLog(`已弃置手牌：${discardedNames.join('、')}，当前手牌 ${state.playerHand.length}/${GAME_CONSTANTS.MAX_HAND_COUNT}。`, 'warn');

        state.round += 1;
        startRound();
    }

    function handleCardClick(handIndex) {
        if (state.phase === PHASES.DISCARD) {
            toggleDiscardSelection(handIndex);
            return;
        }
        if (state.phase !== PHASES.CARD_PLAY) return;
        const card = state.playerHand[handIndex];
        if (!card || !canPlayCard(card)) return;

        if (card.targetType === 'single_cup') {
            if (state.pendingCardIndex === handIndex) {
                state.pendingCardIndex = null;
            } else {
                state.pendingCardIndex = handIndex;
            }
            render();
            return;
        }

        // 无目标卡牌直接触发
        executeNoTargetCard(handIndex, card);
    }

    function executeNoTargetCard(handIndex, card) {
        consumeCard(handIndex);

        if (card.id === 2) {
            state.playerExtraDrink += 1;
            state.stealDisabled = true;
            addLog(`使用【${card.name}】：本回合你需多饮用 1 杯酒，恶魔本回合无法抢酒。`, 'warn');
        } else if (card.id === 3) {
            state.aiExtraDrink += 1;
            state.stealDisabled = true;
            addLog(`使用【${card.name}】：本回合恶魔需多饮用 1 杯酒，恶魔本回合无法抢酒。`, 'warn');
        } else if (card.id === 9) {
            const skipProb = AIDecisionEngine.clamp(1 - state.playerHp / state.maxHp, 0, 1);
            const success = Math.random() < skipProb;
            if (success) {
                state.playerSkipped = true;
                addLog(`使用【${card.name}】（跳过概率 ${Math.round(skipProb * 100)}%）：判定成功！本回合你无需饮酒。`, 'heal');
            } else {
                addLog(`使用【${card.name}】（跳过概率 ${Math.round(skipProb * 100)}%）：判定失败，仍需正常饮酒。`, 'warn');
            }
        } else if (card.id === 10) {
            const selfDamage = GAME_CONSTANTS.CARD_10_CONFIG.selfDamage;
            state.playerHp = Math.max(0, state.playerHp - selfDamage);
            addLog(`使用【${card.name}】：自身扣除 ${selfDamage} HP。`, 'danger');
            if (state.playerHp <= 0) {
                finishGame();
                return;
            }
            // 按恶魔当前血量反比计算命中率：恶魔满血 10%，残血最高 95%
            const hitProb = AIDecisionEngine.clamp(0.95 - 0.85 * (state.aiHp / state.maxHp), 0.1, 0.95);
            const damageToAI = Math.max(1, Math.round(state.playerHp * state.diffConfig.card10Coeff));
            if (Math.random() < hitProb) {
                state.aiHp = Math.max(0, state.aiHp - damageToAI);
                addLog(`【跟你爆了】命中（恶魔 HP ${state.aiHp + damageToAI}/${state.maxHp}，命中率 ${Math.round(hitProb * 100)}%）：恶魔受到 ${damageToAI} 点伤害！`, 'heal');
                if (state.aiHp <= 0) {
                    finishGame();
                    return;
                }
            } else {
                addLog(`【跟你爆了】未命中（恶魔 HP ${state.aiHp}/${state.maxHp}，命中率 ${Math.round(hitProb * 100)}%），恶魔毫发无伤。`, 'warn');
            }
        }

        render();
    }

    function applyTargetCardToCup(cupIndex) {
        const handIndex = state.pendingCardIndex;
        if (handIndex === null) return;
        const card = state.playerHand[handIndex];
        const cup = state.cups[cupIndex];
        if (!card || !cup || cup.broken) return;

        consumeCard(handIndex);
        const cupLabel = `酒杯 ${cupIndex + 1}`;

        if (card.id === 1) {
            cup.revealedToPlayer = true;
            if (state.diffConfig.viewPlayerInspectedCup >= 1) {
                cup.revealedToAI = true;
            }
            addLog(`使用【${card.name}】：透视 ${cupLabel}，内容为【${formatCupValue(cup.damage)}】。`, 'warn');
        } else if (card.id === 4 || card.id === 5 || card.id === 6) {
            const multMap = { 4: 2, 5: 5, 6: 10 };
            const mult = multMap[card.id];
            cup.damage *= mult;
            addLog(`使用【${card.name}】：${cupLabel} 效果 ×${mult}！`, 'danger');
        } else if (card.id === 7) {
            const probs = GAME_CONSTANTS.CARD_7_CONFIG.probabilities;
            const isHeal = Math.random() < probs[0];
            cup.damage = isHeal ? -GAME_CONSTANTS.CARD_7_CONFIG.healValue : -GAME_CONSTANTS.CARD_7_CONFIG.damageValue;
            cup.revealedToPlayer = true;
            cup.revealedToAI = true;
            addLog(`使用【${card.name}】：${cupLabel} 已转化为【${formatCupValue(cup.damage)}】（双方均已可见）。`, isHeal ? 'heal' : 'danger');
        } else if (card.id === 8) {
            cup.broken = true;
            state.brokenCount += 1;
            addLog(`使用【${card.name}】：${cupLabel} 已被破坏！本回合累计饮酒上限降为 2 杯。`, 'warn');
        }

        render();
    }

    function getRequiredCupSelectCount() {
        return state.playerSkipped ? 0 : 1 + state.playerExtraDrink;
    }

    function handleCupClick(cupIndex) {
        const cup = state.cups[cupIndex];
        if (!cup || cup.broken || state.stolenCupIndex === cupIndex) return;

        if (state.phase === PHASES.CARD_PLAY && state.pendingCardIndex !== null) {
            applyTargetCardToCup(cupIndex);
            return;
        }

        if (state.phase === PHASES.CUP_SELECT) {
            const required = getRequiredCupSelectCount();
            const existingPos = state.selectedCupIndices.indexOf(cupIndex);
            if (existingPos !== -1) {
                state.selectedCupIndices.splice(existingPos, 1);
            } else if (required === 1) {
                state.selectedCupIndices = [cupIndex];
            } else if (state.selectedCupIndices.length < required) {
                state.selectedCupIndices.push(cupIndex);
            }
            render();
        }
    }

    function handleEndCardPhase() {
        if (state.phase !== PHASES.CARD_PLAY) return;
        state.pendingCardIndex = null;
        if (state.playerSkipped) {
            resolveRound();
            return;
        }
        state.phase = PHASES.CUP_SELECT;
        render();
    }

    function pickRandomElement(arr) {
        return arr[Math.floor(Math.random() * arr.length)];
    }

    function pickAICupIndex(excludedIndices) {
        const cupDamages = state.cups.map((c) => (c.broken ? null : c.damage));
        const knownIndices = state.cups
            .filter((c) => !c.broken && c.revealedToAI)
            .map((c) => c.index);

        const decision = AIDecisionEngine.decideCupAction({
            aiHp: state.aiHp,
            aiMaxHp: state.maxHp,
            cupDamages,
            playerHand: state.playerHand,
            selectedCupIndex: null,
            stealDisabled: true,
            difficultyConfig: state.diffConfig,
            excludedIndices,
            knownIndices
        });
        return decision.chosenCupIndex;
    }

    function applyCupDrinkEffect(cup, drinker) {
        cup.drunkBy = drinker;
        if (drinker === 'player') {
            state.playerHp = AIDecisionEngine.clamp(state.playerHp - cup.damage, 0, state.maxHp);
        } else {
            state.aiHp = AIDecisionEngine.clamp(state.aiHp - cup.damage, 0, state.maxHp);
        }
    }

    function resolveRound() {
        const requiredCups = getRequiredCupSelectCount();
        if (!state.playerSkipped && state.selectedCupIndices.length !== requiredCups) return;

        const brokenIndices = state.cups.filter((c) => c.broken).map((c) => c.index);
        const cupDamages = state.cups.map((c) => (c.broken ? null : c.damage));
        const knownIndices = state.cups
            .filter((c) => !c.broken && c.revealedToAI)
            .map((c) => c.index);

        const playerCups = [];
        const aiCups = [];

        if (state.playerSkipped) {
            // 玩家跳过本回合，恶魔饮用其所需杯数
            const aiCount = 1 + state.aiExtraDrink;
            for (let i = 0; i < aiCount; i += 1) {
                const chosen = pickAICupIndex([...brokenIndices, ...aiCups]);
                aiCups.push(chosen);
            }
        } else if (state.stolenCupIndex !== null) {
            // 被抢酒后的重新选择结算：恶魔拿走先前抢夺的酒杯，玩家饮用重新选择的酒杯
            aiCups.push(state.stolenCupIndex);
            playerCups.push(...state.selectedCupIndices);
        } else {
            const firstSelected = state.selectedCupIndices[0];
            const aiDecision = AIDecisionEngine.decideCupAction({
                aiHp: state.aiHp,
                aiMaxHp: state.maxHp,
                cupDamages,
                playerHand: state.playerHand,
                selectedCupIndex: firstSelected,
                stealDisabled: state.stealDisabled,
                difficultyConfig: state.diffConfig,
                excludedIndices: brokenIndices,
                knownIndices
            });

            if (aiDecision.shouldSteal) {
                state.stolenCupIndex = firstSelected;
                state.selectedCupIndices = [];
                const stealMsg = `恶魔抢走了你选中的酒杯 ${firstSelected + 1}！请从剩余酒杯中重新选择你要饮用的酒。`;
                addLog(
                    `恶魔抢走了你选中的酒杯 ${firstSelected + 1}（概率 ${Math.round(aiDecision.probability * 100)}%）！请重新选择其余酒杯。`,
                    'ai'
                );
                showAiActionModal('恶魔抢夺了酒杯！', [stealMsg]);
                render();
                return;
            }

            playerCups.push(...state.selectedCupIndices);
            const aiNeed = 1 + state.aiExtraDrink;
            for (let i = 0; i < aiNeed; i += 1) {
                const chosen = pickAICupIndex([...brokenIndices, ...playerCups, ...aiCups]);
                aiCups.push(chosen);
            }
        }

        // 结算饮酒伤害并公开本轮酒杯真相
        state.cups.forEach((cup) => {
            cup.revealedToPlayer = true;
        });

        playerCups.forEach((idx) => {
            const cup = state.cups[idx];
            applyCupDrinkEffect(cup, 'player');
            addLog(`你饮用了酒杯 ${idx + 1}（${formatCupValue(cup.damage)}），当前 HP：${state.playerHp}。`, cup.damage < 0 ? 'heal' : 'danger');
        });

        aiCups.forEach((idx) => {
            const cup = state.cups[idx];
            applyCupDrinkEffect(cup, 'ai');
            addLog(`恶魔饮用了酒杯 ${idx + 1}（${formatCupValue(cup.damage)}），恶魔 HP：${state.aiHp}。`, 'ai');
        });

        // 胜负判定
        if (state.playerHp <= 0 || state.aiHp <= 0) {
            finishGame();
            return;
        }

        if (state.stolenCupIndex === null && aiCups.length > 0) {
            const aiDrinkText = aiCups
                .map((idx) => `酒杯 ${idx + 1}（${formatCupValue(state.cups[idx].damage)}）`)
                .join('、');
            showAiToast(`恶魔饮用了 ${aiDrinkText}`);
        }

        // 抽取手牌：按玩家本回合饮酒杯数抽取（允许暂超上限，超出部分需选择弃牌）
        clearHandNewFlags();
        const drawnCount = drawCardsToHand(playerCups.length, true);
        if (playerCups.length > 0) {
            addLog(`本回合你饮用了 ${playerCups.length} 杯酒，抽取 ${drawnCount} 张手牌（当前手牌 ${state.playerHand.length}/${GAME_CONSTANTS.MAX_HAND_COUNT}）。`);
        } else {
            addLog('本回合你未饮酒，未抽取新手牌。');
        }

        const excess = getRequiredDiscardCount();
        if (excess > 0) {
            state.discardSelections = [];
            state.roundDrunkSummary = `手牌超出上限 ${GAME_CONSTANTS.MAX_HAND_COUNT} 张，请选择 ${excess} 张手牌弃置。`;
            state.phase = PHASES.DISCARD;
            addLog(`手牌达到 ${state.playerHand.length} 张（上限 ${GAME_CONSTANTS.MAX_HAND_COUNT}），请选择 ${excess} 张手牌抛弃。`, 'warn');
            render();
            return;
        }

        state.roundDrunkSummary = `回合结算完成：你饮用 ${playerCups.length} 杯，恶魔饮用 ${aiCups.length} 杯。`;
        state.phase = PHASES.ROUND_END;
        render();
    }

    function handleNextRound() {
        if (state.phase !== PHASES.ROUND_END) return;
        state.round += 1;
        startRound();
    }

    function finishGame() {
        state.phase = PHASES.GAME_OVER;
        closeAiActionModal();
        state.cups.forEach((cup) => {
            cup.revealedToPlayer = true;
        });

        let title = '对局结束';
        let summary = '';
        if (state.playerHp <= 0 && state.aiHp <= 0) {
            title = '同归于尽';
            summary = `双方在第 ${state.round} 回合同时倒下（难度：${state.diffConfig.name}）。`;
        } else if (state.playerHp <= 0) {
            title = '挑战失败';
            summary = `你在第 ${state.round} 回合倒在了酒桌上，恶魔剩余 ${state.aiHp} HP（难度：${state.diffConfig.name}）。`;
        } else {
            title = '挑战成功';
            summary = `你在第 ${state.round} 回合灌倒了恶魔！剩余 ${state.playerHp} HP（难度：${state.diffConfig.name}）。`;
        }

        dom.resultTitle.textContent = title;
        dom.resultSummary.textContent = summary;
        dom.resultModal.classList.add('is-open');
        dom.resultModal.setAttribute('aria-hidden', 'false');
        render();
    }

    function getPhaseBannerText() {
        if (state.phase === PHASES.REFRESH) {
            return '阶段 1/3：刷新酒杯阶段 — 查看组合后可刷新，或确认酒杯组合进入出牌';
        }
        if (state.phase === PHASES.CARD_PLAY) {
            if (state.pendingCardIndex !== null) {
                const card = state.playerHand[state.pendingCardIndex];
                return `已选择【${card.name}】：请点击目标酒杯（再次点击卡牌可取消）`;
            }
            return '阶段 2/3：使用手牌阶段 — 可使用手牌调整局势，或点击“结束出牌”去选酒';
        }
        if (state.phase === PHASES.CUP_SELECT) {
            const req = getRequiredCupSelectCount();
            if (state.stolenCupIndex !== null) {
                return state.selectedCupIndices.length === 0
                    ? `酒杯 ${state.stolenCupIndex + 1} 已被恶魔抢走！请从剩余酒杯中重新选择 1 杯饮用`
                    : `已重新选中酒杯 ${state.selectedCupIndices[0] + 1} — 点击“饮用所选酒杯”进行结算`;
            }
            if (req > 1) {
                return `阶段 3/3：选择酒杯阶段 — 你使用了【再要一杯】，请点击选择 ${req} 杯酒（已选 ${state.selectedCupIndices.length}/${req}）`;
            }
            return state.selectedCupIndices.length === 0
                ? '阶段 3/3：选择酒杯阶段 — 请点击一杯酒，再点击“饮用所选酒杯”'
                : `已选中酒杯 ${state.selectedCupIndices[0] + 1} — 点击“饮用所选酒杯”进行结算`;
        }
        if (state.phase === PHASES.DISCARD) {
            const need = getRequiredDiscardCount();
            return `弃牌阶段：手牌超出上限，请在下方点击选择 ${need} 张要抛弃的手牌（已选 ${state.discardSelections.length}/${need}）`;
        }
        if (state.phase === PHASES.ROUND_END) {
            return state.roundDrunkSummary || '本回合结算完成，请点击“下一回合”继续';
        }
        return '对局已结束';
    }

    function render() {
        // HUD
        dom.diffName.textContent = state.diffConfig.name;
        dom.roundIndicator.textContent = `第 ${state.round} 回合`;
        dom.playerHpText.textContent = `${state.playerHp}/${state.maxHp}`;
        dom.aiHpText.textContent = `${state.aiHp}/${state.maxHp}`;
        dom.playerHpFill.style.width = `${(state.playerHp / state.maxHp) * 100}%`;
        dom.aiHpFill.style.width = `${(state.aiHp / state.maxHp) * 100}%`;

        // 阶段提示与酒桌分布
        dom.phaseBanner.textContent = getPhaseBannerText();
        dom.tableSummary.textContent = formatCompositionText();

        // 酒杯渲染
        const isTargetingCup = state.phase === PHASES.CARD_PLAY && state.pendingCardIndex !== null;
        dom.cupSlots.forEach((slot, idx) => {
            const cup = state.cups[idx];
            slot.className = 'cup-slot';
            slot.disabled = true;

            if (!cup) return;

            let stateText = '未知酒液';
            let stateClass = 'cup-state';
            let tagText = '';

            if (cup.broken) {
                slot.classList.add('is-broken');
                stateText = '已破坏';
            } else if (state.stolenCupIndex === idx && state.phase === PHASES.CUP_SELECT) {
                slot.classList.add('is-stolen');
                tagText = '已被恶魔抢走';
            } else {
                const isVisibleToPlayer = state.phase === PHASES.REFRESH || cup.revealedToPlayer;
                if (isVisibleToPlayer) {
                    slot.classList.add('is-revealed');
                    stateText = formatCupValue(cup.damage);
                    stateClass += cup.damage < 0 ? ' cup-state--heal' : ' cup-state--danger';
                }
                if (isTargetingCup || state.phase === PHASES.CUP_SELECT) {
                    slot.disabled = false;
                }
                if (isTargetingCup) {
                    slot.classList.add('is-targetable');
                }
                const showSelectedCup = state.phase === PHASES.CUP_SELECT
                    || state.phase === PHASES.ROUND_END
                    || state.phase === PHASES.DISCARD;
                if (showSelectedCup && state.selectedCupIndices.includes(idx)) {
                    slot.classList.add('is-selected');
                }
            }

            if (cup.drunkBy === 'player') {
                tagText = '你已饮用';
            } else if (cup.drunkBy === 'ai') {
                tagText = '恶魔已饮用';
            }

            slot.innerHTML = `
                <span class="cup-title">酒杯 ${idx + 1}</span>
                <span class="${stateClass}">${stateText}</span>
                ${tagText ? `<span class="cup-tag">${tagText}</span>` : ''}
            `;
        });

        // 操作按钮状态
        const nextCost = getNextRefreshCost();
        if (state.refreshCount >= 1 && !state.diffConfig.canSecondRefresh) {
            dom.btnRefresh.textContent = '刷新酒杯（极难不可二次刷新）';
        } else {
            dom.btnRefresh.textContent = nextCost === 0
                ? '刷新酒杯（免费）'
                : `刷新酒杯（-${nextCost} HP）`;
        }
        dom.btnRefresh.disabled = !canRefreshCups();
        dom.btnLockCups.disabled = state.phase !== PHASES.REFRESH;
        dom.btnEndCardPhase.disabled = state.phase !== PHASES.CARD_PLAY;
        dom.btnEndCardPhase.textContent = state.playerSkipped ? '完成出牌并结算' : '结束出牌去选酒';
        const reqCupCount = getRequiredCupSelectCount();
        dom.btnConfirmCup.disabled = state.phase !== PHASES.CUP_SELECT || state.selectedCupIndices.length !== reqCupCount;
        dom.btnConfirmCup.textContent = reqCupCount > 1
            ? `饮用所选酒杯 (${state.selectedCupIndices.length}/${reqCupCount})`
            : '饮用所选酒杯';

        const isRoundEnd = state.phase === PHASES.ROUND_END;
        const isDiscard = state.phase === PHASES.DISCARD;
        const hideNormalActions = isRoundEnd || isDiscard;

        dom.btnRefresh.hidden = hideNormalActions;
        dom.btnLockCups.hidden = hideNormalActions;
        dom.btnEndCardPhase.hidden = hideNormalActions;
        dom.btnConfirmCup.hidden = hideNormalActions;
        dom.btnNextRound.hidden = !isRoundEnd;
        dom.btnConfirmDiscard.hidden = !isDiscard;

        if (isDiscard) {
            const needDiscard = getRequiredDiscardCount();
            dom.btnConfirmDiscard.disabled = state.discardSelections.length !== needDiscard;
            dom.btnConfirmDiscard.textContent = `确认弃牌并进入下一回合 (${state.discardSelections.length}/${needDiscard})`;
        }

        // 手牌区
        const needDiscardCount = getRequiredDiscardCount();
        dom.handCountText.textContent = needDiscardCount > 0
            ? `${state.playerHand.length} / ${GAME_CONSTANTS.MAX_HAND_COUNT}（需抛弃 ${needDiscardCount} 张）`
            : `${state.playerHand.length} / ${GAME_CONSTANTS.MAX_HAND_COUNT}`;
        dom.handList.innerHTML = '';

        if (state.playerHand.length === 0) {
            const emptyEl = document.createElement('div');
            emptyEl.className = 'hand-empty';
            emptyEl.textContent = '当前没有可用手牌';
            dom.handList.appendChild(emptyEl);
        } else {
            state.playerHand.forEach((card, idx) => {
                const btn = document.createElement('button');
                btn.type = 'button';
                btn.className = 'card-item';
                const isDiscardChosen = isDiscard && state.discardSelections.includes(idx);
                if (card.isSpecial) btn.classList.add('is-special');
                if (state.pendingCardIndex === idx) btn.classList.add('is-selected');
                if (isDiscardChosen) btn.classList.add('is-discard-selected');
                btn.disabled = isDiscard ? false : !canPlayCard(card);

                const badges = [];
                if (card.isNew) badges.push('<span class="card-badge card-badge--new">新</span>');
                if (isDiscardChosen) badges.push('<span class="card-badge card-badge--discard">弃牌</span>');
                if (card.isSpecial) badges.push('<span class="card-badge">特殊</span>');
                const badgeHtml = badges.length > 0 ? `<span class="card-badges">${badges.join('')}</span>` : '';

                btn.innerHTML = `
                    <div class="card-title-row">
                        <span>${card.id}. ${card.name}</span>
                        ${badgeHtml}
                    </div>
                    <p class="card-desc">${card.description}</p>
                `;
                btn.addEventListener('click', () => handleCardClick(idx));
                dom.handList.appendChild(btn);
            });
        }
    }

    function bindEvents() {
        dom.btnRefresh.addEventListener('click', handleRefreshCups);
        dom.btnLockCups.addEventListener('click', handleLockCups);
        dom.btnEndCardPhase.addEventListener('click', handleEndCardPhase);
        dom.btnConfirmCup.addEventListener('click', resolveRound);
        dom.btnConfirmDiscard.addEventListener('click', handleConfirmDiscard);
        dom.btnNextRound.addEventListener('click', handleNextRound);
        dom.btnRestart.addEventListener('click', startNewGame);
        dom.btnBackDifficulty.addEventListener('click', () => {
            window.location.href = 'difficulty-selection.html';
        });
        dom.btnAiActionClose.addEventListener('click', closeAiActionModal);
        dom.aiActionModal.addEventListener('click', (event) => {
            if (event.target === dom.aiActionModal) {
                closeAiActionModal();
            }
        });

        dom.cupSlots.forEach((slot) => {
            slot.addEventListener('click', () => {
                const idx = Number(slot.dataset.cupIndex);
                handleCupClick(idx);
            });
        });
    }

    window.addEventListener('DOMContentLoaded', () => {
        cacheDom();
        bindEvents();
        startNewGame();
    });
})();
