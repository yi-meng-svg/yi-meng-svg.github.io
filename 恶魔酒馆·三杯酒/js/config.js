const GAME_CONSTANTS = Object.freeze({
    INITIAL_MAX_HP: 100,//初始血量
    INITIAL_HAND_COUNT: 3,//开局手牌数
    MAX_HAND_COUNT: 5,//同时持有手牌上限

    //酒杯抽取设定
    CUP_DAMAGE_TIERS: Object.freeze([9, 5, 1]),
    CUP_BASE_PROBABILITIES: Object.freeze([0.2, 0.3, 0.5]),
    CUPS_PER_ROUND: 3,

    MIN_DRINK_PER_SIDE: 1,//单人饮酒量最小值
    MAX_TOTAL_DRINK_NORMAL: 3,//两人饮酒之和最大值
    MAX_TOTAL_DRINK_BROKEN_CUP: 2,//破坏酒杯后两人饮酒之和最大值

    // 特殊手牌编号：3、4、5、6、10 号
    SPECIAL_CARD_IDS: Object.freeze([3, 4, 5, 6, 10]),

    //增伤牌组
    BOOST_CARD_POOL: Object.freeze([
        //牌号，翻倍量，抽取权重
        { cardId: 4, multiplier: 2, weight: 0.5 },
        { cardId: 5, multiplier: 5, weight: 0.3 },
        { cardId: 6, multiplier: 10, weight: 0.2 }
    ]),

    CARD_7_CONFIG: Object.freeze({  //七号牌
        healValue: 5,//加血量
        damageValue: -5,//扣血量
        probabilities: Object.freeze([0.5, 0.5])//抽取权重
    }),

    CARD_10_CONFIG: Object.freeze({ //十号牌
        selfDamage: 5,//自身扣血量
        difficultyMultipliers: Object.freeze([1, 1, 0.8, 0.5])//扣血权重
    })
});

const DIFFICULTY_CONFIG = Object.freeze({
    //各难度参数
    simple: Object.freeze({
        key: 'simple',
        name: '简单模式',
        refreshFormula: (n) => 10 * (n - 1),//刷新扣血量
        canSecondRefresh: true,//是否允许二次刷新
        cupVision: 0,//酒杯透视权重
        handVision: 0,//手牌透视权重
        viewPlayerInspectedCup: 1,//透视玩家查看的酒
        canSteal: false,//是否抢酒
        stealCoeff: 0,//抢酒权重
        handReplaceCoeff: 0,//手牌替换权重
        cupReplaceCoeff: 0,//酒杯替换权重
        card10Coeff: 1//十号牌伤害权重
    }),
    normal: Object.freeze({
        key: 'normal',
        name: '普通模式',
        refreshFormula: (n) => 15 * (n - 1),
        canSecondRefresh: true,
        cupVision: 0.5,
        handVision: 0,
        viewPlayerInspectedCup: 1,
        canSteal: false,
        stealCoeff: 0,
        handReplaceCoeff: 0,
        cupReplaceCoeff: 0,
        card10Coeff: 1
    }),
    difficult: Object.freeze({
        key: 'difficult',
        name: '困难模式',
        refreshFormula: (n) => 20 * (n - 1),
        canSecondRefresh: true,
        cupVision: 1.0,
        handVision: 1.0,
        viewPlayerInspectedCup: 1,
        canSteal: true,
        stealCoeff: 0.25,
        handReplaceCoeff: 0.5,
        cupReplaceCoeff: 0.5,
        card10Coeff: 0.8
    }),
    extreme: Object.freeze({
        key: 'extreme',
        name: '极端模式',
        refreshFormula: (n) => 0,
        canSecondRefresh: false,
        cupVision: 1.0,
        handVision: 1.0,
        viewPlayerInspectedCup: 1,
        canSteal: true,
        stealCoeff: 0.5,
        handReplaceCoeff: 1.0,
        cupReplaceCoeff: 1.0,
        card10Coeff: 0.5
    })
});

const CARD_CONFIG = Object.freeze([
    /*手牌部分机制
    *targetType：出牌时是否先选一杯酒   'single_cup'/'none'：tre/false
    *disablesSteal：是否禁用抢酒
    *isSpecial：是否为特殊手牌
    */
    Object.freeze({
        id: 1,
        name: '透视酒杯',
        description: '选择一杯酒，透视其具体扣血量。',
        targetType: 'single_cup',
        disablesSteal: false,
        isSpecial: false
    }),
    Object.freeze({
        id: 2,
        name: '再要一杯',
        description: '该回合自己多饮用一杯酒。',
        targetType: 'none',
        disablesSteal: true,
        isSpecial: false
    }),
    Object.freeze({
        id: 3,
        name: '能者多劳',
        description: '该回合对面多饮用一杯酒。',
        targetType: 'none',
        disablesSteal: true,
        isSpecial: true
    }),
    Object.freeze({
        id: 4,
        name: '让我加点料',
        description: '选择一杯酒，使其扣血量 ×2。',
        targetType: 'single_cup',
        disablesSteal: false,
        isSpecial: true
    }),
    Object.freeze({
        id: 5,
        name: '这玩意劲大',
        description: '选择一杯酒，使其扣血量 ×5。',
        targetType: 'single_cup',
        disablesSteal: false,
        isSpecial: true
    }),
    Object.freeze({
        id: 6,
        name: '应该喝不死吧',
        description: '选择一杯酒，使其扣血量 ×10。',
        targetType: 'single_cup',
        disablesSteal: false,
        isSpecial: true
    }),
    Object.freeze({
        id: 7,
        name: '救赎与沉沦',
        description: '选择一杯酒，使其变为“升血”或“扣血”的酒（概率 [0.5, 0.5]，数值 [±5]）。',
        targetType: 'single_cup',
        disablesSteal: false,
        isSpecial: false
    }),
    Object.freeze({
        id: 8,
        name: '喝锤子',
        description: '选择一杯酒，将其破坏（破坏后该回合仍需饮用酒）。',
        targetType: 'single_cup',
        disablesSteal: false,
        isSpecial: false
    }),
    Object.freeze({
        id: 9,
        name: '休息一会',
        description: '该回合可根据当前血量按概率跳过本回合（参考 [100 - n%]）。',
        targetType: 'none',
        disablesSteal: false,
        isSpecial: false
    }),
    Object.freeze({
        id: 10,
        name: '跟你爆了',
        description: '自身扣除 5 血量，根据恶魔当前血量按概率扣除对方血量（恶魔血量越低命中率越高）。',
        targetType: 'none',
        disablesSteal: false,
        isSpecial: true
    })
]);

const AI_WEIGHT_CONFIG = Object.freeze({
    //酒杯组合危险权重
    cupMaxDamageMap: Object.freeze({
        1: 0.1,
        5: 0.5,
        9: 1.0
    }),
    //酒杯组合总和对应的y值
    cupSumTierMap: Object.freeze([
        Object.freeze({ min: 3, max: 11, value: 0.5 }),
        Object.freeze({ min: 12, max: 19, value: 0.8 }),
        Object.freeze({ min: 20, max: 27, value: 1.0 })
    ]),
    //玩家特殊手牌数量对应的权重
    specialCardStep: 0.25,
    maxSpecialCardCountForWeight: 4,
    //玩家所选酒杯扣血量的权重
    selectedCupDamageMap: Object.freeze({
        1: 1.0,
        5: 0.6,
        9: 0.1
    }),
    //总权重计算
    actionProbWeights: Object.freeze({
        replaceCups: Object.freeze({ a: 0.4, b: 0.4, c: 0.2 }),
        replacePlayerHand: Object.freeze({ a: 0.2, b: 0.2, c: 0.6 }),
        stealSelectedCup: Object.freeze({ a: 0.6, d: 0.4 })
    }),
    // AI 触发换牌时替换数量分布（仅替换特殊手牌）
    handReplaceCountPool: Object.freeze([
        Object.freeze({ count: 1, weight: 0.6 }),
        Object.freeze({ count: 2, weight: 0.3 }),
        Object.freeze({ count: 3, weight: 0.1 })
    ])
});
