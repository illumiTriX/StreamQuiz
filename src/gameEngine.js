const fs = require("fs");

class GameEngine {
  constructor(config, questionsData, leaderboardData, leaderboardPath, onBroadcast) {
    this.config = config;
    this.questionsData = questionsData;
    this.leaderboardData = leaderboardData;
    this.leaderboardPath = leaderboardPath;
    this.onBroadcast = onBroadcast;

    this.session = {
      active: false,
      phase: "idle",
      questionIndex: -1,
      questions: [],
      currentQuestion: null,
      votes: {},
      eliminated: [],
      extraTimeApplied: false,
      timerRemaining: 0,
      timerInterval: null,
      lastSoundEvent: null,
      pool: {
        target: config.game.pool.targetPoints || 2000,
        current: 0,
        contributions: {},
        triggered: false
      },
      roundStats: {}
    };
  }

  triggerSound(type) {
    this.session.lastSoundEvent = { type, ts: Date.now() };
  }

  updateConfig(newConfig) {
    this.config = newConfig;
  }

  updateQuestionsData(newQuestionsData) {
    this.questionsData = newQuestionsData;
  }

  processChatMessage(username, rawText) {
    const cleanUser = String(username || "Viewer").trim() || "Viewer";
    const text = String(rawText || "").trim();

    const riskMatch = text.match(/^!risk\s+([abcd])$/i);
    if (riskMatch) {
      return this.handleVote(cleanUser, riskMatch[1].toUpperCase(), true);
    }

    const voteMatch = text.match(/^!([abcd])$/i);
    if (voteMatch) {
      return this.handleVote(cleanUser, voteMatch[1].toUpperCase(), false);
    }

    const poolMatch = text.match(/^!pool\s+(\d+)$/i);
    if (poolMatch) {
      return this.handlePoolContribution(cleanUser, Number(poolMatch[1]));
    }

    return null;
  }

  ensurePlayer(username) {
    const key = username.toLowerCase();
    if (!this.leaderboardData.players[key]) {
      this.leaderboardData.players[key] = {
        username,
        totalPoints: 0,
        gamesPlayed: 0,
        podiumTop10Count: 0,
        wins: 0
      };
    } else {
      this.leaderboardData.players[key].username = username;
    }

    if (!this.session.roundStats[key]) {
      this.session.roundStats[key] = {
        username,
        points: 0,
        streak: 0,
        maxStreak: 0,
        correctCount: 0,
        totalCorrectTimeMs: 0
      };
    } else {
      this.session.roundStats[key].username = username;
    }
    return { key, round: this.session.roundStats[key], allTime: this.leaderboardData.players[key] };
  }

  pickRandomQuestions({ categoryIds, count }) {
    const pool = [];
    const cats = (this.questionsData.categories || []).filter(
      (c) => !categoryIds || categoryIds.length === 0 || categoryIds.includes(c.id)
    );
    for (const cat of cats) {
      for (const q of cat.questions || []) {
        pool.push({
          ...q,
          categoryId: cat.id,
          categoryName: cat.name
        });
      }
    }

    for (let i = pool.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [pool[i], pool[j]] = [pool[j], pool[i]];
    }

    return pool.slice(0, Math.min(Number(count) || 10, pool.length));
  }

  startRound({ categoryIds, count }) {
    this.clearTimer();
    const picked = this.pickRandomQuestions({ categoryIds, count });
    this.session = {
      active: true,
      phase: "preview",
      questionIndex: picked.length > 0 ? 0 : -1,
      questions: picked,
      currentQuestion: picked[0] || null,
      votes: {},
      eliminated: [],
      extraTimeApplied: false,
      timerRemaining: this.config.game.timerSeconds || 30,
      timerInterval: null,
      lastSoundEvent: { type: "question", ts: Date.now() },
      pool: this.createFreshPool(0),
      roundStats: {}
    };
    this.emitState();
    return this.session;
  }

  createFreshPool(activePlayersCount = 0) {
    const pCfg = this.config.game.pool;
    let target = Number(pCfg.targetPoints) || 2000;
    if (pCfg.dynamicPool && activePlayersCount > 0) {
      target = Math.max(500, activePlayersCount * (Number(pCfg.pointsPerActivePlayer) || 100));
    }
    return {
      target,
      current: 0,
      contributions: {},
      triggered: false
    };
  }

  selectQuestion(index) {
    this.clearTimer();
    if (index < 0 || index >= this.session.questions.length) return;
    this.session.questionIndex = index;
    this.session.currentQuestion = this.session.questions[index];
    this.session.phase = "preview";
    this.session.votes = {};
    this.session.eliminated = [];
    this.session.extraTimeApplied = false;
    this.session.timerRemaining = this.config.game.timerSeconds || 30;
    this.session.pool = this.createFreshPool(Object.keys(this.session.roundStats).length);
    this.triggerSound("question");
    this.emitState();
  }

  nextQuestion() {
    const nextIdx = this.session.questionIndex + 1;
    if (nextIdx < this.session.questions.length) {
      this.selectQuestion(nextIdx);
    } else {
      this.showPodium();
    }
  }

  startVoting() {
    if (!this.session.currentQuestion) return;
    this.clearTimer();
    this.session.phase = "voting";
    this.session.votingStartedAt = Date.now();
    this.session.timerRemaining = this.config.game.timerSeconds || 30;
    this.session.pool = this.createFreshPool(Math.max(Object.keys(this.session.roundStats).length, 10));
    this.triggerSound("vote_start");

    this.session.timerInterval = setInterval(() => {
      this.session.timerRemaining -= 1;
      if (this.session.timerRemaining <= 0) {
        this.session.timerRemaining = 0;
        this.closeVoting(true);
      } else {
        if (this.session.timerRemaining <= 5) {
          this.triggerSound("tick");
        }
        this.emitState();
      }
    }, 1000);

    this.emitState();
  }

  closeVoting(autoRefundUnfilled = true) {
    this.clearTimer();
    if (this.session.phase === "voting") {
      this.session.phase = "closed";
      this.triggerSound("vote_close");
    }

    if (!this.session.pool.triggered && autoRefundUnfilled && this.config.game.pool.refundIfUnfilled) {
      for (const [key, amount] of Object.entries(this.session.pool.contributions)) {
        const { round } = this.ensurePlayer(key);
        round.points += amount;
      }
      this.session.pool.contributions = {};
      this.session.pool.current = 0;
    }

    this.emitState();
  }

  revealAnswer() {
    if (this.session.phase === "voting") {
      this.closeVoting(true);
    }
    const q = this.session.currentQuestion;
    if (!q) return;

    const gCfg = this.config.game;
    const diff = Math.min(5, Math.max(1, Number(q.difficulty) || 1));
    const basePts = (gCfg.basePointsByDifficulty && gCfg.basePointsByDifficulty[diff]) || diff * 150;
    const bonusMult = (Number(gCfg.pool.successBonusPercent) || 40) / 100;

    for (const [key, vote] of Object.entries(this.session.votes)) {
      const { round } = this.ensurePlayer(key);
      const isCorrect = vote.choice === q.correct;
      const contributed = this.session.pool.contributions[key] || 0;

      if (isCorrect) {
        round.streak += 1;
        round.maxStreak = Math.max(round.maxStreak, round.streak);
        round.correctCount += 1;
        round.totalCorrectTimeMs += Math.max(0, vote.timestamp - (this.session.votingStartedAt || vote.timestamp));

        const streakMult = Math.min(
          Number(gCfg.maxStreakMultiplier) || 2.5,
          1 + Math.max(0, round.streak - 1) * (Number(gCfg.streakBonusPerStep) || 0.15)
        );
        const riskMult = vote.isRisk && gCfg.allowRiskMode ? Number(gCfg.riskMultiplier) || 1.75 : 1;
        const earned = Math.round(basePts * streakMult * riskMult);
        round.points += earned;

        if (this.session.pool.triggered && contributed > 0) {
          const jokerBonus = Math.round(contributed * (1 + bonusMult));
          round.points += jokerBonus;
        }
      } else {
        round.streak = 0;
        if (vote.isRisk && gCfg.allowRiskMode) {
          const penalty = Math.round(basePts * 0.5);
          round.points = Math.max(0, round.points - penalty);
        }
      }
    }

    this.session.phase = "revealed";
    this.triggerSound("reveal");
    this.emitState();
  }

  showPodium() {
    this.clearTimer();
    this.session.phase = "podium";
    this.session.active = false;
    this.triggerSound("podium");

    const ranking = this.getRankingTop10();
    ranking.forEach((player, idx) => {
      const allTime = this.leaderboardData.players[player.key];
      if (allTime) {
        allTime.gamesPlayed += 1;
        allTime.totalPoints += player.points;
        allTime.podiumTop10Count += 1;
        if (idx === 0) allTime.wins += 1;
      }
    });

    try {
      fs.writeFileSync(this.leaderboardPath, JSON.stringify(this.leaderboardData, null, 2), "utf8");
    } catch {}

    this.emitState();
  }

  handleVote(username, choice, isRisk = false) {
    if (this.session.phase !== "voting") return { ok: false, reason: "Kein aktives Voting." };
    const upper = String(choice || "").toUpperCase();
    if (!["A", "B", "C", "D"].includes(upper)) return { ok: false, reason: "Ungültige Option." };
    if (this.session.eliminated.includes(upper)) return { ok: false, reason: "Option durch 50:50 entfernt." };

    const { key } = this.ensurePlayer(username);
    this.session.votes[key] = {
      username,
      choice: upper,
      isRisk: Boolean(isRisk && this.config.game.allowRiskMode),
      timestamp: Date.now()
    };
    this.triggerSound("vote");
    this.emitState();
    return { ok: true, choice: upper, isRisk: Boolean(isRisk) };
  }

  handlePoolContribution(username, rawAmount) {
    if (this.session.phase !== "voting") return { ok: false, reason: "Voting läuft gerade nicht." };
    if (!this.config.game.pool.enabled) return { ok: false, reason: "Joker-Pool ist deaktiviert." };
    if (this.session.pool.triggered) return { ok: false, reason: "Joker ist bereits ausgelöst!" };

    const amount = Math.floor(Number(rawAmount));
    if (!Number.isFinite(amount) || amount <= 0) {
      return { ok: false, reason: "Bitte einen positiven Punktebetrag angeben." };
    }

    const { key, round } = this.ensurePlayer(username);
    const maxPerPlayer = Math.max(
      50,
      Math.floor(this.session.pool.target * (Number(this.config.game.pool.maxContributionRatio) || 0.25))
    );
    const alreadyIn = this.session.pool.contributions[key] || 0;
    const allowedRemainingForUser = Math.max(0, maxPerPlayer - alreadyIn);
    const neededForPool = Math.max(0, this.session.pool.target - this.session.pool.current);

    const finalAmount = Math.min(amount, round.points, allowedRemainingForUser, neededForPool);
    if (finalAmount <= 0) {
      return {
        ok: false,
        reason: `Max. Beitrag: ${maxPerPlayer} Pkt (Kontostand: ${round.points} Pkt).`
      };
    }

    round.points -= finalAmount;
    this.session.pool.contributions[key] = alreadyIn + finalAmount;
    this.session.pool.current += finalAmount;
    this.triggerSound("pool");

    if (this.session.pool.current >= this.session.pool.target) {
      this.triggerPoolJoker();
    }

    this.emitState();
    return { ok: true, contributed: finalAmount };
  }

  triggerPoolJoker() {
    if (this.session.pool.triggered) return;
    this.session.pool.triggered = true;
    this.triggerSound("joker");
    const jType = this.config.game.pool.jokerType || "5050";
    const q = this.session.currentQuestion;

    if (jType === "extra-time") {
      const addSec = Number(this.config.game.pool.extraSeconds) || 15;
      this.session.timerRemaining += addSec;
      this.session.extraTimeApplied = true;
    } else if (q) {
      const wrongOptions = ["A", "B", "C", "D"].filter((opt) => opt !== q.correct);
      for (let i = wrongOptions.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [wrongOptions[i], wrongOptions[j]] = [wrongOptions[j], wrongOptions[i]];
      }
      this.session.eliminated = wrongOptions.slice(0, 2);
    }
  }

  getRankingTop10() {
    const list = Object.entries(this.session.roundStats).map(([key, st]) => ({
      key,
      username: st.username,
      points: st.points,
      maxStreak: st.maxStreak,
      correctCount: st.correctCount,
      avgCorrectTimeMs: st.correctCount > 0 ? Math.round(st.totalCorrectTimeMs / st.correctCount) : Number.MAX_SAFE_INTEGER
    }));

    list.sort((a, b) => {
      if (b.points !== a.points) return b.points - a.points;
      if (b.maxStreak !== a.maxStreak) return b.maxStreak - a.maxStreak;
      return a.avgCorrectTimeMs - b.avgCorrectTimeMs;
    });

    return list.slice(0, 10);
  }

  getVoteBreakdown() {
    const counts = { A: 0, B: 0, C: 0, D: 0 };
    for (const v of Object.values(this.session.votes)) {
      if (counts[v.choice] !== undefined) counts[v.choice] += 1;
    }
    const total = Object.values(counts).reduce((a, b) => a + b, 0);
    const percents = {};
    for (const k of ["A", "B", "C", "D"]) {
      percents[k] = total > 0 ? Math.round((counts[k] / total) * 100) : 0;
    }
    return { counts, percents, total };
  }

  getPublicState() {
    const revealVotes = this.session.phase === "closed" || this.session.phase === "revealed" || this.session.phase === "podium";
    return {
      phase: this.session.phase,
      questionIndex: this.session.questionIndex,
      totalQuestions: this.session.questions.length,
      lastSoundEvent: this.session.lastSoundEvent,
      audio: this.config.audio || { sfxVolume: 0.75, musicVolume: 0.25, sfxMuted: false, musicMuted: false },
      currentQuestion: this.session.currentQuestion
        ? {
            id: this.session.currentQuestion.id,
            difficulty: this.session.currentQuestion.difficulty,
            categoryName: this.session.currentQuestion.categoryName,
            question: this.session.currentQuestion.question,
            answers: this.session.currentQuestion.answers,
            correct: this.session.phase === "revealed" ? this.session.currentQuestion.correct : null,
            explanation: this.session.phase === "revealed" ? this.session.currentQuestion.explanation : null
          }
        : null,
      eliminated: this.session.eliminated,
      extraTimeApplied: this.session.extraTimeApplied,
      timerRemaining: this.session.timerRemaining,
      pool: {
        ...this.session.pool,
        jokerType: this.config.game.pool.jokerType,
        successBonusPercent: this.config.game.pool.successBonusPercent
      },
      voteBreakdown: revealVotes
        ? this.getVoteBreakdown()
        : { counts: { A: 0, B: 0, C: 0, D: 0 }, percents: { A: 0, B: 0, C: 0, D: 0 }, total: Object.keys(this.session.votes).length },
      top10: this.getRankingTop10()
    };
  }

  getStudioState() {
    const sName = (this.config.streamerName || "Streamer").trim() || "Streamer";
    const sKey = sName.toLowerCase();
    return {
      ...this.getPublicState(),
      streamerName: sName,
      streamerRoundStats: this.session.roundStats[sKey] || { username: sName, points: 0, streak: 0, maxStreak: 0, correctCount: 0 },
      streamerCurrentVote: this.session.votes[sKey] || null,
      streamerPoolContributed: this.session.pool.contributions[sKey] || 0,
      questionsList: (this.session.questions || []).map((q, idx) => ({
        index: idx,
        id: q.id,
        categoryName: q.categoryName,
        difficulty: q.difficulty,
        question: q.question,
        answers: q.answers,
        correct: q.correct,
        explanation: q.explanation
      })),
      studioPreviewAnswer: this.session.currentQuestion ? this.session.currentQuestion.correct : null,
      studioPreviewExplanation: this.session.currentQuestion ? this.session.currentQuestion.explanation : null,
      voteCount: Object.keys(this.session.votes).length,
      allTimeTop10: Object.values(this.leaderboardData.players)
        .sort((a, b) => b.totalPoints - a.totalPoints)
        .slice(0, 10)
    };
  }

  emitState() {
    if (this.onBroadcast) {
      this.onBroadcast({
        publicState: this.getPublicState(),
        studioState: this.getStudioState()
      });
    }
  }

  clearTimer() {
    if (this.session.timerInterval) {
      clearInterval(this.session.timerInterval);
      this.session.timerInterval = null;
    }
  }
}

module.exports = GameEngine;
