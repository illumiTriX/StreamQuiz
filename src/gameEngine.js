const fs = require("fs");

class GameEngine {
  constructor(config, questionsData, leaderboardData, leaderboardPath, onBroadcast) {
    this.config = config;
    this.questionsData = questionsData;
    this.leaderboardData = leaderboardData;
    this.leaderboardPath = leaderboardPath;
    this.onBroadcast = onBroadcast;
    this.previousPhaseBeforePodium = "preview";
    this.phaseTimeout = null;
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
      pool: { target: config.game.pool.targetPoints || 2000, current: 0, contributions: {}, triggered: false },
      roundStats: {}
    };
  }

  getFlowConfig() {
    const g = this.config.game || {};
    return {
      votingSeconds: Math.max(0, Number(g.votingSeconds ?? g.timerSeconds ?? 30) || 0),
      autoStartVoting: g.autoStartVoting !== false,
      percentPreviewSeconds: Math.max(0, Number(g.percentPreviewSeconds ?? 4) || 0),
      autoReveal: g.autoReveal !== false,
      revealDelaySeconds: Math.max(0, Number(g.revealDelaySeconds ?? 1) || 0),
      autoNextSeconds: Math.max(0, Number(g.autoNextSeconds ?? 0) || 0)
    };
  }

  triggerSound(type) { this.session.lastSoundEvent = { type, ts: Date.now() }; }
  updateConfig(c) { this.config = c; }
  updateQuestionsData(q) { this.questionsData = q; }

  processChatMessage(username, rawText) {
    const cleanUser = String(username || "Viewer").trim() || "Viewer";
    const text = String(rawText || "").trim();
    const riskMatch = text.match(/^!risk\s+([abcd])$/i);
    if (riskMatch) return this.handleVote(cleanUser, riskMatch[1].toUpperCase(), true);
    const voteMatch = text.match(/^!([abcd])$/i);
    if (voteMatch) return this.handleVote(cleanUser, voteMatch[1].toUpperCase(), false);
    const poolMatch = text.match(/^!pool\s+(\d+)$/i);
    if (poolMatch) return this.handlePoolContribution(cleanUser, Number(poolMatch[1]));
    return null;
  }

  ensurePlayer(username) {
    const key = username.toLowerCase();
    if (!this.leaderboardData.players[key]) {
      this.leaderboardData.players[key] = { username, totalPoints: 0, gamesPlayed: 0, podiumTop10Count: 0, wins: 0 };
    } else {
      this.leaderboardData.players[key].username = username;
    }
    if (!this.session.roundStats[key]) {
      this.session.roundStats[key] = { username, points: 0, streak: 0, maxStreak: 0, correctCount: 0, totalCorrectTimeMs: 0 };
    } else {
      this.session.roundStats[key].username = username;
    }
    return { key, round: this.session.roundStats[key], allTime: this.leaderboardData.players[key] };
  }

  pickRandomQuestions({ categoryIds, count }) {
    const pool = [];
    const cats = (this.questionsData.categories || []).filter((c) => !categoryIds || categoryIds.length === 0 || categoryIds.includes(c.id));
    for (const cat of cats) {
      for (const q of cat.questions || []) pool.push({ ...q, categoryId: cat.id, categoryName: cat.name });
    }
    for (let i = pool.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [pool[i], pool[j]] = [pool[j], pool[i]];
    }
    return pool.slice(0, Math.min(Number(count) || 10, pool.length));
  }

  createFreshPool(activePlayersCount = 0) {
    const pCfg = this.config.game.pool;
    let target = Number(pCfg.targetPoints) || 2000;
    if (pCfg.dynamicPool && activePlayersCount > 0) {
      target = Math.max(500, activePlayersCount * (Number(pCfg.pointsPerActivePlayer) || 100));
    }
    return { target, current: 0, contributions: {}, triggered: false };
  }

  startCountdown(seconds, onTick, onComplete) {
    this.clearTimer();
    const sec = Math.max(0, Math.floor(Number(seconds) || 0));
    if (sec <= 0) {
      this.session.timerRemaining = 0;
      if (onComplete) onComplete();
      return;
    }
    this.session.timerRemaining = sec;
    this.emitState();
    this.session.timerInterval = setInterval(() => {
      this.session.timerRemaining -= 1;
      if (onTick) onTick(this.session.timerRemaining);
      if (this.session.timerRemaining <= 0) {
        this.session.timerRemaining = 0;
        this.clearTimer();
        if (onComplete) onComplete();
      } else {
        this.emitState();
      }
    }, 1000);
  }

  startRound({ categoryIds, count }) {
    this.clearTimer();
    const picked = this.pickRandomQuestions({ categoryIds, count });
    const flow = this.getFlowConfig();
    this.session = {
      active: true,
      phase: "preview",
      questionIndex: picked.length > 0 ? 0 : -1,
      questions: picked,
      currentQuestion: picked[0] || null,
      votes: {},
      eliminated: [],
      extraTimeApplied: false,
      timerRemaining: flow.votingSeconds,
      timerInterval: null,
      lastSoundEvent: { type: "question", ts: Date.now() },
      pool: this.createFreshPool(0),
      roundStats: {}
    };
    this.previousPhaseBeforePodium = "preview";
    if (this.session.currentQuestion && flow.autoStartVoting) {
      this.startVoting();
      return this.session;
    }
    this.emitState();
    return this.session;
  }

  selectQuestion(index) {
    this.clearTimer();
    if (index < 0 || index >= this.session.questions.length) return;
    const flow = this.getFlowConfig();
    this.session.active = true;
    this.session.questionIndex = index;
    this.session.currentQuestion = this.session.questions[index];
    this.session.phase = "preview";
    this.session.votes = {};
    this.session.eliminated = [];
    this.session.extraTimeApplied = false;
    this.session.timerRemaining = flow.votingSeconds;
    this.session.pool = this.createFreshPool(Object.keys(this.session.roundStats).length);
    this.previousPhaseBeforePodium = "preview";
    this.triggerSound("question");
    if (flow.autoStartVoting) {
      this.startVoting();
      return;
    }
    this.emitState();
  }

  nextQuestion() {
    this.clearTimer();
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
    const flow = this.getFlowConfig();
    this.session.active = true;
    this.session.phase = "voting";
    this.session.votingStartedAt = Date.now();
    if (!this.session.pool || !this.session.pool.target) {
      this.session.pool = this.createFreshPool(Math.max(Object.keys(this.session.roundStats).length, 10));
    }
    this.triggerSound("vote_start");

    if (flow.votingSeconds > 0) {
      this.startCountdown(
        flow.votingSeconds,
        (rem) => { if (rem > 0 && rem <= 5) this.triggerSound("tick"); },
        () => this.closeVoting(true, true)
      );
    } else {
      this.session.timerRemaining = 0;
      this.emitState();
    }
  }

  closeVoting(autoRefundUnfilled = true, continueAutoFlow = false) {
    this.clearTimer();
    if (this.session.phase === "voting") {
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

    const flow = this.getFlowConfig();
    if (continueAutoFlow && flow.percentPreviewSeconds > 0) {
      this.session.phase = "percent_preview";
      this.startCountdown(flow.percentPreviewSeconds, null, () => {
        if (!flow.autoReveal) {
          this.session.phase = "closed";
          this.emitState();
          return;
        }
        if (flow.revealDelaySeconds > 0) {
          this.phaseTimeout = setTimeout(() => this.revealAnswer(), flow.revealDelaySeconds * 1000);
        } else {
          this.revealAnswer();
        }
      });
    } else {
      this.session.phase = "closed";
      this.session.timerRemaining = 0;
      this.emitState();
    }
  }

  revealAnswer() {
    this.clearTimer();
    if (this.session.phase === "voting") this.closeVoting(true, false);
    const q = this.session.currentQuestion;
    if (!q) return;
    const gCfg = this.config.game;
    const flow = this.getFlowConfig();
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
        const streakMult = Math.min(Number(gCfg.maxStreakMultiplier) || 2.5, 1 + Math.max(0, round.streak - 1) * (Number(gCfg.streakBonusPerStep) || 0.15));
        const riskMult = vote.isRisk && gCfg.allowRiskMode ? Number(gCfg.riskMultiplier) || 1.75 : 1;
        round.points += Math.round(basePts * streakMult * riskMult);
        if (this.session.pool.triggered && contributed > 0) round.points += Math.round(contributed * (1 + bonusMult));
      } else {
        round.streak = 0;
        if (vote.isRisk && gCfg.allowRiskMode) round.points = Math.max(0, round.points - Math.round(basePts * 0.5));
      }
    }

    this.session.phase = "revealed";
    this.triggerSound("reveal");

    if (flow.autoNextSeconds > 0) {
      this.startCountdown(flow.autoNextSeconds, null, () => this.nextQuestion());
    } else {
      this.session.timerRemaining = 0;
      this.emitState();
    }
  }

  showPodium() {
    if (this.session.phase === "podium") {
      this.hidePodium();
      return;
    }
    this.clearTimer();
    this.previousPhaseBeforePodium = this.session.currentQuestion ? (this.session.phase === "voting" ? "closed" : this.session.phase || "preview") : "idle";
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
    try { fs.writeFileSync(this.leaderboardPath, JSON.stringify(this.leaderboardData, null, 2), "utf8"); } catch {}
    this.emitState();
  }

  hidePodium() {
    if (this.session.phase !== "podium") return;
    const restore = this.session.currentQuestion ? (this.previousPhaseBeforePodium && this.previousPhaseBeforePodium !== "podium" ? this.previousPhaseBeforePodium : "preview") : "idle";
    this.session.phase = restore;
    this.session.active = Boolean(this.session.currentQuestion);
    this.emitState();
  }

  handleVote(username, choice, isRisk = false) {
    if (this.session.phase !== "voting") return { ok: false, reason: "Kein aktives Voting." };
    const upper = String(choice || "").toUpperCase();
    if (!["A", "B", "C", "D"].includes(upper) || this.session.eliminated.includes(upper)) return { ok: false };
    const { key } = this.ensurePlayer(username);
    this.session.votes[key] = { username, choice: upper, isRisk: Boolean(isRisk && this.config.game.allowRiskMode), timestamp: Date.now() };
    this.triggerSound("vote");
    this.emitState();
    return { ok: true };
  }

  handlePoolContribution(username, rawAmount) {
    if (this.session.phase !== "voting" || !this.config.game.pool.enabled || this.session.pool.triggered) return { ok: false };
    const amount = Math.floor(Number(rawAmount));
    if (!Number.isFinite(amount) || amount <= 0) return { ok: false };
    const { key, round } = this.ensurePlayer(username);
    const maxPerPlayer = Math.max(50, Math.floor(this.session.pool.target * (Number(this.config.game.pool.maxContributionRatio) || 0.25)));
    const alreadyIn = this.session.pool.contributions[key] || 0;
    const finalAmount = Math.min(amount, round.points, Math.max(0, maxPerPlayer - alreadyIn), Math.max(0, this.session.pool.target - this.session.pool.current));
    if (finalAmount <= 0) return { ok: false };
    round.points -= finalAmount;
    this.session.pool.contributions[key] = alreadyIn + finalAmount;
    this.session.pool.current += finalAmount;
    this.triggerSound("pool");
    if (this.session.pool.current >= this.session.pool.target) this.triggerPoolJoker();
    this.emitState();
    return { ok: true };
  }

  triggerPoolJoker() {
    if (this.session.pool.triggered) return;
    this.session.pool.triggered = true;
    this.triggerSound("joker");
    const q = this.session.currentQuestion;
    if (q) {
      const wrong = ["A", "B", "C", "D"].filter((o) => o !== q.correct);
      this.session.eliminated = wrong.slice(0, 2);
    }
  }

  getRankingTop10() {
    return Object.entries(this.session.roundStats)
      .map(([key, st]) => ({ key, username: st.username, points: st.points, maxStreak: st.maxStreak, correctCount: st.correctCount }))
      .sort((a, b) => b.points - a.points || b.maxStreak - a.maxStreak)
      .slice(0, 10);
  }

  getVoteBreakdown() {
    const counts = { A: 0, B: 0, C: 0, D: 0 };
    for (const v of Object.values(this.session.votes)) if (counts[v.choice] !== undefined) counts[v.choice] += 1;
    const total = Object.values(counts).reduce((a, b) => a + b, 0);
    const percents = {};
    for (const k of ["A", "B", "C", "D"]) percents[k] = total > 0 ? Math.round((counts[k] / total) * 100) : 0;
    return { counts, percents, total };
  }

  getPublicState() {
    const revealVotes = this.session.phase === "percent_preview" || this.session.phase === "closed" || this.session.phase === "revealed" || this.session.phase === "podium";
    return {
      phase: this.session.phase,
      questionIndex: this.session.questionIndex,
      totalQuestions: this.session.questions.length,
      lastSoundEvent: this.session.lastSoundEvent,
      audio: this.config.audio || {},
      overlayBackground: this.config.overlay?.background || "transparent",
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
      timerRemaining: this.session.timerRemaining,
      pool: { ...this.session.pool, successBonusPercent: this.config.game.pool.successBonusPercent },
      voteBreakdown: revealVotes ? this.getVoteBreakdown() : { counts: { A: 0, B: 0, C: 0, D: 0 }, percents: { A: 0, B: 0, C: 0, D: 0 }, total: Object.keys(this.session.votes).length },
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
      questionsList: (this.session.questions || []).map((q, idx) => ({ index: idx, question: q.question, correct: q.correct })),
      studioPreviewAnswer: this.session.currentQuestion ? this.session.currentQuestion.correct : null,
      studioPreviewExplanation: this.session.currentQuestion ? this.session.currentQuestion.explanation : null
    };
  }

  emitState() {
    if (this.onBroadcast) this.onBroadcast({ publicState: this.getPublicState(), studioState: this.getStudioState() });
  }

  clearTimer() {
    if (this.session.timerInterval) {
      clearInterval(this.session.timerInterval);
      this.session.timerInterval = null;
    }
    if (this.phaseTimeout) {
      clearTimeout(this.phaseTimeout);
      this.phaseTimeout = null;
    }
  }
}

module.exports = GameEngine;
