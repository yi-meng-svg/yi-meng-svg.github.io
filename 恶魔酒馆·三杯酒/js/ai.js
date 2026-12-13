const AIDecisionEngine = {
    //将数值限制在[min, max]区间内
    clamp(value, min, max) {
        return Math.min(max, Math.max(min, value));
    },

    //血量相关判断
    calcHealthWeightA(currentHp,maxHp) {
        if (!maxHp || maxHp <= 0) return 0;
        const x = this.clamp(currentHp/maxHp, 0, 1);
        let a = 0;
        //判断血量区间
        if (x > 0 && x <= 0.5) {
            a = 5 * (1 - x);
        } else if (x > 0.5 && x <= 0.75) {
            a = 1 - x;
        } else if (x > 0.75 && x <= 1) {
            a = 0.5 * (1 - x);
        }
        return this.clamp(a, 0, 1);//截断a的上限防止计算出错(虽然不知道为什么会这样，但是写了)
    },

    //酒组危险度权重
    calcCupDangerWeightB(cupDamages) {
        //防止传回数据出错
        if (!Array.isArray(cupDamages) || cupDamages.length === 0) return 0;
        const validValues = cupDamages.filter((v) => typeof v === 'number' && !Number.isNaN(v));
        if (validValues.length === 0) return 0;
        //找到最大值和总伤害
        const maxDamage = Math.max(...validValues);
        const totalDamage = validValues.reduce((sum, v) => sum + v, 0);
        //最大值x权重
        let x = 0.1;
        if (maxDamage >= 9) {
            x = AI_WEIGHT_CONFIG.cupMaxDamageMap[9];
        } else if (maxDamage >= 5) {
            x = AI_WEIGHT_CONFIG.cupMaxDamageMap[5];
        } else {
            x = AI_WEIGHT_CONFIG.cupMaxDamageMap[1];
        }
        //总和y权重
        let y = 0.5;
        if (totalDamage >= 20) {
            y = 1.0;
        } else if (totalDamage >= 12) {
            y = 0.8;
        } else {
            y = 0.5;
        }
        //总权重
        return this.clamp(x * y, 0, 1);
    },

    //手牌权重
    calcSpecialCardWeightC(playerHand) {
        //防止传回数据出错
        if (!Array.isArray(playerHand) || playerHand.length === 0) return 0;
        //获取手牌信息
        const specialIds = new Set(GAME_CONSTANTS.SPECIAL_CARD_IDS);
        let specialCount = 0;
        //获取特殊牌数
        for (const card of playerHand) {
            const cardId = typeof card === 'number' ? card : card && card.id;
            if (specialIds.has(cardId)) {
                specialCount += 1;
            }
        }
        //计算权重
        if (specialCount <= 0) return 0;
        const effectiveCount = Math.min(    //Math.min(A,B)是取小者
            specialCount,
            AI_WEIGHT_CONFIG.maxSpecialCardCountForWeight
        );
        return this.clamp(AI_WEIGHT_CONFIG.specialCardStep * effectiveCount, 0, 1);
    },

    //所选酒杯权重
    calcSelectedCupWeightD(selectedCupDamage) {
        //防止传回数据出错
        if (typeof selectedCupDamage !== 'number' || Number.isNaN(selectedCupDamage)) {
            return 0;
        }
        //所选酒被抢概率权重
        if (selectedCupDamage <= 1) {
            return AI_WEIGHT_CONFIG.selectedCupDamageMap[1];
        }
        if (selectedCupDamage < 7) {
            return AI_WEIGHT_CONFIG.selectedCupDamageMap[5];
        }
        return AI_WEIGHT_CONFIG.selectedCupDamageMap[9];
    },
    //权重汇总转化为{abcd}
    evaluateFactors({
        aiHp,
        aiMaxHp,
        cupDamages,
        playerHand,
        selectedCupDamage
    }) {
        const a = this.calcHealthWeightA(aiHp, aiMaxHp);
        const b = this.calcCupDangerWeightB(cupDamages);
        const c = this.calcSpecialCardWeightC(playerHand);
        const d = this.calcSelectedCupWeightD(selectedCupDamage);
        return { a, b, c, d };
    },
    //计算AI行动概率
    calcActionProbabilities(factors) {
        //拆分变量
        const { a, b, c, d } = factors;
        const { replaceCups, replacePlayerHand, stealSelectedCup } = AI_WEIGHT_CONFIG.actionProbWeights;
        //计算权重(换杯,换牌,抢杯)
        const replaceCupsProb = this.clamp(
            replaceCups.a * a + replaceCups.b * b + replaceCups.c * c,
            0,
            1
        );
        const replacePlayerHandProb = this.clamp(
            replacePlayerHand.a * a + replacePlayerHand.b * b + replacePlayerHand.c * c,
            0,
            1
        );
        const stealSelectedCupProb = this.clamp(
            stealSelectedCup.a * a + stealSelectedCup.d * d,
            0,
            1
        );
        //打包返回
        return {
            replaceCupsProb,
            replacePlayerHandProb,
            stealSelectedCupProb
        };
    },

    //随机数抽取
    rollProbability(probability, rng = Math.random) {
        const p = this.clamp(probability, 0, 1);
        return rng() < p;
    },

    decidePreOperation({
        aiHp,
        aiMaxHp,
        cupDamages,
        playerHand,
        difficultyConfig,
        rng = Math.random
    }) {
        const canSeeCups = !difficultyConfig || difficultyConfig.cupVision > 0;
        const canSeeHand = !difficultyConfig || difficultyConfig.handVision > 0;
        const factors = this.evaluateFactors({
            aiHp,
            aiMaxHp,
            cupDamages: canSeeCups ? cupDamages : [],
            playerHand: canSeeHand ? playerHand : [],
            selectedCupDamage: null
        });
        const baseProbs = this.calcActionProbabilities(factors);
        const cupCoeff = difficultyConfig ? difficultyConfig.cupReplaceCoeff : 1;
        const handCoeff = difficultyConfig ? difficultyConfig.handReplaceCoeff : 1;

        const replaceCupsProb = this.clamp(baseProbs.replaceCupsProb * cupCoeff, 0, 1);
        const replaceHandProb = this.clamp(baseProbs.replacePlayerHandProb * handCoeff, 0, 1);

        return {
            shouldReplaceCups: this.rollProbability(replaceCupsProb, rng),
            shouldReplaceHand: this.rollProbability(replaceHandProb, rng),
            replaceCupsProb,
            replaceHandProb
        };
    },

    //抢酒相关
    decideCupAction({
        aiHp,
        aiMaxHp,
        cupDamages,
        playerHand,
        selectedCupIndex,
        stealDisabled = false,
        difficultyConfig = null,
        excludedIndices = [],
        knownIndices = null,
        rng = Math.random
    })
    {
        const canSeeHand = !difficultyConfig || difficultyConfig.handVision > 0;
        const factors = this.evaluateFactors({
            aiHp,
            aiMaxHp,
            cupDamages,
            playerHand: canSeeHand ? playerHand : [],
            selectedCupDamage: cupDamages[selectedCupIndex]
        });
        const probs = this.calcActionProbabilities(factors);
        const canStealByDiff = !difficultyConfig || difficultyConfig.canSteal;
        const stealCoeff = difficultyConfig ? difficultyConfig.stealCoeff : 1;
        const effectiveStealProb = this.clamp(probs.stealSelectedCupProb * stealCoeff, 0, 1);
        const shouldSteal = !stealDisabled
            && canStealByDiff
            && selectedCupIndex !== null
            && selectedCupIndex !== undefined
            && this.rollProbability(effectiveStealProb, rng);

        //触发抢夺
        if (shouldSteal) {
            return {
                shouldSteal: true,
                chosenCupIndex: selectedCupIndex,
                probability: effectiveStealProb
            };
        }

        // 未触发抢夺：从剩余可用酒杯中按 AI 已知信息选择最低扣血量；未知时随机
        const excludedSet = new Set(excludedIndices);
        const availableIndices = [];
        cupDamages.forEach((dmg, idx) => {
            if (!excludedSet.has(idx) && typeof dmg === 'number' && !Number.isNaN(dmg)) {
                availableIndices.push(idx);
            }
        });

        const knownSet = Array.isArray(knownIndices) ? new Set(knownIndices) : null;
        const candidateKnown = knownSet
            ? availableIndices.filter((idx) => knownSet.has(idx))
            : availableIndices;

        let bestIndex = availableIndices.length > 0 ? availableIndices[0] : 0;
        if (candidateKnown.length > 0) {
            let lowestDamage = Infinity;
            candidateKnown.forEach((idx) => {
                if (cupDamages[idx] < lowestDamage) {
                    lowestDamage = cupDamages[idx];
                    bestIndex = idx;
                }
            });
        } else if (availableIndices.length > 0) {
            bestIndex = availableIndices[Math.floor(rng() * availableIndices.length)];
        }

        return {
            shouldSteal: false,
            chosenCupIndex: bestIndex,
            probability: effectiveStealProb
        };
    }
};